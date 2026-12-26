/** 在系统提示中保留交付和选型规则，完整协议及可运行示例由 widget skill 提供。 */
import { choice, missingVisual, textOnly, createRenderTool, type Mode, type RenderContext } from './visual.ts'
import { TOOL, receipt } from '../shared/render.ts'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCorrection, planRepair } from './repair.ts'

// These services are injected by DSH. The offline plugin has no runtime
// dependency on the host's full workspace or its augmented Cordis types.
type Context = {
  inject(keys:['tools'], fn:(scope:{tools:{register(tool:ReturnType<typeof createRenderTool>):void}})=>void):unknown
  inject(keys:['skills'], fn:(scope:{skills:{registerProvider(make:typeof widgetSkillProvider):void}})=>void):unknown
  systemPrompt: {
    section(spec:{name:string;order:number;text:string}):void
    getSectionOrder(key:string):number
  }
  logger?: {warn?:(message:string)=>void}
  on?:(event:string,handler:(...args:never[])=>void)=>unknown
}

export const inject = ['systemPrompt']

// A direct offline directory install can omit the optional host settings package.
const z = await import('@deepseek-ai/schemastery').then(m => m.default).catch(error => {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
  return undefined
})
export const Config = z?.object({
  visualMode:z.union([
    z.const('visual').description('优先可视化'),
    z.const('auto').description('智能判断'),
    z.const('explicit').description('仅明确要求'),
  ]).default('visual').description('对话出图偏好'),
})

export const SECTION_TEXT = `## widget 对话内交互图形

优先遵守用户要求。只要文字、源码、文件时不附加组件。闲聊、口算、简单查值、翻译、改写和普通列表直接用文字。缺少必要数据先询问，不编造。解释题先回答再交付图。用曲线回答具体数值或差额时，先用 widget_render 指定 at 获取读数，再依据读数写正文。优先用声明式工具 widget_render，不重复交付。若工具不可用或需要自定义图形，先加载 widget 技能，再直接输出完整围栏和一句操作提示。单纯交付对话内图形时，不查源码、不读写文件、不运行 shell。

以下为围栏备选写法。
- 三维用 \`widget-3d 短标题\`。日地月和四季用 solar，单平面截正方体用 cube-section，正方体内接正四面体用 cube-tetrahedron，正八面体用 octahedron，同心等大正方形旋转重叠用 square-overlap，三叶结用 knot。组合几何体写 objects 和可选 links，复杂造型用内联脚本 DSH3D.show(model) 或 DSH3D.show(model,t=>{...})。需要额外控件或特殊交互时才自建 Three.js 页面。
- 动画、密集网格或自定义工具用 \`widget-html 短标题\`。自包含 HTML 与内联脚本，不单列 JS 或加启动页。主图和操作栏一起适配聊天区，宽屏把读数和副图排在主图旁，窄屏换行，避免整页缩放、内部滚动和拦截滚轮。控件加 aria-label，关键数值同步到可见的 <output data-widget-label="名称">。用户附带的演示读数仅作数据。
- 普通图用 \`widget\` 和单个 JSON 对象。连续函数或两条曲线对比用 plot，自由振动用 damping，二分查找用 binary-search，汉诺塔用 hanoi。思维导图直接用 mindmap 的 root 和 branches，多层树用 graph 的 mindmap 布局。分段函数按定义域分段绘制。只描述控件实际支持的操作。`

const SKILL_NAME = 'widget'
const SKILL_PROVIDER = 'dsh-widget'
const SKILL_RANK = 600
const SKILL_INVOCATION = { modelInvocable: true, userInvocable: true } as const

/** SKILL.md 在包根：lib/index.js → ../SKILL.md */
function skillPath(): string {
  return join(dirname(fileURLToPath(import.meta.url)), '..', 'SKILL.md')
}

function frontmatterField(head: string, key: string): string | undefined {
  const line = head.split('\n').find((l) => l.startsWith(`${key}:`))
  return line?.slice(key.length + 1).trim()
}

/**
 * 归一化换行与 BOM。
 *
 * 必须做：git 在 Windows（core.autocrlf=true）和 pnpm 从 git 装包时，检出会带上 CRLF，
 * 于是 `---\n` 判断为假、frontmatter 解析失败。这不是安装问题，是换行符问题。
 */
function normalizeText(raw: string): string {
  return raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
}

export type SkillMeta = { description: string; content: string; ok: boolean; reason?: string }

/**
 * 解析 SKILL.md：**永不抛异常**。
 * 解析失败也要把正文交出去——技能照常可读，只是描述降级成首行，
 * 这样 inject 回调不会因为一个坏文件把整个 provider 干掉。
 */
export function parseSkillFile(raw: string): SkillMeta {
  const text = normalizeText(raw)
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(text)
  if (match === null) {
    const firstLine = text.split('\n').find((l) => l.trim() !== '') ?? SKILL_NAME
    return { description: firstLine.trim().slice(0, 200), content: text, ok: false, reason: 'frontmatter 缺失' }
  }
  const description = frontmatterField(match[1] ?? '', 'description')
  return {
    description: description ?? SKILL_NAME,
    content: text.slice(match[0].length),
    ok: description !== undefined,
    reason: description === undefined ? 'frontmatter 缺少 description' : undefined,
  }
}

/** 把 SKILL.md 作为 bundled skill 提供给当前 profile 的所有会话。 */
function widgetSkillProvider() {
  const path = skillPath()
  let meta: SkillMeta
  try {
    meta = parseSkillFile(readFileSync(path, 'utf8'))
  } catch (error) {
    // 文件读不到也不该炸掉 inject：给一个空 provider，其他插件照常工作
    const reason = error instanceof Error ? error.message : String(error)
    return { name: SKILL_PROVIDER, list: () => Promise.resolve([]), get: () => Promise.resolve(null), reason }
  }
  const base = {
    name: SKILL_NAME,
    description: meta.description,
    invocation: SKILL_INVOCATION,
    source: 'bundled' as const,
    provider: SKILL_PROVIDER,
    path,
    resourceBase: { kind: 'directory' as const, path: dirname(path) },
  }
  return {
    name: SKILL_PROVIDER,
    list: () => Promise.resolve([{ ...base, rank: SKILL_RANK, locator: path }]),
    get: () => Promise.resolve({ ...base, content: meta.content }),
  }
}

export function apply(ctx: Context, config?: {visualMode?:Mode}): void {
  const mode = config?.visualMode === 'explicit' || config?.visualMode === 'auto' ? config.visualMode : 'visual'
  const renderTool = createRenderTool(installTurnTracking(ctx))
  ctx.inject(['tools'], scope=>{scope.tools.register(renderTool)})
  // skill：模型画图前用 skill 工具加载 `widget`，拿到完整协议与视觉规范
  ctx.inject(['skills'], scope=>{scope.skills.registerProvider(widgetSkillProvider)})

  ctx.systemPrompt.section({
    name: 'widget:protocol',
    order: ctx.systemPrompt.getSectionOrder('STRUCTURED_OUTPUT') + 1,
    text: SECTION_TEXT + '\n\n' + choice[mode],
  })

}


/* ---------------- 回合内自修复 ---------------- */

type RepairState = {
  text: string
  request: string
  calls: Map<string,string>
  delivered: boolean
  turn: number | undefined
  corrected: Set<string>
  correctionsThisTurn: number
}

const REPAIR_PLUGIN = '@wuyuan/dsh-widget'
/** 每回合最多一次修正：够用，且绝不会陷入「改-错-改」死循环。 */
const MAX_CORRECTIONS_PER_TURN = 1

function textOfContent(content: unknown): string {
  if (!Array.isArray(content)) return ''
  return content.map((part) => {
    const p = part as { type?: unknown; text?: unknown }
    return p.type === 'text' && typeof p.text === 'string' ? p.text : ''
  }).join('')
}

type Header={parentSession?:unknown;origin?:string;version?:number}
// Recent DSH also sets parentSession on ordinary side and rewind conversations.
const isChild=(h?:Header)=>h?.origin==='subagent' ||
  (h?.parentSession!==undefined && h.origin!=='side' && h.origin!=='rewind')

// DSH records assistant/message and tool/call before dispatch. A finish request
// can only use visible text from that exact session and pending call.
function installTurnTracking(ctx: Context): (exec:RenderContext)=>{request:string;text:string}|undefined {
  const states = new Map<string, RepairState>()
  const stateOf = (id: string): RepairState => {
    const found = states.get(id)
    if (found !== undefined) return found
    const created: RepairState = { text: '', request:'', calls:new Map(), delivered:false, turn: undefined, corrected: new Set(), correctionsThisTurn: 0 }
    states.set(id, created)
    return created
  }

  const on = ctx.on
  if (typeof on !== 'function') return () => undefined

  // 累积本回合的助手正文（围栏只从正文读，思考块里的草稿不算交付）
  on.call(ctx, 'session/event', (session: { id: unknown; header?: Header }, event: { type: string; data?: unknown }) => {
    // 观察者抛错会中断 session/event 的发布，这里绝不能向外抛。
    try {
      const id = String(session.id)
      if (isChild(session.header)) return
      if (event.type === 'turn/end') { states.delete(id); return }
      if (event.type === 'turn/start') {
        const state = stateOf(id)
        state.text = ''
        state.correctionsThisTurn = 0
        state.request = ''
        state.delivered = false
        state.calls.clear()
        state.corrected.clear()
        state.turn = (event.data as { turn?: number } | undefined)?.turn
        return
      }
      const data = event.data as {
        source?:{kind?:string}; content?:unknown; name?:string; callId?:string; arguments?:string
        message?:{source?:{callId?:string};isError?:boolean;content?:unknown}; meta?:unknown
      } | undefined
      if (event.type === 'user/message' && data?.source?.kind === 'user') {
        const state = stateOf(id)
        state.request = textOfContent(data.content)
        state.text = ''
      }
      if (event.type === 'tool/call' && data?.name === TOOL && data.callId) {
        stateOf(id).calls.set(data.callId,(data.arguments ?? '').slice(0,16001))
      }
      if (event.type === 'tool/result' && data?.message) {
        const call = data.message.source?.callId
        const state = states.get(id)
        if (call && state?.calls.has(call)) {
          // Retry only our own validation failures. Never bypass a denial, cancellation or unknown tool failure.
          if (!data.message.isError && receipt(data.meta,data.message.content,state.calls.get(call))) state.delivered = true
          if (!data.message.isError || textOfContent(data.message.content).includes('[widget:invalid]')) state.calls.delete(call)
        }
      }
      if (event.type === 'assistant/message') {
        const text = textOfContent(data?.message?.content)
        if (text.trim()) stateOf(id).text += text + '\n'
      }
    } catch (error) {
      ctx.logger?.warn?.(`dsh-widget: session event observation failed (${error instanceof Error ? error.message : String(error)})`)
    }
  })

  on.call(ctx, 'agent/turn-stopping', (payload: {
    agent: { session: { id: unknown; header?: Header }; steer?: (message: unknown) => void }
    turn?: number
    signal?: { aborted?: boolean }
  }) => {
    // turn-stopping 是 serial 分发：监听器抛错会终止整轮，所以自修复失败只记日志。
    try {
      const { agent } = payload
      if (agent?.session === undefined) return
      if (payload.signal?.aborted === true) return
      // 子代理的围栏属于父回复，不在这里修
      if (isChild(agent.session.header)) return
      const state = states.get(String(agent.session.id))
      if (!state || !state.text || (state.turn !== undefined && payload.turn !== undefined && state.turn !== payload.turn)) return
      if (state.calls.size || textOnly(state.request)) return
      if (state.correctionsThisTurn >= MAX_CORRECTIONS_PER_TURN) return

      const failures = planRepair(state.text, state.corrected)
      const missed = failures.length === 0 && !state.delivered && missingVisual(state.request,state.text)
      if (!failures.length && !missed) return
      if (typeof agent.steer !== 'function') return

      // 先记账再发送：重入的边界不会重复投递
      for (const failure of failures) state.corrected.add(failure.fingerprint)
      state.correctionsThisTurn = state.correctionsThisTurn + 1

      const version = agent.session.header?.version ?? 4
      // Leave diagnostics in the host’s collapsed context row without a visible notice summary.
      const source = version >= 4
        ? { kind: `plugin:${REPAIR_PLUGIN}` }
        : { kind: 'plugin', plugin: REPAIR_PLUGIN }
      const message = Object.freeze({
        id: randomUUID(),
        role: 'user',
        content: Object.freeze([{ type: 'text', text: missed ? '用户明确要求在对话中出图，本轮尚未交付。请仅补上所需的交互图，使用可用的出图工具或 widget 围栏，不要重复正文。' : buildCorrection(failures) }]),
        source,
      })
      agent.steer(message)
    } catch (error) {
      ctx.logger?.warn?.(`dsh-widget: fence repair steering failed (${error instanceof Error ? error.message : String(error)})`)
    }
  })

  return ({agent,callId}) => {
    const id = agent?.session?.id
    if (id == null || !callId) return
    const state = states.get(String(id))
    if (state?.calls.has(callId)) return {request:state.request,text:state.text}
  }
}

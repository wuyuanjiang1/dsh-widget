/** 在系统提示中保留交付和选型规则，完整协议及可运行示例由 widget skill 提供。 */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import { buildCorrection, planRepair } from './repair.ts'
import { checkProgramRuntime } from './runtime-check.ts'

export const inject = ['systemPrompt']

export const SECTION_TEXT = `## widget 对话内交互图形

用户希望直接在对话中看图、调参、演示、制作思维导图或修改已有控件时，先用 skill 工具加载 widget 一次。信息齐全时直接输出完整围栏，默认先图后一句操作提示，不查源码、不读写文件、不调用 shell 或浏览器试跑。用户指定的交付方式优先。普通解释、索要源码或项目修改按原要求处理。

- 三维用 \`widget-3d 短标题\`。优先交给内置前端。日地月公转写 {"preset":"solar"}，三叶结写 {"preset":"knot"}，组合几何体写 objects 和可选 links，复杂造型用内联脚本 DSH3D.show(model) 或 DSH3D.show(model,t=>{...})。需要额外控件或特殊交互时才自建 Three.js 页面。具体字段见技能。
- 动画、密集网格或自定义工具用 \`widget-html 短标题\`。自包含 HTML 与内联脚本，进入视口自动预览，不加启动页。预览默认随对话滚动，避免内部滚动和拦截滚轮。
- 普通图用 \`widget\` 和单个 JSON 对象。思维导图用 graph 的 mindmap 布局，内置折叠和逐支讲解。连续单函数用 plot，多分支或带间断的曲线按定义域分段绘制。交付前核对参数边界、图文一致性和控件行为。`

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

export interface WidgetConfig {
  /** Host 侧运行时预检（node:vm 重跑 program）。默认开；介意在 Host 执行模型代码可关掉。 */
  runtimeCheck?: boolean
}

export function apply(ctx: Context, config?: WidgetConfig): void {
  // skill：模型画图前用 skill 工具加载 `widget`，拿到完整协议与视觉规范
  ctx.inject(['skills'], (scope) => {
    const skills = (scope as unknown as { skills: { registerProvider(p: unknown): void } }).skills
    skills.registerProvider(() => widgetSkillProvider())
  })

  ctx.systemPrompt.section({
    name: 'widget:protocol',
    order: ctx.systemPrompt.getSectionOrder('STRUCTURED_OUTPUT') + 1,
    text: SECTION_TEXT,
  })

  installFenceRepair(ctx, config?.runtimeCheck !== false)
}


/* ---------------- 回合内自修复 ---------------- */

type RepairState = {
  text: string
  turn: number | undefined
  corrected: Set<string>
  correctionsTurn: number | undefined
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

/**
 * 在 `agent/turn-stopping` 边界检查本回合的 widget 围栏：
 * 校验失败就把诊断 steer 回同一回合，让模型在用户看到坏卡之前修好。
 */
function installFenceRepair(ctx: Context, runtimeCheck: boolean): void {
  const states = new Map<string, RepairState>()
  const stateOf = (id: string): RepairState => {
    const found = states.get(id)
    if (found !== undefined) return found
    const created: RepairState = { text: '', turn: undefined, corrected: new Set(), correctionsTurn: undefined, correctionsThisTurn: 0 }
    states.set(id, created)
    return created
  }

  const on = (ctx as unknown as { on?: (event: string, handler: (...args: never[]) => void) => unknown }).on
  if (typeof on !== 'function') return

  // 累积本回合的助手正文（围栏只从正文读，思考块里的草稿不算交付）
  on.call(ctx, 'session/event', (session: { id: unknown; header?: { parentSession?: unknown } }, event: { type: string; data?: unknown }) => {
    // 观察者抛错会中断 session/event 的发布，这里绝不能向外抛。
    try {
      const id = String(session.id)
      if (event.type === 'turn/start') {
        const state = stateOf(id)
        state.text = ''
        state.corrected.clear()
        state.turn = (event.data as { turn?: number } | undefined)?.turn
        return
      }
      if (event.type === 'assistant/message') {
        const message = (event.data as { message?: { content?: unknown } } | undefined)?.message
        const text = textOfContent(message?.content)
        if (text !== '') stateOf(id).text = text
      }
    } catch (error) {
      ctx.logger?.warn?.(`dsh-widget: session event observation failed (${error instanceof Error ? error.message : String(error)})`)
    }
  })

  on.call(ctx, 'agent/turn-stopping', (payload: {
    agent: { session: { id: unknown; header?: { parentSession?: unknown; version?: number } }; steer?: (message: unknown) => void }
    turn?: number
    signal?: { aborted?: boolean }
  }) => {
    // turn-stopping 是 serial 分发：监听器抛错会终止整轮，所以自修复失败只记日志。
    try {
      const { agent } = payload
      if (agent?.session === undefined) return
      if (payload.signal?.aborted === true) return
      // 子代理的围栏属于父回复，不在这里修
      if (agent.session.header?.parentSession !== undefined) return
      const state = stateOf(String(agent.session.id))
      if (state.text === '') return
      if (state.correctionsTurn === payload.turn && state.correctionsThisTurn >= MAX_CORRECTIONS_PER_TURN) return

      let runtimeChecks = 0
      const failures = planRepair(state.text, state.corrected, runtimeCheck
        ? (src, names, values) => {
          if (runtimeChecks >= 3) return { ok: true, count: 0, dropped: 0 }   // 每回合最多预检 3 个，控制开销
          runtimeChecks++
          return checkProgramRuntime(src, names, values)
        }
        : undefined)
      if (failures.length === 0) return
      if (typeof agent.steer !== 'function') return

      // 先记账再发送：重入的边界不会重复投递
      for (const failure of failures) state.corrected.add(failure.fingerprint)
      state.correctionsTurn = payload.turn
      state.correctionsThisTurn = state.correctionsThisTurn + 1

      const version = agent.session.header?.version ?? 4
      const source = version >= 4
        ? { kind: `plugin:${REPAIR_PLUGIN}`, form: 'notice', summary: 'widget fence repair requested' }
        : { kind: 'plugin', plugin: REPAIR_PLUGIN, form: 'notice', summary: 'widget fence repair requested' }
      const message = Object.freeze({
        id: randomUUID(),
        role: 'user',
        content: Object.freeze([{ type: 'text', text: buildCorrection(failures) }]),
        source,
      })
      agent.steer(message)
    } catch (error) {
      ctx.logger?.warn?.(`dsh-widget: fence repair steering failed (${error instanceof Error ? error.message : String(error)})`)
    }
  })
}

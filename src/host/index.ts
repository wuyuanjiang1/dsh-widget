/**
 * Host 半：systemPrompt 注入。
 *
 * 教模型写 ```widget 围栏。协议分三层，模型按需选最低够用的那层：
 *   graph   — 节点+边+布局，不写坐标（门电路/思维导图/拓扑图/流程图）
 *   prims   — 直接写矢量原语，自己定坐标（示意图/波面图/自定义图形）
 *   circuit/plot/card — 预设（已验证，保留）
 */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import { buildCorrection, planRepair } from './repair.ts'
import { checkProgramRuntime } from './runtime-check.ts'

export const inject = ['systemPrompt']

export const SECTION_TEXT = `## widget 围栏：在回复中原地画交互组件

需要呈现**电路/拓扑/思维导图/流程图/示意图**或**可调参数的函数图**时，先调用 skill 工具加载 \`widget\`（含完整协议与视觉规范），再写一个 \`\`\`widget 围栏，内含一个 JSON 对象。渲染器原地画；不合法时降级为代码块。模型只写 JSON，永远不写代码。

### graph — 节点+边，不写坐标（推荐首选）

{"type":"graph","title":"半加器","layout":{"kind":"layered"},"nodes":[{"id":"A","shape":"pill","label":"A"},{"id":"x1","gate":"xor","label":"S"}],"edges":[{"from":"A","to":"x1","slot":0}]}

- layout.kind：\`layered\`（按拓扑分列：门电路/流程/管道）、\`tree\`（根在左/上展开：思维导图/组织架构）、\`radial\`（放射状）、\`manual\`（节点自带 x/y）。dir 可选 LR/TB/RL/BT。
- nodes[].shape：rect/round/pill/circle/diamond/text/icon；门符号用 \`"gate":"and|or|nand|nor|xor|xnor|not|buf|mux"\`（画 IEEE 符号，入边数要符合 arity）。
- 自定义形状：\`"shape":{"custom":"M0,0 H40 L20,30 Z","w":40,"h":30}\`——path 只认 M/L/H/V/C/Q/A/Z 和数字。
- edges：{from,to,slot?,label?,dashed?,arrow?}；slot 指定连到目标第几个输入。有 gate 的节点自动做门级仿真，点输入节点翻转电平。
- 可选 state：\`"state":{"controls":[{"kind":"switch","id":"S","value":0},{"kind":"slider","id":"A","value":3,"min":0,"max":7}],"computed":[{"id":"Q","expr":"S==1 ? 0 : D[A]"}]}\`——控件渲染在图下方；原语 bind:"Q" 跟随值高亮。expr 支持三元/比较/逻辑/下标/+ - * / ^/sin cos sqrt exp log min max。

### prims — 自己定坐标的矢量原语

{"type":"prims","items":[{"p":"circle","cx":100,"cy":100,"r":50,"stroke":"primary"},{"p":"line","x1":100,"y1":100,"x2":100,"y2":30,"arrow":"end","stroke":"danger"},{"p":"text","x":100,"y":170,"t":"球面波","anchor":"middle"}]}

- p：circle(cx,cy,r)/rect(x,y,w,h,rx)/line(x1,y1,x2,y2,arrow)/path(d,arrow)/polygon(pts)/text(x,y,t,size,anchor,weight)/g(items,translate)。
- 颜色：#hex 或 token primary/text/muted/border/surface/danger/success/warning。坐标 ≤ 10000，原语 ≤ 400。

### program — 需要循环/字符串/数组运算时（沙箱只算数据）

当 prims 要"生成很多个元素"或"用公式算坐标/标签"时，写一段 JS，**return 一个 prims 数组**。JS 在沙箱里跑，只能返回 JSON，拿不到网络和 DOM。

{"type":"program","title":"正弦曲线 60 点","src":"var out=[]; for(var i=0;i<=60;i++){var x=i*5; out.push({p:'line',x1:x,y1:100-Math.sin(i/6)*60,x2:x+5,y2:100-Math.sin((i+1)/6)*60,stroke:'primary',sw:2});} return out;"}

- src 是函数体，必须以 \`return\` 结尾；返回值会被校验器当 prims 检查，不合法就降级成诊断。
- 没有 fetch / XMLHttpRequest / Worker / DOM；有 Math、数组、字符串、循环、闭包。
- 默认 2s 超时（timeoutMs 可设 200–5000），死循环会被终止。
- 交互仍用 state/bind，不在 JS 里挂回调。

### 预设（简单场景直接用）

- plot：{"type":"plot","expr":"a*sin(b*x)","params":[{"name":"a","value":1,"min":0,"max":3,"label":"振幅"}],"xMin":-6.28,"xMax":6.28}
- circuit（黑盒芯片）：{"type":"circuit","chip":"74LS151","logic":{"kind":"mux"},"inputs":[{"label":"D0","value":1}],"outputs":[{"label":"Q","value":0}]}
- card：{"type":"card","title":"结论","body":"一句话","tone":"success","buttons":[{"label":"生成报告","action":"make_report","payload":{"mode":"full"}}]}

**什么时候必须画**（命中任一条就画，不要只用文字解释）：
- 出现"随…变化 / 关系 / 分布 / 曲线 / 波形 / 特性" → plot 或 program
- 出现"范围 / 区间 / 极限 / 阈值 / 判据" → plot 或 prims（把区间标出来）
- 出现"结构 / 组成 / 层次 / 流程 / 时序 / 拓扑 / 状态机" → graph 或 prims
- 用户说"画出来 / 示意 / 看看 / 演示 / 对比一下" → 必须画
- 一张小卡胜过三段文字去描述结构；读者不该在脑子里拼图。

规则：一个围栏一个图；文字照常写在前后。选型：有"节点和连接"的概念用 graph；纯示意图手工摆点用 prims；要循环/算式生成大量元素用 program。`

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
  })

  on.call(ctx, 'agent/turn-stopping', (payload: {
    agent: { session: { id: unknown; header?: { parentSession?: unknown; version?: number } }; steer?: (message: unknown) => void }
    turn?: number
    signal?: { aborted?: boolean }
  }) => {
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
    try {
      agent.steer(message)
    } catch (error) {
      ctx.logger?.warn?.(`dsh-widget: fence repair steering failed (${error instanceof Error ? error.message : String(error)})`)
    }
  })
}

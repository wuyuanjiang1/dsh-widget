/**
 * 回合内自修复：把校验失败的 ```widget 围栏诊断 steer 回同一回合，让模型重发。
 *
 * 为什么需要：真实使用里没有人会打开浏览器替你验证，卡片必须自己发现坏掉并修。
 *
 * 边界：
 *  - 只处理「模型自己写过 widget 围栏」的回合；没有围栏就完全不介入。
 *  - 每回合最多一次修正，同一段围栏内容只修一次（按内容指纹去重），避免死循环。
 *  - 子会话（subagent）不介入：它的输出不直接给用户。
 *  - 回合被取消时不 steer。
 *
 * 校验复用与客户端**完全相同**的校验器（protocol/graph/prims/program），
 * 所以 Host 判失败的东西，浏览器里一定也渲染不出来。
 */
import { createHash } from 'node:crypto'
import { validateWidget } from '../shared/protocol.ts'
import { validateGraph } from '../shared/graph.ts'
import { validatePrims } from '../shared/prims.ts'
import { validateProgram } from '../shared/program.ts'
import { parseFirstJson } from '../shared/loose-json.ts'
import type { RuntimeResult } from './runtime-check.ts'

/** 运行时预检回调（由 Host 注入；测试里可传假的）。 */
export type RuntimeCheck = (src: string, names: string[], values: Record<string, number | string>) => RuntimeResult

/** 从 program 规格里取控件/参数的默认值，用于跑一次运行时预检。 */
function defaultsOf(spec: unknown): { names: string[]; values: Record<string, number | string> } {
  const names: string[] = []
  const values: Record<string, number | string> = {}
  const s = spec as { params?: { name?: unknown; value?: unknown }[]; state?: { controls?: { id?: unknown; value?: unknown }[] } }
  for (const p of s.params ?? []) {
    if (typeof p.name === 'string') { names.push(p.name); values[p.name] = typeof p.value === 'number' ? p.value : 0 }
  }
  for (const c of s.state?.controls ?? []) {
    if (typeof c.id === 'string') { names.push(c.id); values[c.id] = (c.value as number | string) ?? 0 }
  }
  return { names, values }
}

const TYPES = new Set(['math', 'circuit', 'plot', 'card', 'graph', 'prims', 'program'])

export type FenceFailure = { index: number; fingerprint: string; type: string; detail: string; excerpt: string }

/** 抽出正文里所有 ```widget 围栏（容忍 ```widget 后带空格/大小写）。 */
export function extractWidgetFences(text: string): string[] {
  const lines = text.split('\n')
  const bodies: string[] = []
  for (let i = 0; i < lines.length; i++) {
    // DSH 按首个词匹配语言。模型偶尔会像 HTML 演示一样在 widget 后追加标题。
    if (!/^\s*```+\s*widget(?:\s+[^`]*)?$/i.test(lines[i]!)) continue
    const body: string[] = []
    let j = i + 1
    while (j < lines.length && !/^\s*```+\s*$/.test(lines[j]!)) { body.push(lines[j]!); j++ }
    bodies.push(body.join('\n'))
    i = j
  }
  return bodies
}

function fingerprint(body: string): string {
  return createHash('sha1').update(body).digest('hex').slice(0, 10)
}

/** 与客户端 widgetOf 完全一致的判定顺序。 */
export function validateFenceBody(body: string): { ok: true; type: string } | { ok: false; type: string; detail: string } {
  const text = body.trim()
  if (text.length === 0) return { ok: false, type: '?', detail: '围栏是空的' }
  if (!text.startsWith('{')) return { ok: false, type: '?', detail: '围栏内容必须以 { 开头（这里是 JSON，不是代码）' }
  const loose = parseFirstJson(text)
  if (!loose.ok) return { ok: false, type: '?', detail: loose.error }
  const parsed: unknown = loose.value
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return { ok: false, type: '?', detail: '根节点必须是对象' }
  const type = (parsed as { type?: unknown }).type
  if (typeof type !== 'string') return { ok: false, type: '?', detail: '缺少 type 字段' }
  if (!TYPES.has(type)) return { ok: false, type, detail: `未知 type "${type}"（支持 ${[...TYPES].join(' / ')}）` }
  const result = type === 'program' ? validateProgram(parsed)
    : type === 'graph' ? validateGraph(parsed)
    : type === 'prims' ? validatePrims((parsed as { items?: unknown }).items ?? [])
    : validateWidget(parsed)
  if (!result.ok) return { ok: false, type, detail: result.error }
  return { ok: true, type }
}

/** 找出需要修正的围栏；已修正过的指纹跳过。 */
export function planRepair(text: string, corrected: ReadonlySet<string>, runtime?: RuntimeCheck): FenceFailure[] {
  const failures: FenceFailure[] = []
  extractWidgetFences(text).forEach((body, i) => {
    const fp = fingerprint(body)
    if (corrected.has(fp)) return
    const result = validateFenceBody(body)
    if (!result.ok) {
      failures.push({ index: i + 1, fingerprint: fp, type: result.type, detail: result.detail, excerpt: body.trim().slice(0, 160).replace(/\s+/g, ' ') })
      return
    }
    // 静态通过后再跑一次运行时预检：运行时报错同样会让用户看到坏卡
    if (runtime !== undefined && result.type === 'program') {
      const parsed = parseFirstJson(body)
      if (parsed.ok) {
        const { names, values } = defaultsOf(parsed.value)
        const r = runtime((parsed.value as { src?: string }).src ?? '', names, values)
        if (!r.ok) {
          failures.push({ index: i + 1, fingerprint: fp, type: result.type, detail: `运行时：${r.detail}`, excerpt: body.trim().slice(0, 160).replace(/\s+/g, ' ') })
        }
      }
    }
  })
  return failures
}

/** 组装 steer 的修正消息（模型看到的文本）。 */
export function buildCorrection(failures: readonly FenceFailure[]): string {
  const list = failures.map((f) => [
    `fence=${f.index} fingerprint=${f.fingerprint} type=${f.type}`,
    `error=${f.detail}`,
    `excerpt=${f.excerpt}`,
  ].join('\n')).join('\n\n')
  return [
    `[widget-repair ${failures.map((f) => '#' + f.fingerprint).join(' ')}]`,
    '',
    '上面这条回复里的 ```widget 围栏没能通过校验，用户看到的是错误提示而不是图。',
    '请**只重发修正后的围栏**：不要重复已经正常的正文，也不要改其他已经能渲染的卡片。',
    '',
    list,
    '',
    '常见原因：字段名拼错（应为 type/title/latex/src/state/params/nodes/edges/layout/items…）、',
    'type 不在 math/circuit/plot/card/graph/prims/program 之内、数值越界、',
    'program 的 src 没有 return 数组、prims 里出现未定义字段。',
  ].join('\n')
}

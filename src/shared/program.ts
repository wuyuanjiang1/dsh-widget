/**
 * program：模型写一段受限 JS，**只用于算数据**，不建 UI、不碰 DOM。
 *
 * 沙箱求值 → 返回一个 prims 数组 → 仍然过 validatePrims（第二道闸）→ 用现有渲染器画。
 *
 * 这解决的是"声明式补不完的程序化逻辑"：循环生成 N 个元素、字符串拼标签、
 * 数组运算求坐标。而交互仍然走 state/bind/action，不需要回调序列化。
 *
 * 信任边界：
 *  - JS 在 sandbox="allow-scripts"（无 same-origin）的 iframe 里，再套一层 Web Worker；
 *  - Worker 内先删掉 fetch/XHR/WebSocket/importScripts/Worker/navigator/location 等；
 *  - 父层计时器超时直接销毁 iframe（杀掉 Worker）；
 *  - 返回的 JSON 必须过 validatePrims，沙箱被穿也只能交出非法 JSON。
 */

export type ProgramParam = { name: string; value: number; min: number; max: number; step?: number; label?: string }
export type Program = { type: 'program'; title?: string; src: string; timeoutMs: number; params: ProgramParam[]; state?: unknown; width?: number; height?: number; note?: string }

export const PROGRAM_LIMITS = { src: 8000, timeoutMin: 200, timeoutMax: 5000, timeoutDefault: 2000, outBytes: 300000 } as const

export type ProgramResult = { ok: true; program: Program } | { ok: false; error: string }

export function validateProgram(raw: unknown): ProgramResult {
  const fail = (e: string): ProgramResult => ({ ok: false, error: e })
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return fail('program 必须是对象')
  const o = raw as Record<string, unknown>
  for (const k of Object.keys(o)) if (!['type', 'title', 'src', 'timeoutMs', 'params', 'state', 'width', 'height', 'note'].includes(k)) return fail(`program: 未知字段 "${k}"`)
  if (typeof o.src !== 'string') return fail('program.src 必须是字符串')
  const src = o.src.trim()
  if (src.length < 1) return fail('program.src 不能为空')
  if (src.length > PROGRAM_LIMITS.src) return fail(`program.src 超过 ${PROGRAM_LIMITS.src} 字符`)
  let timeoutMs: number = PROGRAM_LIMITS.timeoutDefault
  if (o.timeoutMs !== undefined) {
    const t = o.timeoutMs
    if (typeof t !== 'number' || !Number.isFinite(t) || t < PROGRAM_LIMITS.timeoutMin || t > PROGRAM_LIMITS.timeoutMax) return fail(`program.timeoutMs 需要 ${PROGRAM_LIMITS.timeoutMin}–${PROGRAM_LIMITS.timeoutMax}`)
    timeoutMs = Math.round(t)
  }
  const title = o.title === undefined ? undefined : (typeof o.title === 'string' && o.title.length <= 40 ? o.title : null)
  if (title === null) return fail('program.title 过长')
  // 参数：和 plot 的 params 同形，作为 src 里可直接引用的变量
  let params: ProgramParam[] = []
  if (o.params !== undefined) {
    if (!Array.isArray(o.params) || o.params.length > 4) return fail('program.params 最多 4 个')
    for (const raw of o.params) {
      if (typeof raw !== 'object' || raw === null) return fail('program.params[] 不是对象')
      const q = raw as Record<string, unknown>
      for (const k of Object.keys(q)) if (!['name', 'value', 'min', 'max', 'step', 'label'].includes(k)) return fail(`program.params[]: 未知字段 "${k}"`)
      const name = typeof q.name === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,15}$/.test(q.name) ? q.name : null
      if (name === null) return fail('program.params[].name 非法')
      if (name === 'P') return fail('program.params[].name 不能是 P')
      const value = q.value, min = q.min, max = q.max
      if (typeof value !== 'number' || typeof min !== 'number' || typeof max !== 'number' || !Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max)) return fail(`program.params[${name}] 需要数字 value/min/max`)
      if (max <= min || value < min || value > max) return fail(`program.params[${name}] 范围非法`)
      const step = q.step === undefined ? (max - min) / 100 : q.step
      if (typeof step !== 'number' || !Number.isFinite(step) || step <= 0) return fail(`program.params[${name}].step 非法`)
      const label = q.label === undefined ? name : (typeof q.label === 'string' && q.label.length <= 16 ? q.label : null)
      if (label === null) return fail(`program.params[${name}].label 过长`)
      params = [...params, { name, value, min, max, step, label }]
    }
  }
  let width: number | undefined
  if (o.width !== undefined) {
    const w = o.width
    if (typeof w !== 'number' || !Number.isFinite(w) || w < 240 || w > 900) return fail('program.width 需要 240–900')
    width = Math.round(w)
  }
  let height: number | undefined
  if (o.height !== undefined) {
    const h = o.height
    if (typeof h !== 'number' || !Number.isFinite(h) || h < 160 || h > 900) return fail('program.height 需要 160–900')
    height = Math.round(h)
  }
  const note = o.note === undefined ? undefined : (typeof o.note === 'string' && o.note.length <= 160 ? o.note : null)
  if (note === null) return fail('program.note 需要 ≤160 字符')
  return { ok: true, program: { type: 'program', title, src, timeoutMs, params, state: o.state, width, height, note } }
}

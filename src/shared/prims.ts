/**
 * primitive 协议：矢量绘图原语。这是整个 widget 的底座。
 *
 * 模型（或上层预设）写一串原语，渲染器编译成 SVG。坐标、颜色、线宽都是数据，
 * 没有脚本、没有外部资源、没有事件字符串。
 *
 * 单字母键是为了省 token；完整键名也接受（校验时归一化）。
 *
 * 安全边界：
 *  - path 的 d 只认 M/L/H/V/C/S/Q/T/A/Z + 数字 + 逗号/空格/负号/小数点；不认 url()/var() 之外的 CSS。
 *  - 颜色只认 #rgb/#rrggbb/#rrggbbaa 或主题 token 名（primary/text/muted/border/surface/danger/success/warning）。
 *  - 坐标绝对值 ≤ 10000；每张图原语数 ≤ 400；字符串长度有上限。
 *  - 没有任何字段能触发脚本或网络请求。
 */

import { placeTex } from './tex.ts'

export type ColorSpec = string // 校验时归一化为 #hex 或 var(--dsw-alias-*) ，渲染前再解析

export type Prim =
  | { p: 'circle'; cx: number; cy: number; r: number; stroke?: ColorSpec; fill?: ColorSpec; sw?: number; dash?: string | boolean; opacity?: number; bind?: string; on?: ColorSpec; off?: ColorSpec; label?: string }
  | { p: 'rect'; x: number; y: number; w: number; h: number; rx?: number; stroke?: ColorSpec; fill?: ColorSpec; sw?: number; dash?: string | boolean; opacity?: number; bind?: string; on?: ColorSpec; off?: ColorSpec }
  | { p: 'line'; x1: number; y1: number; x2: number; y2: number; fill?: 'none'; stroke?: ColorSpec; sw?: number; dash?: string | boolean; arrow?: 'end' | 'start' | 'both'; opacity?: number; bind?: string; on?: ColorSpec; off?: ColorSpec }
  | { p: 'path'; d: string; stroke?: ColorSpec; fill?: ColorSpec; sw?: number; dash?: string | boolean; arrow?: 'end' | 'start' | 'both'; opacity?: number; bind?: string; on?: ColorSpec; off?: ColorSpec }
  | { p: 'polygon'; pts: number[]; dash?: string | boolean; opacity?: number; stroke?: ColorSpec; fill?: ColorSpec; sw?: number; bind?: string; on?: ColorSpec; off?: ColorSpec }
  | { p: 'text'; x: number; y: number; t: string; size?: number; fill?: ColorSpec; anchor?: 'start' | 'middle' | 'end'; weight?: 'normal' | 'bold' | number; mono?: boolean; italic?: boolean; opacity?: number; len?: number; bind?: string; on?: ColorSpec; off?: ColorSpec }
  | { p: 'tex'; x: number; y: number; tex: string; size?: number; fill?: ColorSpec; anchor?: 'start' | 'middle' | 'end'; opacity?: number }
  | { p: 'g'; items: Prim[]; translate?: [number, number]; opacity?: number; bind?: string }

export const PRIM_LIMITS = { count: 400, coord: 10000, str: 120, dLen: 600, ptsCount: 64, textLen: 80, depth: 6 } as const

export type PrimResult = { ok: true; prims: Prim[] } | { ok: false; error: string }

const COLOR_TOKENS = new Set(['primary', 'text', 'muted', 'border', 'surface', 'surface2', 'danger', 'success', 'warning', 'accent', 'bg'])
const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/
const D_TOKEN = /^[MLHVCSQTAZmlhvcsqtaz]$/
const NUM = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/
const ID = /^[A-Za-z][A-Za-z0-9_]{0,15}$/
const KEY_ALIASES: Record<string, string> = { on: 'on', off: 'off', opacity: 'opacity', alpha: 'opacity', p: 'p', primitive: 'p', type: 'p', cx: 'cx', cy: 'cy', r: 'r', radius: 'r', x: 'x', y: 'y', w: 'w', h: 'h', width: 'w', height: 'h', rx: 'rx', x1: 'x1', y1: 'y1', x2: 'x2', y2: 'y2', stroke: 'stroke', color: 'stroke', fill: 'fill', sw: 'sw', 'stroke-width': 'sw', strokeWidth: 'sw', dash: 'dash', 'stroke-dasharray': 'dash', arrow: 'arrow', bind: 'bind', label: 'label', t: 't', text: 't', size: 'size', 'font-size': 'size', fontSize: 'size', anchor: 'anchor', 'text-anchor': 'anchor', weight: 'weight', 'font-weight': 'weight', mono: 'mono', italic: 'italic', items: 'items', translate: 'translate', pts: 'pts', points: 'pts', d: 'd', tex: 'tex', latex: 'tex', formula: 'tex', len: 'len' }
const ALLOWED_KEYS = new Set(Object.values(KEY_ALIASES))

class Err { constructor(public err: string) {} }
const isErr = (v: unknown): v is Err => v instanceof Err
function normColor(v: unknown, at: string): string | null | Err {
  if (v === undefined) return null
  if (typeof v !== 'string') return new Err(`${at}: 颜色必须是字符串`)
  const s = v.trim()
  if (s === 'none' || s === 'transparent') return s
  if (HEX.test(s)) return s
  if (COLOR_TOKENS.has(s)) return s
  if (/^var\(--dsw-alias-[a-z0-9-]+\)$/.test(s)) return s
  return new Err(`${at}: 颜色 "${s}" 不是 #hex 或主题 token`)
}

function normNum(v: unknown, at: string, opt: { min?: number; max?: number; def?: number } = {}): number | null | Err {
  if (v === undefined) return opt.def === undefined ? null : opt.def
  if (typeof v !== 'number' || !Number.isFinite(v)) return new Err(`${at}: 需要有限数字`)
  if (opt.min !== undefined && v < opt.min) return new Err(`${at}: 不能小于 ${opt.min}`)
  if (opt.max !== undefined && v > opt.max) return new Err(`${at}: 不能大于 ${opt.max}`)
  return v
}

/** SVG path d 校验：token 化后只认白名单命令和数字；坐标绝对值有上限。 */
export function validatePathD(d: unknown): string | null {
  if (typeof d !== 'string') return 'path.d 必须是字符串'
  if (d.length > PRIM_LIMITS.dLen) return `path.d 超过 ${PRIM_LIMITS.dLen} 字符`
  if (/NaN|Infinity/i.test(d)) return 'path.d 含 NaN/Infinity：计算坐标后要过滤非有限值（例如 sin(x)/x 在 x=0）'
  if (/[^MLHVCSQTAZmlhvcsqtaz0-9.,\s\-+eE]/.test(d)) return 'path.d 含非法字符'
  const toks = d.match(/[MLHVCSQTAZmlhvcsqtaz]|[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?/g)
  if (toks === null) return 'path.d 无法解析'
  let n = 0
  for (const t of toks) {
    if (D_TOKEN.test(t)) { n++; if (n > 80) return 'path.d 命令过多' ; continue }
    if (!NUM.test(t)) return `path.d 含非法 token "${t}"`
    if (Math.abs(parseFloat(t)) > PRIM_LIMITS.coord) return 'path.d 坐标超限'
  }
  return null
}

let budget = 0
function walk(raw: unknown, depth: number, at: string, out: Prim[]): string | null {
  if (depth > PRIM_LIMITS.depth) return `${at}: 嵌套超过 ${PRIM_LIMITS.depth} 层`
  if (--budget < 0) return `原语总数超过 ${PRIM_LIMITS.count}`
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return `${at}: 原语必须是对象`
  const o0 = raw as Record<string, unknown>
  const o: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(o0)) {
    const nk = KEY_ALIASES[k]
    if (nk === undefined) return `${at}: 未知字段 "${k}"`
    if (nk in o) return `${at}: 字段 "${k}" 与已有键重复`
    o[nk] = v
  }
  const p = o.p
  if (typeof p !== 'string') return `${at}: 缺少 p`
  // bind 支持两种形态：单变量 "Q"，或边 "from|to"（渲染器按 from 的值决定高亮）
  const BIND = /^[A-Za-z][A-Za-z0-9_]{0,15}(\|[A-Za-z][A-Za-z0-9_]{0,15})?$/
  const bind = o.bind === undefined ? undefined : (typeof o.bind === 'string' && BIND.test(o.bind) ? o.bind : null)
  if (bind === null) return `${at}: bind 非法`
  const stroke = normColor(o.stroke, `${at}.stroke`); if (isErr(stroke)) return stroke.err
  const fill = normColor(o.fill, `${at}.fill`); if (isErr(fill)) return fill.err
  const sw = normNum(o.sw, `${at}.sw`, { min: 0.1, max: 20 }); if (isErr(sw)) return sw.err
  // 宽容：接受 "5,4" 这类数字对，也接受 true / "dash" / "dashed" 这种"画虚线"的简写
  const dash = o.dash === undefined ? undefined
    : (o.dash === true || o.dash === 'dash' || o.dash === 'dashed' ? '5,4'
      : (o.dash === false || o.dash === 'solid' ? undefined
        : (typeof o.dash === 'string' && /^\d{1,3}([, ]\d{1,3}){0,3}$/.test(o.dash) ? o.dash : null)))
  if (dash === null) return `${at}.dash 非法（写 "5,4" 或 true）`
  if (dash === null) return `${at}.dash 非法（只认 "4,2" 这种数字对）`
  const arrow = o.arrow === undefined ? undefined : (o.arrow === 'end' || o.arrow === 'start' || o.arrow === 'both' ? o.arrow : null)
  if (arrow === null) return `${at}.arrow 非法`
  // bind 驱动时的亮/灭配色
  const onC = normColor(o.on, `${at}.on`); if (isErr(onC)) return onC.err
  const offC = normColor(o.off, `${at}.off`); if (isErr(offC)) return offC.err
  const onOff = { on: onC ?? undefined, off: offC ?? undefined }
  const opacity = normNum(o.opacity, `${at}.opacity`, { min: 0, max: 1 }); if (isErr(opacity)) return opacity.err

  switch (p) {
    case 'g': {
      if (!Array.isArray(o.items)) return `${at}: g 需要 items 数组`
      const items: Prim[] = []
      const sub: string | null = (() => { for (let i = 0; i < o.items.length; i++) { const e = walk(o.items[i], depth + 1, `${at}.items[${i}]`, items); if (e) return e } return null })()
      if (sub) return sub
      let translate: [number, number] | undefined
      if (o.translate !== undefined) { if (!Array.isArray(o.translate) || o.translate.length !== 2) return `${at}.translate 需要 [x,y]`; const tx = normNum(o.translate[0], `${at}.translate.x`, { min: -PRIM_LIMITS.coord, max: PRIM_LIMITS.coord }); const ty = normNum(o.translate[1], `${at}.translate.y`, { min: -PRIM_LIMITS.coord, max: PRIM_LIMITS.coord }); if (isErr(tx)) return tx.err; if (isErr(ty)) return ty.err; translate = [tx ?? 0, ty ?? 0] }
      out.push({ p: 'g', items, translate, opacity: opacity ?? undefined, bind }); return null
    }
    case 'circle': {
      const cx = normNum(o.cx, `${at}.cx`, { min: -PRIM_LIMITS.coord, max: PRIM_LIMITS.coord }); if (isErr(cx)) return cx.err; if (cx === null) return `${at}: circle 需要 cx`
      const cy = normNum(o.cy, `${at}.cy`, { min: -PRIM_LIMITS.coord, max: PRIM_LIMITS.coord }); if (isErr(cy)) return cy.err; if (cy === null) return `${at}: circle 需要 cy`
      const r = normNum(o.r, `${at}.r`, { min: 0, max: PRIM_LIMITS.coord }); if (isErr(r)) return r.err; if (r === null) return `${at}: circle 需要 r`
      const label = o.label === undefined ? undefined : (typeof o.label === 'string' && o.label.length <= PRIM_LIMITS.textLen ? o.label : null); if (label === null) return `${at}.label 过长`
      out.push({ p, cx, cy, r, stroke: stroke ?? undefined, fill: fill ?? undefined, sw: sw ?? undefined, dash, bind, ...onOff, opacity: opacity ?? undefined, label }); return null
    }
    case 'rect': {
      const x = normNum(o.x, `${at}.x`, { min: -PRIM_LIMITS.coord, max: PRIM_LIMITS.coord }); if (isErr(x)) return x.err; if (x === null) return `${at}: rect 需要 x`
      const y = normNum(o.y, `${at}.y`, { min: -PRIM_LIMITS.coord, max: PRIM_LIMITS.coord }); if (isErr(y)) return y.err; if (y === null) return `${at}: rect 需要 y`
      const w = normNum(o.w, `${at}.w`, { min: 0, max: PRIM_LIMITS.coord }); if (isErr(w)) return w.err; if (w === null) return `${at}: rect 需要 w`
      const h = normNum(o.h, `${at}.h`, { min: 0, max: PRIM_LIMITS.coord }); if (isErr(h)) return h.err; if (h === null) return `${at}: rect 需要 h`
      const rx = normNum(o.rx, `${at}.rx`, { min: 0, max: 200 }); if (isErr(rx)) return rx.err
      out.push({ p, x, y, w, h, rx: rx ?? undefined, stroke: stroke ?? undefined, fill: fill ?? undefined, sw: sw ?? undefined, dash, bind, ...onOff, opacity: opacity ?? undefined }); return null
    }
    case 'line': {
      const x1 = normNum(o.x1, `${at}.x1`, { min: -PRIM_LIMITS.coord, max: PRIM_LIMITS.coord }); if (isErr(x1)) return x1.err; if (x1 === null) return `${at}: line 需要 x1`
      const y1 = normNum(o.y1, `${at}.y1`, { min: -PRIM_LIMITS.coord, max: PRIM_LIMITS.coord }); if (isErr(y1)) return y1.err; if (y1 === null) return `${at}: line 需要 y1`
      const x2 = normNum(o.x2, `${at}.x2`, { min: -PRIM_LIMITS.coord, max: PRIM_LIMITS.coord }); if (isErr(x2)) return x2.err; if (x2 === null) return `${at}: line 需要 x2`
      const y2 = normNum(o.y2, `${at}.y2`, { min: -PRIM_LIMITS.coord, max: PRIM_LIMITS.coord }); if (isErr(y2)) return y2.err; if (y2 === null) return `${at}: line 需要 y2`
      out.push({ p, x1, y1, x2, y2, stroke: stroke ?? undefined, sw: sw ?? undefined, dash, arrow, bind, ...onOff, opacity: opacity ?? undefined }); return null
    }
    case 'path': {
      const e = validatePathD(o.d); if (e) return `${at}: ${e}`
      out.push({ p, d: o.d as string, stroke: stroke ?? undefined, fill: fill ?? undefined, sw: sw ?? undefined, dash, arrow, bind, ...onOff, opacity: opacity ?? undefined }); return null
    }
    case 'polygon': {
      // 宽容：既收数组 [x,y,x,y]，也收字符串 "60,44 470,44 500,90"
      const rawPts: unknown[] | null = Array.isArray(o.pts) ? o.pts
        : (typeof o.pts === 'string' ? (o.pts.match(/-?\d+\.?\d*/g) ?? []).map(Number) : null)
      if (rawPts === null || rawPts.length < 6 || rawPts.length > PRIM_LIMITS.ptsCount * 2 || rawPts.length % 2 !== 0) return `${at}: polygon.pts 需要 3–${PRIM_LIMITS.ptsCount} 个点对`
      const pts: number[] = []
      for (let i = 0; i < rawPts.length; i++) { const v = normNum(rawPts[i], `${at}.pts[${i}]`, { min: -PRIM_LIMITS.coord, max: PRIM_LIMITS.coord }); if (isErr(v)) return v.err; if (v === null) return `${at}.pts[${i}] 缺失`; pts.push(v) }
      out.push({ p, pts, stroke: stroke ?? undefined, fill: fill ?? undefined, sw: sw ?? undefined, dash, bind, ...onOff, opacity: opacity ?? undefined }); return null
    }
    case 'tex': {
      const x = normNum(o.x, `${at}.x`, { min: -PRIM_LIMITS.coord, max: PRIM_LIMITS.coord }); if (isErr(x)) return x.err; if (x === null) return `${at}: tex 需要 x`
      const y = normNum(o.y, `${at}.y`, { min: -PRIM_LIMITS.coord, max: PRIM_LIMITS.coord }); if (isErr(y)) return y.err; if (y === null) return `${at}: tex 需要 y`
      if (typeof o.tex !== 'string' || o.tex.length === 0 || o.tex.length > 400) return `${at}: tex 需要 1–400 字符的公式串`
      const size = normNum(o.size, `${at}.size`, { min: 6, max: 48, def: 15 }); if (isErr(size)) return size.err
      const anchor = o.anchor === 'start' || o.anchor === 'middle' || o.anchor === 'end' ? o.anchor : (o.anchor === undefined ? 'start' : null)
      if (anchor === null) return `${at}.anchor 非法`
      const placed = placeTex(o.tex, x, y, size as number, anchor)
      if ('error' in placed) return `${at}: 公式排版失败（${placed.error}）`
      for (const prim of placed.prims) {
        if (budget-- <= 0) return `原语数量超过上限（公式展开后）`
        out.push(prim)
      }
      return null
    }
    case 'text': {
      const x = normNum(o.x, `${at}.x`, { min: -PRIM_LIMITS.coord, max: PRIM_LIMITS.coord }); if (isErr(x)) return x.err; if (x === null) return `${at}: text 需要 x`
      const y = normNum(o.y, `${at}.y`, { min: -PRIM_LIMITS.coord, max: PRIM_LIMITS.coord }); if (isErr(y)) return y.err; if (y === null) return `${at}: text 需要 y`
      if (typeof o.t !== 'string' || o.t.length > PRIM_LIMITS.textLen) return `${at}: text.t 需要 1–${PRIM_LIMITS.textLen} 字符`
      const size = normNum(o.size, `${at}.size`, { min: 6, max: 72, def: 13 }); if (isErr(size)) return size.err
      const len = normNum(o.len, `${at}.len`, { min: 0, max: 4000 }); if (isErr(len)) return len.err
      const anchor = o.anchor === undefined ? undefined : (o.anchor === 'start' || o.anchor === 'middle' || o.anchor === 'end' ? o.anchor : null); if (anchor === null) return `${at}.anchor 非法`
      // 宽容：既收 normal/bold，也收 CSS 数字字重 100–900
      const weight = o.weight === undefined ? undefined
        : (o.weight === 'normal' || o.weight === 'bold' ? o.weight
          : (typeof o.weight === 'number' && o.weight >= 100 && o.weight <= 900 ? o.weight : null))
      if (weight === null) return `${at}.weight 非法（normal/bold 或 100–900）`
      const mono = o.mono === undefined ? undefined : (typeof o.mono === 'boolean' ? o.mono : null); if (mono === null) return `${at}.mono 必须是布尔`
      const italic = o.italic === undefined ? undefined : (typeof o.italic === 'boolean' ? o.italic : null); if (italic === null) return `${at}.italic 必须是布尔`
      out.push({ p, x, y, t: o.t, size: size as number, fill: fill ?? undefined, anchor, weight, mono, italic, len: len ?? undefined, bind, ...onOff, opacity: opacity ?? undefined }); return null
    }
    default: return `${at}: 未知原语 "${String(p)}"`
  }
}

export function validatePrims(raw: unknown): PrimResult {
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, error: 'prims 需要非空数组' }
  budget = PRIM_LIMITS.count
  const out: Prim[] = []
  for (let i = 0; i < raw.length; i++) { const e = walk(raw[i], 0, `prims[${i}]`, out); if (e) return { ok: false, error: e } }
  return { ok: true, prims: out }
}

/* ---------------- 颜色解析 ---------------- */

const TOKEN_VAR: Record<string, string> = {
  primary: '--dsw-alias-button-info-fill',
  text: '--dsw-alias-label-primary',
  muted: '--dsw-alias-label-secondary',
  border: '--dsw-alias-border-l2',
  surface: '--dsw-alias-bg-layer-1',
  surface2: '--dsw-alias-bg-layer-2',
  danger: '--dsw-static-red-500',
  success: '--dsw-static-green-500',
  warning: '--dsw-static-amber-500',
  accent: '--dsw-alias-button-info-fill',
  bg: '--dsw-alias-bg-base',
}
const TOKEN_FALLBACK: Record<string, string> = {
  primary: '#4d6bfe', text: '#1f2328', muted: '#6b7280', border: '#d4d7dc', surface: '#ffffff', surface2: '#f3f4f6', danger: '#d5484a', success: '#2fa36b', warning: '#e0902a', accent: '#4d6bfe', bg: '#ffffff',
}
/** 返回可直接写进 SVG attribute 的颜色值：hex 原样；token → var(--dsw-alias-*, fallback)。 */
export function resolveColor(c: string | undefined): string | undefined {
  if (c === undefined) return undefined
  if (c === 'none' || c === 'transparent' || c.startsWith('#') || c.startsWith('var(')) return c
  const v = TOKEN_VAR[c]; return v ? `var(${v}, ${TOKEN_FALLBACK[c] ?? '#000'})` : undefined
}

/**
 * 宽容校验：逐个原语校验，坏的丢掉、好的留下。
 * 一个 NaN 坐标不该让整张 40 个图元的卡全废——先渲染能渲染的，再说明丢了什么。
 */
export type PartialPrims = { prims: Prim[]; dropped: { index: number; error: string }[] }

export function validatePrimsPartial(raw: unknown[]): PartialPrims {
  const prims: Prim[] = []
  const dropped: { index: number; error: string }[] = []
  for (let i = 0; i < raw.length; i++) {
    if (prims.length >= PRIM_LIMITS.count) { dropped.push({ index: i, error: `超过 ${PRIM_LIMITS.count} 个原语上限` }); continue }
    const one = validatePrims([raw[i]])
    if (one.ok) prims.push(...one.prims)
    else dropped.push({ index: i, error: one.error })
  }
  return { prims, dropped }
}

/**
 * 渲染器：primitive → React SVG。所有几何都已校验；这里只做"画"。
 *
 * bind 语义：
 *   "Q"        → 该原语的视觉跟随 values.Q：1 高亮/填充，0 灰
 *   "from|to"  → 边，跟随 values.from
 *   对 text：bind 时显示该值的格式化文字（代替 t）
 */
import { createElement as h, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Prim } from '../shared/prims.ts'
import { plotNumber } from '../shared/protocol.ts'
import { resolveColor } from '../shared/prims.ts'
import type { StateSpec } from '../shared/state.ts'
import { validateState, evalState } from '../shared/state.ts'
import { BUILD_TAG } from './build-tag.ts'
import type { GraphSpec } from '../shared/graph.ts'
import { compileGraph, mindTree } from '../shared/graph.ts'
import { MindMap } from './mind-map.tsx'
import { useSelection } from './use-selection.ts'

const HOT = 'var(--dsw-alias-primary, #4d6bfe)'
const COLD = 'var(--dsw-alias-border, #d4d7dc)'

type Values = Record<string, number | string>

function isHot(bind: string | undefined, values: Values): boolean | null {
  if (bind === undefined) return null
  const key = bind.split('|')[0]!
  const v = values[key]
  return v === undefined ? null : Number(v) === 1
}

function renderPrim(p: Prim, values: Values, key: number): ReactNode {
  const hot = isHot('bind' in p ? p.bind : undefined, values)
  const opacity = 'opacity' in p && p.opacity !== undefined ? p.opacity : undefined
  // bind 亮/灭配色：on/off 覆盖默认的 primary / 原色
  const onC = 'on' in p ? resolveColor(p.on) : undefined
  const offC = 'off' in p ? resolveColor(p.off) : undefined
  const hotColor = onC ?? HOT
  const coldColor = (orig: string | undefined) => offC ?? orig
  const strokeOf = (def: string) => {
    const color='stroke' in p ? resolveColor(p.stroke) : undefined
    return hot === true ? hotColor : (hot === false ? coldColor(color) ?? def : color ?? def)
  }
  switch (p.p) {
    case 'circle': {
      const fill = hot === true ? hotColor : (hot === false ? coldColor(resolveColor(p.fill)) ?? 'none' : resolveColor(p.fill) ?? 'none')
      return h('circle', { key, opacity, cx: p.cx, cy: p.cy, r: p.r, fill: fill ?? 'none', stroke: strokeOf('currentColor'), strokeWidth: p.sw ?? 1.5, strokeDasharray: p.dash })
    }
    case 'rect': {
      const fill = hot === true ? hotColor : (hot === false ? coldColor(resolveColor(p.fill)) ?? 'none' : resolveColor(p.fill) ?? 'none')
      return h('rect', { key, opacity, x: p.x, y: p.y, width: p.w, height: p.h, rx: p.rx, fill: fill ?? 'none', stroke: strokeOf('currentColor'), strokeWidth: p.sw ?? 1.5, strokeDasharray: p.dash })
    }
    case 'line': {
      const stroke = hot === true ? hotColor : (hot === false ? coldColor(resolveColor(p.stroke)) ?? COLD : resolveColor(p.stroke) ?? COLD)
      const marker = p.arrow ? h(Arrow, { key: 'a', id: `${key}`, dir: p.arrow, color: stroke }) : null
      return h('g', { key }, marker, h('line', { opacity, fill: 'none', x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2, stroke, strokeWidth: p.sw ?? 1.5, strokeDasharray: p.dash, markerEnd: p.arrow === 'end' || p.arrow === 'both' ? `url(#ar${key})` : undefined, markerStart: p.arrow === 'start' || p.arrow === 'both' ? `url(#ars${key})` : undefined }))
    }
    case 'path': {
      const stroke = hot === true ? hotColor : (hot === false ? coldColor(resolveColor(p.stroke)) ?? COLD : resolveColor(p.stroke) ?? COLD)
      const fill = hot === true ? hotColor : (hot === false ? coldColor(resolveColor(p.fill)) ?? 'none' : resolveColor(p.fill) ?? 'none')
      return h('g', { key }, p.arrow ? h(Arrow, { key: 'a', id: `${key}`, dir: p.arrow, color: stroke }) : null, h('path', { opacity, d: p.d, fill: fill ?? 'none', stroke: p.stroke === 'none' && !hot ? 'none' : stroke, strokeWidth: p.sw ?? 1.5, strokeDasharray: p.dash, markerEnd: p.arrow === 'end' || p.arrow === 'both' ? `url(#ar${key})` : undefined, markerStart: p.arrow === 'start' || p.arrow === 'both' ? `url(#ars${key})` : undefined, strokeLinejoin: 'round' }))
    }
    case 'polygon': {
      const fill = hot === true ? hotColor : (hot === false ? coldColor(resolveColor(p.fill)) ?? 'none' : resolveColor(p.fill) ?? 'none')
      return h('polygon', { key, opacity, points: p.pts.reduce<string[]>((acc, v, i) => { if (i % 2 === 0) acc.push(`${v},${p.pts[i + 1]}`); return acc }, []).join(' '), fill: fill ?? 'none', stroke: strokeOf('currentColor'), strokeWidth: p.sw ?? 1.5, strokeDasharray: p.dash })
    }
    case 'text': {
      const v = p.bind !== undefined ? values[p.bind] : undefined
      const t = v === undefined ? p.t : (p.t && p.t !== p.bind ? `${p.t} ${v}` : String(v))
      const fill = hot === true ? hotColor : (hot === false ? coldColor(resolveColor(p.fill)) ?? 'currentColor' : resolveColor(p.fill) ?? 'currentColor')
      return h('text', { key, opacity, x: p.x, y: p.y, fontSize: p.size, fill, textAnchor: p.anchor ?? 'start', fontWeight: p.weight ?? 'normal', fontFamily: p.mono ? 'ui-monospace, SFMono-Regular, Menlo, monospace' : 'inherit', fontStyle: p.italic ? 'italic' : 'normal', textLength: p.len, lengthAdjust: p.len !== undefined ? 'spacingAndGlyphs' : undefined }, t)
    }
    case 'g': return h('g', { key, transform: p.translate ? `translate(${p.translate[0]},${p.translate[1]})` : undefined }, p.items.map((c, i) => renderPrim(c, values, i)))
  }
}

function Arrow({ id, dir, color }: { id: string; dir: string; color: string }) {
  const mk = (mid: string, refX: number, orient: string) => h('marker', { id: mid, markerWidth: 8, markerHeight: 8, refX, refY: 4, orient, markerUnits: 'strokeWidth' }, h('path', { d: 'M0,0 L8,4 L0,8 Z', fill: color }))
  return h('defs', null, (dir === 'end' || dir === 'both') ? mk(`ar${id}`, 8, 'auto') : null, (dir === 'start' || dir === 'both') ? mk(`ars${id}`, 0, 'auto-start-reverse') : null)
}

/** 计算 viewBox：遍历所有原语的包围盒，留边距。 */
function bounds(prims: Prim[]): { x: number; y: number; w: number; h: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  const visit = (p: Prim, dx = 0, dy = 0) => {
    const ex = (x: number) => x + dx, ey = (y: number) => y + dy
    switch (p.p) {
      case 'circle': x0 = Math.min(x0, ex(p.cx - p.r)); y0 = Math.min(y0, ey(p.cy - p.r)); x1 = Math.max(x1, ex(p.cx + p.r)); y1 = Math.max(y1, ey(p.cy + p.r)); break
      case 'rect': x0 = Math.min(x0, ex(p.x)); y0 = Math.min(y0, ey(p.y)); x1 = Math.max(x1, ex(p.x + p.w)); y1 = Math.max(y1, ey(p.y + p.h)); break
      case 'line': x0 = Math.min(x0, ex(p.x1), ex(p.x2)); y0 = Math.min(y0, ey(p.y1), ey(p.y2)); x1 = Math.max(x1, ex(p.x1), ex(p.x2)); y1 = Math.max(y1, ey(p.y1), ey(p.y2)); break
      case 'path': { for (const m of p.d.matchAll(/(-?\d+\.?\d*)[ ,](-?\d+\.?\d*)/g)) { const x = ex(+m[1]!), y = ey(+m[2]!); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) } break }
      case 'polygon': for (let i = 0; i < p.pts.length; i += 2) { x0 = Math.min(x0, ex(p.pts[i]!)); y0 = Math.min(y0, ey(p.pts[i + 1]!)); x1 = Math.max(x1, ex(p.pts[i]!)); y1 = Math.max(y1, ey(p.pts[i + 1]!)) } break
      case 'text': {
        const size=p.size ?? 13
        x0 = Math.min(x0, ex(p.x)); y0 = Math.min(y0, ey(p.y - size))
        x1 = Math.max(x1, ex(p.x + p.t.length * size * 0.7)); y1 = Math.max(y1, ey(p.y + 4)); break
      }
      case 'g': for (const c of p.items) visit(c, dx + (p.translate?.[0] ?? 0), dy + (p.translate?.[1] ?? 0)); break
    }
  }
  for (const p of prims) visit(p)
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: 200, h: 100 }
  return { x: x0 - 8, y: y0 - 8, w: x1 - x0 + 16, h: y1 - y0 + 16 }
}

/* ---------------- 门电路仿真 ---------------- */

function gateEval(kind: string, ins: number[]): 0 | 1 {
  switch (kind) {
    case 'and': return ins.every((v) => v === 1) ? 1 : 0
    case 'or': return ins.some((v) => v === 1) ? 1 : 0
    case 'nand': return ins.every((v) => v === 1) ? 0 : 1
    case 'nor': return ins.some((v) => v === 1) ? 0 : 1
    case 'xor': return (ins.reduce((a, b) => a + b, 0) & 1) as 0 | 1
    case 'xnor': return ((ins.reduce((a, b) => a + b, 0) & 1) ^ 1) as 0 | 1
    case 'not': return ins[0] === 1 ? 0 : 1
    case 'buf': return ins[0] === 1 ? 1 : 0
    case 'mux': { const [d0, d1, sel] = ins; return (sel === 1 ? d1 : d0) === 1 ? 1 : 0 }
    default: return 0
  }
}

/** 对 graph 做门级仿真：有 gate 的节点按拓扑求值；无 gate 的节点保持用户输入值。 */
export function simulateGraph(spec: GraphSpec, inputVals: Record<string, 0 | 1>): Values {
  const gateNodes = new Set(spec.nodes.filter((n) => n.gate !== undefined).map((n) => n.id))
  if (gateNodes.size === 0) return {}
  const fanIn: Record<string, string[]> = {}
  for (const e of spec.edges) if (gateNodes.has(e.to)) { fanIn[e.to] ??= []; fanIn[e.to]![e.slot ?? fanIn[e.to]!.length] = e.from }
  const values: Values = {}
  for (const n of spec.nodes) if (!gateNodes.has(n.id)) values[n.id] = inputVals[n.id] ?? 0
  const indeg: Record<string, number> = {}
  for (const id of gateNodes) indeg[id] = (fanIn[id] ?? []).filter((x) => x !== undefined && gateNodes.has(x)).length
  const q = [...gateNodes].filter((id) => indeg[id] === 0)
  while (q.length) {
    const id = q.shift()!
    const ins = (fanIn[id] ?? []).filter((x): x is string => x !== undefined).map((s) => Number(values[s] ?? 0))
    values[id] = gateEval(spec.nodes.find((n) => n.id === id)!.gate!, ins)
    for (const g of gateNodes) if ((fanIn[g] ?? []).includes(id) && --indeg[g] === 0) q.push(g)
  }
  return values
}

/* ---------------- 组件 ---------------- */

export function PrimView({ prims, state, graph, controls = true, bare = false, canvas, natural = false }: { prims: Prim[]; state: unknown; graph?: GraphSpec; controls?: boolean; bare?: boolean; canvas?: { width?: number; height?: number }; natural?: boolean }) {
  // 画布高度：模型声明优先；否则按**首次渲染**的固有比例锁定，之后切控件不再跳
  const svgRef = useRef<SVGSVGElement>(null)
  const [lockedH, setLockedH] = useState<number | null>(null)
  const st = useMemo(() => (state === undefined ? undefined : validateState(state)), [state])
  const [ctrl, setCtrl] = useSelection<Record<string, number | string>>('controls', () => Object.fromEntries((st?.ok ? st.spec.controls : []).map((c) => [c.id, c.value])))
  const [gateIn, setGateIn] = useState<Record<string, 0 | 1>>(() => Object.fromEntries((graph?.nodes ?? []).filter((n) => n.gate === undefined).map((n) => [n.id, 0])))
  const values = useMemo<Values>(() => {
    const v: Values = {}
    if (graph !== undefined) Object.assign(v, simulateGraph(graph, gateIn))
    if (st?.ok) { const e = evalState(st.spec, ctrl, {}); Object.assign(v, e.values) }
    return v
  }, [graph, gateIn, st, ctrl])
  const autoBB = useMemo(() => bounds(prims), [prims])
  // 声明了画布 → 坐标系就是 0 0 W H（模型在哪个空间画就在哪个空间显示，加标注也不会重排）
  const declared = canvas?.width !== undefined && canvas?.height !== undefined
    ? { x: 0, y: 0, w: canvas.width, h: canvas.height }
    : null
  // 坐标系在首帧定一次就冻结：声明画布 ∪ 实际内容（防止模型坐标超出画布被裁），
  // 之后无论加标注还是切控件都不再改 viewBox —— 图不会跳。
  const frozenRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null)
  if (frozenRef.current === null) {
    if (declared === null) frozenRef.current = autoBB
    else {
      const x0 = Math.min(declared.x, autoBB.x)
      const y0 = Math.min(declared.y, autoBB.y)
      const x1 = Math.max(declared.x + declared.w, autoBB.x + autoBB.w)
      const y1 = Math.max(declared.y + declared.h, autoBB.y + autoBB.h)
      frozenRef.current = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
    }
  }
  // 文本里出现 NaN/undefined/Infinity —— 模型算错时最常见的表现，提示但不阻塞渲染
  const badText = useMemo(() => {
    const hits = new Set<string>()
    const walk = (list: Prim[]): void => {
      for (const q of list) {
        if (q.p === 'text' && /NaN|undefined|Infinity/.test(q.t)) hits.add(q.t.slice(0, 20))
        else if (q.p === 'g') walk(q.items)
      }
    }
    walk(prims)
    return hits.size === 0 ? null : [...hits].slice(0, 2).join('；')
  }, [prims])
  const bb = frozenRef.current
  useLayoutEffect(() => {
    if (declared !== null || lockedH !== null) return
    const svg = svgRef.current
    const parent = svg?.parentElement
    if (svg === null || parent === null || parent === undefined) return
    const w = parent.clientWidth || 520
    if (w === 0 || bb.w === 0) return
    setLockedH(Math.min(400, Math.max(140, Math.round((w * bb.h) / bb.w))))
  }, [prims, declared, lockedH, bb])
  const onSvgClick = (ev: React.MouseEvent<SVGSVGElement>) => {
    // 点击无 gate 的节点区域翻转其输入（通过 data-bind 命中）
    const t = (ev.target as Element).closest?.('[data-bind]') as Element | null
    const bind = t?.getAttribute('data-bind')
    if (bind === null || bind === undefined || bind.includes('|')) return
    if (graph !== undefined && graph.nodes.some((n) => n.id === bind && n.gate === undefined)) setGateIn((s) => ({ ...s, [bind]: s[bind] === 1 ? 0 : 1 }))
  }
  return h('div', { className: bare ? 'wt-bare' : 'wt-root' },
    h('svg', { ref: svgRef, className: 'wt-prims', preserveAspectRatio: 'xMidYMid meet', style: natural ? { width: `${Math.ceil(bb.w)}px`, height: `${Math.ceil(bb.h)}px`, maxWidth: 'none' } : (declared !== null ? { aspectRatio: `${bb.w} / ${bb.h}`, height: 'auto' } : { height: lockedH ?? undefined }), viewBox: `${bb.x} ${bb.y} ${bb.w} ${bb.h}`, role: 'img', onClick: graph !== undefined && graph.nodes.some((n) => n.gate !== undefined) ? onSvgClick : undefined },
      prims.map((p, i) => h('g', { key: i, 'data-bind': 'bind' in p ? p.bind : undefined }, renderPrim(p, values, i)))),
    controls && st?.ok && st.spec.controls.length ? h('div', { className: 'wt-controls' }, st.spec.controls.map((c) => h(Control, { key: c.id, c, value: ctrl[c.id], onChange: (v) => setCtrl((s) => ({ ...s, [c.id]: v })) }))) : null,
    badText !== null ? h('div', { className: 'wt-warn wt-nan-warn' }, `数值异常：${badText}`) : null,
    bare ? null : h('div', { className: 'wt-tag' }, `widget ${BUILD_TAG}`),
  )
}

function Control({ c, value, onChange }: { c: import('../shared/state.ts').Control; value: number | string | undefined; onChange: (v: number | string) => void }) {
  switch (c.kind) {
    case 'buttons': return h('div', null,
      c.label ? h('div', { className: 'wt-ctl-label' }, c.label) : null,
      h('div', { className: 'wt-btns', style: { gridTemplateColumns: `repeat(${c.columns ?? 4}, 1fr)` } },
        c.options.map((o) => h('button', {
          key: String(o.value), type: 'button', 'aria-pressed': String(o.value === value),
          onClick: () => onChange(o.value),
        }, o.label))))
    case 'switch': return h('label', { className: 'wt-slider' }, h('span', null, c.label ?? c.id), h('input', { type: 'checkbox', checked: value === 1, onChange: (e) => onChange(e.currentTarget.checked ? 1 : 0) }), h('span', { className: 'vv' }, value === 1 ? '1' : '0'))
    case 'slider': return h('label', { className: 'wt-slider' }, h('span', null, c.label ?? c.id),
      h('input', { type: 'range', min: c.min, max: c.max, step: c.step, value: value as number, onChange: (e) => onChange(e.currentTarget.valueAsNumber) }),
      h('span', { className: 'vv' }, plotNumber(Number(value))))
    case 'select': return h('label', { className: 'wt-slider' }, h('span', null, c.label ?? c.id), h('select', { value: value as string, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.currentTarget.value) }, c.options.map((o) => h('option', { key: o, value: o }, o))), h('span', { className: 'vv' }))
  }
}

export function GraphView({ spec, onAction }: { spec: GraphSpec; onAction: (a: string, p: Record<string, unknown>) => void }) {
  const legacy = (spec.layout.kind === 'tree' || spec.layout.kind === 'radial')
    && /思维导图|脑图|mind[ -]?map/i.test(spec.title ?? '')
    && !spec.state && !spec.nodes.some(n => n.gate) && !spec.edges.some(e => e.label)
  if (legacy || spec.layout.kind === 'mindmap') {
    const root = mindTree(spec.nodes, spec.edges)
    if (root) return h(MindMap, { root, spec })
  }
  return h(StaticGraph, { spec })
}

function StaticGraph({ spec }: { spec: GraphSpec }) {
  const compiled = useMemo(() => compileGraph(spec), [spec])
  // 宽度超过卡片就按自然尺寸渲染 + 横向滚动，避免整张缩到看不清
  // 缩放比低于 0.75 时字号就小到看不清了 —— 宁可横向滚动也不缩
  const wide = useMemo(() => {
    const b = bounds(compiled.prims)
    const scale = Math.min(1, 520 / Math.max(1, b.w))
    return scale < 0.75 || spec.nodes.length > 12
  }, [compiled, spec.nodes.length])
  return h(PrimView, { prims: compiled.prims, state: spec.state, graph: spec, natural: wide })
}

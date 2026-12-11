/**
 * 三个受控渲染组件。输入类型来自 protocol.ts（已通过 validateWidget）。
 * 不接收任意 HTML/JS；所有交互都是本地状态，只有 action 走 onAction 回传。
 */
import { createElement as h, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Circuit, Plot, Card, CircuitPin } from '../shared/protocol.ts'
import { compileExprDiag, evalLogic } from '../shared/protocol.ts'
import { validatePrims } from '../shared/prims.ts'
import { jsExprToTex } from '../shared/tex.ts'
import { PrimView } from './prim-view.tsx'
import { MathView } from './math-view.tsx'

/* ---------------- circuit ---------------- */

function useWires(deps: unknown[]) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [paths, setPaths] = useState<{ d: string; cls: string }[]>([])
  const [tick, setTick] = useState(0)
  useLayoutEffect(() => {
    const svg = svgRef.current; if (svg === null) return
    const wrap = svg.parentElement; if (wrap === null) return
    const W = wrap.offsetWidth, H = wrap.offsetHeight
    if (W === 0 || H === 0) return // 尚未布局：保持上一次
    // 用 offsetLeft/offsetTop 链累加到 wrap，避免 getBoundingClientRect 在隐藏/未布局时返回 0
    const pos = (el: Element) => {
      let x = 0, y = 0, n: Element | null = el
      while (n !== null && n !== wrap) { x += (n as HTMLElement).offsetLeft; y += (n as HTMLElement).offsetTop; n = n.offsetParent as Element | null }
      return { x, y, w: (el as HTMLElement).offsetWidth, h: (el as HTMLElement).offsetHeight }
    }
    const chip = wrap.querySelector('.wt-chip'); if (chip === null) return
    const c = pos(chip)
    const list: { d: string; cls: string }[] = []
    wrap.querySelectorAll<HTMLElement>('.wt-pin').forEach((pin) => {
      const r = pos(pin); const y = r.y + r.h / 2
      const pt = pin.querySelector('.pt'); if (pt === null) return
      const p = pos(pt); const px = p.x + p.w / 2
      if (pin.dataset.side === 'left') {
        list.push({ d: `M${px},${y} L${c.x},${y}`, cls: pin.dataset.sel === '1' ? 'hot' : '' })
      } else {
        const x0 = c.x + c.w; const mid = (x0 + px) / 2; const cy = c.y + c.h / 2
        list.push({ d: `M${x0},${cy} L${mid},${cy} L${mid},${y} L${px},${y}`, cls: `q${pin.dataset.lit === '1' ? ' lit' : ''}` })
      }
    })
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
    setPaths(list)
  }, [...deps, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  // 首次挂载 / 窗口缩放 / 字体加载导致布局变化时重算坐标
  useLayoutEffect(() => {
    const svg = svgRef.current; const wrap = svg?.parentElement; if (wrap === null || wrap === undefined) return
    let last = ''
    const ro = new ResizeObserver(() => {
      const key = wrap.offsetWidth + 'x' + wrap.offsetHeight
      if (key === last) return          // 尺寸没变不触发（避免 RO → render → RO 自循环）
      last = key
      setTick((t) => t + 1)
    })
    ro.observe(wrap)
    return () => ro.disconnect()
  }, [])
  return { svgRef, paths }
}

export function CircuitView({ spec, onAction }: { spec: Circuit; onAction: (action: string, payload: Record<string, unknown>) => void }) {
  const [sel, setSel] = useState(() => Math.min(0, spec.inputs.length - 1))
  const [vals, setVals] = useState<number[]>(() => spec.inputs.map((p) => p.value))
  const [sent, setSent] = useState(false)
  const isMux = spec.logic.kind === 'mux'
  const outVals = useMemo(() => {
    if (isMux) { const q = vals[sel] ?? 0; return spec.outputs.map((_, i) => (i === 0 ? q : 1 - q)) }
    const vars: Record<string, number> = Object.create(null); spec.inputs.forEach((p, i) => { vars[p.label] = vals[i] ?? 0 })
    return spec.outputs.map((_, i) => { const e = evalLogic((spec.logic as { expr: string }).expr, vars); if (e === null) return 0; return (e >> i) & 1 })
  }, [sel, vals, spec, isMux])
  const { svgRef, paths } = useWires([sel, vals, spec])
  const toggle = (i: number) => {
    if (isMux) setSel(i); else setVals((v) => v.map((x, j) => (j === i ? 1 - x : x)))
    setSent(false)
  }
  return h('div', { className: 'wt-root' },
    spec.title ? h('div', { className: 'wt-title' }, spec.title) : null,
    h('div', { className: 'wt-sub' }, isMux ? '点击左侧引脚选通，输出随之变化' : '点击左侧引脚翻转电平，输出按逻辑表达式实时计算'),
    h('div', { className: 'wt-wrap' },
      h('svg', { className: 'wt-wires', ref: svgRef }, paths.map((p, i) => h('path', { key: i, d: p.d, className: p.cls }))),
      h('div', { className: 'wt-pins' }, spec.inputs.map((p, i) => h('button', { key: i, className: `wt-pin tog${i === sel && isMux ? ' sel' : ''}`, 'data-side': 'left', 'data-sel': i === sel && isMux ? '1' : '0', onClick: () => toggle(i), title: isMux ? `选通 ${p.label}` : `翻转 ${p.label}` },
        h('span', { className: 'n' }, p.label), h('span', { className: 'v' }, String(vals[i])), h('span', { className: 'pt' })))),
      h('div', { className: 'wt-chip' }, h('div', { className: 'nm' }, spec.chip), h('div', { className: 'st' }, isMux ? 'MUX' : (spec.logic as { expr: string }).expr)),
      h('div', { className: 'wt-outs' }, spec.outputs.map((p, i) => h('div', { key: i, className: `wt-out${outVals[i] ? ' lit' : ''}`, 'data-side': 'right', 'data-lit': outVals[i] ? '1' : '0' },
        h('span', { className: 'pt' }), h('span', { className: 'lamp' }), h('span', { className: 'nm' }, p.label), h('span', { className: 'v' }, String(outVals[i]))))),
    ),
    spec.action ? h('div', { className: 'wt-actions' }, h('button', { className: 'wt-btn wt-primary', onClick: () => { onAction(spec.action!, { inputs: vals, outputs: outVals, selected: isMux ? spec.inputs[sel]?.label : undefined }); setSent(true) } }, '把当前状态发给模型'), sent ? h('span', { className: 'wt-sent' }, '已发送') : null) : null,
    h(Tag),
  )
}

/* ---------------- plot ---------------- */

function Formula({ tex }: { tex: string }) {
  const prims = useMemo(() => {
    const v = validatePrims([{ p: 'tex', x: 0, y: 0, tex, size: 16 }])
    return v.ok ? v.prims : null
  }, [tex])
  if (prims === null) return h('div', { className: 'wt-sub' }, tex)
  return h('div', { className: 'wt-formula' }, h(PrimView, { prims, state: undefined, controls: false, bare: true, natural: true }))
}

export function PlotView({ spec }: { spec: Plot }) {
  // 声明了 height 就固定；否则按 560×240 的固有比例算出高度并锁定
  const declaredH = (spec as { height?: number }).height
  const plotH = declaredH ?? Math.round((520 * 240) / 560)
  const [pv, setPv] = useState<Record<string, number>>(() => Object.fromEntries((spec.params ?? []).map((p) => [p.name, p.value])))
  const compiled = useMemo(() => compileExprDiag(spec.expr, (spec.params ?? []).map((p) => p.name)), [spec])
  const fn = compiled.ok ? compiled.fn : null
  const failReason = !compiled.ok ? compiled.reason : ''
  const W = 560, H = 240, PL = 40, PR = 12, PT = 12, PB = 26
  const pts = useMemo(() => {
    const xs: number[] = []; const ys: number[] = []
    for (let i = 0; i <= 240; i++) { const x = spec.xMin + ((spec.xMax - spec.xMin) * i) / 240; const y = fn === null ? null : fn({ x, ...pv }); if (y !== null) { xs.push(x); ys.push(y) } }
    let yMin = spec.yMin ?? Math.min(...ys), yMax = spec.yMax ?? Math.max(...ys)
    if (yMin === yMax) { yMin -= 1; yMax += 1 }
    const sx = (x: number) => PL + ((x - spec.xMin) / (spec.xMax - spec.xMin)) * (W - PL - PR)
    const sy = (y: number) => H - PB - ((y - yMin) / (yMax - yMin)) * (H - PT - PB)
    return { path: xs.map((x, i) => `${i ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(ys[i]!).toFixed(1)}`).join(' '), yMin, yMax, sy, sx }
  }, [fn, pv, spec, compiled])
  const ticks = (a: number, b: number, n = 5) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)
  const fmt = (n: number) => (Math.abs(n) >= 100 || (Math.abs(n) < 0.01 && n !== 0) ? n.toExponential(1) : +n.toFixed(3) + '')
  return h('div', { className: 'wt-root' },
    spec.title ? h('div', { className: 'wt-title' }, spec.title) : null,
    h(MathView, { latex: (spec as { formula?: string }).formula ?? `y = ${jsExprToTex(spec.expr)}`, display: true }),
    h('svg', { className: 'wt-plot', preserveAspectRatio: 'xMidYMid meet', style: { height: plotH }, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `函数图 y = ${spec.expr}` },
      ticks(pts.yMin, pts.yMax).map((y) => h('line', { key: `gy${y}`, className: 'grid', x1: PL, x2: W - PR, y1: pts.sy(y), y2: pts.sy(y) })),
      ticks(spec.xMin, spec.xMax).map((x) => h('line', { key: `gx${x}`, className: 'grid', x1: pts.sx(x), x2: pts.sx(x), y1: PT, y2: H - PB })),
      h('line', { className: 'axis', x1: pts.sx(spec.xMin), x2: pts.sx(spec.xMax), y1: pts.sy(0) >= PT && pts.sy(0) <= H - PB ? pts.sy(0) : H - PB, y2: pts.sy(0) >= PT && pts.sy(0) <= H - PB ? pts.sy(0) : H - PB }),
      h('line', { className: 'axis', x1: pts.sx(0) >= PL && pts.sx(0) <= W - PR ? pts.sx(0) : PL, x2: pts.sx(0) >= PL && pts.sx(0) <= W - PR ? pts.sx(0) : PL, y1: PT, y2: H - PB }),
      pts.path ? h('path', { className: 'curve', d: pts.path }) : h('text', { x: W / 2, y: H / 2, textAnchor: 'middle' }, `表达式无法求值：${failReason || (fn && 'reason' in fn ? (fn as { reason: () => string }).reason() : '') || '所有采样点均返回 null'}`),
      ticks(pts.yMin, pts.yMax).map((y) => h('text', { key: `ty${y}`, x: PL - 6, y: pts.sy(y) + 3, textAnchor: 'end' }, fmt(y))),
      ticks(spec.xMin, spec.xMax).map((x) => h('text', { key: `tx${x}`, x: pts.sx(x), y: H - 8, textAnchor: 'middle' }, fmt(x)))),
    (spec.params ?? []).map((p) => h('label', { key: p.name, className: 'wt-slider' },
      h('span', null, p.label), h('input', { type: 'range', min: p.min, max: p.max, step: p.step, value: pv[p.name], onChange: (e) => { const val = +e.currentTarget.value; setPv((v) => ({ ...v, [p.name]: val })) } }), h('span', { className: 'vv' }, fmt(pv[p.name]!)))),
    h(Tag),
  )
}

/* ---------------- card ---------------- */

export function CardView({ spec, onAction }: { spec: Card; onAction: (action: string, payload: Record<string, unknown>) => void }) {
  const [sent, setSent] = useState<string | null>(null)
  return h('div', { className: `wt-root wt-card ${spec.tone}` },
    spec.title ? h('div', { className: 'wt-title' }, spec.title) : null,
    h('div', { className: 'wt-body' }, spec.body),
    spec.buttons.length ? h('div', { className: 'wt-actions' }, spec.buttons.map((b, i) => h('button', { key: i, className: `wt-btn${i === 0 ? ' wt-primary' : ''}`, onClick: () => { onAction(b.action, b.payload); setSent(b.label) } }, b.label)), sent ? h('span', { className: 'wt-sent' }, `已发送「${sent}」`) : null) : null,
    h(Tag),
  )
}

import { BUILD_TAG } from './build-tag.ts'
export { BUILD_TAG }
function Tag() { return h('div', { className: 'wt-tag', title: 'widget renderer build' }, `widget ${BUILD_TAG}`) }
export { GraphView, PrimView } from './prim-view.tsx'
export { ProgramView } from './program-view.tsx'
export function Diagnostic({ error }: { error: string }): ReactNode { return h('div', null, h('div', { className: 'wt-diag' }, `widget 渲染失败（bundle ${BUILD_TAG}）：${error}`), h(Tag)) }
export type { CircuitPin }

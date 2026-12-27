/**
 * program 渲染：沙箱求值 → 校验 → 用现有 PrimView 画。
 *
 * 支持两种输入：
 *  - params：数值滑块（结构/密度随参数变）
 *  - state.controls：开关/滑块/下拉（像手写 HTML 那样 state → compute → render）
 * 两者的当前值都作为变量注入沙箱；任一变 → 重新求值（共享沙箱 + 内存缓存 + 保留上一帧）。
 */
import { CardHeader } from './card-ui.tsx'
import { observeActivity } from './activity.ts'
import { createElement as h, useEffect, useMemo, useRef, useState } from 'react'
import type { Program } from '../shared/program.ts'
import { ControlRow, Slider } from './controls.tsx'
import type { Prim } from '../shared/prims.ts'
import { validatePrimsPartial } from '../shared/prims.ts'
import { validateState, type Control } from '../shared/state.ts'
import { getSharedSandbox, type RunResult } from './sandbox.ts'
import { cacheGet, cacheSet } from './program-cache.ts'
import { PrimView } from './prim-view.tsx'
import { BUILD_TAG } from './build-tag.ts'
import { useSelection } from './use-selection.ts'

function Tag() { return h('div', { className: 'wt-tag' }, `widget ${BUILD_TAG}`) }

type Parsed = { ok: true; prims: Prim[]; dropped?: { index: number; error: string }[] } | { ok: false; reason: string }

function parsePrims(json: string): Parsed {
  let parsed: unknown
  try { parsed = JSON.parse(json) } catch { return { ok: false, reason: '返回值不是合法 JSON' } }
  const items = Array.isArray(parsed)
    ? parsed
    : (typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { items?: unknown }).items) ? (parsed as { items: unknown[] }).items : null)
  if (items === null) return { ok: false, reason: 'src 必须 return 一个 prims 数组' }
  const v = validatePrimsPartial(items)
  if (v.prims.length === 0) {
    const first = v.dropped[0]
    return { ok: false, reason: `输出没有可渲染的原语${first ? `：${first.error}` : ''}` }
  }
  return { ok: true, prims: v.prims, dropped: v.dropped }
}

const NO_CONTROLS: Control[] = []

export function ProgramView({ spec }: { spec: Program }) {
  const host = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const inflightRef = useRef<{ key: string; controller:AbortController; result: Promise<RunResult> } | null>(null)
  const settledKeyRef = useRef<string | null>(null)
  const hasPrimsRef = useRef(false)

  const [prims, setPrims] = useState<Prim[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [dropped, setDropped] = useState<{ index: number; error: string }[] | null>(null)
  const [busy, setBusy] = useState(true)
  const [pv, setPv] = useSelection<Record<string, number>>('params', () => Object.fromEntries(spec.params.map((p) => [p.name, p.value])))

  const stateSpec = useMemo(() => (spec.state === undefined ? undefined : validateState(spec.state)), [spec.state])
  const controls: Control[] = stateSpec?.ok === true ? stateSpec.spec.controls : NO_CONTROLS
  const stateError = stateSpec !== undefined && stateSpec.ok === false ? stateSpec.error : null
  const [ctrl, setCtrl] = useSelection<Record<string, number | string>>('controls', () => Object.fromEntries(controls.map((c) => [c.id, c.value])))

  const values = useMemo(() => {
    const v: Record<string, number | string> = { ...pv }
    for (const c of controls) {
      const raw = ctrl[c.id] ?? c.value
      // select/buttons 的值原样传（字符串就传字符串），模型常按字符串查表
      v[c.id] = typeof raw === 'number' ? raw : String(raw)
    }
    return v
  }, [pv, ctrl, controls])

  const key = useMemo(() => spec.src + '|' + JSON.stringify(values), [spec.src, values])

  useEffect(() => observeActivity(host.current!,setVisible), [])
  // Cancel only on a committed visibility change or unmount. A slider
  // change still shares the running task and coalesces the queued input.
  useEffect(() => {
    if (!visible) return
    return ()=>{
      inflightRef.current?.controller.abort()
      inflightRef.current=null
    }
  }, [visible])

  useEffect(() => {
    if (!visible || settledKeyRef.current === key) return
    let cancelled = false
    const active = () => !cancelled && host.current?.isConnected && !document.hidden
    const apply = (p: Parsed) => {
      settledKeyRef.current = key
      if (p.ok) {
        setPrims(p.prims)
        setErr(null)
        setDropped(p.dropped ?? null)
        hasPrimsRef.current = true
      } else {
        setErr(p.reason)
        setDropped(null)
      }
      setBusy(false)
    }

    // 每次 effect 只负责自己的输入。等待期间再次拖动或卸载，旧任务不再排队或提交结果。
    const evaluate = async () => {
      if (!active()) return
      const hit = cacheGet(key)
      if (hit !== null) {
        const parsed = parsePrims(hit)
        if (parsed.ok) { apply(parsed); return }
      }
      if (!hasPrimsRef.current) setBusy(true)
      const previous = inflightRef.current
      if (previous && previous.key !== key) {
        await previous.result
        if (!active()) return
      }
      // 快速从 A 切到 B 再回到 A 时，复用尚未返回的 A。
      const controller=previous?.key === key ? previous.controller : new AbortController()
      const task = previous?.key === key ? previous : {
        key,
        controller,
        result: getSharedSandbox().run(spec.src, spec.timeoutMs, Object.keys(values), values, controller.signal)
          .catch((error): RunResult => ({ ok: false, reason: String(error) })),
      }
      inflightRef.current = task
      const r = await task.result
      if (inflightRef.current === task) inflightRef.current = null
      if (!active() || controller.signal.aborted) return
      if (!r.ok) { apply({ ok: false, reason: r.reason }); return }
      const parsed = parsePrims(r.json)
      if (parsed.ok) cacheSet(key, r.json)
      apply(parsed)
    }
    void evaluate().catch(error => {
      if (active()) apply({ ok: false, reason: String(error) })
    })
    return () => { cancelled = true }
  }, [visible, key, spec.src, spec.timeoutMs, values])

  // width 是卡片宽度上限；height 只是**画布**高度，卡片高度永远由内容决定（否则控件会溢出重叠）
  const widthStyle = spec.width !== undefined ? { maxWidth: spec.width + 'px' } : undefined
  return h('div', { ref: host, className: 'wt-root', style: widthStyle },
    spec.title ? h(CardHeader, {icon:'drawing', title:spec.title}) : null,
    spec.note !== undefined ? h('div', { className: 'wt-sub' }, spec.note) : null,
    prims !== null ? h(PrimView, { prims, state: spec.state, controls: false, bare: true, canvas: { width: spec.width, height: spec.height } }) : null,
    stateError !== null ? h('div', { className: 'wt-warn' }, `控件未生效（state 校验失败）：${stateError}`) : null,
    dropped !== null && dropped.length > 0 ? h('div', { className: 'wt-warn' },
      `已丢弃 ${dropped.length} 个无法渲染的图元：${dropped.slice(0, 2).map((d) => `#${d.index} ${d.error}`).join('；')}`) : null,
    prims === null && busy ? h('div', { className: 'wt-sub' }, '沙箱求值中…') : null,
    err !== null ? h('div', { className: 'wt-program-err' },
      h('div', { className: 'wt-diag' }, `program 渲染失败（bundle ${BUILD_TAG}）：${err}`),
      prims === null ? h('pre', { className: 'wt-src' }, spec.src) : null) : null,
    (spec.params.length > 0 || controls.length > 0) ? h('div', { className: 'wt-controls' },
      spec.params.map(p=>h(Slider, {
        key:p.name, label:p.label??p.name, min:p.min, max:p.max, step:p.step, value:pv[p.name]??p.value,
        onChange:v=>setPv(s=>({...s,[p.name]:v})),
      })),
      controls.map((c) => h(ControlRow, { key: c.id, c, value: ctrl[c.id] ?? c.value, onChange: (v) => setCtrl((s) => ({ ...s, [c.id]: v })) })),
    ) : null,
  )
}

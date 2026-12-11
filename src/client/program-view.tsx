/**
 * program 渲染：沙箱求值 → 校验 → 用现有 PrimView 画。
 *
 * 支持两种输入：
 *  - params：数值滑块（结构/密度随参数变）
 *  - state.controls：开关/滑块/下拉（像手写 HTML 那样 state → compute → render）
 * 两者的当前值都作为变量注入沙箱；任一变 → 重新求值（共享沙箱 + 内存缓存 + 保留上一帧）。
 */
import { createElement as h, useEffect, useMemo, useRef, useState } from 'react'
import type { Program } from '../shared/program.ts'
import type { Prim } from '../shared/prims.ts'
import { validatePrimsPartial } from '../shared/prims.ts'
import { validateState, type Control } from '../shared/state.ts'
import { getSharedSandbox, touchSharedSandbox } from './sandbox.ts'
import { cacheGet, cacheSet } from './program-cache.ts'
import { PrimView } from './prim-view.tsx'
import { BUILD_TAG } from './build-tag.ts'

function Tag() { return h('div', { className: 'wt-tag' }, `widget ${BUILD_TAG}`) }

const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(2))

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

type Job = { key: string; src: string; timeoutMs: number; names: string[]; values: Record<string, number | string> }

export function ProgramView({ spec }: { spec: Program }) {
  const inflightRef = useRef(false)
  const latestRef = useRef<Job | null>(null)
  const settledKeyRef = useRef<string | null>(null)
  const hasPrimsRef = useRef(false)

  const [prims, setPrims] = useState<Prim[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [dropped, setDropped] = useState<{ index: number; error: string }[] | null>(null)
  const [busy, setBusy] = useState(true)
  const [pv, setPv] = useState<Record<string, number>>(() => Object.fromEntries(spec.params.map((p) => [p.name, p.value])))

  const stateSpec = useMemo(() => (spec.state === undefined ? undefined : validateState(spec.state)), [spec.state])
  const controls: Control[] = stateSpec?.ok === true ? stateSpec.spec.controls : []
  const stateError = stateSpec !== undefined && stateSpec.ok === false ? stateSpec.error : null
  const [ctrl, setCtrl] = useState<Record<string, number | string>>(() => Object.fromEntries(controls.map((c) => [c.id, c.value])))

  const values = useMemo(() => {
    const v: Record<string, number | string> = { ...pv }
    for (const c of controls) {
      const raw = ctrl[c.id] ?? c.value
      // select/buttons 的值原样传（字符串就传字符串），模型常按字符串查表
      v[c.id] = typeof raw === 'number' ? raw : String(raw)
    }
    return v
  }, [pv, ctrl, controls])

  const names = useMemo(() => [...spec.params.map((p) => p.name), ...controls.map((c) => c.id)], [spec.params, controls])
  const key = useMemo(() => spec.src + '|' + JSON.stringify(values), [spec.src, values])

  useEffect(() => {
    const job: Job = { key, src: spec.src, timeoutMs: spec.timeoutMs, names, values }
    latestRef.current = job

    const apply = (p: Parsed) => {
      if (settledKeyRef.current === job.key) return   // 同一 key 不重复 setState（防自循环）
      settledKeyRef.current = job.key
      if (p.ok) { setPrims(p.prims); setErr(null); setDropped(p.dropped ?? null); hasPrimsRef.current = true } else { setErr(p.reason); setDropped(null) }
      setBusy(false)
    }

    const hit = cacheGet(job.key)
    if (hit !== null) {
      const parsed = parsePrims(hit)
      if (parsed.ok) { apply(parsed); return }
    }

    const kick = (): void => {
      const cur = latestRef.current
      if (cur === null || inflightRef.current) return
      inflightRef.current = true
      if (hasPrimsRef.current === false) setBusy(true)
      const s = getSharedSandbox()
      touchSharedSandbox()
      void s.run(cur.src, cur.timeoutMs, cur.names, cur.values).then((r) => {
        inflightRef.current = false
        const newest = latestRef.current
        if (newest !== null && newest.key === cur.key) {
          if (r.ok) { const p = parsePrims(r.json); if (p.ok) cacheSet(cur.key, r.json); apply(p) } else apply({ ok: false, reason: r.reason })
        }
        if (newest !== null && newest.key !== settledKeyRef.current) kick()
      })
    }
    kick()
  }, [key, spec.src, spec.timeoutMs, names, values])

  // width 是卡片宽度上限；height 只是**画布**高度，卡片高度永远由内容决定（否则控件会溢出重叠）
  const widthStyle = spec.width !== undefined ? { maxWidth: spec.width + 'px' } : undefined
  return h('div', { className: 'wt-root', style: widthStyle },
    spec.title ? h('div', { className: 'wt-title' }, spec.title) : null,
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
      spec.params.map((p) => h('label', { key: p.name, className: 'wt-slider' },
        h('span', null, p.label ?? p.name),
        h('input', { type: 'range', min: p.min, max: p.max, step: p.step, value: pv[p.name], onChange: (e) => { const v = +e.currentTarget.value; setPv((s) => ({ ...s, [p.name]: v })) } }),
        h('span', { className: 'vv' }, fmt(pv[p.name] ?? p.value)),
      )),
      controls.map((c) => h(ControlRow, { key: c.id, c, value: ctrl[c.id] ?? c.value, onChange: (v) => setCtrl((s) => ({ ...s, [c.id]: v })) })),
    ) : null,
  )
}

function ControlRow({ c, value, onChange }: { c: Control; value: number | string; onChange: (v: number | string) => void }) {
  if (c.kind === 'buttons') {
    return h('div', null,
      c.label ? h('div', { className: 'wt-ctl-label' }, c.label) : null,
      h('div', { className: 'wt-btns', style: { gridTemplateColumns: `repeat(${c.columns ?? 4}, 1fr)` } },
        c.options.map((o) => h('button', {
          key: String(o.value), type: 'button', 'aria-pressed': String(o.value === value),
          onClick: () => onChange(o.value),
        }, o.label))),
    )
  }
  if (c.kind === 'switch') {
    return h('label', { className: 'wt-slider' }, h('span', null, c.label ?? c.id),
      h('input', { type: 'checkbox', checked: value === 1, onChange: (e) => onChange(e.currentTarget.checked ? 1 : 0) }),
      h('span', { className: 'vv' }, value === 1 ? '1' : '0'))
  }
  if (c.kind === 'slider') {
    return h('label', { className: 'wt-slider' }, h('span', null, c.label ?? c.id),
      h('input', { type: 'range', min: c.min, max: c.max, step: c.step, value: value as number, onChange: (e) => { const v = +e.currentTarget.value; onChange(v) } }),
      h('span', { className: 'vv' }, fmt(Number(value))))
  }
  return h('label', { className: 'wt-slider' }, h('span', null, c.label ?? c.id),
    h('select', { value: String(value), onChange: (e) => onChange(e.currentTarget.value) }, c.options.map((o) => h('option', { key: o, value: o }, o))),
    h('span', { className: 'vv' }))
}

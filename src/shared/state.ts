/**
 * state / computed / bind：让原语图能交互。
 *
 *  - state: 用户可见、可改的变量（0/1 开关、数值滑块、枚举选择）。由 controls 渲染成控件。
 *  - computed: 依赖 state 的派生值，用受限表达式（复用 protocol.ts 的 compileExprDiag，另支持条件/下标）。
 *  - bind: 原语上的 bind:"name" → 该原语的显示值跟随 state[name] 或 computed[name]。
 *    对 line/path：值=1 时高亮（stroke 变 primary），值=0 时灰。
 *    对 circle/rect/polygon：值=1 填充 primary，值=0 不填充。
 *    对 text：显示该值的文字。
 *    对 g：值=1 时整组高亮。
 *
 * 安全：表达式不跑 JS；state 初值经校验；controls 只认 switch/slider/select 三种。
 */

import { compileExprDiag } from './protocol.ts'

export type Control =
  | { kind: 'switch'; id: string; label?: string; value: 0 | 1 }
  | { kind: 'slider'; id: string; label?: string; value: number; min: number; max: number; step?: number }
  | { kind: 'select'; id: string; label?: string; value: string; options: string[] }
  /** 按钮组：离散选项，选中项高亮（参考实现的 4 列网格） */
  | { kind: 'buttons'; id: string; label?: string; value: number | string; options: { label: string; value: number | string }[]; columns?: number }

export type Computed = { id: string; expr: string }

export type StateSpec = { controls: Control[]; computed: Computed[] }
export type StateResult = { ok: true; spec: StateSpec } | { ok: false; error: string }

const ID = /^[A-Za-z][A-Za-z0-9_]{0,15}$/

export function validateState(raw: unknown): StateResult {
  const fail = (e: string): StateResult => ({ ok: false, error: e })
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return fail('state 必须是对象')
  const o = raw as Record<string, unknown>
  for (const k of Object.keys(o)) if (!['controls', 'computed'].includes(k)) return fail(`state: 未知字段 "${k}"`)
  const controls: Control[] = []
  const ids = new Set<string>()
  const ocontrols = o.controls ?? []
  if (!Array.isArray(o.controls === undefined ? [] : o.controls) || (o.controls !== undefined && !Array.isArray(o.controls))) return fail('state.controls 需要数组')
  if (ocontrols.length > 12) return fail('controls 最多 12 个')
  for (let i = 0; i < ocontrols.length; i++) {
    const c = ocontrols[i]; if (typeof c !== 'object' || c === null) return fail(`controls[${i}] 不是对象`)
    const r = c as Record<string, unknown>
    const id = typeof r.id === 'string' && ID.test(r.id) ? r.id : null; if (id === null) return fail(`controls[${i}].id 非法`)
    if (ids.has(id)) return fail(`controls[${i}].id 重复`); ids.add(id)
    const label = r.label === undefined ? undefined : (typeof r.label === 'string' && r.label.length <= 24 ? r.label : null); if (label === null) return fail(`controls[${i}].label 过长`)
    const kind = r.kind
    const allowed = kind === 'switch' ? ['id', 'kind', 'label', 'value']
      : kind === 'slider' ? ['id', 'kind', 'label', 'value', 'min', 'max', 'step']
      : kind === 'select' ? ['id', 'kind', 'label', 'value', 'options']
      : kind === 'buttons' ? ['id', 'kind', 'label', 'value', 'options', 'columns'] : null
    if (allowed === null) return fail(`controls[${i}].kind 必须是 switch/slider/select`)
    for (const k of Object.keys(r)) if (!allowed.includes(k)) return fail(`controls[${i}]: 未知字段 "${k}"`)
    if (kind === 'switch') { if (r.value !== 0 && r.value !== 1) return fail(`controls[${i}].value 必须是 0/1`); controls.push({ kind, id, label, value: r.value }) }
    else if (kind === 'slider') {
      const v = r.value, mn = r.min, mx = r.max, st = r.step
      if (typeof v !== 'number' || typeof mn !== 'number' || typeof mx !== 'number' || !Number.isFinite(v) || !Number.isFinite(mn) || !Number.isFinite(mx)) return fail(`controls[${i}] slider 的 value/min/max 需要数字`)
      if (mx <= mn || v < mn || v > mx || Math.abs(mx) > 1e6 || Math.abs(mn) > 1e6) return fail(`controls[${i}] slider 范围非法`)
      const step = st === undefined ? (mx - mn) / 100 : st
      if (typeof step !== 'number' || !Number.isFinite(step) || step <= 0) return fail(`controls[${i}].step 非法`)
      controls.push({ kind, id, label, value: v, min: mn, max: mx, step })
    } else if (kind === 'select') {
      if (!Array.isArray(r.options) || r.options.length < 1 || r.options.length > 12) return fail(`controls[${i}].options 需要 1–12 项`)
      for (const op of r.options) if (typeof op !== 'string' || op.length > 16) return fail(`controls[${i}].options[] 非法`)
      if (typeof r.value !== 'string' || !(r.options as string[]).includes(r.value)) return fail(`controls[${i}].value 必须是 options 之一`)
      controls.push({ kind, id, label, value: r.value, options: r.options as string[] })
    } else {
      // buttons
      if (!Array.isArray(r.options) || r.options.length < 2 || r.options.length > 24) return fail(`controls[${i}].options 需要 2–24 项`)
      const opts: { label: string; value: number | string }[] = []
      for (const raw of r.options) {
        const op = raw as Record<string, unknown>
        if (typeof op !== 'object' || op === null) return fail(`controls[${i}].options[] 需要 {label,value}`)
        const lab = typeof op.label === 'string' && op.label.length <= 24 ? op.label : null
        const val = typeof op.value === 'number' && Number.isFinite(op.value) ? op.value : (typeof op.value === 'string' && op.value.length <= 16 ? op.value : null)
        if (lab === null || val === null) return fail(`controls[${i}].options[] 需要 {label: string≤24, value: number|string≤16}`)
        opts.push({ label: lab, value: val })
      }
      if (!opts.some((o) => o.value === r.value)) return fail(`controls[${i}].value 必须是 options[].value 之一`)
      const columns = r.columns === undefined ? 4 : r.columns
      if (typeof columns !== 'number' || !Number.isInteger(columns) || columns < 1 || columns > 6) return fail(`controls[${i}].columns 需要 1–6`)
      controls.push({ kind, id, label, value: r.value as number | string, options: opts, columns })
    }
  }
  const computed: Computed[] = []
  const ocomp = o.computed ?? []
  if (!Array.isArray(ocomp) || (o.computed !== undefined && !Array.isArray(o.computed))) return fail('state.computed 需要数组')
  if (ocomp.length > 24) return fail('computed 最多 24 个')
  const exprIds = new Set<string>(ids)
  for (let i = 0; i < ocomp.length; i++) {
    const c = ocomp[i]; if (typeof c !== 'object' || c === null) return fail(`computed[${i}] 不是对象`)
    const r = c as Record<string, unknown>
    for (const k of Object.keys(r)) if (!['id', 'expr'].includes(k)) return fail(`computed[${i}]: 未知字段 "${k}"`)
    const id = typeof r.id === 'string' && ID.test(r.id) ? r.id : null; if (id === null) return fail(`computed[${i}].id 非法`)
    if (exprIds.has(id)) return fail(`computed[${i}].id "${id}" 与已有变量重名`); exprIds.add(id)
    if (typeof r.expr !== 'string' || r.expr.length > 160) return fail(`computed[${i}].expr 需要 1–160 字符`)
    computed.push({ id, expr: r.expr })
  }
  return { ok: true, spec: { controls, computed } }
}

/* ---------------- 条件/下标表达式 ---------------- */

/**
 * 比 compileExpr 多两样：三元 `c ? a : b` 和下标 `name[idx]`。
 * 仍是递归下降、白名单、不跑 JS。
 */
export type CondExpr = { ok: true; fn: (vars: Record<string, number>) => number | null } | { ok: false; reason: string }

export function compileCond(expr: string, names: string[]): CondExpr {
  const FN: Record<string, (n: number) => number> = { sin: Math.sin, cos: Math.cos, tan: Math.tan, sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, log: Math.log, ln: Math.log, floor: Math.floor, ceil: Math.ceil, round: Math.round }
  const FN2: Record<string, (a: number, b: number) => number> = { min: Math.min, max: Math.max, pow: Math.pow }
  const CONST: Record<string, number> = { pi: Math.PI, e: Math.E }
  if (!/^[A-Za-z0-9_+\-*/^().\s\[\]?:,<=>&|!]{1,160}$/.test(expr)) return { ok: false, reason: '含非法字符' }
  const tokens = expr.match(/(<=|>=|==|!=|&&|\|\||[A-Za-z_]+|\d+\.?\d*|[-+*/^():?,\[\]<>=!&|])/g)
  if (tokens === null || tokens.join('') !== expr.replace(/\s+/g, '')) return { ok: false, reason: 'tokenize 失败' }

  type Node = { k: 'num'; v: number } | { k: 'var'; n: string } | { k: 'idx'; n: string; i: Node } | { k: 'un'; op: string; a: Node } | { k: 'bin'; op: string; a: Node; b: Node } | { k: 'ter'; c: Node; a: Node; b: Node } | { k: 'call'; fn: string; args: Node[] }
  let pos = 0
  const peek = () => tokens[pos]; const next = () => tokens[pos++]
  const isId = (t: string | undefined) => t !== undefined && /^[A-Za-z_]/.test(t)
  const isNum = (t: string | undefined) => t !== undefined && /^\d/.test(t)
  const VAR_NAMES = new Set(['x', ...names])
  function primary(): Node | null {
    const t = next(); if (t === undefined) return null
    if (t === '(') { const e = ternary(); return next() === ')' ? e : null }
    if (t === '-') { const a = primary(); return a === null ? null : { k: 'un', op: '-', a } }
    if (t === '!') { const a = primary(); return a === null ? null : { k: 'un', op: '!', a } }
    if (isNum(t)) return { k: 'num', v: parseFloat(t) }
    if (isId(t)) {
      if (peek() === '(') { if (FN[t] === undefined && FN2[t] === undefined) return null; next(); const args: Node[] = []; if (peek() !== ')') { for (;;) { const a = ternary(); if (a === null) return null; args.push(a); if (peek() === ',') { next(); continue } break } } if (next() !== ')') return null; return { k: 'call', fn: t, args } }
      if (!VAR_NAMES.has(t) && CONST[t] === undefined) return null
      if (peek() === '[') { next(); const i = ternary(); if (i === null || next() !== ']') return null; return { k: 'idx', n: t, i } }
      return { k: 'var', n: t }
    }
    return null
  }
  function power(): Node | null { let a = primary(); if (a === null) return null; while (peek() === '^') { next(); const b = primary(); if (b === null) return null; a = { k: 'bin', op: '^', a, b } } return a }
  function term(): Node | null { let a = power(); if (a === null) return null; while (peek() === '*' || peek() === '/') { const op = next()!; const b = power(); if (b === null) return null; a = { k: 'bin', op, a, b } } return a }
  function sum(): Node | null { let a = term(); if (a === null) return null; while (peek() === '+' || peek() === '-') { const op = next()!; const b = term(); if (b === null) return null; a = { k: 'bin', op, a, b } } return a }
  function cmp(): Node | null { let a = sum(); if (a === null) return null; while (peek() === '<' || peek() === '>' || peek() === '<=' || peek() === '>=' || peek() === '==' || peek() === '!=') { const op = next()!; const b = sum(); if (b === null) return null; a = { k: 'bin', op, a, b } } return a }
  function logic(): Node | null { let a = cmp(); if (a === null) return null; while (peek() === '&&' || peek() === '||' || peek() === '&' || peek() === '|') { const op = next()!; const b = cmp(); if (b === null) return null; a = { k: 'bin', op: op === '&' ? '&&' : op === '|' ? '||' : op, a, b } } return a }
  function ternary(): Node | null { const c = logic(); if (c === null) return null; if (peek() === '?') { next(); const a = ternary(); if (a === null || next() !== ':') return null; const b = ternary(); if (b === null) return null; return { k: 'ter', c, a, b } } return c }
  const root = ternary(); if (root === null || pos !== tokens.length) return { ok: false, reason: `解析失败 @${pos} ${JSON.stringify(tokens[pos])}` }
  const evalN = (n: Node, vars: Record<string, unknown>): number | null => {
    switch (n.k) {
      case 'num': return n.v
      case 'var': { const v = vars[n.n] ?? CONST[n.n]; return typeof v === 'number' && Number.isFinite(v) ? v : null }
      case 'idx': { const arr = vars[n.n]; const i = evalN(n.i, vars); if (!Array.isArray(arr) || i === null) return null; const v = arr[Math.trunc(i)]; return typeof v === 'number' ? v : null }
      case 'un': { const a = evalN(n.a, vars); if (a === null) return null; return n.op === '-' ? -a : (a === 0 ? 1 : 0) }
      case 'ter': { const c = evalN(n.c, vars); if (c === null) return null; const r = c !== 0 ? evalN(n.a, vars) : evalN(n.b, vars); return r }
      case 'call': { const args = n.args.map((a) => evalN(a, vars)); if (args.some((a) => a === null)) return null; if (FN[n.fn] !== undefined && args.length === 1) { const r = FN[n.fn]!(args[0]!); return Number.isFinite(r) ? r : null } if (FN2[n.fn] !== undefined && args.length === 2) { const r = FN2[n.fn]!(args[0]!, args[1]!); return Number.isFinite(r) ? r : null } return null }
      case 'bin': {
        const a = evalN(n.a, vars), b = evalN(n.b, vars); if (a === null || b === null) return null
        switch (n.op) {
          case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return b === 0 ? null : a / b; case '^': return Math.pow(a, b)
          case '<': return a < b ? 1 : 0; case '>': return a > b ? 1 : 0; case '<=': return a <= b ? 1 : 0; case '>=': return a >= b ? 1 : 0; case '==': return a === b ? 1 : 0; case '!=': return a !== b ? 1 : 0
          case '&&': return a !== 0 && b !== 0 ? 1 : 0; case '||': return a !== 0 || b !== 0 ? 1 : 0
        }
        return null
      }
    }
  }
  const namesSet = names
  return { ok: true, fn: (vars) => evalN(root, vars) }
}

/** 求值整个 state 层：controls 当前值 → computed 依赖图拓扑求值。返回所有变量值。 */
export function evalState(state: StateSpec, controlValues: Record<string, number | string>, arrays: Record<string, number[]> = {}): { values: Record<string, number | string>; errors: string[] } {
  const values: Record<string, number | string> = { ...arrays }
  const errors: string[] = []
  for (const c of state.controls) values[c.id] = controlValues[c.id] ?? c.value
  // computed 拓扑：按引用顺序迭代直到稳定（最多 N 轮）
  const pending = [...state.computed]
  const compiled = new Map<string, ReturnType<typeof compileCond>>()
  for (const c of state.computed) { const names = [...state.controls.map((x) => x.id), ...state.computed.map((x) => x.id), ...Object.keys(arrays)]; const r = compileCond(c.expr, names); if (!r.ok) errors.push(`${c.id}: ${r.reason}`); compiled.set(c.id, r) }
  for (let round = 0; round < state.computed.length + 1 && pending.length; round++) {
    for (let i = pending.length - 1; i >= 0; i--) {
      const c = pending[i]!
      const r = compiled.get(c.id)!
      if (!r.ok) { pending.splice(i, 1); continue }
      const v = r.fn(values)
      if (v !== null) { values[c.id] = v; pending.splice(i, 1) }
    }
  }
  for (const c of pending) errors.push(`${c.id}: 循环依赖或无法求值`)
  return { values, errors }
}

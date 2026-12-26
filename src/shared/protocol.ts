/**
 * widget 协议：模型能写的全部内容。
 *
 * 设计原则（对照 ChatGPT 的 GenUI 架构）：
 *  - 模型只产出 JSON，永远不产出可执行代码；渲染器只认这里的 type。
 *  - 简单交互在客户端算（circuit 的选通、plot 的拖动），不回模型。
 *  - 只有 `action` 字段才把结构化 payload 发回模型。
 *  - 校验器是唯一的安全闸：未知字段、未知 type、越界数值一律拒绝整块，
 *    渲染器降级为普通代码块，不会半渲染。
 */

export const FENCE_LANGUAGE = 'widget'

export type CircuitPin = { label: string; value: 0 | 1; side: 'left' | 'right'; kind?: 'input' | 'output' | 'power' }
export type Circuit = {
  type: 'circuit'
  title?: string
  chip: string
  /** 左侧输入引脚（按顺序从上到下） */
  inputs: CircuitPin[]
  /** 右侧输出引脚 */
  outputs: CircuitPin[]
  /** 选通逻辑：`"mux"` 表示 mux(D[sel])；`"expr:<a> <op> <b>"` 见 evaluate */
  logic: { kind: 'mux' } | { kind: 'expr'; expr: string }
  action?: string
}
export type Plot = {
  type: 'plot'
  title?: string
  formula?: string
  width?: number
  height?: number
  /** A second expression on the same axes, using the same parameters. */
  compare?: string
  label?: string
  compareLabel?: string
  /** Initial horizontal position of the interactive readout. */
  at?: number
  /** 表达式白名单：x 与 params 中的名字；函数 sin cos tan sqrt abs exp log；运算 + - * / ^ */
  expr: string
  params?: { name: string; value: number; min: number; max: number; step?: number; label?: string }[]
  xMin: number
  xMax: number
  yMin?: number
  yMax?: number
}
export type Hanoi = {type:'hanoi'; title?:string; disks:number}
export type BinarySearch = {type:'binary-search'; title?:string; values:number[]; target:number}
export type Damping = {type:'damping'; title?:string; ratio:number}
export type Card = {
  type: 'card'
  title?: string
  body: string
  tone?: 'info' | 'success' | 'warning' | 'danger'
  /** 可选：把 payload 发回模型的按钮 */
  buttons?: { label: string; action: string; payload?: Record<string, string | number | boolean> }[]
}
export type Widget = Circuit | Plot | Card | Math | BinarySearch | Damping | Hanoi

export type ValidationResult = { ok: true; widget: Widget } | { ok: false; error: string }

const ID_RE = /^[A-Za-z_][A-Za-z0-9_]{0,15}$/
const EXPR_RE = /^[A-Za-z0-9_+\-*/^().&|!\s]{1,120}$/
const LABEL_RE = /^[\p{L}\p{N}\p{M}\s_\-=.:/()℃°%±+]{1,24}$/u
export const MAX_WIDGET_BYTES = 8000

function fail(error: string): ValidationResult { return { ok: false, error } }
function isObj(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v) }
function str(v: unknown, max = 80): string | null { return typeof v === 'string' && v.length <= max ? v : null }
// Some tool calls quote nested plot numbers. Never coerce empty strings, units or non-decimal literals.
function num(v: unknown): number | null {
  if (typeof v === 'string') {
    const text = v.trim()
    if (!/^-?\d+(?:\.\d*)?$/.test(text)) return null
    v = Number(text)
  }
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

// A constant curve is occasionally passed as a JSON number by the host.
// Express exponents using the existing grammar and keep rejecting other values.
function plotExpression(v:unknown):string|null {
  if (typeof v==='number' && Number.isFinite(v)) return String(v).replace(/e\+?/,'*10^')
  return str(v,120)
}

// Format the initial value in the host receipt and the live cursor identically.
export function plotNumber(n:number|null, digits=4) {
  if (n===null || !Number.isFinite(n)) return '未定义'
  if (n===0) return '0'
  if (Math.abs(n)>=1e7 || Math.abs(n)<10**(-digits)) return n.toExponential(2)
  return String(+n.toFixed(digits))
}

export const plotValue=(n:number|null)=>plotNumber(n,Math.abs(n??0)>=100?2:4)

function sliderStep(raw: unknown, min: number, max: number): number | null {
  const step = raw === undefined ? (max - min) / 100 : num(raw)
  // Chromium steps a range in decimal. String(Math.PI / 100) overshoots
  // String(Math.PI) after 100 ticks, losing both zero and the last tick.
  // Normalize old saved plots as well as new sine presets.
  if (min === -Math.PI && max === Math.PI && step === Math.PI / 100) return Number(`${Math.PI}e-2`)
  return step !== null && Number.isFinite(step) && step > 0 ? step : null
}

function checkKeys(obj: Record<string, unknown>, allowed: string[], at: string): string | null {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) return `${at}: 未知字段 "${k}"`
  return null
}

function pin(v: unknown, side: 'left' | 'right', i: number, at: string): CircuitPin | string {
  if (!isObj(v)) return `${at}[${i}]: 不是对象`
  const e = checkKeys(v, ['label', 'value', 'side', 'kind'], `${at}[${i}]`); if (e) return e
  const label = str(v.label, 12); if (label === null || !LABEL_RE.test(label)) return `${at}[${i}].label 非法`
  if (v.value !== 0 && v.value !== 1) return `${at}[${i}].value 必须是 0 或 1`
  let kind: CircuitPin['kind'] = 'input'
  if (v.kind !== undefined) { if (v.kind === 'input' || v.kind === 'output' || v.kind === 'power') kind = v.kind; else return `${at}[${i}].kind 非法` }
  if (v.side !== undefined && v.side !== side) return `${at}[${i}].side 必须是 "${side}"（由位置决定）`
  return { label, value: v.value, side, kind }
}

/** 读取可选的画布尺寸（模型自己决定卡片多大）。 */
export function readCanvas(raw: Record<string, unknown>): { width?: number; height?: number } | null {
  const out: { width?: number; height?: number } = {}
  for (const [key, min, max] of [['width', 240, 900], ['height', 160, 900]] as const) {
    const v = raw[key]
    if (v === undefined) continue
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) return null
    out[key] = Math.round(v)
  }
  return out
}

export type Math = { type: 'math'; title?: string; latex: string; display?: boolean }

export function validateWidget(raw: unknown): ValidationResult {
  const text = JSON.stringify(raw)
  if (text === undefined || text.length > MAX_WIDGET_BYTES) return fail(`规格超过 ${MAX_WIDGET_BYTES} 字节`)
  if (!isObj(raw)) return fail('根节点必须是对象')
  const type = raw.type
  if (type === 'math') {
    const e = checkKeys(raw, ['type', 'title', 'latex', 'tex', 'display'], 'math'); if (e) return fail(e)
    const latex = typeof raw.latex === 'string' ? raw.latex : (typeof raw.tex === 'string' ? raw.tex : undefined)
    if (latex === undefined || latex.length === 0 || latex.length > 2000) return fail('math.latex 需要 1–2000 字符')
    const title = raw.title === undefined ? undefined : (typeof raw.title === 'string' && raw.title.length <= 120 ? raw.title : null)
    if (title === null) return fail('math.title 需要 ≤120 字符')
    const display = raw.display === undefined ? true : (typeof raw.display === 'boolean' ? raw.display : null)
    if (display === null) return fail('math.display 必须是布尔')
    return { ok: true, widget: { type: 'math', title, latex, display } }
  }
  if (type === 'circuit') {
    const e = checkKeys(raw, ['type', 'title', 'chip', 'inputs', 'outputs', 'logic', 'action'], 'circuit'); if (e) return fail(e)
    const chip = str(raw.chip, 16); if (chip === null || !LABEL_RE.test(chip)) return fail('circuit.chip 非法（1–16 字符）')
    const title = raw.title === undefined ? undefined : str(raw.title, 40); if (title === null) return fail('circuit.title 过长')
    if (!Array.isArray(raw.inputs) || raw.inputs.length < 1 || raw.inputs.length > 12) return fail('circuit.inputs 需要 1–12 个引脚')
    if (!Array.isArray(raw.outputs) || raw.outputs.length < 1 || raw.outputs.length > 6) return fail('circuit.outputs 需要 1–6 个引脚')
    const inputs: CircuitPin[] = []; for (let i = 0; i < raw.inputs.length; i++) { const p = pin(raw.inputs[i], 'left', i, 'circuit.inputs'); if (typeof p === 'string') return fail(p); inputs.push(p) }
    const outputs: CircuitPin[] = []; for (let i = 0; i < raw.outputs.length; i++) { const p = pin(raw.outputs[i], 'right', i, 'circuit.outputs'); if (typeof p === 'string') return fail(p); outputs.push(p) }
    if (!isObj(raw.logic)) return fail('circuit.logic 必须是对象')
    const le = checkKeys(raw.logic, ['kind', 'expr'], 'circuit.logic'); if (le) return fail(le)
    let logic: Circuit['logic']
    if (raw.logic.kind === 'mux') logic = { kind: 'mux' }
    else if (raw.logic.kind === 'expr') {
      const expr = str(raw.logic.expr, 120); if (expr === null || !EXPR_RE.test(expr)) return fail('circuit.logic.expr 含非法字符')
      logic = { kind: 'expr', expr }
    } else return fail('circuit.logic.kind 必须是 "mux" 或 "expr"')
    const action = raw.action === undefined ? undefined : str(raw.action, 40); if (action === null) return fail('circuit.action 过长')
    return { ok: true, widget: { type: 'circuit', title, chip, inputs, outputs, logic, action } }
  }
  if (type === 'binary-search' || type === 'damping' || type === 'hanoi') {
    const title = raw.title === undefined ? undefined : str(raw.title,40)
    if (title === null) return fail(type+'.title 过长')
    if (type === 'hanoi') {
      const e = checkKeys(raw,['type','title','disks'],type); if (e) return fail(e)
      const disks = num(raw.disks)
      if (disks === null || !Number.isInteger(disks) || disks < 1 || disks > 8) return fail('汉诺塔 disks 需要 1–8 的整数')
      return {ok:true,widget:{type,title,disks}}
    }
    if (type === 'damping') {
      const e = checkKeys(raw,['type','title','ratio'],type); if (e) return fail(e)
      const ratio = raw.ratio === undefined ? 0.25 : num(raw.ratio)
      if (ratio === null || ratio < 0 || ratio > 3) return fail('阻尼比 ratio 应在 0–3 之间')
      return {ok:true,widget:{type,title,ratio}}
    }
    const e = checkKeys(raw,['type','title','values','target'],type); if (e) return fail(e)
    if (!Array.isArray(raw.values) || !raw.values.length || raw.values.length > 32) return fail('values 需要 1–32 个升序整数')
    const values:number[] = []
    for (const item of raw.values) {
      const n = num(item)
      if (n === null || !Number.isSafeInteger(n) || Math.abs(n)>99999) return fail('values 需要绝对值不超过 99999 的整数')
      if (values.length && n < values[values.length-1]) return fail('二分查找需要升序数组')
      values.push(n)
    }
    const target = num(raw.target)
    if (target === null || !Number.isSafeInteger(target) || Math.abs(target)>99999) return fail('target 需要绝对值不超过 99999 的整数')
    return {ok:true,widget:{type,title,values,target}}
  }
  if (type === 'sine') {
    const e=checkKeys(raw,['type','title'],type)
    if (e) return fail('正弦波预设只接受 type 和 title，指定参数范围时请用 plot')
    // Ordinary frequency f is cycles per unit, not angular frequency. The
    // renderer and replay adapter see a normal plot with the same three inputs.
    return validateWidget({
      type:'plot',title:raw.title,expr:'A*sin(2*pi*f*x+p)',formula:'y = A \\sin(2\\pi f x + \\varphi)',
      xMin:-2,xMax:2,yMin:-3,yMax:3,at:.25,
      params:[
        {name:'A',label:'振幅 A',value:1,min:0,max:3,step:.01},
        {name:'f',label:'频率 f',value:1,min:.25,max:4,step:.05},
        {name:'p',label:'相位 φ（弧度）',value:0,min:-Math.PI,max:Math.PI,step:Math.PI/100},
      ],
    })
  }
  if (type === 'plot') {
    const e = checkKeys(raw, ['type', 'title', 'expr', 'formula', 'params', 'xMin', 'xMax', 'yMin', 'yMax', 'state', 'height', 'width','compare','label','compareLabel','at'], 'plot'); if (e) return fail(e)
    const expr = plotExpression(raw.expr); if (expr === null || !EXPR_RE.test(expr)) return fail('plot.expr 需要函数表达式或有限数值')
    const compare = raw.compare === undefined ? undefined : plotExpression(raw.compare)
    if (compare === null || (compare !== undefined && !EXPR_RE.test(compare))) return fail('plot.compare 需要第二条函数表达式')
    const label = raw.label === undefined ? undefined : str(raw.label,24)?.trim()
    const compareLabel = raw.compareLabel === undefined ? undefined : str(raw.compareLabel,24)?.trim()
    if ((raw.label !== undefined && !label) || (raw.compareLabel !== undefined && (!compareLabel || !compare))) return fail('曲线标签需要 1–24 个字符，compareLabel 需配合 compare')
    const xMin = num(raw.xMin), xMax = num(raw.xMax)
    if (xMin === null || xMax === null) return fail(`plot.${xMin === null ? 'xMin' : 'xMax'} 需要有限数值，不带单位`)
    if (xMax <= xMin || xMax - xMin > 1e4) return fail('plot 需要 xMin < xMax，跨度不超过 10000，xMin 可以为 0')
    const at = raw.at === undefined ? undefined : num(raw.at)
    if (at === null || (at !== undefined && (at < xMin || at > xMax))) return fail('plot.at 必须在横轴范围内')
    const yMin = raw.yMin === undefined ? undefined : num(raw.yMin); if (yMin === null) return fail('plot.yMin 非法')
    const yMax = raw.yMax === undefined ? undefined : num(raw.yMax); if (yMax === null) return fail('plot.yMax 非法')
    if (yMin !== undefined && yMax !== undefined && yMax <= yMin) return fail('yMax 必须大于 yMin')
    let params: Plot['params'] = []
    if (raw.params !== undefined) {
      if (!Array.isArray(raw.params) || raw.params.length > 4) return fail('plot.params 最多 4 个')
      for (const p of raw.params) {
        if (!isObj(p)) return fail('plot.params[] 不是对象')
        const pe = checkKeys(p, ['name', 'value', 'min', 'max', 'step', 'label'], 'plot.params[]'); if (pe) return fail(pe)
        const name = str(p.name, 16); if (name === null || !ID_RE.test(name) || name === 'x') return fail('plot.params[].name 非法')
        const value = num(p.value), min = num(p.min), max = num(p.max)
        if (value === null || min === null || max === null || max <= min || value < min || value > max) return fail(`plot.params[${name}] 的 value/min/max 非法`)
        const step = sliderStep(p.step, min, max); if (step === null) return fail(`plot.params[${name}].step 必须是正数`)
        const label = p.label === undefined ? name : str(p.label, 16); if (label === null) return fail(`plot.params[${name}].label 过长`)
        params = [...params, { name, value, min, max, step, label }]
      }
    }
    const title = raw.title === undefined ? undefined : str(raw.title, 40); if (title === null) return fail('plot.title 过长')
    // 宽容：模型常把 state.controls 写到 plot 上。把其中数值型滑块并入 params，
    // 其余（开关/下拉）丢弃——plot 的交互就是参数滑块。
    const state = raw.state as { controls?: unknown } | undefined
    if (Array.isArray(state?.controls)) {
      for (const c of state.controls) {
        if (typeof c !== 'object' || c === null) continue
        const ctl = c as Record<string, unknown>
        if (ctl.kind !== 'slider') continue
        const name = str(ctl.id, 16); const value = num(ctl.value); const min = num(ctl.min); const max = num(ctl.max)
        if (name === null || !ID_RE.test(name) || name === 'x') continue
        if (value === null || min === null || max === null || max <= min || value < min || value > max) continue
        const step = sliderStep(ctl.step, min, max)
        if (step === null) continue
        if (params.some((p) => p.name === name)) continue
        if (params.length >= 4) break
        params = [...params, { name, value, min, max, step, label: str(ctl.label, 16) ?? name }]
      }
    }
    const canvas = readCanvas(raw)
    if (canvas === null) return fail('plot.height/width 需要 160–900 / 240–900')
    const formula = typeof raw.formula === 'string' && raw.formula.length <= 400 ? raw.formula : undefined
    if (raw.formula !== undefined && formula === undefined) return fail('plot.formula 需要 1–400 字符的 LaTeX')
    const names = params.map(p => p.name)
    if (new Set(names).size !== names.length) return fail('参数名不能重复')
    // Time t may stand for the single independent variable, but never overwrite
    // a real parameter, conflate x and t or rewrite part of an identifier.
    const input = [expr, ...(compare ? [compare] : [])]
    const alias = !names.includes('t') && !input.some(s=>/\bx\b/.test(s))
    const expressions = input.map(s=>alias ? s.replace(/\bt\b/g,'x') : s)
    const variables = new Set<string>()
    for (const expression of expressions) {
      const check = compileExprDiag(expression,names)
      if (!check.ok) return fail(check.reason)
      for (const name of check.variables) variables.add(name)
    }
    for (const name of names) {
      if (['pi','e'].includes(name) || Object.hasOwn(Object.prototype,name)) return fail('请更换保留参数名 '+name)
      if (!variables.has(name)) return fail('表达式没有使用滑块参数 '+name)
    }
    return { ok: true, widget: { type, title, expr:expressions[0], compare:expressions[1], label, compareLabel, at, formula, params, xMin, xMax, yMin, yMax, ...canvas } }
  }
  if (type === 'card') {
    const e = checkKeys(raw, ['type', 'title', 'body', 'tone', 'buttons'], 'card'); if (e) return fail(e)
    const body = str(raw.body, 600); if (body === null) return fail('card.body 需要 1–600 字符')
    const title = raw.title === undefined ? undefined : str(raw.title, 40); if (title === null) return fail('card.title 过长')
    let tone: Card['tone'] = 'info'
    if (raw.tone !== undefined) { if (raw.tone === 'info' || raw.tone === 'success' || raw.tone === 'warning' || raw.tone === 'danger') tone = raw.tone; else return fail('card.tone 非法') }
    let buttons: Card['buttons'] = []
    if (raw.buttons !== undefined) {
      if (!Array.isArray(raw.buttons) || raw.buttons.length > 3) return fail('card.buttons 最多 3 个')
      for (const b of raw.buttons) {
        if (!isObj(b)) return fail('card.buttons[] 不是对象')
        const be = checkKeys(b, ['label', 'action', 'payload'], 'card.buttons[]'); if (be) return fail(be)
        const label = str(b.label, 12); if (label === null || !LABEL_RE.test(label)) return fail('card.buttons[].label 非法')
        const action = str(b.action, 40); if (action === null || !ID_RE.test(action)) return fail('card.buttons[].action 非法')
        let payload: Record<string, string | number | boolean> = {}
        if (b.payload !== undefined) {
          if (!isObj(b.payload)) return fail('card.buttons[].payload 不是对象')
          for (const [k, v] of Object.entries(b.payload)) {
            if (!ID_RE.test(k)) return fail(`card.buttons[].payload 键 "${k}" 非法`)
            if (typeof v === 'string') { if (v.length > 80) return fail('payload 字符串过长'); payload[k] = v }
            else if (typeof v === 'number' && Number.isFinite(v) || typeof v === 'boolean') payload[k] = v
            else return fail(`card.buttons[].payload.${k} 类型非法`)
          }
        }
        buttons = [...buttons, { label, action, payload }]
      }
    }
    return { ok: true, widget: { type: 'card', title, body, tone, buttons } }
  }
  return fail(`未知 type "${String(type)}"（支持：math / circuit / plot / damping / binary-search / hanoi / card / graph / mindmap / prims / program）`)
}

/** 受限表达式求值：不跑 JS。只认数字、x、参数名、+ - * / ^ 和括号、白名单函数。递归下降，编译期拒绝一切越界 token。 */
export type ExprDiag = { ok: true; fn: (vars: Record<string, number>) => number | null; variables: ReadonlySet<string> } | { ok: false; reason: string }
/** 诊断版：返回失败原因而不是静默 null。渲染器用它把原因画在图上。 */
export function compileExprDiag(expr: string, paramNames: string[]): ExprDiag {
  const bad = (reason: string): ExprDiag => ({ ok: false, reason })
  if (typeof expr !== 'string') return bad('expr 不是字符串')
  if (!/^[A-Za-z0-9_+\-*/^().\s]{1,120}$/.test(expr)) {
    const bad_ch = [...expr].find((c) => !/[A-Za-z0-9_+\-*/^().\s]/.test(c))
    return bad(`非法字符 U+${bad_ch?.codePointAt(0)?.toString(16).toUpperCase()} "${bad_ch}"`)
  }
  const FN: Record<string, (n: number) => number> = { sin: Math.sin, cos: Math.cos, tan: Math.tan, sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, log: Math.log, ln: Math.log }
  const CONST: Record<string, number> = { pi: Math.PI, e: Math.E }
  const tokens = expr.match(/([A-Za-z_][A-Za-z0-9_]*|\d+\.?\d*|\.\d+|[+\-*/^()])/g)
  if (tokens === null) return bad('tokenizer 返回空')
  if (tokens.join('') !== expr.replace(/\s+/g, '')) return bad(`token 拼接不等于原文: tokens=[${tokens.join(',')}]`)
  if (paramNames.some((n) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(n))) return bad(`paramNames 非法: ${JSON.stringify(paramNames)}`)

  type Node = { k: 'num'; v: number } | { k: 'var'; name: string } | { k: 'un'; op: '-'; a: Node } | { k: 'bin'; op: string; a: Node; b: Node } | { k: 'call'; fn: string; a: Node }
  let pos = 0
  let unknownName: string | null = null
  const peek = () => tokens[pos]
  const next = () => tokens[pos++]
  const isIdent = (t: string | undefined) => t !== undefined && /^[A-Za-z_]/.test(t)
  const isNum = (t: string | undefined) => t !== undefined && /^[\d.]/.test(t)
  const variables = new Set<string>()

  function primary(): Node | null {
    const t = next()
    if (t === undefined) return null
    if (t === '(') { const e = expr0(); return next() === ')' ? e : null }
    if (isNum(t)) return { k: 'num', v: parseFloat(t) }
    if (isIdent(t)) {
      if (peek() === '(') {
        if (!Object.hasOwn(FN,t)) return null
        next(); const a = expr0(); if (a === null || next() !== ')') return null
        return { k: 'call', fn: t, a }
      }
      if (t === 'x' || paramNames.includes(t) || Object.hasOwn(CONST,t)) {
        variables.add(t)
        return { k: 'var', name: t }
      }
      // 报清楚是哪个名字不认识，而不是含糊的「解析失败 @token[n]」
      unknownName = t
      return null
    }
    return null
  }
  // Exponents associate to the right and bind more tightly than a leading sign.
  function signedPower(): Node | null {
    if (peek() === '-' || peek() === '+') {
      const sign = next()
      const a = signedPower()
      return a === null || sign === '+' ? a : { k: 'un', op: '-', a }
    }
    const a = primary()
    if (a === null || peek() !== '^') return a
    next()
    const b = signedPower()
    return b === null ? null : { k: 'bin', op: '^', a, b }
  }
  function term(): Node | null {
    let a = signedPower(); if (a === null) return null
    while (peek() === '*' || peek() === '/') { const op = next()!; const b = signedPower(); if (b === null) return null; a = { k: 'bin', op, a, b } }
    return a
  }
  function expr0(): Node | null {
    let a = term(); if (a === null) return null
    while (peek() === '+' || peek() === '-') { const op = next()!; const b = term(); if (b === null) return null; a = { k: 'bin', op, a, b } }
    return a
  }
  const root = expr0()
  if (root === null) {
    if (unknownName !== null) {
      const known = ['x', ...paramNames, ...Object.keys(CONST)].join('、')
      return bad(`未知名字 "${unknownName}"（可用：${known}）`)
    }
    return bad(`解析失败 @token[${pos}]=${JSON.stringify(tokens[pos])} tokens=[${tokens.join(',')}]`)
  }
  if (pos !== tokens.length) return bad(`残余 token @${pos}: ${JSON.stringify(tokens.slice(pos))}`)

  let lastReason = ''
  const evalNode = (n: Node, vars: Record<string, number>): number | null => {
    switch (n.k) {
      case 'num': return n.v
      case 'var': { const v = n.name === 'x' ? vars.x : CONST[n.name] ?? vars[n.name]; if (typeof v !== 'number' || !Number.isFinite(v)) { lastReason = `变量 ${n.name} 非数字: ${typeof v} ${String(v).slice(0,20)}`; return null } return v }
      case 'un': { const a = evalNode(n.a, vars); return a === null ? null : -a }
      case 'call': { const a = evalNode(n.a, vars); if (a === null) return null; const r = FN[n.fn]!(a); return Number.isFinite(r) ? r : null }
      case 'bin': {
        const a = evalNode(n.a, vars), b = evalNode(n.b, vars); if (a === null || b === null) return null
        let r: number
        if (n.op === '+') r = a + b; else if (n.op === '-') r = a - b; else if (n.op === '*') r = a * b
        else if (n.op === '/') r = a / b; else r = Math.pow(a, b)
        return Number.isFinite(r) ? r : null
      }
    }
  }
  const fn = (vars: Record<string, number>): number | null => { lastReason = ''; const r = evalNode(root, vars); if (r === null && !lastReason) lastReason = '运算结果非有限数（如除零/溢出）'; return r }
  fn.reason = () => lastReason
  return { ok: true, fn, variables }
}
export function compileExpr(expr: string, paramNames: string[]): (vars: Record<string, number>) => number | null {
  const d = compileExprDiag(expr, paramNames)
  return d.ok ? d.fn : () => null
}

/** 逻辑表达式求值（仅 0/1 变量，支持 & | ^ ! 和括号）。解析失败返回 null。 */
export function evalLogic(expr: string, vars: Record<string, number>): number | null {
  const toks = expr.match(/[A-Za-z_][A-Za-z0-9_]*|[01]|[&|^!()]/g)
  if (toks === null || toks.join('') !== expr.replace(/\s+/g, '')) return null
  const out: string[] = []; const ops: string[] = []
  const prec: Record<string, number> = { '|': 1, '^': 2, '&': 3, '!': 4 }
  let prev: string | null = null
  for (const t of toks) {
    if (/^[A-Za-z_01]/.test(t)) {
      if (prev !== null && /[A-Za-z_01)]/.test(prev)) return null
      out.push(t)
    } else if (t === '(') { ops.push(t) }
    else if (t === ')') { while (ops.length && ops[ops.length - 1] !== '(') out.push(ops.pop()!); if (ops.pop() === undefined) return null }
    else {
      while (ops.length) { const top = ops[ops.length - 1]!; if (top === '(') break; if (prec[top]! >= prec[t]!) out.push(ops.pop()!); else break }
      ops.push(t)
    }
    prev = t
  }
  while (ops.length) { const op = ops.pop()!; if (op === '(') return null; out.push(op) }
  const st: number[] = []
  for (const t of out) {
    if (/^[01]$/.test(t)) { st.push(+t); continue }
    if (/^[A-Za-z_]/.test(t)) { const v = Object.prototype.hasOwnProperty.call(vars, t) ? vars[t] : undefined; if (typeof v !== 'number' || !Number.isFinite(v)) return null; st.push(v); continue }
    if (t === '!') { const a = st.pop(); if (a === undefined) return null; st.push(a ? 0 : 1); continue }
    const b = st.pop(), a = st.pop(); if (a === undefined || b === undefined) return null
    if (t === '&') st.push(a & b); else if (t === '|') st.push(a | b); else if (t === '^') st.push(a ^ b); else return null
  }
  const r = st.pop(); return st.length === 0 && r !== undefined ? r : null
}


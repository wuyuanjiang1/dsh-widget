/**
 * 最小 TeX 排版器：把公式排成 SVG 原语。
 *
 * 为什么不用 KaTeX / MathJax：它们要外部 CSS + 字体文件，插件是离线运行的，
 * 而且在 DSH 里没有可靠的静态资源路径。这里自己排，只依赖 `<text>` 和几条线。
 *
 * 支持的子集：
 *   \frac{a}{b}  \sqrt{x}  x^{2}  x_{i}  \text{中文}  \mathrm{ABC}
 *   希腊字母 \alpha…\Omega、常用算符 \times \cdot \pm \le \ge \approx \to \infty 等
 *   \sin \cos \log 这类函数名排正体
 *
 * 排版约定：返回的原语以**左边缘、基线**为原点（和 SVG `<text>` 的 y 语义一致）。
 */
import type { Prim } from './prims.ts'

export type TexBox = { w: number; h: number; d: number; prims: Prim[] }

const GREEK: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ',
  iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ',
  tau: 'τ', upsilon: 'υ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ',
  Psi: 'Ψ', Omega: 'Ω',
}

const SYMBOLS: Record<string, string> = {
  times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', ast: '∗',
  le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼',
  to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', Leftrightarrow: '⇔', mapsto: '↦',
  infty: '∞', partial: '∂', nabla: '∇', sum: '∑', prod: '∏', int: '∫', oint: '∮',
  in: '∈', notin: '∉', subset: '⊂', cup: '∪', cap: '∩', forall: '∀', exists: '∃',
  angle: '∠', perp: '⊥', parallel: '∥', degree: '°', prime: '′', ldots: '…', cdots: '⋯',
  langle: '⟨', rangle: '⟩', lbrace: '{', rbrace: '}', '%': '%', '&': '&', '#': '#', '_': '_',
  quad: ' ', qquad: '  ',
}

const FUNCS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'log', 'ln', 'lg', 'exp', 'max', 'min', 'lim', 'det', 'dim', 'gcd', 'mod'])

/** 关系符/二元算符：两侧要留空隙 */
const BINARY = new Set(['+', '−', '-', '=', '<', '>', '×', '·', '÷', '±', '∓', '≤', '≥', '≠', '≈', '≡', '→', '←', '⇒', '⇔', '∈', '⊂', '∪', '∩', '∼', '↦'])

/** 单字符宽度（em），按无衬线字体粗估；渲染时用 textLength 强制对齐，误差不会累积 */
function charWidth(ch: string): number {
  if (/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch)) return 1.0
  if (ch === ' ') return 0.28
  if ('iIlj|!.,:;\'`'.includes(ch)) return 0.28
  if ('mwMW'.includes(ch)) return 0.82
  if ('frt'.includes(ch)) return 0.4
  if ('()[]{}'.includes(ch)) return 0.36
  if ('-−+=<>~±×·÷≤≥≠≈'.includes(ch)) return 0.62
  if (/[0-9]/.test(ch)) return 0.56
  if (/[A-Z]/.test(ch)) return 0.68
  if (/[a-z]/.test(ch)) return 0.52
  if (/[\u0391-\u03c9]/.test(ch)) return 0.6
  return 0.58
}

function textWidth(text: string, size: number): number {
  let w = 0
  for (const ch of text) w += charWidth(ch)
  return w * size
}

type Node =
  | { kind: 'run'; text: string; upright: boolean; italic: boolean }
  | { kind: 'frac'; num: Node[]; den: Node[] }
  | { kind: 'sqrt'; body: Node[] }
  | { kind: 'script'; base: Node; sup?: Node[]; sub?: Node[] }
  | { kind: 'space'; w: number }

/** 把 TeX 切成 token：命令、花括号、上下标、普通字符 */
function tokenize(src: string): string[] {
  const out: string[] = []
  let i = 0
  while (i < src.length) {
    const ch = src[i]!
    if (ch === '\\') {
      let j = i + 1
      if (j < src.length && /[A-Za-z]/.test(src[j]!)) {
        while (j < src.length && /[A-Za-z]/.test(src[j]!)) j++
        out.push(src.slice(i, j))
        i = j
      } else {
        out.push(src.slice(i, j + 1))
        i = j + 1
      }
      continue
    }
    if (ch === '{' || ch === '}' || ch === '^' || ch === '_') { out.push(ch); i++; continue }
    if (ch === ' ') { i++; continue }
    out.push(ch)
    i++
  }
  return out
}

function parseSeq(tokens: string[], pos: { i: number }, stopAtBrace = false): Node[] {
  const nodes: Node[] = []
  while (pos.i < tokens.length) {
    const t = tokens[pos.i]!
    if (t === '}') { if (stopAtBrace) { pos.i++; break } pos.i++; continue }
    if (t === '^' || t === '_') {
      pos.i++
      const arg = parseArg(tokens, pos)
      const last = nodes.pop()
      if (last === undefined) { nodes.push({ kind: 'script', base: { kind: 'run', text: '', upright: true, italic: false }, sup: t === '^' ? arg : undefined, sub: t === '_' ? arg : undefined }); continue }
      if (last.kind === 'script') { if (t === '^') last.sup = arg; else last.sub = arg; nodes.push(last); continue }
      nodes.push({ kind: 'script', base: last, sup: t === '^' ? arg : undefined, sub: t === '_' ? arg : undefined })
      continue
    }
    if (t === '\\frac') {
      pos.i++
      const num = parseArg(tokens, pos)
      const den = parseArg(tokens, pos)
      nodes.push({ kind: 'frac', num, den })
      continue
    }
    if (t === '\\sqrt') {
      pos.i++
      nodes.push({ kind: 'sqrt', body: parseArg(tokens, pos) })
      continue
    }
    if (t === '\\text' || t === '\\mathrm' || t === '\\mathbf' || t === '\\operatorname') {
      pos.i++
      const raw = readRawGroup(tokens, pos)
      nodes.push({ kind: 'run', text: raw, upright: true, italic: false })
      continue
    }
    if (t === '\\left' || t === '\\right') { pos.i++; continue }
    if (t.startsWith('\\')) {
      pos.i++
      const name = t.slice(1)
      if (GREEK[name] !== undefined) { nodes.push({ kind: 'run', text: GREEK[name]!, upright: false, italic: true }); continue }
      if (SYMBOLS[name] !== undefined) { nodes.push({ kind: 'run', text: SYMBOLS[name]!, upright: true, italic: false }); continue }
      if (FUNCS.has(name)) { nodes.push({ kind: 'run', text: name, upright: true, italic: false }); nodes.push({ kind: 'space', w: 0.18 }); continue }
      // 未知命令：原样输出命令名，别把公式整条吃掉
      nodes.push({ kind: 'run', text: name, upright: true, italic: false })
      continue
    }
    pos.i++
    if (t === '{') { const inner = parseSeq(tokens, pos, true); nodes.push(...inner); continue }
    if (t === '~') { nodes.push({ kind: 'space', w: 0.3 }); continue }
    nodes.push({ kind: 'run', text: t, upright: /[0-9+\-−=<>(),.]/.test(t), italic: /[a-zA-Z]/.test(t) })
  }
  return nodes
}

function parseArg(tokens: string[], pos: { i: number }): Node[] {
  const t = tokens[pos.i]
  if (t === '{') { pos.i++; return parseSeq(tokens, pos, true) }
  if (t === undefined) return []
  pos.i++
  if (t.startsWith('\\')) {
    const name = t.slice(1)
    if (GREEK[name] !== undefined) return [{ kind: 'run', text: GREEK[name]!, upright: false, italic: true }]
    if (SYMBOLS[name] !== undefined) return [{ kind: 'run', text: SYMBOLS[name]!, upright: true, italic: false }]
    return [{ kind: 'run', text: name, upright: true, italic: false }]
  }
  return [{ kind: 'run', text: t, upright: /[0-9+\-−=<>(),.]/.test(t), italic: /[a-zA-Z]/.test(t) }]
}

function readRawGroup(tokens: string[], pos: { i: number }): string {
  if (tokens[pos.i] !== '{') { const t = tokens[pos.i]; pos.i++; return t ?? '' }
  pos.i++
  let depth = 1
  let out = ''
  while (pos.i < tokens.length && depth > 0) {
    const t = tokens[pos.i]!
    if (t === '{') depth++
    else if (t === '}') { depth--; if (depth === 0) { pos.i++; break } }
    if (depth > 0) out += t.startsWith('\\') ? (SYMBOLS[t.slice(1)] ?? GREEK[t.slice(1)] ?? t.slice(1)) : t
    pos.i++
  }
  return out
}

/**
 * 平移路径：`path.d` 是字符串，坐标烤在里面，必须自己解析。
 * 每个命令的参数形状不同（H/V 单值、A 只有最后一对是坐标），所以要按命令表处理。
 */
const PATH_ARITY: Record<string, { pairs: number; singles: number; arc?: boolean }> = {
  M: { pairs: 1, singles: 0 }, L: { pairs: 1, singles: 0 }, T: { pairs: 1, singles: 0 },
  C: { pairs: 3, singles: 0 }, S: { pairs: 2, singles: 0 }, Q: { pairs: 2, singles: 0 },
  H: { pairs: 0, singles: 1 }, V: { pairs: 0, singles: 1 },
  A: { pairs: 1, singles: 5, arc: true },
  Z: { pairs: 0, singles: 0 },
}

function offsetPathD(d: string, dx: number, dy: number): string {
  if (dx === 0 && dy === 0) return d
  const out: string[] = []
  const re = /([MLHVCSQTAZmlhvcsqtaz])|(-?\d*\.?\d+(?:e[-+]?\d+)?)/g
  let cmd = ''
  let buf: string[] = []
  const flush = (): void => {
    if (buf.length === 0) return
    const spec = PATH_ARITY[cmd.toUpperCase()]
    if (spec === undefined) { out.push(cmd + buf.join(' ')); buf = []; return }
    const nums = buf.map(Number)
    const upper = cmd === cmd.toUpperCase()
    const sx = upper ? dx : dx
    const sy = upper ? dy : dy
    if (spec.arc === true) {
      // rx ry rot laf sf x y
      for (let i = 0; i < nums.length; i += 7) {
        const seg = nums.slice(i, i + 7)
        if (seg.length >= 7) { seg[5] = (seg[5] ?? 0) + sx; seg[6] = (seg[6] ?? 0) + sy }
        out.push(cmd + seg.join(' '))
        cmd = cmd === 'A' ? 'A' : 'a'
      }
      buf = []
      return
    }
    for (let i = 0; i < spec.singles; i++) if (nums[i] !== undefined) nums[i] = (nums[i] ?? 0) + (i === 0 ? sx : sy)
    const off = spec.singles
    for (let i = 0; i < spec.pairs; i++) {
      if (nums[off + i * 2] !== undefined) nums[off + i * 2] = (nums[off + i * 2] ?? 0) + sx
      if (nums[off + i * 2 + 1] !== undefined) nums[off + i * 2 + 1] = (nums[off + i * 2 + 1] ?? 0) + sy
    }
    out.push(cmd + nums.map((n) => Math.round(n * 1000) / 1000).join(' '))
    // 隐式重复同一命令
    if (cmd === 'M') cmd = 'L'
    buf = []
  }
  let m: RegExpExecArray | null
  while ((m = re.exec(d)) !== null) {
    if (m[1] !== undefined) { flush(); cmd = m[1] } else { buf.push(m[2]!) }
  }
  flush()
  return out.join(' ')
}

function shift(prims: Prim[], dx: number, dy: number): Prim[] {
  return prims.map((p) => {
    const q = { ...p } as Record<string, unknown>
    for (const k of ['x', 'x1', 'x2', 'cx']) if (typeof q[k] === 'number') q[k] = (q[k] as number) + dx
    for (const k of ['y', 'y1', 'y2', 'cy']) if (typeof q[k] === 'number') q[k] = (q[k] as number) + dy
    if (typeof q.d === 'string') q.d = offsetPathD(q.d, dx, dy)
    return q as unknown as Prim
  })
}

function run(text: string, size: number, italic: boolean, upright: boolean): TexBox {
  if (text === '') return { w: 0, h: 0, d: 0, prims: [] }
  const w = textWidth(text, size)
  return {
    w,
    h: size * 0.72,
    d: size * 0.22,
    prims: [{ p: 'text', x: 0, y: 0, t: text, size, anchor: 'start', italic: italic && !upright, len: w, fill: 'text' }],
  }
}

function seqBox(nodes: Node[], size: number): TexBox {
  const prims: Prim[] = []
  let x = 0
  let h = 0
  let d = 0
  let prevWasBinary = false
  nodes.forEach((node, index) => {
    // 二元算符两侧留白
    const isBinary = node.kind === 'run' && node.text.length === 1 && BINARY.has(node.text)
    if (isBinary && x > 0) x += size * 0.22
    if (prevWasBinary) x += size * 0.22
    const box = layout(node, size)
    prims.push(...shift(box.prims, x, 0))
    x += box.w
    h = Math.max(h, box.h)
    d = Math.max(d, box.d)
    prevWasBinary = isBinary
    void index
  })
  return { w: x, h: h || size * 0.72, d: d || size * 0.22, prims }
}

function layout(node: Node, size: number): TexBox {
  switch (node.kind) {
    case 'run':
      return run(node.text, size, node.italic, node.upright)
    case 'space':
      return { w: node.w * size, h: 0, d: 0, prims: [] }
    case 'frac': {
      const inner = size * 0.88
      const num = seqBox(node.num, inner)
      const den = seqBox(node.den, inner)
      const gap = size * 0.14
      const barY = -size * 0.3
      const w = Math.max(num.w, den.w) + size * 0.28
      const prims: Prim[] = []
      prims.push(...shift(num.prims, (w - num.w) / 2, barY - gap - num.d))
      prims.push(...shift(den.prims, (w - den.w) / 2, barY + gap + den.h))
      prims.push({ p: 'line', x1: 0, y1: barY, x2: w, y2: barY, stroke: 'text', sw: Math.max(1, size * 0.055), fill: 'none' })
      return { w, h: num.h + gap + Math.abs(barY), d: den.d + gap + Math.abs(barY) * 0.2 + size * 0.1, prims }
    }
    case 'sqrt': {
      const inner = size * 0.95
      const body = seqBox(node.body, inner)
      const pad = size * 0.12
      const tick = size * 0.42
      const w = body.w + pad + tick
      const top = -(body.h + size * 0.12)
      const prims: Prim[] = []
      prims.push(...shift(body.prims, tick + pad * 0.4, 0))
      prims.push({
        p: 'path',
        d: `M0 ${-size * 0.12} L${size * 0.16} ${-size * 0.32} L${size * 0.3} ${-size * 0.02} L${tick} ${top} L${w} ${top}`,
        stroke: 'text',
        sw: Math.max(1, size * 0.055),
        fill: 'none',
      })
      return { w, h: body.h + size * 0.16, d: body.d, prims }
    }
    case 'script': {
      const base = layout(node.base, size)
      const prims: Prim[] = [...base.prims]
      const small = size * 0.7
      let w = base.w
      let h = base.h
      let d = base.d
      if (node.sup !== undefined) {
        const sup = seqBox(node.sup, small)
        prims.push(...shift(sup.prims, base.w + size * 0.02, -size * 0.42))
        w = Math.max(w, base.w + size * 0.02 + sup.w)
        h = Math.max(h, size * 0.42 + sup.h)
      }
      if (node.sub !== undefined) {
        const sub = seqBox(node.sub, small)
        prims.push(...shift(sub.prims, base.w + size * 0.02, size * 0.24))
        w = Math.max(w, base.w + size * 0.02 + sub.w)
        d = Math.max(d, size * 0.24 + sub.d)
      }
      return { w, h, d, prims }
    }
  }
}

/** 把 TeX 排成原语；原点在左边缘、基线。解析永不抛异常，失败时返回错误串由调用方决定怎么显示。 */
export function texToPrims(tex: string, size = 15): { ok: true; box: TexBox } | { ok: false; error: string } {
  try {
    const tokens = tokenize(tex)
    const nodes = parseSeq(tokens, { i: 0 })
    const box = seqBox(nodes, size)
    return { ok: true, box }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/** 给外部用：按 anchor 把公式摆到 (x, y) */
export function placeTex(tex: string, x: number, y: number, size: number, anchor: 'start' | 'middle' | 'end'): { prims: Prim[]; w: number } | { error: string } {
  const laid = texToPrims(tex, size)
  if (!laid.ok) return { error: laid.error }
  const dx = anchor === 'start' ? x : anchor === 'middle' ? x - laid.box.w / 2 : x - laid.box.w
  return { prims: shift(laid.box.prims, dx, y), w: laid.box.w }
}

/**
 * 把 JS 风格的表达式尽力转成 TeX：`sqrt(x^2+b^2)` → `\sqrt{x^2+b^2}`、`*` → `\cdot`、`pi` → `\pi`。
 * 只做视觉改善，不做语义保证——复杂式子请直接用 `formula` 字段写 LaTeX。
 */
export function jsExprToTex(expr: string): string {
  let out = expr.replace(/\s+/g, ' ').trim()
  // sqrt(...) → \sqrt{...}（处理一层括号配对）
  out = out.replace(/sqrt\(([^()]*)\)/g, '\\sqrt{$1}')
  out = out.replace(/\bpi\b/g, '\\pi')
  out = out.replace(/\*/g, ' \\cdot ')
  out = out.replace(/\b(sin|cos|tan|log|ln|exp)\b/g, '\\$1 ')
  out = out.replace(/<=/g, ' \\le ').replace(/>=/g, ' \\ge ')
  out = out.replace(/\s{2,}/g, ' ')
  return out
}

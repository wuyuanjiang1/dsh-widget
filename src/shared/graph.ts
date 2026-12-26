/**
 * graph 层：节点/边 + 布局 → 编译为 primitive。
 *
 * 模型写结构（谁连谁），不写坐标。布局算法在此：
 *   layered: 按拓扑层级分列（门电路、流程图、管道）
 *   tree:    根在左/上，子节点向右/下展开（思维导图、组织架构）
 *   mindmap: 客户端按容器宽度排版，纯图元输出回退到 tree
 *   radial:  根在中心，子节点环形展开（思维导图放射状）
 *   manual:  节点自带 x/y（示意图、波面图）
 *
 * shape 开放注册表：内置几何 + 门符号；custom 允许一段经校验的 SVG path（0..w, 0..h 坐标系）。
 * 边语义只有"连接"。可带 label 和 arrow。
 *
 * 可选 simulate：节点带 gate 语义时启用门级仿真（复用 state 层）。
 */

import { validatePathD, type Prim } from './prims.ts'

export type ShapeSpec =
  | 'rect' | 'round' | 'pill' | 'circle' | 'diamond' | 'text' | 'icon'
  | 'gate-and' | 'gate-or' | 'gate-nand' | 'gate-nor' | 'gate-xor' | 'gate-xnor' | 'gate-not' | 'gate-buf' | 'gate-mux'
  | { custom: string; w: number; h: number; anchor?: 'center' | 'left' }

export type GraphNode = { id: string; label?: string; shape?: ShapeSpec; x?: number; y?: number; w?: number; h?: number; color?: string; fill?: string; gate?: string; sub?: string }
export type GraphEdge = { from: string; to: string; slot?: number; label?: string; dashed?: boolean; arrow?: 'end' | 'start' | 'both' | 'none'; color?: string }
export type GraphLayout = { kind: 'layered' | 'tree' | 'mindmap' | 'radial' | 'manual'; dir?: 'LR' | 'TB' | 'RL' | 'BT'; gapX?: number; gapY?: number; radius?: number }

export type GraphSpec = {
  type: 'graph'
  title?: string
  nodes: GraphNode[]
  edges: GraphEdge[]
  layout: GraphLayout
  state?: unknown // 交给 validateState 再校验
  note?: string
  action?: string
}

export type GraphResult = { ok: true; spec: GraphSpec } | { ok: false; error: string }

const ID = /^[A-Za-z][A-Za-z0-9_]{0,15}$/
const SHAPES = new Set(['rect', 'round', 'pill', 'circle', 'diamond', 'text', 'icon', 'gate-and', 'gate-or', 'gate-nand', 'gate-nor', 'gate-xor', 'gate-xnor', 'gate-not', 'gate-buf', 'gate-mux'])
const isShape = (s: string): s is Extract<ShapeSpec, string> => SHAPES.has(s)
const GATES = new Set(['and', 'or', 'nand', 'nor', 'xor', 'xnor', 'not', 'buf', 'mux'])

export const GRAPH_LIMITS = { nodes: 40, mindmapNodes: 64, edges: 80, label: 64, sub: 48 } as const

function colorOk(c: unknown): boolean { if (typeof c !== 'string') return false; return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(c) || ['primary', 'text', 'muted', 'border', 'surface', 'surface2', 'danger', 'success', 'warning', 'accent', 'none', 'transparent'].includes(c) }

export function validateGraph(raw: unknown): GraphResult {
  const fail = (e: string): GraphResult => ({ ok: false, error: e })
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return fail('graph 必须是对象')
  const o = raw as Record<string, unknown>
  for (const k of Object.keys(o)) if (!['type', 'title', 'nodes', 'edges', 'layout', 'state', 'note', 'action', 'width', 'height'].includes(k)) return fail(`未知字段 "${k}"`)
  if (!Array.isArray(o.edges) || o.edges.length > GRAPH_LIMITS.edges) return fail(`edges 最多 ${GRAPH_LIMITS.edges} 条`)
  if (typeof o.layout !== 'object' || o.layout === null) return fail('layout 必须是对象')
  const L = o.layout as Record<string, unknown>
  for (const k of Object.keys(L)) if (!['kind', 'dir', 'gapX', 'gapY', 'radius'].includes(k)) return fail(`layout: 未知字段 "${k}"`)
  if (L.kind !== 'layered' && L.kind !== 'tree' && L.kind !== 'mindmap' && L.kind !== 'radial' && L.kind !== 'manual') return fail('layout.kind 必须是 layered/tree/mindmap/radial/manual')
  // Mind maps can collapse branches instead of laying out every child at once.
  const limit = L.kind==='mindmap' ? GRAPH_LIMITS.mindmapNodes : GRAPH_LIMITS.nodes
  if (!Array.isArray(o.nodes) || o.nodes.length < 1 || o.nodes.length > limit) return fail(`nodes 需要 1–${limit} 个（包括根和分支）`)
  const layout: GraphLayout = { kind: L.kind }
  if (L.dir !== undefined) { if (L.dir === 'LR' || L.dir === 'TB' || L.dir === 'RL' || L.dir === 'BT') layout.dir = L.dir; else return fail('layout.dir 非法') }
  for (const k of ['gapX', 'gapY', 'radius'] as const) { const v = L[k]; if (v !== undefined) { if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 400) return fail(`layout.${k} 非法`); layout[k] = v } }
  const ids = new Set<string>()
  const nodes: GraphNode[] = []
  for (let i = 0; i < o.nodes.length; i++) {
    const n = o.nodes[i]; if (typeof n !== 'object' || n === null) return fail(`nodes[${i}] 不是对象`)
    const r = n as Record<string, unknown>
    for (const k of Object.keys(r)) if (!['id', 'label', 'shape', 'x', 'y', 'w', 'h', 'color', 'fill', 'gate', 'sub'].includes(k)) return fail(`nodes[${i}]: 未知字段 "${k}"`)
    if (typeof r.id !== 'string' || !ID.test(r.id)) return fail(`nodes[${i}].id 非法`)
    if (ids.has(r.id)) return fail(`nodes[${i}].id 重复`); ids.add(r.id)
    const label = r.label === undefined ? undefined : (typeof r.label === 'string' && r.label.length <= GRAPH_LIMITS.label ? r.label : null); if (label === null) return fail(`nodes[${i}].label 过长`)
    const sub = r.sub === undefined ? undefined : (typeof r.sub === 'string' && r.sub.length <= GRAPH_LIMITS.sub ? r.sub : null); if (sub === null) return fail(`nodes[${i}].sub 过长`)
    let shape: ShapeSpec | undefined
    if (r.shape !== undefined) {
      if (typeof r.shape === 'string') { if (!isShape(r.shape)) return fail(`nodes[${i}].shape 未知 "${r.shape}"`); shape = r.shape }
      else if (typeof r.shape === 'object' && r.shape !== null) {
        const c = r.shape as Record<string, unknown>
        for (const k of Object.keys(c)) if (!['custom', 'w', 'h', 'anchor'].includes(k)) return fail(`nodes[${i}].shape: 未知字段 "${k}"`)
        const e = validatePathD(c.custom); if (e) return fail(`nodes[${i}].shape.custom: ${e}`)
        if (typeof c.w !== 'number' || typeof c.h !== 'number' || c.w <= 0 || c.h <= 0 || c.w > 300 || c.h > 300) return fail(`nodes[${i}].shape.w/h 需要 0–300`)
        const anchor = c.anchor === undefined ? 'center' : (c.anchor === 'center' || c.anchor === 'left' ? c.anchor : null); if (anchor === null) return fail(`nodes[${i}].shape.anchor 非法`)
        shape = { custom: c.custom as string, w: c.w, h: c.h, anchor }
      } else return fail(`nodes[${i}].shape 非法`)
    }
    const num = (v: unknown, k2: string, min: number, max: number) => v === undefined ? undefined : (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null as unknown as undefined)
    const x = num(r.x, 'x', -5000, 5000); if (x === null) return fail(`nodes[${i}].x 非法`)
    const y = num(r.y, 'y', -5000, 5000); if (y === null) return fail(`nodes[${i}].y 非法`)
    const w = num(r.w, 'w', 8, 400); if (w === null) return fail(`nodes[${i}].w 非法`)
    const h = num(r.h, 'h', 8, 400); if (h === null) return fail(`nodes[${i}].h 非法`)
    if (r.color !== undefined && !colorOk(r.color)) return fail(`nodes[${i}].color 非法`)
    if (r.fill !== undefined && !colorOk(r.fill)) return fail(`nodes[${i}].fill 非法`)
    let gate: string | undefined
    if (r.gate !== undefined) { if (typeof r.gate !== 'string' || !GATES.has(r.gate)) return fail(`nodes[${i}].gate 必须是 ${[...GATES].join('/')}`); gate = r.gate }
    nodes.push({ id: r.id, label, shape, x, y, w, h, color: r.color as string | undefined, fill: r.fill as string | undefined, gate, sub })
  }
  if (layout.kind === 'manual') { for (const n of nodes) if (n.x === undefined || n.y === undefined) return fail('manual 布局需要每个节点有 x/y') }
  const edges: GraphEdge[] = []
  for (let i = 0; i < o.edges.length; i++) {
    const e = o.edges[i]; if (typeof e !== 'object' || e === null) return fail(`edges[${i}] 不是对象`)
    const r = e as Record<string, unknown>
    for (const k of Object.keys(r)) if (!['from', 'to', 'slot', 'label', 'dashed', 'arrow', 'color'].includes(k)) return fail(`edges[${i}]: 未知字段 "${k}"`)
    if (typeof r.from !== 'string' || !ids.has(r.from)) return fail(`edges[${i}].from 未定义`)
    if (typeof r.to !== 'string' || !ids.has(r.to)) return fail(`edges[${i}].to 未定义`)
    if (r.from === r.to) return fail(`edges[${i}]: 不能自连`)
    if (r.slot !== undefined && (typeof r.slot !== 'number' || !Number.isInteger(r.slot) || r.slot < 0 || r.slot > 15)) return fail(`edges[${i}].slot 非法`)
    if (r.label !== undefined && (typeof r.label !== 'string' || r.label.length > GRAPH_LIMITS.label)) return fail(`edges[${i}].label 过长`)
    if (r.dashed !== undefined && typeof r.dashed !== 'boolean') return fail(`edges[${i}].dashed 非法`)
    const arrow = r.arrow === undefined ? undefined : (r.arrow === 'end' || r.arrow === 'start' || r.arrow === 'both' || r.arrow === 'none' ? r.arrow : null); if (arrow === null) return fail(`edges[${i}].arrow 非法`)
    if (r.color !== undefined && !colorOk(r.color)) return fail(`edges[${i}].color 非法`)
    edges.push({ from: r.from, to: r.to, slot: r.slot as number | undefined, label: r.label as string | undefined, dashed: r.dashed as boolean | undefined, arrow: arrow as GraphEdge['arrow'], color: r.color as string | undefined })
  }
  if (layout.kind === 'mindmap') {
    if (nodes.some(n => n.gate) || o.state !== undefined || edges.some(e => e.label)) return fail('思维导图只表示父子关系，请把说明放进节点 sub，门或状态图请用 layered')
    if (!mindTree(nodes, edges)) return fail('思维导图需要一个根节点，其他节点各有一个父节点，所有分支从根向外连接且不能成环')
  }
  // 门语义：有 gate 的节点，其入边数必须符合 arity
  const fanIn: Record<string, number> = {}
  for (const e of edges) fanIn[e.to] = (fanIn[e.to] ?? 0) + 1
  for (const n of nodes) if (n.gate !== undefined) {
    const a = n.gate === 'not' || n.gate === 'buf' ? [1, 1] : n.gate === 'mux' ? [3, 3] : [2, 8]
    const k = fanIn[n.id] ?? 0
    if (k < a[0] || k > a[1]) return fail(`门 ${n.id}（${n.gate}）需要 ${a[0]}–${a[1]} 个输入，当前 ${k}`)
  }
  // 有向环路检测（门电路不允许）
  const hasGate = nodes.some((n) => n.gate !== undefined)
  if (hasGate) {
    const indeg: Record<string, number> = {}; for (const n of nodes) indeg[n.id] = 0
    for (const e of edges) indeg[e.to]!++
    const q = nodes.filter((n) => indeg[n.id] === 0).map((n) => n.id); let seen = 0
    while (q.length) { const id = q.shift()!; seen++; for (const e of edges) if (e.from === id && --indeg[e.to]! === 0) q.push(e.to) }
    if (seen !== nodes.length) return fail('电路存在组合环路')
  }
  const note = o.note === undefined ? undefined : (typeof o.note === 'string' && o.note.length <= 200 ? o.note : null); if (note === null) return fail('note 过长')
  const action = o.action === undefined ? undefined : (typeof o.action === 'string' && ID.test(o.action) ? o.action : null); if (action === null) return fail('action 非法')
  const title = o.title === undefined ? undefined : (typeof o.title === 'string' && o.title.length <= 40 ? o.title : null); if (title === null) return fail('title 过长')
  return { ok: true, spec: { type: 'graph', title, nodes, edges, layout, state: o.state, note, action } }
}

export type Topic = GraphNode & { children: Topic[] }

/** 先验证每个节点至多一次被指向，再从唯一的根检查连通性。分支顺序遵循 edges。 */
export function mindTree(nodes: GraphNode[], edges: GraphEdge[]): Topic | null {
  const topics = new Map<string, Topic>(nodes.map(n => [n.id, { ...n, children: [] }]))
  const roots = new Set(topics.keys())
  for (const edge of edges) {
    const parent = topics.get(edge.from)
    if (!parent || !roots.delete(edge.to)) return null
    parent.children.push(topics.get(edge.to)!)
  }
  if (roots.size !== 1) return null
  const root = topics.get([...roots][0]!)!
  const count = (n: Topic): number => 1 + n.children.reduce((sum, child) => sum + count(child), 0)
  return count(root) === nodes.length ? root : null
}

/* ---------------- 布局 ---------------- */

export type Placed = { id: string; x: number; y: number; w: number; h: number; label?: string; sub?: string; shape?: ShapeSpec; color?: string; fill?: string; gate?: string }


/** 把节点标签拆成多行：先按 \n 拆，再把过长的行按显示宽度折行（中文按 2 计） */
export function labelLines(label: string, maxWidth = 18): string[] {
  const widthOf = (t: string): number => [...t].reduce((n, ch) => n + (/[\u4e00-\u9fff\uff00-\uffef]/.test(ch) ? 2 : 1), 0)
  const out: string[] = []
  for (const raw of label.split('\n')) {
    let line = ''
    for (const ch of raw) {
      if (widthOf(line + ch) > maxWidth && line !== '') { out.push(line); line = ch } else line += ch
    }
    out.push(line)
  }
  return out.length > 0 ? out : ['']
}

export function layoutGraph(spec: GraphSpec): { placed: Placed[]; width: number; height: number } {
  const byId = new Map(spec.nodes.map((n) => [n.id, n]))
  const sizeOf = (n: GraphNode): { w: number; h: number } => {
    if (n.w !== undefined && n.h !== undefined) return { w: n.w, h: n.h }
    if (typeof n.shape === 'object') return { w: n.shape.w, h: n.shape.h }
    if (n.shape === 'circle') return { w: 44, h: 44 }
    if (n.shape && n.shape.startsWith('gate')) return { w: 56, h: 40 }
    if (n.shape === 'diamond') return { w: 80, h: 50 }
    if (n.shape === 'text') return { w: Math.min(200, 14 + (n.label?.length ?? 3) * 13), h: 28 }
    const lines = n.label === undefined ? [] : labelLines(n.label)
    const widest = Math.max(3, ...lines.map((l) => [...l].reduce((k, ch) => k + (/[\u4e00-\u9fff]/.test(ch) ? 13 : 7), 0)))
    const textH = Math.max(1, lines.length) * 16 + (n.sub ? 16 : 0)
    return { w: Math.min(320, 28 + widest), h: Math.max(36, textH + 16) }
  }
  const placed: Placed[] = spec.nodes.map((n) => ({ id: n.id, x: 0, y: 0, ...sizeOf(n), label: n.label, sub: n.sub, shape: n.shape, color: n.color, fill: n.fill, gate: n.gate }))
  const P = new Map(placed.map((p) => [p.id, p]))
  // 边上带文字时，间隙要够放下标签
  const longestEdgeLabel = Math.max(0, ...spec.edges.map((e) => (e.label ?? '').length))
  const gapX = Math.max(spec.layout.gapX ?? 60, 16 + longestEdgeLabel * 11)
  const gapY = spec.layout.gapY ?? 28
  const dir = spec.layout.dir ?? 'LR'
  // 长链自动转向：横向排列超过 6 层会挤成一条线，改成竖排更好读
  let dir2 = dir
  if (spec.layout.kind === 'layered' && (dir === 'LR' || dir === 'RL')) {
    const lvl: Record<string, number> = {}
    for (const n of spec.nodes) lvl[n.id] = 0
    for (let iter = 0; iter < spec.nodes.length; iter++) {
      for (const e of spec.edges) if (lvl[e.to] !== undefined && lvl[e.from] !== undefined) lvl[e.to] = Math.max(lvl[e.to]!, lvl[e.from]! + 1)
    }
    const depth = Math.max(0, ...Object.values(lvl))
    if (depth > 6) dir2 = dir === 'LR' ? 'TB' : 'BT'
  }
  const horizontal = dir2 === 'LR' || dir2 === 'RL'

  if (spec.layout.kind === 'manual') {
    for (const p of placed) { const n = byId.get(p.id)!; p.x = n.x!; p.y = n.y! }
  } else if (spec.layout.kind === 'layered') {
    // 拓扑层级；无入边的节点在第 0 层
    const level: Record<string, number> = {}
    const indeg: Record<string, number> = {}; for (const n of spec.nodes) indeg[n.id] = 0
    for (const e of spec.edges) indeg[e.to]!++
    // Kahn 拓扑：只有当节点所有前驱都已确定 level 后才出队，保证 level = 1 + max(前驱)
    for (const n of spec.nodes) level[n.id] = 0
    const q = spec.nodes.filter((n) => indeg[n.id] === 0).map((n) => n.id)
    while (q.length) {
      const id = q.shift()!
      for (const e of spec.edges) if (e.from === id) {
        level[e.to] = Math.max(level[e.to]!, level[id]! + 1)   // 此时 level[id] 已是最终值
        if (--indeg[e.to]! === 0) q.push(e.to)
      }
    }
    // 输出节点（无出边且不是门）统一放到最后一列，保证"输入在左、输出在右"
    const hasOut = new Set(spec.edges.map((e) => e.from))
    const maxGateLevel = Math.max(0, ...spec.nodes.filter((n) => hasOut.has(n.id)).map((n) => level[n.id] ?? 0))
    const cols: Record<number, Placed[]> = {}
    for (const p of placed) {
      const n = spec.nodes.find((x) => x.id === p.id)!
      const isOutput = !hasOut.has(p.id) && n.gate === undefined && spec.edges.some((e) => e.to === p.id)
      ;(isOutput ? (cols[maxGateLevel + 1] ??= []) : (cols[level[p.id] ?? 0] ??= [])).push(p)
    }
    // 每列垂直居中
    const colH = Object.fromEntries(Object.entries(cols).map(([k, v]) => [k, v.reduce((s, p) => s + p.h, 0) + gapY * (v.length - 1)]))
    const maxH = Math.max(...Object.values(colH), 1)
    let cx = 0
    const colKeys = Object.keys(cols).map(Number).sort((a, b) => a - b)
    const colW: Record<number, number> = {}
    for (const k of colKeys) colW[k] = Math.max(...cols[k]!.map((p) => p.w))
    for (const k of colKeys) {
      let cy = (maxH - colH[k]!) / 2
      for (const p of cols[k]!) { p.x = cx; p.y = cy; cy += p.h + gapY }
      cx += colW[k]! + gapX
    }
  } else if (spec.layout.kind === 'tree' || spec.layout.kind === 'mindmap') {
    // 以无入边节点为根（多个根时依次排）
    const children: Record<string, string[]> = Object.create(null)
    const hasParent = new Set<string>()
    for (const e of spec.edges) { (children[e.from] ??= []).push(e.to); hasParent.add(e.to) }
    const roots = spec.nodes.filter((n) => !hasParent.has(n.id)).map((n) => n.id)
    // 子树高度
    const subH = (id: string, seen = new Set<string>()): number => { if (seen.has(id)) return P.get(id)!.h; seen.add(id); const kids = children[id] ?? []; return kids.length === 0 ? P.get(id)!.h : kids.reduce((s, k) => s + subH(k, seen), 0) + gapY * (kids.length - 1) }
    const place = (id: string, x: number, yTop: number, depth: number) => {
      const p = P.get(id)!; const h = subH(id); p.x = x; p.y = yTop + h / 2 - p.h / 2
      const kids = children[id] ?? []; let cy = yTop
      for (const k of kids) { const kh = subH(k); place(k, x + p.w + gapX, cy, depth + 1); cy += kh + gapY }
    }
    let cy = 0
    for (const r of roots) { const h = subH(r); place(r, 0, cy, 0); cy += h + gapY }
  } else {
    // radial
    const children: Record<string, string[]> = Object.create(null)
    const hasParent = new Set<string>()
    for (const e of spec.edges) { (children[e.from] ??= []).push(e.to); hasParent.add(e.to) }
    const root = spec.nodes.find((n) => !hasParent.has(n.id))?.id ?? spec.nodes[0]!.id
    const radius = spec.layout.radius ?? 140
    // BFS 分环
    const depth: Record<string, number> = { [root]: 0 }; const q = [root]
    while (q.length) { const id = q.shift()!; for (const k of children[id] ?? []) if (depth[k] === undefined) { depth[k] = depth[id]! + 1; q.push(k) } }
    const rings: Record<number, string[]> = {}
    for (const id of Object.keys(depth)) (rings[depth[id]!] ??= []).push(id)
    const maxDepth = Math.max(0, ...Object.values(depth))
    for (const [d, ids] of Object.entries(rings)) {
      const n = ids.length; const r = +d === 0 ? 0 : radius * (+d / Math.max(1, maxDepth))
      ids.forEach((id, i) => { const ang = (2 * Math.PI * i) / n - Math.PI / 2; const p = P.get(id)!; p.x = r * Math.cos(ang) - p.w / 2; p.y = r * Math.sin(ang) - p.h / 2 })
    }
  }
  // 归一化到 (0,0) 起，计算包围盒
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const p of placed) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x + p.w); maxY = Math.max(maxY, p.y + p.h) }
  for (const p of placed) { p.x -= minX; p.y -= minY }
  if (dir2 === 'RL') for (const p of placed) p.x = (maxX - minX) - p.x - p.w
  if (dir2 === 'BT') for (const p of placed) p.y = (maxY - minY) - p.y - p.h
  return { placed, width: maxX - minX, height: maxY - minY }
}

/* ---------------- 编译到 primitive ---------------- */

function gatePath(kind: string, w: number, h: number): { body: string; bubble: boolean; xorArc: boolean } {
  const r = h / 2
  switch (kind) {
    case 'and': case 'nand': return { body: `M0,0 H${(w * 0.45).toFixed(1)} A${r},${r} 0 0 1 ${(w * 0.45).toFixed(1)},${h} H0 Z`, bubble: kind === 'nand', xorArc: false }
    case 'or': case 'nor': return { body: `M0,0 Q${(w * 0.2).toFixed(1)},${r} 0,${h} Q${(w * 0.55).toFixed(1)},${h} ${w},${r} Q${(w * 0.55).toFixed(1)},0 0,0 Z`, bubble: kind === 'nor', xorArc: false }
    case 'xor': case 'xnor': return { body: `M0,0 Q${(w * 0.2).toFixed(1)},${r} 0,${h} Q${(w * 0.55).toFixed(1)},${h} ${w},${r} Q${(w * 0.55).toFixed(1)},0 0,0 Z`, bubble: kind === 'xnor', xorArc: true }
    case 'not': case 'buf': return { body: `M0,0 H${(w * 0.6).toFixed(1)} L${w},${r} L${(w * 0.6).toFixed(1)},${h} H0 Z`, bubble: kind === 'not', xorArc: false }
    case 'mux': return { body: `M${(w * 0.15).toFixed(1)},0 H${(w * 0.85).toFixed(1)} L${w},${h} H0 Z`, bubble: false, xorArc: false }
    default: return { body: `M0,0 H${w} V${h} H0 Z`, bubble: false, xorArc: false }
  }
}

const SHAPE_LABEL: Record<string, string> = { 'gate-and': 'AND', 'gate-or': 'OR', 'gate-nand': 'NAND', 'gate-nor': 'NOR', 'gate-xor': 'XOR', 'gate-xnor': 'XNOR', 'gate-not': 'NOT', 'gate-buf': 'BUF', 'gate-mux': 'MUX' }

/** 节点形状 → primitive（局部坐标，以节点左上角为原点）。bind 到节点 id 以便仿真高亮。 */
export function shapePrims(p: Placed): Prim[] {
  const stroke = p.color ?? 'text'; const fill = p.fill ?? 'surface'
  const bind = p.id
  const label = p.label ?? (typeof p.shape === 'string' ? SHAPE_LABEL[p.shape] : undefined) ?? p.id
  const textPrim = (t: string, dy = 0, size = 12, bold = false, color = 'text'): Prim => ({ p: 'text', x: p.w / 2, y: p.h / 2 + 4 + dy, t, size, anchor: 'middle', fill: color, weight: bold ? 'bold' : 'normal', bind })
  // 多行标签：整体垂直居中
  const textLines = (t: string, size = 12, color = 'text'): Prim[] => {
    // 按节点实际宽度折行：CJK 记 2 个单位，字号 12 时 1 单位 ≈ 6.5px
    const units = Math.max(6, Math.floor((p.w - 18) / 6.5))
    const lines = labelLines(t, units)
    if (lines.length === 1) return [textPrim(t, 0, size, false, color)]
    const lh = size + 3
    const start = -((lines.length - 1) * lh) / 2
    return lines.map((line, i) => textPrim(line, start + i * lh, size, false, color))
  }
  const body: Prim[] = []
  const s = p.gate ? `gate-${p.gate}` : p.shape
  if (typeof s === 'object' && s !== null) {
    body.push({ p: 'path', d: s.custom, stroke, fill, sw: 2, bind })
  } else if (typeof s === 'string' && s.startsWith('gate-')) {
    const kind = s.slice(5)
    const g = gatePath(kind, p.w, p.h)
    if (g.xorArc) body.push({ p: 'path', d: `M-6,0 Q${(p.w * 0.2 - 6).toFixed(1)},${p.h / 2} -6,${p.h}`, stroke, fill: 'none', sw: 2, bind })
    body.push({ p: 'path', d: g.body, stroke, fill, sw: 2, bind })
    if (g.bubble) body.push({ p: 'circle', cx: p.w + 5, cy: p.h / 2, r: 3.5, stroke, fill: 'surface', sw: 2, bind })
    if (p.gate) body.push(textPrim(SHAPE_LABEL[s] ?? kind.toUpperCase(), 0, 10, true))
  } else switch (s) {
    case 'circle': body.push({ p: 'circle', cx: p.w / 2, cy: p.h / 2, r: p.w / 2, stroke, fill, sw: 2, bind }); if (p.label) body.push(textPrim(p.label, 4, 11)); break
    case 'diamond': body.push({ p: 'polygon', pts: [p.w / 2, 0, p.w, p.h / 2, p.w / 2, p.h, 0, p.h / 2], stroke, fill, sw: 2, bind }); if (p.label) body.push(textPrim(p.label, 4, 11)); break
    case 'text': body.push({ p: 'text', x: p.w / 2, y: p.h / 2 + 5, t: label, size: 13, anchor: 'middle', fill: stroke, weight: 'bold', bind }); break
    case 'pill': body.push({ p: 'rect', x: 0, y: 0, w: p.w, h: p.h, rx: p.h / 2, stroke, fill, sw: 2, bind }); body.push(...textLines(label)); break
    case 'round': body.push({ p: 'rect', x: 0, y: 0, w: p.w, h: p.h, rx: 8, stroke, fill, sw: 2, bind }); body.push(...textLines(label)); if (p.sub) body.push(textPrim(p.sub, 14, 10, false, 'muted')); break
    case 'icon': body.push({ p: 'rect', x: 0, y: 0, w: p.w, h: p.h, rx: 10, stroke, fill, sw: 2, bind }); body.push(...textLines(label)); break
    default: body.push({ p: 'rect', x: 0, y: 0, w: p.w, h: p.h, rx: 4, stroke, fill, sw: 2, bind }); body.push(textPrim(label)); if (p.sub) body.push(textPrim(p.sub, 14, 10, false, 'muted'))
  }
  return body
}

/** 边 → 正交折线 primitive。gate 节点的输入按 slot 分到左侧等分位置；输出在右侧中点。 */
export function edgePrims(e: GraphEdge, from: Placed, to: Placed, fanInIndex: number, fanInTotal: number, gateOrder: string[]): Prim[] {
  const stroke = e.color ?? 'muted'
  const bind = `__edge:${e.from}>${e.to}` // 运行时由渲染器按值解析高亮
  const startX = from.x + from.w, startY = from.y + from.h / 2
  const toIsGate = to.gate !== undefined || (typeof to.shape === 'string' && to.shape.startsWith('gate'))
  const slot = e.slot ?? fanInIndex
  const total = Math.max(1, fanInTotal)
  const endX = to.x, endY = toIsGate || fanInTotal > 1 ? to.y + (to.h * (slot + 1)) / (total + 1) : to.y + to.h / 2
  const midX = (startX + endX) / 2
  const path = endY === startY ? `M${startX},${startY} H${endX}` : `M${startX},${startY} H${midX} V${endY} H${endX}`
  const out: Prim[] = [{ p: 'path', d: path, stroke, sw: 2, dash: e.dashed ? '5,4' : undefined, arrow: e.arrow === 'none' ? undefined : 'end', bind: `${e.from}|${e.to}` }]
  if (e.label) {
    // 标签抬到线上方，并垫一块底色遮住底下的线，避免和节点边框/箭头糊在一起
    const horizontalEdge = endY === startY
    const size = 9.5
    const wLabel = [...e.label].reduce((n, ch) => n + (/[\u4e00-\u9fff]/.test(ch) ? size : size * 0.58), 0)
    const lx = horizontalEdge ? midX : midX + 6
    const ly = horizontalEdge ? startY - 6 : (startY + endY) / 2 - 4
    const bgX = horizontalEdge ? midX - wLabel / 2 - 3 : midX + 3
    out.push({ p: 'rect', x: bgX, y: ly - size, w: wLabel + 6, h: size + 4, rx: 3, fill: 'surface', stroke: 'none' })
    out.push({ p: 'text', x: lx, y: ly, t: e.label, size, anchor: horizontalEdge ? 'middle' : 'start', fill: 'muted', bind: `${e.from}|${e.to}` })
  }
  return out
}

export function compileGraph(spec: GraphSpec): { prims: Prim[]; placed: Placed[]; width: number; height: number } {
  const { placed, width, height } = layoutGraph(spec)
  const P = new Map(placed.map((p) => [p.id, p]))
  const PAD = 24
  const prims: Prim[] = []
  // 边先画（在节点下层）
  const fanInCount: Record<string, number> = {}; for (const e of spec.edges) fanInCount[e.to] = (fanInCount[e.to] ?? 0) + 1
  const seen: Record<string, number> = {}
  for (const e of spec.edges) { const f = P.get(e.from)!, t = P.get(e.to)!; const idx = seen[e.to] ?? 0; seen[e.to] = idx + 1; prims.push(...edgePrims(e, { ...f, x: f.x + PAD, y: f.y + PAD }, { ...t, x: t.x + PAD, y: t.y + PAD }, idx, fanInCount[e.to] ?? 1, [])) }
  for (const p of placed) prims.push({ p: 'g', translate: [p.x + PAD, p.y + PAD], items: shapePrims(p) })
  return { prims, placed, width: width + PAD * 2, height: height + PAD * 2 }
}

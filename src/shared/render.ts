import { validateWidget } from './protocol.ts'
import { validateGraph, type GraphResult } from './graph.ts'
import { parseScene } from './scene.ts'
import { validateFlow } from './flow.ts'
import { validatePinout } from './pinout.ts'
import { sharedRevision, validRevision, type Revision } from './revision.ts'

export const FENCE_TYPES = new Set(['math', 'circuit', 'plot', 'sine', 'binary-search', 'hanoi', 'damping', 'card', 'graph', 'mindmap', 'prims', 'program', 'pinout', 'flow'])
export const TOOL = 'widget_render'
export type Card = { card: typeof TOOL; id: string; title: string; kind: 'plot' | 'binary-search' | 'hanoi' | 'damping' | 'mindmap' | 'scene' | 'pinout' | 'flow'; code: string; update?:Revision }
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const label = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const only = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).every(k => keys.includes(k))

// Give the model a shallow tree. IDs, edges and balanced layout belong to the client.
function tree(spec: Record<string, unknown>, title?: string) {
  if (!only(spec, ['type','title','root','branches']) || !label(spec.root) || !Array.isArray(spec.branches) || !spec.branches.length) return null
  const nodes = [{ id: 'root', label: spec.root }]
  const edges: {from:string; to:string}[] = []
  function add(from: string, text: string) {
    const id = 'n' + nodes.length
    nodes.push({ id, label:text })
    edges.push({ from, to:id })
    return id
  }
  for (const branch of spec.branches) {
    if (!record(branch) || !only(branch,['label','items']) || !label(branch.label) || !Array.isArray(branch.items)) return null
    const parent = add('root', branch.label)
    for (const item of branch.items) {
      if (!label(item)) return null
      add(parent, item)
    }
  }
  return { type:'graph', title:title ?? spec.title, layout:{kind:'mindmap'}, nodes, edges }
}

// Tool calls and both fence adapters must accept exactly the same compact tree.
export function validateGraphInput(input: unknown, title?:string): GraphResult {
  if (!record(input) || input.type !== 'mindmap') return validateGraph(input)
  const graph = tree(input,title)
  if (!graph) return {ok:false,error:'思维导图需要 root 和 branches，每支使用 label 和字符串数组 items'}
  return validateGraph(graph)
}

export function prepareCard(input: unknown): Card | string {
  if (!record(input) || !only(input,['id','title','spec','finish']) || (input.finish !== undefined && typeof input.finish !== 'boolean')) return '只填写 id、title、spec 和可选的 finish'
  const {id,title,spec} = input
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(id)) return 'id 使用 1–48 个英文字母、数字、短横线或下划线'
  if (!label(title) || title.length > 40) return 'title 需要 1–40 个字符'
  if (!record(spec) || JSON.stringify(spec).length > 8000) return 'spec 需要长度不超过 8000 字符的 JSON 对象'
  function card(kind: Card['kind'], data: object): Card | string {
    const code = JSON.stringify(data)
    return code.length > 8000 ? '展开后的图形超过 8000 字符，请精简数据' : { ...base, kind, code }
  }
  const base = { card:TOOL, id, title } as const
  if ('preset' in spec) {
    const code = JSON.stringify(spec)
    const scene = parseScene(code)
    if (!scene?.ok) return scene?.error ?? '无效预设'
    return card('scene', spec)
  }
  if (spec.type === 'mindmap') {
    const result = validateGraphInput(spec,title)
    if (!result.ok) return result.error
    return card('mindmap',result.spec)
  }
  if (spec.type === 'flow') {
    const checked = validateFlow(spec,title)
    return checked.ok ? card('flow',checked.spec) : checked.error
  }
  if (spec.type === 'pinout') {
    const result = validatePinout(spec)
    if (!result.ok) return result.error
    // Keep presets compact in history. Revalidate all fields on replay.
    return card('pinout',{...spec,title})
  }
  if (spec.type !== 'plot' && spec.type !== 'sine' && spec.type !== 'binary-search' && spec.type !== 'hanoi' && spec.type !== 'damping') {
    return '仅支持 plot、sine、damping、binary-search、hanoi、mindmap、pinout、flow 或 preset。自定义示例请使用 widget 围栏'
  }
  if ('state' in spec || 'width' in spec || 'height' in spec) return '工具不接收 state、width 或 height，曲线滑块请用 params'
  const result = validateWidget({...spec,title})
  if (!result.ok) return result.error
  const expected=spec.type==='sine'?'plot':spec.type
  if (result.widget.type !== expected) return '控件类型不一致'
  return card(result.widget.type,result.widget)
}

// Treat replayed metadata as untrusted. In particular never pass arbitrary text to DemoFence.
export function readCard(value: unknown): Card | null {
  if (record(value) && value.update!==undefined) {
    const {update,...original}=value
    if (!validRevision(update) || original.kind==='scene') return null
    const card=readCard(original)
    return card ? {...card,update} : null
  }
  if (!record(value) || value.card !== TOOL || typeof value.code !== 'string' || value.code.length > 8000 ||
      !label(value.title) || value.title.length > 40 || typeof value.id !== 'string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(value.id)) return null
  try {
    const spec = JSON.parse(value.code)
    if (!record(spec)) return null
    if (value.kind === 'scene' && 'preset' in spec && parseScene(value.code)?.ok) {
      return {card:TOOL,id:value.id,title:value.title,kind:'scene',code:JSON.stringify(spec)}
    }
    if ((value.kind === 'plot' || value.kind === 'binary-search' || value.kind === 'hanoi' || value.kind === 'damping' || value.kind === 'pinout' || value.kind === 'flow') && spec.type === value.kind && !('preset' in spec)) {
      const { title: _, ...plot } = spec
      const checked = prepareCard({ id:value.id, title:value.title, spec:plot })
      return typeof checked === 'string' ? null : checked
    }
    if (value.kind === 'mindmap' && spec.type === 'graph' && record(spec.layout) && spec.layout.kind === 'mindmap' && validateGraph(spec).ok) {
      return {card:TOOL,id:value.id,title:value.title,kind:value.kind,code:value.code}
    }
  } catch { /* malformed history */ }
  return null
}

const MAX_ARGS_LENGTH = 16000
// Native calls log a JSON string, PTC logs the already parsed object. Keep
// the same size limit for the fallback and never truncate into valid JSON.
export function widgetArgs(value:unknown):string {
  try {
    const raw = typeof value==='string' ? value : record(value) ? JSON.stringify(value) : ''
    return raw && raw.length<=MAX_ARGS_LENGTH ? raw : ''
  } catch { return '' }
}

export function receipt(meta: unknown, content: unknown, argsRaw?: string): Card | null {
  const placeholder=meta!==undefined && meta!==null
  // Some versions supply an empty envelope for normal tool results. Never
  // reinterpret broken card fields or a damaged revision as an ordinary chart.
  if (placeholder && (!record(meta) || ['card','id','kind','title','code','update','baseVersion','token'].some(k=>k in meta))) {
    return readCard(meta)
  }
  // Some host versions retain only the tool arguments and the textual result.
  if (!argsRaw || argsRaw.length > MAX_ARGS_LENGTH || !Array.isArray(content) ||
      content.length !== 1 || content[0]?.type !== 'text' || typeof content[0].text !== 'string') return null
  try {
    const args=JSON.parse(argsRaw)
    if (!record(args)) return null
    const {baseVersion,...input}=args
    const result = prepareCard(input)
    const text=content[0].text
    if (typeof result==='string' || !text.startsWith('[widget:ok] '+result.id+' ')) return null
    const update=sharedRevision(text,result.id)
    if (placeholder && (update || baseVersion!==undefined)) return null
    if (baseVersion!==undefined && (!update || (baseVersion!==update.baseVersion && baseVersion!==String(update.baseVersion)))) return null
    if (text.startsWith('[widget:ok] '+result.id+' 已提交更新。')!==!!update) return null
    if (update) return result.kind==='scene' ? null : {...result,update}
    return text.startsWith('[widget:ok] '+result.id+' 已出图。') && !text.includes('【图表 ') ? result : null
  } catch { return null }
}

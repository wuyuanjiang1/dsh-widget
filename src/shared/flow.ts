/** The model describes the work, never the order of execution or animation code. */
export type Station = {
  id: string
  name: string
  seconds: number
  next: string[]
}
export type Flow = {
  type: 'flow'
  mode: 'line' | 'queue'
  title?: string
  stations: Station[]
  interval: number
  travel: number
  capacity: number
  entry: string
  exit: string
  autoplay: boolean
}
type Result = {ok:true; spec:Flow} | {ok:false; error:string}
const error = (reason:string):Result => ({ok:false,error:'flow · '+reason})
const record = (x:unknown):x is Record<string,unknown> => !!x && typeof x==='object' && !Array.isArray(x)
const only = (x:Record<string,unknown>, fields:string[]) => Object.keys(x).every(k=>fields.includes(k))
const label = (s:unknown, n:number):s is string => typeof s==='string' && s.length<=n && !!s.trim() &&
  !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\uE100-\uE11D\uFFFC]/.test(s)
const seconds = (x:unknown,max:number):x is number =>
  typeof x==='number' && x>=0.1 && x<=max && Number.isInteger(x*10)
function identifier(x:unknown) {
  if (typeof x==='number' && (!Number.isSafeInteger(x) || x<0)) return
  if ((typeof x==='string'||typeof x==='number') && /^[a-zA-Z0-9_-]{1,10}$/.test(String(x))) return String(x)
}

export function validateFlow(input:unknown,cardTitle?:string):Result {
  if (!record(input) || input.type!=='flow' ||
      !only(input,['type','mode','title','stations','interval','travel','capacity','entry','exit','autoplay']))
    return error('仅填 type、mode、stations，可选 title、interval、travel、capacity、entry、exit、autoplay')
  const {mode,stations:rows,title,interval=1,travel=0.6,capacity=3,autoplay=true}=input
  if (mode!=='line' && mode!=='queue') return error('mode 用 line（流水线）或 queue（共用等候队列）')
  if (!Array.isArray(rows) || rows.length<1 || rows.length>24) return error('stations 需要 1 至 24 个工位')
  const queue = mode==='queue'
  const {entry=queue?'到达':'入口',exit=queue?'离开':'出口'}=input
  if ((title!==undefined && !label(title,40)) || (cardTitle!==undefined && !label(cardTitle,40)) ||
      !label(entry,12) || !label(exit,12))
    return error('title 最多 40 字，entry 和 exit 最多 12 字，名称不能为空')
  if (!seconds(interval,30) || !seconds(travel,10))
    return error('interval 为 0.1 至 30 秒，travel 为 0.1 至 10 秒，最多一位小数')
  if (typeof capacity!=='number' || !Number.isInteger(capacity) || capacity<1 || capacity>6)
    return error('每条传送带 capacity 为 1 至 6 的整数')
  if (typeof autoplay!=='boolean') return error('autoplay 应为 true 或 false')

  const stations:Station[]=[]
  const ids=new Set<string>()
  let edges=0
  for (const row of rows) {
    if (!record(row) || !only(row,['id','name','seconds','next'])) return error('每个工位仅填 id、name、seconds、next')
    const id=identifier(row.id)
    if (!id || ids.has(id)) return error('工位 id 需唯一，用 1 至 10 个字母、数字、下划线或短横线')
    ids.add(id)
    const {name=queue?'窗口':'工位',seconds:duration=queue?5:2,next=[]}=row
    if (!label(name,24)) return error(id+' 的 name 需要 1 至 24 字')
    if (!seconds(duration,120)) return error(id+' 的 seconds 为 0.1 至 120 秒，最多一位小数')
    if (!Array.isArray(next) || edges+next.length>36) return error('next 为后继编号数组，全图最多 36 条传送带')
    edges+=next.length
    if (queue && next.length) return error('queue 各窗口共用一条队列，无需 next。多工序改用 line')
    const to:string[]=[]
    for (const n of next) {
      const target=identifier(n)
      if (!target || to.includes(target) || id===target) return error(id+' 的 next 编号无效、重复或指向自己')
      to.push(target)
    }
    stations.push({id,name:name.trim(),seconds:duration,next:to})
  }
  const inbound=new Set<string>()
  for (const station of stations) for (const target of station.next) {
    if (!ids.has(target)) return error(station.id+' 的后继 '+target+' 不在 stations 中，出口不写入 next')
    inbound.add(target)
  }
  if (!queue && stations.length>1 && stations.some(s=>!s.next.length && !inbound.has(s.id)))
    return error('有工位未接入流水线。用 next 连接工位，纯并联窗口请用 queue')
  // Keep canonical key order, including when both the tool and its spec supply a title.
  const name=cardTitle??title
  const spec:Flow={type:'flow',mode,stations,interval,travel,capacity,entry:entry.trim(),exit:exit.trim(),autoplay,
    ...(name?{title:name.trim()}:{})}
  if (compileFlow(spec).levels.flat().length!==stations.length) return error('next 出现循环，请让所有分支最终通向出口')
  return {ok:true,spec}
}

/** Edges own their queues. A level is a layout hint, not a routing shortcut. */
export function compileFlow(spec:Flow) {
  const index=new Map(spec.stations.map(({id},i)=>[id,i]))
  const nodes=spec.stations.map(s=>({
    ...s, duration:Math.round(s.seconds*10), inputs:[] as number[], outputs:[] as number[],
  }))
  const links:{from:number;to:number}[]=[]
  for (const [from,node] of nodes.entries()) for (const id of node.next) {
    const to=index.get(id)!
    nodes[to].inputs.push(links.length)
    node.outputs.push(links.length)
    links.push({from,to})
  }
  const pending=nodes.map(n=>n.inputs.length)
  const sources=nodes.flatMap((_,i)=>pending[i]===0?[i]:[])
  const levels:number[][]=[]
  let layer=sources
  while (layer.length) {
    levels.push(layer)
    const next:number[]=[]
    for (const i of layer) for (const e of nodes[i].outputs) {
      const to=links[e].to
      if (--pending[to]===0) next.push(to)
    }
    layer=next
  }
  return {spec,nodes,links,sources,levels,travelTicks:Math.round(spec.travel*10)}
}
export type Network = ReturnType<typeof compileFlow>

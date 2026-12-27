import type { GraphSpec, Topic } from '../shared/graph.ts'
import { focusPath, mindRoot } from './mind-focus.ts'
import { type Widget, plotNumber, plotValue, compileExpr } from '../shared/protocol.ts'
import { validateState } from '../shared/state.ts'
import type { Flow } from '../shared/flow.ts'
import { flowSelection } from './flow-selection.ts'
import type { Pinout } from '../shared/pinout.ts'
import type { Program } from '../shared/program.ts'
import { searchReading, traceSearch } from './search-view.tsx'
import { dampingMode, displacement, fixedReading } from './plot-view.tsx'

type Spec = Widget | Flow | Pinout | GraphSpec | Program | {type:'prims'; state?:unknown}
export type Values = Record<string,unknown>
export type SelectionSpec = {
  title:string
  /** A layout-only upper bound for a changing readout, never persisted or shared. */
  reserve?:string
  pinnedReserve?:string
  capture?:(values:Values)=>number|Record<string,number>|undefined
  restore:(raw:Values)=>Values
  inherit?:(previous:Values)=>Values
  describe:(values:Values)=>string
}

const record=(v:unknown):Values=>v && typeof v==='object' && !Array.isArray(v) ? v as Values : {}
const within=(v:unknown,min:number,max:number,fallback:number)=>
  typeof v==='number' && Number.isFinite(v) && v>=min && v<=max ? v : fallback
const index=(v:unknown,max:number)=>Number.isInteger(v) ? within(v,0,max,0) : 0
// Labels are data. Keep the draft to one short paragraph and never include source.
const plain=(s:string)=>s.replace(/[\s\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069\uE100-\uE11D\uFFFC]+/g,' ').trim().slice(0,64)
const pair=(key:string,v:unknown,initial:unknown)=>plain(key)+' = '+plain(String(v))+
  (v!==initial?'（初始 '+plain(String(initial))+'）':'')
const sliderPair=(key:string,v:unknown,initial:number)=>pair(key,plotNumber(v as number),plotNumber(initial))

function mapSelection(spec:GraphSpec, root:Topic):SelectionSpec {
  const branches=root.children
  const collapsed=spec.nodes.length>25 ? branches.filter(b=>b.children.length)
    : branches.flatMap(b=>b.children.filter(n=>n.children.length))
  const parents=new Set(spec.edges.map(e=>e.from))
  const ids=(value:unknown)=>Array.isArray(value) ? [...new Set(value.filter((n):n is string=>
    typeof n==='string' && n!==root.id && parents.has(n)))] : []
  const name=(n:Topic)=>plain(n.label||n.id)
  const names=new Set<string>(),repeated=new Set<string>()
  for (const n of spec.nodes) {
    const label=plain(n.label||n.id)
    if (names.has(label)) repeated.add(label)
    names.add(label)
  }
  return {
    title:plain(spec.title||name(root)),
    restore(raw) {
      const g=record(raw.guide)
      const guide=typeof g.step==='number' && Number.isInteger(g.step) && branches.length>1 &&
        g.step>=0 && g.step<branches.length ? {step:g.step,closed:ids(g.closed)} : null
      const closed=Array.isArray(raw.closed)?ids(raw.closed):collapsed.map(n=>n.id)
      const found=focusPath(root,raw.focus,guide?.closed??closed,guide?.step)
      return {closed,guide,...(found.length ? {focus:found.at(-1)!.id} : {})}
    },
    describe({closed,guide,focus:selection}) {
      const focus=guide as {step:number;closed:string[]}|null
      const hidden=new Set(focus?.closed??closed as string[])
      const selected=focusPath(root,selection,[...hidden],focus?.step)
      const node=selected.at(-1)
      const context=node?'选中节点「'+selected.map(name).join(' › ')+'」'+
        (node.sub?'（'+plain(node.sub)+'）':'')+(hidden.has(node.id)?'，已收起':'')+'。':''
      const open:string[]=[]
      function visit(n:Topic, path='') {
        if (!n.children.length || hidden.has(n.id)) return
        const full=path+name(n)
        open.push(repeated.has(name(n))?full:name(n))
        n.children.forEach(c=>visit(c,full+' › '))
      }
      const current=focus && branches[focus.step]
      if (current) visit(current)
      else branches.forEach(n=>visit(n))
      return context+(current?'正在讲解第 '+(focus!.step+1)+' 支「'+name(current)+'」。':'')+
        (open.length?'已展开 '+open.join('、'):'暂无展开的分支')
    },
  }
}

function dampingBaseline(raw:unknown) {
  return typeof raw==='number' && raw>=0 && raw<=3 ? {baseline:raw} : {}
}

// Only explicitly named fields survive restoration from local storage. No script,
// arbitrary props, playback flags or transient hover coordinates are saved.
export function selectionSpec(spec:Spec):SelectionSpec|null {
  const title=plain(('title' in spec && spec.title)||'交互图')
  if (spec.type==='damping') return {
    title,
    reserve:'阻尼比 ζ = 0.88（初始 '+plotNumber(spec.ratio)+'），τ = 14.8888，过阻尼位移 = -8.88e-8，临界阻尼位移 = 8.88e-8，差值 = 0.8888',
    pinnedReserve:'，自选对照 ζ = 0.88',
    capture:values=>within(values.ratio,0,3,spec.ratio),
    restore:raw=>({ratio:within(raw.ratio,0,3,spec.ratio),at:within(raw.at,0,15,5),...dampingBaseline(raw.baseline)}),
    // Keep τ through a change of damping ratio. Never reuse a plot's x as time.
    inherit:previous=>typeof previous.ratio==='number'
      ? {ratio:spec.ratio,at:within(previous.at,0,15,5),...dampingBaseline(previous.baseline)} : {},
    describe({ratio,at,baseline}) {
      const z=ratio as number, time=at as number
      const read=(r:number)=>fixedReading(t=>displacement(r,t),time,0,15)
      const value=read(z)
      const main=sliderPair('阻尼比 ζ',z,spec.ratio)+'，τ = '+plotNumber(time)+
        '，'+dampingMode(z)+'位移 = '+plotValue(value)
      const pinned=typeof baseline==='number'
      if (!pinned && z===1) return main
      const other=read(pinned?baseline:1)
      return main+(pinned?'，自选对照 ζ = '+plotNumber(baseline)+'，对照位移 = ':'，临界阻尼位移 = ')+plotValue(other)+
        (value!==null && other!==null?'，差值 = '+plotValue(Math.abs(value-other)):'')
    },
  }
  if (spec.type==='flow') return flowSelection(spec,title)
  if (spec.type==='pinout') {
    const label=plain(spec.chip)+' · '+spec.package
    const restore=(raw:Values)=>{
      const group=spec.pins.find(p=>p.group===raw.group)?.group??''
      const pin=spec.pins.find(p=>p.n===raw.pin && (!group || p.group===group))?.n??null
      return {group,pin}
    }
    return {
      title:spec.title?title:label,restore,
      describe(values) {
        const {group,pin}=restore(values)
        const p=spec.pins.find(row=>row.n===pin)
        return label+' 顶视图，'+(group?'高亮「'+plain(group)+'」':'全部引脚')+
          (p?'，选中第 '+p.n+' 脚 '+plain(p.name)+'（'+plain(p.group)+'）':'，未选中单脚')
      },
    }
  }
  if (spec.type==='binary-search') return {
    title,
    restore(raw) {
      const target=typeof raw.target==='number' && spec.values.includes(raw.target) ? raw.target : spec.target
      return {target,step:index(raw.step,traceSearch(spec.values,target).length-1)}
    },
    describe({target,step}) {
      const {left,right,mid,probe,candidates,found}=searchReading(spec.values,target as number,step as number)
      return pair('查找目标',target,spec.target)+'，第 '+((step as number)+1)+' 次比较，'+
        (candidates===0?'中点值 '+probe+'，候选区间已空，目标不在数组中。':'区间 ['+left+', '+right+']，中点值 '+probe+
          (found?'':'（下标 '+mid+'），下一步保留区间 ['+(probe<(target as number)?mid+1:left)+', '+(probe<(target as number)?right:mid-1)+']'))
    },
  }
  if (spec.type==='hanoi') return {
    title, restore:raw=>({step:index(raw.step,2**spec.disks-1)}),
    describe:({step})=>spec.disks+' 个盘，第 '+step+' / '+(2**spec.disks-1)+' 步',
  }
  if (spec.type==='graph') {
    const root=mindRoot(spec)
    if (root?.children.length) return mapSelection(spec,root)
  }
  const params=spec.type==='plot'||spec.type==='program' ? spec.params??[] : []
  const state='state' in spec && spec.state ? validateState(spec.state) : null
  const controls=state?.ok ? state.spec.controls : []
  if (spec.type!=='plot' && !params.length && !controls.length) return null
  const capture=spec.type==='plot' && !spec.compare && params.length ? (v:Values)=>{
    const p=record(v.params)
    const copy:Record<string,number>={}
    for (const k of params) {
      const n=p[k.name]
      if (typeof n!=='number' || !Number.isFinite(n) || n<k.min || n>k.max) return
      copy[k.name]=n
    }
    return copy
  } : undefined
  return {
    title,capture,
    pinnedReserve:capture?'，自选对照 '+params.map(k=>k.name+' = -0.8888').join('、'):'',
    reserve:spec.type==='plot' ? [
      ...params.map(k=>(k.label||k.name)+(k.label && k.label!==k.name?' ('+k.name+')':'')+
        ' = -0.8888（初始 '+plotNumber(k.value)+'）'),
      'x = -88.8888',(spec.label??'主曲线')+' = -88.8888',
      ...((spec.compare || params.length)?[(spec.compareLabel??'初始值')+' = -88.8888','差值 = 88.8888']:[]),
    ].join('，') : undefined,
    restore(raw) {
      const p=record(raw.params), c=record(raw.controls)
      const values:Values={}
      if (spec.type==='plot') values.at=within(raw.at,spec.xMin,spec.xMax,spec.at??spec.xMax)
      if (params.length) values.params=Object.fromEntries(params.map(k=>[k.name,within(p[k.name],k.min,k.max,k.value)]))
      const pinned=capture?.({params:raw.baseline})
      if (pinned) values.baseline=pinned
      if (controls.length) values.controls=Object.fromEntries(controls.map(k=>{
        const v=c[k.id]
        if (k.kind==='slider') return [k.id,within(v,k.min,k.max,k.value)]
        const valid=k.kind==='switch' ? v===0 || v===1
          : k.kind==='select' ? typeof v==='string' && k.options.includes(v) : k.options.some(o=>o.value===v)
        return [k.id,valid?v:k.value]
      }))
      return values
    },
    describe(values) {
      const p=record(values.params), c=record(values.controls)
      const parts=params.map(k=>sliderPair(k.label===k.name||!k.label ? k.name : k.label+' ('+k.name+')',p[k.name],k.value))
      for (const k of controls) parts.push(k.kind==='slider'
        ? sliderPair(k.label||k.id,c[k.id],k.value)
        : pair(k.label||k.id,c[k.id],k.value))
      if (spec.type==='plot') {
        const at=values.at as number
        const evaluate=(expr:string,vars:Values)=>{
          const fn=compileExpr(expr,params.map(p=>p.name))
          return fixedReading(x=>fn({...vars,x}),at,spec.xMin,spec.xMax)
        }
        const main=evaluate(spec.expr,p)
        parts.push('x = '+plotNumber(at),plain(spec.label??(spec.compare?'主曲线':'y'))+' = '+plotValue(main))
        const pinned=capture?.({params:values.baseline})
        if (pinned) parts.push('自选对照 '+params.map(k=>k.name+' = '+plotNumber(pinned[k.name])).join('、'))
        if (spec.compare || pinned || params.some(k=>p[k.name]!==k.value)) {
          const other=spec.compare ? evaluate(spec.compare,p)
            : evaluate(spec.expr,pinned??Object.fromEntries(params.map(k=>[k.name,k.value])))
          parts.push(plain(spec.compare?spec.compareLabel??'对照':pinned?'对照值':'初始值')+' = '+plotValue(other))
          if (main!==null && other!==null) parts.push('差值 = '+plotValue(Math.abs(main-other)))
        }
      }
      return parts.join('，')
    },
  }
}

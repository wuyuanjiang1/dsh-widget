import { mindTree, type GraphSpec, type Topic } from '../shared/graph.ts'
import { type Widget, plotNumber, plotValue, compileExpr } from '../shared/protocol.ts'
import { validateState } from '../shared/state.ts'
import type { Program } from '../shared/program.ts'
import { searchReading, traceSearch } from './search-view.tsx'
import { dampingMode, displacement, fixedReading } from './plot-view.tsx'

type Spec = Widget | GraphSpec | Program | {type:'prims'; state?:unknown}
export type Values = Record<string,unknown>
export type SelectionSpec = {
  title:string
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
  return {
    title:plain(spec.title||name(root)),
    restore(raw) {
      const g=record(raw.guide)
      const guide=typeof g.step==='number' && Number.isInteger(g.step) && branches.length>1 &&
        g.step>=0 && g.step<branches.length ? {step:g.step,closed:ids(g.closed)} : null
      return {closed:Array.isArray(raw.closed)?ids(raw.closed):collapsed.map(n=>n.id),guide}
    },
    describe({closed,guide}) {
      const focus=guide as {step:number;closed:string[]}|null
      const hidden=new Set(focus?.closed??closed as string[])
      const open:string[]=[]
      function visit(n:Topic) {
        if (!n.children.length || hidden.has(n.id)) return
        open.push(name(n))
        n.children.forEach(visit)
      }
      const current=focus && branches[focus.step]
      if (current) visit(current)
      else branches.forEach(visit)
      return (current?'正在讲解第 '+(focus!.step+1)+' 支「'+name(current)+'」。':'')+
        (open.length?'已展开 '+open.join('、'):'暂无展开的分支')
    },
  }
}

// Only explicitly named fields survive restoration from local storage. No script,
// arbitrary props, playback flags or transient hover coordinates are saved.
export function selectionSpec(spec:Spec):SelectionSpec|null {
  const title=plain(('title' in spec && spec.title)||'交互图')
  if (spec.type==='damping') return {
    title,
    restore:raw=>({ratio:within(raw.ratio,0,3,spec.ratio),at:within(raw.at,0,15,5)}),
    // Keep τ through a change of damping ratio. Never reuse a plot's x as time.
    inherit:previous=>typeof previous.ratio==='number'
      ? {ratio:spec.ratio,at:within(previous.at,0,15,5)} : {},
    describe({ratio,at}) {
      const z=ratio as number, time=at as number
      const read=(r:number)=>fixedReading(t=>displacement(r,t),time,0,15)
      const value=read(z)
      const main=sliderPair('阻尼比 ζ',z,spec.ratio)+'，τ = '+plotNumber(time)+
        '，'+dampingMode(z)+'位移 = '+plotValue(value)
      if (z===1) return main
      const other=read(1)
      return main+'，临界阻尼位移 = '+plotValue(other)+
        (value!==null && other!==null?'，差值 = '+plotValue(Math.abs(value-other)):'')
    },
  }
  if (spec.type==='binary-search') return {
    title,
    restore(raw) {
      const target=typeof raw.target==='number' && spec.values.includes(raw.target) ? raw.target : spec.target
      return {target,step:index(raw.step,traceSearch(spec.values,target).length-1)}
    },
    describe({target,step}) {
      const {left,right,probe,candidates}=searchReading(spec.values,target as number,step as number)
      return pair('查找目标',target,spec.target)+'，第 '+((step as number)+1)+' 次比较，'+
        (candidates===0?'中点值 '+probe+'，候选区间已空，目标不在数组中。':'区间 ['+left+', '+right+']，中点值 '+probe)
    },
  }
  if (spec.type==='hanoi') return {
    title, restore:raw=>({step:index(raw.step,2**spec.disks-1)}),
    describe:({step})=>spec.disks+' 个盘，第 '+step+' / '+(2**spec.disks-1)+' 步',
  }
  if (spec.type==='graph' && (spec.layout.kind==='mindmap' ||
    (['tree','radial'].includes(spec.layout.kind) && /思维导图|脑图|mind[ -]?map/i.test(spec.title??'') &&
      !spec.state && !spec.nodes.some(n=>n.gate) && !spec.edges.some(e=>e.label)))) {
    const root=mindTree(spec.nodes,spec.edges)
    if (root?.children.length) return mapSelection(spec,root)
  }
  const params=spec.type==='plot'||spec.type==='program' ? spec.params??[] : []
  const state='state' in spec && spec.state ? validateState(spec.state) : null
  const controls=state?.ok ? state.spec.controls : []
  if (spec.type!=='plot' && !params.length && !controls.length) return null
  return {
    title,
    restore(raw) {
      const p=record(raw.params), c=record(raw.controls)
      const values:Values={}
      if (spec.type==='plot') values.at=within(raw.at,spec.xMin,spec.xMax,spec.at??spec.xMax)
      if (params.length) values.params=Object.fromEntries(params.map(k=>[k.name,within(p[k.name],k.min,k.max,k.value)]))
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
        if (spec.compare || params.some(k=>p[k.name]!==k.value)) {
          const other=spec.compare ? evaluate(spec.compare,p)
            : evaluate(spec.expr,Object.fromEntries(params.map(k=>[k.name,k.value])))
          parts.push(plain(spec.compare?spec.compareLabel??'对照':'初始值')+' = '+plotValue(other))
          if (main!==null && other!==null) parts.push('差值 = '+plotValue(Math.abs(main-other)))
        }
      }
      return parts.join('，')
    },
  }
}

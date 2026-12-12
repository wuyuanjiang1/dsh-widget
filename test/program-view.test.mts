import assert from 'node:assert/strict'
import type { RunResult } from '../src/client/sandbox.ts'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<main></main>', {pretendToBeVisual:true,url:'https://local.test'})
const w = dom.window
Object.assign(globalThis,{window:w,localStorage:w.localStorage,document:w.document,HTMLElement:w.HTMLElement,Node:w.Node,IS_REACT_ACT_ENVIRONMENT:true})
const {act,createElement:h}=await import('react')
const {createRoot}=await import('react-dom/client')
const {fireEvent}=await import('@testing-library/react')
const {ProgramView}=await import('../src/client/program-view.tsx')
const sandbox=await import('../src/client/sandbox.ts')
const main=document.querySelector('main')!
const root=createRoot(main)
const spec={type:'program' as const,src:'return [{p:"text",x:20,y:20,t:String(RL)}]',timeoutMs:2000,
  params:[{name:'VCC',min:6,max:24,value:6},{name:'RL',min:220,max:1500,step:10,value:470}]}
const render=async(src=spec.src)=>act(async()=>root.render(h(ProgramView,{spec:{...spec,src}})))
const drag=async(value:number)=>act(async()=>{
  fireEvent.input(main.querySelectorAll('input')[1]!,{target:{value:String(value)}})
})
const jobs:{rl:number; finish:(v:RunResult)=>void}[]=[]
const box=sandbox.getSharedSandbox()
box.run=async(_src,_timeout,_names,values)=>new Promise(resolve=>{
  jobs.push({rl:Number(values!.RL),finish:resolve})
})
const reply=async(i:number,err=false)=>act(async()=>{
  const job=jobs[i]!
  job.finish(err?{ok:false,reason:'测试错误'}:{ok:true,json:JSON.stringify([{p:'text',x:20,y:20,t:'RL='+job.rl}])})
})
const inputs=()=>jobs.map(j=>j.rl)
try {
  await render()
  await drag(620)
  await drag(730)
  assert.deepEqual(inputs(),[470])
  await reply(0)
  assert.deepEqual(inputs(),[470,730])
  await reply(1)
  assert.deepEqual(inputs(),[470,730],'latest result must not restart itself')
  assert.match(main.textContent!,/RL=730/)
  await render()
  await drag(910)
  await drag(730)
  await reply(2)
  assert.deepEqual(inputs(),[470,730,910])
  assert.match(main.textContent!,/RL=730/)
  await drag(920)
  await reply(3,true)
  await render()
  assert.match(main.textContent!,/测试错误/)
  assert.equal(jobs.length,4,'failed results must not restart')
  await drag(950)
  await drag(960)
  await act(async()=>root.render(null))
  await reply(4)
  assert.deepEqual(inputs(),[470,730,910,920,950],'unmount must cancel queued input')

  let intersect: (visible:boolean)=>void
  let disconnected = false
  Object.assign(globalThis,{IntersectionObserver:class {
    constructor(cb:Function) { intersect = flag=>cb([{isIntersecting:flag}]) }
    observe() {}
    disconnect() { disconnected=true }
  }})
  await render(spec.src+' // visibility')
  assert.equal(jobs.length,5)
  await act(async()=>intersect(true))
  assert.equal(jobs.length,6)
  await drag(600)
  await act(async()=>intersect(false))
  await reply(5)
  assert.equal(jobs.length,6,'offscreen must not drain queued work')
  await act(async()=>intersect(true))
  assert.equal(jobs[6].rl,600)
  await drag(610)
  await drag(600)
  await reply(6)
  assert.equal(jobs.length,7,'A → B → A should reuse A')
  assert.match(main.textContent!,/RL=600/)
  const hide = (hidden:boolean)=>act(async()=>{
    Object.defineProperty(document,'hidden',{value:hidden,configurable:true})
    document.dispatchEvent(new w.Event('visibilitychange'))
  })
  await hide(true)
  await drag(870)
  assert.equal(jobs.length,7)
  await hide(false)
  assert.equal(jobs[7].rl,870)
  await reply(7)
  await hide(true)
  await hide(false)
  assert.equal(jobs.length,8,'returning to a settled card must not resubmit')
  await act(async()=>root.render(null))
  assert.equal(disconnected,true)
} finally {
  await act(async()=>root.unmount())
  sandbox.disposeSharedSandbox()
  dom.window.close()
}
console.log('ProgramView latest input, cache, failure and unmount passed')

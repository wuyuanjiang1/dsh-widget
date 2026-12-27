import assert from 'node:assert/strict'
import type { RunResult } from '../src/client/sandbox.ts'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<main></main>', {pretendToBeVisual:true,url:'https://local.test'})
const w = dom.window
Object.assign(globalThis,{window:w,localStorage:w.localStorage,document:w.document,HTMLElement:w.HTMLElement,Node:w.Node,IS_REACT_ACT_ENVIRONMENT:true})
const {act,createElement:h}=await import('react')
const {createRoot}=await import('react-dom/client')
const {fireEvent}=await import('@testing-library/react')
const {PrimView}=await import('../src/client/prim-view.tsx')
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
const jobs:{rl:number; finish:(v:RunResult)=>void; signal?:AbortSignal}[]=[]
const box=sandbox.getSharedSandbox()
box.run=async(_src,_timeout,_names,values,signal)=>new Promise(resolve=>{
  jobs.push({rl:Number(values!.RL),finish:resolve,signal})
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
  assert.equal(jobs[0].signal?.aborted,false,'a slider change should reuse the worker')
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
  assert.equal(jobs[4].signal?.aborted,true,'unmount must cancel an in-flight computation')
  await reply(4)
  assert.deepEqual(inputs(),[470,730,910,920,950],'unmount must cancel queued input')

  let intersect: (visible:boolean, ratio?:number)=>void
  let disconnected = false
  Object.assign(globalThis,{IntersectionObserver:class {
    constructor(cb:Function) { intersect = (flag,ratio)=>cb([{isIntersecting:flag,intersectionRatio:ratio}]) }
    observe() {}
    disconnect() { disconnected=true }
  }})
  await render(spec.src+' // visibility')
  assert.equal(jobs.length,5)
  await act(async()=>intersect(true,0))
  assert.equal(jobs.length,5,'a zero-pixel intersection should not start the sandbox')
  await act(async()=>intersect(true))
  assert.equal(jobs.length,6)
  await drag(600)
  await act(async()=>intersect(false))
  assert.equal(jobs[5].signal?.aborted,true,'offscreen should also stop work already running')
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

  // Programs and primitive drawings must expose identical control semantics.
  const state={controls:[
    {kind:'slider',id:'speed',label:'速度',min:0,max:1,value:.5,step:.1},
    {kind:'switch',id:'enabled',label:'启用',value:1},
    {kind:'select',id:'shape',label:'形状',options:['圆','方'],value:'方'},
    {kind:'buttons',id:'mode',label:'模式',value:1,options:[{label:'甲',value:1},{label:'乙',value:'2'}]},
  ]}
  for (const component of [
    h(ProgramView,{spec:{...spec,params:[],state}}),
    h(PrimView,{prims:[],state}),
  ]) {
    await act(async()=>root.render(component))
    const slider=main.querySelector<HTMLInputElement>('input[aria-label="速度"]')!
    const box=main.querySelector<HTMLInputElement>('input[aria-label="启用"]')!
    const select=main.querySelector('select')!
    const choices=main.querySelectorAll('button')
    assert.equal(slider.value,'0.5')
    assert.equal(box.checked,true)
    assert.equal(select.value,'方')
    assert.equal(choices[0].getAttribute('aria-pressed'),'true')
    fireEvent.input(slider,{target:{value:'0.7'}})
    fireEvent.click(box)
    fireEvent.change(select,{target:{value:'圆'}})
    fireEvent.click(choices[1])
    assert.equal(main.querySelector('.wt-slider .vv')!.textContent,'0.7')
    assert.equal(box.checked,false)
    assert.equal(select.value,'圆')
    assert.equal(choices[1].getAttribute('aria-pressed'),'true')
    assert.equal(choices[0].getAttribute('aria-pressed'),'false')
  }
} finally {
  await act(async()=>root.unmount())
  sandbox.disposeSharedSandbox()
  dom.window.close()
}
console.log('ProgramView latest input, cache, failure and unmount passed')

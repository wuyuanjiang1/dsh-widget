import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import type { Plot, BinarySearch, Damping } from '../src/shared/protocol.ts'

const dom=new JSDOM('<!doctype html><main></main>',{pretendToBeVisual:true})
const w=dom.window
Object.assign(globalThis,{window:w,document:w.document,HTMLElement:w.HTMLElement,Node:w.Node,IS_REACT_ACT_ENVIRONMENT:true})
const {createElement:h,act}=await import('react')
const {createRoot}=await import('react-dom/client')
const {DampingView,PlotView,displacement}=await import('../src/client/plot-view.tsx')
const {SearchView,traceSearch}=await import('../src/client/search-view.tsx')

const host=document.querySelector('main')!
const root=createRoot(host)
const curve=()=>host.querySelector('path.curve')?.getAttribute('d')
const reference=()=>host.querySelector('path.reference')?.getAttribute('d')
const readout=()=>host.querySelector('.wt-readout')!.textContent!
const svg=()=>host.querySelector('svg[role="slider"]')!
const click=async(name:string)=>{
  const button=[...host.querySelectorAll('button')].find(b=>b.textContent===name)
  assert.ok(button && !button.disabled,name)
  await act(async()=>button.click())
}
const key=async(key:string)=>{await act(async()=>{svg().dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true}))})}
const change=async(i:number,v:string)=>{
  const slider=host.querySelectorAll('input')[i]!
  await act(async()=>{
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value')!.set!.call(slider,v)
    slider.dispatchEvent(new w.Event('input',{bubbles:true}))
  })
}
let id=0
const show=async(spec:Plot|Damping|BinarySearch)=>{await act(async()=>{
  const key=++id
  root.render(spec.type==='plot'?h(PlotView,{key,spec}):
    spec.type==='damping'?h(DampingView,{key,spec}):h(SearchView,{key,spec}))
})}

const wave:Plot={type:'plot',expr:'a*exp(-b*x)*sin(c*x)',params:[
  {name:'a',value:1,min:0,max:3,step:.01,label:'振幅'},
  {name:'b',value:.15,min:0,max:1,step:.01,label:'阻尼'},
  {name:'c',value:2,min:.5,max:6,step:.01,label:'频率'}],
  xMin:0,xMax:20,yMin:-1.5,yMax:1.5}
await show(wave)
const original=curve()
assert.ok(original && original.length>100)
assert.equal(reference(),undefined)
assert.equal(host.querySelectorAll('input[type=range]').length,3)
for(const v of ['0.5','0.99','0.01']){
  await change(1,v)
  assert.notEqual(curve(),original)
  assert.equal(reference(),original)
}
await click('重置参数')
assert.equal(curve(),original)
assert.equal(reference(),undefined)
await change(0,'3')
const clipped=curve()
await click('部分数据超出纵轴，显示完整曲线')
assert.notEqual(curve(),clipped)
await click('恢复指定纵轴')
assert.equal(curve(),clipped)

await show({type:'plot',expr:'10000*1.05^x',compare:'10000*(1+0.05*x)',label:'复利',compareLabel:'单利',xMin:0,xMax:30,at:20})
assert.ok(reference())
assert.match(readout(),/20.*复利 26532.98.*单利 20000.*差值 6532.98/)
assert.equal(host.querySelectorAll('input').length,0)
const path=curve()
await key('ArrowLeft')
assert.equal(svg().getAttribute('aria-valuenow'),'19')
assert.equal(curve(),path)
await key('Home')
assert.match(readout(),/差值 0$/)
await key('End')
assert.equal(svg().getAttribute('aria-valuenow'),'30')
await key('Escape')
assert.equal(svg().getAttribute('aria-valuenow'),'20')
const onPointer=async(type:string,x:number)=>{
  svg().getBoundingClientRect=()=>new w.DOMRect(0,0,600,200)
  await act(async()=>{svg().dispatchEvent(new w.PointerEvent(type,{clientX:x,bubbles:true,pointerType:'mouse'}))})
}
await onPointer('pointermove',0)
assert.equal(svg().getAttribute('aria-valuenow'),'0')
await onPointer('pointerout',0)
assert.equal(svg().getAttribute('aria-valuenow'),'20')
await onPointer('pointerdown',600)
await onPointer('pointerout',600)
assert.equal(svg().getAttribute('aria-valuenow'),'30')
await show({type:'plot',expr:'10000*(1+0.05*x)',compare:'10000*1.05^x',label:'单利',compareLabel:'复利',xMin:0,xMax:20})
assert.match(readout(),/差值 6532.98/)
assert.match(svg().getAttribute('aria-valuetext')!,/相差 6532.98/)
await show({type:'plot',expr:'18',compare:'6+2*x',xMin:0,xMax:12,at:6})
assert.match(readout(),/差值 0$/)
await key('ArrowRight')
assert.match(readout(),/差值 2$/)
await key('Home')
assert.match(readout(),/差值 12$/)
await show({type:'plot',expr:'1/x',xMin:-1,xMax:1,yMin:-5,yMax:5,at:0})
assert.equal(curve()!.match(/M/g)!.length,2)
assert.doesNotMatch(curve()!,/NaN|Infinity/)
assert.match(readout(),/未定义/)
await show({type:'plot',expr:'sqrt(x)',xMin:-4,xMax:-1})
assert.equal(curve(),undefined)
assert.match(host.textContent!,/定义域/)

for (const z of [0,.25,.99999999,1,1.00000001,2,3]) {
  assert.ok(Math.abs(displacement(z,0)-1)<1e-10)
  assert.ok(Math.abs(displacement(z,1e-5)-1)<1e-9)
  for (let t=0;t<=15;t+=.1) {
    const v=displacement(z,t)
    assert.ok(Math.abs(v)<=1+1e-8)
    if(z>=1)assert.ok(v>0)
  }
}
assert.equal(displacement(0,Math.PI),-1)
assert.ok(displacement(.25,Math.PI)<0)
assert.ok(displacement(2,5)>displacement(1,5))
assert.ok(Math.abs(displacement(1+1e-8,5)-displacement(1-1e-8,5))<1e-7)
await show({type:'damping',ratio:.25})
const critical=reference()
await click('临界阻尼')
assert.equal(critical,curve())
assert.equal(reference(),undefined)
await click('过阻尼')
assert.match(readout(),/过阻尼/)
assert.equal(reference(),critical)
await change(0,'0')
assert.match(readout(),/无阻尼/)
await click('复位')
assert.match(readout(),/欠阻尼/)

for(let n=1;n<=32;n++) {
  const arr=Array.from({length:n},(_,i)=>Math.floor(i/2)*2)
  for(let k=-1;k<=n+1;k++){
    const steps=traceSearch(arr,k)
    assert.equal(arr[steps.at(-1)!.mid]===k,arr.includes(k))
    assert.ok(steps.length<=Math.ceil(Math.log2(n+1)))
    for(const {left,right,mid} of steps) assert.ok(left>=0 && left<=mid && mid<=right && right<n)
  }
}
const values=Array.from({length:15},(_,i)=>i+1)
assert.deepEqual(traceSearch(values,11).map(s=>values[s.mid]),[8,12,10,11])
await show({type:'binary-search',values,target:11})
for(const n of [8,12,10]){
  assert.equal(host.querySelector('[data-state=probe] b')!.textContent,String(n))
  await click('下一步')
}
assert.equal(host.querySelector('[data-state=found] b')!.textContent,'11')
assert.equal(host.querySelectorAll('[data-state=keep]').length,0)
assert.match(host.textContent!,/下标为 10/)
await click('上一步')
assert.equal(host.querySelector('[data-state=probe] b')!.textContent,'10')
await act(async()=>host.querySelector<HTMLButtonElement>('[aria-label^="查找 8，"]')!.click())
assert.equal(host.querySelector('[data-state=found] b')!.textContent,'8')
await click('复位')
assert.match(host.textContent!,/查找 11/)
await show({type:'binary-search',values:[-1,0,3],target:2})
await click('下一步')
assert.match(host.textContent!,/目标不在数组中/)
assert.match(host.querySelector('.wt-search-head')!.textContent!,/候选 0 \/ 3/)
await click('再看一次')
assert.match(host.querySelector('.wt-search-head')!.textContent!,/候选 3 \/ 3/)
assert.equal(host.querySelector('[data-state=probe] b')!.textContent,'0')
await show({type:'binary-search',values:[1,3],target:0})
assert.match(host.textContent!,/候选 0 \/ 2/)
assert.match(host.textContent!,/第 1 次比较/)
assert.match(host.textContent!,/目标不在数组中/)
await act(async()=>root.unmount())
w.close()
console.log('Plot drag, clipping, readouts, comparison, damping and binary search interactions passed')

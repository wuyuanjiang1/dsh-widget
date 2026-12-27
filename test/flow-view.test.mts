import {test} from 'node:test'
import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {validateFlow, type Flow} from '../src/shared/flow.ts'
import {sharedRevision} from '../src/shared/revision.ts'

const dom=new JSDOM('<!doctype html><main></main>',{url:'https://flow.test/',pretendToBeVisual:true})
const w=dom.window, main=w.document.querySelector('main')!
Object.assign(globalThis,{window:w,document:w.document,HTMLElement:w.HTMLElement,Node:w.Node,IS_REACT_ACT_ENVIRONMENT:true})
const {act,createElement:h}=await import('react')
const {createRoot}=await import('react-dom/client')
const {fireEvent}=await import('@testing-library/react')
const {FlowView}=await import('../src/client/flow-view.tsx')
const {SelectionFrame}=await import('../src/client/selection-frame.tsx')
const {selectionSpec}=await import('../src/client/selection-spec.ts')
const root=createRoot(main)

function spec(mode:'queue'|'line'):Flow {
  const result=validateFlow({type:'flow',mode,autoplay:mode==='queue',interval:0.2,travel:0.1,
    stations:mode==='queue'?[{id:11,name:'诊室 11',seconds:6},{id:27,name:'急诊',seconds:2}]:
      [{id:9,name:'发货',seconds:0.2},{id:17,name:'扫码',seconds:0.4,next:[9]}]})
  if (!result.ok) throw Error(result.error)
  return result.spec
}

const find=(selector:string)=>{
  const el=main.querySelector<HTMLElement>(selector)
  assert.ok(el,selector)
  return el
}
const station=(id:number)=>find('[data-station="'+id+'"]') as HTMLButtonElement
const click=(name:string)=>{
  const b=[...main.querySelectorAll('button')].find(b=>b.textContent===name)
  assert.ok(b && !b.disabled,name)
  fireEvent.click(b)
}
const counter=(name:string)=>Number(find('[data-counter="'+name+'"] b').textContent)
const tick=()=>Number(find('.wt-flow').dataset.tick)
const playing=()=>find('.wt-flow').dataset.playing==='true'
const render=(content:any)=>act(()=>{root.render(content)})
const queue=spec('queue'),line=spec('line')
let writes=0
const write=w.Storage.prototype.setItem
w.Storage.prototype.setItem=function(k:string,v:string){ writes++;write.call(this,k,v) }

// Drive the component's actual scheduler without sleeping or relying on machine load.
const observers=new Set<(seen:boolean)=>void>()
class Observer {
  constructor(public callback:(entries:unknown[])=>void) {}
  notify=(seen:boolean)=>this.callback([{isIntersecting:seen,intersectionRatio:seen?1:0}])
  observe(){observers.add(this.notify)}
  disconnect(){observers.delete(this.notify)}
}
const visible=(seen:boolean)=>{for (const notify of observers) notify(seen)}
const timeout=globalThis.setTimeout, clear=globalThis.clearTimeout
const timers=new Map<symbol,()=>void>()
let clock=0
Object.defineProperty(performance,'now',{value:()=>clock,configurable:true})
Object.assign(globalThis,{
  IntersectionObserver:Observer,
  setTimeout(fn:()=>void,ms:number,...args:unknown[]) {
    if (ms!==100) return timeout(fn,ms,...args)
    const id=Symbol()
    timers.set(id,fn)
    return id
  },
  clearTimeout(id:unknown) {
    if (typeof id==='symbol') timers.delete(id)
    else clear(id as ReturnType<typeof setTimeout>)
  },
})
function pass(ms:number) {
  act(()=>{
    for (let i=0;i<ms;i+=100) {
      clock+=100
      const calls=[...timers.values()]
      timers.clear()
      calls.forEach(fn=>fn())
    }
  })
}

test('排队模拟进入视口才运行，隐藏不补帧，窗口停办保留已服务时间',async()=>{
  await render(h(FlowView,{spec:queue}))
  assert.ok(playing())
  pass(1000)
  assert.equal(tick(),0)
  visible(true)
  visible(true)
  assert.equal(timers.size,1)
  pass(400)
  assert.equal(tick(),4)
  assert.equal(counter('总到达'),2)
  assert.equal(station(11).textContent?.split('服务中')[0],'诊室 11')
  fireEvent.click(station(11))
  assert.equal(station(11).dataset.status,'down')
  const left=find('.wt-f-readings').textContent?.match(/剩余 [^s]+s/)?.[0]
  assert.equal(left,'剩余 5.7 s')
  pass(2000)
  assert.ok(find('.wt-f-readings').textContent?.includes(left!))
  assert.ok(counter('等候')>0)
  click('空闲')
  assert.ok(station(11).disabled)
  click('全部')
  fireEvent.click(station(11))
  assert.equal(station(11).dataset.status,'busy')
  visible(false)
  assert.equal(timers.size,0)
  pass(10000)
  assert.equal(tick(),24)
  visible(true)
  Object.defineProperty(document,'hidden',{configurable:true,value:true})
  document.dispatchEvent(new w.Event('visibilitychange'))
  pass(20000)
  assert.equal(tick(),24)
  delete (document as any).hidden
  document.dispatchEvent(new w.Event('visibilitychange'))
  pass(100)
  assert.equal(tick(),25)
  click('暂停')
  visible(false)
  visible(true)
  pass(700)
  assert.equal(tick(),25)
  assert.equal(observers.size,0)
  click('复位')
  assert.equal(tick(),0)
  assert.equal(playing(),false)
  assert.equal(find('.wt-f-journal span').textContent,'暂无事件')
  assert.equal(find('.wt-f-check').dataset.valid,'true')
  assert.equal(writes,0)
  await render(null)
})

test('乱序工位能定位、堵塞、筛选和恢复，单步恰好推进 0.1 秒并暂停，重绘不重开',async()=>{
  await render(h(FlowView,{spec:line}))
  assert.equal(playing(),false)
  assert.equal(find('[data-stop]').dataset.stop,'17')
  fireEvent.click(station(9))
  assert.equal(station(9).getAttribute('aria-pressed'),'true')
  assert.equal(station(9).dataset.status,'idle')
  click('模拟堵塞')
  assert.equal(station(9).dataset.status,'down')
  click('运行')
  visible(true)
  pass(1200)
  assert.equal(station(17).dataset.status,'held')
  assert.equal(counter('累计投入'),6)
  click('忙碌')
  assert.equal(station(17).disabled,false)
  assert.equal(station(9).disabled,true)
  click('清障')
  click('全部')
  fireEvent.change(find('select[aria-label="模拟速度"]'),{target:{value:'4'}})
  visible(true)
  pass(500)
  assert.equal(tick(),32)
  assert.ok(counter('成品')>0)
  click('单步')
  pass(600)
  assert.equal(tick(),33)
  assert.ok(!playing())
  const slider=find('input[type=range]') as HTMLInputElement
  fireEvent.change(slider,{target:{value:'1.5'}})
  await render(h(FlowView,{spec:spec('line')}))
  assert.equal(find('input[type=range]'),slider)
  assert.equal(tick(),33)
  assert.equal(slider.value,'1.5')
  fireEvent.click(find('.wt-f-journal button'))
  assert.ok(find('.wt-f-events').textContent?.includes('17 → 9'))
  fireEvent.click(find('.wt-f-more'))
  assert.match(find('.wt-f-details').textContent!,/17 → 9/)
  click('复位')
  assert.equal(counter('成品'),0)
  assert.equal(slider.value,'0.2')
  assert.equal(main.querySelectorAll('[data-parcel]').length,0)
  assert.equal(find('[data-stop]').dataset.stop,'17')
  click('单步')
  assert.equal(station(17).dataset.status,'busy')
  await render(null)
})

test('传送带进出件和复位复用原路径，不反复触发聊天区的节点增删监听',async()=>{
  await render(h(FlowView,{spec:line}))
  const svg=find('.wt-f-line svg')
  const slots=Array.from(svg.querySelectorAll('path[pathLength]'))
  assert.equal(slots.length,line.capacity)
  const changes=new w.MutationObserver(()=>{})
  changes.observe(svg,{subtree:true,childList:true})
  const parcels=()=>slots.filter(p=>p.hasAttribute('data-parcel'))
  assert.ok(slots.every(p=>p.getAttribute('display')==='none'))
  for (let i=0;i<5;i++) click('单步')
  const [slot]=parcels()
  assert.equal(slot.getAttribute('data-parcel'),'1')
  assert.notEqual(slot.getAttribute('display'),'none')
  click('单步')
  assert.equal(parcels().length,0)
  assert.equal(slot.getAttribute('display'),'none')
  for (let i=0;i<3;i++) click('单步')
  assert.equal(parcels()[0],slot)
  assert.equal(slot.getAttribute('data-parcel'),'2')
  click('复位')
  assert.ok(slots.every(p=>p.isConnected && p.getAttribute('display')==='none'))
  assert.equal(parcels().length,0)
  assert.equal(changes.takeRecords().length,0)
  changes.disconnect()
  await render(null)
})

test('实时读数不连续写盘，追问冻结精确时间并只写草稿，重挂恢复为暂停',async()=>{
  const drafts:string[]=[]
  const binding={source:'flow-tool',id:'clinic',sessionId:'preview-queue',updatable:true,
    appendToDraft:(t:string)=>{drafts.push(t);return true}}
  function card() {
    return h(SelectionFrame,{binding,spec:selectionSpec(queue)!,children:h(FlowView,{spec:queue})})
  }
  await render(card())
  visible(true)
  pass(1100)
  click('当前状态')
  assert.match(find('.wt-state-readings').textContent!,/模拟 1.1 秒/)
  pass(2300)
  assert.match(find('.wt-state-readings').textContent!,/模拟 3.4 秒/)
  assert.equal(writes,0)
  assert.equal(drafts.length,0)
  click('用当前状态追问')
  assert.equal(drafts.length,1)
  assert.match(drafts[0],/3.4 秒.*到达 17/)
  assert.ok(sharedRevision(drafts[0],binding.id))
  assert.ok(!playing())
  assert.ok(writes>0)
  pass(900)
  assert.equal(tick(),34)
  fireEvent.click(station(27))
  await render(null)
  await render(card())
  assert.ok(!playing())
  assert.equal(tick(),34)
  assert.equal(station(27).dataset.status,'down')
  click('运行')
  visible(true)
  assert.equal(timers.size,1)
  await render(null)
  assert.equal(timers.size,0)
  assert.equal(observers.size,0)
})

test('折叠回合展开后首次启动，隐藏的更新预览不创建时钟',async()=>{
  await render(h('div',{hidden:true,'data-wt-trial':''},h(FlowView,{spec:queue})))
  assert.equal(observers.size,0)
  await render(null)
  await render(h('div',{hidden:true},h(FlowView,{spec:queue})))
  visible(false)
  pass(3000)
  assert.equal(tick(),0)
  main.firstElementChild!.removeAttribute('hidden')
  visible(true)
  pass(200)
  assert.equal(tick(),2)
  await render(null)
  assert.equal(observers.size,0)
})

test.after(async()=>{
  await act(()=>root.unmount())
  Object.assign(globalThis,{setTimeout:timeout,clearTimeout:clear})
  delete (globalThis as any).IntersectionObserver
  delete (performance as any).now
  w.close()
})

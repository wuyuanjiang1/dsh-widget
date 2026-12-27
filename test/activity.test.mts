import assert from 'node:assert/strict'
import {test} from 'node:test'
import {JSDOM} from 'jsdom'
import {observeActivity} from '../src/client/activity.ts'
import {runClock} from '../src/client/flow-clock.ts'

function setup(t:import('node:test').TestContext) {
  const dom=new JSDOM('<main><section><button></button></section></main>',{pretendToBeVisual:true})
  const win=dom.window,doc=win.document
  const root=doc.querySelector('section')!, pane=doc.querySelector('main')!
  let update:(ratio:number)=>void
  let focused=true,checks=0
  doc.hasFocus=()=>focused
  root.checkVisibility=(options?:CheckVisibilityOptions)=>{
    checks++
    return !(options?.opacityProperty && pane.style.opacity==='0') &&
      !(options?.visibilityProperty && pane.style.visibility==='hidden')
  }
  Object.assign(globalThis,{document:doc,IntersectionObserver:class {
    constructor(callback:Function){ update=ratio=>callback([{isIntersecting:ratio>=0,intersectionRatio:Math.max(0,ratio)}]) }
    observe(){}
    disconnect(){}
  }})
  t.after(()=>{
    win.close()
    Reflect.deleteProperty(globalThis,'document')
    Reflect.deleteProperty(globalThis,'IntersectionObserver')
  })
  return {win,pane,root,enter:(ratio:number)=>update(ratio),checks:()=>checks,
    dispatch:(event:string,focus=focused)=>{focused=focus;win.dispatchEvent(new win.Event(event))}}
}

test('只在有可见像素且前台窗口可用时运行，取消订阅后所有回调失效',async t=>{
  const {pane,root,dispatch,enter,checks,win}=setup(t)
  const values:boolean[]=[]
  const stop=observeActivity(root,on=>values.push(on))
  enter(0)
  assert.deepEqual(values,[false])
  enter(.01)
  const count=checks()
  root.firstElementChild!.setAttribute('style','color:blue')
  dispatch('blur',true) // Focus went into the child document.
  await Promise.resolve()
  assert.deepEqual(values,[false,true])
  assert.equal(checks(),count+1,'descendant mutations are ignored')
  for (const [prop,hidden] of [['opacity','0'],['visibility','hidden']]) {
    pane.style.setProperty(prop,hidden)
    await Promise.resolve()
    assert.equal(values.at(-1),false)
    pane.style.removeProperty(prop)
    await Promise.resolve()
    assert.equal(values.at(-1),true)
  }
  pane.hidden=true
  await Promise.resolve()
  dispatch('pagehide')
  pane.hidden=false
  await Promise.resolve()
  assert.equal(values.at(-1),false)
  dispatch('pageshow')
  assert.equal(values.at(-1),true)
  dispatch('blur',false)
  await Promise.resolve()
  assert.equal(values.at(-1),false)
  enter(-1)
  dispatch('focus',true)
  assert.equal(values.at(-1),false)
  enter(1)
  assert.equal(values.at(-1),true)
  dispatch('blur',false)
  stop()
  enter(0)
  dispatch('pagehide')
  pane.hidden=true
  win.document.dispatchEvent(new win.Event('visibilitychange'))
  await Promise.resolve()
  assert.equal(values.at(-1),true)
})

test('慢速场景合并显示，离开不补算，重新进入只剩一个时钟',t=>{
  const {root,enter,dispatch}=setup(t)
  let now=0
  t.mock.method(performance,'now',()=>now)
  const pending=new Map<number,()=>void>()
  let serial=0
  t.mock.method(globalThis,'setTimeout',(fn:()=>void,ms:number)=>{
    assert.equal(ms,200)
    pending.set(++serial,fn)
    return serial
  })
  t.mock.method(globalThis,'clearTimeout',(id:number)=>pending.delete(id))
  const batches:number[]=[]
  const stop=runClock(root,1,2,n=>batches.push(n))
  assert.ok(stop)
  const pass=()=>{
    assert.equal(pending.size,1)
    const [fn]=pending.values()
    pending.clear()
    now+=200
    fn()
  }
  enter(1)
  pass()
  dispatch('pagehide')
  assert.equal(pending.size,0)
  now+=30_000
  dispatch('pageshow')
  dispatch('pageshow')
  pass()
  assert.deepEqual(batches,[2,2])
  stop()
  assert.equal(pending.size,0)
})

import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { playback } from '../src/client/demo-playback.ts'

// Run the sandbox driver with a deterministic browser clock. No real sleeps or GPU required.
{
  const sandbox = new JSDOM('<svg></svg>', {runScripts:'outside-only'})
  const win = sandbox.window
  let now = 100, next = 0
  const frames = new Map<number, FrameRequestCallback>()
  const timers = new Map<number, {fn:()=>void, delay:number}>()
  Object.assign(win, {
    requestAnimationFrame(fn:FrameRequestCallback) { frames.set(++next,fn); return next },
    cancelAnimationFrame(id:number) { frames.delete(id) },
    setTimeout(fn:()=>void,delay:number) { timers.set(++next,{fn,delay}); return next },
    clearTimeout(id:number) { timers.delete(id) },
  })
  Object.defineProperty(win.performance,'now',{configurable:true,value:()=>now})
  const animation = {
    playState:'running', currentTime:90,
    pause(){this.playState='paused'}, play(){this.playState='running'},
  }
  const manual = {...animation,playState:'paused'}
  Object.assign(win.document,{getAnimations:()=>[animation,manual]})
  let svgPaused = false
  Object.assign(win.document.querySelector('svg')!,{
    animationsPaused:()=>svgPaused,
    pauseAnimations(){svgPaused=true}, unpauseAnimations(){svgPaused=false},
  })
  win.eval(playback)
  const signal = (visible:boolean,source=win.parent) => win.dispatchEvent(
    new win.MessageEvent('message',{source,data:{type:'widget:visibility',visible}}))
  let timestamp = 0, ticks = 0
  win.requestAnimationFrame(time=>{timestamp=time})
  const unused = win.requestAnimationFrame(()=>assert.fail('cancelled frame'))
  const interval = win.setInterval((step:number)=>{ticks+=step},50,2)
  const timeout = win.setTimeout(()=>assert.fail('cancelled timer'),500)
  now += 20
  signal(false,null)
  assert.equal(frames.size,2)
  signal(false)
  win.clearTimeout(timeout)
  win.cancelAnimationFrame(unused)
  const hidden = win.setTimeout(()=>{},100)
  now += 5000
  signal(false)
  assert.equal(frames.size+timers.size,0)
  assert.equal(win.performance.now(),120)
  assert.equal(animation.playState,'paused')
  assert.equal(svgPaused,true)
  signal(true)
  signal(true)
  assert.equal(frames.size,1)
  assert.deepEqual([...timers.values()].map(t=>t.delay),[30,100])
  assert.equal(animation.playState,'running')
  assert.equal(manual.playState,'paused')
  assert.equal(svgPaused,false)
  now += 30
  for (const fn of frames.values()) fn(now)
  assert.equal(timestamp,150)
  assert.equal(win.performance.now(),150)
  const [id,timer]=[...timers][0]!
  timers.delete(id)
  timer.fn()
  assert.equal(ticks,2)
  win.clearInterval(interval)
  win.clearTimeout(hidden)
  assert.equal(timers.size,0)
  win.close()
}

const dom = new JSDOM('<!doctype html><body><main></main></body>', {runScripts:'outside-only',pretendToBeVisual:true})
const w = dom.window
Object.assign(globalThis,{window:w,document:w.document,HTMLElement:w.HTMLElement,Node:w.Node,IS_REACT_ACT_ENVIRONMENT:true})
const {act,createElement:h}=await import('react')
const {createRoot}=await import('react-dom/client')
const {apply}=await import('../src/client/index.tsx')
const layers = new Map()
const dispose=apply({slots:{
  inject(name,cb){assert.equal(name,'conversation.chat.markdown.fence');cb()},
  register(opts,layer){layers.set(opts.key,layer);return ()=>layers.delete(opts.key)},
},configForms:{developerTools:{enabled:{}}}} as any)
assert.deepEqual([...layers.keys()],['widget','widget-html','widget-3d'])
const root = createRoot(document.querySelector('main')!)
const render = async (enabled=true,streaming=false,code='<p>test</p>',lang='widget-html') => {
  await act(async()=>root.render(h(layers.get(lang),{code,lang,streaming,useInteractivePreview:fn=>fn(enabled)},'raw')))
}
const click = async (label:string) => {
  const btn=[...document.querySelectorAll('button')].find(b=>b.textContent===label||b.title===label)
  assert.ok(btn,label)
  await act(async()=>btn.click())
}
const frame=()=>document.querySelector('iframe')
let visibility: (inView:boolean,ratio?:number)=>void
let observing = false
Object.assign(globalThis,{IntersectionObserver:class {
  constructor(callback:IntersectionObserverCallback) {
    visibility = (inView,ratio=inView ? 1 : 0) =>
      callback([{isIntersecting:inView,intersectionRatio:ratio} as IntersectionObserverEntry],this as any)
  }
  observe() { observing = true }
  disconnect() { observing = false }
}})
const pageHidden = async (hidden:boolean) => act(async()=>{
  Object.defineProperty(document,'hidden',{configurable:true,value:hidden})
  document.dispatchEvent(new w.Event('visibilitychange'))
})
await render(true,true)
assert.equal(document.querySelector('main')!.textContent,'raw')
assert.equal(observing,false)
await render(false)
assert.equal(frame(),null)
assert.equal(observing,false)
assert.equal(document.querySelector('[title="重新运行"]'),null)
await render()
assert.equal(observing,true)
assert.doesNotMatch(document.querySelector('main')!.textContent!,/运行演示/)
await act(async()=>visibility(false))
await act(async()=>visibility(true,0))
assert.equal(frame(),null)
await pageHidden(true)
await act(async()=>visibility(true))
assert.equal(frame(),null)
await pageHidden(false)
const original=frame()!
assert.ok(original)
assert.equal(observing,true)
const messages: boolean[] = []
original.contentWindow!.postMessage = ((message: any, origin: string) => {
  assert.equal(origin, '*')
  assert.equal(message.type, 'widget:visibility')
  messages.push(message.visible)
}) as typeof window.postMessage
original.dispatchEvent(new w.Event('load'))
await act(async()=>visibility(false))
await act(async()=>visibility(false))
await pageHidden(true)
await act(async()=>visibility(true))
await pageHidden(false)
await pageHidden(true)
await pageHidden(false)
assert.deepEqual(messages,[true,false,true,false,true])
await render()
assert.equal(frame(),original)
assert.equal(original.getAttribute('sandbox'),'allow-scripts')
assert.match(original.srcdoc,/connect-src 'none'/)
// Simulate width changes, expanding content and a vh layout reacting to host resize.
let notifyResize: () => void
const layout = new JSDOM(original.srcdoc, {runScripts:'dangerously',pretendToBeVisual:true,
  beforeParse(win) {
    win.ResizeObserver = class {
      constructor(callback: () => void) { notifyResize = callback }
      observe() {}
    } as any
  },
})
const lw = layout.window
let content = 910
const sizes: number[] = []
Object.defineProperty(lw.document.body,'scrollHeight',{get:()=>content})
lw.postMessage = (msg: any) => { sizes.push(msg.height) }
const tick = () => new Promise(resolve=>lw.requestAnimationFrame(resolve))
await new Promise(resolve=>lw.addEventListener('load',resolve,{once:true}))
await tick()
assert.deepEqual(sizes,[910])
Object.defineProperty(lw,'innerHeight',{value:910,configurable:true})
content = 930
lw.dispatchEvent(new lw.Event('resize'))
await tick()
notifyResize!()
await tick()
assert.deepEqual(sizes,[910], 'viewport feedback must not grow the frame')
content = 1160
notifyResize!()
await tick()
content = 360
notifyResize!()
await tick()
assert.deepEqual(sizes,[910,1160,360])

// Legacy generated scene: the drawing area is capped at 480px and the rest of
// the card is a toolbar and a caption, which may wrap after a window resize.
lw.document.body.innerHTML = '<main><section id="stage"><canvas></canvas></section><footer></footer></main>'
const stage = lw.document.querySelector<HTMLElement>('#stage')!
const stageHeight = () => parseInt(stage.style.getPropertyValue('--wtd-stage-height')) || 480
let footer = 106
Object.defineProperty(stage, 'offsetHeight', {get:stageHeight})
stage.getBoundingClientRect = () => new lw.DOMRect(0,0,1100,stageHeight())
lw.document.body.getBoundingClientRect = () => new lw.DOMRect(0,0,1100,stageHeight()+footer)
const expand = (expanded:boolean, source=lw.parent) => lw.dispatchEvent(new lw.MessageEvent('message',{
  source, data:{type:'widget:visibility',visible:true,expanded},
}))
expand(true,null)
await tick()
assert.equal(stageHeight(),480)
expand(true)
await tick()
assert.equal(stageHeight(),804)
footer = 146
notifyResize!()
await tick()
assert.equal(stageHeight(),764)
assert.deepEqual(sizes,[910,1160,360], 'fitted stages must not resize the parent frame')
expand(false)
await tick()
assert.equal(stageHeight(),480)
assert.equal(stage.hasAttribute('data-wtd-fit'),false)
layout.window.close()
const shell = document.querySelector('.wtd')!
const matches = shell.matches.bind(shell)
let popover = false
shell.matches = selector=>selector===':popover-open' ? popover : matches(selector)
const report = (height:number,source=original.contentWindow,origin='null',expanded=false) =>
  w.dispatchEvent(new w.MessageEvent('message',{source,origin,data:{type:'widget:height',height,expanded}}))
const height = ()=>original.style.getPropertyValue('--demo-h')
report(910,null)
report(910,original.contentWindow,'https://example.org')
assert.equal(height(),'')
report(910)
assert.equal(height(),'910px')
report(100000)
assert.equal(height(),'1600px')
report(360)
assert.equal(height(),'360px')
popover = true
await act(async()=>shell.dispatchEvent(new w.Event('toggle')))
report(800)
report(240,original.contentWindow,'null',true)
assert.equal(original.style.getPropertyValue('--expanded-h'),'240px')
assert.equal(height(),'360px')
popover = false
await act(async()=>shell.dispatchEvent(new w.Event('toggle')))
report(815,original.contentWindow,'null',true)
assert.equal(original.style.getPropertyValue('--expanded-h'),'')
assert.equal(height(),'360px')
// Exercise the embedded error reporter independently of the host view.
const preview = new JSDOM(original.srcdoc, {runScripts:'dangerously', pretendToBeVisual:true})
const fire = (message:string) => preview.window.dispatchEvent(new preview.window.ErrorEvent('error',{message}))
fire('ResizeObserver loop completed with undelivered notifications.')
assert.equal(preview.window.document.querySelector('[role=alert]'),null)
fire('Example script failure')
assert.match(preview.window.document.querySelector('[role=alert]')!.textContent!,/Example script failure/)
preview.window.close()
await click('代码')
assert.equal(messages.at(-1),false)
assert.equal(document.querySelector('pre')!.textContent,'<p>test</p>')
await click('预览')
await act(async()=>visibility(true))
assert.equal(messages.at(-1),true)
assert.equal(frame(),original)
await click('重新运行')
assert.notEqual(frame(),original)
await click('停止')
assert.equal(frame(),null)
await act(async()=>visibility(true)) // a queued callback after disconnect
await pageHidden(true)
await pageHidden(false)
await click('代码')
await click('预览')
await render()
assert.equal(frame(),null)
assert.equal(observing,false)
await click('重新运行')
assert.ok(frame())
await render(true,false,'<p>changed</p>')
assert.equal(frame(),null)
await act(async()=>visibility(true))
assert.match(frame()!.srcdoc,/changed/)
await render(false,false,'<p>changed</p>')
assert.equal(frame(),null)
Object.assign(globalThis,{__WIDGET_THREE__:'/* bundled three */'})
await render(true,false,'<canvas></canvas>','widget-3d')
assert.equal(frame(),null)
await act(async()=>visibility(true))
assert.match(frame()!.srcdoc,/bundled three/)
await render(true,true)
assert.equal(frame(),null)
Reflect.deleteProperty(globalThis,'IntersectionObserver')
await render()
assert.ok(frame(),'visible fallback without IntersectionObserver')
await render(true,false,'{"type":"card","body":"旧卡片"}','widget')
assert.equal(document.querySelector('.wt-body')!.textContent,'旧卡片')
await act(async()=>root.unmount())
dispose()
w.close()
console.log('Native fences, visible auto-preview, permission changes, stop/restart and JSON regression passed')

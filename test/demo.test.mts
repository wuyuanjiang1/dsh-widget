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
  inject(name,cb){if(name==='conversation.chat.markdown.fence')cb()},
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
assert.equal(document.querySelector('main [role=status]')!.textContent,'正在生成交互演示…')
assert.equal(document.querySelector('main iframe,main pre'),null)
await render(true,true,'<script>incomplete'.repeat(8100),'widget-3d')
assert.equal(document.querySelector('main')!.textContent,'正在生成三维演示…')
assert.equal(document.querySelector('main iframe,main pre'),null)
await render(true,false,'a'.repeat(128001))
assert.equal(document.querySelector('main details')!.hasAttribute('open'),false)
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
let palette:any
original.contentWindow!.postMessage = ((message: any, origin: string) => {
  assert.equal(origin, '*')
  assert.equal(message.type, 'widget:visibility')
  messages.push(message.visible)
  palette=message.theme
}) as typeof window.postMessage
original.dispatchEvent(new w.Event('load'))
const themeShell=document.querySelector<HTMLElement>('.wtd')!
themeShell.style.backgroundColor='#20242b'
themeShell.style.color='#ffffff'
await act(async()=>{document.documentElement.dataset.theme='dark'})
assert.equal(palette.dark,true)
assert.equal(palette.paper,'rgb(32, 36, 43)')
assert.equal(palette.ink,'rgb(255, 255, 255)')
assert.equal(frame(),original,'theme changes must not remount the preview')
themeShell.style.backgroundColor='#ffffff'
await act(async()=>{document.documentElement.dataset.theme='light'})
assert.equal(palette.dark,false)
assert.equal(frame(),original)
assert.equal(document.querySelectorAll('.wtd > .wt-footer .wt-state-ask').length,1)
await act(async()=>visibility(false))
await act(async()=>visibility(false))
await pageHidden(true)
await act(async()=>visibility(true))
await pageHidden(false)
await pageHidden(true)
await pageHidden(false)
assert.deepEqual(messages,[true,true,true,false,true,false,true], 'load and both theme changes keep playback active, then visibility changes pause/resume')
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

// A legacy HTML page has no stage annotation. Only the large responsive SVG
// may shrink. The dial, controls, playback and current angle stay intact.
{
  const demo=new JSDOM(original.srcdoc,{runScripts:'dangerously',pretendToBeVisual:true})
  const d=demo.window
  d.document.body.innerHTML='<div><svg viewBox="0 0 360 384"></svg></div><svg viewBox="0 0 32 32"></svg><input type="range" max="720" value="609">'
  const [graphic,dial]=[...d.document.querySelectorAll('svg')]
  const drawing=()=>parseFloat(graphic!.style.getPropertyValue('--wtd-stage-height'))||780
  graphic!.getBoundingClientRect=()=>new d.DOMRect(0,0,700,drawing())
  dial!.getBoundingClientRect=()=>new d.DOMRect(0,0,128,128)
  d.document.body.getBoundingClientRect=()=>new d.DOMRect(0,0,1024,224+drawing())
  const heights:number[]=[]
  d.postMessage=((data:any)=>heights.push(data.height)) as any
  await new Promise(resolve=>d.addEventListener('load',resolve,{once:true}))
  const size=async(limit:number)=>{
    d.dispatchEvent(new d.MessageEvent('message',{source:d.parent,data:{type:'widget:visibility',visible:true,limit}}))
    await new Promise(resolve=>d.requestAnimationFrame(resolve))
  }
  await size(707)
  assert.equal(drawing(),483)
  assert.equal(heights.at(-1),707)
  assert.ok(!dial!.hasAttribute('data-wtd-fit'))
  await size(574)
  assert.equal(drawing(),350)
  await size(0)
  assert.equal(drawing(),780)
  assert.equal(heights.at(-1),1004)
  assert.equal(d.document.querySelector('input')!.value,'609')
  d.close()
}
// A tall drawing plus a second clickable graph must not force all controls
// down to thumbnail scale. Model natural, paired and rejected grid geometry.
{
  const demo=new JSDOM(original.srcdoc,{runScripts:'dangerously',pretendToBeVisual:true})
  const d=demo.window
  d.document.body.innerHTML=`<main>
    <div style="display:flex"><button>播放</button></div>
    <div style="display:flex"><button>第一步</button></div>
    <div style="display:grid"><div><svg viewBox="0 0 320 400"><text>一行图注</text></svg></div>
      <aside><div>A</div><div>B</div><div>C</div><div>D</div></aside></div>
    <section><svg viewBox="0 0 400 100"></svg><input type="range" max="720" value="594"></section>
  </main>`
  const wrap=d.document.querySelector('main')!, side=d.document.querySelector('aside')!
  const [figure,chart]=[...d.document.querySelectorAll('svg')]
  const control=d.document.querySelector('input')!
  const mode=()=>wrap.getAttribute('data-wtd-panels')
  const dims=(w:number,h:number,y=0)=>new d.DOMRect(0,y,w,h)
  Object.defineProperty(d,'innerWidth',{value:1252})
  Object.defineProperty(wrap,'clientWidth',{value:1252})
  let overflow=false, improved=true
  Object.defineProperty(side,'scrollWidth',{get:()=>mode() && overflow ? 820 : 0})
  const total=()=>mode() && improved ? mode()==='wide'?350:636:1382
  d.document.body.getBoundingClientRect=()=>dims(1252,total())
  figure!.getBoundingClientRect=()=>mode()?dims(448,560,52):dims(656,820,88)
  figure!.parentElement!.getBoundingClientRect=figure!.getBoundingClientRect
  side.getBoundingClientRect=()=>dims(768,222,52)
  chart!.getBoundingClientRect=()=>mode()?dims(744,186,320):dims(1200,300,960)
  chart!.parentElement!.getBoundingClientRect=()=>dims(770,324,300)
  const reports:{height:number,panels:boolean}[]=[]
  d.postMessage=((data:any)=>reports.push(data)) as any
  await new Promise(resolve=>d.addEventListener('load',resolve,{once:true}))
  const size=async(limit:number)=>{
    d.dispatchEvent(new d.MessageEvent('message',{source:d.parent,data:{type:'widget:visibility',visible:true,limit}}))
    await new Promise(resolve=>d.requestAnimationFrame(resolve))
  }
  await size(644)
  assert.equal(mode(),'paired')
  assert.equal(reports.at(-1)!.height,636)
  assert.equal(reports.at(-1)!.panels,true)
  assert.ok(!chart!.hasAttribute('data-wtd-fit'),'no letterboxing on pointer targets')
  await size(384)
  assert.equal(mode(),'wide')
  await size(0)
  assert.equal(mode(),null)
  assert.equal(wrap.style.getPropertyValue('--wtd-figure'),'')
  assert.equal(wrap.style.getPropertyValue('--wtd-chart'),'')
  assert.equal(reports.at(-1)!.height,1382)
  overflow=true
  await size(644)
  assert.equal(mode(),null,'reject horizontal overflow')
  overflow=false
  improved=false
  await size(640)
  assert.equal(mode(),null,'reject layout with no savings')
  improved=true
  side.append(d.document.createElement('button'))
  await size(630)
  assert.equal(mode(),null,'preserve control panels')
  side.lastElementChild!.remove()
  await size(644)
  assert.equal(mode(),'paired')
  assert.equal(control,d.document.querySelector('input'))
  assert.equal(control.value,'594')
  d.close()
}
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
assert.equal(height(),'4096px')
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
await new Promise<void>(resolve=>preview.window.addEventListener('load',()=>resolve(),{once:true}))
const theme=(source:any,paper:string)=>preview.window.dispatchEvent(new preview.window.MessageEvent('message',{
  source,data:{type:'widget:visibility',visible:true,theme:{dark:true,paper}},
}))
const sheet=preview.window.document.documentElement.style
theme(null,'rgb(1, 2, 3)')
assert.equal(sheet.getPropertyValue('--wtd-scheme'),'')
theme(preview.window.parent,'rgb(1, 2, 3)')
assert.equal(sheet.getPropertyValue('--wtd-scheme'),'dark')
assert.equal(sheet.getPropertyValue('--wtd-paper'),'rgb(1, 2, 3)')
theme(preview.window.parent,'var(--not-a-colour)')
assert.equal(sheet.getPropertyValue('--wtd-paper'),'')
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
assert.equal(document.querySelector('.wtd-menu'),null)
await click('更多操作')
assert.equal(document.querySelector('.wtd-more button')?.getAttribute('aria-expanded'),'true')
assert.equal(frame(),original)
const more=document.querySelector<HTMLButtonElement>('.wtd-more > button')!
const escape=new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})
await act(async()=>{document.querySelector('.wtd-menu button')!.dispatchEvent(escape)})
assert.ok(escape.defaultPrevented,'Escape in More must not also close an expanded preview')
assert.equal(document.activeElement,more)
assert.equal(more.getAttribute('aria-expanded'),'false')
await click('更多操作')
await act(async()=>{document.body.dispatchEvent(new w.Event('pointerdown',{bubbles:true}))})
assert.equal(document.querySelector('.wtd-menu'),null)
assert.equal(frame(),original)
await click('更多操作')
await click('重新运行')
assert.equal(document.querySelector('.wtd-menu'),null)
assert.notEqual(frame(),original)
await click('更多操作')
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

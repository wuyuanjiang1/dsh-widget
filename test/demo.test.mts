import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
const dom = new JSDOM('<!doctype html><body><main></main></body>', {runScripts:'outside-only'})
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
await render(true,true)
assert.equal(document.querySelector('main')!.textContent,'raw')
await render(false)
assert.equal(document.querySelector('.wtd-run'),null)
await render()
assert.equal(frame(),null)
await click('运行演示')
const original=frame()!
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
layout.window.close()
const shell = document.querySelector('.wtd')!
const matches = shell.matches.bind(shell)
shell.matches = selector=>selector===':popover-open' ? false : matches(selector)
const report = (height:number,source=original.contentWindow,origin='null') =>
  w.dispatchEvent(new w.MessageEvent('message',{source,origin,data:{type:'widget:height',height}}))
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
// Exercise the embedded error reporter independently of the host view.
const preview = new JSDOM(original.srcdoc, {runScripts:'dangerously', pretendToBeVisual:true})
const fire = (message:string) => preview.window.dispatchEvent(new preview.window.ErrorEvent('error',{message}))
fire('ResizeObserver loop completed with undelivered notifications.')
assert.equal(preview.window.document.querySelector('[role=alert]'),null)
fire('Example script failure')
assert.match(preview.window.document.querySelector('[role=alert]')!.textContent!,/Example script failure/)
preview.window.close()
await click('代码')
assert.equal(document.querySelector('pre')!.textContent,'<p>test</p>')
await click('预览')
assert.equal(frame(),original)
await click('重新运行')
assert.notEqual(frame(),original)
await click('停止')
assert.equal(frame(),null)
await click('运行演示')
await render(true,false,'<p>changed</p>')
assert.equal(frame(),null)
await click('运行演示')
await render(false,false,'<p>changed</p>')
assert.equal(frame(),null)
await render(true,false,'{"type":"card","body":"旧卡片"}','widget')
assert.equal(document.querySelector('.wt-body')!.textContent,'旧卡片')
await act(async()=>root.unmount())
dispose()
w.close()
console.log('Native fences, permission changes, run lifecycle and JSON regression passed')

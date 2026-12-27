import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { validatePinout, adcBits } from '../src/shared/pinout.ts'

const {window:w}=new JSDOM('<!doctype html><div data-conversation-scroll><main></main></div>',{pretendToBeVisual:true})
Object.assign(globalThis,{window:w,document:w.document,HTMLElement:w.HTMLElement,Node:w.Node,IS_REACT_ACT_ENVIRONMENT:true})
const {act,createElement:h}=await import('react')
const {createRoot}=await import('react-dom/client')
const {DemoFence}=await import('../src/client/demo.tsx')
const {PinoutView}=await import('../src/client/pinout-view.tsx')
const {selectionSpec}=await import('../src/client/selection-spec.ts')
const root=createRoot(document.querySelector('main')!)
const frame=()=>document.querySelector('iframe')
const issue=()=>document.querySelector<HTMLDetailsElement>('.wtd-issue')
async function click(label:string) {
  const el=[...document.querySelectorAll('button')].find(b=>b.textContent===label || b.title===label)
  assert.ok(el,label)
  await act(async()=>el.click())
}
const drafts:string[]=[]
const page='<button id="go">GO</button>'+'\n<script>\nconst words=[{k:"SECRET_SOURCE"}];\nwords[1].k;\n</script>'
async function render(sessionId='alpha',code=page,allow=true,streaming=false) {
  await act(async()=>root.render(h(DemoFence,{lang:'widget-html',sessionId,code,streaming,children:'RAW_SOURCE',
    meta:'SECRET_TITLE',useInteractivePreview:fn=>fn(true),appendToDraft:txt=>{
      if (allow) drafts.push(sessionId+' '+txt)
      return allow
    }})))
}
try {
  await render('alpha',page,true,true)
  assert.equal(frame(),null)
  assert.equal(issue(),null)
  assert.doesNotMatch(document.body.textContent!,/SECRET_SOURCE|RAW_SOURCE/)
  await render()
  assert.equal(frame(),null)
  assert.equal(issue()?.open,false)
  assert.match(issue()!.textContent!,/第 4 行.*越界/)
  assert.equal(drafts.length,0)
  await click('写入修正草稿')
  await click('写入修正草稿')
  assert.equal(drafts.length,1)
  assert.match(drafts[0],/^alpha .*widget-html.*第 4 行/)
  assert.doesNotMatch(drafts[0],/SECRET|words|<script>|RAW_SOURCE/)
  await click('代码')
  await click('预览')
  assert.equal(frame(),null)
  await click('仍要预览')
  const target=frame()!
  assert.equal(target.getAttribute('sandbox'),'allow-scripts')
  assert.match(target.srcdoc,/connect-src 'none'/)
  assert.equal(issue(),null)
  const offset=target.srcdoc.slice(0,-page.length).split('\n').length-1
  const send=async (source:Window|null,origin='null',kind='TypeError',line=offset+4)=>{
    await act(async()=>{w.dispatchEvent(new w.MessageEvent('message',{source,origin,data:{
      type:'widget:runtime-error',line,kind,message:'SECRET_MESSAGE',stack:'SECRET_STACK',detail:'SECRET_HTML',
    }}))})
  }
  await send(null)
  await send(target.contentWindow,'https://example.org')
  await send(target.contentWindow,'null','constructor')
  await send(target.contentWindow,'null','TypeError\nSECRET_MESSAGE')
  assert.equal(frame(),target)
  const previous=target.contentWindow
  await send(previous)
  assert.equal(frame(),null)
  assert.match(issue()!.textContent!,/第 4 行.*TypeError/)
  assert.equal(drafts.length,1)
  await click('写入修正草稿')
  assert.equal(drafts.length,2)
  assert.doesNotMatch(drafts[1],/SECRET|<script>/)
  await click('重新运行')
  assert.notEqual(frame(),target)
  await send(previous)
  assert.ok(frame())
  await send(frame()!.contentWindow,'null','RangeError',1e12)
  assert.match(issue()!.textContent!,/RangeError/)
  assert.doesNotMatch(issue()!.textContent!,/围栏第|SECRET/)
  await render('beta',page,false)
  await click('写入修正草稿')
  assert.equal(drafts.length,2)
  assert.match(issue()!.textContent!,/手动复制/)
  await render('gamma')
  assert.doesNotMatch(issue()!.textContent!,/已加入|手动复制/)
  await click('写入修正草稿')
  assert.match(drafts[2],/^gamma /)
  await render('gamma','<output>ready</output>')
  assert.ok(frame())
  assert.equal(issue(),null)
  console.log('✓ 预检拦截、手动预览、错误来源过滤、重启与跨会话修正草稿')

  const validated=validatePinout({type:'pinout',chip:'ADC0809',package:'DIP-28'})
  assert.ok(validated.ok)
  const spec=validated.spec
  const selection=selectionSpec(spec)!
  assert.deepEqual(selection.restore({group:'模拟输入',pin:17}),{group:'模拟输入',pin:null})
  assert.deepEqual(selection.restore({pin:1000,group:'none'}),{group:'',pin:null})
  assert.match(selection.describe({group:'数据与使能',pin:8}),/选中第 8 脚 D3/)
  await act(async()=>root.render(h(PinoutView,{spec})))
  const board=document.querySelector('.wt-pin-board')!
  const pins=Array.from(board.querySelectorAll<HTMLButtonElement>('[data-pin]'))
  assert.deepEqual(pins.map(el=>Number(el.dataset.pin)),Array.from({length:14},(_,i)=>[i+1,28-i]).flat())
  await click('数据与使能')
  assert.equal(board.querySelectorAll('[data-lit]').length,9)
  for (const [i,k] of adcBits.entries()) {
    const el=pins.find(el=>el.dataset.pin===String(k))!
    assert.ok(el.hasAttribute('data-lit'))
    await act(async()=>el.click())
    assert.equal(el.getAttribute('aria-pressed'),'true')
    assert.equal(document.querySelector('.wt-pin-info strong')!.textContent,k+' 脚 · D'+i)
  }
  await act(async()=>pins[0].click())
  assert.equal(board.querySelectorAll('[data-lit]').length,0)
  await act(async()=>{pins[0].dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}))})
  assert.equal(board.querySelectorAll('[aria-pressed=true]').length,0)
  console.log('✓ 引脚顶视顺序、分组、单脚选择、读数与取消')
} finally {
  await act(async()=>root.unmount())
  w.close()
}

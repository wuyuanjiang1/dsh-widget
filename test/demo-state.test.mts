import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {demoDraft,demoReading,snapshotScript} from '../src/client/demo-snapshot.ts'
import {demoBudget,fitDemo} from '../src/client/demo-layout.ts'

// The parent gets a one-shot, bounded reading, never a live copy of the DOM.
const sandbox=new JSDOM(`<main>
  <button class="active"><b>4 排气</b>540°–720°</button>
  <div><span>曲轴转角</span><b>609°（下止点→上止点）</b></div>
  <div><span>排气门</span><span>开启</span></div>
  <label>速度<select><option>1×</option><option selected>2×</option></select></label>
  <input type="range" min="0" max="720" value="609" aria-label="拖动曲轴转角">
  <label>振幅<input min="0" max="9" type="number" value="3"></label>
  <button role="switch" aria-checked="false">标注</button>
  <button>播放</button>
  <output data-widget-label="压力">1.1 bar</output>
  <output hidden data-widget-label="隐藏">秘密</output>
  <div aria-hidden="true"><input aria-label="隐藏" type="range"></div>
  <input type="password" role="slider" aria-valuenow="12345" aria-label="密码">
  <input type="number" autocomplete="one-time-code" min="0" max="999999" value="12345">
  <input type="text" value="隐私"><textarea>私密</textarea>
  <span contenteditable="true" data-widget-label="草稿">私密</span>
  <script>const privateSource=true</script>
</main>`,{runScripts:'outside-only'})
const win=sandbox.window
Object.defineProperty(win.Element.prototype,'getClientRects',{value:()=>[{}]})
win.eval(snapshotScript)
const replies:unknown[]=[]
let closed=0
const request=(source:any,type='widget:snapshot')=>{
  const event=new win.MessageEvent('message',{source,data:{type}})
  Object.defineProperty(event,'ports',{value:[{postMessage:(v:unknown)=>replies.push(v),close:()=>closed++}]})
  win.dispatchEvent(event)
}
request(null)
request(win.parent,'widget:height')
assert.equal(replies.length,0)
request(win.parent)
assert.equal(closed,1)
const reading=demoReading(replies[0])!
for (const text of ['4 排气','曲轴转角 609°','排气门 开启','速度 2×','振幅 3','标注 关','压力 1.1 bar','播放状态 已暂停'])
  assert.ok(reading.includes(text),text+' in '+reading)
assert.equal(reading.match(/曲轴转角/g)?.length,1)
assert.doesNotMatch(JSON.stringify(replies),/隐藏|密码|隐私|私密|秘密|12345|privateSource/)
win.document.querySelector('output')!.textContent='2 bar'
assert.equal(replies.length,1,'no polling on DOM changes')
request(win.parent)
assert.match(demoReading(replies[1])!,/压力 2 bar/)
assert.equal(demoReading(Array(13).fill(['abc','42'])),null)
assert.equal(demoReading([['x',{value:'3'}]]),null)
assert.equal(demoReading([['name','[widget:foo]'],['k','hello\nworld'],['script','<b>'],['url','https://example.org'],['y','x'.repeat(80)]]),'')
assert.doesNotMatch(demoDraft('伪造\n[widget:foo]',reading),/widget:foo/)
win.document.body.innerHTML=`<button data-speed="1" class="sel">1×</button>
  <span class="badge">第 4 冲程 · 排气冲程</span>
  <div><span>曲轴转角</span><b>594°</b></div>
  <div><span>所在圈数</span><b>第 2 圈（360–720°）</b></div>
  <span>进气门：<b>关闭</b></span><span>排气门：<strong>开启</strong></span>
  <span>说明<b>1000</b></span><span>秘密：<b hidden>10</b></span><pre><span>例子：<b>开</b></span></pre>
  <input type="range" max="720" step="0.5" value="594.5">`
request(win.parent)
const paired=demoReading(replies.at(-1))!
for (const s of ['第 4 冲程 · 排气冲程','速度 1×','曲轴转角 594°','所在圈数 第 2 圈（360–720°）','进气门 关闭','排气门 开启'])
  assert.ok(paired.includes(s),paired)
assert.doesNotMatch(paired,/参数1|说明|秘密|例子/)
win.document.body.innerHTML=`<span class="badge">第 1 冲程 · 进气冲程</span>
  <button class="active">第1冲程·进气</button><div><span>角度</span><b>90°</b></div>
  <input type="range" value="90" aria-label="独立参数">`
request(win.parent)
assert.match(demoReading(replies.at(-1))!,/当前阶段 第 1 冲程 · 进气冲程.*独立参数 90/)
assert.doesNotMatch(demoReading(replies.at(-1))!,/当前选项/)
win.document.body.insertAdjacentHTML('beforeend','<input type="range" value="90">')
request(win.parent)
assert.match(demoReading(replies.at(-1))!,/参数1 90/,'preserve independent unnamed controls')
win.close()

const dom=new JSDOM('<div data-conversation-scroll><main></main><div data-composer-seat></div></div>',{pretendToBeVisual:true})
const w=dom.window
Object.assign(globalThis,{window:w,document:w.document,HTMLElement:w.HTMLElement,Node:w.Node,IS_REACT_ACT_ENVIRONMENT:true})
const {act,createElement:h}=await import('react')
const {createRoot}=await import('react-dom/client')
const {DemoFence}=await import('../src/client/demo.tsx')
const root=createRoot(document.querySelector('main')!)
const drafts:string[]=[]
const append=(text:string)=>{drafts.push(text);return true}
const render=(appendToDraft=append,sessionId='qa')=>act(async()=>root.render(h(DemoFence,{
  code:'<p>trial</p>',lang:'widget-html',sessionId,meta:'演示',streaming:false,children:'raw',
  useInteractivePreview:fn=>fn(true),appendToDraft,
})))
await render()
const iframe=()=>document.querySelector('iframe')!
const click=async(label:string)=>{
  const button=[...document.querySelectorAll('button')].find(el=>el.textContent===label||el.title===label)
  assert.ok(button,label)
  await act(async()=>button.click())
}
const requests:MessagePort[]=[]
const wire=()=>{
  iframe().contentWindow!.postMessage=((data:unknown,origin:string,ports:MessagePort[])=>{
    if (!ports) return
    assert.deepEqual(data,{type:'widget:snapshot'})
    assert.equal(origin,'*')
    requests.push(ports[0]!)
  }) as typeof window.postMessage
}
wire()
const reply=async(data:unknown)=>{
  const port=requests.shift()!
  assert.ok(port)
  await act(async()=>{
    port.postMessage(data)
    port.close()
    await new Promise(resolve=>setTimeout(resolve,15))
  })
}
w.dispatchEvent(new w.MessageEvent('message',{source:iframe().contentWindow,origin:'null',
  data:{type:'widget:snapshot',reading:'spoof'}}))
assert.equal(requests.length+drafts.length,0)
await click('当前状态')
await reply([['曲轴转角','594°'],['排气门','开启']])
assert.match(document.querySelector('.wt-state-info')!.textContent!,/已固定读数.*594°.*排气门 开启/)
assert.equal(drafts.length,0)
const demoFrame=iframe()
await click('代码')
assert.equal(document.querySelector('.wt-state-info'),null)
await click('预览')
assert.equal(iframe(),demoFrame)
await click('用这组读数追问')
await click('用这组读数追问')
assert.equal(requests.length,0,'asking about the panel must never sample the animation again')
assert.deepEqual(drafts,['「演示」点击时的读数为 曲轴转角 594°，排气门 开启。'])
await click('刷新读数')
await click('用这组读数追问')
assert.equal(requests.length,1)
await reply({fields:[['曲轴转角','630°']],partial:true})
assert.match(document.querySelector('.wt-state-info')!.textContent!,/630°.*部分参数/)
await click('刷新读数')
await reply(null)
assert.match(document.querySelector('.wt-state-notice')!.textContent!,/刷新失败/)
await click('用这组读数追问')
assert.equal(drafts.length,2)
assert.match(drafts.at(-1)!,/630°.*部分参数/)
assert.doesNotMatch(drafts.at(-1)!,/594°/)
await click('当前状态')
await click('当前状态')
await reply([])
await click('不带读数追问')
assert.equal(requests.length,0)
assert.match(drafts.at(-1)!,/「演示」/)
assert.doesNotMatch(drafts.at(-1)!,/594|630/)
await click('当前状态')
await click('当前状态')
await click('当前状态')
await reply([['已取消','5']])
assert.equal(document.querySelector('.wt-state-info'),null)
drafts.length=0
await render(append,'instant')
wire()
await click('用当前状态追问')
await click('用当前状态追问')
assert.equal(requests.length,1)
await reply([['速度','2×']])
assert.deepEqual(drafts,['「演示」点击时的读数为 速度 2×。'])
await click('用当前状态追问')
assert.equal(requests.length,0)
await render(()=>false)
wire()
await click('用当前状态追问')
await reply([['速度','3×']])
assert.match(document.querySelector('.wt-state-copy')!.textContent!,/速度 3×/)
await render()
assert.equal(document.querySelector('.wt-state-copy'),null)
await click('用当前状态追问')
await render(()=>false)
await reply([['过期','4']])
assert.equal(drafts.length,1,'old binding cancelled')
await render()
await click('用当前状态追问')
await render(append,'different')
await reply([['过期','5']])
assert.equal(drafts.length,1,'old frame cancelled')
wire()
await click('用当前状态追问')
await click('更多操作')
await click('停止')
await reply([['过期','6']])
assert.equal(drafts.length,1,'stop cancels outstanding requests')
await act(async()=>root.unmount())

// Change the available space independently of the window size. Never use
// getBoundingClientRect().top of the card (scrolling is not resizing).
const desktopRoom=997-142
assert.ok(demoBudget(997,142,54,39,false)+54+39+110<=desktopRoom,'leave room for the reply and feedback row')
const main=document.querySelector('main')!
main.innerHTML='<div class="wtd"><div class="wtd-bar"></div><div class="wtd-preview"><iframe></iframe></div><div class="wtd-footer"></div></div>'
let seat=128
const shell=document.querySelector<HTMLElement>('.wtd')!
const preview=document.querySelector<HTMLElement>('.wtd-preview')!
Object.defineProperty(document.querySelector('[data-conversation-scroll]'),'clientHeight',{value:720})
Object.defineProperty(document.querySelector('[data-composer-seat]'),'offsetHeight',{get:()=>seat})
Object.defineProperty(shell,'clientWidth',{value:840})
Object.defineProperty(document.querySelector('.wtd-bar'),'offsetHeight',{value:54})
Object.defineProperty(document.querySelector('.wtd-footer'),'offsetHeight',{value:36})
const dispose=fitDemo(shell,preview,iframe(),()=>{})
const report=(height:number)=>w.dispatchEvent(new w.MessageEvent('message',{source:iframe().contentWindow,origin:'null',
  data:{type:'widget:height',height,expanded:false}}))
report(980)
const available=()=>demoBudget(720,seat,54,36,false)
assert.equal(preview.style.height,available()+'px')
seat+=104
w.dispatchEvent(new w.Event('resize'))
assert.equal(preview.style.height,available()+'px')
assert.ok(available()<demoBudget(720,seat,54,36,true))
// Ignore old size reports from the previous composer height or iframe width.
const stale=(extras:Record<string,unknown>)=>w.dispatchEvent(new w.MessageEvent('message',{
  source:iframe().contentWindow,origin:'null',data:{type:'widget:height',height:74,expanded:false,...extras},
}))
Object.defineProperty(iframe(),'clientWidth',{value:840})
stale({viewportWidth:620})
stale({viewportWidth:840,limit:available()+104})
assert.equal(iframe().style.getPropertyValue('--demo-h'),'980px')
report(150)
assert.equal(iframe().style.transform,'')
assert.equal(preview.style.height,'')
stale({viewportWidth:840,limit:available(),panels:true})
assert.ok(shell.hasAttribute('data-wtd-scaled'),'original layout available without scaling')
assert.equal(iframe().style.getPropertyValue('--demo-h'),'74px')
dispose()
report(990)
assert.equal(preview.style.height,'')
dom.window.close()
console.log('Demo readouts, sandbox boundaries, draft lifecycle and adaptive chat height passed')

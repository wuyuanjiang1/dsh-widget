import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { prepareCard, TOOL, type Card } from '../src/shared/render.ts'
import { sharedRevision } from '../src/shared/revision.ts'
import { Selections, selectionsFor, fingerprint } from '../src/client/selection-store.ts'

const dom=new JSDOM('<!doctype html><main></main>',{url:'https://local.test/',pretendToBeVisual:true})
const w=dom.window
Object.assign(globalThis,{window:w,document:w.document,HTMLElement:w.HTMLElement,Node:w.Node,IS_REACT_ACT_ENVIRONMENT:true})
const {act,createElement:h}=await import('react')
const {createRoot}=await import('react-dom/client')
const {fireEvent}=await import('@testing-library/react')
const {apply}=await import('../src/client/index.tsx')
const {widgetTurns}=await import('../src/client/tool-card.tsx')
const main=w.document.querySelector('main')!
const root=createRoot(main)
const slots=new Map<string,any>()
const bindings=new Map<string,any>()
const drafts:string[]=[]
let sent=0,writes=0
const originalSet=w.Storage.prototype.setItem
w.Storage.prototype.setItem=function(key:string,value:string) {
  if (key.startsWith('dsh-widget:selection:')) writes++
  originalSet.call(this,key,value)
}
const dispose=apply({
  sessions:{binding:(id:string)=>bindings.get(id),scope(){throw Error('Do not send')}},
  configForms:{developerTools:{enabled:{}}},
  slots:{
    register(spec:any,view:any){slots.set(spec.key??spec.name,{view,init:spec.inject});return ()=>{}},
    inject(_:string,f:()=>void){f()},
  },
  inject(_:string[],f:Function){f(this)},
  uiConversation:{events:{register:()=>()=>{}}},
} as any)
const original=prepareCard({id:'wave',title:'阻尼实验',spec:{type:'damping'}}) as Card
function binding(sessionId:string) {
  const input={requestDraftInitialization(b:unknown,o:any) {
    assert.equal(b,bindings.get(sessionId))
    assert.equal(o.whenDraftExists,'append')
    drafts.push(o.prompt)
    return 'applied'
  }}
  bindings.set(sessionId,{sessionId,ctx:{get:()=>({input,send:()=>{sent++}})}})
}
binding('A')
binding('B')
function view(name:string,sessionId:string,props:any) {
  const {view,init}=slots.get(name)
  return h(view,{...init(sessionId),sessionId,...props})
}
function row(card:Card,sessionId='A',callId='start') {
  return view(TOOL,sessionId,{key:sessionId+callId,phase:'result',callId,block:{meta:card}})
}
function tail(cards:[string,Card][],sessionId='A') {
  const start={type:'turn/start',data:{turn:1}}
  let state=widgetTurns.start(null,{event:start})
  for (const [callId,card] of cards) {
    state=widgetTurns.update({state},{event:{type:'tool/call',data:{turn:1,callId,name:TOOL}}})
    state=widgetTurns.update({state},{event:{type:'tool/result',data:{turn:1,meta:card,message:{source:{callId}}}}})
  }
  const data=new Map([['dsh-widget',widgetTurns.buildLocationData({state},'turn')!.value]])
  return view('conversation.chat.turnTail',sessionId,{key:sessionId+cards[0][0]+'-tail',turn:{turn:1,data}})
}
const show=async(...nodes:unknown[])=>act(async()=>{root.render(h('div',null,...nodes as any[]))})
const settle=async()=>act(async()=>{await new Promise(r=>setTimeout(r,45))})
const slider=(i=0)=>main.querySelectorAll('input[type=range]')[i] as HTMLInputElement
const click=(text:string,i=0)=>{
  const el=[...main.querySelectorAll('button')].filter(b=>b.textContent===text)[i]
  assert.ok(el && !el.disabled,text+': '+main.textContent?.slice(-250))
  fireEvent.click(el)
}
const move=(value:string,i=0)=>fireEvent.change(slider(i),{target:{value}})
const ask=()=>{
  click('用当前状态追问')
  const update=sharedRevision(drafts.at(-1)!,'wave')
  assert.ok(update)
  return update
}
const proposal=(ratio:number,update:NonNullable<Card['update']>)=>({
  ...prepareCard({id:'wave',title:'第二次实验',spec:{type:'damping',ratio}}) as Card,update,
})

try {
  await show(row(original))
  assert.equal(slider().value,'0.25')
  assert.equal(writes,0,'opening a historical card is read-only')
  const surface=main.querySelector('.wt-selection')!
  assert.equal(surface.querySelectorAll('.wt-head').length,1)
  assert.equal(surface.querySelectorAll(':scope > .wt-footer .wt-state-ask').length,1)
  assert.equal(surface.querySelector('.wt-state-toggle')!.getAttribute('aria-expanded'),'false')
  click('当前状态')
  const clear=surface.querySelector<HTMLButtonElement>('.wt-state-info .wt-clear')!
  assert.equal(clear.textContent,'清空本图记录')
  assert.equal(clear.disabled,true)
  assert.equal(w.getComputedStyle(clear).cursor,'default')
  assert.ok(Number(w.getComputedStyle(clear).opacity)>0 && Number(w.getComputedStyle(clear).opacity)<1)
  click('当前状态')
  fireEvent.pointerDown(slider())
  for (const v of ['0.45','0.51','0.6']) move(v)
  await act(async()=>{await new Promise(r=>setTimeout(r,230))})
  assert.equal(writes,0)
  fireEvent.pointerUp(slider())
  assert.equal(writes,1)
  assert.equal(slider().value,'0.6')
  assert.equal(drafts.length,0)
  click('当前状态')
  assert.equal(surface.querySelector('.wt-state-toggle')!.getAttribute('aria-expanded'),'true')
  assert.doesNotMatch(surface.querySelector('.wt-state-info')!.textContent!,/版本 \d|「阻尼实验」/)
  assert.equal(surface.querySelector<HTMLButtonElement>('.wt-state-info .wt-clear')!.disabled,false)
  assert.match(main.textContent!,/阻尼比 ζ = 0.6（初始 0.25）/)
  await show(row(original),tail([['start',original]]))
  assert.equal(main.querySelectorAll('input').length,1)
  assert.equal(slider().value,'0.6')
  await show(row(original,'B'))
  assert.equal(slider().value,'0.25')
  await show(row(original,'A','another'))
  assert.equal(slider().value,'0.25','same ID in another turn is independent')
  await show(row(original))
  assert.equal(slider().value,'0.6')
  const shared=ask()
  const originalRef=fingerprint(['tool:start\n'+original.code,'wave'])
  assert.ok(!drafts.at(-1)!.includes(originalRef))
  assert.equal(shared.baseVersion,2)
  assert.match(drafts.at(-1)!,/0\.6/)
  assert.equal(sent,0)
  const first=proposal(1,shared)
  await show(row(original),row({...first,id:'foreign'},'A','wrong'),row(first,'B','foreign'))
  await settle()
  assert.equal(slider().value,'0.6','edited ID and foreign session are inert')
  await show(row(original),row(first,'A','u1'))
  await settle()
  assert.equal(slider().value,'1')
  assert.equal(main.querySelectorAll('input').length,1)
  const second=proposal(2,shared)
  await show(row(original),row(first,'A','u1'),row(second,'A','u2'),tail([['u1',first],['u2',second]]))
  await settle()
  assert.equal(main.querySelectorAll('input').length,1,'the accepted row survives a repeated update and tail handoff')
  assert.equal(slider().value,'1')
  await show()
  await show(row(original),tail([['u1',first],['u2',second]]))
  assert.equal(slider().value,'1','history replay keeps only the accepted version')
  // A replay may combine the original and multiple attempts into one tail.
  const mixed:[string,Card][]=[['start',original],['u1',first],['u2',second]]
  await show(tail(mixed))
  assert.equal(slider()?.value,'1','the accepted slot outranks the original')
  await show(tail([...mixed].reverse()))
  assert.equal(slider()?.value,'1','event ordering cannot hide an accepted slot')
  await show(tail(mixed))
  click('撤销更新')
  assert.equal(slider()?.value,'0.6','undo restores the base card even inside a mixed tail')
  assert.equal(main.querySelectorAll('input').length,1)
  await show(tail(mixed,'B'))
  assert.equal(slider()?.value,'0.25','without local history the original remains visible')
  await show(row(original))
  const pending=proposal(1.6,ask())
  fireEvent.pointerDown(slider())
  move('0.73')
  await show(row(original),row(pending,'A','u3'))
  await settle()
  assert.equal(slider().value,'0.73','active drag wins over an outstanding update')
  assert.doesNotMatch(main.textContent!,/预览未通过|未能保存/,'pending edits are not a failed trial')
  fireEvent.pointerUp(slider())
  await show()
  await show(row(original),row(pending,'A','u3'))
  await settle()
  assert.equal(slider().value,'0.73')
  const bad={...prepareCard({id:'wave',title:'定义域无效',spec:{type:'plot',expr:'sqrt(x)',xMin:-2,xMax:-1}}) as Card,update:ask()}
  assert.equal(bad.kind,'plot')
  await show(row(original),row(bad,'A','bad'))
  await settle()
  assert.match(main.textContent!,/预览未通过/)
  assert.equal(slider().value,'0.73')
  assert.equal(selectionsFor('A').get(originalRef).token,undefined)
  await show(row(original),row(proposal(1.5,bad.update),'A','replay'))
  await settle()
  assert.equal(slider().value,'0.73','failed grants cannot reactivate on replay')
  const blocked=proposal(1.3,ask())
  const channel=selectionsFor('A'), blocker=Symbol()
  assert.ok(channel.busy(originalRef,blocker,true))
  await show(row(original),row(blocked,'A','u4'))
  await settle()
  assert.equal(slider().value,'0.73')
  assert.doesNotMatch(main.textContent!,/预览未通过|未能保存/)
  await act(async()=>{channel.busy(originalRef,blocker,false)})
  await settle()
  assert.equal(slider().value,'1.3','a cancelled edit allows a still-valid pending update to finish')
  click('撤销更新')
  assert.equal(slider().value,'0.73')
  click('当前状态')
  click('清空本图记录')
  assert.equal(slider().value,'0.25')
  await show()
  await show(row(original))
  assert.equal(slider().value,'0.25')
  assert.equal(w.localStorage.getItem(selectionsFor('A').key(originalRef)),null)
  // Unmount before debounce: values must be written once, without a chat action.
  move('1.42')
  await show()
  const reloaded=new Selections('A')
  assert.equal(reloaded.get(originalRef).values.ratio,1.42)
  const raw=w.localStorage.getItem(reloaded.key(originalRef))!
  assert.doesNotMatch(raw,/阻尼实验|第二次实验|widget_render|damping|source/)
  const before=drafts.length
  const fence=(meta:string)=>view('widget','legacy',{lang:'widget',streaming:false,meta,code:original.code})
  await show(fence(''))
  assert.equal(main.querySelector('.wt-state-bar'),null)
  await show(fence('id=damp'))
  move('0.81')
  click('用当前状态追问')
  assert.match(main.querySelector('.wt-state-copy')!.textContent!,/0.81/)
  assert.equal(drafts.length,before)
  await show()
  await show(fence('id=damp'))
  assert.equal(slider().value,'0.81')
  assert.equal(sent,0)
  // A model can emit the same inline flow twice. Each anonymous card has
  // its own transient counters, no persistent key and no update token.
  await show()
  binding('anonymous')
  const beforeFlow=writes
  const temporary=(key:string)=>view('widget','anonymous',{key,lang:'widget',streaming:false,
    code:JSON.stringify({type:'flow',mode:'queue',autoplay:false,stations:[{id:11},{id:52}]})})
  const ticks=()=>[...main.querySelectorAll<HTMLElement>('.wt-flow')].map(node=>node.dataset.tick)
  await show(temporary('one'),temporary('two'))
  click('单步',1)
  click('单步',1)
  click('单步',0)
  assert.deepEqual(ticks(),['1','2'])
  click('用当前状态追问',1)
  assert.match(drafts.at(-1)!,/排队模拟.*模拟 0\.2 秒/)
  assert.doesNotMatch(drafts.at(-1)!,/【图表|token|baseVersion/)
  click('当前状态',0)
  assert.match(main.querySelector('.wt-state-info')!.textContent!,/模拟 0\.1 秒.*临时读数/)
  assert.equal(main.querySelector('.wt-clear'),null)
  await show()
  assert.equal(writes,beforeFlow)
  await show(temporary('two'))
  assert.deepEqual(ticks(),['0'])
  await show()
  assert.equal(sent,0)
  // Changing the topology starts a new simulation. Undo must restore the
  // exact clock, pending jobs and blocked station from the original.
  binding('flow-revision')
  const parcel=prepareCard({id:'line',title:'分拣线',spec:{type:'flow',mode:'line',autoplay:false,
    stations:[{id:8},{id:43,next:[8]}]}}) as Card
  await show(row(parcel,'flow-revision','line1'))
  click('单步')
  click('模拟堵塞')
  click('用当前状态追问')
  const update=sharedRevision(drafts.at(-1)!,'line')
  assert.ok(update)
  assert.match(drafts.at(-1)!,/0\.1 秒.*停机 43/)
  const expanded={...prepareCard({id:'line',title:'双线分拣',spec:{type:'flow',mode:'line',autoplay:false,
    stations:[{id:8},{id:43,next:[8]},{id:17,next:[8]}]}}) as Card,update}
  await show(row(parcel,'flow-revision','line1'),row(expanded,'flow-revision','line2'))
  await settle()
  assert.deepEqual(ticks(),['0'])
  assert.equal(main.querySelectorAll('[data-station]').length,3)
  assert.equal(main.querySelector('[data-status=down]'),null)
  click('撤销更新')
  assert.deepEqual(ticks(),['1'])
  assert.equal(main.querySelector('[data-status=down]')?.getAttribute('data-station'),'43')
  assert.match(main.querySelector('.wt-f-readings')!.textContent!,/#1/)
  await show()
  // Another surface cannot share, clear or overwrite uncommitted values.
  const s=new Selections('competing'), key=originalRef, owner=Symbol()
  const a=s.get(key)
  assert.ok(s.busy(key,owner,true))
  assert.equal(s.share(key,a,'wave','12345678'),null)
  assert.equal(s.clear(key,a),false)
  assert.equal(s.save(key,a,{ratio:0.4}),null)
  s.busy(key,owner,false)
  const firstSaved=s.save(key,a,{ratio:0.4})!
  assert.equal(s.clear(key,a),false)
  assert.equal(s.get(key),firstSaved)
  // Storage events from another window: keep the user's uncommitted numbers
  // available, and require an explicit choice before replacing the newer value.
  await show(row(original))
  fireEvent.pointerDown(slider())
  move('1.17')
  const keyA=reloaded.key(key)
  const otherWindow=new Selections('A')
  const other=otherWindow.save(key,otherWindow.get(key),{ratio:.93,at:5})!
  assert.ok(other)
  await act(async()=>{w.dispatchEvent(new w.StorageEvent('storage',{key:keyA}))})
  fireEvent.pointerUp(slider())
  assert.equal(slider().value,'0.93')
  assert.match(main.textContent!,/未保存的读数.*1.17/)
  click('采用刚才的读数')
  assert.equal(slider().value,'1.17')
  assert.equal(otherWindow.save(key,other,{ratio:1.76}),null,'a stale revision cannot replace the newer snapshot')
  assert.equal(otherWindow.get(key).values.ratio,1.17)
  const unrelated=fingerprint(['unrelated'])
  assert.ok(otherWindow.save(unrelated,otherWindow.get(unrelated),{step:3}))
  const anotherWindow=new Selections('A')
  assert.equal(anotherWindow.get(unrelated).values.step,3)
  assert.equal(anotherWindow.get(key).values.ratio,1.17)

  // A transient write failure must not leave the app permanently in memory-only mode.
  const workingSet=w.Storage.prototype.setItem
  w.Storage.prototype.setItem=()=>{ throw new w.DOMException('full','QuotaExceededError') }
  fireEvent.pointerDown(slider())
  move('1.08')
  fireEvent.pointerUp(slider())
  assert.equal(slider().value,'1.08')
  assert.match(main.textContent!,/无法写入本地存储/)
  assert.equal(new Selections('A').get(key).values.ratio,1.17)
  w.Storage.prototype.setItem=workingSet
  fireEvent.pointerDown(slider())
  move('1.03')
  fireEvent.pointerUp(slider())
  assert.equal(new Selections('A').get(key).values.ratio,1.03)
  assert.doesNotMatch(main.textContent!,/无法写入本地存储/)
  const oldRemove=w.Storage.prototype.removeItem
  w.Storage.prototype.removeItem=()=>{ throw new Error('blocked') }
  click('当前状态')
  click('清空本图记录')
  assert.match(main.textContent!,/未能清空/)
  assert.equal(slider().value,'1.03')
  w.Storage.prototype.removeItem=oldRemove
  click('清空本图记录')
  assert.equal(slider().value,'0.25')
  const cap=new Selections('bounded')
  for(let i=0;i<70;i++){
    const ref=fingerprint(['card',String(i)])
    assert.ok(cap.save(ref,cap.get(ref),{step:i}))
  }
  assert.equal(Object.keys(w.localStorage).filter(k=>k.startsWith(cap.key(''))).length,64)
  assert.equal(new Selections('bounded').get(fingerprint(['card','69'])).values.step,69)
  assert.equal(new Selections('A').get(unrelated).values.step,3)
  assert.equal(new Selections('A').get(key).values.ratio,undefined)
  w.localStorage.setItem(keyA,'{broken data')
  assert.deepEqual(new Selections('A').get(key).values,{})
  // A user sharing a running demonstration should have time to type.
  const puzzle=prepareCard({id:'tower',title:'汉诺塔',spec:{type:'hanoi',disks:3}}) as Card
  const tower=()=>main.querySelector('.wt-hanoi')!
  await show(row(puzzle,'A','hanoi'))
  click('下一步')
  click('自动播放')
  assert.equal(tower().getAttribute('data-playing'),'true')
  click('用当前状态追问')
  assert.equal(tower().getAttribute('data-playing'),'false','sharing pauses autoplay at the shared step')
  assert.match(drafts.at(-1)!,/第 1 \/ 7 步/)
  await show()
  await show(row(puzzle,'A','hanoi'))
  assert.equal(tower().getAttribute('data-step'),'1')
  assert.equal(tower().getAttribute('data-playing'),'false')
  // Keep the pinned observation time on a damping edit. A proposal changing
  // the quantity or explicitly choosing an x position must use its own pin.
  const curve=()=>main.querySelector('svg[role=slider]')!
  const pin=()=>curve().getAttribute('aria-valuenow')
  const one=row(original,'A','pin')
  await show(one)
  fireEvent.keyDown(curve(),{key:'ArrowRight'})
  fireEvent.keyDown(curve(),{key:'ArrowRight'})
  assert.equal(pin(),'7')
  const two=row(proposal(1,ask()),'A','pin-u')
  await show(one,two)
  await settle()
  assert.equal(slider().value,'1')
  assert.equal(pin(),'7','the chosen observation time survives changing the ratio')
  const different={...prepareCard({id:'wave',title:'抛物线',spec:{type:'plot',expr:'x^2',xMin:0,xMax:10}}) as Card,update:ask()}
  const three=row(different,'A','pin-plot')
  await show(one,two,three)
  await settle()
  assert.equal(pin(),'10','a time value is never reused as an unrelated x position')
  click('撤销更新')
  assert.equal(pin(),'7')
  assert.equal(slider().value,'1')
  binding('compare')
  const compare=row(original,'compare','pinned')
  await show(compare)
  click('当前状态')
  move('0.3')
  click('设为对照')
  move('1.5')
  assert.match(main.querySelector('.wt-pinned-label')!.textContent!,/ζ = 0\.3/)
  ask()
  assert.match(drafts.at(-1)!,/1\.5.*0\.3/)
  await show()
  await show(compare)
  assert.equal(slider().value,'1.5')
  assert.match(main.querySelector('.wt-pinned-label')!.textContent!,/0\.3/)
  click('当前状态')
  click('清除对照')
  assert.equal(main.querySelector('.wt-pinned-label'),null)
  assert.equal(sent,0)
  console.log('Selection flow: drag, history, draft, update, duplicate, session, rollback, failure and clearing passed')
} finally {
  await act(async()=>root.unmount())
  dispose()
  w.close()
}

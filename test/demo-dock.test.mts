import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createDemoDock } from '../src/client/demo-dock.tsx'
import type { Host } from '../src/client/tool-card.tsx'

const {window:w}=new JSDOM('<main></main><aside></aside>',{pretendToBeVisual:true})
const {document}=w
Object.assign(globalThis,{window:w,document,HTMLElement:w.HTMLElement,Node:w.Node,IS_REACT_ACT_ENVIRONMENT:true})
const {act,createElement:h}=await import('react')
const {createRoot}=await import('react-dom/client')
const aside=document.querySelector('aside')!,root=createRoot(aside)
let session='A',opened=0,closed=0,registered='',disposed=0
let view:import("react").ComponentType<any>,stop:()=>void
const host={
  inject(keys:string[],fn:Function) {
    assert.deepEqual(keys,['sidebarRight','sidebarRightTabs'])
    return fn(this)
  },
  sidebarRight:{mounted:{getSnapshot:()=>session},openTab(kind:string) {
    assert.equal(kind,'dsh-widget-preview')
    opened++
  }},
  sidebarRightTabs:{register(spec:{id:string;keepMounted:boolean}) {
    assert.equal(spec.keepMounted,true)
    registered=spec.id
    return ()=>{}
  }},
  slots:{
    inject(name:string,fn:()=>()=>void){assert.equal(name,'sidebar.right.pane.tab');stop=fn()},
    register(props:{key:string},v:typeof view) {
      assert.equal(props.key,registered)
      view=v
      return ()=>{disposed++}
    }
  }
} as unknown as Host
const width=(n:number)=>{ Object.assign(w,{innerWidth:n});w.dispatchEvent(new w.Event('resize')) }
width(1300)
Object.defineProperty(w.HTMLElement.prototype,'moveBefore',{value:undefined,configurable:true})
const legacy=createDemoDock(host)
assert.equal(registered,'')
assert.equal(legacy.available(),false)
legacy.dispose()

// Registration/lifetime only. Use inert nodes as stand-ins. A real iframe's
// browsing context can only be checked in a browser with native moveBefore.
Object.defineProperty(w.HTMLElement.prototype,'moveBefore',{value:w.Node.prototype.insertBefore})
const dock=createDemoDock(host)
const render=async(sid:string,visible=true)=>{
  const tab={id:'tab-'+sid,visible,actions:{close:()=>{closed++}}}
  await act(async()=>root.render(h(view,{sessionId:sid,useTabInfo:()=>({tab})})))
}
function example() {
  const home=document.createElement('section'),card=document.createElement('div')
  home.append(card)
  document.querySelector('main')!.append(home)
  const states:boolean[]=[]
  return {home,card,session:'A',change:(v:boolean)=>{states.push(v)},states}
}
const a=example(),b=example()
assert.ok(dock.available())
assert.equal(dock.open({...a,session:'B'}),false)
assert.equal(opened,0)
assert.ok(dock.open(a))
await render('B')
assert.equal(a.card.parentElement,a.home)
await render('A')
assert.ok(aside.contains(a.card))
assert.deepEqual(a.states,[true])
assert.ok(dock.open(b))
assert.deepEqual(a.states,[true,false])
assert.equal(a.home.firstChild,a.card)
dock.back(a.card)
assert.ok(aside.contains(b.card))
assert.equal(closed,0)
await render('A',false)
assert.equal(b.home.firstChild,b.card)
await render('A')
assert.equal(aside.contains(b.card),false)
assert.ok(dock.open(a))
width(900)
assert.equal(closed,1)
assert.equal(a.home.firstChild,a.card)
assert.equal(dock.open(a),false)
width(1520)
await render('A',false)
assert.ok(dock.open(a))
session='B'
await render('A')
assert.equal(a.home.firstChild,a.card)
assert.equal(aside.contains(a.card),false)
session='A'
assert.ok(dock.open(b))
stop!()
assert.equal(b.home.firstChild,b.card)
assert.equal(dock.available(),false)
assert.equal(disposed,1)
dock.dispose()
await act(async()=>root.unmount())
w.close()
console.log('Demo dock: optional host, session ownership, move, release, resize and disposal passed')

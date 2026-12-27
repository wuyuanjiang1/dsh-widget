import { useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import type { Host } from './tool-card.tsx'

// Optional rc.4 facilities. Older hosts and engines without atomic moves keep
// the normal preview and fullscreen path. Never reparent via appendChild:
// disconnecting a frame, even synchronously, discards its document and WebGL.
const kind='dsh-widget-preview'
const id='@wuyuan/dsh-widget/preview'
type Sidebar={
  mounted:{getSnapshot():string|undefined}
  openTab:(kind:string)=>void
}
type Tab={id:string;visible:boolean;actions:{close():void}}
type Services={
  sidebarRight?:Sidebar
  sidebarRightTabs?:{register:(spec:object)=>()=>void}
}
type Seat={session:string; target:HTMLElement; close:()=>void}
type Request={session:string; home:HTMLElement; card:HTMLElement; change:(docked:boolean)=>void}
type Moving=HTMLElement & {moveBefore:(el:Node,before:Node|null)=>void}
function move(target:HTMLElement,card:HTMLElement) {
  const parent=target as Moving
  parent.moveBefore(card,parent.firstChild)
}

export function createDemoDock(ctx:Host) {
  let sidebar:Sidebar|undefined
  let seat:Seat|undefined
  let current:Request|undefined
  let timer:number|undefined
  let disposed=false
  const listeners=new Set<()=>void>()
  const available=()=>!disposed && !!sidebar && window.innerWidth>=1024
  function update() {
    if (!available()) release(true)
    for (const listener of listeners) listener()
  }
  function release(close=false) {
    const old=current
    if (!old) return
    window.clearTimeout(timer)
    current=undefined
    if (old.home.isConnected && old.card.isConnected && old.card.parentNode!==old.home) {
      if (old.card.matches(':popover-open')) old.card.hidePopover()
      move(old.home,old.card)
    }
    old.change(false)
    if (close && seat?.session===old.session) {
      try { seat.close() } catch { /* Session may already have been released. */ }
    }
  }
  function place() {
    if (!current || !seat || seat.session!==current.session || !seat.target.isConnected) return
    if (!available() || sidebar?.mounted.getSnapshot()!==current.session ||
        !current.home.isConnected || !current.card.isConnected) return release()
    if (current.card.parentNode===seat.target) return
    window.clearTimeout(timer)
    try {
      move(seat.target,current.card)
      current.change(true)
    } catch { release(true) }
  }
  function Preview({sessionId,useTabInfo}:{sessionId:string;useTabInfo:()=>{tab:Tab}}) {
    const node=useRef<HTMLDivElement>(null)
    const {tab}=useTabInfo()
    useLayoutEffect(()=>{
      if (!tab.visible || !node.current) return
      const mounted={session:sessionId,target:node.current,close:()=>tab.actions.close()}
      seat=mounted
      place()
      return ()=>{
        if (seat!==mounted) return
        if (current?.card.parentNode===mounted.target) release()
        seat=undefined
      }
    },[tab.id,tab.visible,sessionId])
    return <div className="wtd-seat" style={{width:'100%',height:'100%',minHeight:0,overflow:'auto'}}>
      <style>{'.wtd-slot:empty{display:none}.wtd-slot:not(:empty)+p{display:none}'}</style>
      <div ref={node} className="wtd-slot" style={{height:'100%'}}/>
      <p style={{padding:16,fontSize:13}}>在演示的「更多操作」里选择「停靠到右侧」。</p>
    </div>
  }
  if (typeof HTMLElement!=='undefined' && typeof (HTMLElement.prototype as Moving).moveBefore==='function') {
    ctx.inject?.(['sidebarRight','sidebarRightTabs'],scope=>{
      const {sidebarRight:sr,sidebarRightTabs:registry}=scope as Host & Services
      if (!sr?.mounted?.getSnapshot || !sr.openTab || !registry?.register || disposed) return
      const unregister=registry.register({id,kind,keepMounted:true,title:()=> '演示预览'})
      scope.slots.inject('sidebar.right.pane.tab',()=>{
        if (disposed) return
        const off=scope.slots.register({name:'sidebar.right.pane.tab',key:id},Preview)
        sidebar=sr
        window.addEventListener('resize',update)
        update()
        return ()=>{
          window.removeEventListener('resize',update)
          sidebar=undefined
          update()
          off()
        }
      })
      return unregister
    })
  }
  return {
    available,
    subscribe(fn:()=>void) { listeners.add(fn);return ()=>{listeners.delete(fn)} },
    open(request:Request) {
      if (!available() || sidebar?.mounted.getSnapshot()!==request.session) return false
      release()
      current=request
      timer=window.setTimeout(()=>{ if (current===request) release() },3000)
      try { sidebar.openTab(kind);place();return true }
      catch { release();return false }
    },
    back(card:HTMLElement) { if (current?.card===card) release(true) },
    dispose(){
      disposed=true
      release(true)
      if (sidebar) window.removeEventListener('resize',update)
      listeners.clear()
    },
  }
}

export type DemoDock=ReturnType<typeof createDemoDock>
const never=()=>false
const noop=()=>()=>{}
export function useDemoDock(dock:DemoDock|undefined,session:string|undefined,card:RefObject<HTMLDivElement|null>,enabled:boolean) {
  const home=useRef<HTMLDivElement>(null)
  const [docked,change]=useState(false)
  const ready=useSyncExternalStore(dock?.subscribe??noop,dock?.available??never)
  useLayoutEffect(()=>{
    const el=card.current
    if (enabled && el && dock) return ()=>dock.back(el)
  },[dock,session,enabled])
  function toggle() {
    if (!dock || !home.current || !session || !card.current) return false
    if (docked) { dock.back(card.current);return true }
    return dock.open({session,home:home.current,card:card.current,change})
  }
  return {home,docked,canDock:ready && enabled && !!session,toggle}
}

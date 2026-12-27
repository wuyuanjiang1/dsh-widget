import React, { Component, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { marker, type Revision } from '../shared/revision.ts'
import { fingerprint, newToken, revisionSlot, selectionsFor, Selections, type Snapshot } from './selection-store.ts'
import { SelectionContext, type Selection } from './use-selection.ts'
import { StateBar } from './state-bar.tsx'
import type { SelectionSpec, Values } from './selection-spec.ts'

export type CardBinding = {
  sessionId:string
  id:string
  source:string
  appendToDraft?:(text:string)=>boolean
  update?:Revision
  updatable:boolean
  temporary?:boolean
}

type FrameProps={width?:number; binding:CardBinding; spec:SelectionSpec; children:ReactNode}
type ActiveProps=FrameProps & {store:Selections; address:string; saved:Snapshot}

function reloadTarget(session:string,ref:string) {
  const target=document.querySelector<HTMLElement>('[data-wt-current="'+fingerprint([session,ref])+'"]')
  target?.scrollIntoView?.({block:'center',behavior:'instant'})
  return !!target
}

// Only synchronous, validated declarative views enter the trial. No iframe,
// script, host action or storage provider is mounted while checking a proposal.
class Trial extends Component<{children:ReactNode; done:(ok:boolean)=>void}> {
  state={failed:false}
  el=React.createRef<HTMLDivElement>()
  static getDerivedStateFromError() { return {failed:true} }
  componentDidCatch() { this.props.done(false) }
  componentDidMount() {
    const node=this.el.current
    if (!node) return
    const confirm=()=>{
      if (!node.isConnected) return
      const content=node.querySelector('.wt-chart path.curve[d]:not([d=""]), .wt-search .wt-array button, .wt-hanoi svg[role="img"], .wt-pinout button[data-pin], .wt-flow button[data-station], .wtm .wtm-root')
      this.props.done(!!content && !node.querySelector('.wt-diag'))
    }
    const timeout=setTimeout(()=>this.props.done(false),3000)
    const run=typeof window.requestAnimationFrame==='function'
      ? window.requestAnimationFrame(confirm) : window.setTimeout(confirm,0)
    this.cancel=()=>{
      clearTimeout(timeout)
      if (typeof window.cancelAnimationFrame==='function') window.cancelAnimationFrame(run)
      else window.clearTimeout(run)
    }
  }
  cancel?:()=>void
  componentWillUnmount() { this.cancel?.() }
  render() { return this.state.failed ? null : <div ref={this.el} hidden data-wt-trial="" aria-hidden="true">{this.props.children}</div> }
}

// Each release writes one version. A keyboard burst or a non-pointer change is
// coalesced too. The latest uncommitted edit survives a row → tail handoff.
function LiveSelection({binding,spec,children,store,address,saved,width}:ActiveProps) {
  const [open,setOpen]=useState(false)
  const [notice,setNotice]=useState('')
  const [draft,setDraft]=useState('')
  const [conflict,setConflict]=useState<Values|null>(null)
  const [display,setDisplay]=useState(()=>spec.restore(saved.values))
  const showLive=useRef(false)
  useLayoutEffect(()=>{showLive.current=open},[open])
  const [epoch,setEpoch]=useState(0)
  const live=useRef({saved,values:display,dirty:false,dragging:false,owner:Symbol(),timer:undefined as ReturnType<typeof setTimeout>|undefined})
  const state=live.current
  const active=useRef(true)
  const unwatch=useRef<(()=>void)|undefined>(undefined)
  const pause=useRef<(()=>void)|undefined>(undefined)
  const lastDraft=useRef(-Infinity)
  const session=binding.sessionId
  const cancel=()=>{
    unwatch.current?.()
    state.dragging=false
    clearTimeout(state.timer)
    store.busy(address,state.owner,false)
    state.dirty=false
  }
  const flush=()=>{
    const changed=state.dirty
    cancel()
    if (!changed) return state.saved
    const current=store.save(address,state.saved,state.values)
    if (current) state.saved=current
    else if (active.current) setConflict(state.values)
    return current
  }
  // Long conversations can contain hundreds of cards. Only an edit in
  // progress needs document-level listeners, and the last release removes them.
  const watch=()=>{
    if (unwatch.current) return
    const release=()=>{if (state.dragging) flush()}
    const finish=()=>{flush()}
    const visibility=()=>{if(document.hidden) finish()}
    window.addEventListener('pointerup',release,true)
    window.addEventListener('pointercancel',release,true)
    window.addEventListener('blur',finish)
    window.addEventListener('pagehide',finish)
    document.addEventListener('visibilitychange',visibility)
    unwatch.current=()=>{
      window.removeEventListener('pointerup',release,true)
      window.removeEventListener('pointercancel',release,true)
      window.removeEventListener('blur',finish)
      window.removeEventListener('pagehide',finish)
      document.removeEventListener('visibilitychange',visibility)
      unwatch.current=undefined
    }
  }
  const port=useMemo<Selection>(()=>({
    initial:state.values,
    baseline:display.baseline,
    onShare(callback) {
      pause.current=callback
      return ()=>{if (pause.current===callback) pause.current=undefined}
    },
    preview(name,value) {
      state.values={...state.values,[name]:value}
      if (showLive.current) setDisplay(state.values)
    },
    change(name,value) {
      if (!store.busy(address,state.owner,true)) {
        setEpoch(n=>n+1)
        setNotice('请先完成另一处的操作。')
        return
      }
      state.values={...state.values,[name]:value}
      if (showLive.current) setDisplay(state.values)
      state.dirty=true
      watch()
      setNotice('')
      setConflict(null)
      setDraft('')
      clearTimeout(state.timer)
      if (!state.dragging) state.timer=setTimeout(flush,200)
    },
  }),[epoch,display.baseline])
  useLayoutEffect(()=>{
    if (state.saved===saved) return
    // A second surface changed this card. Remount the controls only for
    // external writes, clears and undo, never for our own slider saves.
    if (state.dirty) setConflict(state.values)
    cancel()
    state.saved=saved
    state.values=spec.restore(saved.values)
    setDisplay(state.values)
    setDraft('')
    setNotice('')
    setEpoch(n=>n+1)
  },[saved])
  useLayoutEffect(()=>{
    active.current=true
    return ()=>{active.current=false;flush()}
  },[])
  const describe=(values:Values)=>'「'+spec.title+'」'+spec.describe(values)
  function toggle() {
    flush()
    setDisplay(state.values)
    setOpen(!open)
    setDraft('')
    setNotice('')
  }
  function ask() {
    if (performance.now()-lastDraft.current<500 && notice.startsWith('已加入')) return
    pause.current?.()
    const current=flush()
    if (!current) {setNotice('状态已变化，请重新查看。');return}
    const reading=describe(state.values)
    let text=reading
    if (binding.updatable && !binding.temporary) {
      const token=newToken()
      const grant=store.share(address,current,binding.id,token)
      if (!grant) {setNotice('状态已变化，请重新查看。');return}
      state.saved=grant
      text=reading+'\n'+marker(binding.id,{baseVersion:grant.version,token})+'\n'
    }
    setDisplay(state.values)
    if (binding.appendToDraft?.(text)) {
      lastDraft.current=performance.now()
      setNotice('已加入输入框，写下问题后发送。')
      setDraft('')
    } else {
      setOpen(true)
      setNotice('本次无法写入输入框，请复制下面的内容再追问。')
      setDraft(text)
    }
  }
  const changed=saved.version>1 || !!saved.token
  const pinned=state.values.baseline!==undefined
  function compare() {
    if (!spec.capture || conflict) return
    const next=pinned?undefined:spec.capture(state.values)
    if (!pinned && next===undefined) return
    port.change('baseline',next)
    flush()
  }
  return <div className="wt-selection" style={width ? {maxWidth:width} : undefined} data-wt-current={binding.temporary?undefined:fingerprint([session,address])}>
    <div className="wt-content" onPointerDownCapture={e=>{
      if ((e.target as Element).closest('input[type="range"],svg[role="slider"]')) {
        clearTimeout(state.timer)
        state.dragging=true
        watch()
      }
    }}>
      <SelectionContext.Provider key={epoch} value={port}>{children}</SelectionContext.Provider>
    </div>
    <div className="wt-footer">
      <StateBar open={open} toggle={toggle} ask={ask}>
        {saved.previous && <button type="button" onClick={()=>{
          cancel()
          if (store.undo(address,state.saved)) window.requestAnimationFrame?.(()=>reloadTarget(session,address))
          else setNotice('未能撤销，请检查本地存储或稍后再试。')
        }}>撤销更新</button>}
      </StateBar>
      {conflict && <div className="wt-state-info" role="status">
        这张图已在别处更改。刚才未保存的读数为 {describe(conflict)}
        <div className="wt-state-bar">
          <button type="button" onClick={()=>{
            if (store.save(address,state.saved,conflict)) setConflict(null)
          }}>采用刚才的读数</button>
          <button type="button" onClick={()=>setConflict(null)}>保留当前图</button>
        </div>
      </div>}
      {open && <div className="wt-state-info">
        <div className="wt-state-readings" data-reserve={spec.reserve && spec.reserve+(pinned?spec.pinnedReserve??'':'')}>
          <span>{spec.describe(state.dirty?state.values:state.saved===saved ? state.values : display)}</span>
        </div>
        <div className="wt-state-bar">
          <span>{binding.temporary?'临时读数，重新打开会清零':store.persistent(address)?'仅保存在本机会话':'仅在当前窗口保留'}</span>
          {spec.capture && <button type="button" className="wt-baseline" disabled={!!conflict}
            title={pinned?'恢复默认参考曲线':'锁定当前参数，继续拖动滑块比较两次结果'}
            onClick={compare}>{pinned?'清除对照':'设为对照'}</button>}
          {!binding.temporary && <button type="button" className="wt-clear" disabled={!changed && !state.dirty} onClick={()=>{
            cancel()
            const wasInitial=state.saved.version===1
            if (store.clear(address,state.saved)) {
              if (wasInitial) {state.values=spec.restore({});setDisplay(state.values);setEpoch(n=>n+1)}
              setDraft('');setConflict(null);setNotice('已清空，恢复最初的图。')
            } else setNotice('未能清空，请检查本地存储或稍后再试。')
          }}>清空本图记录</button>}
        </div>
        {draft && <><div className="wt-state-copy" tabIndex={0}>{draft}</div>
          <button type="button" onClick={async()=>{
            try {await navigator.clipboard.writeText(draft);setNotice('已复制，可粘贴到输入框。')}
            catch {setNotice('请选中上面的内容手动复制。')}
          }}>复制内容</button></>}
      </div>}
      {notice && <div className="wt-state-notice" role="status">{notice}</div>}
      {!binding.temporary && !store.persistent(address) && changed &&
        <div className="wt-state-notice" role="status">无法写入本地存储。此窗口仍可操作，重开后可能恢复旧值。</div>}
    </div>
  </div>
}

export function SelectionFrame({binding,spec,children,width}:FrameProps) {
  const {sessionId,id,source,update}=binding
  const slot=revisionSlot(source,id,update)
  const store=useMemo(()=>binding.temporary?new Selections(null):selectionsFor(sessionId),[sessionId,binding.temporary])
  const base=useMemo(()=>fingerprint([source,id]),[source,id])
  const address=useSyncExternalStore(store.subscribe,()=>update ? store.locate(id,update,slot) : base)
  const saved=useSyncExternalStore(store.subscribe,()=>store.get(address))
  const editing=useSyncExternalStore(store.subscribe,()=>!!update && store.isEditing(address))
  const [failure,setFailure]=useState('')
  const [missing,setMissing]=useState(false)
  if (saved.slot===slot) {
    return <LiveSelection key={JSON.stringify([sessionId,address,slot])} {...{spec,binding,store,saved,address,width}}>{children}</LiveSelection>
  }
  if (update && !failure && store.matches(address,update,id)) {
    if (editing) return <small role="status">正在调整原图，松手后检查更新。</small>
    return <Trial done={ok=>{
      if (store.isEditing(address)) return
      if (ok && store.accept(address,update,id,slot,spec.inherit?.(saved.values))) return
      store.decline(address,update,id)
      setFailure(ok?'状态已变化或未能保存，原图已保留。':'预览未通过，原图已保留。')
    }}>{children}</Trial>
  }
  const previous=!update || saved.previous?.slot===slot
  return <div className="wt-state-bar wt-state-history">
    <span role="status">{previous ? '此图已更新' : failure || '引用已过期或已撤销，未覆盖当前图。'}</span>
    {address && (missing ? (!update || saved.previous?.slot===slot) && <button type="button" onClick={()=>{
      if (saved.previous?.slot===slot) store.undo(address,saved)
      else store.clear(address,saved)
    }}>{saved.previous?.slot===slot?'恢复此版和原读数':'清空本图记录并恢复原图'}</button>
      : <button type="button" onClick={()=>setMissing(!reloadTarget(sessionId,address))}>查看当前图</button>)}
  </div>
}

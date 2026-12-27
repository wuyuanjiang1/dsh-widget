import {useLayoutEffect, useRef, useState, type RefObject} from 'react'
import {StateBar} from './state-bar.tsx'
import {demoDraft, readSnapshot} from './demo-snapshot.ts'

type Props={
  frame:RefObject<HTMLIFrameElement|null>
  title:string
  appendToDraft?:(text:string)=>boolean
  hidden?:boolean
}
type Snapshot=NonNullable<ReturnType<typeof readSnapshot>>

// A displayed snapshot is a promise to the reader. Sharing it must not sample
// the iframe a second time, even if the animation has advanced since opening.
export function DemoState({frame,title,appendToDraft,hidden}:Props) {
  const [open,setOpen]=useState(false)
  const [busy,setBusy]=useState(false)
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null)
  const [copy,setCopy]=useState('')
  const [notice,setNotice]=useState('')
  const lastAsk=useRef<{at:number;text:string}|null>(null)
  const pending=useRef<(()=>void)|null>(null)

  // Never transfer a snapshot or a pending draft between session generations.
  useLayoutEffect(()=>{
    setOpen(false)
    setBusy(false)
    setSnapshot(null)
    setCopy('')
    setNotice('')
    lastAsk.current=null
    return ()=>pending.current?.()
  },[appendToDraft,title])
  useLayoutEffect(()=>{
    if (!hidden) return
    pending.current?.()
    setBusy(false)
    if (!snapshot) setOpen(false)
  },[hidden,snapshot])

  function share(value:Snapshot) {
    const text=demoDraft(title,value.reading)+(value.partial && value.reading?'（仅读取到部分参数）':'')
    const previous=lastAsk.current
    if (previous && previous.text===text && performance.now()-previous.at<500) return
    setSnapshot(value)
    if (appendToDraft?.(text)) {
      lastAsk.current={at:performance.now(),text}
      setNotice(!value.reading?'没有可读取的参数。已将演示说明加入输入框。':
        value.partial?'已将可读取的部分参数加入输入框，请核对后发送。':'已加入输入框，写下问题后发送。')
      setCopy('')
    } else {
      setOpen(true)
      setCopy(text)
      setNotice('请复制上面的内容到输入框再追问。')
    }
  }

  function capture(ask:boolean) {
    const target=frame.current
    if (hidden || pending.current) return
    if (ask && lastAsk.current && performance.now()-lastAsk.current.at<500) return
    setNotice('')
    setCopy('')
    if (!target?.contentWindow || !target.isConnected || typeof MessageChannel==='undefined') {
      setNotice('当前环境无法读取演示状态。')
      return
    }
    const channel=new MessageChannel()
    setBusy(true)
    function cancel() {
      clearTimeout(timer)
      channel.port1.close()
      pending.current=null
    }
    function finish(value:Snapshot|null) {
      if (pending.current!==cancel) return
      cancel()
      setBusy(false)
      if (!value || frame.current!==target || !target?.isConnected) {
        setNotice(open && snapshot?'刷新失败，仍显示上次的读数。':'暂时读不到演示状态，请等预览就绪后再试。')
        return
      }
      if (ask) share(value)
      else setSnapshot(value)
    }
    const timer=setTimeout(()=>finish(null),1200)
    pending.current=cancel
    channel.port1.onmessage=event=>finish(readSnapshot(event.data))
    channel.port1.onmessageerror=()=>finish(null)
    try {
      target.contentWindow.postMessage({type:'widget:snapshot'},'*',[channel.port2])
    } catch { channel.port2.close(); finish(null) }
  }

  function toggle() {
    pending.current?.()
    setBusy(false)
    setNotice('')
    setCopy('')
    setSnapshot(null)
    if (!open) capture(false)
    setOpen(!open)
  }

  if (hidden) return null
  const locked=open ? snapshot : null
  const label=locked ? locked.reading?'用这组读数追问':'不带读数追问' : undefined
  return <>
    <StateBar open={open} toggle={toggle} ask={()=>locked?share(locked):capture(true)}
      busy={busy || (open && !locked)} askLabel={label}/>
    {open && <div className="wt-state-info">
      {copy ? <div className="wt-state-copy" tabIndex={0}>{copy}</div> :
        <div>{busy?'正在读取…':locked?.reading?'已固定读数 · '+locked.reading:locked?'没有可读取的参数':'尚未读取到状态'}</div>}
      {locked?.partial && !copy && <div className="wt-note">仅读取到部分参数，请核对后追问。</div>}
      <button type="button" disabled={busy} onClick={()=>capture(false)}>刷新读数</button>
    </div>}
    {notice && <div className="wt-state-notice" role="status">{notice}</div>}
  </>
}

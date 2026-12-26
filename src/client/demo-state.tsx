import React, {useLayoutEffect, useRef, useState, type RefObject} from 'react'
import { StateBar } from './state-bar.tsx'
import { demoDraft, demoReading } from './demo-snapshot.ts'

type Props={frame:RefObject<HTMLIFrameElement|null>; title:string; appendToDraft?:(text:string)=>boolean}

export function DemoState({frame,title,appendToDraft}:Props) {
  const [open,setOpen]=useState(false)
  const [busy,setBusy]=useState(false)
  const [reading,setReading]=useState('')
  const [copy,setCopy]=useState('')
  const [notice,setNotice]=useState('')
  const lastAsk=useRef(-Infinity)
  const pending=useRef<(()=>void)|null>(null)
  // Slot injections are bound to a session generation. A new binding with the
  // same session ID must not inherit pending reads or a manual-copy draft.
  useLayoutEffect(()=>{
    setBusy(false)
    setOpen(false)
    setReading('')
    setCopy('')
    setNotice('')
    lastAsk.current=-Infinity
    return ()=>pending.current?.()
  },[appendToDraft,title])

  function capture(ask:boolean) {
    const target=frame.current
    if (!target?.contentWindow || pending.current || (ask && performance.now()-lastAsk.current<500)) return
    setNotice('')
    setCopy('')
    setBusy(true)
    if (typeof MessageChannel==='undefined') {
      setBusy(false)
      setNotice('当前环境无法读取演示状态。')
      return
    }
    const channel=new MessageChannel()
    function cancel() {
      clearTimeout(timer)
      channel.port1.close()
      pending.current=null
    }
    function finish(value:string|null) {
      if (pending.current!==cancel) return
      cancel()
      setBusy(false)
      if (value===null || frame.current!==target || !target?.isConnected) {
        setReading('')
        setNotice('暂时读不到演示状态，请等预览就绪后再试。')
        return
      }
      setReading(value)
      if (!ask) return
      const text=demoDraft(title,value)
      if (appendToDraft?.(text)) {
        lastAsk.current=performance.now()
        setNotice('已加入输入框，写下问题后发送。')
      } else {
        setOpen(true)
        setCopy(text)
        setNotice('请复制上面的内容到输入框再追问。')
      }
    }
    const timer=setTimeout(()=>finish(null),1200)
    pending.current=cancel
    channel.port1.onmessage=event=>finish(demoReading(event.data))
    try {
      target.contentWindow.postMessage({type:'widget:snapshot'},'*',[channel.port2])
    } catch { finish(null) }
  }

  function toggle() {
    if (!open) capture(false)
    else {
      pending.current?.()
      setBusy(false)
      setNotice('')
      setCopy('')
    }
    setOpen(!open)
  }

  return <>
    <StateBar open={open} toggle={toggle} ask={()=>capture(true)} busy={busy}/>
    {open && <div className="wt-state-info">
      {copy ? <div className="wt-state-copy" tabIndex={0}>{copy}</div> :
        <div>{busy ? '正在读取…' : reading ? '点击时的读数 · '+reading : '没有可读取的参数'}</div>}
      <button type="button" disabled={busy} onClick={()=>capture(false)}>刷新读数</button>
    </div>}
    {notice && <div className="wt-state-notice" role="status">{notice}</div>}
  </>
}

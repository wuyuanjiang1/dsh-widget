import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

declare const __WIDGET_THREE__: string

export type Fence = {
  code: string
  lang: string
  streaming: boolean
  meta?: string
  children: ReactNode
}

const policy = [
  "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'",
  "img-src data: blob:", "media-src data: blob:", "font-src data:", "connect-src 'none'",
  "worker-src 'none'", "frame-src 'none'", "object-src 'none'", "form-action 'none'", "base-uri 'none'",
].join('; ')

// The frame owns its error message. There is deliberately no postMessage command channel.
const bootstrap = `
(() => {
  // Only send a size. A height-only viewport change is the host applying our last report.
  addEventListener('load', () => {
    let lastWidth = -1, lastViewport = -1, lastContent = -1, pending = false
    const measure = () => {
      pending = false
      const sameWidth = lastWidth === innerWidth
      const heightOnly = sameWidth && lastViewport !== innerHeight
      lastWidth = innerWidth
      lastViewport = innerHeight
      if (!innerWidth || !innerHeight) return
      const body = document.body
      const rect = body.getBoundingClientRect()
      const bottom = rect.bottom + scrollY + (parseFloat(getComputedStyle(body).marginBottom) || 0)
      const height = Math.ceil(Math.max(bottom, rect.top + scrollY + body.scrollHeight))
      const unchanged = sameWidth && height === lastContent
      lastContent = height
      if (heightOnly || unchanged) return
      if (height > 0 && (height > innerHeight || height < innerHeight - 3))
        parent.postMessage({type:'widget:height',height}, '*')
    }
    function schedule() {
      if (pending) return
      pending = true
      requestAnimationFrame(measure)
    }
    schedule()
    addEventListener('resize', schedule)
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(schedule)
      observer.observe(document.body)
      for (const part of document.body.children) observer.observe(part)
    }
  })
  let reported = false
  function report(message) {
    if (reported) return
    reported = true
    const box = document.createElement('div')
    box.setAttribute('role','alert')
    box.style.cssText='position:fixed;bottom:8px;left:8px;right:8px;background:#fff1ed;color:#a32618;font:13px/1.5 system-ui;padding:12px;border-radius:10px;overflow-wrap:anywhere;z-index:2147483647'
    box.textContent='演示运行出错 · '+String(message).slice(0,220)
    document.documentElement.appendChild(box)
  }
  addEventListener('error', e => {
    // Chromium defers ResizeObserver deliveries to the next frame during layout.
    if (!e.error && e.message === 'ResizeObserver loop completed with undelivered notifications.') return
    report(e.message)
  })
  addEventListener('unhandledrejection', e => report(e.reason), {once:true})
})()
`

export function demoDocument(code: string, three: boolean) {
  const library = three ? '<script>' + __WIDGET_THREE__.replace(/<\/script/gi, '<\\/script') + '</script>' : ''
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root { color-scheme:light dark; --ink:light-dark(#202020,#eee); --muted:light-dark(#686868,#aaa); --line:light-dark(#e6e6e6,#444); --surface:light-dark(#f7f7f7,#303030); --accent:light-dark(#087f68,#53ccb1) }
* { box-sizing:border-box }
body { margin:0; display:flow-root; overflow-wrap:anywhere; color:var(--ink); font:14px/1.5 system-ui,sans-serif; font-variant-numeric:tabular-nums }
button,select,input { font:inherit; accent-color:var(--ink) }
button,select { background:transparent; color:inherit; border:1px solid var(--line); border-radius:20px; padding:6px 14px; cursor:pointer }
button:hover { background:var(--surface) }
canvas,svg { display:block; max-width:100% }
</style><script>${bootstrap}</script>${library}</head>${code}`
}

const icons = {
  play: 'M6 4L19 12 6 20Z', stop: 'M5 5H19V19H5Z',
  restart: 'M4 10A8 8 0 1 1 5 17M4 4V10H10',
  copy: 'M9 9H20V20H9ZM15 6V4H4V15H6', done: 'M4 12L10 18L20 6',
  full: 'M4 10V4H10M14 4H20V10M20 14V20H14M10 20H4V14',
  small: 'M10 4V10H4M20 10H14V4M14 20V14H20M4 14H10V20',
  code: 'M7 7L2 12L7 17M17 7L22 12L17 17M14 4L10 20',
  cube: 'M12 2L21 7V17L12 22L3 17V7ZM3 7L12 12L21 7M12 12V22',
}
function Icon({name}: {name: keyof typeof icons}) {
  return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round"><path d={icons[name]}/></svg>
}

const styles = `
.wtd { --line:var(--dsw-alias-border-l2,#ddd); --ink:var(--dsw-alias-label-primary,#202020); --dim:var(--dsw-alias-label-secondary,#686868); --paper:var(--dsw-alias-bg-layer-1,#fff); --wash:color-mix(in srgb,var(--ink) 5%,var(--paper)); color:var(--ink); background:var(--paper); border:1px solid var(--line); border-radius:16px; overflow:hidden; margin:14px 0; font:13px/1.5 system-ui,sans-serif; width:100%; box-sizing:border-box; container-type:inline-size }
.wtd:popover-open { margin:auto; width:min(1200px,96vw); max-height:94dvh; padding:0; box-shadow:0 18px 80px #0002 }
.wtd::backdrop { background:#0006 }
.wtd .wtd-bar,.wtd .wtd-group,.wtd button,.wtd .wtd-name { display:flex; align-items:center; gap:6px }
.wtd .wtd-bar { padding:9px 12px; border-bottom:1px solid var(--line); flex-wrap:wrap }
.wtd .wtd-name { flex:1; min-width:50px; padding-left:3px; font-weight:550 }
.wtd .wtd-name span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.wtd .wtd-group { background:var(--wash); padding:3px; border-radius:10px; gap:0 }
.wtd button { background:transparent; color:var(--dim); border:0; border-radius:8px; font:inherit; cursor:pointer; padding:6px; min-height:28px; justify-content:center }
.wtd button:hover { color:var(--ink); background:var(--wash) }
.wtd .wtd-group button { padding:3px 11px }
.wtd button[aria-pressed=true] { color:var(--ink); background:var(--paper); box-shadow:0 1px 3px #0002 }
.wtd button.wtd-run { background:var(--ink); color:var(--paper); border-radius:24px; padding:8px 17px; font-size:14px; font-weight:500 }
.wtd .wtd-start { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; padding:42px 18px; color:var(--dim); text-align:center }
.wtd .wtd-start small { font-size:12px }
.wtd pre.wtd-code,.wtd iframe { display:block; width:100%; height:var(--demo-h,clamp(340px,68cqw,520px)); margin:0; border:0; box-sizing:border-box }
.wtd pre.wtd-code { max-height:72dvh; background:var(--wash); padding:16px; overflow:auto; font:12px/1.65 ui-monospace,monospace; white-space:pre; color:var(--ink) }
.wtd:popover-open iframe,.wtd:popover-open pre.wtd-code { height:calc(90dvh - 64px); max-height:none }
.wtd [hidden] { display:none!important }
@container (max-width:400px) { .wtd .wtd-bar {gap:2px;padding:8px} .wtd .wtd-name span {display:none} .wtd .wtd-name {min-width:18px} .wtd .wtd-group button {padding:3px 7px} }
`

function Demo({code, three, enabled, title}: {code:string; three:boolean; enabled:boolean; title:string}) {
  const shell = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const [source, setSource] = useState(false)
  const [run, setRun] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [copied, setCopied] = useState('')
  const doc = useMemo(() => run ? demoDocument(code, three) : '', [code, three, run])
  useEffect(() => {
    const el = shell.current!
    // React does not subscribe to toggle on an ordinary div with a dynamic popover.
    function syncSize() {
      const open = el.matches(':popover-open')
      if (!open) el.removeAttribute('popover')
      setExpanded(open)
    }
    function measure(event: MessageEvent) {
      const target = frame.current
      if (!target || event.source !== target.contentWindow || event.origin !== 'null' ||
          event.data?.type !== 'widget:height' || el.matches(':popover-open')) return
      const height = event.data.height
      if (Number.isFinite(height) && height > 0) target.style.setProperty('--demo-h', Math.max(140, Math.min(1600, Math.ceil(height))) + 'px')
    }
    el.addEventListener('toggle', syncSize)
    window.addEventListener('message', measure)
    return () => {
      el.removeEventListener('toggle', syncSize)
      window.removeEventListener('message', measure)
    }
  }, [])
  async function copy() {
    try { await navigator.clipboard.writeText(code); setCopied('已复制') }
    catch { setCopied('复制失败，请在代码中手动复制'); setSource(true) }
    setTimeout(() => setCopied(''), 2400)
  }
  function toggleSize() {
    const el = shell.current!
    if (el.matches(':popover-open')) el.hidePopover()
    else {
      el.popover = 'auto'
      el.showPopover()
    }
  }
  return <div className="wtd" ref={shell}>
    <style>{styles}</style>
    <div className="wtd-bar">
      <div className="wtd-name" title={title}><Icon name={three?'cube':'code'}/><span>{title}</span></div>
      <div className="wtd-group">
        <button type="button" aria-pressed={!source} onClick={()=>setSource(false)}>预览</button>
        <button type="button" aria-pressed={source} onClick={()=>setSource(true)}>代码</button>
      </div>
      {run>0 && <><button type="button" title="重新运行" aria-label="重新运行" onClick={()=>{setRun(run+1);setSource(false)}}><Icon name="restart"/></button>
      <button type="button" title="停止" aria-label="停止" onClick={()=>setRun(0)}><Icon name="stop"/></button></>}
      <button type="button" title="复制代码" aria-label="复制代码" onClick={copy}><Icon name={copied==='已复制'?'done':'copy'}/></button>
      <button type="button" title={expanded?'收起':'放大'} aria-label={expanded?'收起':'放大'} onClick={toggleSize}><Icon name={expanded?'small':'full'}/></button>
    </div>
    {copied && <div role="status" style={{padding:'5px 16px'}}>{copied}</div>}
    {source && <pre className="wtd-code" tabIndex={0}>{code}</pre>}
    <div hidden={source}>
      {run>0 ? <iframe ref={frame} key={run} sandbox="allow-scripts" referrerPolicy="no-referrer" title={title} srcDoc={doc}
        allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'"/> :
        <div className="wtd-start">{enabled ?
          <><button className="wtd-run" type="button" onClick={()=>setRun(1)}><Icon name="play"/>运行演示</button>
          <small>{three?'Three.js · 在隔离窗口中运行':'HTML · 在隔离窗口中运行'}</small></> :
          <span>开启 DSH 的代码工作工具后可运行演示，当前可查看和复制代码。</span>}</div>}
    </div>
  </div>
}

export function DemoFence({code,lang,streaming,children,meta,useInteractivePreview}: Fence & {
  useInteractivePreview: (selector:(value:boolean)=>boolean)=>boolean
}) {
  const enabled = useInteractivePreview(value=>value)
  if (streaming || !code.trim() || code.length>128000) return children
  const three = lang==='widget-3d'
  const title = meta?.trim().slice(0,48) || (three ? '3D 交互演示' : 'HTML 交互演示')
  return <Demo key={String(enabled)+lang+code} {...{code,three,enabled,title}}/>
}

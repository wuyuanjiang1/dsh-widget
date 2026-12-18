import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { playback } from './demo-playback.ts'
import { parseScene } from '../shared/scene.ts'

declare const __WIDGET_THREE__: string
declare const __WIDGET_SCENE__: string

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

// The frame reports its height and displays its own errors.
const bootstrap = `
(() => {
  // Only send a size. A height-only viewport change is the host applying our last report.
  addEventListener('load', () => {
    let lastWidth = -1, lastViewport = -1, lastContent = -1, pending = false
    let expanded = false, stage = null
    // Earlier custom scenes used #stage or .stage with a fixed height cap.
    // Only stretch a dedicated drawing area, never an arbitrary page or grid.
    function drawingArea() {
      const explicit = document.querySelectorAll('[data-widget-stage]')
      if (explicit.length) return explicit.length === 1 ? explicit[0] : null
      const canvases = document.querySelectorAll('canvas')
      if (canvases.length !== 1) return null
      const area = canvases[0].parentElement
      return area.matches('.d3-stage, #stage, .stage') && !area.querySelector('button,input,select') ? area : null
    }
    addEventListener('message', event => {
      if (event.source !== parent || event.data?.type !== 'widget:visibility') return
      const open = event.data.expanded === true
      if (expanded === open) return
      expanded = open
      if (stage) {
        stage.removeAttribute('data-wtd-fit')
        stage.style.removeProperty('--wtd-stage-height')
      }
      stage = open ? drawingArea() : null
      lastWidth = -1
      schedule()
    })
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
      if (stage?.isConnected && stage.offsetHeight) {
        // Reserve the actual height of captions, padding and wrapped controls.
        // The scene's own ResizeObserver updates the renderer and projection.
        const reserved = Math.max(0, Math.ceil(bottom - stage.getBoundingClientRect().height))
        const available = Math.max(160, innerHeight - reserved)
        if (Math.abs(available - stage.offsetHeight) > 1 && stage.style.getPropertyValue('--wtd-stage-height') !== available + 'px') {
          stage.style.setProperty('--wtd-stage-height', available + 'px')
          stage.setAttribute('data-wtd-fit', '')
        }
        return
      }
      const height = Math.ceil(Math.max(bottom, rect.top + scrollY + body.scrollHeight))
      const unchanged = sameWidth && height === lastContent
      lastContent = height
      if (heightOnly || unchanged) return
      if (height > 0 && (expanded || height > innerHeight || height < innerHeight - 3))
        parent.postMessage({type:'widget:height',height,expanded}, '*')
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
  const scene = three ? parseScene(code) : null
  const script = (src:string) => '<script>' + src.replace(/<\/script/gi, '<\\/script') + '</script>'
  // JSON is data, including labels and diagnostics containing HTML delimiters.
  const data = (v:unknown) => JSON.stringify(v).replace(/</g,'\\u003c')
  let library = ''
  if (scene && !scene.ok) {
    code = '<body><div role="alert" style="padding:16px"></div>' +
      script('document.querySelector("[role=alert]").textContent='+data('三维场景格式错误 · '+scene.error))
  } else if (three) {
    library = script(__WIDGET_THREE__)
    if (scene || code.includes('DSH3D')) library += script(__WIDGET_SCENE__)
    if (scene) code = '<body>' + script('DSH3D.render('+data(scene.scene)+')')
  }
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
[data-wtd-fit] { height:var(--wtd-stage-height) !important; max-height:none !important }
</style><script>${playback}</script><script>${bootstrap}</script>${library}</head>${code}`
}

const icons = {
  stop: 'M5 5H19V19H5Z',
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
.wtd:popover-open { display:flex; flex-direction:column; margin:auto; width:min(1200px,96vw); max-height:90dvh; padding:0; box-shadow:0 18px 80px #0002 }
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
.wtd .wtd-status { padding:28px 18px; color:var(--dim); text-align:center }
.wtd pre.wtd-code,.wtd iframe,.wtd .wtd-pending { display:block; width:100%; height:var(--demo-h,clamp(340px,68cqw,520px)); margin:0; border:0; box-sizing:border-box }
.wtd pre.wtd-code { max-height:72dvh; background:var(--wash); padding:16px; overflow:auto; font:12px/1.65 ui-monospace,monospace; white-space:pre; color:var(--ink) }
.wtd:popover-open .wtd-bar { flex:none }
.wtd:popover-open .wtd-preview { display:flex; min-height:0; flex-direction:column }
.wtd:popover-open iframe,.wtd:popover-open pre.wtd-code { height:90dvh; min-height:0; max-height:none }
.wtd:popover-open iframe { height:var(--expanded-h,90dvh) }
/* display:none would discard the child document's CSS animation timelines. */
.wtd:not(:popover-open) { position:relative }
.wtd .wtd-preview[aria-hidden=true] { position:absolute; inset:0; visibility:hidden; pointer-events:none }
@container (max-width:400px) { .wtd .wtd-bar {gap:2px;padding:8px} .wtd .wtd-name span {display:none} .wtd .wtd-name {min-width:18px} .wtd .wtd-group button {padding:3px 7px} }
`

function Demo({code, three, enabled, title}: {code:string; three:boolean; enabled:boolean; title:string}) {
  const shell = useRef<HTMLDivElement>(null)
  const preview = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const visible = useRef(false)
  const [source, setSource] = useState(false)
  // null waits for first visibility. Zero is an explicit stop, never an auto-start.
  const [run, setRun] = useState<number | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [copied, setCopied] = useState('')
  const running = enabled && run !== null && run > 0
  const stopped = run === 0
  const doc = useMemo(() => running ? demoDocument(code, three) : '', [code, three, running])
  function syncPlayback() {
    // A sandboxed srcdoc has an opaque origin. Only send presentation flags.
    frame.current?.contentWindow?.postMessage({
      type:'widget:visibility', visible:visible.current, expanded:shell.current?.matches(':popover-open') ?? false,
    }, '*')
  }
  useEffect(() => {
    if (!enabled || stopped) return
    const el = preview.current!
    let disposed = false
    let inView = typeof IntersectionObserver === 'undefined'
    const update = () => {
      if (disposed) return
      const active = inView && !source && !document.hidden && el.isConnected
      if (visible.current === active) return
      visible.current = active
      if (active && !frame.current) setRun(prev => prev ?? 1)
      syncPlayback()
    }
    const observer = inView || source ? null : new IntersectionObserver(entries => {
      const last = entries[entries.length - 1]!
      // Edge contact alone can count as intersecting with zero visible pixels.
      inView = last.isIntersecting && last.intersectionRatio > 0
      update()
    }, { threshold: [0, 0.000001] })
    observer?.observe(el)
    document.addEventListener('visibilitychange', update)
    update()
    return () => {
      disposed = true
      observer?.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [enabled, source, stopped])
  useEffect(() => {
    const el = shell.current!
    // React does not subscribe to toggle on an ordinary div with a dynamic popover.
    function syncSize() {
      const open = el.matches(':popover-open')
      if (!open) el.removeAttribute('popover')
      frame.current?.style.removeProperty('--expanded-h')
      setExpanded(open)
      syncPlayback()
    }
    function measure(event: MessageEvent) {
      const target = frame.current
      if (!target || event.source !== target.contentWindow || event.origin !== 'null' ||
          event.data?.type !== 'widget:height') return
      const open = el.matches(':popover-open')
      if (open !== (event.data.expanded === true)) return
      const height = event.data.height
      if (!Number.isFinite(height) || height <= 0) return
      target.style.setProperty(open ? '--expanded-h' : '--demo-h', Math.max(140, Math.min(1600, Math.ceil(height))) + 'px')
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
      {enabled && run !== null && <button type="button" title="重新运行" aria-label="重新运行" onClick={()=>{setRun(run+1);setSource(false)}}><Icon name="restart"/></button>}
      {running && <button type="button" title="停止" aria-label="停止" onClick={()=>setRun(0)}><Icon name="stop"/></button>}
      <button type="button" title="复制代码" aria-label="复制代码" onClick={copy}><Icon name={copied==='已复制'?'done':'copy'}/></button>
      <button type="button" title={expanded?'收起':'放大'} aria-label={expanded?'收起':'放大'} onClick={toggleSize}><Icon name={expanded?'small':'full'}/></button>
    </div>
    {copied && <div role="status" style={{padding:'5px 16px'}}>{copied}</div>}
    {source && <pre className="wtd-code" tabIndex={0}>{code}</pre>}
    <div ref={preview} className="wtd-preview" aria-hidden={source} inert={source}>
      {running ? <iframe ref={frame} key={run} onLoad={syncPlayback} sandbox="allow-scripts" referrerPolicy="no-referrer" title={title} srcDoc={doc}
        allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'"/> :
        !enabled ? <div className="wtd-status">开启 DSH 的代码工作工具后会自动预览，当前可查看和复制代码。</div> :
        run === null ? <div className="wtd-pending" aria-busy="true"/> :
        <div className="wtd-status" role="status">演示已停止，可从工具栏重新运行。</div>}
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

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { playback } from './demo-playback.ts'
import { fitDemo } from './demo-layout.ts'
import { panelScript, panelStyles } from './demo-reflow.ts'
import { DemoState } from './demo-state.tsx'
import { snapshotScript } from './demo-snapshot.ts'
import { selectionCss } from './styles.ts'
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

// The frame measures its own layout. No DOM access across the sandbox boundary.
const bootstrap = `
(() => {
  addEventListener('load', () => {
    let lastWidth = -1, lastViewport = -1, lastContent = -1, pending = false
    let expanded = false, stage = null, limit = 0, lastOverflow = -1, columns = null, resetPanels = null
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
${panelScript}
    function clearFit() {
      resetPanels?.()
      resetPanels = null
      if (columns) {
        columns.removeAttribute('data-wtd-columns')
        columns = null
      }
      if (stage) {
        stage.removeAttribute('data-wtd-fit')
        stage.style.removeProperty('--wtd-stage-height')
        stage = null
      }
    }
    addEventListener('message', event => {
      if (event.source !== parent || event.data?.type !== 'widget:visibility') return
      const open = event.data.expanded === true
      const next = Number.isFinite(event.data.limit) ? event.data.limit : 0
      if (expanded === open && limit === next) return
      expanded = open
      limit = next
      lastWidth = -1
      schedule()
    })
    // Existing HTML demos often have a responsive SVG next to a small dial.
    // Fit only a dominant in-flow drawing, preserving text and native controls.
    function mainGraphic() {
      const graphics = Array.from(document.querySelectorAll('svg[viewBox]')).filter(svg => {
        if (svg.ownerSVGElement || svg.getAttribute('preserveAspectRatio') === 'none') return false
        const box = svg.getBoundingClientRect()
        return box.height >= 180 && box.width >= innerWidth*.28 &&
          !['fixed','absolute'].includes(getComputedStyle(svg).position)
      })
      return graphics.length === 1 ? graphics[0] : null
    }
    // A tall stack of two readout panels can keep a two-column graphic tall
    // even after resizing the SVG. Use spare horizontal space only if both
    // panels fit, and leave interactive or authored-positioned layouts alone.
    function tryColumns() {
      const cell = stage.parentElement
      const grid = cell?.parentElement
      const stack = cell?.nextElementSibling
      if (!stack || grid.children.length !== 2 || stack.children.length !== 2 ||
          grid.clientWidth < 680 || getComputedStyle(grid).display !== 'grid' ||
          getComputedStyle(stack).flexDirection !== 'column' || getComputedStyle(stack).display !== 'flex' ||
          stack.querySelector('canvas,button,input,select,textarea')) return false
      grid.setAttribute('data-wtd-columns','')
      if ([grid,stack,...stack.children].some(el => el.scrollWidth > el.clientWidth+1)) {
        grid.removeAttribute('data-wtd-columns')
        return false
      }
      columns = grid
      return true
    }
    const measure = () => {
      pending = false
      const sameWidth = lastWidth === innerWidth
      const heightOnly = sameWidth && lastViewport !== innerHeight
      lastWidth = innerWidth
      lastViewport = innerHeight
      if (!innerWidth || !innerHeight) return
      if (!sameWidth) {
        clearFit()
        stage = drawingArea()
      }
      const body = document.body
      function contentHeight() {
        const rect = body.getBoundingClientRect()
        const bottom = rect.bottom + scrollY + (parseFloat(getComputedStyle(body).marginBottom) || 0)
        return Math.ceil(Math.max(bottom, rect.top + scrollY + body.scrollHeight))
      }
      let height = contentHeight()
      if (!sameWidth && !stage && limit) {
        resetPanels = fitPanels(height, contentHeight)
        if (resetPanels) height = contentHeight()
        else stage = mainGraphic()
      }
      const drawing = stage?.isConnected && stage.getBoundingClientRect().height
      if (drawing && (expanded || limit)) {
        // Reserve the actual height of captions, padding and wrapped controls.
        // The scene's own ResizeObserver updates the renderer and projection.
        const stretch = expanded && stage.localName !== 'svg'
        const reserved = Math.max(0, Math.ceil(height - drawing))
        const available = Math.max(160, (limit || innerHeight) - reserved)
        // A taller sibling may set the height of the grid row. Don't keep
        // shrinking the SVG on every ResizeObserver delivery in that case.
        if ((stretch || (!sameWidth && available < drawing)) &&
            Math.abs(available-drawing)>1 && stage.style.getPropertyValue('--wtd-stage-height') !== available + 'px') {
          stage.style.setProperty('--wtd-stage-height', available + 'px')
          stage.setAttribute('data-wtd-fit', '')
          height = contentHeight()
          if (!stretch && stage.localName === 'svg' && height>limit+2) {
            if (height-reserved>available+24 && tryColumns()) {
              const compact=contentHeight()
              if (compact>=height) {
                columns.removeAttribute('data-wtd-columns')
                columns=null
              } else height=compact
            }
            // Restore all space already taken by the adjacent column.
            const shared = Math.min(Math.floor(drawing),height-reserved)
            if (shared>available+2) {
              stage.style.setProperty('--wtd-stage-height', shared+'px')
              height=contentHeight()
            }
          }
        }
        if (stretch && (!limit || height<=limit+1)) return
      }
      const contentWidth = body.scrollWidth > innerWidth+1 ? body.scrollWidth : 0
      const unchanged = sameWidth && height === lastContent && contentWidth === lastOverflow
      lastContent = height
      lastOverflow = contentWidth
      if (heightOnly || unchanged) return
      if (height > 0)
        parent.postMessage({type:'widget:height',height,contentWidth,viewportWidth:innerWidth,expanded,limit,panels:!!resetPanels}, '*')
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
    else if (/\bDSH3D\.show\s*\(/.test(code)) {
      // Keep standalone scene variables (e.g. const top) local to the sketch.
      // HTML and multi-script pages may rely on shared global bindings.
      const body = /^\s*<script\s*>([\s\S]*)<\/script\s*>\s*$/i.exec(code)?.[1]
      if (body && !/<\/?script\b/i.test(body)) code = '<body>' + script('(function(){\n'+body+'\n}).call(window)')
    }
  }
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root { color-scheme:light dark; --ink:light-dark(#202020,#eee); --muted:light-dark(#686868,#aaa); --line:light-dark(#e6e6e6,#444); --surface:light-dark(#f7f7f7,#303030); --surface2:light-dark(#e4eaf1,#384350); --accent:light-dark(#087f68,#53ccb1) }
* { box-sizing:border-box }
body { margin:0; display:flow-root; overflow-wrap:anywhere; color:var(--ink); font:14px/1.5 system-ui,sans-serif; font-variant-numeric:tabular-nums }
button,select,input { font:inherit; accent-color:var(--ink) }
button,select { background:transparent; color:inherit; border:1px solid var(--line); border-radius:20px; padding:6px 14px; cursor:pointer }
button:hover { background:var(--surface) }
canvas,svg { display:block; max-width:100% }
[data-wtd-fit] { height:var(--wtd-stage-height) !important; min-height:0 !important; max-height:none !important }
[data-wtd-columns] { grid-template-columns:minmax(0,2fr) minmax(0,3fr) !important; align-items:center !important }
[data-wtd-columns] > :last-child { display:grid !important; grid-template-columns:minmax(0,2fr) minmax(0,3fr) !important; align-items:center !important }
${panelStyles}
</style><script>${playback}</script><script>${bootstrap}</script><script>${snapshotScript}</script>${library}</head>${code}`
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
.wtd .wtd-bar,.wtd .wtd-group,.wtd .wtd-bar button,.wtd .wtd-name { display:flex; align-items:center; gap:6px }
.wtd .wtd-bar { padding:9px 12px; border-bottom:1px solid var(--line); flex-wrap:wrap }
.wtd .wtd-name { flex:1; min-width:50px; padding-left:3px; font-weight:550 }
.wtd .wtd-name span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.wtd .wtd-group { background:var(--wash); padding:3px; border-radius:10px; gap:0 }
.wtd .wtd-bar button { background:transparent; color:var(--dim); border:0; border-radius:8px; font:inherit; cursor:pointer; padding:6px; min-height:28px; justify-content:center }
.wtd .wtd-bar button:hover { color:var(--ink); background:var(--wash) }
.wtd .wtd-bar button.wtd-size { display:none; font-size:12px; white-space:nowrap }
.wtd[data-wtd-scaled]:not(:popover-open) .wtd-bar button.wtd-size { display:flex }
.wtd .wtd-group button { padding:3px 11px }
.wtd button[aria-pressed=true] { color:var(--ink); background:var(--paper); box-shadow:0 1px 3px #0002 }
.wtd .wtd-status { padding:28px 18px; color:var(--dim); text-align:center }
.wtd pre.wtd-code,.wtd iframe,.wtd .wtd-pending { display:block; width:100%; height:var(--demo-h,min(var(--wtd-limit,70dvh),clamp(240px,68cqw,520px))); margin:0; border:0; box-sizing:border-box }
.wtd .wtd-preview { overflow:hidden }
.wtd iframe { position:relative; left:50%; transform:translateX(-50%); transform-origin:top center; max-width:none }
.wtd .wtd-footer { padding:0 8px 4px; border-top:1px solid var(--line); flex:none }
.wtd .wtd-footer .wt-state-bar { margin-top:4px }
@container (min-width:340px) { [data-conversation-scroll] .wtd:not(:popover-open) .wtd-footer .wt-state-bar { padding-inline-end:32px } }
.wtd .wtd-footer .wt-state-info { margin:0 0 5px }
.wtd:popover-open .wtd-footer { max-height:32dvh; overflow:auto }
.wtd pre.wtd-code { max-height:72dvh; background:var(--wash); padding:16px; overflow:auto; font:12px/1.65 ui-monospace,monospace; white-space:pre; color:var(--ink) }
.wtd:popover-open .wtd-bar { flex:none }
.wtd:popover-open pre.wtd-code { height:90dvh; min-height:0; max-height:none }
.wtd:popover-open iframe { height:var(--expanded-h,var(--wtd-limit,80dvh)) }
/* display:none would discard the child document's CSS animation timelines. */
.wtd:not(:popover-open) { position:relative }
.wtd .wtd-preview[aria-hidden=true] { position:absolute; inset:0; visibility:hidden; pointer-events:none }
@container (max-width:400px) { .wtd .wtd-bar {gap:2px;padding:8px} .wtd .wtd-name span {display:none} .wtd .wtd-name {min-width:18px} .wtd .wtd-group button {padding:3px 7px} }
`

type DraftProps={appendToDraft?:(text:string)=>boolean; sessionId?:string}
function Demo({code, three, enabled, title, appendToDraft}: DraftProps & {code:string; three:boolean; enabled:boolean; title:string}) {
  const shell = useRef<HTMLDivElement>(null)
  const preview = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const visible = useRef(false)
  const [source, setSource] = useState(false)
  // null waits for first visibility. Zero is an explicit stop, never an auto-start.
  const [run, setRun] = useState<number | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [natural,setNatural] = useState(false)
  const [copied, setCopied] = useState('')
  const running = enabled && run !== null && run > 0
  const stopped = run === 0
  const doc = useMemo(() => running ? demoDocument(code, three) : '', [code, three, running])
  function syncPlayback() {
    // A sandboxed srcdoc has an opaque origin. Only send presentation settings.
    const el=shell.current
    const open=el?.matches(':popover-open') ?? false
    frame.current?.contentWindow?.postMessage({
      type:'widget:visibility', visible:visible.current, expanded:open,
      limit:!open && el?.hasAttribute('data-wtd-natural') ? 0 : parseInt(el?.style.getPropertyValue('--wtd-limit') || '0'),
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
  useLayoutEffect(()=>{
    if (running) return fitDemo(shell.current!,preview.current!,frame.current!,syncPlayback,natural)
  },[running,run,natural])
  useEffect(() => {
    const el = shell.current!
    // React does not subscribe to toggle on an ordinary div with a dynamic popover.
    function syncSize() {
      const open = el.matches(':popover-open')
      if (!open) el.removeAttribute('popover')
      setExpanded(open)
      syncPlayback()
    }
    el.addEventListener('toggle', syncSize)
    return () => el.removeEventListener('toggle', syncSize)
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
  return <div className="wtd" ref={shell} data-wtd-natural={natural?'':undefined}>
    <style>{styles+selectionCss}</style>
    <div className="wtd-bar">
      <div className="wtd-name" title={title}><Icon name={three?'cube':'code'}/><span>{title}</span></div>
      {running && !source && <button type="button" className="wtd-size" onClick={()=>setNatural(!natural)}>
        {natural?'适应窗口':'原尺寸'}
      </button>}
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
    {running && <div className="wtd-footer" hidden={source}>
      {!source && <DemoState key={run} frame={frame} title={title} appendToDraft={appendToDraft}/>}
    </div>}
  </div>
}

export function DemoFence({code,lang,streaming,children,meta,useInteractivePreview,sessionId,appendToDraft}: Fence & DraftProps & {
  useInteractivePreview: (selector:(value:boolean)=>boolean)=>boolean
}) {
  const enabled = useInteractivePreview(value=>value)
  const three = lang==='widget-3d'
  if (streaming) return <div className="wtd-generating" role="status" style={{display:'flex',alignItems:'center',gap:7,
    minHeight:36,fontSize:13,color:'var(--dsw-alias-label-secondary,#606977)'}}>
    <Icon name={three?'cube':'code'}/>{three?'正在生成三维演示…':'正在生成交互演示…'}
  </div>
  if (!code.trim()) return children
  if (code.length>128000) return <details><summary>演示超过长度限制，展开查看代码</summary>{children}</details>
  const title = meta?.replace(/(?:^|\s)id=[a-zA-Z0-9_-]{1,48}(?=\s|$)/,'').trim().slice(0,48) || (three ? '3D 交互演示' : 'HTML 交互演示')
  return <Demo key={String(sessionId)+':'+String(enabled)+lang+code} {...{code,three,enabled,title,appendToDraft}}/>
}

import { ActionMenu } from './action-menu.tsx'
import { observeActivity } from './activity.ts'
import { labStyles } from './lab-styles.ts'
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { playback } from './demo-playback.ts'
import { fitDemo } from './demo-layout.ts'
import { useDemoDock, type DemoDock } from './demo-dock.tsx'
import { demoTheme, watchDemoTheme } from './demo-theme.ts'
import { labelScript, panelScript, panelStyles, readingStyles } from './demo-reflow.ts'
import { DemoState } from './demo-state.tsx'
import { DemoIssue, runtimeIssue } from './demo-issue.tsx'
import { checkHtml } from '../shared/html-preflight.ts'
import { snapshotScript } from './demo-snapshot.ts'
import { cardCss } from './card-styles.ts'
import { CardHeader, Icon } from './card-ui.tsx'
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
      if (explicit.length) {
        const area = explicit[0]
        if (explicit.length !== 1 || area.querySelector('button,input,select,textarea')) return null
        // A width-driven SVG keeps its own height if we shrink only its parent.
        // Fit the actual drawing so its last tick cannot cover the next row.
        if (area.children.length === 1 && area.firstElementChild.matches('svg[viewBox]'))
          return area.firstElementChild
        return area
      }
      const canvases = document.querySelectorAll('canvas')
      if (canvases.length !== 1) return null
      const area = canvases[0].parentElement
      return area.matches('.d3-stage, #stage, .stage') && !area.querySelector('button,input,select') ? area : null
    }
${panelScript}
${labelScript}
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
        stage.style.removeProperty('--wtd-stage-width')
        stage = null
      }
    }
    addEventListener('message', event => {
      if (event.source !== parent || event.data?.type !== 'widget:visibility') return
      const theme = event.data.theme
      if (typeof theme?.dark === 'boolean') {
        const style = document.documentElement.style
        style.setProperty('--wtd-scheme', theme.dark ? 'dark' : 'light')
        for (const key of ['paper','ink','line','accent']) {
          const value = theme[key]
          if (typeof value === 'string' && /^rgb\\(\\d{1,3}, \\d{1,3}, \\d{1,3}\\)$/.test(value))
            style.setProperty('--wtd-'+key, value)
          else style.removeProperty('--wtd-'+key)
        }
      }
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
      if (document.querySelector('[data-widget-stage]')) return null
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
        scheduleLabels()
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
        // A wide chart below a long table is not the main drawing. Making it
        // 160px tall cannot fit the table and would only miniaturise its labels.
        const view = stage.viewBox?.baseVal
        const ratio = view?.width / view?.height
        const canShrink = stage.localName !== 'svg' || (limit - reserved >= 180 &&
          !/none|slice/.test(stage.getAttribute('preserveAspectRatio') || ''))
        function fitHeight(size) {
          stage.style.setProperty('--wtd-stage-height',size+'px')
          if (ratio > 0 && Number.isFinite(ratio)) stage.style.setProperty('--wtd-stage-width',size*ratio+'px')
        }
        if ((stretch || (canShrink && !sameWidth && available < drawing)) &&
            Math.abs(available-drawing)>1 && stage.style.getPropertyValue('--wtd-stage-height') !== available + 'px') {
          fitHeight(available)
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
              fitHeight(shared)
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
  function report(message, line, name) {
    if (reported) return
    reported = true
    if (parent !== window) {
      const kind = ['SyntaxError','ReferenceError','TypeError','RangeError'].includes(name) ? name : 'Error'
      parent.postMessage({type:'widget:runtime-error',kind,line},'*')
      return
    }
    const box = document.createElement('div')
    box.setAttribute('role','alert')
    box.style.cssText='font:13px/1.5 system-ui;padding:12px;overflow-wrap:anywhere'
    box.textContent='演示运行出错 · '+String(message).slice(0,220)
    document.documentElement.appendChild(box)
  }
  addEventListener('error', e => {
    // Chromium defers ResizeObserver deliveries to the next frame during layout.
    if (!e.error && e.message === 'ResizeObserver loop completed with undelivered notifications.') return
    report(e.message,e.lineno,e.error?.name)
  })
  addEventListener('unhandledrejection', e => report(e.reason,0,e.reason?.name), {once:true})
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
:where(html) {
  color-scheme:var(--wtd-scheme,light dark); background-color:var(--wtd-paper,transparent);
  --ink:var(--wtd-ink,light-dark(#202837,#e6eaf1)); --muted:light-dark(#626c7b,#adb7c7);
  --line:var(--wtd-line,light-dark(#dbe0e7,#414956)); --surface:light-dark(#f5f7fa,#303742);
  --surface2:light-dark(#e4eaf1,#384350); --accent:var(--wtd-accent,light-dark(#355cda,#86a5ff));
}
* { box-sizing:border-box }
body { margin:0; display:flow-root; overflow-wrap:anywhere; color:var(--ink); font:14px/1.5 system-ui,sans-serif; font-variant-numeric:tabular-nums }
:where(button,select,input) { font:inherit; accent-color:var(--accent) }
:where(button,select) { background:transparent; color:inherit; border:1px solid var(--line); border-radius:7px; padding:5px 10px; cursor:pointer }
:where(button:hover:not(:disabled)) { background:var(--surface) }
:where(button[aria-pressed=true]) { color:color-mix(in srgb,var(--accent) 77%,var(--ink)); background:color-mix(in srgb,var(--accent) 10%,transparent) }
:where(button:disabled,select:disabled) { opacity:.48; cursor:default }
canvas,svg { display:block; max-width:100% }
[data-wtd-fit] { height:var(--wtd-stage-height) !important; min-height:0 !important; max-height:none !important }
svg[data-wtd-fit] { max-width:min(100%,var(--wtd-stage-width,100%)) !important; margin-inline:auto }
[data-wtd-columns] { grid-template-columns:minmax(0,2fr) minmax(0,3fr) !important; align-items:center !important }
[data-wtd-columns] > :last-child { display:grid !important; grid-template-columns:minmax(0,2fr) minmax(0,3fr) !important; align-items:center !important }
${panelStyles}
${readingStyles}
${labStyles}
</style><script>${playback}</script><script>${bootstrap}</script><script>${snapshotScript}</script>${library}</head>${code}`
}

const styles = `
.wtd { overflow:hidden; font-size:13px; accent-color:var(--wt-main) }
.wtd:popover-open { display:flex; flex-direction:column; margin:auto; width:min(1200px,96vw); max-height:90dvh; padding:0; box-shadow:0 18px 80px #0002 }
.wtd::backdrop { background:#0006 }
.wtd .wtd-bar { position:relative; z-index:1 }
.wtd button.wtd-size { display:none; white-space:nowrap }
.wtd[data-wtd-scaled]:not(:popover-open) button.wtd-size { display:inline-flex }
.wtd .wtd-status { padding:24px 16px; color:var(--wt-dim); text-align:center }
.wtd-status button { margin-inline-start:8px }
.wtd .wtd-issue { padding:12px var(--wt-gutter); color:var(--wt-dim); line-height:1.6 }
.wtd .wtd-issue summary { cursor:pointer; color:var(--wt-ink) }
.wtd .wtd-issue > div { margin-top:8px }
.wtd:has(.wtd-menu) { overflow:visible }
.wtd .wt-tools .wt-icon { pointer-events:none }
.wtd .wtd-result { font-size:12px; color:var(--wt-dim); padding:5px var(--wt-gutter) }
.wtd pre.wtd-code,.wtd iframe,.wtd .wtd-pending { display:block; width:100%; height:var(--demo-h,min(var(--wtd-limit,70dvh),clamp(240px,68cqw,520px))); margin:0; border:0; box-sizing:border-box }
.wtd .wtd-preview { overflow:auto; min-height:0; max-width:100%; scrollbar-width:thin }
.wtd iframe { max-width:none }
.wtd:popover-open .wtd-footer { max-height:32dvh; overflow:auto }
.wtd pre.wtd-code { max-height:72dvh; background:var(--wt-wash); padding:16px; overflow:auto; font:12px/1.65 ui-monospace,monospace; white-space:pre; color:var(--wt-ink) }
.wtd:popover-open .wtd-bar { flex:none }
.wtd:popover-open pre.wtd-code { height:90dvh; min-height:0; max-height:none }
.wtd:is(:popover-open,[data-wtd-docked]) iframe { height:var(--expanded-h,var(--wtd-limit,80dvh)) }
/* display:none would discard the child document's CSS animation timelines. */
.wtd:not(:popover-open) { position:relative }
.wtd[data-wtd-docked]:not(:popover-open) { display:flex; flex-direction:column; height:100%; margin:0; border:0; border-radius:0 }
.wtd[data-wtd-docked] .wtd-bar { flex:none; -webkit-app-region:no-drag }
.wtd[data-wtd-docked]:not(:popover-open) .wtd-footer { flex:none; max-height:36%; overflow:auto }
.wtd[data-wtd-docked] pre.wtd-code { min-height:0; max-height:none; flex:1 }
.wtd-return { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-block:12px; padding:8px 12px;
  border:1px solid var(--dsw-alias-border-l2,#dbe0e7); border-radius:12px; font-size:13px; overflow-wrap:anywhere }
.wtd-return .wt-quiet { margin-inline-start:auto; text-decoration:underline }
.wtd .wtd-preview[aria-hidden=true] { position:absolute; inset:0; visibility:hidden; pointer-events:none }
`

type DraftProps={appendToDraft?:(text:string)=>boolean; sessionId?:string; dock?:DemoDock}
function Demo({code, three, enabled, title, appendToDraft,sessionId,dock}: DraftProps & {code:string; three:boolean; enabled:boolean; title:string}) {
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
  const [runtime,setRuntime]=useState<string>()
  // Do not launch a known-broken first attempt again when replaying a repaired turn.
  // Explicit retries still run in the same opaque, network-disabled sandbox.
  const preflight=useMemo(()=>enabled && run===1 && !(three && parseScene(code)) ? checkHtml(code,three):undefined,
    [enabled,run,code,three])
  const issue=runtime || preflight
  const running = enabled && run !== null && run > 0 && !issue
  const complex=useMemo(()=>three || (code.match(/<(?:svg|canvas)\b/gi)?.length ?? 0)>1 ||
    /<input\b[^>]*\btype\s*=\s*['"]?range\b/i.test(code) && code.length>=6000,[three,code])
  const {home,docked,canDock,toggle}=useDemoDock(complex?dock:undefined,sessionId,shell,running)
  const fullHeight=natural && !docked
  const stopped = run === 0
  const doc = useMemo(() => running ? demoDocument(code, three) : '', [code, three, running])
  function syncPlayback() {
    // A sandboxed srcdoc has an opaque origin. Only send presentation settings.
    const el=shell.current
    const open=!!el && (el.matches(':popover-open') || el.hasAttribute('data-wtd-docked'))
    frame.current?.contentWindow?.postMessage({
      type:'widget:visibility', visible:visible.current, expanded:open, theme:el && demoTheme(el),
      limit:!open && el?.hasAttribute('data-wtd-natural') ? 0 : parseInt(el?.style.getPropertyValue('--wtd-limit') || '0'),
    }, '*')
  }
  useEffect(() => {
    if (!enabled || stopped) return
    const update = (active:boolean) => {
      if (visible.current === active) return
      visible.current = active
      if (active && !frame.current) setRun(prev => prev ?? 1)
      syncPlayback()
    }
    if (source) { update(false); return }
    return observeActivity(preview.current!,update)
  }, [enabled, source, stopped, docked])
  useLayoutEffect(()=>{
    if (!running) return
    const target=frame.current!
    const onError=(event:MessageEvent)=>{
      if (target!==frame.current) return
      const detail=runtimeIssue(event,target,code,doc)
      if (detail) setRuntime(detail)
    }
    window.addEventListener('message',onError)
    return ()=>window.removeEventListener('message',onError)
  },[running,run,code,doc])
  useLayoutEffect(()=>{
    if (!running) return
    const stopLayout=fitDemo(shell.current!,preview.current!,frame.current!,syncPlayback,fullHeight)
    const stopTheme=watchDemoTheme(shell.current!,syncPlayback)
    return ()=>{stopTheme();stopLayout()}
  },[running,run,fullHeight,docked])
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
  function restart() { setRuntime(undefined);setRun((run??0)+1); setSource(false) }
  const copyAction=<button type="button" className="wt-quiet" onClick={copy}>
    <Icon name={copied==='已复制'?'done':'copy'}/>复制代码
  </button>
  function toggleDock() {
    if (!toggle()) {
      setCopied('右侧预览暂不可用，可点放大查看。')
      window.setTimeout(()=>setCopied(''),2400)
    }
  }
  return <div ref={home} style={{display:'contents'}}>
  <div className="wtd" ref={shell} data-wtd-natural={fullHeight?'':undefined} data-wtd-docked={docked?'':undefined}>
    <style>{cardCss+styles}</style>
    <CardHeader demo icon={three?'cube':'drawing'} title={title}>
      {running && !source && !docked && <button type="button" className="wt-quiet wtd-size" onClick={()=>setNatural(!natural)}>
        {natural?'适应窗口':'展开全部'}
      </button>}
      <button type="button" className="wt-quiet" onClick={()=>setSource(!source)}>
        <Icon name={source?'drawing':'code'}/>{source?'预览':'代码'}
      </button>
      {source && copyAction}
      <button type="button" className="wt-quiet" title={expanded?'收起':'放大'}
        aria-label={expanded?'收起':'放大'} onClick={toggleSize}><Icon name={expanded?'small':'full'}/></button>
      {running && <ActionMenu>
        {canDock && !expanded && <button type="button" className="wt-quiet" onClick={toggleDock}>
          <Icon name="dock"/>{docked?'返回正文':'停靠到右侧'}
        </button>}
        <button type="button" className="wt-quiet" onClick={restart}><Icon name="reset"/>重新运行</button>
        {!source && copyAction}
        <button type="button" className="wt-quiet" onClick={()=>setRun(0)}><Icon name="stop"/>停止</button>
      </ActionMenu>}
    </CardHeader>
    {copied && <div className="wtd-result" role="status">{copied}</div>}
    {source && <pre className="wtd-code" tabIndex={0}>{code}</pre>}
    <div ref={preview} className="wtd-preview" aria-hidden={source} inert={source}>
      {running ? <iframe ref={frame} key={run} onLoad={syncPlayback} sandbox="allow-scripts" referrerPolicy="no-referrer" title={title} srcDoc={doc}
        allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'"/> :
        !enabled ? <div className="wtd-status">开启 DSH 的代码工作工具后会自动预览，当前可查看和复制代码。</div> :
        issue ? <DemoIssue detail={issue} three={three} preflight={!!preflight} retry={restart} appendToDraft={appendToDraft}/> :
        run === null ? <div className="wtd-pending" aria-busy="true"/> :
        <div className="wtd-status" role="status">演示已停止
          <button type="button" className="wt-btn" onClick={restart}><Icon name="reset"/>重新运行</button>
        </div>}
    </div>
    {running && <div className="wtd-footer wt-footer" hidden={source}>
      <DemoState key={run} frame={frame} title={title} appendToDraft={appendToDraft} hidden={source}/>
    </div>}
  </div>
  {docked && <div className="wtd-return"><Icon name="dock"/>{title} · 正在右侧预览
    <button type="button" className="wt-quiet" onClick={toggleDock}>返回正文</button></div>}
  </div>
}

export function DemoFence({code,lang,streaming,children,meta,useInteractivePreview,sessionId,appendToDraft,dock}: Fence & DraftProps & {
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
  return <Demo key={String(sessionId)+':'+String(enabled)+lang+code} {...{code,three,enabled,title,sessionId,appendToDraft,dock}}/>
}

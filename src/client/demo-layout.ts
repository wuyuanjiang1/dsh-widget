/** The conversation scrollport includes the sticky composer. Measure both, never
 * the card's current screen position (scrolling must not resize a running demo). */
export function demoBudget(viewport:number, composer:number, bar:number, footer:number, expanded:boolean) {
  const room=expanded ? viewport*.90 : viewport-composer
  // DSH pins the last turn to its footer. Keep a line of instructions and
  // the feedback row visible below the card without losing the top toolbar.
  const tail=Math.max(42,Math.min(144,room*.15))
  const chrome=bar+footer+(expanded ? 4 : tail)
  return Math.max(96,Math.floor(room-chrome))
}

export function fitDemo(shell:HTMLElement, preview:HTMLElement, frame:HTMLIFrameElement, sync:()=>void, natural=false) {
  const scroller=shell.closest<HTMLElement>('[data-conversation-scroll]')
  const seat=scroller?.querySelector<HTMLElement>(':scope > [data-composer-seat]')
  const bar=shell.querySelector<HTMLElement>('.wtd-bar')!
  const footer=shell.querySelector<HTMLElement>('.wtd-footer')
  // Both the native pane and the popover have a known height, so a WebGL
  // stage can grow to fill the workspace without stretching its controls.
  const open=()=>shell.matches(':popover-open') || shell.hasAttribute('data-wtd-docked')
  let limit=0, maxHeight=0, width=0, expanded=false, panels=false, allocated=0

  // The sandbox may reflow a drawing. Never shrink the *document*: shrinking a
  // 1,300px lab to a 400px opening also shrinks its fonts and pointer targets.
  // Let only the preview scroll. Its toolbar and follow-up remain reachable.
  function fit() {
    const height=parseFloat(frame.style.getPropertyValue(open()?'--expanded-h':'--demo-h'))
    const budget=panels && !open() ? Math.max(limit,maxHeight) : limit
    const capped=(!natural || open()) && height>budget
    if (!height || natural && !open()) allocated=0
    else if (capped) allocated=budget
    else if (height>allocated || allocated-height>48) allocated=height
    // Preserve a line of space when live readouts wrap and unwrap. A real
    // layout change (resize, fullscreen, large collapse) gets a fresh budget.
    preview.style.height=capped || allocated>height ? allocated+'px' : ''
    shell.toggleAttribute('data-wtd-scaled',natural || panels || capped)
  }

  function resize() {
    const viewport=Math.min(window.visualViewport?.height || window.innerHeight,window.innerHeight)
    const popover=shell.matches(':popover-open')
    const port=scroller?.clientHeight
    const docked=!popover && shell.hasAttribute('data-wtd-docked')
    const room=popover ? viewport : docked ? shell.clientHeight : port ? Math.min(viewport,port) : viewport*.82
    const composer=seat?.offsetHeight ?? 0, tools=bar.offsetHeight, info=footer?.offsetHeight ?? 0
    const next=docked ? Math.max(96,room-tools-info) : demoBudget(room,composer,tools,info,popover)
    maxHeight=Math.floor(room-composer-tools-info-42)
    if (expanded===popover && next===limit && width===shell.clientWidth) return
    frame.style.removeProperty('min-width')
    frame.style.removeProperty('--expanded-h')
    allocated=0
    width=shell.clientWidth
    expanded=popover
    limit=next
    shell.style.setProperty('--wtd-limit',limit+'px')
    fit()
    sync()
  }

  function measure(event:MessageEvent) {
    if (event.source!==frame.contentWindow || event.origin!=='null' || event.data?.type!=='widget:height' ||
        open()!==(event.data.expanded===true)) return
    const {height,contentWidth,viewportWidth}=event.data
    if (event.data.limit!==undefined && event.data.limit!==(!natural || open() ? limit : 0)) return
    if (viewportWidth && frame.clientWidth && viewportWidth!==frame.clientWidth) return
    if (!Number.isFinite(height) || height<=0) return
    panels=event.data.panels===true
    const property=open()?'--expanded-h':'--demo-h'
    // Cap the *logical* backing surface separately from its on-screen size.
    frame.style.setProperty(property,Math.max(48,Math.min(4096,Math.ceil(height)))+'px')
    if (Number.isFinite(contentWidth) && width && contentWidth>width+1 && !frame.style.minWidth)
      frame.style.minWidth=Math.min(4096,Math.ceil(contentWidth))+'px'
    fit()
  }

  // A size change may also wrap the bar. Measure after ResizeObserver has
  // finished delivery so changing the preview cannot recursively resize it.
  let scheduled=0
  const observer=typeof ResizeObserver==='undefined' ? null : new ResizeObserver(()=>{
    if (!scheduled) scheduled=window.requestAnimationFrame(()=>{scheduled=0; resize()})
  })
  for (const el of [shell,bar,footer,seat,scroller]) if (el) observer?.observe(el)
  window.addEventListener('resize',resize)
  window.visualViewport?.addEventListener('resize',resize)
  window.addEventListener('message',measure)
  shell.addEventListener('toggle',resize)
  resize()
  return ()=>{
    observer?.disconnect()
    if (scheduled) window.cancelAnimationFrame(scheduled)
    window.removeEventListener('resize',resize)
    window.visualViewport?.removeEventListener('resize',resize)
    window.removeEventListener('message',measure)
    shell.removeEventListener('toggle',resize)
    shell.removeAttribute('data-wtd-scaled')
    preview.style.removeProperty('height')
  }
}

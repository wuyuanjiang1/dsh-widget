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
  const open=()=>shell.matches(':popover-open')
  let limit=0, maxHeight=0, width=0, expanded=false, panels=false

  // A diagram can often reflow at full text size inside the sandbox. Scale the
  // whole document only for the remaining overflow, keeping one live iframe.
  function fit() {
    const height=parseFloat(frame.style.getPropertyValue(open()?'--expanded-h':'--demo-h'))
    const naturalWidth=parseFloat(frame.style.minWidth)
    // Use a little of the reply margin before making an already compact
    // panel hard to read. Keep the full toolbar and footer inside the chat.
    const budget=panels && !open() ? Math.max(limit,Math.min(maxHeight,height*.9)) : limit
    const scale=Math.min(1, height && (!natural || open()) ? budget/height : 1, naturalWidth && width ? width/naturalWidth : 1)
    shell.toggleAttribute('data-wtd-scaled',natural || panels || scale<.78)
    frame.style.transform=scale<1 ? 'translateX(-50%) scale('+scale+')' : ''
    preview.style.height=scale<1 && height ? Math.ceil(scale*height)+'px' : ''
  }

  function resize() {
    const viewport=Math.min(window.visualViewport?.height || window.innerHeight,window.innerHeight)
    const popover=open()
    const port=scroller?.clientHeight
    const room=popover ? viewport : port ? Math.min(viewport,port) : viewport*.82
    const composer=seat?.offsetHeight ?? 0, tools=bar.offsetHeight, info=footer?.offsetHeight ?? 0
    const next=demoBudget(room,composer,tools,info,popover)
    maxHeight=Math.floor(room-composer-tools-info-42)
    if (expanded===popover && next===limit && width===shell.clientWidth) return
    frame.style.removeProperty('min-width')
    frame.style.removeProperty('--expanded-h')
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
    // A narrow media query may have stacked several panels vertically. If
    // fitting that layout leaves wide empty margins, try one wider layout.
    else if ((!natural || open()) && width>0 && width<600 && height>limit*1.4 && !frame.style.minWidth) {
      // Multi-panel pages already fit the chart below the readouts. Keep that
      // layout and give controls enough width for a single line.
      const cap=panels ? Math.min(520,Math.max(410,Math.ceil(width*1.34))) : 620
      if (cap>width) frame.style.minWidth=Math.min(cap,Math.floor(width*height/limit))+'px'
    }
    fit()
  }

  const observer=typeof ResizeObserver==='undefined' ? null : new ResizeObserver(resize)
  for (const el of [bar,footer,seat,scroller]) if (el) observer?.observe(el)
  window.addEventListener('resize',resize)
  window.visualViewport?.addEventListener('resize',resize)
  window.addEventListener('message',measure)
  shell.addEventListener('toggle',resize)
  resize()
  return ()=>{
    observer?.disconnect()
    window.removeEventListener('resize',resize)
    window.visualViewport?.removeEventListener('resize',resize)
    window.removeEventListener('message',measure)
    shell.removeEventListener('toggle',resize)
    shell.removeAttribute('data-wtd-scaled')
    preview.style.removeProperty('height')
  }
}

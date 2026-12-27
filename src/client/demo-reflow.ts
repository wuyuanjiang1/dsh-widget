import { labLayoutCSS, labLayoutScript } from './demo-lab-layout.ts'

// Author styles can override these zero-specificity defaults. Leave arbitrary
// canvases, absolute overlays and hand-positioned readouts alone.
export const readingStyles = `
:where(output,[role="status"]) { font-variant-numeric:tabular-nums }
:where([data-widget-lines="2"]) { min-block-size:2lh }
:where([data-widget-lines="3"]) { min-block-size:3lh }
:where(.results,.metrics) > :where(.result,.metric):where(:has(> output[data-widget-label])) {
  min-width:0; container-type:inline-size;
}
:where(.panel:has(> .readouts output):has(> p.hint[id])) { container-type:inline-size }
:where(.readouts ~ p.hint[id]) { min-block-size:2lh }
@container (max-width:385px) {
  :where(.readouts ~ p.hint[id]) { min-block-size:3lh }
}
/* An output may grow from a dash to a signed value, a unit and a mode.
   Size its reserved lines by the actual column, including desktop grids. */
@container (max-width:300px) {
  :where(.result,.metric) > :where(output[data-widget-label]) { min-block-size:2lh }
}
@container (max-width:144px) {
  :where(.result,.metric) > :where(output[data-widget-label]) { min-block-size:3lh }
}
@media (max-width:640px) {
  :where(.statusbar,.status-bar):has(output):not(:has(input,button,canvas,svg)) > :first-child { flex-basis:100% }
  :where(.subvalue, .readout-note):has(output ~ output) { min-block-size:2lh }
}
@media (max-width:425px) {
  :where(.statusbar,.status-bar):has(output):not(:has(input,button,canvas,svg)) > :first-child { min-block-size:2lh }
}
/* A populated table in a nested grid can increase the grid's intrinsic
   width even with overflow:auto. Keep that width inside its own scroller. */
@media (max-width:360px) {
  :where(.subvalue, .readout-note):has(output ~ output ~ output) { min-block-size:3lh }
  :where(table:has(tr > th:nth-child(4))) {
    display:block; contain:inline-size; max-width:100%; overflow-x:auto; scrollbar-width:thin;
  }
  :where(table:has(tr > th:nth-child(4)) :is(th,td)) { white-space:nowrap }
}
`

// Nudge static labels at an edge or a collision. Keep the scale,
// paths, viewBox and pointer coordinates unchanged. Never touch animated
// or transformed groups, or try to solve an ambiguous dense diagram.
export const labelScript = `
    let labelFrame = 0
    const shifted = new Map()
    function scheduleLabels() {
      if (labelFrame) cancelAnimationFrame(labelFrame)
      labelFrame = requestAnimationFrame(() => {
        labelFrame = 0
        for (const [el,value] of shifted) if (el.style.translate === value) el.style.removeProperty('translate')
        shifted.clear()
        for (const svg of Array.from(document.querySelectorAll('svg[viewBox]')).slice(0,8)) {
          const nodes = svg.querySelectorAll(':scope > text[x][y], :scope > g:not([transform],[data-widget-fixed]):not(:has(> :not(text))) > text[x][y]')
          if (nodes.length < 3 || nodes.length > 60 || svg.ownerSVGElement ||
              svg.hasAttribute('data-widget-fixed') || svg.querySelector('animate,animateTransform')) continue
          const bounds = svg.getBoundingClientRect()
          const matrix = svg.getScreenCTM?.()
          if (bounds.width < 160 || !matrix || matrix.b || matrix.c || matrix.a <= 0 || matrix.d <= 0) continue
          const boxes = Array.from(nodes,el => {
            const style = getComputedStyle(el)
            const r = el.getBoundingClientRect()
            const group = el.parentElement === svg ? null : getComputedStyle(el.parentElement)
            return {el,x:r.x,y:r.y,w:r.width,h:r.height,static:!el.children.length &&
              (!group || (group.transform==='none' && group.translate==='none' && group.animationName==='none')) &&
              style.visibility==='visible' && style.opacity!=='0' && !el.style.translate &&
              !el.matches('[transform],[tabindex],[onclick],[data-widget-fixed]') &&
              style.translate==='none' && style.transform==='none' && style.animationName==='none'}
          }).filter(b => b.w>0 && b.h>0)
          const collide = (a,b) => Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>-2 &&
            Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>.5
          const moved = new Set()
          function tryMove(b,dx,dy) {
            if (!b.static || moved.has(b) || Math.abs(dx)>Math.min(b.h,14) || Math.abs(dy)>7) return false
            const next = {...b,x:b.x+dx,y:b.y+dy}
            if (next.x < bounds.left || next.y < bounds.top || next.x+next.w > bounds.right ||
                next.y+next.h > bounds.bottom || boxes.some(other => other !== b && collide(next,other))) return false
            moved.add(b)
            b.x=next.x; b.y=next.y
            b.el.style.translate=(dx/matrix.a)+'px '+(dy/matrix.d)+'px'
            shifted.set(b.el,b.el.style.translate)
            return true
          }
          for (const b of boxes) {
            if (b.x<bounds.left) tryMove(b,bounds.left-b.x+2,0)
            else if (b.x+b.w>bounds.right) tryMove(b,bounds.right-b.x-b.w-2,0)
          }
          for (let i=0;i<boxes.length;i++) for (let j=i+1;j<boxes.length;j++) {
            const a=boxes[i], b=boxes[j]
            if (!collide(a,b)) continue
            if (Math.abs(a.y-b.y)<Math.min(a.h,b.h)*.45) {
              const [left,right]=a.x<b.x?[a,b]:[b,a]
              const shift=left.x+left.w-right.x+4
              if (!tryMove(left,-shift,0)) tryMove(right,shift,0)
            } else {
              const [top,bottom]=a.y<b.y?[a,b]:[b,a]
              const shift=top.y+top.h-bottom.y+1
              if (!tryMove(top,0,-shift)) tryMove(bottom,0,shift)
            }
          }
        }
      })
    }
`

// Runs inside srcdoc. Let a tall figure share its row with both the readouts
// and the wide chart below. CSS placement keeps event targets, focus and timers.
export const panelStyles = `
${labLayoutCSS}
/* The original DOM order remains the keyboard order. Keep results full-width. */
[data-wtd-split] {
  grid-template-columns:minmax(0,1fr) minmax(0,var(--wtd-diagram)) !important;
  gap:8px 18px;
}
[data-wtd-split] > * { grid-column:1 }
[data-wtd-split] > svg { grid-column:2; grid-row:1 / span var(--wtd-rows); align-self:center }
[data-wtd-split] > svg ~ * { grid-column:1/-1 }
[data-wtd-panels] {
  display:grid !important;
  grid-template-columns:clamp(min(290px,37%),var(--wtd-figure),min(45%,max(37%,100% - 420px))) minmax(0,1fr) !important;
  column-gap:16px;
}
[data-wtd-panels] > * { grid-column:1/-1 }
[data-wtd-panels="paired"] > :first-child { grid-column:1 }
[data-wtd-panels="paired"] > :nth-child(2) { grid-column:2 }
[data-wtd-panels] > :nth-last-child(2) { display:contents !important }
[data-wtd-panels] > :nth-last-child(2) > :first-child { grid-column:1; grid-row:span 2; align-self:center }
[data-wtd-panels] > :nth-last-child(2) > :last-child {
  grid-column:2; display:grid !important;
  grid-template-columns:repeat(2,minmax(0,1fr)) !important;
  column-gap:10px;
}
[data-wtd-panels] > :last-child { grid-column:2 }
[data-wtd-panels] > :last-child > svg {
  max-width:min(100%,var(--wtd-chart,100%)) !important;
  height:auto !important;
  margin-inline:auto;
}
[data-wtd-panels="wide"] {
  grid-template-columns:clamp(180px,var(--wtd-figure),23%) minmax(0,1fr) minmax(0,40%) !important;
}
[data-wtd-panels="wide"] > :first-child { grid-column:1/3 }
[data-wtd-panels="wide"] > :nth-child(2) { grid-column:3 }
[data-wtd-panels="wide"] > :nth-last-child(2) > :first-child { grid-row:span 1 }
[data-wtd-panels="wide"] > :nth-last-child(2) > :last-child { align-self:center }
[data-wtd-panels="wide"] > :last-child { grid-column:3; align-self:center }
/* Below two readable columns the chart needs the entire row. */
[data-wtd-panels="narrow"] { grid-template-columns:42% minmax(0,1fr) !important; column-gap:8px; padding:6px }
[data-wtd-panels="narrow"] > :nth-last-child(2) > :first-child { grid-row:span 1 }
[data-wtd-panels="narrow"] > :nth-last-child(2) > :last-child { display:block !important }
[data-wtd-panels="narrow"] > :nth-last-child(2) > :last-child > *,
[data-wtd-panels="narrow"] > :last-child { margin-bottom:4px; padding:5px 6px }
[data-wtd-panels="narrow"] > :last-child { grid-column:1/-1 }
[data-wtd-panels] [data-wtd-caption] { translate:var(--wtd-shift) 0 }
`

export const panelScript = `
${labLayoutScript}
    // Never letterbox a diagram that computes pointer positions from its bounds.
    function fluid(el, view) {
      const r = el.getBoundingClientRect()
      return view?.width > 0 && view.height > 0 && r.height > 0 &&
        Math.abs(r.width * view.height / view.width - r.height) < 2 &&
        !['fixed','absolute','sticky'].includes(getComputedStyle(el).position) &&
        !/none|slice/.test(el.getAttribute('preserveAspectRatio') || '')
    }
    // A common lab has several slider rows, a full-width diagram and a table.
    // Only use empty horizontal space in this one-column, in-flow layout.
    function fitControls(svg, before, contentHeight) {
      const lab = svg.parentElement
      const view = svg.viewBox?.baseVal
      if (!lab?.matches('body > main[data-widget-lab]:not([data-widget-fixed])') ||
          lab.clientWidth < 700 || lab.querySelector('canvas,[data-widget-stage],[data-widget-fixed]') ||
          !fluid(svg,view) || view.width < view.height || view.width > view.height*2.5) return null
      const style = getComputedStyle(lab)
      if (style.display !== 'grid' || style.gridTemplateColumns.includes(' ') ||
          Array.from(lab.childNodes).some(n => n.nodeType === 3 && n.textContent.trim())) return null
      const items = Array.from(lab.children).filter(el => getComputedStyle(el).display !== 'none')
      const at = items.indexOf(svg)
      const controls = items.slice(0,at)
      if (at < 3 || at > 16 || controls.filter(el => el.matches('input[type=range]')).length < 2 ||
          !items.slice(at+1).some(el => el.matches('[data-grid],table')) || items.some(el => {
            const s = getComputedStyle(el)
            return s.gridColumn !== 'auto' || s.gridRow !== 'auto' || s.order !== '0' ||
              s.display === 'contents' || !['static','relative'].includes(s.position)
          })) return null
      const width = svg.getBoundingClientRect().width
      const target = Math.min(width-250, Math.max(Math.min(view.width,480),Math.min(width*.58,320*view.width/view.height)))
      if (target < 330) return null
      const reset = () => {
        lab.removeAttribute('data-wtd-split')
        lab.style.removeProperty('--wtd-rows')
        lab.style.removeProperty('--wtd-diagram')
      }
      lab.style.setProperty('--wtd-rows',String(at))
      lab.style.setProperty('--wtd-diagram',Math.floor(target)+'px')
      lab.setAttribute('data-wtd-split','')
      if (contentHeight() >= before-24 || !fluid(svg,view) ||
          [lab,...items].some(el => el.scrollWidth > el.clientWidth+1)) {
        reset()
        return null
      }
      return reset
    }
    function fitPanels(before, contentHeight) {
      if (!limit || before <= limit + 2 || innerWidth < 300) return null
      const controls = fitLongLab(before,contentHeight)
      if (controls) return controls
      const pair = Array.from(document.querySelectorAll('svg[viewBox]')).filter(svg =>
        !svg.ownerSVGElement && svg.getBoundingClientRect().width >= innerWidth * .25)
      if (pair.length === 1) return fitControls(pair[0],before,contentHeight)
      if (pair.length !== 2) return null
      const [main, chart] = pair
      const cell = main.parentElement, grid = cell?.parentElement
      const wrap = grid?.parentElement, side = cell?.nextElementSibling
      const panel = chart.parentElement
      if (!wrap || !side || cell.children.length !== 1 || grid.children.length !== 2 ||
          grid.nextElementSibling !== panel || wrap.lastElementChild !== panel ||
          wrap.clientWidth < 300 || getComputedStyle(wrap).display !== 'block' ||
          getComputedStyle(grid).display !== 'grid' || !['block','flex'].includes(getComputedStyle(side).display) ||
          side.children.length < 2 || side.children.length > 6 ||
          side.querySelector('svg,canvas,button,input,textarea,select,[contenteditable]')) return null
      const headers = Array.from(wrap.children).slice(0,-2)
      if (headers.length > 3 || headers.some(el => !el.querySelector('button,select,input'))) return null
      const box = main.viewBox?.baseVal, axis = chart.viewBox?.baseVal
      if (!fluid(main,box) || !fluid(chart,axis) || box.width > box.height*1.15 ||
          axis.width < axis.height*2 || chart.getBoundingClientRect().width < wrap.clientWidth*.65) return null
      const blocks = [wrap,cell,side,...side.children,panel,...headers]
      const overflow = () => blocks.some(el => el.scrollWidth > el.clientWidth+1 || el.scrollHeight > el.clientHeight+1)
      if (blocks.some(el => ['absolute','fixed','sticky'].includes(getComputedStyle(el).position))) return null
      const narrow = wrap.clientWidth < 610
      const paired = wrap.clientWidth >= 734 && headers.length === 2 && headers.every(el => getComputedStyle(el).display === 'flex' &&
        el.querySelector('button') && !el.querySelector('input,select,canvas,svg'))
      wrap.setAttribute('data-wtd-panels',narrow ? 'narrow' : paired ? 'paired' : 'stacked')
      wrap.style.setProperty('--wtd-figure','36%')
      // Measure the real toolbar rows (including wrapping) and the outer padding.
      const top = side.getBoundingClientRect().top + scrollY
      const bottom = Math.max(0, contentHeight() - Math.max(cell.getBoundingClientRect().bottom,
        panel.getBoundingClientRect().bottom) - scrollY)
      const width = Math.floor((limit-top-bottom-8)*box.width/box.height)
      wrap.style.setProperty('--wtd-figure',Math.max(0,width)+'px')
      const excess = contentHeight()-limit
      if (excess>0) {
        const available = Math.max(320,Math.floor(chart.getBoundingClientRect().width - excess*axis.width/axis.height))
        wrap.style.setProperty('--wtd-chart',available+'px')
      }
      // With very little vertical space, compare a single row of three
      // panels. Never keep a wider arrangement if it makes the document taller.
      const compact = contentHeight()
      if (paired && wrap.clientWidth >= 1060 && compact > limit * 1.1) {
        wrap.setAttribute('data-wtd-panels','wide')
        if (contentHeight() >= compact || overflow())
          wrap.setAttribute('data-wtd-panels','paired')
      }
      let caption = null
      const reset = () => {
        wrap.removeAttribute('data-wtd-panels')
        wrap.style.removeProperty('--wtd-figure')
        wrap.style.removeProperty('--wtd-chart')
        caption?.removeAttribute('data-wtd-caption')
        caption?.style.removeProperty('--wtd-shift')
      }
      if (contentHeight() >= before || !fluid(main,box) || !fluid(chart,axis) || overflow()) {
        reset()
        return null
      }
      // A standalone bottom caption sometimes starts midway across a viewBox.
      // Center it only if it fits intact and overflows the right edge.
      const last = main.lastElementChild
      if (last?.matches('text:not([id],[class],[transform])') && !last.children.length && last.getBBox) {
        const b = last.getBBox()
        if (b.y>box.y+box.height*.93 && b.width>box.width*.5 && b.width<box.width &&
            b.x+b.width>box.x+box.width && getComputedStyle(last).transform==='none') {
          caption = last
          last.setAttribute('data-wtd-caption','')
          last.style.setProperty('--wtd-shift',box.x+(box.width-b.width)/2-b.x+'px')
        }
      }
      return reset
    }
`

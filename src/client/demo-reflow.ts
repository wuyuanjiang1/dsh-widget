// Runs inside srcdoc. Let a tall figure share its row with both the readouts
// and the wide chart below. CSS placement keeps event targets, focus and timers.
export const panelStyles = `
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
    function fitPanels(before, contentHeight) {
      if (!limit || before <= limit + 2 || innerWidth < 300) return null
      const pair = Array.from(document.querySelectorAll('svg[viewBox]')).filter(svg =>
        !svg.ownerSVGElement && svg.getBoundingClientRect().width >= innerWidth * .25)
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
      // Never letterbox a plot that computes pointer positions from its bounds.
      // Only resize fluid SVGs whose box already matches the intrinsic ratio.
      function fluid(el, view) {
        const r = el.getBoundingClientRect()
        return view?.width > 0 && view.height > 0 && r.height > 0 &&
          Math.abs(r.width * view.height / view.width - r.height) < 2 &&
          !['fixed','absolute','sticky'].includes(getComputedStyle(el).position) &&
          !/none|slice/.test(el.getAttribute('preserveAspectRatio') || '')
      }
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

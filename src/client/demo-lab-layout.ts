// Long, single-column lab pages can have two independent groups. Keep the
// document order, event targets and SVG coordinate system intact. The outer
// measurement loop owns resetting these attributes on resize or "展开全部".
export const labLayoutCSS = String.raw`
[data-wtd-lab] { row-gap:9px }
[data-wtd-lab] > :is(div,h2,h3,hr,p,section) { margin-block:1px }
[data-wtd-lab] > hr { margin-block:3px }
[data-wtd-lab] > [data-widget-lines="2"] { min-block-size:2lh !important }
[data-wtd-lab] > [data-row] > output[data-value] { font-size:20px }
[data-wtd-lab] > [data-grid] > div > output[data-value]:last-child {
  display:block; min-block-size:2lh; overflow-wrap:anywhere; font-size:clamp(16px,10cqi,20px);
}
@media (max-width:440px) {
  [data-wtd-lab] > [data-widget-lines="2"] { min-block-size:3lh !important }
}
@container dsh-value (max-width:102px) {
  [data-wtd-lab] > [data-grid] > div > output[data-value]:last-child { min-block-size:3lh }
}
[data-wtd-lab="columns"] {
  display:block; columns:2; column-gap:24px; column-rule:1px solid var(--line);
}
[data-wtd-lab="columns"] > * { break-inside:avoid }
[data-wtd-lab="columns"] > :is(div,p,section,small,hr,input) { margin-block:0 10px !important }
[data-wtd-lab="columns"] > :is(small,input[type=range]) { display:block }
[data-wtd-lab="columns"] > [data-widget-lines="2"] { min-block-size:3lh !important }
[data-wtd-lab="columns"] > [data-wtd-break] { display:none }
[data-wtd-lab="columns"] > [data-wtd-break] + * { break-before:column }
[data-wtd-lab="diagram"] {
  grid-template-columns:minmax(0,var(--wtd-controls)) minmax(0,1fr);
  column-gap:16px;
}
[data-wtd-lab="diagram"] > * { grid-column:1/-1 }
[data-wtd-lab="diagram"] > [data-wtd-controls] { grid-column:1; align-self:center }
[data-wtd-lab="diagram"] > [data-wtd-label] { grid-row:var(--wtd-heading) }
[data-wtd-lab="diagram"] > [data-wtd-map] {
  grid-column:2; grid-row:calc(var(--wtd-heading) + 1) / span var(--wtd-lines);
  align-self:center;
}
`

export const labLayoutScript = `
    function fitLongLab(before, contentHeight) {
      const lab = document.querySelector('body > main[data-widget-lab]:not([data-widget-fixed])')
      if (!lab || lab.children.length < 9 || lab.children.length > 36 ||
          lab.querySelector('canvas,iframe,[data-widget-stage],[data-widget-fixed]') ||
          !lab.querySelector('input[type=range]') || !lab.querySelector(':scope > hr') ||
          lab.querySelectorAll('button').length < 3 || lab.querySelectorAll('output').length < 4) return null
      const layout = getComputedStyle(lab)
      if (layout.display !== 'grid' || layout.gridTemplateColumns.includes(' ') ||
          Array.from(lab.childNodes).some(n => n.nodeType === 3 && n.textContent.trim())) return null
      const rows = Array.from(lab.children).filter(el => getComputedStyle(el).display !== 'none')
      if (rows.some(el => {
        const s = getComputedStyle(el)
        return s.gridColumn !== 'auto' || s.gridRow !== 'auto' || s.order !== '0' ||
          !['static','relative'].includes(s.position) || s.display === 'contents'
      })) return null
      const hasInput = el => el.matches('button,input,select,textarea') || el.querySelector('button,input,select,textarea')
      const at = rows.findLastIndex((el,i) => el.matches('hr:not([id])') &&
        !rows.slice(i+1).some(hasInput) && rows.slice(i+1).some(e => e.matches('[data-grid]')))
      const graphs = rows.filter(e => e.matches('svg') || e.querySelector('svg[viewBox]')?.getBoundingClientRect().height > 150)
      const map = graphs.length === 1 && graphs[0]
      const chart = map && map.children.length === 1 && map.querySelector(':scope > svg[viewBox]')
      const heading = map && map.previousElementSibling
      const labelAt = rows.indexOf(heading)
      let start = labelAt
      while (start > 0 && rows[start-1].querySelector('button')) start--
      const panels = rows.slice(start,labelAt)
      const diagram = chart && heading?.matches('h2,h3,h4') && panels.length >= 2 && panels.length <= 5 &&
        chart.viewBox?.baseVal.width > chart.viewBox?.baseVal.height * 2 &&
        ['auto','scroll'].includes(getComputedStyle(map).overflowX)
      const columns = !graphs.length && at >= 4 && rows.length-at >= 4 &&
        rows[at].nextElementSibling === rows[at+1] && rows.slice(0,at).some(e => e.querySelector('button'))
      if (!diagram && !columns) return null

      const clear = () => {
        lab.removeAttribute('data-wtd-lab')
        if (columns) rows[at].removeAttribute('data-wtd-break')
        if (diagram) {
          for (const el of panels) el.removeAttribute('data-wtd-controls')
          heading.removeAttribute('data-wtd-label')
          map.removeAttribute('data-wtd-map')
          for (const key of ['--wtd-heading','--wtd-lines','--wtd-controls']) lab.style.removeProperty(key)
        }
      }
      const fits = () => lab.scrollWidth <= lab.clientWidth+1 &&
        rows.every(el => el === map || el.scrollWidth <= el.clientWidth+1)
      lab.setAttribute('data-wtd-lab','stack')
      const compact = contentHeight()
      const width = lab.clientWidth - parseFloat(layout.paddingLeft) - parseFloat(layout.paddingRight)
      if (columns && width >= 660) {
        rows[at].setAttribute('data-wtd-break','')
        lab.setAttribute('data-wtd-lab','columns')
        const middle = lab.getBoundingClientRect().left + lab.clientWidth/2
        const separated = rows.every((el,i) => {
          if (i===at) return true
          const r = el.getBoundingClientRect()
          return i < at ? r.right <= middle+1 : r.left >= middle-1
        })
        if (separated && fits() && contentHeight() < Math.min(before,compact)-24) return clear
        clear()
      } else if (diagram) {
        const min = Math.max(650,parseFloat(getComputedStyle(chart).minWidth)||0)
        const style = getComputedStyle(map)
        const frame = map.offsetWidth - map.clientWidth + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
        const side = Math.min(350,Math.floor(width-min-frame-16))
        if (side >= 260) {
          lab.style.setProperty('--wtd-controls',side+'px')
          lab.style.setProperty('--wtd-heading',String(start+1))
          lab.style.setProperty('--wtd-lines',String(panels.length))
          for (const el of panels) el.setAttribute('data-wtd-controls','')
          heading.setAttribute('data-wtd-label','')
          map.setAttribute('data-wtd-map','')
          lab.setAttribute('data-wtd-lab','diagram')
          if (fits() && chart.getBoundingClientRect().width >= min-1 &&
              map.scrollWidth <= map.clientWidth+1 && contentHeight() < Math.min(before,compact)-24) return clear
          clear()
        }
      }
      lab.setAttribute('data-wtd-lab','stack')
      if (fits() && compact < before-12) return clear
      clear()
      return null
    }
`

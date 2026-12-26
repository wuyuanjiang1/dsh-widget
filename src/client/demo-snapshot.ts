/** Runs before the demo. Answer only on the single-use port attached by the
 * parent. Never serialize the document, scripts, form data or editor contents. */
export const snapshotScript = String.raw`
(() => {
  function read() {
    const result = new Map()
    const tidy = s => (s || '').trim().replace(/\s+/g, ' ')
    const label = el => {
      const wrapper = el.labels?.[0] || el.closest('label')
      const caption = wrapper && Array.from(wrapper.childNodes)
        .filter(n => n.nodeType === 3 || n.nodeName === 'SPAN' && !n.children.length)
        .map(n => n.textContent).join(' ')
      return tidy(el.getAttribute('data-widget-label') || el.getAttribute('aria-label') || caption)
        .replace(/^拖动/, '').replace(/[：:]$/, '')
    }
    const add = (key, value) => {
      key = tidy(key)
      value = tidy(value)
      if (key && value && key.length <= 18 && value.length <= 32 &&
          !result.has(key) && result.size < 12) result.set(key, value)
    }
    const visible = el => el.getClientRects().length && !el.closest('[hidden],[aria-hidden=true],[contenteditable]') &&
      (el.checkVisibility ? el.checkVisibility({opacityProperty:true,visibilityProperty:true}) : getComputedStyle(el).visibility === 'visible')
    const visit = (selector, callback) => {
      const all = document.querySelectorAll(selector)
      for (let i=0;i<Math.min(100,all.length) && result.size<12;i++) {
        if (visible(all[i])) callback(all[i])
      }
    }
    visit('output,[data-widget-label]:is(span,b,strong,div)', el => {
      if (el.children.length === 0 && label(el)) add(label(el), el.textContent)
    })
    // Some demos mark the current step on a badge, while the jump buttons
    // themselves are plain actions. Keep the visible label, never infer a step.
    visit('span.badge,[role=status]', el => {
      const text=tidy(el.textContent)
      if (!el.children.length && /^第\s*\d{1,3}\s*\p{L}{1,6}\s*·\s*\p{L}{1,12}$/u.test(text))
        add('当前阶段',text)
    })
    visit('button[data-speed].sel,button[data-speed].selected,button[data-speed].active', el => {
      const text=tidy(el.textContent)
      if (/^\d+(?:\.\d+)?[×x]$/.test(text)) add('速度',text)
    })
    visit('button[aria-pressed=true],button[aria-selected=true],button.active,[role=tab][aria-selected=true],button[data-widget-label][aria-pressed]', el => {
      if (el.hasAttribute('data-widget-label') && el.hasAttribute('aria-pressed')) {
        add(label(el),el.getAttribute('aria-pressed') === 'true' ? '开' : '关')
        return
      }
      const name = tidy((el.querySelector('b,strong') || el).textContent)
      const phase=result.get('当前阶段')
      if (phase && name.includes('·') && phase.replace(/\s/g,'').startsWith(name.replace(/\s/g,''))) return
      if (name && Array.from(result.values()).some(value => value.endsWith(name))) return
      if (name.length<=14) add(el.hasAttribute('aria-pressed') ? name : '当前选项', el.hasAttribute('aria-pressed') ? '已选' : name)
    })
    // Older diagrams: two adjacent short cells, a caption followed by a
    // number or indicator. Do not copy arbitrary paragraphs or button text.
    const indicator = value => /^[+−\-±.\d↑↓]|^(开|关|启用|禁用|是|否|正转|反转|暂停|运行|停止|已|未|点火|换向|第\s*\d)/.test(value)
    // A single inline label followed by a bold indicator, e.g. 进气门：<b>关闭</b>.
    visit('span > b:only-child,span > strong:only-child', el => {
      const prev=el.previousSibling
      if (el.children.length || prev?.nodeType !== 3 || el.closest('button,label,pre,code') ||
          !visible(el.parentElement)) return
      const key=tidy(prev.textContent), value=tidy(el.textContent)
      if (/[：:]$/.test(key) && indicator(value)) add(key.slice(0,-1),value)
    })
    visit('span + b,span + strong,span + span,dt + dd,th + td,td + td', el => {
      const key = el.previousElementSibling
      if (el.parentElement.children.length !== 2 || el.children.length || key.children.length ||
          el.closest('button,label,pre,code') || !visible(key)) return
      const value = tidy(el.textContent)
      if (indicator(value)) add(key.textContent, value)
    })
    let index = 0
    const singleRange = document.querySelectorAll('input[type=range]').length===1
    visit('input[type=range],select,input[type=checkbox],input[type=radio]:checked,input[type=number][min][max],[role=slider],[role=switch]', el => {
      if (el.tagName === 'INPUT' && !['range','checkbox','radio','number'].includes(el.type)) return
      let value
      if (el.tagName === 'SELECT') value = el.selectedOptions[0]?.label
      else if (el.type === 'checkbox' || el.type === 'radio') value = el.checked ? '开' : '关'
      else if (el.getAttribute('role') === 'switch') {
        const checked = el.getAttribute('aria-checked')
        if (checked === 'true' || checked === 'false') value = checked === 'true' ? '开' : '关'
      } else if (el.type === 'number') {
        if (!el.hasAttribute('min') || !el.hasAttribute('max') || el.autocomplete || !Number.isFinite(el.valueAsNumber)) return
        value = String(el.valueAsNumber)
      }
      else value = el.getAttribute('aria-valuetext') || (el.type === 'range' ? el.value : el.getAttribute('aria-valuenow'))
      const key=label(el)
      // A lone anonymous scrubber may snap to half-steps while the adjacent
      // degree readout rounds to an integer. Prefer the visible, named value.
      if (!key && singleRange && el.type==='range' && Array.from(result.values()).some(v =>
          v===value+'°' || (/^-?\d+°$/.test(v) && Math.abs(Number(v.slice(0,-1))-Number(value))<=.5))) return
      add(key || (el.getAttribute('role') === 'switch' && !el.children.length && el.textContent) || '参数'+(++index), value)
    })
    visit('button', el => {
      const name = tidy(el.textContent)
      if (/^(暂停|播放|继续|恢复播放)$/.test(name)) add('播放状态',name === '暂停' ? '播放中' : '已暂停')
    })
    return Array.from(result)
  }
  addEventListener('message', e => {
    if (e.source !== parent || e.data?.type !== 'widget:snapshot' || !e.ports[0]) return
    e.stopImmediatePropagation()
    const port = e.ports[0]
    try { port.postMessage(read()) } catch { port.postMessage(null) }
    finally { port.close() }
  }, true)
})()
`

// The iframe is untrusted even though our own script normally fills the port.
// Exclude markup, draft commands, multi-line text and widget revision markers.
const short = /^[\p{L}\p{N} .,%％℃°′″×÷+−±\-()（）/↑↓→←·²³=、！–]+$/u
export function demoReading(data:unknown):string|null {
  if (!Array.isArray(data) || data.length>12) return null
  const values=new Map<string,string>()
  for (const pair of data) {
    if (!Array.isArray(pair) || pair.length!==2) return null
    const [key,value]=pair
    if (typeof key!=='string' || typeof value!=='string') return null
    if (key.length>18 || value.length>32 ||
        !short.test(key) || !short.test(value) || !key.trim() || !value.trim()) continue
    values.set(key.trim(),value.trim())
  }
  return Array.from(values,([k,v])=>v.startsWith(k+' ') ? v : k+' '+v).join('，')
}

export function demoDraft(title:string, reading:string) {
  const name=title.length<=48 && short.test(title) ? title : '交互演示'
  return '「'+name+'」'+(reading ? '点击时的读数为 '+reading+'。' : '未提供可读取的参数。')
}

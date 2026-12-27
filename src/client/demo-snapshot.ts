/** Runs before the demo. Answer only on the single-use port attached by the
 * parent. Never serialize the document, scripts, form data or editor contents. */
export const snapshotScript = String.raw`
(() => {
  function read() {
    const result = new Map()
    let overflow = false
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
      if (!key || !value || result.has(key)) return
      if (key.length > 18 || value.length > 32 || result.size >= 12) { overflow = true; return }
      result.set(key, value)
    }
    const visible = el => el.getClientRects().length && !el.closest('[hidden],[aria-hidden=true],[contenteditable]') &&
      (el.checkVisibility ? el.checkVisibility({opacityProperty:true,visibilityProperty:true}) : getComputedStyle(el).visibility === 'visible')
    // Scan bounded candidate sets in full so overflow past 12 can be reported
    // as partial instead of silently dropping lower-priority items.
    const visit = (selector, callback) => {
      const all = document.querySelectorAll(selector)
      for (let i=0;i<Math.min(100,all.length);i++) {
        if (visible(all[i])) callback(all[i])
      }
    }
    // 1. Explicitly named readouts first, then adjacent label/value cells. A
    // visible named readout (e.g. 594°) claims its key before any slider.
    visit('output[data-widget-label="选中对象"]', el => {
      if (!el.children.length) add(label(el), el.textContent)
    })
    visit('output,[data-widget-label]:is(span,b,strong,div)', el => {
      if (!label(el)) return
      if (!el.children.length) add(label(el), el.textContent)
      // A reading and its unit may be two inline spans. Only accept shallow,
      // visible text from a named output. Never collect nested forms or HTML.
      else if (el.matches('output[data-widget-label]') && el.children.length <= 3 &&
          Array.from(el.children).every(n => n.matches('span,small') && !n.children.length && visible(n))) {
        add(label(el), Array.from(el.childNodes).filter(n => n.nodeType === 3 || n.nodeType === 1)
          .map(n => n.textContent).join(' '))
      }
    })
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
    // 2. Key phase and selected speed readouts.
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
    // 3. Named sliders and controls before unnamed scrubbers, with decorative
    // toggle/state buttons last. Explicitly labelled toggle buttons count as
    // named controls.
    visit('button[data-widget-label][aria-pressed]', el => {
      add(label(el), el.getAttribute('aria-pressed') === 'true' ? '开' : '关')
    })
    const controlSelector = 'input[type=range],select,input[type=checkbox],input[type=radio]:checked,input[type=number][min][max],[role=slider],[role=switch]'
    const controls = []
    visit(controlSelector, el => { controls.push(el) })
    let index = 0
    const singleRange = document.querySelectorAll('input[type=range]').length===1
    for (const namedPass of [true,false]) {
      for (const el of controls) {
        if (el.tagName === 'INPUT' && !['range','checkbox','radio','number'].includes(el.type)) continue
        let key = label(el)
        if (!key && el.getAttribute('role') === 'switch' && !el.children.length) key = tidy(el.textContent)
        if ((key !== '') !== namedPass) continue
        let value
        if (el.tagName === 'SELECT') value = el.selectedOptions[0]?.label
        else if (el.type === 'checkbox' || el.type === 'radio') value = el.checked ? '开' : '关'
        else if (el.getAttribute('role') === 'switch') {
          const checked = el.getAttribute('aria-checked')
          if (checked === 'true' || checked === 'false') value = checked === 'true' ? '开' : '关'
        } else if (el.type === 'number') {
          if (!el.hasAttribute('min') || !el.hasAttribute('max') || el.autocomplete || !Number.isFinite(el.valueAsNumber)) continue
          value = String(el.valueAsNumber)
        }
        else value = el.getAttribute('aria-valuetext') || (el.type === 'range' ? el.value : el.getAttribute('aria-valuenow'))
        // A lone anonymous scrubber may snap to half-steps while the adjacent
        // degree readout rounds to an integer. Prefer the visible, named value.
        if (!key && singleRange && el.type==='range' && Array.from(result.values()).some(v =>
            v===value+'°' || (/^-?\d+°$/.test(v) && Math.abs(Number(v.slice(0,-1))-Number(value))<=.5))) continue
        add(key || '参数'+(++index), value)
      }
    }
    // 4. Decorative toggle / active buttons and transport buttons last.
    visit('button[aria-pressed=true],button[aria-selected=true],button.active,[role=tab][aria-selected=true]', el => {
      if (el.hasAttribute('data-widget-label')) return
      const name = tidy((el.querySelector('b,strong') || el).textContent)
      const phase=result.get('当前阶段')
      if (phase && name.includes('·') && phase.replace(/\s/g,'').startsWith(name.replace(/\s/g,''))) return
      if (name && Array.from(result.values()).some(value => value.endsWith(name))) return
      if (name.length<=14) add(el.hasAttribute('aria-pressed') ? name : '当前选项', el.hasAttribute('aria-pressed') ? '已选' : name)
    })
    visit('button', el => {
      const name = tidy(el.textContent)
      if (/^(暂停|播放|继续|恢复播放)$/.test(name)) add('播放状态',name === '暂停' ? '播放中' : '已暂停')
    })
    const fields = Array.from(result)
    return overflow ? {fields, partial:true} : fields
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
const short = /^[\p{L}\p{N} .,%％℃°′″×÷+−±\-()（）/↑↓→←·²³=、！–，：？。—]+$/u

export function readSnapshot(data:unknown):{reading:string;partial:boolean}|null {
  let list:unknown[]
  let partial = false
  let legacy = false
  if (Array.isArray(data)) {
    // Legacy protocol: unbounded arrays and non-string pairs are rejected.
    if (data.length>12) return null
    list = data
    legacy = true
  } else if (typeof data === 'object' && data !== null) {
    // New truncation envelope: exact {fields, partial} shape, nothing else.
    const keys = Object.keys(data)
    if (keys.length!==2 || !Object.hasOwn(data,'fields') || !Object.hasOwn(data,'partial')) return null
    const envelope = data as {fields:unknown;partial:unknown}
    if (!Array.isArray(envelope.fields) || envelope.fields.length>12 || typeof envelope.partial!=='boolean') return null
    list = envelope.fields
    partial = envelope.partial
  } else return null

  const values = new Map<string,string>()
  for (const pair of list) {
    if (!Array.isArray(pair) || pair.length!==2 || typeof pair[0]!=='string' || typeof pair[1]!=='string') {
      if (legacy) return null
      partial = true
      continue
    }
    const [key,value] = pair
    const k = key.trim(), v = value.trim()
    if (key.length>18 || value.length>32 || k.length>18 || v.length>32 ||
        !short.test(k) || !short.test(v) || !k || !v) {
      partial = true
      continue
    }
    if (values.has(k)) continue
    if (values.size>=12) { partial = true; break }
    values.set(k,v)
  }
  const reading = Array.from(values,([k,v])=>v.startsWith(k+' ') ? v : k+' '+v).join('，')
  return {reading,partial}
}

export function demoReading(data:unknown):string|null {
  const snapshot = readSnapshot(data)
  return snapshot ? snapshot.reading : null
}

export function demoDraft(title:string, reading:string) {
  const name=title.length<=48 && short.test(title.replace(/[:?]/g,' ')) && !title.includes('://') ? title : '交互演示'
  return '「'+name+'」'+(reading ? '点击时的读数为 '+reading+'。' : '我想继续了解这个演示。')
}

import { JSDOM } from 'jsdom'
const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true })
for (const [k, v] of Object.entries({ window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, SVGSVGElement: dom.window.SVGSVGElement, Element: dom.window.Element, Node: dom.window.Node, getComputedStyle: dom.window.getComputedStyle, requestAnimationFrame: (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 0), ResizeObserver: class { observe(){} disconnect(){} } })) {
  try { Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }) } catch { /* navigator etc. */ }
}
const React = await import('react')
const { createRoot } = await import('react-dom/client')
const { act } = await import('react')
const { PlotView } = await import('../src/client/views.tsx')
const spec = { type:'plot', expr:'a*exp(-b*x)*sin(c*x)', params:[{name:'a',value:1,min:0,max:3,step:0.01,label:'a'},{name:'b',value:0.15,min:0,max:1,step:0.01,label:'b'},{name:'c',value:2,min:0.5,max:6,step:0.01,label:'c'}], xMin:0, xMax:20, yMin:-1.5, yMax:1.5 }
const host = document.createElement('div'); document.body.appendChild(host)
const root = createRoot(host)
const errors: unknown[] = []
const origErr = console.error; console.error = (...a: unknown[]) => { errors.push(a.map(String).join(' ')); }
await act(async () => { root.render(React.createElement(PlotView, { spec })) })
const before = host.querySelector('path.curve')?.getAttribute('d')?.length ?? 0
console.log('initial curve path length:', before)
const sliders = host.querySelectorAll('input[type=range]')
console.log('sliders:', sliders.length)
// 模拟拖动 b 到 0.99
const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!
for (const v of ['0.5', '0.99', '0.01']) {
  await act(async () => { setter.call(sliders[1], v); sliders[1].dispatchEvent(new dom.window.Event('input', { bubbles: true })) })
  const len = host.querySelector('path.curve')?.getAttribute('d')?.length ?? 0
  console.log(`after b=${v}: curve length=${len}  text="${host.querySelector('text[y="120"]')?.textContent ?? ''}"`)
}
console.log('console.error calls:', errors.length)
for (const e of errors.slice(0,3)) console.log('  ERR:', e.slice(0,300))

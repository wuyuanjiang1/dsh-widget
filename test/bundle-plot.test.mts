import { JSDOM } from 'jsdom'
import assert from 'node:assert/strict'
const dom = new JSDOM('<!doctype html><html><body><div class="md-code-block"><pre><code class="language-widget"></code></pre></div></body></html>', { pretendToBeVisual: true, runScripts: 'outside-only' })
const w = dom.window as any
for (const [k, v] of Object.entries({ window: w, document: w.document, HTMLElement: w.HTMLElement, Element: w.Element, Node: w.Node, MutationObserver: w.MutationObserver, getComputedStyle: w.getComputedStyle, requestAnimationFrame: (cb: any) => setTimeout(() => cb(Date.now()), 0) })) {
  try { Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }) } catch {}
}
// 浏览器端的模块表：React 来自项目 node_modules（与宿主 external 等价）
const React = await import('react'); const RDC = await import('react-dom/client')
const table: Record<string, any> = { 'react': React, 'react-dom/client': RDC, 'react/jsx-runtime': await import('react/jsx-runtime') }
let pluginFactory: any = null
w.__ModuleLoader__ = { load: (m: any) => { pluginFactory = m.factory } }
w.eval(`var module={exports:{}}; var exports=module.exports;`)
const code = (await import('node:fs')).readFileSync('lib/client.js', 'utf8')
w.eval(code)
const fakeRequire = (id: string) => { if (id === '@deepseek-ai/cordis') return {}; if (table[id]) return table[id]; throw new Error('unexpected require ' + id) }
const mod = { exports: {} as any }
;(w as any).module = mod; (w as any).exports = mod.exports
const plugin = pluginFactory(fakeRequire)
console.log('plugin keys:', Object.keys(plugin), '| inject:', plugin.inject)
// 挂载真实 DOM
const spec = JSON.stringify({ type:'plot', title:'阻尼振动', expr:'a*exp(-b*x)*sin(c*x)', params:[{name:'a',value:1,min:0,max:3,label:'初始振幅 a'},{name:'b',value:0.15,min:0,max:1,step:0.01,label:'阻尼 b'},{name:'c',value:2,min:0.5,max:6,step:0.01,label:'角频率 c'}], xMin:0, xMax:20, yMin:-1.5, yMax:1.5 })
;(w.document.querySelector('code') as any).textContent = spec
const ctx: any = { sessions: { scope: () => null }, get: () => undefined }
const dispose = plugin.apply(ctx)
await new Promise(r => setTimeout(r, 400))
const host = w.document.querySelector('.wt-host')
console.log('mounted host:', !!host)
const curve = host?.querySelector('path.curve')
assert.match(curve?.getAttribute('d') ?? '', /^M.+L/, '构建产物没有绘制函数曲线')
console.log('curve path:', curve ? curve.getAttribute('d')!.slice(0, 60) + '…' : 'MISSING')
const texts = [...(host?.querySelectorAll('text') ?? [])].map((t: any) => t.textContent)
console.log('texts:', texts.join(' | '))
dispose()

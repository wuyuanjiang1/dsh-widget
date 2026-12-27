import { JSDOM } from 'jsdom'
import assert from 'node:assert/strict'
const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true, runScripts: 'outside-only' })
const w = dom.window as any
for (const [k, v] of Object.entries({ window: w, document: w.document, HTMLElement: w.HTMLElement, Element: w.Element, Node: w.Node, MutationObserver: w.MutationObserver, getComputedStyle: w.getComputedStyle, requestAnimationFrame: (cb: any) => setTimeout(() => cb(Date.now()), 0) })) {
  try { Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }) } catch {}
}
const React = await import('react'); const RDC = await import('react-dom/client')
const table: Record<string, any> = { 'react': React, 'react-dom/client': RDC, 'react/jsx-runtime': await import('react/jsx-runtime') }
const jsx = await import('react/jsx-runtime'); table['react/jsx-runtime'] = jsx
let factory: any = null; w.__ModuleLoader__ = { load: (m: any) => { factory = m.factory } }
w.eval(`var module={exports:{}}; var exports=module.exports;`)
w.eval((await import('node:fs')).readFileSync('lib/client.js', 'utf8'))
const plugin = factory!((id: string) => table[id] ?? {})
;(w as any).console = console

const cases: [string, unknown][] = [
  ['分拣线', {type:'flow',mode:'line',autoplay:false,stations:[{id:8},{id:17,next:[8]},{id:43,next:[8]}]}],
  ['门诊', {type:'flow',mode:'queue',autoplay:false,stations:[{id:11},{id:27}]}],
  ['半加器', { type:'graph', title:'半加器', layout:{kind:'layered'}, nodes:[{id:'A',shape:'pill',label:'A'},{id:'B',shape:'pill',label:'B'},{id:'x1',gate:'xor',label:'S'},{id:'a1',gate:'and',label:'C'},{id:'S',shape:'pill',label:'S'},{id:'C',shape:'pill',label:'C'}], edges:[{from:'A',to:'x1',slot:0},{from:'B',to:'x1',slot:1},{from:'A',to:'a1',slot:0},{from:'B',to:'a1',slot:1},{from:'x1',to:'S'},{from:'a1',to:'C'}] }],
  ['思维导图', { type:'graph', title:'思维导图', layout:{kind:'tree',dir:'LR'}, nodes:[{id:'root',shape:'round',label:'中心',fill:'primary',color:'primary'},{id:'a',shape:'round',label:'分支A'},{id:'b',shape:'round',label:'分支B'},{id:'a1',shape:'text',label:'A1'},{id:'a2',shape:'text',label:'A2'},{id:'b1',shape:'text',label:'B1'}], edges:[{from:'root',to:'a'},{from:'root',to:'b'},{from:'a',to:'a1'},{from:'a',to:'a2'},{from:'b',to:'b1'}] }],
  ['波面图', { type:'prims', items:[{p:'circle',cx:120,cy:120,r:60,stroke:'primary',fill:'none',sw:2},{p:'circle',cx:120,cy:120,r:35,stroke:'primary',fill:'none',sw:2},{p:'circle',cx:120,cy:120,r:5,fill:'text'},{p:'line',x1:120,y1:120,x2:120,y2:40,stroke:'danger',sw:2,arrow:'end'},{p:'line',x1:120,y1:120,x2:200,y2:120,stroke:'danger',sw:2,arrow:'end'},{p:'text',x:120,y:200,t:'球面波',anchor:'middle',size:13,weight:'bold'}] }],
]
const blocks = cases.map(([, spec]) => { const block = w.document.createElement('div'); block.className = 'md-code-block'; block.innerHTML = `<pre><code>${JSON.stringify(spec).replace(/</g,'&lt;')}</code></pre>`; w.document.body.appendChild(block); return block })
const ctx: any = { sessions: { scope: () => null }, get: () => undefined }
let dispose: (() => void) | undefined
try { dispose = plugin.apply(ctx) } catch (e) { console.log('✗ apply threw:', (e as Error).message); process.exit(1) }
// Separate React roots can mount on different turns under load. Wait only
// for the actual output, with a deadline so a missing renderer still fails.
const deadline=Date.now()+3000
while (Date.now()<deadline && blocks.some((block,i)=>{
  const host=block.previousElementSibling
  const type=(cases[i][1] as {type:string}).type
  if (type==='flow') return !host?.querySelector('.wt-flow [data-station]')
  if (cases[i][0]==='思维导图') return host?.querySelectorAll('.wtm-lines path').length!==5
  return !host?.querySelector('svg.wt-prims')
})) await new Promise(r=>setTimeout(r,20))
for (const [name] of cases) {
  const host = blocks[cases.findIndex(c => c[0] === name)]!.previousElementSibling as Element | null
  const svg = host?.querySelector('svg.wt-prims')
  const n = svg ? svg.querySelectorAll('path,circle,rect,line,polygon,text').length : 0
  const diag = host?.querySelector('.wt-diag')?.textContent
  assert.ok(host && !diag, name + ' 未挂载或显示诊断 ' + (diag ?? ''))
  if (name==='门诊' || name==='分拣线') {
    assert.equal(host.querySelectorAll('[data-station]').length,name==='门诊'?2:3)
    assert.equal(host.querySelector('.wt-flow')?.getAttribute('data-playing'),'false')
    assert.ok(host.querySelector(name==='门诊'?'.wt-f-queue':'.wt-f-line svg path'))
    console.log('✓ '+name+'  内置流程组件已挂载')
    continue
  }
  if (name==='思维导图') {
    assert.equal(host.querySelector('.wtm-root')?.textContent, '中心')
    assert.equal(host.querySelectorAll('.wtm-node').length, 5)
    assert.equal(host.querySelectorAll('.wtm-lines path').length, 5)
    console.log('✓ 思维导图  1 个根、5 个节点和 5 条连线')
    continue
  }
  assert.ok(svg && n>0, name+' 缺少 SVG 图元')
  console.log(`${host && svg && n > 0 ? '✓' : '✗'} ${name}  ${svg ? `svg ${n} 个元素, viewBox=${svg.getAttribute('viewBox')}` : ''}${diag ? '  DIAG: ' + diag : ''}`)
}
dispose?.()
process.exit(0)

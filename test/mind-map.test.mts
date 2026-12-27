import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { compileGraph, validateGraph } from '../src/shared/graph.ts'
import { validateFenceBody } from '../src/host/repair.ts'

const dom = new JSDOM('<main></main>', { pretendToBeVisual: true })
const w = dom.window
Object.assign(globalThis, { window:w, document:w.document, HTMLElement:w.HTMLElement, Node:w.Node, IS_REACT_ACT_ENVIRONMENT:true })
const {act, createElement:h} = await import('react')
const {createRoot} = await import('react-dom/client')
const {fireEvent} = await import('@testing-library/react')
const {GraphView} = await import('../src/client/prim-view.tsx')
const main = document.querySelector('main')!
const app = createRoot(main)
const spec = {
  type:'graph', layout:{kind:'mindmap'},
  nodes:['a','b','root','c','d','e'].map(id => ({id, label:id})),
  edges:[{from:'root',to:'b'},{from:'root',to:'a'},{from:'a',to:'c'},{from:'b',to:'d'},{from:'d',to:'e'}],
}
const valid = validateGraph(spec)
assert.ok(valid.ok)
assert.equal(compileGraph(valid.spec).prims.length > 0, true)
assert.equal(validateFenceBody(JSON.stringify(spec)).ok, true)
for (const invalid of [
  {edges:spec.edges.slice(1)},
  {edges:[...spec.edges, {from:'c',to:'root'}]},
  {edges:[...spec.edges, {from:'b',to:'c'}]},
  {edges:[...spec.edges.slice(0,3), {from:'d',to:'e'}, {from:'e',to:'d'}]},
  {edges:spec.edges.map(e => ({...e,label:'边'}))},
  {state:{}},
]) assert.equal(validateFenceBody(JSON.stringify({...spec,...invalid})).ok, false)

const node = (id:string) => main.querySelector<HTMLElement>(`[data-topic="${id}"]`)
const button = (name:string) => [...main.querySelectorAll('button')].find(b => b.textContent === name || b.getAttribute('aria-label') === name)!
const visible = () => [...main.querySelectorAll<HTMLElement>('[data-topic]')].map(el => el.dataset.topic)
const show = async (data:unknown) => {
  const parsed = validateGraph(data)
  assert.ok(parsed.ok)
  await act(async () => app.render(h(GraphView,{key:JSON.stringify(data),spec:parsed.spec,onAction:()=>{}})))
}
await show(spec)
assert.deepEqual(visible(),['root','b','d','a','c'])
assert.equal(main.querySelectorAll('path[data-from][d]').length,4)
fireEvent.click(node('b')!)
assert.equal(node('b')!.getAttribute('aria-expanded'),'false')
fireEvent.click(button('逐支讲解'))
assert.deepEqual(visible(),['root','b','d','e','a'])
assert.equal(button('上一分支').disabled,true)
fireEvent.click(node('d')!)
assert.equal(node('e'),null)
fireEvent.keyDown(button('结束讲解'),{key:'ArrowRight'})
assert.deepEqual(visible(),['root','b','a','c'])
assert.equal(button('下一分支').disabled,true)
fireEvent.click(button('上一分支'))
assert.ok(node('e'))
fireEvent.keyDown(button('结束讲解'),{key:'Escape'})
assert.deepEqual(visible(),['root','b','a','c'])
fireEvent.click(button('全部展开'))
assert.equal(visible().length,6)
fireEvent.click(button('收起分支'))
assert.deepEqual(visible(),['root','b','a'])
await show({...spec,title:'思维导图',layout:{kind:'tree'}})
assert.ok(node('root'))
await show({...spec,title:'组织结构',layout:{kind:'tree'}})
assert.equal(node('root'),null)
assert.ok(main.querySelector('svg.wt-prims'))
await show({...spec,nodes:[{id:'root'}],edges:[]})
assert.deepEqual(visible(),['root'])
// A single root can be exported, but has no branch or presentation controls.
assert.deepEqual([...main.querySelectorAll('button')].map(el=>el.getAttribute('aria-label')),['导出图片'])
await act(async () => app.unmount())
w.close()
console.log('Mind map validation, branching, presentation, restoration and legacy rendering passed')

import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<main></main>', { pretendToBeVisual: true })
const w = dom.window
Object.assign(globalThis, { window:w, document:w.document, HTMLElement:w.HTMLElement, Node:w.Node, IS_REACT_ACT_ENVIRONMENT:true })
const {act, createElement:h} = await import('react')
const {createRoot} = await import('react-dom/client')
const {fireEvent} = await import('@testing-library/react')
const {GraphView} = await import('../src/client/prim-view.tsx')
const {SelectionContext} = await import('../src/client/use-selection.ts')
const main = document.querySelector('main')!
const app = createRoot(main)
const spec = {
  type:'graph', layout:{kind:'mindmap'},
  nodes:['a','b','root','c','d','e','f'].map(id => ({id, label:id})),
  edges:[{from:'root',to:'b'},{from:'root',to:'a'},{from:'a',to:'c'},{from:'b',to:'d'},{from:'d',to:'e'},{from:'d',to:'f'}],
}

const node = (id:string) => main.querySelector<HTMLElement>(`[data-topic="${id}"]`)
const button = (name:string) => [...main.querySelectorAll('button')].find(b => b.textContent === name || b.getAttribute('aria-label') === name)!
const visible = () => [...main.querySelectorAll<HTMLElement>('[data-topic]')].map(el => el.dataset.topic)
const key = (target:Element, k:string) => fireEvent.keyDown(target,{key:k})

await act(async () => app.render(h(GraphView,{spec:spec as never,onAction:()=>{}})))

// 普通模式折叠写入 string[] 形式的 closed，全部展开/收起分支同步更新。
assert.deepEqual(visible(),['root','b','d','a','c'])
fireEvent.click(node('b')!)
assert.deepEqual(visible(),['root','b','a','c'])
assert.equal(node('b')!.getAttribute('aria-expanded'),'false')
fireEvent.click(button('全部展开'))
assert.equal(visible().length,7)
fireEvent.click(button('收起分支'))
assert.deepEqual(visible(),['root','b','a'])
fireEvent.click(button('全部展开'))
assert.equal(visible().length,7)
fireEvent.click(node('a')!)
assert.deepEqual(visible(),['root','b','d','e','f','a'])

// 讲解进度与讲解折叠独立于普通折叠，切换分支重置讲解折叠，结束后还原普通折叠。
fireEvent.click(button('逐支讲解'))
assert.deepEqual(visible(),['root','b','d','e','f','a'])
assert.equal(button('上一分支').disabled,true)
fireEvent.click(node('d')!)
assert.deepEqual(visible(),['root','b','d','a'])
fireEvent.click(node('d')!)
assert.ok(node('e') && node('f'))
key(button('结束讲解'),'ArrowRight')
assert.deepEqual(visible(),['root','b','a','c'])
assert.equal(button('下一分支').disabled,true)
fireEvent.click(button('上一分支'))
assert.ok(node('e') && node('f'))
assert.equal(node('b')!.getAttribute('aria-expanded'),'true')
key(button('结束讲解'),'ArrowRight')
key(button('结束讲解'),'ArrowLeft')
assert.ok(node('d'))
key(button('结束讲解'),'Escape')
assert.deepEqual(visible(),['root','b','d','e','f','a'])
assert.equal(node('a')!.getAttribute('aria-expanded'),'false')

// 普通折叠未被讲解过程修改；再进入讲解并点击结束讲解同样还原。
fireEvent.click(button('逐支讲解'))
fireEvent.click(node('b')!)
assert.deepEqual(visible(),['root','b','a'])
fireEvent.click(button('结束讲解'))
assert.deepEqual(visible(),['root','b','d','e','f','a'])

await act(async () => app.unmount())

// SelectionContext.Provider：initial 恢复普通与讲解状态、change 上报变更且不修改传入数组。
const initialClosed = Object.freeze(['a'])
const initialGuideClosed = Object.freeze(['c'])
const initial = Object.freeze({ closed: initialClosed, guide: Object.freeze({ step: 1, closed: initialGuideClosed }) })
const changes: [string,unknown][] = []
const app2 = createRoot(main)
await act(async () => app2.render(h(SelectionContext.Provider, {
  value: { initial, change: (name,value) => { changes.push([name,value]) } },
}, h(GraphView,{spec:spec as never,onAction:()=>{}}))))
assert.deepEqual(visible(),['root','b','a','c'])
assert.equal(node('a')!.getAttribute('aria-expanded'),'true')
assert.ok(button('上一分支'))
assert.deepEqual(changes,[])

fireEvent.click(button('上一分支'))
assert.deepEqual(visible(),['root','b','d','e','f','a'])
assert.deepEqual(changes,[['guide',{step:0,closed:[]}]])
changes.length = 0
fireEvent.click(button('结束讲解'))
assert.deepEqual(changes,[['guide',null]])
assert.deepEqual(visible(),['root','b','d','e','f','a'])
assert.equal(node('a')!.getAttribute('aria-expanded'),'false')

changes.length = 0
fireEvent.click(node('b')!)
assert.deepEqual(changes,[['closed',['a','b']]])
assert.ok(Array.isArray(changes[0]![1]))
assert.deepEqual([...initialClosed],['a'])
assert.deepEqual([...initialGuideClosed],['c'])
assert.equal(initial.guide.step,1)

await act(async () => app2.unmount())
w.close()
console.log('Mind map selection-backed collapse and guide state passed')

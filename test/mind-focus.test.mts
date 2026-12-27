import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { mindTree } from '../src/shared/graph.ts'
import { focusPath } from '../src/client/mind-focus.ts'

const treeSpec = {
  nodes: [
    { id: 'root', label: '根主题' },
    { id: 'b1', label: '左支' }, { id: 'b2', label: '右支' },
    { id: 'p1', label: '同名定义' }, { id: 'p2', label: '同名定义' },
    { id: 'l1', label: '同名叶子' }, { id: 'l2', label: '同名叶子' },
    { id: 'm1', label: '中层' },
  ],
  edges: [
    { from: 'root', to: 'b1' }, { from: 'root', to: 'b2' },
    { from: 'b1', to: 'p1' }, { from: 'b2', to: 'p2' },
    { from: 'p1', to: 'l1' }, { from: 'p2', to: 'l2' },
    { from: 'b1', to: 'm1' },
  ],
}
const root = mindTree(treeSpec.nodes, treeSpec.edges)!
assert.ok(root)
const [b1, b2] = root.children
const [p1, m1] = b1!.children
const [p2] = b2!.children
const l1 = p1!.children[0]!
const l2 = p2!.children[0]!

assert.deepEqual(focusPath(root, 'l1', []), [root, b1, p1, l1])
assert.deepEqual(focusPath(root, 'root', []), [root])
assert.deepEqual(focusPath(root, 'l2', [], 1), [root, b2, p2, l2])
for (const bad of [undefined, null, '', 0, 42, {}, [], ['l1'], true, Symbol('x'), 'missing', '__proto__', 'constructor']) {
  assert.deepEqual(focusPath(root, bad, []), [], `invalid id ${String(bad)}`)
}
// Collapsing a node hides its children, while the node itself stays visible.
assert.deepEqual(focusPath(root, 'l1', ['p1']), [])
assert.deepEqual(focusPath(root, 'l1', ['b1']), [])
assert.deepEqual(focusPath(root, 'p1', ['p1']), [root, b1, p1])
assert.deepEqual(focusPath(root, 'l2', ['p1']), [root, b2, p2, l2], 'closed branch must not hide same-named node in open branch')
// Guide step mismatch.
assert.deepEqual(focusPath(root, 'l1', [], 1), [])
assert.deepEqual(focusPath(root, 'l1', [], 0)?.map(n => n.id), ['root', 'b1', 'p1', 'l1'])
assert.deepEqual(focusPath(root, 'm1', [], 0)?.map(n => n.id), ['root', 'b1', 'm1'])
assert.deepEqual(focusPath(root, 'b2', [], 0), [])
assert.deepEqual(focusPath(root, 'l1', [], -1), [])
assert.deepEqual(focusPath(root, 'l1', [], 2), [])
assert.deepEqual(focusPath(root, 'l1', [], 0.5), [])
assert.deepEqual(focusPath(root, 'l1', [], NaN), [])

// UI integration
const dom = new JSDOM('<main></main>', { pretendToBeVisual: true })
const w = dom.window
Object.assign(globalThis, { window: w, document: w.document, HTMLElement: w.HTMLElement, Node: w.Node, IS_REACT_ACT_ENVIRONMENT: true })
const { act, createElement: h } = await import('react')
const { createRoot } = await import('react-dom/client')
const { fireEvent } = await import('@testing-library/react')
const { GraphView } = await import('../src/client/prim-view.tsx')
const { SelectionContext } = await import('../src/client/use-selection.ts')
const main = document.querySelector('main')!
const app = createRoot(main)

const spec = { type: 'graph', layout: { kind: 'mindmap' }, ...treeSpec }
const node = (id: string) => main.querySelector<HTMLElement>(`[data-topic="${id}"]`)
const button = (name: string) => [...main.querySelectorAll<HTMLButtonElement>('button')]
  .find(b => b.textContent === name || b.getAttribute('aria-label') === name)!
const changes: [string, unknown][] = []
let initial: Record<string, unknown> = {}
const render = async () => {
  await act(async () => app.render(h(SelectionContext.Provider, {
    value: { initial, change: (name, value) => { changes.push([name, value]) } },
  }, h(GraphView, { spec: spec as never, onAction: () => {} }))))
}
const pathText = () => main.querySelector('.wtm-focus-path')?.textContent

await render()
assert.deepEqual(changes, [], 'initial render must not write focus records')
assert.equal(main.querySelector('.wtm-focus'), null)

// Expand default-collapsed depth-2 parents so leaves are visible.
assert.equal(node('l1'), null)
fireEvent.click(node('p1')!)
fireEvent.click(node('p2')!)
assert.ok(node('l1') && node('l2'))
changes.length = 0

// Leaf click selects and toggles off; same labels in different branches stay distinct.
fireEvent.click(node('l1')!)
assert.deepEqual(changes, [['focus', 'l1']])
assert.equal(node('l1')!.getAttribute('aria-pressed'), 'true')
assert.equal(pathText(), '根主题 › 左支 › 同名定义 › 同名叶子')
changes.length = 0
fireEvent.click(node('l1')!)
assert.deepEqual(changes, [['focus', null]])
assert.equal(main.querySelector('.wtm-focus'), null)

changes.length = 0
fireEvent.click(node('l2')!)
assert.deepEqual(changes, [['focus', 'l2']])
assert.equal(node('l1')!.getAttribute('aria-pressed'), 'false')
assert.equal(pathText(), '根主题 › 右支 › 同名定义 › 同名叶子')
changes.length = 0

// The count belongs to expand/collapse, the adjacent target selects without collapsing.
assert.ok(node('b1')!.querySelector('.wtm-count'))
fireEvent.click(node('b1')!)
assert.deepEqual(changes, [['closed', ['b1']]])
assert.equal(node('b1')!.getAttribute('aria-expanded'), 'false')
assert.equal(pathText(), '根主题 › 右支 › 同名定义 › 同名叶子', 'collapsing other branch keeps selection')
changes.length = 0
fireEvent.click(button('全部展开'))
assert.equal(node('l1') && node('b1')!.getAttribute('aria-expanded') === 'true', true)
changes.length = 0

fireEvent.click(button('选中 左支'))
assert.deepEqual(changes, [['focus', 'b1']])
assert.equal(node('b1')!.getAttribute('aria-expanded'), 'true', 'picking branch does not collapse it')
assert.equal(pathText(), '根主题 › 左支')
changes.length = 0

// Collapsing the selected node itself keeps it visible and selected; hiding a descendant clears focus.
assert.equal(pathText(), '根主题 › 左支')
fireEvent.click(node('m1')!)
assert.equal(pathText(), '根主题 › 左支 › 中层')
changes.length = 0
fireEvent.click(node('b1')!) // collapse ancestor of m1
assert.ok(changes.some(([k, v]) => k === 'focus' && v === null), 'expected focus cleared')
assert.equal(main.querySelector('.wtm-focus'), null)
changes.length = 0

// Guide mode: switching branches drops focus outside the presented branch; Esc clears focus first.
fireEvent.click(node('b1')!) // reopen b1
fireEvent.click(node('l1')!)
changes.length = 0
fireEvent.click(button('逐支讲解'))
assert.equal(pathText(), '根主题 › 左支 › 同名定义 › 同名叶子')
fireEvent.keyDown(button('结束讲解'), { key: 'ArrowRight' })
assert.ok(changes.some(([k, v]) => k === 'guide' && (v as { step: number }).step === 1))
assert.ok(changes.some(([k, v]) => k === 'focus' && v === null))
assert.equal(main.querySelector('.wtm-focus'), null)
changes.length = 0
fireEvent.click(button('选中 左支'))
assert.equal(pathText(), '根主题 › 左支')
assert.deepEqual(changes, [['guide', {step:0,closed:[]}], ['focus', 'b1']])
changes.length = 0
fireEvent.click(button('选中 右支'))
assert.deepEqual(changes, [['guide', {step:1,closed:[]}], ['focus', 'b2']])
changes.length = 0
fireEvent.keyDown(button('结束讲解'), { key: 'Escape' })
assert.deepEqual(changes, [['focus', null]])
assert.ok(button('结束讲解'), 'first Escape only clears selection during guide')
changes.length = 0
fireEvent.keyDown(button('结束讲解'), { key: 'Escape' })
assert.deepEqual(changes, [['guide', null]])
assert.equal(main.querySelector('.wtm-focus'), null)

// Clear entry button.
fireEvent.click(node('m1')!)
changes.length = 0
fireEvent.click(button('取消节点选择'))
assert.deepEqual(changes, [['focus', null]])
assert.equal(main.querySelector('.wtm-focus'), null)

await act(async () => app.unmount())

// Restored valid focus renders without writing a record.
changes.length = 0
const app2 = createRoot(main)
initial = { closed: [], focus: 'l2' }
await act(async () => app2.render(h(SelectionContext.Provider, {
  value: { initial, change: (name, value) => { changes.push([name, value]) } },
}, h(GraphView, { spec: spec as never, onAction: () => {} }))))
assert.equal(pathText(), '根主题 › 右支 › 同名定义 › 同名叶子')
assert.equal(node('l2')!.getAttribute('aria-pressed'), 'true')
assert.deepEqual(changes, [])

await act(async () => app2.unmount())
w.close()
console.log('Mind map focusPath and selection interaction passed')

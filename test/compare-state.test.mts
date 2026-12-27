import assert from 'node:assert/strict'
import { test } from 'node:test'
import { selectionSpec } from '../src/client/selection-spec.ts'
import { displacement } from '../src/client/plot-view.tsx'
import { plotNumber, plotValue } from '../src/shared/protocol.ts'

test('阻尼：capture、ζ=0.3 自选对照与当前 ζ=1.5 在同一 τ 的读数与差值', () => {
  const sel = selectionSpec({ type: 'damping', ratio: 0.3, title: '阻尼对照' })!
  assert.equal(sel.capture?.({ ratio: 0.8 }), 0.8)
  assert.equal(sel.capture?.({ ratio: -1 }), 0.3)
  assert.equal(sel.capture?.({ ratio: 4 }), 0.3)

  const at = 4.5
  const values = sel.restore({ ratio: 1.5, at, baseline: 0.3 })
  assert.deepEqual(values, { ratio: 1.5, at, baseline: 0.3 })
  const main = plotValue(displacement(1.5, at))
  const other = plotValue(displacement(0.3, at))
  const diff = plotValue(Math.abs(displacement(1.5, at) - displacement(0.3, at)))
  const text = sel.describe(values)
  assert.ok(text.includes('阻尼比 ζ = 1.5（初始 0.3）'))
  assert.ok(text.includes('τ = ' + plotNumber(at)))
  assert.ok(text.includes('过阻尼位移 = ' + main))
  assert.ok(text.includes('自选对照 ζ = 0.3'))
  assert.ok(text.includes('对照位移 = ' + other))
  assert.ok(text.includes('差值 = ' + diff))
  assert.ok(!text.includes('临界阻尼'))
})

test('阻尼：0 值对照有效、临界阻尼对照的省略规则、错误持久值清理与同类更新继承', () => {
  const sel = selectionSpec({ type: 'damping', ratio: 0.4 })!
  const zero = sel.restore({ ratio: 0.7, at: 2, baseline: 0 })
  assert.deepEqual(zero, { ratio: 0.7, at: 2, baseline: 0 })
  const zeroText = sel.describe(zero)
  assert.ok(zeroText.includes('自选对照 ζ = 0'))
  assert.ok(zeroText.includes('对照位移 = ' + plotValue(displacement(0, 2))))
  assert.ok(zeroText.includes('差值 = ' + plotValue(Math.abs(displacement(0.7, 2) - displacement(0, 2)))))

  // 当前即临界阻尼且无自选对照时不重复对照；有自选对照时仍给出对照与差值
  const criticalDefault = sel.restore({ ratio: 1, at: 3 })
  const criticalText = sel.describe(criticalDefault)
  assert.equal(criticalText.match(/临界阻尼/g)?.length, 1)
  assert.ok(!criticalText.includes('对照') && !criticalText.includes('差值'))
  const criticalPinned = sel.describe(sel.restore({ ratio: 1, at: 3, baseline: 0.3 }))
  assert.ok(criticalPinned.includes('自选对照 ζ = 0.3') && criticalPinned.includes('对照位移 = '))
  assert.ok(criticalPinned.includes('差值 = ' + plotValue(Math.abs(displacement(1, 3) - displacement(0.3, 3)))))
  // 非临界阻尼无自选对照时回退到临界阻尼对照
  const fallback = sel.describe(sel.restore({ ratio: 1.5, at: 3 }))
  assert.ok(fallback.includes('临界阻尼位移 = ' + plotValue(displacement(1, 3))))

  for (const bad of [-0.01, 3.01, NaN, Infinity, '0.3', null]) {
    const restored = sel.restore({ ratio: 0.6, at: 2, baseline: bad })
    assert.deepEqual(restored, { ratio: 0.6, at: 2 })
    assert.ok(!sel.describe(restored).includes('自选对照'))
  }
  assert.deepEqual(sel.inherit?.({ ratio: 0.8, at: 6.5, baseline: 0.3, extra: 1 }), { ratio: 0.4, at: 6.5, baseline: 0.3 })
  assert.deepEqual(sel.inherit?.({ ratio: 0.8, at: 6.5, baseline: -2 }), { ratio: 0.4, at: 6.5 })
  assert.deepEqual(sel.inherit?.({ ratio: 0.8, at: 99 }), { ratio: 0.4, at: 5 })
  assert.deepEqual(sel.inherit?.({ at: 7, baseline: 0.3 }), {})
})

test('plot：单参数与多参数 capture 复制并校验，双线与无参不可，draft describe 保持选中 x 与对照', () => {
  const single = selectionSpec({ type: 'plot', expr: 'a*x+1', xMin: 0, xMax: 10, label: '主曲线',
    params: [{ name: 'a', min: -2, max: 3, value: 1 }] })!
  const source = { a: -1.5 }
  const copied = single.capture?.({ params: source })
  assert.deepEqual(copied, { a: -1.5 })
  assert.notEqual(copied, source)
  assert.deepEqual(single.capture?.({ params: { a: 0 } }), { a: 0 })
  for (const bad of [undefined, NaN, Infinity, '1', 4, -2.5]) {
    assert.equal(single.capture?.({ params: { a: bad } }), undefined)
  }

  const multiSpec = { type: 'plot' as const, expr: 'a*x+b', xMin: -2, xMax: 8, at: 1, label: '曲线',
    params: [{ name: 'a', min: 0, max: 5, value: 1 }, { name: 'b', min: -3, max: 3, value: 0 }] }
  const multi = selectionSpec(multiSpec)!
  const rawParams = { a: 2.5, b: -2, extra: 99 }
  const pinned = multi.capture?.({ params: rawParams })
  assert.deepEqual(pinned, { a: 2.5, b: -2 })
  assert.notEqual(pinned, rawParams)
  assert.equal(multi.capture?.({ params: { a: 2.5, b: 4 } }), undefined)
  assert.equal(multi.capture?.({ params: { a: 2.5 } }), undefined)

  const at = 3
  const values = multi.restore({ at, params: { a: 4, b: 2 }, baseline: { a: 0, b: -1 } })
  assert.deepEqual(values, { at, params: { a: 4, b: 2 }, baseline: { a: 0, b: -1 } })
  const text = multi.describe(values)
  assert.ok(text.includes('x = ' + plotNumber(at)))
  assert.ok(text.includes('曲线 = ' + plotValue(4 * at + 2)))
  assert.ok(text.includes('自选对照 a = 0、b = -1'))
  assert.ok(text.includes('对照值 = ' + plotValue(-1)))
  assert.ok(text.includes('差值 = ' + plotValue(Math.abs((4 * at + 2) - -1))))
  // 非法 baseline 不进入持久状态，draft 也不伪造对照
  const cleaned = multi.restore({ at, params: { a: 4, b: 2 }, baseline: { a: 99, b: 0 } })
  assert.deepEqual(cleaned, { at, params: { a: 4, b: 2 } })
  assert.ok(!multi.describe(cleaned).includes('自选对照'))

  const twoLine = selectionSpec({ ...multiSpec, compare: 'x', compareLabel: '参考' })!
  assert.equal(twoLine.capture, undefined)
  assert.equal(twoLine.restore({ at, params: { a: 2, b: 1 }, baseline: { a: 2, b: 1 } }).baseline, undefined)
  const noParams = selectionSpec({ type: 'plot', expr: 'x^2', xMin: 0, xMax: 5 })!
  assert.equal(noParams.capture, undefined)
})

test('思维导图：同名子节点的焦点路径、收起隐藏、讲解过滤与子备注', () => {
  const spec = {
    type: 'graph' as const, title: '同名节点导图', layout: { kind: 'mindmap' },
    nodes: [
      { id: 'root', label: '根' },
      { id: 'b1', label: '甲支' }, { id: 'b1n', label: '同名', sub: '甲支备注' }, { id: 'b1leaf', label: '叶子A', sub: '专属备注A' },
      { id: 'b2', label: '乙支' }, { id: 'b2n', label: '同名', sub: '乙支备注' }, { id: 'b2only', label: '乙独有' },
    ],
    edges: [
      { from: 'root', to: 'b1' }, { from: 'b1', to: 'b1n' }, { from: 'b1n', to: 'b1leaf' },
      { from: 'root', to: 'b2' }, { from: 'b2', to: 'b2n' }, { from: 'b2', to: 'b2only' },
    ],
  }
  const sel = selectionSpec(spec)!
  const focused = sel.restore({ focus: 'b1leaf', closed: [] })
  assert.deepEqual(focused.focus, 'b1leaf')
  const text = sel.describe(focused)
  assert.ok(text.includes('选中节点「根 › 甲支 › 同名 › 叶子A」（专属备注A）'))
  // 同名父节点的展开列表用路径消歧，选中节点的完整路径也能区分同名分支
  assert.ok(text.includes('甲支 › 同名'))
  const otherBranch = sel.describe(sel.restore({ focus: 'b2n', closed: [] }))
  assert.ok(otherBranch.includes('选中节点「根 › 乙支 › 同名」（乙支备注）'))

  // 收起中间父节点后子节点隐藏，focus 不再指向不可见节点
  const hidden = sel.restore({ focus: 'b1leaf', closed: ['b1n'] })
  assert.equal(hidden.focus, undefined)
  const hiddenText = sel.describe({ ...hidden, closed: ['b1n'], focus: 'b1leaf' })
  assert.ok(!hiddenText.includes('选中节点') && !hiddenText.includes('专属备注A'))

  // 讲解第 2 支时只展开乙支子树，其他分支不泄漏
  const guided = sel.restore({ guide: { step: 1, closed: [] } })
  const guidedText = sel.describe(guided)
  assert.ok(guidedText.includes('正在讲解第 2 支「乙支」'))
  assert.ok(guidedText.includes('已展开 乙支'))
  assert.ok(!guidedText.includes('甲支') && !guidedText.includes('专属备注A'))
})

test('二分查找：1~15 找 11 的第 2 次比较与第 2 步（step=2）区间推进', () => {
  const values = Array.from({ length: 15 }, (_, i) => i + 1)
  const sel = selectionSpec({ type: 'binary-search', values, target: 11 })!
  // 第 1 次（step=0）：区间 [0,14] 中点下标 7（值 8），下一步保留 [8,14]
  const step0 = sel.restore({ target: 11, step: 0 })
  assert.match(sel.describe(step0), /第 1 次比较，区间 \[0, 14\]，中点值 8（下标 7），下一步保留区间 \[8, 14\]/)
  // 第 2 次比较（step=1）：区间 [8,14] 中点下标 11（值 12），下一步保留 [8,10]
  const step1 = sel.restore({ target: 11, step: 1 })
  assert.deepEqual(step1, { target: 11, step: 1 })
  const text = sel.describe(step1)
  assert.ok(text.includes('查找目标 = 11'))
  assert.ok(text.includes('第 2 次比较，区间 [8, 14]，中点值 12（下标 11），下一步保留区间 [8, 10]'))
  // step=2：区间 [8,10] 中点下标 9（值 10），下一步保留 [10,10]
  const step2 = sel.restore({ target: 11, step: 2 })
  assert.deepEqual(step2, { target: 11, step: 2 })
  assert.ok(sel.describe(step2).includes('区间 [8, 10]，中点值 10（下标 9），下一步保留区间 [10, 10]'))
})

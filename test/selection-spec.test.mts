import assert from 'node:assert/strict'
import { test } from 'node:test'
import { selectionSpec } from '../src/client/selection-spec.ts'

const SECRET = 'SECRET_SRC_PAYLOAD'

test('阻尼：恢复当前值、越界回默认、草稿不含额外字段', () => {
  const spec = { type: 'damping' as const, title: '阻尼演示', ratio: 0.3, src: SECRET } as never
  const sel = selectionSpec(spec)!
  assert.ok(sel)
  assert.equal(sel.title, '阻尼演示')

  const restored = sel.restore({ ratio: 1.2, at: 7.5, src: SECRET, extra: 'x', playing: true })
  assert.deepEqual(restored, { ratio: 1.2, at: 7.5 })
  assert.deepEqual(Object.keys(restored).sort(), ['at', 'ratio'])
  assert.ok(!JSON.stringify(restored).includes(SECRET))

  for (const bad of [-0.1, 3.1, NaN, Infinity, '0.5', null]) {
    assert.deepEqual(sel.restore({ ratio: bad, at: 2 }), { ratio: 0.3, at: 2 })
  }
  for (const bad of [-1, 15.1, NaN, -Infinity]) {
    assert.deepEqual(sel.restore({ ratio: 0.8, at: bad }), { ratio: 0.8, at: 5 })
  }
  assert.deepEqual(sel.restore({}), { ratio: 0.3, at: 5 })

  const changed = sel.describe(restored)
  assert.match(changed, /阻尼比 ζ = 1\.2（初始 0\.3）/)
  assert.match(changed, /τ = /)
  assert.match(changed, /位移 = /)
  assert.ok(!changed.includes(SECRET) && !changed.includes('extra'))
  assert.equal(sel.describe({ ratio: 0.3, at: 5 }), sel.describe(sel.restore({})))
  assert.doesNotMatch(sel.describe(sel.restore({})), /初始/)
})

test('阻尼草稿和固定读数包含相同的模式、临界位移和绝对差值', () => {
  const sel = selectionSpec({ type:'damping', ratio:.25 })!
  const current = sel.describe(sel.restore({ratio:.6}))
  assert.match(current,/τ = 5，欠阻尼位移 = -0\.0608，临界阻尼位移 = 0\.0404，差值 = 0\.1012$/)
  assert.match(sel.describe(sel.restore({ratio:0})),/无阻尼位移 = /)
  assert.match(sel.describe(sel.restore({ratio:2})),/过阻尼位移 = /)
  const critical = sel.describe(sel.restore({ratio:1}))
  assert.match(critical,/临界阻尼位移 = 0\.0404$/)
  assert.equal(critical.match(/临界阻尼/g)?.length,1)
  assert.doesNotMatch(critical,/差值/)
})

test('滑块使用画面上显示的精度，计算和恢复保留原始精度', () => {
  const params=[{name:'p',label:'相位',min:-Math.PI,max:Math.PI,value:Math.PI/2,step:Math.PI/100}]
  const p=Math.PI/100
  const plot=selectionSpec({type:'plot',expr:'sin(x+p)',xMin:0,xMax:10,params})!
  const values=plot.restore({params:{p},at:0})
  assert.deepEqual(values.params,{p})
  assert.match(plot.describe(values),/相位 \(p\) = 0\.0314（初始 1\.5708），x = 0，y = 0\.0314/)
  const program=selectionSpec({type:'program',params,src:SECRET,
    state:{controls:[{id:'theta',kind:'slider',label:'角度',min:0,max:5,value:1,step:.001}]}} as never)!
  const desc=program.describe(program.restore({params:{p},controls:{theta:p}}))
  assert.match(desc,/相位 \(p\) = 0\.0314（初始 1\.5708），角度 = 0\.0314（初始 1）/)
  assert.doesNotMatch(desc,/0314159|SECRET/)
})

test('plot：at 与 params 恢复和越界回默认、边界值保留、表达式描述', () => {
  const spec = {
    type: 'plot' as const, title: '线性函数', expr: 'A*x+b', compare: 'A*x', label: '主曲线', compareLabel: '对照线',
    xMin: 0, xMax: 10, at: 2,
    params: [
      { name: 'A', value: 1, min: 0, max: 5, step: 0.1, label: '斜率' },
      { name: 'b', value: 0, min: -2, max: 2 },
    ],
  }
  const sel = selectionSpec(spec)!
  assert.ok(sel)

  assert.deepEqual(sel.restore({ at: 0, params: { A: 5, b: -2 }, src: SECRET, controls: { x: 1 } }),
    { at: 0, params: { A: 5, b: -2 } })
  assert.deepEqual(sel.restore({ at: 10, params: { A: 0, b: 2 } }), { at: 10, params: { A: 0, b: 2 } })

  // 越界回到默认（spec.at / param.value），而不是截断到边界
  assert.deepEqual(sel.restore({ at: -0.01, params: { A: 5.01, b: -3 } }), { at: 2, params: { A: 1, b: 0 } })
  assert.deepEqual(sel.restore({ at: 10.5, params: { A: NaN, b: '1' } }), { at: 2, params: { A: 1, b: 0 } })
  assert.deepEqual(sel.restore({ params: null }), { at: 2, params: { A: 1, b: 0 } })
  assert.deepEqual(sel.restore({ params: { A: 2 } }), { at: 2, params: { A: 2, b: 0 } })

  const values = sel.restore({ at: 4, params: { A: 3, b: 1 } })
  const text = sel.describe(values)
  assert.ok(text.includes('斜率 (A) = 3（初始 1）'))
  assert.ok(text.includes('b = 1（初始 0）'))
  assert.ok(text.includes('x = 4'))
  assert.ok(text.includes('主曲线 = 13'))
  assert.ok(text.includes('对照线 = 12'))
  assert.ok(!text.includes(SECRET))

  const noAt = selectionSpec({ type: 'plot', expr: 'x', xMin: -5, xMax: 5 })!
  assert.deepEqual(noAt.restore({}), { at: 5 })
  assert.deepEqual(noAt.restore({ at: -5 }), { at: -5 })
  assert.equal(selectionSpec({ type: 'circuit' } as never), null)
})

test('二分查找：目标必须在数组中，step 越界或非整数回到 0', () => {
  const spec = { type: 'binary-search' as const, title: '二分', values: [1, 3, 5, 7, 9, 11, 13], target: 7 }
  const sel = selectionSpec(spec)!

  // target=13 共 3 步比较：[0,6]->mid3(7)，[4,6]->mid5(11)，[6,6]->mid6(13)
  assert.deepEqual(sel.restore({ target: 13, step: 2, src: SECRET }), { target: 13, step: 2 })
  assert.equal(sel.describe({ target: 13, step: 2 }), '查找目标 = 13（初始 7），第 3 次比较，区间 [6, 6]，中点值 13')
  assert.equal(sel.describe({ target: 7, step: 0 }), '查找目标 = 7，第 1 次比较，区间 [0, 6]，中点值 7')

  // 非法目标回默认 target，并用默认 target 的轨迹长度约束 step（7 一步命中，max=0）
  assert.deepEqual(sel.restore({ target: 4, step: 1 }), { target: 7, step: 0 })
  assert.deepEqual(sel.restore({ target: '13', step: 1 }), { target: 7, step: 0 })
  assert.deepEqual(sel.restore({ target: 13, step: 3 }), { target: 13, step: 0 })
  assert.deepEqual(sel.restore({ target: 13, step: -1 }), { target: 13, step: 0 })
  assert.deepEqual(sel.restore({ target: 13, step: 1.5 }), { target: 13, step: 0 })
  assert.deepEqual(sel.restore({}), { target: 7, step: 0 })
})

test('二分查找未命中时的最后一次比较明确说明区间已空', () => {
  const s=selectionSpec({type:'binary-search',values:[-1,0,3],target:2})!
  assert.match(s.describe(s.restore({step:0})),/区间 \[0, 2\]，中点值 0/)
  const end=s.describe(s.restore({step:1}))
  assert.match(end,/第 2 次比较，中点值 3，候选区间已空，目标不在数组中/)
  assert.doesNotMatch(end,/\[2, 2\]/)
})

test('固定读数与画面共用近零判断，保留真实微弱信号和初始值差额',()=>{
  const base={type:'plot' as const,xMin:0,xMax:2*Math.PI,at:2*Math.PI}
  const sine=selectionSpec({...base,expr:'sin(x)'})!
  assert.match(sine.describe(sine.restore({})),/y = 0$/)
  const tiny=selectionSpec({...base,expr:'10^(-18)'})!
  assert.match(tiny.describe(tiny.restore({})),/y = 1\.00e-18$/)
  const chart=selectionSpec({...base,expr:'a*x',params:[{name:'a',value:1,min:0,max:2}]})!
  assert.match(chart.describe(chart.restore({params:{a:2},at:3})),/y = 6，初始值 = 3，差值 = 3/)
})

test('汉诺塔：步数范围 [0, 2^disks-1]，越界回 0', () => {
  const sel = selectionSpec({ type: 'hanoi', disks: 4, title: '汉诺塔' })!
  assert.ok(sel)
  assert.deepEqual(sel.restore({ step: 15, src: SECRET }), { step: 15 })
  assert.equal(sel.describe({ step: 15 }), '4 个盘，第 15 / 15 步')
  for (const bad of [16, -1, 1.5, NaN, '3', undefined]) {
    assert.deepEqual(sel.restore({ step: bad }), { step: 0 })
  }
  assert.deepEqual(sel.restore({}), { step: 0 })
})

test('思维导图：非法节点 ID 过滤去重、越界进度清空、describe 只描述当前分支', () => {
  const spec = {
    type: 'graph' as const, title: '导图',
    layout: { kind: 'mindmap' },
    nodes: [
      { id: 'root', label: '根' },
      { id: 'b1', label: '甲分支' }, { id: 'c1', label: '甲一' }, { id: 'd1', label: '甲一子' },
      { id: 'b2', label: '乙分支' }, { id: 'c2', label: '乙一' },
      { id: 'b3', label: '丙分支' },
    ],
    edges: [
      { from: 'root', to: 'b1' }, { from: 'b1', to: 'c1' }, { from: 'c1', to: 'd1' },
      { from: 'root', to: 'b2' }, { from: 'b2', to: 'c2' },
      { from: 'root', to: 'b3' },
    ],
  }
  const sel = selectionSpec(spec)!
  assert.ok(sel)

  // 非数组 closed -> 默认折叠（有子节点的孙节点 c1）
  assert.deepEqual(sel.restore({ closed: 'c1', src: SECRET }), { closed: ['c1'], guide: null })
  // 合法 closed：只有“父节点”可折叠；root、叶子(c2/d1/b3)、未知 ID、非字符串都被过滤且去重
  assert.deepEqual(
    sel.restore({ closed: ['b1', 'root', 'c2', 'd1', 'nope', 'b1', 1, null] }),
    { closed: ['b1'], guide: null },
  )
  assert.deepEqual(sel.restore({ closed: [] }), { closed: [], guide: null })

  // 合法 guide：step 在 [0, branches.length)，closed 同样过滤
  assert.deepEqual(
    sel.restore({ closed: ['b2'], guide: { step: 0, closed: ['c1', 'c1', 'c2', 'root'], extra: 1 }, src: SECRET }),
    { closed: ['b2'], guide: { step: 0, closed: ['c1'] } },
  )
  // guide.closed 非数组 -> 空数组
  assert.deepEqual(sel.restore({ guide: { step: 2, closed: 'x' } }).guide, { step: 2, closed: [] })

  // 越界/非整数进度 -> guide 为 null
  for (const step of [-1, 3, 0.5, NaN, '1', null]) {
    assert.deepEqual(sel.restore({ guide: { step, closed: ['b1'] } }), { closed: ['c1'], guide: null })
  }

  // describe：无 guide 时按 closed 展开；有 guide 时聚焦对应分支并优先用 guide.closed
  assert.equal(sel.describe(sel.restore({ closed: [] })), '已展开 甲分支、甲一、乙分支')
  assert.equal(sel.describe(sel.restore({})), '已展开 甲分支、乙分支')
  const hidden = sel.describe(sel.restore({ closed: ['b1'] }))
  assert.equal(hidden, '已展开 乙分支')
  assert.ok(!hidden.includes('甲分支'))
  const focused = sel.describe(sel.restore({ closed: [], guide: { step: 0, closed: ['c1'] } }))
  assert.equal(focused, '正在讲解第 1 支「甲分支」。已展开 甲分支')
  const focusedOpen = sel.describe(sel.restore({ guide: { step: 1, closed: [] } }))
  assert.equal(focusedOpen, '正在讲解第 2 支「乙分支」。已展开 乙分支')
  assert.ok(!focusedOpen.includes('src'))

  // 只有一个分支时不启用讲解进度
  const single = selectionSpec({
    type: 'graph', layout: { kind: 'mindmap' },
    nodes: [{ id: 'r', label: '根' }, { id: 'only', label: '独支' }, { id: 'leaf', label: '叶' }],
    edges: [{ from: 'r', to: 'only' }, { from: 'only', to: 'leaf' }],
  })!
  assert.deepEqual(single.restore({ guide: { step: 0, closed: [] } }), { closed: [], guide: null })
})

test('program：params 与 controls 四类枚举/滑块恢复，草稿不含 src 或额外字段', () => {
  const spec = {
    type: 'program' as const, title: '程序', src: SECRET, timeoutMs: 1000,
    params: [{ name: 'n', value: 3, min: 1, max: 10, label: '数量' }],
    state: {
      controls: [
        { kind: 'switch', id: 'sw', label: '开关', value: 1 },
        { kind: 'slider', id: 'sl', label: '速度', value: 4, min: 0, max: 10, step: 2 },
        { kind: 'select', id: 'sel', label: '模式', value: 'a', options: ['a', 'b', 'c'] },
        { kind: 'buttons', id: 'btn', label: '档位', value: 'x', options: [{ label: 'X', value: 'x' }, { label: 'Y', value: 'y' }, { label: '一', value: 1 }] },
        { kind: 'buttons', id: 'numBtn', value: 2, options: [{ label: '一', value: 1 }, { label: '二', value: 2 }] },
      ],
    },
  }
  const sel = selectionSpec(spec)!
  assert.ok(sel)

  const raw = {
    src: SECRET,
    script: SECRET,
    params: { n: 7, extraParam: 99, src: SECRET },
    controls: { sw: 0, sl: 2.5, sel: 'c', btn: 'y', numBtn: 1, unknown: 'bad', src: SECRET },
    playing: true,
  }
  const restored = sel.restore(raw)
  assert.deepEqual(restored, {
    params: { n: 7 },
    controls: { sw: 0, sl: 2.5, sel: 'c', btn: 'y', numBtn: 1 },
  })
  assert.ok(!JSON.stringify(restored).includes(SECRET))
  assert.ok(!('src' in restored) && !('playing' in restored))

  // 滑块越界/非数回 value；switch 只认 0/1；select/buttons 严格匹配枚举
  assert.deepEqual(sel.restore({
    params: { n: 11 },
    controls: { sw: true, sl: -1, sel: 'z', btn: '1', numBtn: '1' },
  }), {
    params: { n: 3 },
    controls: { sw: 1, sl: 4, sel: 'a', btn: 'x', numBtn: 2 },
  })
  assert.deepEqual(sel.restore({ controls: { sl: 99, sw: 2 } }).controls,
    { sw: 1, sl: 4, sel: 'a', btn: 'x', numBtn: 2 })
  assert.deepEqual(sel.restore({ params: [], controls: 'bad' }), {
    params: { n: 3 },
    controls: { sw: 1, sl: 4, sel: 'a', btn: 'x', numBtn: 2 },
  })

  const text = sel.describe(restored)
  assert.ok(text.includes('数量 (n) = 7（初始 3）'))
  assert.ok(text.includes('开关 = 0（初始 1）'))
  assert.ok(text.includes('速度 = 2.5（初始 4）'))
  assert.ok(text.includes('模式 = c（初始 a）'))
  assert.ok(text.includes('档位 = y（初始 x）'))
  assert.ok(!text.includes(SECRET) && !text.includes('unknown'))
})

test('prims：仅含 state.controls 时可恢复滑块和枚举且只输出 controls，无交互则返回 null', () => {
  const prims = selectionSpec({
    type: 'prims',
    state: {
      controls: [
        { kind: 'slider', id: 'size', value: 10, min: 5, max: 20 },
        { kind: 'select', id: 'shape', value: '圆', options: ['圆', '方'] },
      ],
    },
    src: SECRET,
  } as never)!
  assert.ok(prims)
  assert.deepEqual(prims.restore({ controls: { size: 15, shape: '方' }, params: { hack: 1 }, src: SECRET }),
    { controls: { size: 15, shape: '方' } })
  assert.deepEqual(prims.restore({ controls: { size: 21, shape: '三角' } }),
    { controls: { size: 10, shape: '圆' } })
  const desc = prims.describe(prims.restore({ controls: { size: 15, shape: '方' } }))
  assert.ok(desc.includes('size = 15（初始 10）') && desc.includes('shape = 方（初始 圆）'))
  assert.ok(!desc.includes(SECRET))

  assert.equal(selectionSpec({ type: 'prims' } as never), null)
  assert.equal(selectionSpec({ type: 'prims', state: { controls: [] } } as never), null)
  assert.equal(selectionSpec({ type: 'program', src: SECRET, timeoutMs: 100, params: [], state: { controls: 'bad' } } as never), null)
})

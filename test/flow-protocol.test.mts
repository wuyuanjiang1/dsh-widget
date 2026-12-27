import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateFlow } from '../src/shared/flow.ts'
import { prepareCard, readCard, receipt } from '../src/shared/render.ts'
import { validateFenceBody } from '../src/host/repair.ts'

type FlowStation = { id: string; name?: string; seconds?: number; next?: string[] }
type FlowSpec = { type: 'flow'; mode: 'line' | 'queue'; stations: FlowStation[] }

function okSpec(input: unknown): FlowSpec {
  const r = validateFlow(input) as { ok: true; spec: FlowSpec } | { ok: false; error: string }
  assert.equal(r.ok, true, `expected ok:true, got ${JSON.stringify(r)}`)
  return r.spec
}

function badSpec(input: unknown) {
  const r = validateFlow(input) as { ok: true } | { ok: false; error: string }
  assert.equal(r.ok, false, `expected ok:false for ${JSON.stringify(input)?.slice(0, 200)}`)
  assert.equal(typeof (r as { error: unknown }).error, 'string')
  assert.ok((r as { error: string }).error.length > 0)
}

const sample = () => ({
  type: 'flow', mode: 'line',
  stations: [{ id: 17, name: '扫码', seconds: 2, next: [8] }, { id: 43, seconds: 1, next: [8] }, { id: 8 }],
  interval: 1.5, travel: 0.6, capacity: 3, entry: 'A', exit: 'B', autoplay: true,
})

test('flow 合法输入：乱序数字编号规范化字符串，不改原对象，短字母编号与 queue 无 next 放行', () => {
  const input = sample()
  const before = JSON.stringify(input)
  const spec = okSpec(input)
  assert.equal(spec.type, 'flow')
  assert.equal(spec.mode, 'line')
  assert.deepEqual([...spec.stations.map(s => s.id)].sort(), ['17', '43', '8'])
  for (const s of spec.stations) {
    assert.equal(typeof s.id, 'string')
    for (const n of s.next ?? []) assert.equal(typeof n, 'string')
  }
  assert.equal(JSON.stringify(input), before)
  okSpec({ type: 'flow', mode: 'line', stations: [{ id: 'B', next: ['A'] }, { id: 'A' }] })
  const q = okSpec({ ...sample(), mode: 'queue', stations: [{ id: 9, seconds: 1 }, { id: 'C' }] })
  assert.equal(q.mode, 'queue')
})

test('flow 拒绝空、超 24 站、重复编号、未知/重复后继、自环、回路、queue 连线', () => {
  badSpec(null)
  badSpec('flow')
  badSpec({ ...sample(), stations: [] })
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }))
  okSpec({ type: 'flow', mode: 'queue', stations: many(24) })
  badSpec({ type: 'flow', mode: 'queue', stations: many(25) })
  badSpec({ ...sample(), stations: [{ id: 17, next: [8] }, { id: '17', next: [8] }, { id: 8 }] })
  badSpec({ ...sample(), stations: [{ id: 1, next: [99] }, { id: 2 }] })
  badSpec({ ...sample(), stations: [{ id: 1, next: [2, 2] }, { id: 2 }] })
  badSpec({ ...sample(), stations: [{ id: 1, next: [1] }, { id: 2 }] })
  badSpec({ ...sample(), stations: [{ id: 'a', next: ['b'] }, { id: 'b', next: ['c'] }, { id: 'c', next: ['a'] }] })
  badSpec({ ...sample(), stations: [{ id: 1, next: ['x'] }, { id: 'x' }, { id: 1.5 }] })
  badSpec({ ...sample(), mode: 'queue', stations: [{ id: 1, next: [2] }, { id: 2 }] })
})

test('flow 拒绝非正/非法耗时与顶层、站点未知字段', () => {
  for (const seconds of [0, -1, NaN, Infinity, '2']) {
    badSpec({ ...sample(), stations: [{ id: 1, seconds }] })
  }
  badSpec({ ...sample(), extra: true })
  const st = sample().stations
  ;(st[0] as Record<string, unknown>).foo = 1
  badSpec({ ...sample(), stations: st })
  badSpec({ ...sample(), mode: 'branch' })
})

test('统一语义：flow 围栏、prepareCard、readCard、receipt 对合法输入一致放行且小于 8K', () => {
  const raw = JSON.stringify(sample())
  assert.ok(raw.length < 8000)
  const fence = validateFenceBody(raw)
  assert.equal(fence.ok, true, JSON.stringify(fence))
  assert.equal(fence.type, 'flow')

  const input = { id: 'flow-1', title: '流水线模拟', spec: sample() }
  const card = prepareCard(input)
  assert.notEqual(typeof card, 'string', String(card))
  assert.ok(card && typeof card === 'object')
  const c = card as { card: string; id: string; title: string; kind: string; code: string }
  assert.equal(c.kind, 'flow')
  assert.ok(c.code.length <= 8000)
  assert.equal(JSON.parse(c.code).type, 'flow')
  assert.equal(readCard(c)?.kind, 'flow')
  assert.equal(receipt(c, [])?.kind, 'flow')
  const fromArgs = receipt(undefined, [{ type: 'text', text: '[widget:ok] flow-1 已出图。' }], JSON.stringify(input))
  assert.equal(fromArgs?.kind, 'flow')
})

test('统一语义：恶意/非法 flow 在围栏、工具与回放链路一致拒绝', () => {
  const badCases: unknown[] = [
    { ...sample(), stations: [{ id: 1, next: [2] }, { id: 2, next: [1] }] },
    { ...sample(), mode: 'queue', stations: [{ id: 1, next: [2] }, { id: 2 }] },
    { ...sample(), hack: '<script>alert(1)</script>' },
  ]
  for (const spec of badCases) {
    const raw = JSON.stringify(spec)
    assert.ok(raw.length < 8000)
    const fence = validateFenceBody(raw)
    assert.equal(fence.ok, false, `fence should reject ${raw}`)
    assert.equal(fence.type, 'flow')
    const toolInput = { id: 'bad-flow', title: '坏流程', spec }
    assert.equal(typeof prepareCard(toolInput), 'string')
    assert.equal(readCard({ card: 'widget_render', id: 'bad-flow', title: '坏流程', kind: 'flow', code: raw }), null)
    assert.equal(receipt(undefined, [{ type: 'text', text: '[widget:ok] bad-flow 已出图。' }], JSON.stringify(toolInput)), null)
  }
  assert.equal(readCard({ card: 'widget_render', id: 'x', title: 'x', kind: 'flow', code: JSON.stringify({ type: 'hanoi', disks: 3 }) }), null)
  assert.equal(readCard({ card: 'widget_render', id: 'x', title: 'x', kind: 'hanoi', code: JSON.stringify(sample()) }), null)
})

test('flow 工具标题优先，spec 内含标题时回放保持相同的序列化结果和状态地址',()=>{
  const card=prepareCard({id:'line',title:'快递分拣',spec:{...sample(),title:'模拟'}})
  assert.ok(typeof card!=='string')
  assert.equal(JSON.parse(card.code).title,'快递分拣')
  assert.deepEqual(readCard(card),card)
  assert.equal(typeof prepareCard({id:'line',title:'x\ny',spec:sample()}),'string')
})

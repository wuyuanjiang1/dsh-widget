import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validatePinout } from '../src/shared/pinout.ts'
import { prepareCard, readCard, receipt } from '../src/shared/render.ts'
import { validateFenceBody } from '../src/host/repair.ts'

// TI ADC0809 PDIP-28 顶视图脚号 1..28 的标称顺序。
const ADC0809_NAMES = [
  'IN3', 'IN4', 'IN5', 'IN6', 'IN7', 'START', 'EOC', 'D3', 'OE', 'CLOCK',
  'VCC', 'REF+', 'GND', 'D1', 'D2', 'REF−', 'D0', 'D4', 'D5', 'D6',
  'D7', 'ALE', 'ADD C', 'ADD B', 'ADD A', 'IN0', 'IN1', 'IN2',
]
// 去掉空格并统一负号（REF− 允许写成 REF-，地址线允许不同间距）。
const normName = (s: string) => s.replace(/−/g, '-').replace(/\s+/g, '')

type Pin = { n: number; name: string; group: string; detail: string }
type PinoutSpec = { type: 'pinout'; chip: string; package: string; title?: string; pins: Pin[] }

function okSpec(input: unknown): PinoutSpec {
  const r = validatePinout(input) as { ok: true; spec: PinoutSpec } | { ok: false; error: string }
  assert.equal(r.ok, true, `expected ok:true, got ${JSON.stringify(r)}`)
  return (r as { ok: true; spec: PinoutSpec }).spec
}

function badSpec(input: unknown) {
  const r = validatePinout(input) as { ok: true } | { ok: false; error: string }
  assert.equal(r.ok, false, `expected ok:false for ${JSON.stringify(input).slice(0, 200)}`)
  assert.equal(typeof (r as { error: unknown }).error, 'string')
  assert.ok((r as { error: string }).error.length > 0)
}

function makePins(count: number): Pin[] {
  return Array.from({ length: count }, (_, i) => ({
    n: i + 1,
    name: `P${i + 1}`,
    group: i % 2 === 0 ? 'IO' : 'PWR',
    detail: `第 ${i + 1} 脚说明`,
  }))
}

const demoInput = () => ({ type: 'pinout', chip: 'DEMO-8', package: 'DIP-8', title: '演示芯片', pins: makePins(8) })

test('ADC0809-N / PDIP-28 内置引脚：28 项按 1..28 与 TI 顺序排列', () => {
  const spec = okSpec({ type: 'pinout', chip: 'ADC0809-N', package: 'PDIP-28' })
  assert.equal(spec.type, 'pinout')
  assert.equal(typeof spec.chip, 'string')
  assert.equal(typeof spec.package, 'string')
  assert.ok(Array.isArray(spec.pins))
  assert.equal(spec.pins.length, 28)
  spec.pins.forEach((p, i) => {
    assert.equal(p.n, i + 1)
    assert.equal(typeof p.name, 'string')
    assert.equal(typeof p.group, 'string')
    assert.equal(typeof p.detail, 'string')
    assert.equal(normName(p.name), normName(ADC0809_NAMES[i]!), `pin ${i + 1} name mismatch`)
  })
})

test('ADC0809 / DIP-28 别名同样命中内置数据，且不修改输入对象', () => {
  for (const input of [
    { type: 'pinout', chip: 'ADC0809', package: 'DIP-28' },
    { type: 'pinout', chip: 'ADC0809', package: 'PDIP-28' },
    { type: 'pinout', chip: 'ADC0809-N', package: 'DIP-28', title: 'ADC 引脚图' },
  ]) {
    const before = JSON.stringify(input)
    const spec = okSpec(input)
    assert.equal(spec.pins.length, 28)
    spec.pins.forEach((p, i) => assert.equal(normName(p.name), normName(ADC0809_NAMES[i]!)))
    assert.equal(JSON.stringify(input), before)
  }
})

test('ADC0809 不支持封装、无内置 pins 的未知芯片、伪造 ADC0809 数据一律拒绝', () => {
  for (const pkg of ['SOP-28', 'SOIC-28', 'QFP-28', 'DIP-16', 'PDIP-40', 'DIP-8']) {
    badSpec({ type: 'pinout', chip: 'ADC0809', package: pkg })
    badSpec({ type: 'pinout', chip: 'ADC0809-N', package: pkg })
  }
  badSpec({ type: 'pinout', chip: 'NO-SUCH-CHIP', package: 'DIP-28' })
  badSpec({ type: 'pinout', chip: 'NO-SUCH-CHIP', package: 'DIP-8' })

  // 伪造内置芯片的引脚表：错名、乱序、缺脚、凭空多脚
  const wrongName = makePins(28)
  wrongName[0]!.name = 'FAKE'
  const swapped = okSpec({ type: 'pinout', chip: 'ADC0809', package: 'PDIP-28' }).pins.map(p => ({ ...p }))
  ;[swapped[0], swapped[1]] = [swapped[1]!, swapped[0]!]
  for (const pins of [
    wrongName,
    swapped,
    makePins(28).slice(0, 27),
    makePins(8),
    [],
  ]) {
    badSpec({ type: 'pinout', chip: 'ADC0809', package: 'PDIP-28', pins })
    badSpec({ type: 'pinout', chip: 'ADC0809-N', package: 'PDIP-28', pins })
  }
})

test('通用 DEMO-8 / DIP-8：pins 齐全有效，乱序输入按脚号升序输出且不改动原数组', () => {
  const input = demoInput()
  const shuffled = [input.pins[4]!, input.pins[0]!, input.pins[7]!, input.pins[2]!, input.pins[6]!, input.pins[1]!, input.pins[5]!, input.pins[3]!]
  const orderBefore = shuffled.map(p => p.n)
  const snapshot = JSON.stringify(shuffled)
  const spec = okSpec({ ...input, pins: shuffled })
  assert.equal(spec.chip, 'DEMO-8')
  assert.equal(spec.package, 'DIP-8')
  assert.equal(spec.title, '演示芯片')
  assert.deepEqual(spec.pins.map(p => p.n), [1, 2, 3, 4, 5, 6, 7, 8])
  assert.deepEqual(shuffled.map(p => p.n), orderBefore)
  assert.equal(JSON.stringify(shuffled), snapshot)
})

test('通用引脚数必须为偶数 4..64 且与封装匹配', () => {
  // 奇数封装脚数
  badSpec({ type: 'pinout', chip: 'ODD-7', package: 'DIP-7', pins: makePins(7) })
  // 小于 4 或大于 64
  badSpec({ type: 'pinout', chip: 'TINY-2', package: 'DIP-2', pins: makePins(2) })
  badSpec({ type: 'pinout', chip: 'HUGE-66', package: 'DIP-66', pins: makePins(66) })
  // 偶数边界 4 与 64 可用
  for (const n of [4, 6, 16, 40, 64]) {
    const spec = okSpec({ type: 'pinout', chip: `DEMO-${n}`, package: `DIP-${n}`, pins: makePins(n) })
    assert.equal(spec.pins.length, n)
  }
})

test('拒绝缺脚、越界、非整数脚号与重复脚号', () => {
  const missing = makePins(8).slice(0, 7)
  badSpec({ ...demoInput(), pins: missing })

  const outOfRange = makePins(8)
  outOfRange[7]!.n = 9
  badSpec({ ...demoInput(), pins: outOfRange })

  for (const badN of [0, -1, 1.5, NaN, Infinity, '1', null, true]) {
    const pins = makePins(8)
    pins[0]!.n = badN as unknown as number
    badSpec({ ...demoInput(), pins })
  }

  const dup = makePins(8)
  dup[3]!.n = 2
  badSpec({ ...demoInput(), pins: dup })

  // 非数组 pins
  badSpec({ ...demoInput(), pins: 'nope' })
  badSpec({ ...demoInput(), pins: undefined })
})

test('拒绝多余字段、缺失/空字段与超长字符串', () => {
  badSpec({ ...demoInput(), extra: 1 })
  const pinExtra = makePins(8)
  ;(pinExtra[0] as Pin & { foo?: number }).foo = 1
  badSpec({ ...demoInput(), pins: pinExtra })

  const missingField = makePins(8) as Record<string, unknown>[]
  delete missingField[0]!.group
  badSpec({ ...demoInput(), pins: missingField })

  for (const key of ['name', 'group', 'detail'] as const) {
    const empty = makePins(8)
    empty[2][key] = ''
    badSpec({ ...demoInput(), pins: empty })
    const nonStr = makePins(8)
    ;(nonStr[2] as unknown as Record<string, unknown>)[key] = 123
    badSpec({ ...demoInput(), pins: nonStr })
  }

  badSpec({ ...demoInput(), chip: 'C'.repeat(120) })
  badSpec({ ...demoInput(), package: 'P'.repeat(120) })
  badSpec({ ...demoInput(), title: '题'.repeat(300) })
  for (const key of ['name', 'group', 'detail'] as const) {
    const longPins = makePins(8)
    longPins[0][key] = 'x'.repeat(4000)
    badSpec({ ...demoInput(), pins: longPins })
  }

  badSpec(null)
  badSpec('pinout')
  badSpec([])
  badSpec({ type: 'circuit', chip: 'DEMO-8', package: 'DIP-8', pins: makePins(8) })
})

test('统一语义：pinout 围栏、prepareCard、readCard、receipt 对合法输入一致放行', () => {
  const spec = okSpec({ type: 'pinout', chip: 'ADC0809-N', package: 'PDIP-28' })
  const raw = JSON.stringify({type:'pinout',chip:'ADC0809-N',package:'PDIP-28'})
  assert.ok(raw.length < 8000)

  const fence = validateFenceBody(raw)
  assert.equal(fence.ok, true, JSON.stringify(fence))
  assert.equal(fence.type, 'pinout')

  const input = { id: 'adc-1', title: 'ADC0809 引脚', spec: { type: 'pinout', chip: 'ADC0809-N', package: 'PDIP-28' } }
  const card = prepareCard(input)
  assert.notEqual(typeof card, 'string', String(card))
  assert.ok(card && typeof card === 'object')
  const c = card as { card: string; id: string; title: string; kind: string; code: string }
  assert.equal(c.kind, 'pinout')
  assert.equal(c.id, 'adc-1')
  const decoded = JSON.parse(c.code) as PinoutSpec
  assert.equal(decoded.type, 'pinout')
  assert.equal(decoded.pins, undefined, 'history keeps only the trusted preset ID')
  assert.deepEqual(okSpec(decoded).pins, spec.pins)

  const replayed = readCard(c)
  assert.ok(replayed, 'readCard must accept a valid pinout card')
  assert.equal(replayed!.kind, 'pinout')

  const fromArgs = receipt(undefined, [{ type: 'text', text: '[widget:ok] adc-1 已出图。' }], JSON.stringify(input))
  assert.ok(fromArgs, 'receipt from args must accept pinout')
  assert.equal(fromArgs!.kind, 'pinout')
  assert.equal(receipt(c, [])?.kind, 'pinout')
})

test('统一语义：非法 pinout 在围栏与卡片链路一致拒绝', () => {
  const badCases: unknown[] = [
    { type: 'pinout', chip: 'ADC0809', package: 'QFP-28' },
    { type: 'pinout', chip: 'DEMO-8', package: 'DIP-8', pins: makePins(7) },
    { type: 'pinout', chip: 'ADC0809', package: 'PDIP-28', pins: makePins(28) },
  ]
  for (const spec of badCases) {
    const raw = JSON.stringify(spec)
    const fence = validateFenceBody(raw)
    assert.equal(fence.ok, false, `fence should reject ${raw}`)
    assert.equal(fence.type, 'pinout')

    const toolInput = { id: 'bad-pin', title: '坏引脚', spec }
    assert.equal(typeof prepareCard(toolInput), 'string', 'prepareCard should return error string')
    assert.equal(readCard({ card: 'widget_render', id: 'bad-pin', title: '坏引脚', kind: 'pinout', code: raw }), null)
    assert.equal(receipt(undefined, [{ type: 'text', text: '[widget:ok] bad-pin 已出图。' }], JSON.stringify(toolInput)), null)
  }
})

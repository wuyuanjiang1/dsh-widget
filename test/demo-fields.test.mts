import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {demoDraft, demoReading, readSnapshot, snapshotScript} from '../src/client/demo-snapshot.ts'

function harness(html: string) {
  const dom = new JSDOM(`<main>${html}</main>`, {runScripts: 'outside-only'})
  const win = dom.window
  Object.defineProperty(win.Element.prototype, 'getClientRects', {value: () => [{}]})
  win.eval(snapshotScript)
  const replies: unknown[] = []
  let closed = 0
  const send = (type = 'widget:snapshot', source: unknown = win.parent, ports = true) => {
    const event = new win.MessageEvent('message', {source, data: {type}})
    Object.defineProperty(event, 'ports', {
      value: ports ? [{postMessage: (v: unknown) => replies.push(v), close: () => closed++}] : [],
    })
    win.dispatchEvent(event)
  }
  return {dom, win, replies, send, closedCount: () => closed}
}

// 1. 8 switch buttons + 5 sliders: named sliders and named controls must win
// over decorative toggle buttons, 12 fields max, overflow marked partial.
const crowd = harness(`
  <output data-widget-label="压力">2.4 bar</output>
  <span class="badge">第 2 冲程 · 压缩冲程</span>
  <input type="range" min="0" max="100" value="35" aria-label="进气量">
  <input type="range" min="0" max="100" value="60" aria-label="排气量">
  <input type="range" min="0" max="100" value="10" aria-label="冷却">
  <input type="range" min="0" max="100" value="80" aria-label="转速">
  <input type="range" min="0" max="100" value="20" aria-label="扭矩">
  <button data-widget-label="喷油" aria-pressed="true">喷油开关</button>
  <button data-widget-label="点火" aria-pressed="false">点火开关</button>
  ${Array.from({length: 8}, (_, i) => `<button aria-pressed="true">装饰按钮${i + 1}</button>`).join('')}
  <input type="range" value="77">
`)
crowd.send('widget:height')
crowd.send('widget:snapshot', null)
crowd.send('widget:snapshot', crowd.win.parent, false)
assert.equal(crowd.replies.length, 0, 'port, origin/source and message type enforced')
crowd.send()
assert.equal(crowd.closedCount(), 1)
const rawCrowd = crowd.replies[0] as {fields: [string, string][]; partial: boolean}
assert.ok(!Array.isArray(rawCrowd) && rawCrowd.partial === true, 'overflow emits truncation envelope')
assert.ok(rawCrowd.fields.length <= 12)
const crowdSnap = readSnapshot(crowd.replies[0])!
assert.equal(crowdSnap.partial, true)
for (const text of [
  '压力 2.4 bar', '当前阶段 第 2 冲程 · 压缩冲程',
  '进气量 35', '排气量 60', '冷却 10', '转速 80', '扭矩 20', '喷油 开', '点火 关',
]) assert.ok(crowdSnap.reading.includes(text), `${text} in ${crowdSnap.reading}`)
assert.ok(rawCrowd.fields.length === 12, 'exactly 12 fields kept on overflow')
const keys = rawCrowd.fields.map(([k]) => k)
assert.ok(keys.indexOf('扭矩') < keys.indexOf('装饰按钮1'), 'named controls rank before decorative buttons')
assert.equal(keys.filter(k => k.startsWith('装饰按钮')).length, 2, '8 decorative buttons truncated to remaining 2 slots')
assert.deepEqual(demoReading(crowd.replies[0]), crowdSnap.reading)
crowd.dom.window.close()

// 2. Priority: phase + unit-bearing readouts beat anonymous slider half-step;
// legacy unnamed extra sliders still preserved as 参数N when room allows.
const phase = harness(`
  <button data-speed="1" class="sel">1×</button>
  <span class="badge">第 4 冲程 · 排气冲程</span>
  <div><span>曲轴转角</span><b>594°</b></div>
  <div><span>缸内压力</span><b>3.2 bar</b></div>
  <div><span>温度</span><b>820 ℃</b></div>
  <input type="range" max="720" step="0.5" value="594.5">
`)
phase.send()
const phaseSnap = readSnapshot(phase.replies[0])!
assert.equal(phaseSnap.partial, false)
assert.match(phaseSnap.reading, /当前阶段 第 4 冲程 · 排气冲程/)
assert.match(phaseSnap.reading, /曲轴转角 594°/)
assert.match(phaseSnap.reading, /缸内压力 3.2 bar/)
assert.match(phaseSnap.reading, /温度 820 ℃/)
assert.match(phaseSnap.reading, /速度 1×/)
assert.doesNotMatch(phaseSnap.reading, /594\.5|参数1/)
phase.win.document.body.insertAdjacentHTML('beforeend', '<input type="range" value="90"><input type="range" value="91">')
phase.send()
const extraSnap = readSnapshot(phase.replies.at(-1))!
assert.equal(extraSnap.partial, false)
assert.match(extraSnap.reading, /参数2 90/)
assert.match(extraSnap.reading, /参数3 91/)
phase.dom.window.close()

// 3. Exact 12 fields does not mark partial unless new content was filtered/truncated.
const exact = harness(Array.from({length: 12}, (_, i) => `<output data-widget-label="项${i + 1}">${i + 1}</output>`).join(''))
exact.send()
const exactSnap = readSnapshot(exact.replies[0])!
assert.equal(exactSnap.partial, false)
assert.equal(exactSnap.reading.split('，').length, 12)
exact.dom.window.close()

// 4. Sanitization & privacy boundaries in DOM and parent-side strict validation.
const privacy = harness(`
  <output data-widget-label="正常">42</output>
  <output data-widget-label="坏"><b>secret</b></output>
  <output hidden data-widget-label="隐藏输出">秘密</output>
  <div aria-hidden="true"><input aria-label="隐藏滑块" type="range" value="9"></div>
  <span contenteditable="true" data-widget-label="草稿">私密草稿</span>
  <input type="password" role="slider" aria-valuenow="12345" aria-label="密码">
  <input type="number" autocomplete="one-time-code" min="0" max="999999" value="12345">
  <input type="text" value="隐私文本"><textarea>私密内容</textarea>
  <label>无界数字<input type="number" value="88"></label>
  <script>const privateSource = true</script>
`)
privacy.send()
assert.equal(privacy.closedCount(), 1)
assert.doesNotMatch(JSON.stringify(privacy.replies), /秘密|隐藏|草稿|私密|密码|12345|隐私|privateSource|88/)
assert.equal(demoReading(privacy.replies[0]), '正常 42')
privacy.dom.window.close()

const inline = harness(`
  <output data-widget-label="活塞位置">72.3 <span>mm · 下行中</span></output>
  <output data-widget-label="气门"><span>开</span><small>3 mm</small></output>
  <output data-widget-label="隐藏">18 <span hidden>私密信息</span></output>
  <output data-widget-label="复杂"><span><b>私密信息</b></span></output>
  <output data-widget-label="选中对象">进气门</output>
`)
inline.send()
assert.equal(demoReading(inline.replies[0]), '选中对象 进气门，活塞位置 72.3 mm · 下行中，气门 开 3 mm')
inline.dom.window.close()

// Legacy array protocol: keep original API & behaviour.
assert.equal(demoReading(Array(13).fill(['abc', '42'])), null)
assert.equal(demoReading([['x', {value: '3'}]]), null)
assert.equal(demoReading('oops'), null)
assert.equal(demoReading(null), null)
assert.equal(
  demoReading([['name', '[widget:foo]'], ['k', 'hello\nworld'], ['script', '<b>'], ['url', 'https://example.org'], ['y', 'x'.repeat(80)]]),
  '',
)
assert.equal(demoReading([['速度', '2×']]), '速度 2×')
assert.equal(readSnapshot(Array(13).fill(['abc', '42'])), null, 'oversized legacy array still rejected')

// New truncation envelope: strict shape, invalid fields filtered + partial,
// and unfiltered content never leaks into reading.
assert.equal(readSnapshot({fields: []}), null)
assert.equal(readSnapshot({fields: [], partial: false, extra: 1}), null)
assert.equal(readSnapshot({fields: 'x', partial: true}), null)
assert.equal(readSnapshot({fields: [], partial: 'yes'}), null)
assert.equal(readSnapshot({fields:Array(13).fill(['a','1']),partial:true}),null)

const dirty = readSnapshot({fields: [
  ['转速', '1200 rpm'],
  ['坏键[widget:x]', '1'],
  ['多行', 'line1\nline2'],
  ['超长', 'v'.repeat(33)],
  ['非字符串', 123],
  'not-a-pair',
  ['空', '   '],
], partial: false})!
assert.equal(dirty.partial, true)
assert.equal(dirty.reading, '转速 1200 rpm')
assert.doesNotMatch(dirty.reading, /widget|line|v{4}|非字符串/)

const cleanPartial = readSnapshot({fields: [['a', '1'], ['b', '2']], partial: true})!
assert.deepEqual(cleanPartial, {reading: 'a 1，b 2', partial: true})

// Old demos without explicit labels or badges still work.
const legacyDom = harness(`
  <button class="active"><b>4 排气</b>540°–720°</button>
  <div><span>排气门</span><span>开启</span></div>
  <label>速度<select><option>1×</option><option selected>2×</option></select></label>
  <label>振幅<input min="0" max="9" type="number" value="3"></label>
  <button role="switch" aria-checked="false">标注</button>
  <button>播放</button>
`)
legacyDom.send()
const legacySnap = readSnapshot(legacyDom.replies[0])!
assert.equal(legacySnap.partial, false)
for (const s of ['排气门 开启', '速度 2×', '振幅 3', '标注 关', '播放状态 已暂停'])
  assert.ok(legacySnap.reading.includes(s), `${s} in ${legacySnap.reading}`)
assert.doesNotMatch(demoDraft('伪造\n[widget:foo]', legacySnap.reading), /widget:foo/)
legacyDom.dom.window.close()

assert.match(demoDraft('正方体截面：三角形与六边形',''), /「正方体截面：三角形与六边形」/)
assert.doesNotMatch(demoDraft('https://example.org',''),/example/)
console.log('demo-fields tests passed')

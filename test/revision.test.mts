import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply } from '../src/host/index.ts'
import type { createRenderTool } from '../src/host/visual.ts'
import { readCard, receipt, TOOL } from '../src/shared/render.ts'
import { marker, sharedRevision, validRevision, type Revision } from '../src/shared/revision.ts'

const rev: Revision = { baseVersion: 3, token: 'fE_cba98' }
const next = { id: 'wave_1', title: '阻尼振动', spec: { type: 'damping', ratio: 0.6 } }
const explicit = { ...next, baseVersion: rev.baseVersion }
const line = marker(next.id, rev)
const request = '请把阻尼比调为 0.6。\n' + line
const invalid = /\[widget:invalid\]/
const text = (value: string) => [{ type: 'text', text: value }]

// Exercise the plugin's session/event subscriber and registered tool together.
// No built bundle, desktop, model, or persisted session is needed.
function host() {
  let tool!: ReturnType<typeof createRenderTool>
  let observe!: (session: { id: string; header?: { parentSession: string } }, event: {
    type: string; data: Record<string, unknown>
  }) => void
  apply({
    inject(keys: string[], register: Function) {
      if (keys.includes('tools')) register({ tools: { register(value: typeof tool) { tool = value } } })
    },
    systemPrompt: { section() {}, getSectionOrder: () => 0 },
    on(name, fn) { if (name === 'session/event') observe = fn as typeof observe },
    logger: { warn: message => assert.fail(message) },
  })
  assert.equal(tool.name, TOOL)
  function session(id: string, parentSession?: string, origin?:string) {
    const target = { id, header: parentSession ? { parentSession,origin } : undefined }
    let turn = 0
    const emit = (type: string, data: object = {}) => observe(target, { type, data: { ...(type==='user/message'?{}:{turn}), ...data } })
    const user = (message: string, kind = 'user') => emit('user/message', { source: { kind }, content: text(message) })
    function start(message?: string) {
      turn++
      emit('turn/start')
      if (message !== undefined) user(message)
    }
    function call(args: unknown, callId = 'same', name = TOOL) {
      emit('tool/call', { callId, name, arguments: JSON.stringify(args) })
      return { agent: { session: target }, callId }
    }
    const run = (args: unknown) => tool.execute(args, call(args))
    return { start, user, emit, call, run }
  }
  return { tool, session }
}

test('版本引用须独占一行，ID、版本和一次性标识严格匹配', () => {
  assert.equal(line, '【图表 wave_1 · v3 · fE_cba98】')
  assert.equal(validRevision(rev), true)
  assert.deepEqual(sharedRevision('问题\r\n' + line + ' \t\r\n补充', next.id), rev)
  for (const baseVersion of [1, 999999999]) {
    const r = { ...rev, baseVersion }
    assert.deepEqual(sharedRevision(marker(next.id, r), next.id), r)
  }
  for (const bad of ['> ' + line, line + ' 附加文字', line.replace('v3', 'v03'), line.replace('v3', 'v0'),
    line.replace('v3', 'v1000000000'), line.replace(rev.token, 'invalid'), marker('wave-1', rev)]) {
    assert.equal(sharedRevision(bad, next.id), undefined, bad)
  }
})

test('真实用户引用允许显式版本，也允许在同 ID 唯一匹配时省略版本', async () => {
  for (const args of [explicit, { ...next, baseVersion: '3' }, next]) {
    const { session, tool } = host()
    const a = session('A')
    a.start(request)
    a.emit('assistant/message', { message: { content: text('按当前选择调整。') } })
    const card = await a.run(args)
    assert.deepEqual(card.update, rev)
    assert.equal(card.id, next.id)
    assert.equal(JSON.parse(card.code).ratio, 0.6)
    assert.deepEqual(tool.output.presentationMeta(args, card).update, rev)
    assert.equal(tool.output.render(args, card)[0]!.text.split('\n').at(-1), line)
  }
})

test('无引用、其他 ID、重复或歧义引用都不能授权更新', async () => {
  const { session } = host()
  const a = session('A')
  for (const prompt of ['请画图', marker('other', rev), line + '\n' + line,
    line + '\n' + marker('other', rev), line + '\n' + marker(next.id, { ...rev, baseVersion: 4 })]) {
    a.start(prompt)
    await assert.rejects(a.run(explicit), invalid)
    assert.equal((await a.run(next)).update, undefined)
  }
})

test('旧版本、越界值、非标量或直接夹带更新元数据被拒绝', async () => {
  const a = host().session('A')
  a.start(request)
  for (const baseVersion of [2, 4, 0, -1, 3.5, null, true, '03', '3.0', [3], {}]) {
    await assert.rejects(a.run({ ...next, baseVersion }), invalid)
  }
  for (const args of [{ ...next, update: rev }, { ...next, ...rev }, { ...next, sessionId: 'B' }]) {
    await assert.rejects(a.run(args), invalid)
  }
})

test('工具、插件、助手和非正文内容都不能充当用户引用', async () => {
  const { session } = host()
  const a = session('A')
  a.start('请另画一张图')
  for (const source of ['tool', 'assistant', 'plugin', 'plugin:@wuyuan/dsh-widget']) a.user(request, source)
  a.emit('user/message', { content: text(request) })
  a.emit('user/message', { source: { kind: 'user' }, content: [{ type: 'reasoning', text: request }] })
  a.emit('assistant/message', { message: { source: { kind: 'user' }, content: text(request) } })
  a.emit('tool/result', { message: { source: { callId: 'fake' }, content: text(request) } })
  a.call({ prompt: request }, 'foreign', 'other_tool')
  await assert.rejects(a.run(explicit), invalid)
  assert.equal((await a.run(next)).update, undefined)
})

test('只认当前会话中待执行的 widget_render，不能借用并发同名调用或子会话', async () => {
  const { session, tool } = host()
  const a = session('A'), b = session('B'), child = session('child', 'A')
  a.start(request)
  b.start('继续解释')
  child.start(request)
  const ca = a.call(explicit), cb = b.call(explicit)
  await assert.rejects(tool.execute(explicit, {}), invalid)
  await assert.rejects(tool.execute(explicit, { ...ca, callId: 'unknown' }), invalid)
  await assert.rejects(tool.execute(explicit, a.call(explicit, 'read-1', 'read')), invalid)
  await assert.rejects(tool.execute(explicit, cb), invalid)
  await assert.rejects(child.run(explicit), invalid)
  assert.equal((await b.run(next)).update, undefined)
  assert.deepEqual((await tool.execute(explicit, ca)).update, rev)
})

test('普通侧会话和撤回后的会话使用各自引用，子代理不能更新',async()=>{
  const {session}=host()
  for(const origin of ['side','rewind','subagent']) {
    const agent=session(origin,'original',origin)
    agent.start(request)
    if(origin==='subagent') await assert.rejects(agent.run(explicit),invalid)
    else assert.deepEqual((await agent.run(explicit)).update,rev)
  }
})

test('工具执行完成、轮次结束、新一轮开始或用户换题后不再沿用旧引用', async () => {
  const { session, tool } = host()
  const a = session('A')
  a.start(request)
  const run = a.call(explicit)
  const card = await tool.execute(explicit, run)
  a.emit('tool/result', { meta: card, message: {
    source: { callId: run.callId }, content: tool.output.render(explicit, card), isError: false,
  } })
  await assert.rejects(tool.execute(explicit, run), invalid)
  a.call(explicit)
  a.emit('turn/end')
  await assert.rejects(tool.execute(explicit, run), invalid)
  a.start(request)
  a.user('这次画一张新的')
  await assert.rejects(a.run(explicit), invalid)
  a.start(request)
  a.start()
  await assert.rejects(a.run(explicit), invalid)
})

test('三维场景不参与覆盖，新 ID 的场景和普通新图保持原有行为', async () => {
  const { session, tool } = host()
  const a = session('A')
  a.start(request)
  const scene = { ...next, title: '日地月', spec: { preset: 'solar' } }
  await assert.rejects(a.run(scene), invalid)
  await assert.rejects(a.run({ ...scene, baseVersion: 3 }), invalid)
  const fresh = { ...next, id: 'new_wave' }
  const ordinary = await a.run(fresh)
  assert.equal(ordinary.update, undefined)
  assert.deepEqual(ordinary, await tool.execute(fresh, {}))
  assert.deepEqual(receipt(null, tool.output.render(fresh, ordinary), JSON.stringify(fresh)), ordinary)
  a.start('请画日地月')
  const solar = await a.run(scene)
  assert.equal(solar.kind, 'scene')
  assert.equal(solar.update, undefined)
  assert.deepEqual(receipt(null, tool.output.render(scene, solar), JSON.stringify(scene)), solar)
  assert.equal(receipt({ ...solar, update: rev }, []), null)
  assert.equal(receipt(null, text('[widget:ok] ' + next.id + ' 已提交更新。\n' + line), JSON.stringify(scene)), null)
})

async function history(args: object = explicit) {
  const { session, tool } = host()
  const a = session('A')
  a.start(request)
  const card = await a.run(args)
  const content = tool.output.render(args, card)
  return { card, content, message: content[0]!.text, raw: JSON.stringify(args) }
}

test('新旧宿主回放均保留经校验的更新引用，包括省略 baseVersion 的请求', async () => {
  for (const args of [next, explicit, { ...next, baseVersion: '3' }]) {
    const { card, content, raw } = await history(args)
    assert.deepEqual(readCard(card), card)
    assert.deepEqual(receipt(JSON.parse(JSON.stringify(card)), []), card)
    for (const meta of [undefined, null]) assert.deepEqual(receipt(meta, content, raw), card)
  }
})

test('坏 meta 不得降级绕过校验，非法版本、额外字段、损坏代码均不回放', async () => {
  const { card, content, raw } = await history()
  for (const update of [null, [], {}, { ...rev, ref: 'bad' }, { ...rev, token: 'bad' },
    { ...rev, sessionId: 'A' }, ...[0, -1, 1.1, 1000000000, '3'].map(baseVersion => ({ ...rev, baseVersion }))]) {
    assert.equal(validRevision(update), false)
    assert.equal(receipt({ ...card, update }, content, raw), null)
  }
  for (const meta of [{}, { ...card, code: '{' }, { ...card, kind: 'scene' }, { ...card, id: '' }]) {
    assert.equal(receipt(meta, content, raw), null)
  }
})

test('旧宿主仅有占位元数据时允许核对原始参数和完整的新图回执，不能绕过坏卡或版本校验', async () => {
  const { session,tool }=host()
  const a=session('A')
  a.start('画一张阻尼图')
  const original=await a.run(next)
  const raw=JSON.stringify(next)
  const content=tool.output.render(next,original)
  for (const meta of [{},{display:'legacy'}]) {
    assert.deepEqual(receipt(meta,content,raw),original)
    assert.equal(receipt(meta,text('[widget:ok] '+next.id+' 已提交更'),raw),null)
    assert.equal(receipt(meta,content,JSON.stringify(explicit)),null)
  }
  for (const meta of [{card:TOOL},{code:'{}'},{update:rev},{kind:'plot'},[],false]) {
    assert.equal(receipt(meta,content,raw),null)
  }
})

test('缺失 meta 时拒绝坏参数、错误回执、错图、错版及重复引用', async () => {
  const { content, raw, message } = await history()
  for (const bad of [undefined, '', 'null', '{', '[]', ' '.repeat(16001),
    JSON.stringify({ ...explicit, baseVersion: 2 }), JSON.stringify({ ...explicit, id: 'other' })]) {
    assert.equal(receipt(undefined, content, bad), null)
  }
  for (const bad of [[], [...content, ...content], [{ type: 'reasoning', text: message }],
    text(message.replace('[widget:ok]', '[widget:invalid]')), text(message.replace(line, '')),
    text(message.replace(line, marker('other', rev))), text(message.replace('v3', 'v2')),
    text(message.replace(rev.token, 'bad')), text(message + '\n' + line)]) {
    assert.equal(receipt(null, bad, raw), null)
  }
})

test('旧宿主回放不能把数组版本强制转成合法数字', async () => {
  const { content } = await history()
  assert.equal(receipt(undefined, content, JSON.stringify({ ...next, baseVersion: [3] })), null)
})

test('自动绑定的更新回执被截断时不得降级成普通新图', async () => {
  const { message, raw } = await history(next)
  assert.equal(receipt(undefined, text(message.split('\n')[0]!), raw), null)
})

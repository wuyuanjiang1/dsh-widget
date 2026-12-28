// Exercise the actual host entry point installed from the repository.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { apply } from '../lib/index.js'

const bundle = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
const fence = body => ['```widget', JSON.stringify(body), '```'].join('\n')

// The registry also converts guidance.order into a prompt section. DSH 0.4
// rejects a non-finite order on either path, even for an installed plugin.
for (const legacy of [true,false]) {
  const orders = new Map([['TOOLS_SDK',5000]])
  if (legacy) orders.set('STRUCTURED_OUTPUT',9900)
  const installed = new Map()
  const systemPrompt = {
    getSectionOrder: name => orders.get(name),
    section({ name, order }) {
      assert.ok(Number.isFinite(order), 'invalid prompt order for ' + name)
      installed.set(name, order)
    },
  }
  apply({
    systemPrompt,
    inject(keys, setup) {
      if (keys.includes('tools')) setup({tools:{register({name,guidance}) {
        systemPrompt.section({name,order:systemPrompt.getSectionOrder(guidance.order)})
      }}})
    },
  })
  assert.ok(installed.has('widget_render'))
  assert.equal(installed.get('widget:protocol'), installed.get('widget_render') + 1)
}

// The real bundled provider must expose only one user-facing slash command.
let provider
apply({
  inject(keys, setup) {
    if (keys.includes('skills')) setup({skills:{ registerProvider(make) { provider=make() } }})
  },
  systemPrompt: { getSectionOrder: () => 0, section() {} },
})
const catalog = await provider.list()
assert.deepEqual(catalog.map(x=>x.name),['widget','widget-lab'])
assert.deepEqual(catalog.filter(x=>x.invocation.userInvocable).map(x=>x.name),['widget'])
const [full,lab] = await Promise.all(catalog.map(x=>provider.get(x)))
assert.equal(lab.invocation.modelInvocable,true)
assert.equal(lab.name,'widget-lab')
assert.ok(lab.content.includes('```widget-html'))
assert.ok(full.content.includes('## 三维演示') && !lab.content.includes('## 三维演示'))
assert.equal((await provider.get()).content,full.content)

for (const config of [undefined, { runtimeCheck: true }, { runtimeCheck: false }]) {
  const handlers = new Map()
  const warnings = []
  apply({
    inject() {},
    systemPrompt: { getSectionOrder: () => 0, section() {} },
    on: (event, fn) => handlers.set(event, fn),
    logger: { warn: message => warnings.push(message) },
  }, config)

  const session = { id: 'widget-test' }
  const messages = []
  const agent = { session, steer: message => messages.push(message) }
  function runTurn(turn, text, {request='',aborted=false}={}) {
    const emit = handlers.get('session/event')
    emit(session, { type: 'turn/start', data: { turn } })
    if (request) emit(session, { type: 'user/message',data:{source:{kind:'user'},content:[{type:'text',text:request}]}})
    emit(session, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } })
    const stop = handlers.get('agent/turn-stopping')
    stop({ agent, turn, signal:{aborted} })
    stop({ agent, turn, signal:{aborted} })
    assert.deepEqual(warnings, [])
  }

  // Valid shape, but would throw if the host tried to evaluate it.
  const program = fence({ type: 'program', src: 'throw new Error("client-only")' })
  runTurn(1, program)
  assert.equal(messages.length, 0, 'runtime errors must stay on the client')
  runTurn(2, [program, fence({ type: 'program' })].join('\n'))
  assert.equal(messages.length, 1, 'a structural error still triggers one repair')
  assert.equal(messages[0].source.form, undefined, 'do not publish a repair notice')
  assert.equal(messages[0].source.summary, undefined)
  const diagnostic = messages[0].content[0].text
  assert.match(diagnostic, /fence=2 .*type=program/)
  assert.doesNotMatch(diagnostic, /client-only|fence=1 /)

  const html=['```widget-html HIDDEN_TITLE','<script>globalThis.__unexpectedWidgetCall=1;',
    'const data=[{n:1}];data[1].n; // HIDDEN_SOURCE','</script>','```'].join('\n')
  runTurn(3,[fence({type:'damping',ratio:.2}),html,html].join('\n'))
  assert.equal(globalThis.__unexpectedWidgetCall,undefined)
  assert.equal(messages.length,2)
  const feedback=messages[1].content[0].text
  assert.match(feedback,/fence=2 .*type=widget-html/)
  assert.match(feedback,/数组下标 1 越界/)
  assert.doesNotMatch(feedback,/fence=[13] |HIDDEN|<script>|__unexpectedWidgetCall|excerpt=/)
  runTurn(4,html,{aborted:true})
  runTurn(5,html,{request:'只要文字解释这段代码'})
  runTurn(6,html,{request:'原样输出这段示例，不要改写'})
  runTurn(7,html.replace('widget-html','html'))
  session.header={origin:'subagent'}
  runTurn(8,html)
  delete session.header
  assert.equal(messages.length,2,'skip cancelled, text-only, quoted, ordinary HTML and child turns')
  runTurn(9,html)
  assert.equal(messages.length,3,'a new turn has an independent retry budget')
}

assert.doesNotMatch(bundle, /['"](?:node:)?vm['"]|\b(?:eval|Function|runInNewContext|runInContext)\s*\(|\bruntimeCheck\b/)
console.log('✓ 宿主只对围栏做静态校验，旧配置无法启用脚本求值，结构错误仍会去重纠错')

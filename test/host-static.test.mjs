// Exercise the actual host entry point installed from the repository.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { apply } from '../lib/index.js'

const bundle = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
const fence = body => ['```widget', JSON.stringify(body), '```'].join('\n')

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
  function runTurn(turn, text) {
    const emit = handlers.get('session/event')
    emit(session, { type: 'turn/start', data: { turn } })
    emit(session, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } })
    const stop = handlers.get('agent/turn-stopping')
    stop({ agent, turn })
    stop({ agent, turn })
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
}

assert.doesNotMatch(bundle, /['"](?:node:)?vm['"]|\b(?:eval|Function|runInNewContext|runInContext)\s*\(|\bruntimeCheck\b/)
console.log('✓ 宿主只对围栏做静态校验，旧配置无法启用脚本求值，结构错误仍会去重纠错')

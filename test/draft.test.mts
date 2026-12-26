import assert from 'node:assert/strict'
import { test } from 'node:test'
import { draftFor, type DraftHost } from '../src/client/draft.ts'

// Model the public rc.4 contract, including identity-stable bindings and synchronous results.
function session(id: string) {
  const calls: { target: unknown; options: unknown }[] = []
  const forbidden: string[] = []
  const editor = {
    phase: 'plain',
    enabled: true,
    paragraphs: ['原草稿，保留此段'],
    state: { getSnapshot: () => ({ phase: editor.phase }) },
    canInsertReferences: () => editor.enabled,
    setDraft: () => forbidden.push('setDraft'),
    submit: () => forbidden.push('submit'),
  }
  const input = {
    result: 'applied',
    for(scope: unknown) {
      assert.equal(scope, binding.ctx)
      return editor
    },
    requestDraftInitialization(target: unknown, options: { prompt: string; whenDraftExists: string }) {
      calls.push({ target, options })
      if (this.result === 'applied') editor.paragraphs.push(options.prompt)
      return this.result
    },
  }
  const conversation = { input, send: () => forbidden.push('send') }
  const binding = { sessionId: id, ctx: { get: (key: string) => key === 'conversation' ? conversation : undefined } }
  return { binding, calls, forbidden, input, editor }
}

test('旧宿主、缺失作用域或缺少追加能力时退回手动复制', () => {
  for (const ctx of [{}, { sessions: {} }, { sessions: { binding: () => undefined } }]) {
    assert.equal(draftFor(ctx, 'A')('内容'), false)
  }
  const forbidden: string[] = []
  for (const service of [undefined, {}, {
    send: () => forbidden.push('send'),
    input: { setDraft: () => forbidden.push('setDraft'), submit: () => forbidden.push('submit') },
  }]) {
    const binding = { sessionId: 'A', ctx: { get: () => service } }
    assert.equal(draftFor({ sessions: { binding: () => binding } }, 'A')('内容'), false)
  }
  assert.deepEqual(forbidden, [])
})

test('每次明确操作只追加一次，保留原文，不提交或覆盖', () => {
  const a = session('A')
  const ctx: DraftHost = { sessions: { binding: id => id === 'A' ? a.binding : undefined } }
  const append = draftFor(ctx, 'A')
  assert.deepEqual(a.calls, [])
  const prompts = ['阻尼 = 0.6\n为什么衰减更快？', '  继续比较  ', '  继续比较  ']
  for (const text of prompts) assert.equal(append(text), true)
  assert.deepEqual(a.editor.paragraphs, ['原草稿，保留此段', ...prompts])
  assert.equal(a.calls.length, prompts.length)
  a.calls.forEach(({ target, options }, i) => {
    assert.equal(target, a.binding)
    assert.deepEqual(options, { prompt: prompts[i], whenDraftExists: 'append' })
  })
  assert.deepEqual(a.forbidden, [])
})

test('空会话、空文本和编辑器会滤空的占位符均不写入', () => {
  const a = session('A')
  const ctx = { sessions: { binding: () => a.binding } }
  for (const id of ['', '  ', 'B']) assert.equal(draftFor(ctx, id)('内容'), false)
  const append = draftFor(ctx, 'A')
  for (const text of ['', ' \n ', '\uE100\uE11D\uFFFC']) assert.equal(append(text), false)
  assert.deepEqual(a.calls, [])
})

test('会话切换后旧回调不能写到新目标，同 ID 重开也要重新绑定', () => {
  const a = session('A'), b = session('B'), reopened = session('A')
  let live: typeof a.binding | undefined = a.binding
  const ctx = { sessions: { binding: () => live } }
  const old = draftFor(ctx, 'A')
  live = b.binding
  assert.equal(old('错误会话'), false)
  assert.equal(draftFor(ctx, 'A')('宿主给错会话'), false)
  live = undefined
  assert.equal(old('已关闭'), false)
  const missing = draftFor(ctx, 'A')
  live = reopened.binding
  assert.equal(old('旧卡片'), false)
  assert.equal(missing('未绑定'), false)
  assert.equal(draftFor(ctx, 'A')('重开的卡片'), true)
  assert.deepEqual(a.calls, [])
  assert.deepEqual(b.calls, [])
  assert.deepEqual(reopened.editor.paragraphs, ['原草稿，保留此段', '重开的卡片'])
})

test('同时保留多份会话时严格按指定 ID 寻址', () => {
  const a = session('A'), b = session('B')
  const bindings = new Map([['A', a.binding], ['B', b.binding]])
  const ctx = { sessions: { binding: (id: string) => bindings.get(id) } }
  const appendA = draftFor(ctx, 'A'), appendB = draftFor(ctx, 'B')
  assert.equal(appendB('只写 B'), true)
  assert.equal(appendA('只写 A'), true)
  assert.deepEqual(a.editor.paragraphs, ['原草稿，保留此段', '只写 A'])
  assert.deepEqual(b.editor.paragraphs, ['原草稿，保留此段', '只写 B'])
})

test('命令、提交中或输入框被停用时不追加，恢复后允许重试', () => {
  const a = session('A')
  const append = draftFor({ sessions: { binding: () => a.binding } }, 'A')
  for (const phase of ['claimed', 'adjudicating', 'submitting', 'sending']) {
    a.editor.phase = phase
    assert.equal(append('不能写'), false)
  }
  a.editor.phase = 'plain'
  a.editor.enabled = false
  assert.equal(append('已禁用'), false)
  assert.deepEqual(a.calls, [])
  a.editor.enabled = true
  assert.equal(append('恢复'), true)
})

test('只有同步 applied 表示成功，不重试、不改用其他接口', () => {
  const a = session('A')
  const append = draftFor({ sessions: { binding: () => a.binding } }, 'A')
  for (const result of ['preserved', 'blocked', 'unknown']) {
    a.input.result = result
    assert.equal(append('未写入'), false)
  }
  assert.equal(a.calls.length, 3)
  assert.deepEqual(a.editor.paragraphs, ['原草稿，保留此段'])
  assert.deepEqual(a.forbidden, [])
})

test('兼容只公开按会话追加接口的宿主', () => {
  const prompts: string[] = []
  const input = {
    requestDraftInitialization(target: unknown, options: { prompt: string; whenDraftExists: string }) {
      assert.equal(target, binding)
      assert.equal(options.whenDraftExists, 'append')
      prompts.push(options.prompt)
      return 'applied'
    },
  }
  const binding = { sessionId: 'A', ctx: { get: () => ({ input }) } }
  assert.equal(draftFor({ sessions: { binding: () => binding } }, 'A')('可编辑'), true)
  assert.deepEqual(prompts, ['可编辑'])
})

test('解析会话、读取服务或执行追加时抛错均安全失败', () => {
  const fail = (): never => { throw new Error('disposed') }
  assert.equal(draftFor({ sessions: { binding: fail } }, 'A')('异常'), false)
  const a = session('A')
  const sessions = { binding: () => a.binding }
  const append = draftFor({ sessions }, 'A')
  sessions.binding = fail
  assert.equal(append('已失效'), false)
  sessions.binding = () => a.binding
  a.input.requestDraftInitialization = fail
  assert.equal(append('写入异常'), false)
  a.input.for = fail
  assert.equal(append('输入框已卸载'), false)
  a.binding.ctx.get = fail
  assert.equal(append('服务已卸载'), false)
  assert.deepEqual(a.calls, [])
  assert.deepEqual(a.forbidden, [])
})

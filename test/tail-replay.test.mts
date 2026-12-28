import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { widgetTurns, ptcTurns, registerCards } from '../src/client/tool-card.tsx'
import { TOOL, prepareCard, type Card } from '../src/shared/render.ts'

const dom = new JSDOM('<!doctype html><main></main>', { pretendToBeVisual: true })
const w = dom.window
Object.assign(globalThis, {
  window: w, document: w.document, HTMLElement: w.HTMLElement, Node: w.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
})

// Build genuine tool receipts through the shared validator.
function makeReceipt(id: string, title: string, spec: Record<string, unknown>): Card {
  const card = prepareCard({ id, title, spec })
  assert.notEqual(typeof card, 'string', `expected valid card for ${id}: ${card}`)
  return card as Card
}
const okText = (card: Card) => [{ type: 'text', text: `[widget:ok] ${card.id} 已出图。图已交付。` }]

const waveA = makeReceipt('wave', '正弦曲线', { type: 'plot', expr: 'sin(x)', xMin: -6, xMax: 6 })
const waveB = makeReceipt('wave', '余弦曲线', { type: 'plot', expr: 'cos(x)', xMin: -6, xMax: 6 })
const damp = makeReceipt('damp', '阻尼振动', { type: 'damping', ratio: 0.25 })
const solarA = makeReceipt('orbit-a', '日地月甲', { preset: 'solar' })
const solarB = makeReceipt('orbit-b', '日地月乙', { preset: 'solar' })
const knot = makeReceipt('knot', '三叶结', { preset: 'knot' })
const cube = makeReceipt('cube', '正方体截面', { preset: 'cube-section' })

type Ev = { type: string; data: Record<string, unknown> }
const ev = (type: string, data: Record<string, unknown> = {}): Ev => ({ type, data: { turn: 1, ...data } })
const callEv = (callId: string, args: Record<string, unknown>) =>
  ev('tool/call', { callId, name: TOOL, arguments: JSON.stringify(args) })
const resultEv = (callId: string, card: Card | null, options: { error?: boolean; omitMeta?: boolean; args?: Record<string, unknown> } = {}) =>
  ev('tool/result', {
    message: { source: { callId }, isError: options.error ?? false, content: card ? okText(card) : [{ type: 'text', text: 'failed' }] },
    ...(options.omitMeta || !card ? {} : { meta: card }),
  })

// Replay events through the public definition exactly as a fresh session open does.
function replay(events: Ev[]) {
  const start = events.find(e => e.type === 'turn/start') ?? ev('turn/start')
  let state = widgetTurns.start(null, { event: start })
  for (const e of events) {
    if (e === start || e.type === 'turn/start') continue
    if (!widgetTurns.match(e)) continue
    state = widgetTurns.update({ state }, { event: e })
  }
  const value = widgetTurns.buildLocationData({ state }, 'turn')?.value
  return (value ?? []) as { card: Card; calls: string[] }[]
}

// Mock host capturing registered slot views.
const views = new Map<string, any>()
const definitions=new Map<string,typeof widgetTurns|typeof ptcTurns>()
const ctx = {
  configForms: { developerTools: { enabled: {} } },
  slots: {
    inject(_name: string, cb: () => unknown) { cb() },
    register(spec: { key?: string; name?: string }, view: unknown) {
      views.set(spec.key ?? spec.name ?? '', view)
      return () => {}
    },
  },
  inject(_keys: string[], cb: (c: unknown) => unknown) { cb(ctx) },
  uiConversation: { events: { register(d: typeof widgetTurns|typeof ptcTurns) { definitions.set(d.kind,d);return () => {} } } },
}
// A pure, non-executing stand-in for Markdown widget fences.
const WidgetStub = ({ code }: { code: string }) => h('div', { className: 'stub-widget', 'data-code': code })
registerCards(ctx as never, WidgetStub)
assert.equal(definitions.get(widgetTurns.kind), widgetTurns)
assert.equal(definitions.get(ptcTurns.kind), ptcTurns)
const TailView = views.get('conversation.chat.turnTail')!
const RowView = views.get(TOOL)!
assert.ok(TailView && RowView)

const root = createRoot(document.querySelector('main')!)
const preview = { useInteractivePreview: () => false }
const fence = (body: string, lang = 'widget', info = '') =>
  `\`\`\`${lang}${info ? ' ' + info : ''}\n${body}\n\`\`\``
const jsonFence = (obj: unknown, lang = 'widget', info = '') => fence(JSON.stringify(obj), lang, info)

type RowSpec = { sessionId?: string; callId: string; card?: Card | null; isError?: boolean }
async function show(opts: {
  entries?: { card: Card; calls: string[] }[] | null
  body?: string
  rows?: RowSpec[]
  tail?: boolean
  sessionId?: string
  tailData?: Record<string, unknown>
}) {
  const data = new Map<string, unknown>()
  if (opts.entries !== undefined && opts.entries !== null) data.set('dsh-widget', opts.entries)
  if (opts.body !== undefined) data.set('turn-tail', { closing: { blocks: [{ kind: 'text', text: opts.body }] } })
  if (opts.tailData) for (const [k, v] of Object.entries(opts.tailData)) data.set(k, v)
  await act(async () => {
    root.render(h('div', {},
      ...(opts.rows ?? []).map(r => h(RowView, {
        key: (r.sessionId ?? 's') + ':' + r.callId, ...preview,
        sessionId: r.sessionId ?? 's', callId: r.callId, phase: 'result',
        block: { meta: r.card === null ? undefined : r.card, isError: r.isError ?? false },
      })),
      (opts.tail ?? true) && h(TailView, { ...preview, sessionId: opts.sessionId ?? 's', turn: { data } }),
    ))
  })
}

try {
  // 1. Same id: latest result wins, all call ids tracked, one tail surface, tool rows defer.
  const argsA = { id: 'wave', title: '正弦曲线', spec: { type: 'plot', expr: 'sin(x)', xMin: -6, xMax: 6 } }
  const argsB = { id: 'wave', title: '余弦曲线', spec: { type: 'plot', expr: 'cos(x)', xMin: -6, xMax: 6 } }
  const argsD = { id: 'damp', title: '阻尼振动', spec: { type: 'damping', ratio: 0.25 } }
  const events: Ev[] = [
    ev('turn/start'),
    callEv('c1', argsA), resultEv('c1', waveA),
    callEv('c2', argsB), resultEv('c2', waveB),
    callEv('c3', argsD), resultEv('c3', damp),
    callEv('err', argsA), resultEv('err', null, { error: true }),
  ]
  const entries = replay(events)
  assert.equal(entries.length, 2)
  assert.deepEqual(entries.map(e => e.card.code), [waveB.code, damp.code])
  assert.deepEqual(entries.map(e => e.calls), [['c1', 'c2'], ['c3']])

  // DSH 0.4 records nested calls without data.turn. The host resolves the
  // turn afterwards and permits just one publisher per turn and key.
  let prev:ReturnType<typeof ptcTurns.start>|undefined
  let seq=0
  function project(type:string,data:Record<string,unknown>,turn=1) {
    const event={type,seq:++seq,data}
    if (!ptcTurns.match(event)) return null
    const state=ptcTurns.start(null,{event,location:{turn:{turn}}},{
      previous(kind){assert.equal(kind,ptcTurns.kind);return prev ? {state:prev} : undefined},
    })
    prev=state
    assert.equal(ptcTurns.buildLocationData({state},'step'),null)
    return ptcTurns.buildLocationData({state},'turn')
  }
  const nested=(subCallId:string,card:Card,extra={})=>({
    rootCallId:'program',parentCallId:'program',subCallId,name:TOOL,isError:false,meta:card,content:okText(card),...extra,
  })
  const settle='tool/ptc-dispatch'
  assert.equal(project('tool/ptc-dispatch-start',nested('pending',waveA)),null)
  assert.equal(project(settle,nested('c1',waveA)),null)
  assert.equal(project(settle,nested('c2',waveB,{meta:undefined,arguments:argsB})),null)
  assert.equal(project(settle,nested('c3',damp,{meta:{},arguments:argsD})),null)
  assert.equal(project(settle,nested('foreign',waveA,{name:'another_tool'})),null)
  assert.equal(project(settle,nested('failed',waveA,{isError:true})),null)
  assert.equal(project(settle,nested('bad',waveA,{meta:{...waveA,code:'not JSON'}})),null)
  assert.equal(project(settle,nested('huge',waveA,{meta:undefined,arguments:{...argsA,padding:'z'.repeat(16000)}})),null)
  assert.equal(project(settle,nested('cycle',waveA,{meta:undefined,arguments:{get self(){return this}}})),null)
  const ptc=project('turn/end',{turn:1})
  assert.deepEqual(ptc,{kind:'turn',turn:1,key:'dsh-widget-ptc',value:entries})
  assert.equal(project('turn/end',{turn:2},2),null)
  project(settle,nested('skipped',waveA),3)
  assert.equal(project('turn/end',{turn:4},4),null)
  await show({tailData:{[ptc!.key]:ptc!.value},rows:[{callId:'c1',card:waveA}]})
  assert.equal(document.querySelectorAll('.stub-widget').length,2)
  assert.equal(document.querySelectorAll('small').length,1)
  await show({tailData:{[ptc!.key]:ptc!.value},body:jsonFence(argsB.spec)})
  assert.equal(document.querySelectorAll('.stub-widget').length,1)

  const rows: RowSpec[] = [
    { callId: 'c1', card: waveA }, { callId: 'c2', card: waveB },
    { callId: 'c3', card: damp }, { callId: 'err', card: null, isError: true },
  ]
  await show({ entries, body: '请看下面的曲线。', rows })
  // Tail renders waveB + damp (2 surfaces); rows c1/c2/c3 show small receipts, err row keeps hint.
  assert.equal(document.querySelectorAll('.wtd, .stub-widget').length, 2)
  assert.equal(document.querySelectorAll('small').length, 3)
  assert.match(document.querySelector('main')!.textContent!, /交互图未生成/)

  // Tool row fallback before Tail mounts, and recovery when Tail unmounts (folding/unmount safety).
  await show({ entries, rows, tail: false })
  assert.equal(document.querySelectorAll('.wtd, .stub-widget').length, 3)
  assert.equal(document.querySelectorAll('small').length, 0)
  await show({ entries, rows, tail: true })
  assert.equal(document.querySelectorAll('small').length, 3)
  await act(async () => { root.render(h('div', {})) })

  // 2. History replay: fresh replay without meta (argsRaw + [widget:ok] text) matches meta replay.
  const noMetaEvents: Ev[] = [
    ev('turn/start'),
    ...events.filter(e => e.type === 'tool/call' || e.type === 'tool/result').flatMap(e => {
      if (e.type === 'tool/call') return [e]
      const callId = (e.data.message as { source: { callId: string } }).source.callId
      const found = entries.flatMap(en => en.calls.includes(callId) ? [en.card] : [])[0]
      return found ? [resultEv(callId, found, { omitMeta: true })] : []
    }),
  ]
  const replayed = replay(noMetaEvents)
  assert.deepEqual(replayed, entries)
  await show({ entries: replayed, body: '' })
  assert.equal(document.querySelectorAll('.wtd, .stub-widget').length, 2)

  // 3. Exact body fence match (different title, quoted numbers, key order, CRLF) suppresses tail duplicate.
  const bodyWave = jsonFence({ title: '改名了', xMax: '6', expr: 'cos(x)', xMin: '-6', type: 'plot' })
  await show({ entries, body: '解释如下。\r\n' + bodyWave.replace(/\n/g, '\r\n') + '\r\n', rows })
  assert.equal(document.querySelectorAll('.stub-widget').length, 1, 'cos(x) body fence suppresses wave tail card, leaving damp')
  assert.equal(document.querySelectorAll('small').length, 3, 'body-replaced tool row stays collapsed while tail owns calls')

  // A normalized flow tool receipt and the model's compact fence (omitted
  // defaults and numeric IDs) are the same network. A changed rate is not.
  const routing={type:'flow',mode:'line',stations:[{id:17,next:[8]},{id:43,next:[8]},{id:8}]}
  const flows=[{card:makeReceipt('parcel','分拣',routing),calls:['f1']}]
  await show({entries:flows,body:jsonFence(routing)})
  assert.equal(document.querySelectorAll('.stub-widget').length,0)
  await show({entries:flows,body:jsonFence({...routing,interval:2})})
  assert.equal(document.querySelectorAll('.stub-widget').length,1)

  // Same for damping in body, both replaced -> no tail surfaces.
  await show({ entries, body: bodyWave + '\n\n' + jsonFence({ type: 'damping', ratio: '0.25', title: '另一标题' }), rows })
  assert.equal(document.querySelectorAll('.stub-widget').length, 0)
  assert.equal(document.querySelectorAll('.wtd').length, 0)

  // Top-level id inside JSON fails body validation and must NOT suppress the tool card.
  await show({ entries, body: jsonFence({ id: "wave", type: "plot", expr: "x+1" }), rows })
  assert.equal(document.querySelectorAll(".wtd, .stub-widget").length, 2, "top-level JSON id is not stripped before validation")

  // 4. Explicit same-id body replacement via info-string `id=wave` (does not break renderer JSON).
  const replacement = jsonFence({ type: 'plot', expr: 'sin(2*x)', xMin: 0, xMax: 4 }, 'widget', 'wave说明 id=wave')
  await show({ entries, body: '更新版本：\n' + replacement, rows })
  // wave replaced in body; damp remains in tail -> 1 tail surface + small rows.
  assert.equal(document.querySelectorAll('.wtd, .stub-widget').length, 1)
  assert.match(document.querySelector('.stub-widget')!.getAttribute('data-code')!, /damping/)
  assert.equal(document.querySelectorAll('small').length, 3)

  // Invalid same-id body fence must NOT suppress the valid tool card.
  await show({ entries, body: jsonFence({ type: 'plot', expr: 'notAFunction(x)' }, 'widget', 'id=wave'), rows })
  assert.equal(document.querySelectorAll('.wtd, .stub-widget').length, 2, 'invalid replacement keeps tool card')
  await show({ entries, body: '```widget id=wave\n{"type":"plot",\n```', rows })
  assert.equal(document.querySelectorAll('.wtd, .stub-widget').length, 2, 'broken JSON replacement keeps tool card')

  // 5. Identical declarative presets dedupe; different presets and different plots survive.
  const presets = replay([
    ev('turn/start'),
    callEv('s1', { id: 'orbit-a', title: '日地月甲', spec: { preset: 'solar' } }), resultEv('s1', solarA),
    callEv('s2', { id: 'orbit-b', title: '日地月乙', spec: { preset: 'solar' } }), resultEv('s2', solarB),
    callEv('k1', { id: 'knot', title: '三叶结', spec: { preset: 'knot' } }), resultEv('k1', knot),
  ])
  assert.equal(presets.length, 3)
  await show({ entries: presets, body: '' })
  assert.equal(document.querySelectorAll('.wtd').length, 2, 'two identical solar presets render once, knot also renders')
  // Body preset fence also dedupes tool preset even without id.
  await show({ entries: presets, body: fence('{"preset":"solar"}', 'widget-3d', '日地月') })
  assert.equal(document.querySelectorAll('.wtd').length, 1, 'body solar replaces both tail solar cards, leaving tail knot')

  // Multiple genuinely different charts across body and tail all stay visible.
  const multiBody = [
    jsonFence({ type: 'plot', expr: 'cos(3*x)', xMin:0, xMax:8 }),
    jsonFence({ type: 'mindmap', root: '摄影', branches: [{ label: '曝光', items: ['光圈', '快门'] }] }),
  ].join('\n\n')
  await show({ entries: [...entries, ...presets], body: multiBody })
  assert.equal(document.querySelectorAll('.stub-widget').length, 2, 'wave + damp remain in tail alongside mindmap body chart')
  assert.equal(document.querySelectorAll('.wtd').length, 2, 'solar deduped to one scene plus knot scene')

  // 6. Never delete by title; never execute body scripts; legacy cube-section / un-id'd scripts stay conservative.
  const pwn = globalThis as { __pwned?: number }
  const legacyScript = [
    fence('<script>globalThis.__pwned=(globalThis.__pwned||0)+1;</script><div>cube-section custom</div>', 'widget-3d', '正方体截面'),
    jsonFence({ type: 'program', src: 'globalThis.__pwned=99; return [{type:"circle",cx:1,cy:1,r:1}];', title: '正方体截面' }),
  ].join('\n')
  await show({ entries: [{ card: cube, calls: ['cb'] }], body: legacyScript, rows: [{ callId: 'cb', card: cube }] })
  assert.equal(document.querySelectorAll('.wtd').length, 1, 'custom script with same title does not delete cube-section preset')
  assert.match(document.querySelector('.wtd-name span')!.textContent!, /正方体截面/)
  assert.equal(pwn.__pwned, undefined, 'dedupe never executes scripts in body')

  // Same title on a different declarative plot also must not delete the tool card.
  const sameTitleOther = jsonFence({ title: '正方体截面', type: 'plot', expr: 'x^2' })
  await show({ entries: [{ card: cube, calls: ['cb'] }], body: sameTitleOther })
  assert.equal(document.querySelectorAll('.wtd').length, 1, 'title alone never suppresses a card')

  // Repeated attempts plus one same-title custom scene leave the preset
  // recoverable. Single attempts, multiple scenes, or other titles stay open.
  const tried = [{card:cube,calls:['c1','c2']}]
  const model = fence('<script>DSH3D.show(new THREE.Group())</script>', 'widget-3d', cube.title)
  await show({entries:tried,body:model})
  assert.ok(document.querySelector('details:not([open]) .wtd'))
  for (const body of [model+'\n'+model, model.replace(cube.title,'另一个模型'), legacyScript]) {
    await show({entries:tried,body})
    assert.equal(document.querySelectorAll('details').length,0)
    assert.equal(document.querySelectorAll('.wtd').length,1)
  }
  await show({entries:tried,body:jsonFence({preset:'cube-tetrahedron'},'widget-3d','内接 id=cube')})
  assert.equal(document.querySelectorAll('.wtd').length,0)
  await show({entries:tried,body:fence('<script>const data={"preset":"cube-section"}</script>', 'widget-3d', 'id=cube')})
  assert.equal(document.querySelectorAll('.wtd').length,1)
  await show({entries,body:fence('文本 '+JSON.stringify(JSON.parse(waveB.code)),'widget','id=wave')})
  assert.equal(document.querySelectorAll('.stub-widget').length,2)
  await show({entries:[{card:{...cube,code:'<script>unsafe()</script>'},calls:['bad']}]})
  assert.equal(document.querySelectorAll('.wtd').length,0)

  // Hanoi normalization support.
  const hanoiA = makeReceipt("hanoi", "汉诺塔", { type: "hanoi", disks: 3 })
  const hanoiB = makeReceipt("hanoi2", "另一个汉诺塔", { type: "hanoi", disks: 4 })
  const hanoiEntries = replay([
    ev("turn/start"),
    callEv("h1", { id: "hanoi", title: "汉诺塔", spec: { type: "hanoi", disks: 3 } }), resultEv("h1", hanoiA),
    callEv("h2", { id: "hanoi2", title: "另一个汉诺塔", spec: { type: "hanoi", disks: 4 } }), resultEv("h2", hanoiB),
  ])
  await show({ entries: hanoiEntries, body: jsonFence({ type: "hanoi", disks: "3", title: "换个标题" }) })
  assert.equal(document.querySelectorAll(".stub-widget").length, 1, "matching hanoi in body suppresses duplicate tail hanoi, disks=4 survives")
  assert.match(document.querySelector(".stub-widget").getAttribute("data-code"), /4/)

  // Cross-session isolation: s2 row is not collapsed by s1 tail.
  await show({ entries, rows: [{ sessionId: 's2', callId: 'c2', card: waveB }], sessionId: 's1' })
  assert.equal(document.querySelectorAll('small').length, 0)
  assert.equal(document.querySelectorAll('.stub-widget').length, 3, 's2 row renders its own card plus s1 tail two widgets')

  // Entry malformed / empty guards.
  await show({ entries: [], body: '' })
  assert.equal(document.querySelector('main')!.childElementCount, 1)

  await act(async () => { root.unmount() })
  console.log('Tail replay, same-id latest, folding ownership, body replacement, preset dedupe and script safety passed')
} finally {
  w.close()
}

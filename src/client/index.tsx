/** Native Chat fence layers. The DOM adapter is for older DSH hosts without a fence slot. */
import { registerCards, type Host } from './tool-card.tsx'
import { createDemoDock } from './demo-dock.tsx'
import { draftFor } from './draft.ts'
import { SelectionFrame, type CardBinding } from './selection-frame.tsx'
import { selectionSpec } from './selection-spec.ts'
import { disposeSharedSandbox } from './sandbox.ts'
import { DemoFence, type Fence } from './demo.tsx'
import { createElement as h, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { validateWidget, FENCE_LANGUAGE, type Widget as BaseWidget } from '../shared/protocol.ts'
import { FENCE_TYPES, validateGraphInput } from '../shared/render.ts'
import type { GraphSpec } from '../shared/graph.ts'
import { validatePrims, type Prim } from '../shared/prims.ts'
import { validateProgram, type Program } from '../shared/program.ts'
import { parseFirstJson } from '../shared/loose-json.ts'
import { FlowView } from './flow-view.tsx'
import { validateFlow, type Flow } from '../shared/flow.ts'
import { PinoutView } from './pinout-view.tsx'
import { validatePinout, type Pinout } from '../shared/pinout.ts'
import { HanoiView } from './hanoi-view.tsx'
import { CircuitView, PlotView, SearchView, DampingView, CardView, Diagnostic, GraphView, PrimView, ProgramView } from './views.tsx'
import { MathView } from './math-view.tsx'
import { cssWithLogic as css, tagCss } from './styles.ts'

type Widget = BaseWidget | Flow | Pinout | Program | GraphSpec | {type:'prims';prims:Prim[];state?:unknown}

const MOUNT_ATTR = 'data-widget-mounted'
/** 已确认不是 widget 且消息已稳定：打标记，后续扫描直接跳过（避免每秒重复 JSON.parse） */
const SKIP_ATTR = 'data-widget-skip'
const CODE_SELECTORS = '.md-code-block, .code-block, .code-block-small'
/** 宿主对"无语言/未知语言"代码块显示的通用文案（展示文案不是语义，只用于判定"没有暴露语言"）。 */
const GENERIC_LABEL = /^(code block|code|代码块|代码|ブロック|codeblok|bloc de code|código|код)$/i

/** 宿主代码块横幅语言：叶子元素、在 pre 之外、文本恰好是语言名。 */
function domLangOf(block: Element): string | null {
  const pre = block.querySelector('pre')
  for (const el of block.querySelectorAll('*')) {
    if (el.childElementCount !== 0) continue
    if (pre !== null && pre.contains(el)) continue
    const t = (el.textContent ?? '').trim()
    if (t.length > 0 && t.length <= 24 && !t.includes('{') && !GENERIC_LABEL.test(t) && /^[a-z][a-z0-9+#.-]*$/i.test(t)) return t.toLowerCase()
  }
  return null
}

/** 正文：优先语义标记，其次 pre/code。 */
function bodyOf(block: Element): string {
  const c = block.querySelector('[data-code-block-content] code, [data-code-block-content], pre code, pre')
  return (c?.textContent ?? '').trim()
}

/** 内容识别：正文是否是一个合法 widget。 */
function widgetOf(body: string): { widget: Widget } | { error: string } | null {
  if (body.length < 2 || body.length > 8000) return null
  const head = body.slice(0, 64).replace(/^\s+/, '')
  if (!head.startsWith('{')) return null
  const loose = parseFirstJson(body)
  if (!loose.ok) return null
  const parsed: unknown = loose.value
  if (typeof parsed !== 'object' || parsed === null || typeof (parsed as { type?: unknown }).type !== 'string') return null
  const type = (parsed as { type:string }).type
  if (!FENCE_TYPES.has(type)) return null
  if (type === 'pinout' || type === 'flow') {
    const r = type === 'flow' ? validateFlow(parsed) : validatePinout(parsed)
    return r.ok ? { widget:r.spec } : { error:r.error }
  }
  if (type === 'program') {
    const r = validateProgram(parsed)
    return r.ok ? { widget: r.program } : { error: r.error }
  }
  if (type === 'graph' || type === 'mindmap') {
    const r = validateGraphInput(parsed)
    return r.ok ? { widget: r.spec } : { error: r.error }
  }
  if (type === 'prims') {
    if (!Array.isArray((parsed as { items?: unknown }).items)) return { error: 'prims 需要 items 数组' }
    const r = validatePrims((parsed as { items: unknown[] }).items)
    return r.ok ? { widget: { type: 'prims', prims: r.prims, state: (parsed as { state?: unknown }).state } } : { error: r.error }
  }
  const res = validateWidget(parsed)
  return res.ok ? { widget: res.widget } : { error: res.error }
}

type ActionHandler = (sessionId: string | null, action: string, payload: Record<string, unknown>) => void

function sessionIdOf(block: Element): string | null {
  let el: Element | null = block
  while (el !== null) {
    const s = el.getAttribute('data-session-id') ?? el.getAttribute('data-session')
    if (s) return s
    el = el.parentElement
  }
  return null
}

function renderWidget(w: Widget, onAction: (action: string, payload: Record<string, unknown>) => void) {
  return w.type === 'math' ? h(MathView, { latex: w.latex, display: w.display !== false })
      : w.type === 'circuit' ? h(CircuitView, { spec: w, onAction })
      : w.type === 'plot' ? h(PlotView, { spec: w })
      : w.type === 'damping' ? h(DampingView, { spec: w })
      : w.type === 'flow' ? h(FlowView, {spec:w})
      : w.type === 'pinout' ? h(PinoutView, {spec:w})
      : w.type === 'hanoi' ? h(HanoiView, { disks: w.disks, title: w.title })
      : w.type === 'binary-search' ? h(SearchView, { spec: w })
      : w.type === 'program' ? h(ProgramView, { spec: w })
      : w.type === 'graph' ? h(GraphView, { spec: w, onAction })
      : w.type === 'prims' ? h(PrimView, { prims: w.prims, state: w.state })
      : h(CardView, { spec: w, onAction })
}

function mount(block: HTMLElement, send: ActionHandler, outcome: { widget: Widget } | { error: string }): void {
  // 同一代码块只保留一个 host：重复扫描/HMR 重载都不会产生第二张卡
  const prev = block.previousElementSibling
  if (prev !== null && prev.classList.contains('wt-host')) {
    ;(prev as Element & { _root?: Root })._root?.unmount()
    prev.remove()
  }
  block.setAttribute(MOUNT_ATTR, '1')
  const host = document.createElement('div')
  host.className = 'wt-host'
  host.setAttribute(MOUNT_ATTR, '1')
  const root: Root = createRoot(host)
  const onAction = (action: string, payload: Record<string, unknown>) => send(sessionIdOf(block), action, payload)
  const tree = (node: ReactNode) => h('div', null, h('style', null, css + tagCss), node)
  // 渲染阶段抛异常也要让用户看见原因，而不是留一个空壳
  const safeRender = (node: ReactNode): void => {
    try { root.render(tree(node)) } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      root.render(tree(h('div', { className: 'wt-diag' }, `widget 渲染异常：${msg}`)))
    }
  }
  if ('widget' in outcome) {
    const w = outcome.widget
    safeRender(renderWidget(w, onAction))
    block.setAttribute('data-widget-hidden', '1')
    block.style.display = 'none'
  } else {
    // 可识别但不合规：在原代码块上方显示诊断，原文保留
    safeRender(h(Diagnostic, { error: outcome.error }))
  }
  block.parentElement?.insertBefore(host, block)
  ;(host as Element & { _root?: Root })._root = root
}

/** 这条代码块是不是 widget 围栏？返回接管结果或 null。 */
function resolveBlock(block: HTMLElement): { widget: Widget } | { error: string } | null {
  const lang = domLangOf(block)
  const body = bodyOf(block)
  if (lang === FENCE_LANGUAGE) {
    const r = widgetOf(body)
    if (r !== null) return r
    // 标签对但内容不合法 → 显示诊断
    let err = '不是合法 JSON'
    try { const loose2 = parseFirstJson(body); if (!loose2.ok) throw new Error(loose2.error); const p = loose2.value; const ty = (p as { type?: string })?.type; const v = ty === 'graph' || ty === 'mindmap' ? validateGraphInput(p) : ty === 'prims' ? validatePrims((p as { items: unknown[] }).items ?? []) : ty === 'program' ? validateProgram(p) : validateWidget(p); if (!v.ok) err = v.error } catch { /* keep */ }
    return { error: err }
  }
  // 未暴露语言（通用文案）→ 内容识别
  return widgetOf(body)
}

export function installDomFenceRenderer(send: ActionHandler): () => void {
  const processed = new WeakSet<Element>()
  const scan = (scope: ParentNode) => {
    for (const block of scope.querySelectorAll<HTMLElement>(CODE_SELECTORS)) {
      if (processed.has(block) || block.getAttribute(MOUNT_ATTR) || block.getAttribute(SKIP_ATTR)) continue
      // 便宜的预判：正文不以 { 开头就绝不可能是 widget（bash 输出、diff、日志…），
      // 直接打标记，后续每秒扫描不再碰它；以 { 开头但暂时 parse 失败的不标记（可能是流式半截）
      const head = bodyOf(block).slice(0, 64).trimStart()
      if (!head.startsWith('{')) { block.setAttribute(SKIP_ATTR, '1'); continue }
      const outcome = resolveBlock(block)
      if (outcome === null) continue
      processed.add(block)
      mount(block, send, outcome)
    }
  }
  let dirty = true
  const obs = new MutationObserver((muts) => {
    for (const m of muts) {
      // 旧版适配器自行创建 React 根，宿主移除整段会话时也必须卸载它们。
      for (const node of m.removedNodes) {
        if (!(node instanceof HTMLElement) || node.isConnected) continue
        const unmount = (el: Element) => (el as Element & { _root?: Root })._root?.unmount()
        if (node.matches('.wt-host')) unmount(node)
        node.querySelectorAll('.wt-host').forEach(unmount)
      }
      if (m.addedNodes.length === 0) continue
      dirty = true
      for (const n of m.addedNodes) if (n instanceof HTMLElement) scan(n)
    }
  })
  const attach = () => {
    // 重新安装（HMR 重载插件）时清掉上一代挂载，让所有围栏用新代码重挂
    document.querySelectorAll<HTMLElement>('.wt-host').forEach((el) => {
      ;(el as Element & { _root?: Root })._root?.unmount()
      el.remove()
    })
    document.querySelectorAll<HTMLElement>(`[${MOUNT_ATTR}]`).forEach((el) => el.removeAttribute(MOUNT_ATTR))
    document.querySelectorAll<HTMLElement>(`[${SKIP_ATTR}]`).forEach((el) => el.removeAttribute(SKIP_ATTR))
    obs.observe(document.body, { childList: true, subtree: true })
    scan(document.body)
  }
  if (document.body) attach(); else document.addEventListener('DOMContentLoaded', attach, { once: true })
  // 兜底：只在上一轮之后 DOM 确实变过才全量扫（宿主重建代码块等情况）；没有变化就空转一次
  const timer = setInterval(() => {
    if (!dirty) return
    dirty = false
    scan(document.body)
  }, 2000)
  return () => {
    document.removeEventListener('DOMContentLoaded', attach)
    obs.disconnect(); clearInterval(timer)
    document.querySelectorAll<HTMLElement>('.wt-host').forEach(el => {
      ;(el as Element & { _root?: Root })._root?.unmount()
      el.remove()
    })
    document.querySelectorAll<HTMLElement>(`[${MOUNT_ATTR}],[${SKIP_ATTR}]`).forEach(el => {
      if (el.hasAttribute('data-widget-hidden')) { el.style.removeProperty('display'); el.removeAttribute('data-widget-hidden') }
      el.removeAttribute(MOUNT_ATTR)
      el.removeAttribute(SKIP_ATTR)
    })
  }
}

export const inject = ['sessions', 'slots', 'configForms']
const FENCE_SLOT = 'conversation.chat.markdown.fence'

function WidgetFence({code, streaming, children, onWidgetAction, binding, sessionId, meta, appendToDraft}: Fence & {
  onWidgetAction: (a:string,p:Record<string,unknown>)=>void
  binding?:CardBinding
  sessionId?:string
  appendToDraft?:(text:string)=>boolean
}) {
  const body = code.trim()
  // DSH reports document-level streaming. Preview only complete, validated data-only trees.
  if (streaming) {
    const pending = h('span', {role:'status'}, '正在生成交互图…')
    if (body.length > 8000 || !body.endsWith('}')) return pending
    try {
      const spec = JSON.parse(body)
      if (spec?.type !== 'mindmap' && !(spec?.type === 'graph' && spec.layout?.kind === 'mindmap')) return pending
    } catch { return pending }
  }
  const result = widgetOf(body)
  if (streaming && (!result || 'error' in result)) return h('span', {role:'status'}, '正在生成交互图…')
  if (!result) return children
  const content=()=>{
    if ('error' in result) return h('details', null, h('summary', null, '交互图未生成，查看原因和原始代码'), h(Diagnostic, {error:result.error}), children)
    const view=renderWidget(result.widget,onWidgetAction)
    // The native fence slot provides no message or turn ID. Do not conflate
    // two anonymous fences solely because their JSON happens to be the same.
    const id=typeof meta==='string' ? /(?:^|\s)id=([A-Za-z0-9_-]{1,48})(?=\s|$)/.exec(meta)?.[1] : undefined
    const source:CardBinding|undefined=binding ?? (sessionId && (id || result.widget.type==='flow')
      ? {sessionId,id:id??'',source:'fence\n'+body,appendToDraft,updatable:false,temporary:!id} : undefined)
    if (!source) return view
    const spec=selectionSpec(result.widget)
    if (!spec) return view
    return h(SelectionFrame,{key:JSON.stringify([source.sessionId,source.source,source.id,source.update]),
      width:result.widget.type==='plot'||result.widget.type==='program' ? result.widget.width : undefined,
      binding:source,spec,children:view})
  }
  return h('div', {className:'wt-host', key:body},h('style', null, css + tagCss),content())
}

type Context = Host & {sessions:{scope:(id:string)=>{get:(k:string)=>unknown}|null}}
export function apply(ctx: Context): () => void {
  const send: ActionHandler = (sessionId, action, payload) => {
    if (sessionId === null) return
    const scoped = ctx.sessions.scope(sessionId)
    const conversation = scoped?.get('conversation') as { send: (t: string) => Promise<unknown> } | undefined
    if (conversation === undefined) return
    void conversation.send(`[widget-action] ${JSON.stringify({ action, payload })}`).catch(() => {})
  }
  let legacy: (()=>void) | undefined
  let native = false
  if (!ctx.slots) {
    const dispose = installDomFenceRenderer(send)
    return () => { dispose(); disposeSharedSandbox() }
  }
  const dock=createDemoDock(ctx)
  registerCards(ctx, WidgetFence, dock)
  ctx.slots.inject(FENCE_SLOT, () => {
    native = true
    legacy?.()
    legacy = undefined
    const register = (key: string, layer: typeof WidgetFence | typeof DemoFence, inject: (id:string)=>unknown) =>
      ctx.slots.register({name:FENCE_SLOT,key,id:'@wuyuan/dsh-widget/fence/'+key,inject},layer)
    const disposers = [
      register('widget', WidgetFence, id => ({appendToDraft:draftFor(ctx,id),onWidgetAction:(a:string,p:Record<string,unknown>)=>send(id,a,p)})),
      ...['widget-html','widget-3d'].map(key => register(key, DemoFence, id => ({
        appendToDraft:draftFor(ctx,id),dock,
        hooks: {interactivePreview:ctx.configForms.developerTools.enabled},
      }))),
    ]
    return () => { for (const dispose of disposers) dispose() }
  })
  // Older hosts can still render JSON. Never infer executable HTML from the DOM.
  const timer = setTimeout(() => { if (!native) legacy = installDomFenceRenderer(send) }, 1500)
  return () => { clearTimeout(timer); legacy?.(); dock.dispose(); disposeSharedSandbox() }
}

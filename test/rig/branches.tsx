/**
 * 分支/算法卡排版回归：双侧思维导图（同名同层叶、2级选中、长中文混排、折叠、逐支讲解）、
 * 1~15 二分找 11（换目标/进度）、3 盘汉诺塔（前后步）× 320/425/610/760/1252。
 * 复用主项目 GraphView/SearchView/HanoiView、SelectionFrame 与 cardCss/css；结果写 body.dataset.result。
 * 运行：执行 node test/rig/build.mjs 后打开 branches.html。
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { GraphView } from '../../src/client/prim-view.tsx'
import { SearchView } from '../../src/client/search-view.tsx'
import { HanoiView } from '../../src/client/hanoi-view.tsx'
import { SelectionFrame, type CardBinding } from '../../src/client/selection-frame.tsx'
import { selectionSpec } from '../../src/client/selection-spec.ts'
import { validateGraph } from '../../src/shared/graph.ts'
import { validateWidget, type BinarySearch, type Hanoi } from '../../src/shared/protocol.ts'
import { css } from '../../src/client/styles.ts'
import { cardCss } from '../../src/client/card-styles.ts'
import { figureSvg } from '../../src/client/figure-svg.ts'

const SESSION = 'dsh-widget-rig-branches-layout'
const STORAGE_PREFIX = 'dsh-widget:selection:1:' + JSON.stringify(SESSION) + ':'
const WIDTHS = [320, 425, 610, 760, 1252]
const TOL = 1

// 全模拟数据：左右分支均含名为「同名叶」的同层叶；2 级分支 p1 含长中文混排子树，用于测折叠与选中路径。
const rawMind = {
  type: 'graph', layout: { kind: 'mindmap' }, title: '认知科学学习路线（长标题混排 ABC-123）',
  note: '模拟笔记：分支可折叠，点靶心或叶子可选中节点供追问，逐支讲解时仅展开当前一级分支。',
  nodes: [
    { id: 'root', label: '认知科学 Cognitive Science 核心路线' },
    { id: 'b1', label: '记忆与注意 Memory' }, { id: 'b2', label: '语言与推理 Language' },
    { id: 'b3', label: '神经机制 Neural Basis' }, { id: 'b4', label: '计算建模 Modeling' },
    { id: 'p1', label: '工作记忆与长时记忆的交互机制 Working Memory' }, { id: 'p2', label: '语义网络与概念表征' },
    { id: 'p3', label: '突触可塑性 Synaptic Plasticity' }, { id: 'p4', label: '强化学习与预测编码 RL' },
    { id: 'm1', label: '深度加工 Deep Processing · ω₀ 与 x²' },
    { id: 'l1', label: '同名叶' }, { id: 'l2', label: '同名叶' },
    { id: 'l3', label: '分布式练习 Spaced Repetition 与间隔效应实证研究综述' },
    { id: 'l4', label: '同名叶' }, { id: 'l5', label: '同名叶' },
  ],
  edges: [
    { from: 'root', to: 'b1' }, { from: 'root', to: 'b2' }, { from: 'root', to: 'b3' }, { from: 'root', to: 'b4' },
    { from: 'b1', to: 'p1' }, { from: 'p1', to: 'l1' }, { from: 'p1', to: 'l3' }, { from: 'b1', to: 'm1' },
    { from: 'b2', to: 'p2' }, { from: 'p2', to: 'l2' },
    { from: 'b3', to: 'p3' }, { from: 'p3', to: 'l4' },
    { from: 'b4', to: 'p4' }, { from: 'p4', to: 'l5' },
  ],
}
const mindSpec = (() => { const r = validateGraph(rawMind); if (!r.ok) throw new Error('导图 fixture 非法: ' + r.error); return r.spec })()
const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
const searchSpec = (() => { const r = validateWidget({ type: 'binary-search', title: '1~15 二分找 11', values, target: 11 }); if (!r.ok) throw new Error(r.error); return r.widget as BinarySearch })()
const hanoiSpec: Hanoi = { type: 'hanoi', title: '三盘汉诺塔（前后步检查）', disks: 3 }
const pre = document.getElementById('report') as HTMLPreElement
const summaryEl = document.getElementById('summary') as HTMLDivElement
const stage = document.getElementById('stage') as HTMLDivElement
const lines: string[] = []
let finished = false

function renderReport(final?: boolean) {
  const fails = lines.filter(l => l.startsWith('FAIL')).length
  summaryEl.textContent = final === undefined ? `branches 排版回归：运行中…（当前失败分组 ${fails}）` : `branches 排版回归：${final ? 'PASS' : 'FAIL'}（失败分组 ${fails}）`
  pre.textContent = lines.join('\n')
}
function finish(pass: boolean, extra?: string) {
  if (finished) return
  finished = true
  if (extra) lines.push(extra)
  renderReport(pass)
  document.body.dataset.result = pass ? 'pass' : 'fail'
}
window.addEventListener('error', e => finish(false, `FAIL 未捕获异常：${(e.error && e.error.stack) || e.message}`))
window.addEventListener('unhandledrejection', e => finish(false, `FAIL 未处理 Promise 拒绝：${(e.reason && e.reason.stack) || String(e.reason)}`))

const raf = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
async function settle(frames = 2) { for (let i = 0; i < frames; i++) await raf() }
type Rect = { left: number; right: number; top: number; bottom: number; width: number; height: number }
const rect = (el: Element): Rect => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height } }
const fmt = (r: Rect) => `[${r.left.toFixed(1)},${r.top.toFixed(1)} ${r.width.toFixed(1)}×${r.height.toFixed(1)}]`
const overlaps = (a: Rect, b: Rect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > TOL && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > TOL
// 仅取当前真实可见的元素，跳过折叠后 display:none / 隐藏祖先 / 零尺寸，避免误判不可见节点。
function visible(el: Element): boolean {
  const r = el.getBoundingClientRect()
  if (r.width < 1 || r.height < 1 || el.getClientRects().length === 0) return false
  for (let n: Element | null = el; n; n = n.parentElement) {
    const cs = getComputedStyle(n)
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false
  }
  return true
}
function cleanStorage() {
  try {
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(STORAGE_PREFIX)) keys.push(k) }
    keys.forEach(k => localStorage.removeItem(k))
  } catch { /* 存储不可用时仍可完成页面测试 */ }
}

// 几何检查：按钮/节点互不重叠（排除父子嵌套）、不外溢卡片、滚入视口后 elementFromPoint 可点；读数与图形互不遮挡。
function checkGeom(card: HTMLElement, tag: string, itemsSel: string, readouts: string, graphics: string): string[] {
  const errs: string[] = []
  const fail = (m: string) => errs.push(`FAIL ${tag} ${m}`)
  const cr = rect(card)
  if (card.querySelector('.wt-diag')) fail('出现 .wt-diag 诊断')
  const items = [...card.querySelectorAll<HTMLElement>(itemsSel)].filter(visible).map(el => ({ el, r: rect(el), label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 18) }))
  for (const it of items) {
    if (it.r.left < cr.left - TOL || it.r.right > cr.right + TOL || it.r.top < cr.top - TOL || it.r.bottom > cr.bottom + TOL) fail(`外溢「${it.label}」${fmt(it.r)} 卡片 ${fmt(cr)}`)
  }
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    if (!items[i].el.contains(items[j].el) && !items[j].el.contains(items[i].el) && overlaps(items[i].r, items[j].r)) fail(`元素相交「${items[i].label}」${fmt(items[i].r)} 与「${items[j].label}」${fmt(items[j].r)}`)
  }
  for (const it of items) {
    it.el.scrollIntoView({ block: 'center', behavior: 'instant' })
    const r = rect(it.el)
    const hit = document.elementFromPoint(Math.min(window.innerWidth - 1, r.left + r.width / 2), Math.min(window.innerHeight - 1, r.top + r.height / 2))
    if (!hit || !(it.el === hit || it.el.contains(hit))) fail(`不可点/被遮挡「${it.label}」中心命中 ${hit ? hit.tagName + '.' + String((hit as HTMLElement).className).slice(0, 24) : 'null'}`)
  }
  const graphs = [...card.querySelectorAll<SVGGraphicsElement>(graphics)].filter(visible).map(g => ({ g, r: rect(g) }))
  for (const ro of card.querySelectorAll<HTMLElement>(readouts)) {
    if (!visible(ro)) continue
    const rr = rect(ro)
    if (rr.right > cr.right + TOL || rr.left < cr.left - TOL) fail(`读数外溢「${ro.textContent?.slice(0, 16)}」${fmt(rr)}`)
    for (const { g, r } of graphs) if (!ro.contains(g) && overlaps(rr, r)) fail(`读数与图形遮挡「${ro.textContent?.slice(0, 14)}」与 ${g.tagName}.${g.getAttribute('class') || ''}`)
  }
  return errs
}
const clickBtn = (root: ParentNode, label: string, cardTag: string) => {
  const b = [...root.querySelectorAll<HTMLButtonElement>('button')].find(x => visible(x) && (x.textContent?.trim() === label || x.getAttribute('aria-label') === label))
  if (!b) throw new Error(`${cardTag} 找不到可点按钮「${label}」`)
  b.click()
}

// Check the actual export at its own intrinsic size. Building a valid SVG
// alone does not verify that a mixed-script label survived browser wrapping.
function checkExport(card: HTMLElement, w:number) {
  const doc = new DOMParser().parseFromString(figureSvg(card, true), 'image/svg+xml')
  const fig = document.importNode(doc.documentElement, true)
  const errors: string[] = []
  const fail = (msg:string) => errors.push(`FAIL 导出 w=${w} ${msg}`)
  const holder = document.createElement('div')
  holder.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none'
  holder.appendChild(fig)
  document.body.appendChild(holder)
  try {
    const bounds = fig.getBoundingClientRect()
    const texts = [...fig.querySelectorAll('text')]
    const joined = texts.map(t => t.textContent).join('').replace(/\s/g, '')
    for (const el of card.querySelectorAll('.wtm-stage [data-topic] > span:first-child')) {
      const label = el.textContent!.replace(/\s/g, '')
      if (!joined.includes(label)) fail('节点缺字 ' + label)
    }
    const boxes = texts.map(t => t.getBoundingClientRect())
    for (const [i, r] of boxes.entries()) {
      if (!r.width || !r.height || r.left < bounds.left-TOL || r.right > bounds.right+TOL ||
          r.top < bounds.top-TOL || r.bottom > bounds.bottom+TOL) fail('文字超出图片 ' + texts[i].textContent)
      if (boxes.slice(i+1).some(b => overlaps(r, b))) fail('文字相交 ' + texts[i].textContent)
    }
    if (fig.querySelectorAll('path').length !== card.querySelectorAll('.wtm-lines path[d]').length) fail('缺少连线')
  } finally { holder.remove() }
  return errors
}

async function main() {
  cleanStorage()
  await document.fonts?.ready
  const style = document.createElement('style')
  style.textContent = cardCss + css
  document.head.appendChild(style)
  const root = createRoot(stage)
  let groups = 0

  for (const w of WIDTHS) {
    const before = lines.length
    stage.style.width = w + 'px'
    const mount = async (key: string, spec: Parameters<typeof selectionSpec>[0], view: React.ReactNode, cls: string) => {
      const binding: CardBinding = { sessionId: SESSION, id: `${key}-${w}`, source: `rig-branches\n${key}-${w}`, updatable: false }
      root.render(<SelectionFrame binding={binding} spec={selectionSpec(spec)!}>{view}</SelectionFrame>)
      await settle(3)
      const c = stage.querySelector(cls) as HTMLElement | null
      if (!c) throw new Error(`w=${w} ${key} 未挂载 ${cls}`)
      return c
    }
    // 1. 思维导图：初态 → 2级分支 p1 选中 → 展开后折叠/恢复 → 逐支讲解 4 支并点同名叶 → 结束讲解
    const mcard = await mount('mind', mindSpec, <GraphView spec={mindSpec} onAction={() => {}} />, '.wtm')
    const node = (id: string) => { const el = [...mcard.querySelectorAll<HTMLElement>('button[data-topic]')].find(e => e.dataset.topic === id); if (!el) throw new Error(`w=${w} 节点 ${id} 不可见`); return el }
    const errs: string[] = []
    const mGeom = (s: string) => checkGeom(mcard, `思维导图 w=${w} ${s}`, '.wt-head button, .wtm-node, .wtm-pick, .wtm-focus button', '.wtm-focus-path, .wtm-note', '.wtm-lines path, .wtm-root')
    errs.push(...mGeom('初态'))
    const pick = [...mcard.querySelectorAll<HTMLButtonElement>('.wtm-pick')].find(b => (b.getAttribute('aria-label') || '').includes('工作记忆'))
    if (!pick) errs.push(`FAIL 思维导图 w=${w} 缺少 2 级分支 p1 选中按钮`)
    else { pick.click(); await settle(2); if (!mcard.querySelector('.wtm-focus')) errs.push(`FAIL 思维导图 w=${w} 2级分支选中态未生效`) }
    errs.push(...mGeom('选中2级分支'))
    errs.push(...checkExport(mcard, w))
    if (node('p1').getAttribute('aria-expanded') !== 'true') { node('p1').click(); await settle(2) }
    node('p1').click(); await settle(2)
    if (mcard.querySelector('button[data-topic="l1"]')) errs.push(`FAIL 思维导图 w=${w} 折叠 p1 后子叶 l1 仍可见`)
    errs.push(...mGeom('折叠p1'))
    node('p1').click(); await settle(2)
    clickBtn(mcard, '逐支讲解', `w=${w}`); await settle(2)
    for (let s = 0; s < 4; s++) {
      errs.push(...mGeom(`逐支讲解第${s + 1}支`))
      const leaf = [...mcard.querySelectorAll<HTMLButtonElement>('button.wtm-node')].find(e => e.textContent === '同名叶')
      if (leaf) { leaf.click(); await settle(2); errs.push(...mGeom(`第${s + 1}支选同名叶`)) }
      const next = [...mcard.querySelectorAll<HTMLButtonElement>('button')].find(x => x.getAttribute('aria-label') === '下一分支')
      if (next && !next.disabled) { next.click(); await settle(2) }
    }
    clickBtn(mcard, '结束讲解', `w=${w}`); await settle(2)
    errs.push(...mGeom('结束讲解'))
    lines.push(...(errs.length ? errs : [`PASS 思维导图卡 w=${w}（初态/2级选中/折叠/4支逐支讲解与同名叶选中全通过）`]))
    groups++

    // 2. 二分查找：找 11 推进 3 次比较；切换目标 3 与 15 再查
    const sc = await mount('search', searchSpec, <SearchView spec={searchSpec} />, '.wt-search')
    const sErr: string[] = []
    const sGeom = (s: string) => checkGeom(sc, `二分查找 w=${w} ${s}`, '.wt-head button, .wt-array button, .wt-steps button', '.wt-search-head span, .wt-search-explain', '.wt-array button b')
    for (let k = 0; k < 3; k++) {
      sErr.push(...sGeom(`找11第${k + 1}次比较`))
      const nx = [...sc.querySelectorAll<HTMLButtonElement>('.wt-steps button')].at(-1)
      if (nx && !nx.disabled) { nx.click(); await settle(2) }
    }
    if (!sc.querySelector('.wt-search-explain')?.textContent?.includes('找到目标')) sErr.push(`FAIL 二分查找 w=${w} 未走到目标 11（${sc.querySelector('.wt-search-explain')?.textContent}）`)
    clickBtn(sc, '查找 3，下标 2', `w=${w}`); await settle(2)
    sErr.push(...sGeom('切目标3'))
    clickBtn(sc, '查找 15，下标 14', `w=${w}`); await settle(2)
    sErr.push(...sGeom('切目标15'))
    lines.push(...(sErr.length ? sErr : [`PASS 二分查找卡 w=${w}（找11进度3步+读数、切目标3/15 全通过）`]))
    groups++

    // 3. 汉诺塔：前进 3 步再后退 2 步，校验步数读数与图形无遮挡
    const hc = await mount('hanoi', hanoiSpec, <HanoiView disks={3} title={hanoiSpec.title} />, '.wt-hanoi')
    const hErr: string[] = []
    const hGeom = (s: string) => checkGeom(hc, `汉诺塔 w=${w} ${s}`, '.wt-head button, .wt-row button, .wt-steps button', '.wt-playback [aria-live], .wt-sub', '.wt-tower .wt-hanoi-disk')
    hErr.push(...hGeom('第0步'))
    for (let k = 1; k <= 3; k++) {
      clickBtn(hc, '下一步', `w=${w}`); await settle(2)
      if (hc.getAttribute('data-step') !== String(k)) hErr.push(`FAIL 汉诺塔 w=${w} 前进后 data-step=${hc.getAttribute('data-step')} 期望 ${k}`)
      hErr.push(...hGeom(`前进第${k}步`))
    }
    for (let k = 2; k >= 1; k--) {
      clickBtn(hc, '上一步', `w=${w}`); await settle(2)
      if (hc.getAttribute('data-step') !== String(k)) hErr.push(`FAIL 汉诺塔 w=${w} 后退后 data-step=${hc.getAttribute('data-step')} 期望 ${k}`)
      hErr.push(...hGeom(`后退第${k}步`))
    }
    lines.push(...(hErr.length ? hErr : [`PASS 汉诺塔卡 w=${w}（前进0→3、后退3→1 步数与几何全通过）`]))
    groups++

    const wf = lines.slice(before).filter(l => l.startsWith('FAIL')).length
    lines.push(`--- 宽度 ${w}px 小结：${wf ? `FAIL（${wf} 行失败，见上方）` : 'PASS'} ---`, '')
    renderReport()
  }
  root.unmount()
  cleanStorage()
  finish(!lines.some(l => l.startsWith('FAIL')), `完成 ${groups} 组（3 卡 × ${WIDTHS.length} 宽），仅模拟数据，session=${SESSION} 本地键已清理。`)
}
void main().catch(err => { try { cleanStorage() } catch {} finish(false, `FAIL 执行异常中断：${(err && err.stack) || String(err)}`) })

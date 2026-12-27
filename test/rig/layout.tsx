/**
 * 可重复的真浏览器几何回归：阻尼 / 可调正弦 / 长轴双线图 × 4 档宽度 × 展开/收起「当前状态」及自选对照。
 * 由 tsdown 独立打包为 test/rig/dist/layout.js，页面轮询 document.body.dataset.result（pass/fail），
 * 明细同时输出到 #report / #summary 文本。
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { DampingView, PlotView } from '../../src/client/plot-view.tsx'
import { SelectionFrame, type CardBinding } from '../../src/client/selection-frame.tsx'
import { selectionSpec } from '../../src/client/selection-spec.ts'
import { css } from '../../src/client/styles.ts'
import { cardCss } from '../../src/client/card-styles.ts'
import type { Damping, Plot } from '../../src/shared/protocol.ts'

// 本测试专用的固定 session 名；运行前后清理它的 localStorage 键，保证重复运行互不影响。
const SESSION = 'dsh-widget-rig-layout-geometry-only'
const STORAGE_PREFIX = 'dsh-widget:selection:1:' + JSON.stringify(SESSION) + ':'
const WIDTHS = [320, 425, 760, 1252]
const SWEEP = [0, 0.25, 0.99, 1, 1.01, 1.50, 3]
const ROUND_TRIP = [...SWEEP, ...SWEEP.slice(0, -1).reverse()]
const TOL = 1 // px 容差：只放行亚像素取整，拦截换行/标签显隐引起的抖动

const damping: Damping = { type: 'damping', title: '阻尼对自由振动的影响', ratio: 0.25 }
const sine: Plot = {
  type: 'plot', title: '可调正弦波', expr: 'A*sin(2*pi*f*x+p)', formula: 'y = A \\sin(2\\pi f x + \\varphi)',
  xMin: -2, xMax: 2, yMin: -3, yMax: 3, at: 0.25,
  params: [
    { name: 'A', label: '振幅 A', value: 1, min: 0, max: 3, step: 0.01 },
    { name: 'f', label: '频率 f', value: 1, min: 0.25, max: 4, step: 0.05 },
    { name: 'p', label: '相位 φ（弧度）', value: 0, min: -Math.PI, max: Math.PI, step: Math.PI / 100 },
  ],
}
// 长横轴（刻度 5 位数）+ 长曲线名（触发 data-long 块级读数）+ 可调参数（0..3）
const longAxis: Plot = {
  type: 'plot', title: '长轴双线图：主曲线与基准对比', expr: 'a*x/50 + 0.5*x', compare: 'a*x/65 + 0.35*x',
  label: '主曲线累计收益', compareLabel: '对照基准累计收益', xMin: 0, xMax: 10000, at: 2500,
  params: [{ name: 'a', label: '收益率系数 a', value: 1, min: 0, max: 3, step: 0.01 }],
}

const CASES = [
  { key: 'damping', label: '阻尼卡', widget: damping },
  { key: 'sine', label: '可调正弦卡', widget: sine },
  { key: 'long-axis', label: '长轴双线图卡', widget: longAxis },
]

type Rect = { left: number; right: number; top: number; bottom: number; width: number; height: number }
type SliderGeom = { top: number; left: number; width: number; height: number }
type Geom = { cardH: number; plotTop: number; sliders: SliderGeom[] }

const pre = document.getElementById('report') as HTMLPreElement
const summaryEl = document.getElementById('summary') as HTMLDivElement
const stage = document.getElementById('stage') as HTMLDivElement
const lines: string[] = []
let finished = false

function renderReport(final?: boolean) {
  const failCount = lines.filter(l => l.startsWith('FAIL')).length
  summaryEl.textContent = final === undefined
    ? `layout 几何回归：运行中…（当前失败分组 ${failCount}）`
    : `layout 几何回归：${final ? 'PASS' : 'FAIL'}（失败分组 ${failCount}）`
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

function rect(el: Element): Rect {
  const r = el.getBoundingClientRect()
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
}
function overlaps(a: Rect, b: Rect, tol = 1) {
  return Math.min(a.right, b.right) - Math.max(a.left, b.left) > tol &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > tol
}
const fmtRect = (r: Rect) => `[${r.left.toFixed(1)},${r.top.toFixed(1)} ${r.width.toFixed(1)}×${r.height.toFixed(1)}]`

function cleanSessionStorage() {
  try {
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith(STORAGE_PREFIX)) keys.push(k)
    }
    keys.forEach(k => localStorage.removeItem(k))
  } catch { /* localStorage 不可用时内存态仍可完成本页测试 */ }
}

function measure(card: HTMLElement): Geom {
  const c = rect(card)
  const plot = card.querySelector('svg.wt-plot')
  if (!plot) throw new Error('缺少 svg.wt-plot')
  return {
    cardH: c.height,
    plotTop: rect(plot).top - c.top,
    sliders: [...card.querySelectorAll('input[type="range"]')].map(el => {
      const r = rect(el)
      return { top: r.top - c.top, left: r.left - c.left, width: r.width, height: r.height }
    }),
  }
}

// 单帧静态检查：刻度裁切/相交、读数越界/相交、滑块标签与轨道相交、按钮裁切/相交。
function checkFrame(card: HTMLElement, tag: string): string[] {
  const errs: string[] = []
  const fail = (msg: string) => errs.push(`FAIL ${tag} ${msg}`)
  const cardR = rect(card)
  if (card.querySelector('.wt-diag')) fail('出现 .wt-diag 渲染诊断')

  // 1. SVG 刻度：viewBox 内不裁切，两两不重叠
  const svg = card.querySelector('svg.wt-plot') as SVGSVGElement | null
  if (svg) {
    const vb = svg.viewBox.baseVal
    const texts = [...svg.querySelectorAll('text')].map(t => ({ t, r: rect(t), b: t.getBBox() }))
    for (const { t, b } of texts) {
      if (b.x < -1.5 || b.y < -1.5 || b.x + b.width > vb.width + 1.5 || b.y + b.height > vb.height + 1.5) {
        fail(`刻度文字裁切 "${t.textContent}" bbox=(${b.x.toFixed(1)},${b.y.toFixed(1)},${b.width.toFixed(1)},${b.height.toFixed(1)}) viewBox=${vb.width}×${vb.height}`)
      }
    }
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      if (overlaps(texts[i].r, texts[j].r)) {
        fail(`刻度文字相交 "${texts[i].t.textContent}" ${fmtRect(texts[i].r)} 与 "${texts[j].t.textContent}" ${fmtRect(texts[j].r)}`)
      }
    }
  }

  // 2. 顶部读数：格子两两不相交，数值不溢出读数容器
  const readout = card.querySelector('.wt-readout')
  if (readout) {
    const rr = rect(readout)
    const spans = [...readout.children].map(el => ({ el, r: rect(el) }))
    spans.forEach(({ el, r }) => {
      if (r.left < rr.left - TOL || r.right > rr.right + TOL) fail(`读数格横向溢出 "${el.textContent}" ${fmtRect(r)} 超出读数区 ${fmtRect(rr)}`)
      const b = el.querySelector('b')
      if (b) {
        const br = rect(b)
        if (br.right > rr.right + TOL || br.left < rr.left - TOL || br.bottom > rr.bottom + TOL) {
          fail(`读数数值裁切/溢出 "${b.textContent}" ${fmtRect(br)} 超出读数区 ${fmtRect(rr)}`)
        }
      }
    })
    for (let i = 0; i < spans.length; i++) for (let j = i + 1; j < spans.length; j++) {
      if (overlaps(spans[i].r, spans[j].r)) fail(`读数格相交 "${spans[i].el.textContent}" 与 "${spans[j].el.textContent}"`)
    }
  }

  // 3. 滑块行：标签 / 轨道 / 数值读数两两不相交
  for (const row of card.querySelectorAll('.wt-slider')) {
    const label = row.querySelector('span')
    const input = row.querySelector('input')
    const vv = row.querySelector('.vv')
    const parts = [label, input, vv].filter((x): x is Element => !!x).map(el => ({ el, r: rect(el) }))
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      if (overlaps(parts[i].r, parts[j].r)) {
        fail(`滑块行元素相交 ${parts[i].el.tagName}.${(parts[i].el as HTMLElement).className} 与 ${parts[j].el.tagName} ${fmtRect(parts[j].r)}`)
      }
    }
  }

  // 4. 按钮：不互相遮挡、不超出卡片左右边界
  const buttons = [...card.querySelectorAll('button')].filter(b => b.getClientRects().length > 0)
    .map(b => ({ b, r: rect(b) }))
  for (const { b, r } of buttons) {
    if (r.left < cardR.left - TOL || r.right > cardR.right + TOL || r.width < 10 || r.height < 10) {
      fail(`按钮裁切/越界 "${b.textContent?.trim()}" ${fmtRect(r)} 卡片左右 [${cardR.left.toFixed(1)},${cardR.right.toFixed(1)}]`)
    }
  }
  for (let i = 0; i < buttons.length; i++) for (let j = i + 1; j < buttons.length; j++) {
    if (overlaps(buttons[i].r, buttons[j].r)) {
      fail(`按钮相交 "${buttons[i].b.textContent?.trim()}" 与 "${buttons[j].b.textContent?.trim()}"`)
    }
  }
  return errs
}

function checkJitter(frames: { v: number; g: Geom }[], tag: string): string[] {
  const errs: string[] = []
  const span = (pick: (g: Geom) => number) => {
    const vals = frames.map(f => pick(f.g))
    return { min: Math.min(...vals), max: Math.max(...vals), at: frames[vals.indexOf(Math.max(...vals))].v }
  }
  const ch = span(g => g.cardH)
  if (ch.max - ch.min > TOL) {
    errs.push(`FAIL ${tag} 卡片高度抖动 spread=${(ch.max - ch.min).toFixed(2)}px（min=${ch.min.toFixed(2)}, max=${ch.max.toFixed(2)} @值=${ch.at}）`)
  }
  const pt = span(g => g.plotTop)
  if (pt.max - pt.min > TOL) {
    errs.push(`FAIL ${tag} 图顶相对卡片位置抖动 spread=${(pt.max - pt.min).toFixed(2)}px（min=${pt.min.toFixed(2)}, max=${pt.max.toFixed(2)} @值=${pt.at}）`)
  }
  const count = frames[0].g.sliders.length
  for (let i = 0; i < count; i++) {
    for (const key of ['top', 'left', 'width'] as const) {
      const vals = frames.map(f => f.g.sliders[i]?.[key] ?? 0)
      const spread = Math.max(...vals) - Math.min(...vals)
      if (spread > TOL) errs.push(`FAIL ${tag} 第 ${i + 1} 个滑块${key === 'width' ? '轨道宽' : '位置 ' + key}抖动 spread=${spread.toFixed(2)}px @值=${frames[vals.indexOf(Math.max(...vals))].v}`)
      if (key === 'width' && Math.min(...vals) < 38) errs.push(`FAIL ${tag} 第 ${i + 1} 个滑块轨道过窄 width=${Math.min(...vals).toFixed(1)}px`)
    }
  }
  return errs
}

function setRange(input: HTMLInputElement, value: number) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  setter.call(input, String(value))
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

async function main() {
  cleanSessionStorage()
  await document.fonts?.ready
  const style = document.createElement('style')
  style.textContent = cardCss + css
  document.head.appendChild(style)

  const root = createRoot(stage)
  // 仅记录每个「卡 × 宽度」收起态的基准位置，用来校验展开页脚不会顶动图表/滑块
  const closedBase = new Map<string, Geom>()
  let casesRun = 0

  for (const w of WIDTHS) {
    const widthLinesBefore = lines.length
    stage.style.width = w + 'px'
    for (const item of CASES) {
      const sel = selectionSpec(item.widget)
      if (!sel) throw new Error('selectionSpec 为空: ' + item.key)
      for (const mode of sel.capture ? ['closed','open','pinned'] : ['closed','open']) {
        const open = mode !== 'closed'
        const tag = `${item.label} w=${w} ${mode==='pinned'?'自选对照':open ? '展开' : '收起'}`
        const groupErrors: string[] = []
        const id = `${item.key}-${w}-${mode}`
        const binding: CardBinding = { sessionId: SESSION, id, source: `rig-layout\n${item.key}`, updatable: false }
        root.render(
          <SelectionFrame binding={binding} spec={sel}>
            {item.widget.type === 'damping'
              ? <DampingView spec={item.widget} />
              : <PlotView spec={item.widget} />}
          </SelectionFrame>,
        )
        await settle(3)

        const card = stage.querySelector('.wt-selection') as HTMLElement | null
        if (!card) throw new Error(tag + ' 未挂载 .wt-selection')
        const toggle = card.querySelector('.wt-state-toggle') as HTMLButtonElement
        if (!toggle) throw new Error(tag + ' 缺少「当前状态」按钮')
        if ((toggle.getAttribute('aria-expanded') === 'true') !== open) {
          toggle.click()
          await settle(2)
        }
        if (toggle.getAttribute('aria-expanded') !== String(open)) {
          groupErrors.push(`FAIL ${tag} 点击后 aria-expanded=${toggle.getAttribute('aria-expanded')}，未能切换「当前状态」`)
        }

        if (mode==='pinned') {
          setRange(card.querySelector<HTMLInputElement>('input[type="range"]')!, .3)
          await settle(2)
          card.querySelector<HTMLButtonElement>('.wt-baseline')!.click()
          await settle(2)
          if (!card.querySelector('.wt-pinned-label')) throw new Error(tag+' 未锁定对照')
        }
        const frames: { v: number; g: Geom }[] = []
        for (const v of ROUND_TRIP) {
          const sliders = card.querySelectorAll<HTMLInputElement>('input[type="range"]')
          const input = sliders[0]
          if (!input) throw new Error(tag + ' 缺少 range 滑块')
          setRange(input, v)
          await settle(2)
          if (Math.abs(input.valueAsNumber - v) > 1e-4) {
            groupErrors.push(`FAIL ${tag} @值=${v} 原生 setter+input 未生效 valueAsNumber=${input.valueAsNumber}`)
          }
          groupErrors.push(...checkFrame(card, `${tag} @值=${v}`))
          frames.push({ v, g: measure(card) })
        }
        groupErrors.push(...checkJitter(frames, tag))

        // 收起/展开切换页脚在内容下方，图顶与各滑块相对卡片位置应与收起态一致
        if (!open) closedBase.set(`${item.key}-${w}`, frames[0].g)
        else if (mode==='open') {
          const base = closedBase.get(`${item.key}-${w}`)
          if (base) {
            const dp = Math.max(...frames.map(f => Math.abs(f.g.plotTop - base.plotTop)))
            if (dp > TOL) groupErrors.push(`FAIL ${tag} 展开「当前状态」导致图顶相对位移 ${dp.toFixed(2)}px`)
          }
        }

        casesRun++
        const sample = frames[Math.floor(frames.length / 2)].g
        const detail = `cardH=${sample.cardH.toFixed(1)} plotTop=${sample.plotTop.toFixed(1)} trackW=${sample.sliders[0]?.width.toFixed(1)}`
        lines.push(groupErrors.length ? `${groupErrors.join('\n')}\nFAIL ${tag}（${groupErrors.length} 项失败；${detail}）` : `PASS ${tag}（${detail}，往返 ${frames.length} 点）`)
      }
    }
    const failCount = lines.slice(widthLinesBefore).filter(l => l.startsWith('FAIL')).length
    lines.push(`--- 宽度 ${w}px 小结：${failCount ? 'FAIL（见上方 ' + failCount + ' 行）' : 'PASS'} ---`)
    lines.push('')
    renderReport() // 中途只更新文本，dataset.result 仅在结束时写入
  }

  root.unmount()
  cleanSessionStorage()
  finish(!lines.some(l => l.startsWith('FAIL')), `完成 ${casesRun} 组（3 种卡片、4 档宽度，含展开、收起与自选对照），固定 session=${SESSION} 本地键已清理。`)
}

void main().catch(err => {
  try { cleanSessionStorage() } catch {}
  finish(false, `FAIL 执行异常中断：${(err && err.stack) || String(err)}`)
})

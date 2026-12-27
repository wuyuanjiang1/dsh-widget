import { cardCss } from '../src/client/card-styles.ts'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><main style="width:320px"></main>', { pretendToBeVisual: true, url: 'https://local.test/' })
const w = dom.window
Object.assign(globalThis, {
  window: w, document: w.document, HTMLElement: w.HTMLElement, SVGElement: w.SVGElement, Node: w.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
})
const { act, createElement: h } = await import('react')
const { createRoot } = await import('react-dom/client')
const { hanoiMoves } = await import('../src/shared/hanoi.ts')
const { HanoiView } = await import('../src/client/hanoi-view.tsx')

let pass = 0
const t = (name: string, fn: () => void | Promise<void>) => Promise.resolve().then(fn).then(() => { pass++; console.log('✓ ' + name) })

await t('最少步解正确且合法（1–8 盘均为 2^n-1 步）', () => {
  for (let n = 1; n <= 8; n++) {
    const moves = hanoiMoves(n)
    assert.equal(moves.length, 2 ** n - 1)
    const cols: Record<string, number[]> = { A: Array.from({ length: n }, (_, i) => n - i), B: [], C: [] }
    for (const m of moves) {
      assert.notEqual(m.from, m.to)
      assert.equal(cols[m.from]!.at(-1), m.disk, '移动的必须是源柱顶盘')
      const targetTop = cols[m.to]!.at(-1)
      assert.ok(targetTop === undefined || targetTop > m.disk, '不能压在小盘上')
      cols[m.to]!.push(cols[m.from]!.pop()!)
    }
    assert.deepEqual(cols.A, [])
    assert.deepEqual(cols.B, [])
    assert.deepEqual(cols.C, Array.from({ length: n }, (_, i) => n - i))
  }
})

await t('3 盘 A 经 B 到 C 的标准 7 步', () => {
  assert.deepEqual(hanoiMoves(3), [
    { disk: 1, from: 'A', to: 'C' },
    { disk: 2, from: 'A', to: 'B' },
    { disk: 1, from: 'C', to: 'B' },
    { disk: 3, from: 'A', to: 'C' },
    { disk: 1, from: 'B', to: 'A' },
    { disk: 2, from: 'B', to: 'C' },
    { disk: 1, from: 'A', to: 'C' },
  ])
})

// 可控的定时器与 IntersectionObserver，用于自动播放与可见性测试。
let timers = new Map<number, () => void>()
let timerSeq = 0
const realSetInterval = globalThis.setInterval
const realClearInterval = globalThis.clearInterval
Object.assign(globalThis, {
  setInterval: (fn: () => void) => { const id = ++timerSeq; timers.set(id, fn); return id },
  clearInterval: (id: number) => { timers.delete(id) },
})

let ioCb: ((entries: { isIntersecting: boolean; intersectionRatio?: number }[]) => void) | null = null
let observed = false
let disconnected = false
Object.assign(globalThis, {
  IntersectionObserver: class {
    constructor(cb: (entries: { isIntersecting: boolean; intersectionRatio?: number }[]) => void) { ioCb = cb }
    observe() { observed = true }
    disconnect() { disconnected = true }
  },
})
w.IntersectionObserver = (globalThis as Record<string, unknown>).IntersectionObserver as never

const theme = document.createElement('style')
theme.textContent = cardCss
document.head.appendChild(theme)
const host = document.querySelector('main')!
const root = createRoot(host)
const card = () => host.querySelector('.wt-hanoi') as HTMLElement
const stepOf = () => Number(card().dataset.step)
const clickBtn = async (label: string) => {
  const btn = [...host.querySelectorAll('button')].find((b) => b.textContent === label)
  assert.ok(btn, `找不到按钮 ${label}`)
  assert.equal(btn!.disabled, false, `按钮 ${label} 不应禁用`)
  await act(async () => { btn!.click() })
}
const tickAll = async () => {
  await act(async () => { for (const fn of [...timers.values()]) fn() })
}
const pegOfDisk = (d: number) => (host.querySelector(`.wt-hanoi-disk[data-disk="${d}"]`) as SVGElement).dataset.peg
const setHidden = async (val: boolean) => act(async () => {
  Object.defineProperty(document, 'hidden', { value: val, configurable: true })
  document.dispatchEvent(new w.Event('visibilitychange'))
})
const setIntersecting = async (val: boolean) => act(async () => { ioCb?.([{ isIntersecting: val, intersectionRatio: val ? 1 : 0 }]) })

try {
  await t('3 盘渲染、下一步、上一步、复位与移动说明', async () => {
    await act(async () => { root.render(h(HanoiView, { disks: 3 })) })
    assert.equal(stepOf(), 0)
    assert.equal(card().dataset.total, '7')
    assert.match(card().textContent!, /最少 7 步/)
    assert.match(card().textContent!, /盘 1 从 A 柱移到 C 柱/)
    assert.deepEqual(['1', '2', '3'].map((d) => pegOfDisk(Number(d))), ['A', 'A', 'A'])

    // 前 3 步后的位置：盘1在 B，盘2在 B，盘3在 A（第3步为 盘1 C→B）。
    await clickBtn('下一步')
    assert.equal(stepOf(), 1)
    assert.equal(pegOfDisk(1), 'C')
    assert.match(card().textContent!, /盘 1 从 A 柱移到 C 柱/)
    await clickBtn('下一步')
    await clickBtn('下一步')
    assert.equal(stepOf(), 3)
    assert.equal(pegOfDisk(1), 'B')
    assert.equal(pegOfDisk(2), 'B')
    assert.match(card().textContent!, /盘 1 从 C 柱移到 B 柱/)

    await clickBtn('上一步')
    assert.equal(stepOf(), 2)
    assert.equal(pegOfDisk(1), 'C')
    assert.match(card().textContent!, /盘 2 从 A 柱移到 B 柱/)

    await clickBtn('复位')
    assert.equal(stepOf(), 0)
    assert.equal(pegOfDisk(1), 'A')

    for (let i = 0; i < 7; i++) await clickBtn('下一步')
    assert.equal(stepOf(), 7)
    assert.deepEqual(['1', '2', '3'].map((d) => pegOfDisk(Number(d))), ['C', 'C', 'C'])
    assert.match(card().textContent!, /盘 1 从 A 柱移到 C 柱/)
    assert.match(card().textContent!, /已完成/)
  })

  await t('自动播放、暂停，离屏与页面隐藏时暂停推进', async () => {
    await clickBtn('复位')
    await clickBtn('自动播放')
    assert.equal(card().dataset.playing, 'true')
    assert.equal(timers.size, 0)
    await setIntersecting(true)
    assert.equal(timers.size, 1)
    await tickAll()
    assert.equal(stepOf(), 1)
    assert.equal(pegOfDisk(1), 'C')

    // 页面隐藏：不推进，恢复可见后继续。
    await setHidden(true)
    await tickAll()
    assert.equal(stepOf(), 1, '页面隐藏时不得自动推进')
    await setHidden(false)
    await tickAll()
    assert.equal(stepOf(), 2)

    // 离屏：不推进，回到屏幕内后继续。
    assert.ok(observed)
    await setIntersecting(false)
    await tickAll()
    assert.equal(stepOf(), 2, '离屏时不得自动推进')
    await setIntersecting(true)
    await tickAll()
    assert.equal(stepOf(), 3)

    // 手动暂停后计时不再推进。
    await clickBtn('暂停')
    assert.equal(card().dataset.playing, 'false')
    assert.equal(timers.size, 0)
    await tickAll()
    assert.equal(stepOf(), 3)
  })

  await t('1 与 8 盘边界及 320px 下盘、底座、描边均在各列内', async () => {
    for (const disks of [1, 8, 0, 20, 3]) {
      await act(async () => { root.render(h(HanoiView, { disks })) })
      const expected = disks === 0 ? 1 : disks === 20 ? 8 : disks
      assert.equal(card().dataset.disks, String(expected))
      assert.equal(card().dataset.step, '0')
      const vb = card().querySelector('svg[role="img"]')!.getAttribute('viewBox')!.split(' ').map(Number)
      const [vx, vy, vw, vh] = vb as [number, number, number, number]
      assert.equal(vx, 0)
      assert.ok(vy === 0 && vw > 0 && vh > 0)
      const bases = [...host.querySelectorAll('[data-base]')]
      assert.equal(bases.length, 3)
      for (const [i, peg] of ['A', 'B', 'C'].entries()) {
        const colLeft = i * (vw / 3)
        const colRight = colLeft + vw / 3
        const inColumn = (el: Element) => {
          const x = Number(el.getAttribute('x'))
          const w = Number(el.getAttribute('width'))
          const halfStroke = Number(el.getAttribute('stroke-width') || 0) / 2
          assert.ok(x - halfStroke >= colLeft, `${peg} 列 ${el.getAttribute('data-disk') || 'base'} 左越界: ${x - halfStroke} < ${colLeft}`)
          assert.ok(x + w + halfStroke <= colRight, `${peg} 列 ${el.getAttribute('data-disk') || 'base'} 右越界: ${x + w + halfStroke} > ${colRight}`)
          // 模拟 320px 外框（边框 1px 与内边距 16px 各两侧）等比缩放后的像素范围
          const scale = 286 / vw
          assert.ok((x - halfStroke - colLeft) * scale >= 0 && (colRight - (x + w + halfStroke)) * scale >= 0)
        }
        bases.filter((b) => b.getAttribute('data-base') === peg).forEach(inColumn)
        host.querySelectorAll(`.wt-hanoi-disk[data-peg="${peg}"]`).forEach(inColumn)
      }
      // 不注入全局 <style>
      assert.equal(host.querySelector('style'), null)
      assert.equal(w.getComputedStyle(card()).width, '100%')
    }
  })

  await t('卸载清理观察器、定时器与可见性监听', async () => {
    await clickBtn('自动播放')
    assert.equal(timers.size, 1)
    await act(async () => { root.unmount() })
    assert.equal(disconnected, true)
    assert.equal(timers.size, 0)
    await setHidden(true)
    await setHidden(false)
  })
} finally {
  Object.assign(globalThis, { setInterval: realSetInterval, clearInterval: realClearInterval })
  dom.window.close()
}

console.log(`\n${pass} hanoi tests passed`)

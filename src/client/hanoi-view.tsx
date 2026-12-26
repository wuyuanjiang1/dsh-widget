import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'

import { hanoiMoves, type HanoiPeg } from '../shared/hanoi.ts'
import { usePauseOnShare, useSelection } from './use-selection.ts'

const PEGS: HanoiPeg[] = ['A', 'B', 'C']

// Each 100-unit column includes both the shape and its stroke.
const VIEW_W = 300
const COL_W = VIEW_W / 3
const MAX_DISK_W = 80
const MIN_DISK_W = 34
const DISK_H = 18
const DISK_GAP = 2
const BASE_W = 86
const STROKE_W = 1.5

function diskWidth(disk: number, total: number): number {
  if (total <= 1) return 56
  return MIN_DISK_W + (disk - 1) * (MAX_DISK_W - MIN_DISK_W) / (total - 1)
}

const btnStyle = (primary = false): CSSProperties => ({
  boxSizing: 'border-box',
  border: '1px solid var(--dsw-alias-border-l2, #d4d7dc)',
  background: primary ? 'var(--dsw-alias-button-info-fill, #4d6bfe)' : 'transparent',
  color: primary ? '#fff' : 'inherit',
  borderRadius: 999,
  padding: '4px 10px',
  font: 'inherit',
  fontSize: 12,
  cursor: 'pointer',
  maxWidth: '100%',
})

export function HanoiView({ disks, title }: { disks: number; title?:string }) {
  const n = Number.isFinite(disks) ? Math.min(8, Math.max(1, Math.round(disks))) : 3
  const moves = useMemo(() => hanoiMoves(n), [n])
  const total = moves.length
  const host = useRef<HTMLDivElement>(null)
  const [step, setStep] = useSelection('step', 0)
  const [playing, setPlaying] = useState(false)
  usePauseOnShare(setPlaying)
  const [inView, setInView] = useState(true)
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && Boolean(document.hidden))

  // disks 改变时在渲染阶段同步回到初始局面，避免残留旧步数。
  const [prevN, setPrevN] = useState(n)
  if (prevN !== n) { setPrevN(n); setStep(0); setPlaying(false) }
  const cur = Math.min(step, total)

  // 离屏与页面隐藏检测；组件卸载时清理监听与观察器。
  useEffect(() => {
    const el = host.current
    const syncHidden = () => setHidden(Boolean(document.hidden))
    const observer = typeof IntersectionObserver === 'undefined' || !el ? null : new IntersectionObserver((entries) => {
      const last = entries[entries.length - 1]
      if (!last) return
      setInView(last.isIntersecting && (last.intersectionRatio === undefined || last.intersectionRatio > 0))
    }, { threshold: [0, 0.000001] })
    if (observer && el) observer.observe(el)
    document.addEventListener('visibilitychange', syncHidden)
    syncHidden()
    return () => {
      observer?.disconnect()
      document.removeEventListener('visibilitychange', syncHidden)
    }
  }, [])

  const active = inView && !hidden
  useEffect(() => {
    if (!playing || !active || cur >= total) return
    const id = setInterval(() => {
      if (!document.hidden) setStep((s) => Math.min(total, s + 1))
    }, 800)
    return () => clearInterval(id)
  }, [playing, active, cur >= total, total])

  // 到达终点自动停止播放状态。
  useEffect(() => { if (playing && cur >= total) setPlaying(false) }, [playing, cur, total])

  // 由 cur 重放前 cur 步得到当前三根柱上的盘（数组末尾为栈顶）。
  const stacks = useMemo(() => {
    const cols: Record<HanoiPeg, number[]> = { A: [], B: [], C: [] }
    for (let d = n; d >= 1; d--) cols.A.push(d)
    for (const m of moves.slice(0, cur)) cols[m.to].push(cols[m.from].pop()!)
    return cols
  }, [n, moves, cur])

  const currentMove = (cur > 0 ? moves[cur - 1] : moves[0])!
  const nextMove = cur < total ? moves[cur] : undefined
  const baseY = 36 + n * (DISK_H + DISK_GAP) + 8
  const viewH = baseY + 32
  const lastMoved = cur > 0 ? moves[cur - 1]!.disk : null

  return (
    <div ref={host} className="wt-hanoi" data-disks={n} data-step={cur} data-total={total} data-playing={playing ? 'true' : 'false'} style={{
      boxSizing: 'border-box', width: '100%', maxWidth: '100%', minWidth: 0,
      padding: 12, borderRadius: 12,
      border: '1px solid var(--dsw-alias-border-l2, #d4d7dc)',
      background: 'var(--dsw-alias-bg-layer-1, #fff)',
      color: 'var(--dsw-alias-label-primary, #1f2328)',
      fontFamily: 'var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif)',
      fontSize: 13, lineHeight: 1.5, overflowWrap: 'anywhere',
    }}>
      <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>{title || '汉诺塔'}</div>
      <div style={{ color: 'var(--dsw-alias-label-secondary, #6b7280)', fontSize: 12 }}>
        借助 B 柱把 {n} 个盘从 A 柱移到 C 柱，最少 {total} 步（盘 1 最小）
      </div>

      <svg viewBox={`0 0 ${VIEW_W} ${viewH}`} role="img" aria-label={`汉诺塔 ${n} 盘，第 ${cur} 步，共 ${total} 步`} style={{ display: 'block', width: '100%', maxWidth: 580, margin: '0 auto', height: 'auto' }}>
        {PEGS.map((peg, i) => {
          const cx = COL_W * i + COL_W / 2
          const stack = stacks[peg]
          return (
            <g key={peg} data-peg={peg} className="wt-hanoi-col">
              {i > 0 && <line x1={COL_W * i} y1={8} x2={COL_W * i} y2={viewH - 6} stroke="var(--dsw-alias-border-l2, #d4d7dc)" strokeWidth={1} strokeDasharray="3 4" />}
              <rect x={cx - 2} y={24} width={4} height={baseY - 24} rx={2} fill="var(--dsw-alias-border-l2, #d4d7dc)" />
              <rect data-base={peg} x={cx - BASE_W / 2} y={baseY} width={BASE_W} height={8} rx={4}
                fill="var(--dsw-alias-border-l2, #d4d7dc)" stroke="var(--dsw-alias-label-secondary, #6b7280)" strokeWidth={STROKE_W} />
              {stack.map((d, s) => {
                const w = diskWidth(d, n)
                const y = baseY - (s + 1) * DISK_H - s * DISK_GAP
                const isMoved = d === lastMoved
                return (
                  <g key={d} data-disk={d}>
                    <rect className="wt-hanoi-disk" data-disk={d} data-peg={peg} x={cx - w / 2} y={y} width={w} height={DISK_H} rx={4}
                      fill={`color-mix(in srgb, var(--dsw-alias-button-info-fill, #4d6bfe) ${28 + (d - 1) * 36 / Math.max(1, n - 1)}%, var(--dsw-alias-bg-layer-1, #fff))`}
                      stroke={isMoved ? 'var(--dsw-alias-button-info-fill, #4d6bfe)' : 'var(--dsw-alias-label-secondary, #6b7280)'} strokeWidth={STROKE_W} />
                    <text x={cx} y={y + DISK_H / 2 + 4} textAnchor="middle" fontSize={11} fontWeight={600} fill="var(--dsw-alias-label-primary, #1f2328)" pointerEvents="none">{d}</text>
                  </g>
                )
              })}
              <text x={cx} y={baseY + 25} textAnchor="middle" fontSize={12} fontWeight={600} fill="var(--dsw-alias-label-secondary, #6b7280)">{peg} 柱</text>
            </g>
          )
        })}
      </svg>

      <div aria-live="polite" data-current-from={currentMove.from} data-current-to={currentMove.to} data-current-disk={currentMove.disk} style={{ marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
        {cur === 0
          ? <>第 0 / {total} 步 · 下一步：盘 {currentMove.disk} 从 {currentMove.from} 柱移到 {currentMove.to} 柱</>
          : <>第 {cur} / {total} 步：盘 {currentMove.disk} 从 {currentMove.from} 柱移到 {currentMove.to} 柱{cur === total ? ' · 已完成（最少步数）' : ''}</>}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10, alignItems: 'center' }}>
        <button type="button" disabled={cur === 0} style={btnStyle()} onClick={() => { setPlaying(false); setStep((s) => Math.max(0, s - 1)) }}>上一步</button>
        <button type="button" disabled={cur >= total} style={btnStyle(true)} onClick={() => { setPlaying(false); setStep((s) => Math.min(total, s + 1)) }}>下一步</button>
        <button type="button" style={btnStyle()} onClick={() => { setPlaying(false); setStep(0) }}>复位</button>
        <button type="button" aria-pressed={playing} style={btnStyle()} onClick={() => {
          if (playing) setPlaying(false)
          else { if (cur >= total) setStep(0); setPlaying(true) }
        }}>{playing ? '暂停' : '自动播放'}</button>
        <span style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary, #6b7280)' }}>
          {playing && !active ? '不可见，已暂停计时' : nextMove ? `下一步盘 ${nextMove.disk}` : '已到目标柱'}
        </span>
      </div>
    </div>
  )
}

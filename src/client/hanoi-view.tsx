import { useEffect, useMemo, useRef, useState } from 'react'

import { CardHeader, ResetButton, StepButtons } from './card-ui.tsx'
import { observeActivity } from './activity.ts'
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

export function HanoiView({ disks, title }: { disks: number; title?:string }) {
  const n = Number.isFinite(disks) ? Math.min(8, Math.max(1, Math.round(disks))) : 3
  const moves = useMemo(() => hanoiMoves(n), [n])
  const total = moves.length
  const host = useRef<HTMLDivElement>(null)
  const [step, setStep] = useSelection('step', 0)
  const [playing, setPlaying] = useState(false)
  usePauseOnShare(setPlaying)
  const [active, setActive] = useState(false)

  // disks 改变时在渲染阶段同步回到初始局面，避免残留旧步数。
  const [prevN, setPrevN] = useState(n)
  if (prevN !== n) { setPrevN(n); setStep(0); setPlaying(false) }
  const cur = Math.min(step, total)

  // 离屏与页面隐藏检测；组件卸载时清理监听与观察器。
  useEffect(() => observeActivity(host.current!,setActive), [])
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
  const baseY = 36 + n * (DISK_H + DISK_GAP) + 8
  const viewH = baseY + 32
  const lastMoved = cur > 0 ? moves[cur - 1]!.disk : null

  return (
    <div ref={host} className="wt-root wt-hanoi" data-disks={n} data-step={cur} data-total={total} data-playing={playing ? 'true' : 'false'}>
      <CardHeader icon="hanoi" title={title || '汉诺塔'}>
        <ResetButton disabled={!cur && !playing} onReset={() => { setPlaying(false); setStep(0) }}/>
      </CardHeader>
      <div className="wt-sub">借助 B 柱把 {n} 个盘从 A 柱移到 C 柱，最少 {total} 步（盘 1 最小）</div>
      <svg viewBox={`0 0 ${VIEW_W} ${viewH}`} role="img" aria-label={`汉诺塔 ${n} 盘，第 ${cur} 步，共 ${total} 步`} className="wt-tower">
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

      <div className="wt-playback">
        <div aria-live="polite" data-current-from={currentMove.from} data-current-to={currentMove.to} data-current-disk={currentMove.disk}>
          <strong>第 {cur} / {total} 步</strong>
          {cur === 0 && '先将'}盘 {currentMove.disk} 从 {currentMove.from} 柱移到 {currentMove.to} 柱
          {cur === total && ' · 已完成'}
          {playing && !active && ' · 不可见，已暂停计时'}
        </div>
        <div className="wt-row">
          <button type="button" aria-pressed={playing} className="wt-quiet" onClick={() => {
            if (playing) setPlaying(false)
            else { if (cur >= total) setStep(0); setPlaying(true) }
          }}>{playing ? '暂停' : '自动播放'}</button>
          <StepButtons first={!cur} finished={cur >= total}
            back={() => { setPlaying(false); setStep(s => Math.max(0, s - 1)) }}
            next={() => { setPlaying(false); setStep(s => Math.min(total, s + 1)) }}/>
        </div>
      </div>
    </div>
  )
}

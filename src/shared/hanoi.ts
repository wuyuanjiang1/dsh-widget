export type HanoiPeg = 'A' | 'B' | 'C'
export type HanoiMove = { disk: number; from: HanoiPeg; to: HanoiPeg }

/** 最少步解：从 A 柱借助 B 柱移到 C 柱，共 2^n - 1 步；盘号 1 最小、n 最大。 */
export function hanoiMoves(count: number): HanoiMove[] {
  if (!Number.isInteger(count) || count < 1 || count > 8) throw RangeError('disks must be 1–8')
  const moves: HanoiMove[] = []
  const solve = (k: number, from: HanoiPeg, to: HanoiPeg, aux: HanoiPeg) => {
    if (k <= 0) return
    solve(k - 1, from, aux, to)
    moves.push({ disk: k, from, to })
    solve(k - 1, aux, to, from)
  }
  solve(count, 'A', 'C', 'B')
  return moves
}

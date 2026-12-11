import { validateState, evalState, compileCond } from '../src/shared/state.ts'
let pass = 0, fail = 0
const t = (name: string, ok: boolean, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${name}${detail ? '  ' + detail : ''}`) }

// 74LS151: S 开关, A 滑块 0-7, D 数组由 computed 无法表达 → 用 select 选地址 + 外部 D 数组
const r = validateState({ controls: [{ kind: 'switch', id: 'S', label: '使能', value: 0 }, { kind: 'slider', id: 'A', label: '地址', value: 7, min: 0, max: 7, step: 1 }], computed: [{ id: 'Q', expr: 'S == 1 ? 0 : D[A]' }, { id: 'Qbar', expr: '1 - Q' }] })
t('validate state', r.ok, r.ok ? '' : r.error)
if (r.ok) {
  const e = evalState(r.spec, { S: 0, A: 2 }, { D: [1, 0, 1, 1, 0, 1, 1, 0] })
  t('S=0,A=2 → Q=D[2]=1, Qbar=0', e.values.Q === 1 && e.values.Qbar === 0, `Q=${e.values.Q} Qbar=${e.values.Qbar} errors=${e.errors.join(';')}`)
  const e2 = evalState(r.spec, { S: 1, A: 2 }, { D: [1, 0, 1, 1, 0, 1, 1, 0] })
  t('S=1 → Q=0 (禁止)', e2.values.Q === 0)
  const e3 = evalState(r.spec, { S: 0, A: 7 }, { D: [1, 0, 1, 1, 0, 1, 1, 0] })
  t('A=7 → Q=D[7]=0', e3.values.Q === 0 && e3.values.Qbar === 1)
}
// 三元 + 比较 + 逻辑
const c1 = compileCond('x > 0.6 ? 1 : 0', ['x']); t('三元 x>0.6', c1.ok && c1.fn({ x: 0.7 }) === 1 && c1.fn({ x: 0.3 }) === 0)
const c2 = compileCond('A && !B || C', ['A', 'B', 'C']); t('逻辑优先级 A&&!B||C', c2.ok && c2.fn({ A: 0, B: 0, C: 1 }) === 1 && c2.fn({ A: 1, B: 1, C: 0 }) === 0)
const c3 = compileCond('min(max(x, 0), 1)', ['x']); t('min/max 二元函数', c3.ok && c3.fn({ x: -5 }) === 0 && c3.fn({ x: 0.5 }) === 0.5)
const c4 = compileCond('D[A+1]', ['A', 'D']); t('下标含表达式 D[A+1]', c4.ok && c4.fn({ A: 1, D: [10, 20, 30] }) === 30)
// 循环依赖
const r2 = validateState({ controls: [{ kind: 'switch', id: 'a', value: 0 }], computed: [{ id: 'p', expr: 'q + 1' }, { id: 'q', expr: 'p + 1' }] })
const e4 = evalState(r2.spec, { a: 0 }); t('循环依赖被检测', e4.errors.length === 2, e4.errors.join(';'))
// 拒绝
for (const [name, bad] of [
  ['未知 kind', { controls: [{ kind: 'html', id: 'a', value: 0 }] }],
  ['slider 范围倒置', { controls: [{ kind: 'slider', id: 'a', value: 5, min: 10, max: 0 }] }],
  ['select value 不在 options', { controls: [{ kind: 'select', id: 'a', value: 'z', options: ['x', 'y'] }] }],
  ['id 重名', { controls: [{ kind: 'switch', id: 'a', value: 0 }], computed: [{ id: 'a', expr: '1' }] }],
  ['多余字段', { controls: [{ kind: 'switch', id: 'a', value: 0, onclick: 'x' }] }],
  ['controls 过多', { controls: Array.from({ length: 13 }, (_, i) => ({ kind: 'switch', id: 'c' + i, value: 0 })) }],
] as [string, unknown][]) { const rr = validateState(bad); t(`拒绝: ${name}`, !rr.ok, rr.ok ? 'ACCEPTED!!' : rr.error.slice(0, 40)) }
for (const [name, expr] of [['alert', 'alert(1)'], ['prototype', 'constructor(x)'], ['分号', 'a;b'], ['未声明变量', 'zz*2'], ['下标越界类型', 'D["a"]']]) { const rr = compileCond(expr, ['a', 'D']); t(`拒绝表达式: ${name}`, !(rr.ok && rr.fn({ a: 1, D: [1, 2] }) !== null), rr.ok ? `→ ${rr.fn({ a: 1, D: [1, 2] })}` : rr.reason) }
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)

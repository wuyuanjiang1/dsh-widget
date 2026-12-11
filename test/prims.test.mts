import { validatePrims, resolveColor } from '../src/shared/prims.ts'
let pass = 0, fail = 0
const t = (name: string, ok: boolean, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${name}${detail ? '  ' + detail : ''}`) }

// 正常原语
const ok1 = validatePrims([
  { p: 'circle', cx: 50, cy: 50, r: 20, stroke: 'primary', fill: 'none' },
  { p: 'line', x1: 0, y1: 0, x2: 100, y2: 0, arrow: 'end', stroke: 'danger', sw: 2 },
  { p: 'path', d: 'M0,0 Q25,20 50,0 L100,50 Z', fill: '#ff8800' },
  { p: 'text', x: 10, y: 20, t: '波面', size: 14, weight: 'bold' },
  { p: 'rect', x: 0, y: 0, w: 80, h: 40, rx: 8, fill: 'surface2' },
  { p: 'polygon', pts: [0,0, 10,0, 5,10] },
  { p: 'g', translate: [10, 20], items: [{ p: 'circle', cx: 0, cy: 0, r: 5 }] },
])
t('fill:none 合法', validatePrims([{ p: 'circle', cx: 0, cy: 0, r: 1, fill: 'none' }]).ok)
t('正常 7 种原语通过', ok1.ok, ok1.ok ? `${ok1.prims.length} prims` : ok1.error)

// 别名归一化
const alias = validatePrims([{ type: 'circle', cx: 0, cy: 0, radius: 5, color: 'text', 'stroke-width': 2 }])
t('别名 type/radius/color/stroke-width 归一化', alias.ok && alias.prims[0]!.p === 'circle')

// 拒绝路径
const deep = (n: number): unknown => n === 0 ? ({ p: 'circle', cx: 0, cy: 0, r: 1 }) : ({ p: 'g', items: [deep(n - 1)] })
const rejects: [string, unknown[]][] = [
  ['颜色注入 rgb(x', [{ p: 'circle', cx: 0, cy: 0, r: 1, fill: 'rgb(1,2,3);x' }]],
  ['颜色注入 url()', [{ p: 'circle', cx: 0, cy: 0, r: 1, fill: 'url(http://x)' }]],
  ['path.d 含 script', [{ p: 'path', d: 'M0,0 L10,10"}<script>' }]],
  ['path.d 含字母命令以外的字符', [{ p: 'path', d: 'M0,0 X10,10' }]],
  ['path.d 坐标超限', [{ p: 'path', d: 'M0,0 L99999,0' }]],
  ['坐标超限', [{ p: 'line', x1: 0, y1: 0, x2: 20000, y2: 0 }]],
  ['未知原语', [{ p: 'script', code: 'x' }]],
  ['未知字段 onclick', [{ p: 'circle', cx: 0, cy: 0, r: 1, onclick: 'alert(1)' }]],
  ['未知字段 href', [{ p: 'text', x: 0, y: 0, t: 'a', href: 'javascript:x' }]],
  ['text 过长', [{ p: 'text', x: 0, y: 0, t: 'a'.repeat(81)  }]],
  ['polygon 奇数点', [{ p: 'polygon', pts: [0,0,1,1,2] }]],
  ['g 嵌套过深', [deep(7)]],
  ['dash 注入', [{ p: 'line', x1: 0, y1: 0, x2: 1, y2: 0, dash: '1;alert(1)' }]],
  ['bind 非法', [{ p: 'circle', cx: 0, cy: 0, r: 1, bind: 'a;b' }]],
  ['空数组', []],
  ['非数组', { p: 'circle' }],
]
for (const [name, bad] of rejects) { const r = validatePrims(bad); t(`拒绝: ${name}`, !r.ok, r.ok ? 'ACCEPTED!!' : r.error.slice(0, 45)) }
// 数量预算
const many = Array.from({ length: 401 }, () => ({ p: 'circle', cx: 0, cy: 0, r: 1 }))
t('拒绝: 原语 401 个', !validatePrims(many).ok)
t('通过: 原语 400 个', validatePrims(many.slice(0, 400)).ok)

// 颜色解析
t('颜色 token → var（用 DSH 真实 token 名）', resolveColor('primary')!.startsWith('var(--dsw-alias-button-info-fill'))
t('text token 指向 label-primary', resolveColor('text')!.startsWith('var(--dsw-alias-label-primary'))
t('surface token 指向 bg-layer-1', resolveColor('surface')!.startsWith('var(--dsw-alias-bg-layer-1'))
t('未定义 token 返回 undefined', resolveColor('rainbow') === undefined)
t('颜色 hex 原样', resolveColor('#ff8800') === '#ff8800')
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)

import { texToPrims, placeTex } from '../src/shared/tex.ts'
import { validatePrims } from '../src/shared/prims.ts'

let pass = 0, fail = 0
const t = (name: string, ok: boolean, detail = ''): void => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${name}${detail ? '  ' + detail : ''}`) }
const laid = (tex: string, size = 15) => texToPrims(tex, size)

const plain = laid('y = gx')
t('普通公式能排', plain.ok, plain.ok ? `${plain.box.prims.length} 原语` : plain.error)
t('宽度为正', plain.ok && plain.box.w > 0, plain.ok ? plain.box.w.toFixed(1) : '')

const frac = laid('\\frac{a}{b}')
t('\\frac 有分数线', frac.ok && frac.box.prims.some((p) => p.p === 'line'))
t('\\frac 比纯文本高', frac.ok && frac.box.h > 10)

const sqrt = laid('\\sqrt{x^2+b^2}')
t('\\sqrt 有根号路径', sqrt.ok && sqrt.box.prims.some((p) => p.p === 'path'))

const sup = laid('x^{2}')
t('上标生成更小的字号', sup.ok && sup.box.prims.some((p) => p.p === 'text' && (p.size ?? 0) < 15))

const sub = laid('a_{i}')
t('下标在基线下', sub.ok && sub.box.prims.some((p) => p.p === 'text' && p.y > 0))

const greek = laid('\\alpha \\beta \\Omega')
t('希腊字母', greek.ok && greek.box.prims.some((p) => p.p === 'text' && /α|β|Ω/.test(p.t)))

const ops = laid('a \\times b \\le c \\to \\infty')
t('算符', ops.ok && ops.box.prims.some((p) => p.p === 'text' && p.t === '×') && ops.box.prims.some((p) => p.p === 'text' && p.t === '∞'))

const textCmd = laid('\\text{截止频率} + 1')
t('\\text 中文', textCmd.ok && textCmd.box.prims.some((p) => p.p === 'text' && p.t.includes('截止')))
t('中文比拉丁宽', textCmd.ok && textCmd.box.w > laid('+ 1').ok ? true : false)

const nested = laid('\\frac{\\sqrt{x}}{2}')
t('嵌套不崩', nested.ok, nested.ok ? `${nested.box.prims.length} 原语` : nested.error)

const bad = laid('\\frac{a}')
t('参数缺失不抛异常', bad.ok || bad.ok === false)

const placed = placeTex('y = x', 100, 50, 15, 'middle')
t('placeTex 居中偏移', 'prims' in placed && placed.prims.length > 0)
const firstX = 'prims' in placed ? (placed.prims[0] as { x: number }).x : 0
t('居中后起点在 x 左侧', firstX < 100, `x=${firstX.toFixed(1)}`)

// tex 原语能通过 prims 校验并展开
const v = validatePrims([{ p: 'tex', x: 10, y: 40, tex: 'E = mc^{2}', size: 18 }])
t('tex 原语通过校验', v.ok, v.ok ? `展开成 ${v.prims.length} 个原语` : v.error)
t('展开后没有 tex 残留', v.ok && v.prims.every((p) => p.p !== 'tex'))
t('展开结果自身也合法', v.ok && validatePrims(JSON.parse(JSON.stringify(v.prims))).ok)

const badTex = validatePrims([{ p: 'tex', x: 0, y: 0, tex: '' }])
t('空公式被拒', !badTex.ok)

const formula = validatePrims([{ p: 'tex', x: 0, y: 20, tex: 'H(s) = \\frac{1}{1 + sRC}' }])
t('真实公式（RC 传函）可排', formula.ok, formula.ok ? `${formula.prims.length} 原语` : formula.error)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)

import { validateWidget } from '../src/shared/protocol.ts'
let pass = 0, fail = 0
const t = (n: string, ok: boolean, d = ''): void => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${d ? '  ' + d : ''}`) }
const v = (o: unknown) => validateWidget(o)

t('math 基本通过', v({ type: 'math', latex: '\\frac{a}{b}' }).ok)
t('math 支持 tex 别名', v({ type: 'math', tex: 'x^2' }).ok)
t('math 默认 display=true', (() => { const r = v({ type: 'math', latex: 'x' }); return r.ok && (r.widget as any).display === true })())
t('math.display=false 生效', (() => { const r = v({ type: 'math', latex: 'x', display: false }); return r.ok && (r.widget as any).display === false })())
t('空 latex 被拒', !v({ type: 'math', latex: '' }).ok)
t('超长 latex 被拒', !v({ type: 'math', latex: 'x'.repeat(2001) }).ok)
t('display 非布尔被拒', !v({ type: 'math', latex: 'x', display: 'yes' }).ok)
t('未知字段被拒', !v({ type: 'math', latex: 'x', foo: 1 }).ok)
t('title 超长被拒', !v({ type: 'math', latex: 'x', title: 'y'.repeat(121) }).ok)
t('矩阵公式通过', v({ type: 'math', latex: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}' }).ok)
t('分段函数通过', v({ type: 'math', latex: 'f(x)=\\begin{cases} 1 & x>0 \\\\ 0 & x\\le 0 \\end{cases}' }).ok)
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)

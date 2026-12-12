import { extractWidgetFences, validateFenceBody, planRepair, buildCorrection } from '../src/host/repair.ts'
let pass = 0, fail = 0
const t = (n: string, ok: boolean, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${d ? '  ' + d : ''}`) }

const good = '{"type":"plot","expr":"a*sin(b*x)","params":[{"name":"a","value":1,"min":0,"max":3}],"xMin":-6.28,"xMax":6.28}'
const badField = '{"type":"plot","expr":"a*x","foo":1,"xMin":0,"xMax":1}'
const badJson = '{"type":"plot",,}'
const badType = '{"type":"html","code":"<b>x</b>"}'
const badPrim = '{"type":"prims","items":[{"p":"script","code":"x"}]}'

const text = ['说明', '```widget', good, '```', '中间文字', '```widget', badField, '```', '```widget', badPrim, '```'].join('\n')
const fences = extractWidgetFences(text)
const titled = ['```widget y = 1/(x - a)', badField, '```', '```widget-html 点阵', '<canvas></canvas>', '```', '```widget-3d 地球', '<div></div>', '```'].join('\n')
t('带标题的普通 widget 也要预检，跳过 HTML 和 3D', extractWidgetFences(titled).length === 1 && planRepair(titled, new Set())[0]?.type === 'plot')
t('抽出 3 个围栏', fences.length === 3, `got ${fences.length}`)
t('合法围栏通过', validateFenceBody(good).ok)
t('未知字段被拒', !validateFenceBody(badField).ok && /未知字段/.test((validateFenceBody(badField) as any).detail))
t('坏 JSON 被拒', !validateFenceBody(badJson).ok)
t('未知 type 被拒', !validateFenceBody(badType).ok)
t('非法原语被拒', !validateFenceBody(badPrim).ok)

const failures = planRepair(text, new Set())
t('只报 2 个失败（合法的跳过）', failures.length === 2, failures.map(f => f.type).join(','))
t('诊断含字段名', failures.some(f => /未知字段/.test(f.detail)))
const corr = buildCorrection(failures)
t('修正文本含指纹与指令', /\[widget-repair #/.test(corr) && /只重发修正后的围栏/.test(corr))

const corrected = new Set(failures.map(f => f.fingerprint))
t('已修正的指纹不再重复报', planRepair(text, corrected).length === 0)

t('无围栏文本 → 无失败', planRepair('普通回答，没有围栏', new Set()).length === 0)
t('围栏外的 json 代码块不处理', planRepair('```json\n{"a":1}\n```', new Set()).length === 0)
t('容错 ```widget 大小写', extractWidgetFences('```WIDGET\n{"type":"card","body":"x"}\n```').length === 1)
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)

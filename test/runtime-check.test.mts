import { checkProgramRuntime } from '../src/host/runtime-check.ts'
import { planRepair } from '../src/host/repair.ts'
let pass = 0, fail = 0
const t = (n: string, ok: boolean, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${d ? '  ' + d : ''}`) }

t('正常 src', checkProgramRuntime('return [{p:"circle",cx:0,cy:0,r:1}]', [], {}).ok)
t('参数可用', checkProgramRuntime('return [{p:"circle",cx:x,cy:0,r:1}]', ['x'], { x: 5 }).ok)
const thrown = checkProgramRuntime('return [{p:"circle",cx:foo.bar,cy:0,r:1}]', [], {})
t('未定义变量 → 报运行时抛错', !thrown.ok && /运行时抛错/.test((thrown as any).detail), (thrown as any).detail?.slice(0, 50))
const empty = checkProgramRuntime('return []', [], {})
t('空数组 → 报空白', !empty.ok && /空数组/.test((empty as any).detail))
const bad = checkProgramRuntime('return [{p:"script"}]', [], {})
t('全非法 → 报全部非法', !bad.ok && /全部非法/.test((bad as any).detail))
const loop = checkProgramRuntime('while(true){} return []', [], {})
t('死循环被超时打断', !loop.ok, (loop as any).detail?.slice(0, 40))
const nan = checkProgramRuntime('return [{p:"path",d:"MNaN NaNLNaN NaN"},{p:"circle",cx:1,cy:1,r:1}]', [], {})
t('部分非法 → 保留合法、不报错', nan.ok && (nan as any).dropped === 1, JSON.stringify(nan))

// planRepair 集成
const mk = (src: string) => '```widget\n{"type":"program","src":' + JSON.stringify(src) + '}\n```'
const badText = mk('return [{p:"circle",cx:oops.x,cy:0,r:1}]')
const without = planRepair(badText, new Set())
t('不传 runtime 时静态通过 → 不报', without.length === 0)
const withRt = planRepair(badText, new Set(), checkProgramRuntime)
t('传 runtime 后能抓到运行时错误', withRt.length === 1 && /运行时/.test(withRt[0]!.detail), withRt[0]?.detail?.slice(0, 50))
const okText = mk('return [{p:"circle",cx:0,cy:0,r:1}]')
t('运行时正常的围栏不报', planRepair(okText, new Set(), checkProgramRuntime).length === 0)
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)

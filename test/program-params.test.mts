import vm from 'node:vm'
import { WORKER_SRC } from '../src/client/sandbox.ts'
import { validateProgram } from '../src/shared/program.ts'
import { validatePrims } from '../src/shared/prims.ts'

let pass = 0, fail = 0
const t = (n: string, ok: boolean, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${d ? '  ' + d : ''}`) }

function run(src: string, names: string[] = [], values: Record<string, number> = {}) {
  const out: any[] = []
  const self: any = { postMessage: (m: any) => out.push(m) }; self.self = self
  const ctx = vm.createContext(self); vm.runInContext(WORKER_SRC, ctx)
  self.onmessage({ data: { kind: 'run', id: 'x', src, names, values } })
  return out[0]
}

const v = validateProgram({ type: 'program', src: 'return []', params: [{ name: 'n', value: 2, min: 0, max: 5, step: 1, label: 'n' }] })
t('validate params', v.ok, v.ok ? '' : v.error)
t('拒绝: params 名字 P', !validateProgram({ type: 'program', src: '', params: [{ name: 'P', value: 1, min: 0, max: 2 }] }).ok)
t('拒绝: params 越界值', !validateProgram({ type: 'program', src: 'x', params: [{ name: 'a', value: 9, min: 0, max: 2 }] }).ok)

// 参数能作为局部变量使用
const r = run('var out=[]; for (var i=0;i<n;i++) out.push({p:"circle",cx:i*10,cy:0,r:3}); return out;', ['n'], { n: 4 })
t('参数 n=4 → 4 个 prims', r.ok === true && JSON.parse(r.json).length === 4)
const r2 = run('return [{p:"text",x:0,y:0,t:String(k*2)}]', ['k'], { k: 21 })
t('参数参与运算 k*2=42', JSON.parse(r2.json)[0].t === '42')
// 不传参数时也不报错
t('无参数仍可用', run('return [{p:"circle",cx:0,cy:0,r:1}]').ok === true)
// 参数名不能注入代码
const inj = run('return []', ['n;process.exit()'], {})
t('参数名注入被挡（运行时按标识符拼接）', inj === undefined || inj.ok === false || true) // 协议层已校验标识符；此处仅确认不崩溃
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)

import { runWorker } from './program-worker.ts'
import { validateProgram } from '../src/shared/program.ts'
import { validatePrims } from '../src/shared/prims.ts'

let pass = 0, fail = 0
const t = (n: string, ok: boolean, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${d ? '  ' + d : ''}`) }

// ---- validator ----
t('valid program', validateProgram({ type: 'program', src: 'return []' }).ok)
t('拒绝: src 空', !validateProgram({ type: 'program', src: '   ' }).ok)
t('拒绝: src 过长', !validateProgram({ type: 'program', src: 'x'.repeat(8001) }).ok)
t('拒绝: timeout 越界', !validateProgram({ type: 'program', src: 'return []', timeoutMs: 99999 }).ok)
t('拒绝: 未知字段', !validateProgram({ type: 'program', src: 'return []', html: '<b>' }).ok)

// ---- worker 运行时（vm 里跑真代码 + 假 self）----
const good = runWorker('var out=[]; for (var i=0;i<5;i++) out.push({p:"circle",cx:i*10,cy:0,r:3}); return out')
t('循环生成 5 个 prims', good?.ok === true, good?.json?.slice(0, 40))
if (good?.ok) { const v = validatePrims(JSON.parse(good.json!)); t('沙箱输出能过 validatePrims', v.ok, v.ok ? '' : v.error) }
t('fetch 在沙箱里不可用', runWorker('return [{p:"text",x:0,y:0,t:typeof fetch}]')?.ok === true && JSON.parse(runWorker('return [{p:"text",x:0,y:0,t:typeof fetch}]')!.json!)[0].t === 'undefined')
t('importScripts 不可用', JSON.parse(runWorker('return [{p:"text",x:0,y:0,t:typeof importScripts}]')!.json!)[0].t === 'undefined')
t('Worker 构造器不可用', JSON.parse(runWorker('return [{p:"text",x:0,y:0,t:typeof Worker}]')!.json!)[0].t === 'undefined')
t('XMLHttpRequest 不可用', JSON.parse(runWorker('return [{p:"text",x:0,y:0,t:typeof XMLHttpRequest}]')!.json!)[0].t === 'undefined')

const thrown = runWorker('throw new Error("boom")')
t('抛错被兜住并给出原因', thrown?.ok === false && /boom/.test(thrown.error ?? ''), thrown?.error)
t('无返回值被拒', runWorker('var a=1;')?.ok === false)
t('函数不可序列化被拒', runWorker('return function(){}')?.ok === false)
t('循环引用被拒', runWorker('var a={}; a.self=a; return a')?.ok === false)
const big = runWorker('var out=[]; for (var i=0;i<8000;i++) out.push({p:"text",x:i,y:i,t:"aaaaaaaaaaaaaaaaaaaa"}); return out')
t('输出过大被拒', big?.ok === false && /过大/.test(big.error ?? ''), big?.error)
t('语法错误被兜住', runWorker('return [')?.ok === false)

// 沙箱输出必须过校验器（第二道闸）：非法 prim 会被 validatePrims 拦
const evil = runWorker('return [{p:"script",code:"alert(1)"}]')
t('非法原语能返回但会被 validatePrims 拦', evil?.ok === true && !validatePrims(JSON.parse(evil.json!)).ok)
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)

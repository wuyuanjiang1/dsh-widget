/**
 * Host 侧运行时预检：让"运行时报错"也能进回合内自修复。
 *
 * 为什么要在 Host 跑：客户端跑在浏览器沙箱里，它的失败回不到 `agent/turn-stopping`；
 * 而 steer 只发生在 Host。所以这里用 node:vm 起一个**极简上下文**重跑一遍 src。
 *
 * 安全边界（刻意的窄）：
 *  - 上下文里只有 Math/JSON/Date 和几个纯函数，没有 require/process/fetch/fs；
 *  - 300ms 硬超时（vm 的 timeout 会中断死循环）；
 *  - 只跑「已通过静态校验的 program 围栏」，且每回合最多 3 个；
 *  - 输出必须过与浏览器相同的 prims 校验器。
 * vm 不是安全沙箱，所以这个开关可以在插件配置里关掉（`runtimeCheck: false`）。
 */
import vm from 'node:vm'
import { validatePrimsPartial } from '../shared/prims.ts'

export type RuntimeResult = { ok: true; count: number; dropped: number } | { ok: false; detail: string }

const TIMEOUT_MS = 300

function context(): Record<string, unknown> {
  return {
    Math, JSON, Date, Number, String, Boolean, Array, Object, isFinite, isNaN,
    parseInt, parseFloat,
    console: { log() {}, warn() {}, error() {} },
  }
}

/** 在隔离上下文里执行一次 src，校验它返回的 prims。 */
export function checkProgramRuntime(
  src: string,
  names: string[],
  values: Record<string, number | string>,
): RuntimeResult {
  const sandbox = context()
  sandbox.P = values
  let output: unknown
  try {
    // 必须**在 vm 内完成调用**：vm 的 timeout 只约束它执行的脚本，
    // 把函数取出来在外面调用会绕过超时（死循环会挂住 Host）。
    const head = '"use strict";' + names.map((n) => `var ${n} = P[${JSON.stringify(n)}];`).join('')
    output = vm.runInNewContext(`(function (P) { ${head}\n${src}\n})(P)`, sandbox, { timeout: TIMEOUT_MS })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const kind = /timed out|Script execution timed out/i.test(message) ? '运行时超时（死循环？）' : '运行时抛错'
    return { ok: false, detail: `${kind}：${message}` }
  }
  const items = Array.isArray(output)
    ? output
    : (typeof output === 'object' && output !== null && Array.isArray((output as { items?: unknown }).items) ? (output as { items: unknown[] }).items : null)
  if (items === null) return { ok: false, detail: '运行时没有返回 prims 数组（src 必须以 return 结束）' }
  if (items.length === 0) return { ok: false, detail: '运行时返回了空数组，卡片会是空白' }
  const checked = validatePrimsPartial(items)
  if (checked.prims.length === 0) {
    return { ok: false, detail: `运行时输出全部非法：${checked.dropped[0]?.error ?? '未知原因'}` }
  }
  return { ok: true, count: checked.prims.length, dropped: checked.dropped.length }
}

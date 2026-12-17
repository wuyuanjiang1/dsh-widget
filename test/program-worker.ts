import vm from 'node:vm'
import { WORKER_SRC } from '../src/client/sandbox.ts'
import { validatePrimsPartial } from '../src/shared/prims.ts'

type Reply = { ok: true; json: string; error?: never } | { ok: false; error: string; json?: never }

/** 仅在测试中模拟客户端 Worker，输入限于仓库内的测试数据和 Skill 示例。 */
export function runWorker(src: string, names: string[] = [], values: Record<string, number | string> = {}): Reply {
  const replies: Reply[] = []
  const context = vm.createContext({
    postMessage: (reply: Reply) => replies.push(reply),
    data: { kind: 'run', id: 'test', src, names, values },
  })
  try {
    vm.runInContext('globalThis.self = globalThis;\n' + WORKER_SRC + '\nself.onmessage({ data })', context, { timeout: 300 })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') return { ok: false, error: '超时' }
    throw error
  }
  if (!replies[0]) throw new Error('Worker 未返回结果')
  return replies[0]
}

export function checkProgramRuntime(src: string, names: string[], values: Record<string, number | string>) {
  const reply = runWorker(src, names, values)
  if (!reply.ok) return { ok: false as const, detail: reply.error }
  const output = JSON.parse(reply.json)
  const items = Array.isArray(output) ? output : output?.items
  if (!Array.isArray(items)) return { ok: false as const, detail: '缺少图元数组' }
  if (!items.length) return { ok: false as const, detail: '返回空数组' }
  const checked = validatePrimsPartial(items)
  if (!checked.prims.length) return { ok: false as const, detail: '图元全部非法' }
  return { ok: true as const, count: checked.prims.length, dropped: checked.dropped.length }
}

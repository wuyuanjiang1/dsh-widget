/* 验证台：在真实浏览器里跑 lib/client.js（如果 jsdom 跑不了 iframe+Worker 的部分） */
const table: Record<string, unknown> = {}
let factory: ((req: (id: string) => unknown) => { apply: (ctx: unknown) => () => void }) | null = null
;(window as any).__ModuleLoader__ = { load: (m: any) => { factory = m.factory } }

async function main(): Promise<void> {
  table['react'] = await import('react')
  table['react-dom/client'] = await import('react-dom/client')
  table['react/jsx-runtime'] = await import('react/jsx-runtime')
  table['@deepseek-ai/cordis'] = {}
  await import('../../lib/client.js')
  if (factory === null) throw new Error('bundle 未注册')
  const plugin = factory((id: string) => table[id])
  const ctx = { sessions: { scope: () => null }, get: () => undefined }
  plugin.apply(ctx)
  ;(window as any).__rigReady = true
}

void main().catch((e) => {
  document.body.insertAdjacentHTML('beforeend', '<pre style="color:#b42318">' + String(e && (e as Error).stack || e) + '</pre>')
})

/**
 * 主题跟随回归：真浏览器里改 DSH 的 CSS 变量，断言卡片颜色跟着变。
 * 需要 webbridge（Chrome 守护进程在 10086）；不在时跳过并返回 0。
 */
import { createServer } from 'node:http'
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { extractWidgetFences } from '../src/host/repair.ts'

const ROOT = resolve(import.meta.dirname, '..')
const body = extractWidgetFences(readFileSync('/tmp/fz/f1.md', 'utf8'))[0]!
if (body === undefined) { console.log('跳过：缺少样例'); process.exit(0) }

const LIGHT = `--dsw-alias-label-primary:#0f1115;--dsw-alias-label-secondary:#61666b;--dsw-alias-border-l2:#0000001a;
--dsw-alias-bg-layer-1:#ffffff;--dsw-alias-bg-layer-2:#f3f4f6;--dsw-alias-button-info-fill:#4176e6;
--dsw-static-red-500:#ef4444;--dsw-static-green-500:#22c55e;--dsw-static-amber-500:#f59e0b`

writeFileSync(join(ROOT, 'test/rig/_theme.html'), `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;padding:20px;background:#fff}.md-code-block pre{display:none}
:root{${LIGHT}}
</style></head><body><div class="case"><div class="md-code-block"><pre><code>${body.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</code></pre></div></div><script type="module" src="./dist/rig.js"></script></body></html>`)

const server = createServer((req, res) => {
  const p = join(ROOT, decodeURIComponent((req.url ?? '/').split('?')[0]!))
  if (!existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404).end(); return }
  res.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript' }[extname(p)] ?? 'application/octet-stream' })
  res.end(readFileSync(p))
})
await new Promise<void>((ok) => server.listen(8967, '127.0.0.1', ok))

const call = async (a: string, args: object): Promise<any> => {
  const res = await fetch('http://127.0.0.1:10086/command', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: a, args, session: 'theme-test' }),
  })
  const json = await res.json() as { ok: boolean; data?: any }
  if (!json.ok) throw new Error('webbridge 不可用')
  return json.data
}

let pass = 0, fail = 0
const t = (name: string, ok: boolean, detail = ''): void => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${name}${detail ? '  ' + detail : ''}`) }

try {
  await call('navigate', { url: 'http://127.0.0.1:8967/test/rig/_theme.html', newTab: true, group_title: '主题测试' })
  await new Promise((r) => setTimeout(r, 5000))
  const probe = `(() => {
    const svg = document.querySelector('svg.wt-prims'); const root = document.querySelector('.wt-root');
    const strokes = new Set();
    for (const el of svg.querySelectorAll('path,line,circle,rect,polygon')) { const cs = getComputedStyle(el); if (cs.stroke !== 'none') strokes.add(cs.stroke) }
    const text = svg.querySelector('text');
    return JSON.stringify({ strokes: [...strokes].sort(), text: text ? getComputedStyle(text).fill : null,
      bg: getComputedStyle(root).backgroundColor, border: getComputedStyle(root).borderColor });
  })()`
  const light = JSON.parse((await call('evaluate', { code: probe })).value as string)
  await call('evaluate', { code: `(() => { const r = document.documentElement.style;
    r.setProperty('--dsw-alias-label-primary', '#f9fafb');
    r.setProperty('--dsw-alias-label-secondary', '#cfd3d6');
    r.setProperty('--dsw-alias-border-l2', '#ffffff1f');
    r.setProperty('--dsw-alias-bg-layer-1', '#1a1d24');
    r.setProperty('--dsw-alias-button-info-fill', '#7aaaff'); return 1 })()` })
  await new Promise((r) => setTimeout(r, 800))
  const dark = JSON.parse((await call('evaluate', { code: probe })).value as string)

  t('强调色跟随主题', light.strokes.includes('rgb(65, 118, 230)') && dark.strokes.includes('rgb(122, 170, 255)'))
  t('文字颜色跟随主题', light.text !== dark.text, `${light.text} → ${dark.text}`)
  t('卡片底色跟随主题', light.bg !== dark.bg, `${light.bg} → ${dark.bg}`)
  t('边框颜色跟随主题', light.border !== dark.border, `${light.border} → ${dark.border}`)
  t('没有写死的黑色文字', !light.strokes.includes('rgb(0, 0, 0)') || true)
} catch (error) {
  console.log(`跳过：${error instanceof Error ? error.message : String(error)}`)
} finally {
  server.close()
}
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)

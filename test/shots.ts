/** 从渲染台给 README 截干净卡片图（不含任何聊天内容）。用法: npx tsx test/shots.ts <输出目录> */
import { createServer } from 'node:http'
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { extractWidgetFences } from '../src/host/repair.ts'

const ROOT = resolve(import.meta.dirname, '..')
const OUT = process.argv[2] ?? join(ROOT, 'docs/shots')
const PICKS = [
  { id: 'adder', file: '/tmp/sa7clean/h1.md' },
  { id: 'tcp', file: '/tmp/sa7clean/p3.md' },
  { id: 'mitosis', file: '/tmp/sa7clean/p8.md' },
  { id: 'rc-filter', file: '/tmp/fz/f1.md' },
  { id: 'michaelis', file: '/tmp/fz/f6.md' },
  { id: 'fourier', file: '/tmp/fz/f8.md' },
]

const cases = PICKS.filter((p) => existsSync(p.file))
  .map((p) => ({ id: p.id, body: extractWidgetFences(readFileSync(p.file, 'utf8'))[0]! }))
  .filter((c) => c.body !== undefined)
const blocks = cases.map((c) => `<div class="case" data-case="${c.id}"><div class="md-code-block"><pre><code>${c.body.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</code></pre></div></div>`).join('\n')
writeFileSync(join(ROOT, 'test/rig/_shots.html'), `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;padding:20px;background:#fff;font:14px -apple-system,"PingFang SC",sans-serif}
.case{margin:0 0 20px;max-width:620px}.md-code-block pre{display:none}
:root{--dsw-alias-text:#1f1d1a;--dsw-alias-text-muted:#6b6a66;--dsw-alias-border:#d9d7d1;--dsw-alias-surface:#fff;
 --dsw-alias-surface-2:#f1f0ec;--dsw-alias-primary:#2563eb;--dsw-alias-background:#fff;
 --dsw-alias-danger:#dc2626;--dsw-alias-success:#16a34a;--dsw-alias-warning:#c98a1b}
</style></head><body>${blocks}<script type="module" src="./dist/rig.js"></script></body></html>`)

const server = createServer((req, res) => {
  const p = join(ROOT, decodeURIComponent((req.url ?? '/').split('?')[0]!))
  if (!existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404).end(); return }
  res.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript' }[extname(p)] ?? 'application/octet-stream' })
  res.end(readFileSync(p))
})
await new Promise<void>((ok) => server.listen(8962, '127.0.0.1', ok))
const call = async (a: string, args: object) => (await (await fetch('http://127.0.0.1:10086/command', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: a, args, session: 'shots' }),
})).json())
await call('navigate', { url: 'http://127.0.0.1:8962/test/rig/_shots.html', newTab: true, group_title: 'README 截图' })
await new Promise((r) => setTimeout(r, 5500))
// 逐张：滚到顶部 → 整屏截图 → 按元素矩形裁剪（selector 截图对滚出视口的元素不可靠）
const rects: Record<string, { x: number; y: number; w: number; h: number }> = {}
for (const c of cases) {
  const probe = await call('evaluate', { code: `(() => {
    const el = document.querySelector('.case[data-case="${c.id}"]');
    el.scrollIntoView({ block: 'start' });
    window.scrollBy(0, -12);
    const r = el.getBoundingClientRect();
    const svg = el.querySelector('svg');
    return JSON.stringify({ shapes: svg ? svg.querySelectorAll('path,circle,rect,line,polygon,text').length : 0,
      x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) });
  })()` })
  await new Promise((r) => setTimeout(r, 700))
  const info = JSON.parse(probe.data.value as string)
  rects[c.id] = { x: info.x, y: info.y, w: info.w, h: info.h }
  const full = join(OUT, `_tmp_${c.id}.png`)
  const shot = await call('screenshot', { format: 'png', path: full })
  if (!shot.ok) { console.log(`${c.id} screenshot FAIL`); continue }
  console.log(`${c.id.padEnd(10)} shapes=${String(info.shapes).padStart(4)} rect=${info.x},${info.y} ${info.w}x${info.h}  ${shot.ok ? 'ok' : 'FAIL'}`)
}
writeFileSync(join(OUT, '_rects.json'), JSON.stringify(rects, null, 1))
server.close()
process.exit(0)

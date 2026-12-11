/**
 * 渲染态校验：给定一批 widget 围栏，在**真浏览器**里加载构建产物，
 * 逐条断言「卡片真的画出来了」，并回报**页面实际运行的 bundle 版本**。
 *
 * 为什么需要：静态校验只能证明 spec 合法，不能证明页面能画；
 * 之前就踩过「spec 通过但页面在跑旧包」的坑，而旧包报错里没有版本号。
 *
 * 用法：
 *   npx tsx test/render-check.ts /tmp/bulk            # 目录（*.md，取其中 widget 围栏）
 *   npx tsx test/render-check.ts /tmp/sa7 --port 8940
 *
 * 依赖：test/rig/dist 已构建（node test/rig/build.mjs）；webbridge 守护进程在 10086。
 */
import { createServer } from 'node:http'
import { readFileSync, readdirSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { extractWidgetFences } from '../src/host/repair.ts'
import { BUILD_TAG } from '../src/client/build-tag.ts'

const ROOT = resolve(import.meta.dirname, '..')
const WEBRIDGE = 'http://127.0.0.1:10086/command'
const SESSION = 'render-check'

type Case = { id: string; body: string }

function loadCases(target: string): Case[] {
  const cases: Case[] = []
  const addFile = (file: string, id: string): void => {
    const text = readFileSync(file, 'utf8')
    const fences = extractWidgetFences(text)
    if (fences.length === 0) return
    fences.forEach((body, i) => cases.push({ id: fences.length > 1 ? `${id}#${i + 1}` : id, body }))
  }
  if (statSync(target).isDirectory()) {
    for (const f of readdirSync(target).filter((n) => n.endsWith('.md')).sort()) addFile(join(target, f), f.replace(/\.md$/, ''))
  } else if (extname(target) === '.md') addFile(target, target.split('/').pop()!.replace(/\.md$/, ''))
  else if (extname(target) === '.json') {
    const raw = JSON.parse(readFileSync(target, 'utf8'))
    const list = Array.isArray(raw) ? raw : [raw]
    list.forEach((spec, i) => cases.push({ id: `spec#${i + 1}`, body: JSON.stringify(spec) }))
  }
  return cases
}

async function bridge(action: string, args: Record<string, unknown>): Promise<any> {
  const res = await fetch(WEBRIDGE, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action, args, session: SESSION }),
  })
  const json = await res.json() as { ok: boolean; data?: unknown; error?: { message?: string } }
  if (!json.ok) throw new Error(`webbridge ${action}: ${json.error?.message ?? 'unknown'}`)
  return json.data
}

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }

function serve(port: number): Promise<() => void> {
  const server = createServer((req, res) => {
    const path = join(ROOT, decodeURIComponent((req.url ?? '/').split('?')[0]!))
    if (!path.startsWith(ROOT) || !existsSync(path) || statSync(path).isDirectory()) { res.writeHead(404).end('not found'); return }
    res.writeHead(200, { 'content-type': MIME[extname(path)] ?? 'application/octet-stream' })
    res.end(readFileSync(path))
  })
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(() => server.close())))
}

function page(cases: Case[]): string {
  const blocks = cases.map((c) => `  <div class="case"><h2>${c.id}</h2><div class="md-code-block" data-case="${c.id}"><pre><code>${c.body
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')}</code></pre></div></div>`).join('\n')
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>render-check</title>
<style>
 body{margin:0;padding:16px;background:#f7f7f5;font:14px -apple-system,"PingFang SC",sans-serif}
 .case{margin:0 0 18px;max-width:640px}
 h2{font-size:12px;color:#6b6a66;font-weight:600;margin:0 0 4px}
 .md-code-block pre{display:none}
 :root{--dsw-alias-text:#1f1d1a;--dsw-alias-text-muted:#6b6a66;--dsw-alias-border:#d9d7d1;--dsw-alias-surface:#fff;
  --dsw-alias-surface-2:#f1f0ec;--dsw-alias-primary:#2563eb;--dsw-alias-background:#f7f7f5;
  --dsw-alias-danger:#dc2626;--dsw-alias-success:#16a34a;--dsw-alias-warning:#c98a1b}
</style></head><body>
${blocks}
<script type="module" src="./dist/rig.js"></script>
</body></html>`
}

async function main(): Promise<void> {
  const target = process.argv[2]
  const portArg = process.argv.indexOf('--port')
  const port = portArg > 0 ? Number(process.argv[portArg + 1]) : 8940
  if (target === undefined) { console.error('用法: npx tsx test/render-check.ts <目录|.md|.json> [--port n]'); process.exit(2) }
  if (!existsSync(join(ROOT, 'test/rig/dist/rig.js'))) { console.error('缺少 test/rig/dist，先运行 node test/rig/build.mjs'); process.exit(2) }

  const cases = loadCases(resolve(target))
  if (cases.length === 0) { console.error('没有找到 widget 围栏'); process.exit(2) }
  writeFileSync(join(ROOT, 'test/rig/_auto.html'), page(cases))
  const close = await serve(port)
  const url = `http://127.0.0.1:${port}/test/rig/_auto.html`

  try {
    await bridge('navigate', { url, newTab: true, group_title: '渲染态校验' })
    // 等所有卡片挂载完成（最多 20s）
    let settled = false
    for (let i = 0; i < 40 && !settled; i++) {
      await new Promise((r) => setTimeout(r, 500))
      const probe = await bridge('evaluate', {
        code: `(() => { const b = document.querySelectorAll('.md-code-block').length; const h = document.querySelectorAll('.wt-host').length; const busy = document.body.textContent.includes('沙箱求值中'); return JSON.stringify({ b, h, busy }); })()`,
      })
      const s = JSON.parse(probe.value as string) as { b: number; h: number; busy: boolean }
      if (s.h >= s.b && !s.busy) settled = true
    }
    const report = await bridge('evaluate', {
      code: `(() => {
        const out = [];
        for (const block of document.querySelectorAll('.md-code-block')) {
          const id = block.getAttribute('data-case');
          const host = block.previousElementSibling;
          const mounted = host !== null && host.classList.contains('wt-host');
          const svg = mounted ? host.querySelector('svg') : null;
          const diag = host ? host.querySelector('.wt-diag')?.textContent ?? '' : '';
          const warn = host ? host.querySelector('.wt-warn')?.textContent ?? '' : '';
          const shapes = svg ? svg.querySelectorAll('path,circle,rect,line,polygon,text').length : 0;
          const tag = host ? host.querySelector('.wt-tag')?.textContent ?? '' : '';
          out.push({ id, mounted, shapes, diag, warn, tag });
        }
        const firstTag = document.querySelector('.wt-tag')?.textContent ?? '';
        return JSON.stringify({ cases: out, tag: firstTag });
      })()`,
    })
    const parsed = JSON.parse(report.value as string) as { cases: { id: string; mounted: boolean; shapes: number; diag: string; warn: string; tag: string }[]; tag: string }

    const expected = `widget ${BUILD_TAG}`
    const tag = parsed.tag || '(无)'
    console.log(`构建产物: ${expected}    页面实际: ${tag}${tag === expected ? '' : '   ⚠ 页面跑的不是当前构建'}\n`)
    let ok = 0
    for (const c of parsed.cases) {
      const pass = c.mounted && c.shapes > 0 && c.diag === ''
      if (pass) ok++
      const note = c.diag !== '' ? `  诊断: ${c.diag.slice(0, 70)}` : (c.warn !== '' ? `  警告: ${c.warn.slice(0, 50)}` : '')
      console.log(`${pass ? '✓' : '✗'} ${c.id.padEnd(10)} ${String(c.shapes).padStart(4)} 个图元${note}`)
    }
    console.log(`\n渲染态: ${ok}/${parsed.cases.length} 通过`)
    process.exitCode = ok === parsed.cases.length && tag === expected ? 0 : 1
  } finally {
    close()
  }
}

void main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exit(1) })

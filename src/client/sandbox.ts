/**
 * 沙箱执行器：模型 JS 只在这一层跑，只交出 JSON。
 *
 * 宿主页面 → iframe(sandbox="allow-scripts"，无 same-origin) → Web Worker
 * Worker 里删网络/DOM 能力，new Function 执行模型函数体，返回 JSON 字符串。
 * 父层计时器超时 → 移除 iframe（连带杀掉 Worker）。
 *
 * 已知局限：JS 无法彻底禁止取回 Function 构造器（`(function(){}).constructor`），
 * 但 Worker 内没有网络、没有 DOM、没有 importScripts，输出还要过 validatePrims，
 * 所以最坏情况是耗 CPU —— 由超时兜住。这条比"整页 unsafe-eval"窄得多。
 */
export type RunResult = { ok: true; json: string } | { ok: false; reason: string }

const OUT_LIMIT = 300000

export const WORKER_SRC = `
var F = self.Function;
var LIMIT = ${OUT_LIMIT};
var reply = function (m) { self.postMessage(m) };
[
  'fetch','XMLHttpRequest','WebSocket','EventSource','importScripts','Worker','SharedWorker',
  'BroadcastChannel','caches','indexedDB','navigator','location','document','window','open','close',
  'indexedDB','webkitIndexedDB','webkitRequestFileSystem','webkitStorageInfo','FileReader','Blob','URL'
].forEach(function (k) {
  try { delete self[k] } catch (e) {}
  try { self[k] = undefined } catch (e) {}
});
self.onmessage = function (e) {
  var m = e.data || {};
  if (m.kind !== 'run') return;
  var id = m.id;
  var out;
  try {
    var names = m.names || [];
    var head = '"use strict";';
    for (var i = 0; i < names.length; i++) head += 'var ' + names[i] + ' = P[' + JSON.stringify(names[i]) + '];';
    out = new F('P', head + '\\n' + m.src)(m.values || {});
  } catch (err) {
    reply({ __wt: 1, kind: 'result', id: id, ok: false, error: '执行出错：' + String(err && err.message || err) });
    return;
  }
  var json;
  try { json = JSON.stringify(out) } catch (err) {
    reply({ __wt: 1, kind: 'result', id: id, ok: false, error: '返回值不可序列化（不能含函数或循环引用）' });
    return;
  }
  if (typeof json !== 'string') {
    reply({ __wt: 1, kind: 'result', id: id, ok: false, error: '没有返回值：src 必须以 return 结束' });
    return;
  }
  if (json.length > LIMIT) {
    reply({ __wt: 1, kind: 'result', id: id, ok: false, error: '输出过大（>' + LIMIT + ' 字节），请减少元素或降低精度' });
    return;
  }
  reply({ __wt: 1, kind: 'result', id: id, ok: true, json: json });
};
`

function bootstrap(): string {
  const worker = JSON.stringify(WORKER_SRC).replace(/<\//g, '<\\/')
  return [
    '<!doctype html><meta charset="utf-8"><script>',
    '(function () {',
    '  try {',
    '  var WORKER_SRC = ' + worker + ';',
    '  var url = URL.createObjectURL(new Blob([WORKER_SRC], { type: "text/javascript" }));',
    // One worker already runs jobs sequentially. Queue in the iframe so we
    // can discard a hidden job without losing a visible neighbour's request.
    '  var w, active, queue = [];',
    '  function stop() { if (w) w.terminate(); w = null; active = null; }',
    '  function next() {',
    '    if (active || !queue.length) return;',
    '    active = queue.shift();',
    '    if (!w) {',
    '      w = new Worker(url);',
    '      w.onmessage = function (e) {',
    '        if (this !== w || !active || !e.data || e.data.id !== active.id || e.data.kind !== "result") return;',
    '        parent.postMessage(e.data, "*"); active = null; next();',
    '      };',
    '      w.onerror = function (e) {',
    '        if (this !== w || !active) return;',
    '        parent.postMessage({ __wt: 1, kind: "result", id: active.id, ok: false, error: "worker 启动失败：" + e.message }, "*");',
    '        stop(); next();',
    '      };',
    '    }',
    '    w.postMessage(active);',
    '  }',
    '  window.addEventListener("message", function (ev) {',
    '    var m = ev.data || {};',
    '    if (ev.source !== parent || m.__wt !== 1) return;',
    '    if (m.kind === "run") queue.push(m);',
    '    if (m.kind === "cancel") {',
    '      if (active && active.id === m.id) stop();',
    '      else queue = queue.filter(function(job) { return job.id !== m.id; });',
    '    }',
    '    next();',
    '  });',
    '  parent.postMessage({ __wt: 1, kind: "ready" }, "*");',
    '} catch (err) {',
    '  parent.postMessage({ __wt: 1, kind: "result", ok: false, error: "沙箱引导失败：" + String((err && err.message) || err) }, "*");',
    '}',
    '})();',
    'window.addEventListener("error", function (e) { parent.postMessage({ __wt: 1, kind: "result", ok: false, error: "沙箱引导失败：" + String((e && e.message) || e) }, "*"); });',
    '</scr' + 'ipt>',
  ].join('\n')
}

let seq = 0

/** 一个可复用的沙箱会话：iframe + Worker 只建一次，后续 run 复用（拖动滑块不重建）。 */
export type Sandbox = {
  run: (src: string, timeoutMs: number, names?: string[], values?: Record<string, number | string>, signal?: AbortSignal) => Promise<RunResult>
  dispose: () => void
}

export function createSandbox(container: HTMLElement): Sandbox {
  let iframe: HTMLIFrameElement | null = null
  let ready: Promise<boolean> | null = null
  let readyGate: ((ok: boolean) => void) | null = null
  let bootTimer: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  const pending = new Map<string, { resolve: (r: RunResult) => void; timer: ReturnType<typeof setTimeout> }>()

  const destroy = () => {
    for (const [, p] of pending) { clearTimeout(p.timer); p.resolve({ ok: false, reason: '沙箱已销毁' }) }
    pending.clear()
    if (iframe !== null) { iframe.remove(); iframe = null }
    clearTimeout(bootTimer)
    readyGate?.(false)
    readyGate = null
    ready = null
  }

  const onMessage = (ev: MessageEvent) => {
    if (iframe === null || ev.source !== iframe.contentWindow) return
    const m = ev.data as { __wt?: number; kind?: string; id?: string; ok?: boolean; json?: string; error?: string } | null
    if (m === null || m.__wt !== 1) return
    if (m.kind === 'ready') {
      clearTimeout(bootTimer)
      readyGate?.(true)
      readyGate = null
      return
    }
    if (m.kind === 'result' && m.id !== undefined) {
      const p = pending.get(m.id)
      if (p === undefined) return
      pending.delete(m.id); clearTimeout(p.timer)
      p.resolve(m.ok === true && typeof m.json === 'string' ? { ok: true, json: m.json } : { ok: false, reason: m.error ?? '未知错误' })
    }
  }
  window.addEventListener('message', onMessage)

  const boot = (): Promise<boolean> => {
    if (ready !== null) return ready
    ready = new Promise<boolean>((res) => {
      bootTimer = setTimeout(destroy, 2000)
      readyGate = res
      const el = document.createElement('iframe')
      el.setAttribute('sandbox', 'allow-scripts')
      el.setAttribute('aria-hidden', 'true')
      el.style.cssText = 'position:absolute;left:-9999px;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none'
      el.srcdoc = bootstrap()
      iframe = el
      container.appendChild(el)
    })
    return ready
  }

  return {
    async run(src, timeoutMs, names = [], values = {}, signal) {
      if (disposed) return { ok: false, reason: '沙箱已销毁' }
      if (signal?.aborted) return { ok:false, reason:'已取消' }
      // 同一个 iframe 只等待一次启动，销毁时也释放所有正在等待的调用。
      const started = boot()
      if (!await started || started !== ready || !iframe?.contentWindow)
        return { ok: false, reason: disposed ? '沙箱已销毁' : '沙箱引导超时' }
      if (signal?.aborted) return { ok:false, reason:'已取消' }
      const target = iframe.contentWindow
      const id = 'wt' + (++seq) + Math.random().toString(36).slice(2, 8)
      return new Promise<RunResult>((done) => {
        const resolve=(result:RunResult)=>{
          signal?.removeEventListener('abort',cancel)
          done(result)
        }
        const cancel=()=>{
          if (!pending.delete(id)) return
          clearTimeout(timer)
          resolve({ ok:false, reason:'已取消' })
          target.postMessage({ __wt:1, kind:'cancel', id }, '*')
        }
        const timer = setTimeout(() => {
          pending.delete(id)
          resolve({ ok: false, reason: `超时 ${timeoutMs}ms，沙箱已终止` })
          destroy()
        }, timeoutMs + 200)
        pending.set(id, { resolve, timer })
        signal?.addEventListener('abort',cancel,{once:true})
        try {
          target.postMessage({ __wt: 1, kind: 'run', id, src, names, values }, '*')
        } catch (error) {
          pending.delete(id)
          clearTimeout(timer)
          resolve({ ok: false, reason: String(error) })
        }
      })
    },
    dispose() {
      disposed = true
      window.removeEventListener('message', onMessage)
      destroy()
    },
  }
}

/** 一次性执行（保留旧接口，内部建一个临时会话）。 */
export async function runProgram(container: HTMLElement, src: string, timeoutMs: number, names: string[] = [], values: Record<string, number | string> = {}): Promise<RunResult> {
  const box = createSandbox(container)
  try { return await box.run(src, timeoutMs, names, values) } finally { box.dispose() }
}

/* ---------------- 共享单例沙箱 ---------------- */

let shared: Sandbox | null = null
let sharedHost: HTMLDivElement | null = null
let sharedReaper: ReturnType<typeof setTimeout> | null = null

const IDLE_MS = 60_000

/**
 * 整页共用一个沙箱：iframe + Worker 只有一份，闲置 60s 自动销毁。
 * 之前每张卡各建一个 iframe/Worker，卡片被重挂时会不停新建 → V8 反复编译、CPU 打满。
 */
export function getSharedSandbox(): Sandbox {
  if (sharedReaper !== null) clearTimeout(sharedReaper)
  sharedReaper = setTimeout(disposeSharedSandbox, IDLE_MS)
  if (shared !== null) return shared
  sharedHost = document.createElement('div')
  sharedHost.setAttribute('aria-hidden', 'true')
  sharedHost.style.cssText = 'position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden'
  document.body.appendChild(sharedHost)
  shared = createSandbox(sharedHost)
  return shared
}

export function disposeSharedSandbox(): void {
  if (sharedReaper !== null) clearTimeout(sharedReaper)
  sharedReaper = null
  shared?.dispose()
  shared = null
  sharedHost?.remove()
  sharedHost = null
}

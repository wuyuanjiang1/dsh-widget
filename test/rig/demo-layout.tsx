/**
 * widget-html（DemoFence）真浏览器布局回归：每种页面测 5 档宽度及常规和短高滚动框。
 * iframe 为严格 sandbox="allow-scripts"（opaque origin，无法同源读 DOM），由内页 fixture 自行测量几何/按钮状态
 * 并通过 postMessage 回传（父页核对 event.source 与 origin==='null'）。
 * 由 tsdown 独立打包为 test/rig/dist/demo-layout.js，结果写入 document.body.dataset.result（pass/fail）。
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { DemoFence } from '../../src/client/demo.tsx'
import { demoBudget } from '../../src/client/demo-layout.ts'

// 仅注入测试 fixture 副本的内页测量探针，不改被测源码。内页窗口标记 __rigToken 用于验证切换时未换 iframe。
const PROBE = `<script>
(() => {
  let lastTag = '';
  function measure(tag) {
    lastTag = tag || lastTag;
    const W = innerWidth, H = innerHeight;
    let minFont = Infinity;
    for (const el of document.body.querySelectorAll('*')) {
      if (el.localName === 'script' || el.localName === 'style') continue;
      if (!Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim())) continue;
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      if (r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none')
        minFont = Math.min(minFont, parseFloat(cs.fontSize) || 14);
    }
    const btns = Array.from(document.querySelectorAll('button')).filter(b => b.getClientRects().length > 0)
      .map(b => { const r = b.getBoundingClientRect(); return { t: (b.textContent || '').trim().slice(0, 12), l: r.left, r: r.right, top: r.top, b: r.bottom }; });
    let btnBad = '';
    const drawing = document.querySelector('[data-widget-stage] > svg')
    if (drawing) {
      const box = drawing.getBoundingClientRect()
      const caption = drawing.parentElement.nextElementSibling.getBoundingClientRect()
      if (box.bottom > caption.top+1) btnBad += '图形覆盖下方的说明'
      if (Math.abs(box.width*190/360-box.height)>1) btnBad += '绘图区与点击坐标比例不同'
    }
    const ticks = Array.from(document.querySelectorAll('svg text')).map(el => el.getBoundingClientRect())
    const edge = document.querySelector('#last-tick')
    if (edge && edge.getBoundingClientRect().right > edge.ownerSVGElement.getBoundingClientRect().right + 1)
      btnBad += '末刻度裁切'
    const status = document.querySelector('[data-grid] output + div')
    if (status) {
      const heights = ['0 mm','距上止点 100.0% · 下行','0.1 mm'].map(value => {
        status.textContent = value
        return tailPos()
      })
      if (Math.max(...heights)-Math.min(...heights)>1) btnBad += '次级读数使按钮移位'
    }
    function tailPos() { return document.querySelector('#tail-btn').getBoundingClientRect().top }
    const instrument=document.querySelector('#instrument')
    const flow=document.querySelector('#flow')
    const long=instrument||flow
    if (long && lastTag.includes('预览')) {
      const type=long.dataset.wtdLab
      if (instrument && W >= 720 && type!=='columns') btnBad+='宽屏未分开输入与结果'
      if (flow && W >= 1240 && type!=='diagram') btnBad+='宽屏未分开控件与流程图'
      if ((instrument && W < 500 || flow && W < 800) && type && type!=='stack') btnBad+='窄屏误分栏'
    }
    if (long && lastTag.includes('原始排版') && (long.hasAttribute('data-wtd-lab') ||
        long.querySelector('[data-wtd-controls],[data-wtd-break],[data-wtd-map]'))) btnBad+='展开后仍在自动重排'
    if (instrument?.dataset.wtdLab) {
      const coords=[false,true,false].map(active=>{
        document.querySelector('#sample-msg').textContent=active?'正在采样，此时调整输入仍会保留当前通道的采样值。完成后需重新启动。':'待机'
        document.querySelector('#sample-code').value=active?'255（试探中） / 4.99 V':'0'
        const t=document.querySelector('#result-bits').getBoundingClientRect()
        return [t.left,t.top,tailPos(),document.body.getBoundingClientRect().height]
      })
      if (coords.some(pt=>pt.some((v,i)=>Math.abs(v-coords[0][i])>1))) btnBad+='实验读数引起跳动'
    }
    if (flow?.dataset.wtdLab==='diagram') {
      const box=flow.querySelector('[data-wtd-map]')
      if (box.clientWidth<920 || box.scrollWidth>box.clientWidth+1) btnBad+='未预留图框宽度'
      for (const item of flow.querySelectorAll('[data-wtd-controls]')) {
        if (item.getBoundingClientRect().right>box.getBoundingClientRect().left+1) btnBad+='控制栏与图形重叠'
      }
    }
    const lab = document.querySelector('#controls-lab')
    if (lab) {
      const svg = lab.querySelector('svg').getBoundingClientRect()
      const track = lab.querySelector('input').getBoundingClientRect()
      if (W >= 700 && lastTag.includes('预览') && !lab.hasAttribute('data-wtd-split'))
        btnBad += '可并排的原生控制台和主图仍竖排'
      if (W < 700 && lab.hasAttribute('data-wtd-split')) btnBad += '窄屏误分栏'
      if (lab.hasAttribute('data-wtd-split') && track.right > svg.left+1) btnBad += '滑块被主图挡住'
      const coords = [false,true,false].map(long => {
        lab.querySelector('#angle-out').value = long ? '359°（本圈 359°）' : '0°'
        lab.querySelector('#binary').value = long ? '1000 0000（试探）' : '—'
        lab.querySelector('#mode').value = long ? '正在试探 · 第八位' : '就绪'
        lab.querySelector('#rate-out').value = long ? '1.75×' : '1×'
        const rate = lab.querySelector('#rate').getBoundingClientRect()
        if (rate.right > lab.querySelector('#rate-out').getBoundingClientRect().left + 1)
          btnBad += '速度读数遮挡滑轨'
        return [lab.querySelector('input').getBoundingClientRect().top,tailPos(),rate.x,rate.y,rate.width]
      })
      if (coords.some(pt => pt.some((y,i) => Math.abs(y-coords[0][i])>1))) btnBad += '变化中的读数使滑块或按钮移位'
    }
    const legacy = document.querySelector('#legacy')
    if (legacy) {
      const tops = [false,true,false].map(full => {
        document.querySelector('#progress').textContent = full ? '转换完成，D7 至 D0 共八位，输出已锁存，按启动键可再次采样。' : '待机'
        document.querySelector('#trial').value = full ? '4980.47 mV（D/A 反馈）' : '—'
        document.querySelector('#error').value = full ? '−19.530 mV' : '—'
        document.querySelector('#sample').value = full ? '5.000 V' : '未采样'
        return tailPos()
      })
      if (Math.max(...tops)-Math.min(...tops)>1) btnBad += '旧版说明或比较电压挤动明细表'
      const table = legacy.querySelector('table')
      if (table.scrollWidth > table.clientWidth+1) {
        table.scrollLeft = table.scrollWidth
        const end = table.querySelector('tr:last-child td:last-child').getBoundingClientRect()
        if (end.right > table.getBoundingClientRect().right + 1) btnBad += '无法滚到表格的最后一列'
        table.scrollLeft = 0
      }
    }
    const distance = document.querySelector('#distance')
    if (distance) {
      const tops = ['0.0', '1.2', '80.0', '5.0'].map(value => {
        distance.value = '距上止点 ' + value + ' mm'
        if (distance.getClientRects().length > 1) btnBad += '位移读数的单位换行'
        return tailPos()
      })
      if (Math.max(...tops)-Math.min(...tops)>1) btnBad += '数字位数改变使下方图表移位'
    }
    const step = document.querySelector('#step-note')
    if (step) {
      const tops = ['待机', '第 7 步，试探码 128（2.50 V），保留最高位并继续', '已锁存'].map(value => {
        step.textContent = value
        return tailPos()
      })
      if (Math.max(...tops)-Math.min(...tops)>1) btnBad += '步骤提示换行使下方结果移位'
    }
    for (const [i, a] of ticks.entries()) {
      if (ticks.slice(i + 1).some(b => Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 &&
        Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)) btnBad += '图注与刻度相交'
    }
    for (let i = 0; i < btns.length; i++) {
      const a = btns[i];
      if (a.l < -1.5 || a.r > W + 1.5) btnBad += '按钮横向越界[' + a.t + '](' + a.l.toFixed(1) + '..' + a.r.toFixed(1) + ',W=' + W.toFixed(1) + ');';
      for (let j = i + 1; j < btns.length; j++) {
        const b = btns[j];
        if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.top, b.top) > 1)
          btnBad += '按钮碰撞[' + a.t + '/' + b.t + '];';
      }
    }
    const tail = document.getElementById('tail-btn'), tr = tail.getBoundingClientRect();
    let hitOk = false;
    if (tr.width > 0 && tr.height > 0 && tr.bottom > 0 && tr.top < H) {
      const cx = Math.min(W - 1, Math.max(1, tr.left + tr.width / 2));
      const cy = Math.min(H - 1, Math.max(1, tr.top + tr.height / 2));
      const hit = document.elementFromPoint(cx, cy);
      hitOk = hit === tail || tail.contains(hit);
    }
    parent.postMessage({
      type: 'rig:geom', tag: lastTag, token: window.__rigToken ?? null, w: W, h: H,
      contentH: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight),
      docW: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
      minFont: minFont === Infinity ? 14 : minFont, btnBad, split:!!long?.dataset.wtdLab || !!lab?.hasAttribute('data-wtd-split'),
      tailViewY: tr.top + tr.height / 2, tailInView: tr.bottom > 0 && tr.top < H, hitOk,
      clicked: Number(tail.dataset.clicked || 0),
    }, '*');
  }
  document.getElementById('tail-btn').addEventListener('click', () => {
    const b = document.getElementById('tail-btn');
    b.dataset.clicked = String(Number(b.dataset.clicked || 0) + 1);
    measure('click');
  });
  addEventListener('message', e => {
    if (e.source !== parent || e.data?.type !== 'rig:probe') return;
    if (e.data.setToken !== undefined) window.__rigToken = e.data.setToken;
    if (e.data.toBottom) {
      document.getElementById('tail-btn').scrollIntoView({ block: 'center' });
      window.scrollTo(0, document.documentElement.scrollHeight);
    }
    if (e.data.doClick) document.getElementById('tail-btn').click();
    requestAnimationFrame(() => requestAnimationFrame(() => measure(e.data.tag || 'probe')));
  });
  addEventListener('load', () => setTimeout(() => measure('load'), 50));
})();
<\/script>`
const withProbe = (body: string) => `<body>${body}${PROBE}</body>`

// Older model output uses nested grids, a live status row and plain tables.
// A local table scroller must not enlarge the sandbox or the adjacent grid.
const LEGACY = withProbe(`
<style>
  main{display:grid;padding:10px;gap:12px}
  section{padding:12px}
  .statusbar{display:flex;flex-wrap:wrap;gap:10px}
  .results{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .result{padding:0 11px}
  .result output{display:block;font:700 23px/1.35 ui-monospace,monospace}
  .subvalue{font-size:12px}
  .sheet{display:grid;grid-template-columns:1fr}
  table{width:100%;border-collapse:collapse;font-size:12px}
  th,td{padding:6px 5px}
  @media(min-width:761px){.results{grid-template-columns:repeat(4,minmax(0,1fr))}}
</style>
<main id="legacy">
  <section>
    <div class="statusbar"><span id="progress">待机</span><output>已锁存</output></div>
    <div class="results">
      <div class="result"><output data-widget-label="电压" id="trial">—</output></div>
      <div class="result"><output data-widget-label="十进制">255</output></div>
      <div class="result"><output data-widget-label="二进制">11111111</output></div>
      <div class="result"><output data-widget-label="十六进制">FF</output></div>
    </div>
    <div class="subvalue">量化步距 1 LSB = 5 V ÷ 256 ≈ <output>19.531 mV</output>　·　量化误差 <output id="error">—</output>　·　采样电压 <output id="sample">未采样</output></div>
  </section>
  <div class="sheet"><section>
    <table>
      <tr><th>位号</th><th>代码</th><th>试值电压</th><th>判定</th></tr>
      <tr><td>D7</td><td>10000000</td><td>2500.00 mV</td><td>保留</td></tr>
      <tr><td>D0</td><td>channel_readout_long_identifier_0123456789</td><td>转换结束后保持上次结果直到下一次启动转换时重新采样</td><td>锁存</td></tr>
    </table>
  </section></div>
  <button id="tail-btn">确认明细</button>
</main>`)

// Fixture 1：8 个灯位 + 滑块及数值 + 电平表 + 末尾按钮的高内容（全为模拟数据）。
const LIGHTS = withProbe(`
<style>
  main{padding:10px 12px;display:grid;gap:10px;font-size:14px}
  .bar,.row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:8px}
  .lamp{border:1px solid var(--line);border-radius:8px;padding:7px;font-size:14px;background:var(--surface)}
  .lamp b{display:block;font-size:15px}
  label{font-size:14px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .meters{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:6px;align-items:end}
  .meter{height:96px;border:1px solid var(--line);border-radius:6px;position:relative;background:var(--surface)}
  .meter i{position:absolute;left:2px;right:2px;bottom:2px;background:var(--accent);opacity:.65}
</style>
<main>
  <div class="bar"><strong>灯位调光台（模拟）</strong><button type="button">全亮</button><button type="button">暗场切换</button><button type="button">保存场景预设</button></div>
  <div class="grid">${Array.from({ length: 8 }, (_, i) => `<div class="lamp">灯位 L${i + 1}<b>${35 + i * 7}%</b></div>`).join('')}</div>
  ${Array.from({ length: 4 }, (_, i) => `<label>通道 ${i + 1} 亮度<input type="range" min="0" max="100" value="${35 + i * 12}"><output>${35 + i * 12}%</output></label>`).join('')}
  <div class="meters">${Array.from({ length: 8 }, (_, i) => `<div class="meter" title="电平 ${i + 1}"><i style="height:${25 + i * 9}%"></i></div>`).join('')}</div>
  <div class="row"><span>电平表与 8 路亮度同步显示模拟信号。</span><button type="button" id="tail-btn" data-clicked="0">底部确认执行</button></div>
</main>`)

// Fixture 2：上方按钮、主 SVG + 3 读数、下方第二个宽幅 SVG 和滑块。
const DUAL_SVG = withProbe(`
<style>
  main{padding:10px 12px;display:block;font-size:14px}
  .head{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:10px}
  .wrap{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:12px;align-items:center;margin-bottom:10px}
  .side{display:flex;flex-direction:column;gap:8px}
  .side>div{border:1px solid var(--line);border-radius:8px;padding:8px;font-size:14px}
  .side b{display:block;font-size:18px}
  svg{display:block;width:100%;height:auto;max-width:100%}
  .panel label{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:6px;font-size:14px}
  @media(max-width:560px){.wrap{grid-template-columns:minmax(0,1fr)}}
</style>
<main>
  <div class="head"><button type="button">开始采样</button><button type="button">冻结画面</button><button type="button">切换参考坐标系</button></div>
  <div class="wrap">
    <div><svg viewBox="0 0 360 330"><rect x="2" y="2" width="356" height="326" fill="none" stroke="var(--line)"/><path d="M20 270 Q95 40 180 190 T340 70" fill="none" stroke="var(--accent)" stroke-width="4"/><circle cx="180" cy="190" r="7" fill="var(--accent)"/></svg></div>
    <div class="side"><div>主频（模拟）<b>42.6 Hz</b></div><div>幅值（模拟）<b>1.82 V</b></div><div>相位（模拟）<b>63.5°</b></div></div>
  </div>
  <div class="panel">
    <svg viewBox="0 0 800 220"><rect x="2" y="2" width="796" height="216" fill="none" stroke="var(--line)"/><path d="M12 180 L110 130 L210 160 L310 60 L410 140 L510 50 L610 120 L710 70 L790 110" fill="none" stroke="var(--accent)" stroke-width="3"/>
      <text x="400" y="190" font-size="14">峰值</text><text x="400" y="203" font-size="14">50</text><text x="650" y="203" font-size="14">75</text>
    </svg>
    <label>频谱增益调节<input type="range" min="0" max="100" value="55"><output>55%</output></label>
    <button type="button" id="tail-btn" data-clicked="0">确认增益</button>
  </div>
</main>`)

type Geom = {
  tag: string; token: string | null; w: number; h: number; contentH: number; docW: number
  minFont: number; btnBad: string; split:boolean; tailViewY: number; tailInView: boolean; hitOk: boolean; clicked: number
}

const WIDTHS = [320, 425, 432, 760, 1252]
const HEIGHTS = [720, 380] // 模拟会话滚动框常规高度与短高窗口
const CASES = [
  {key:'instrument',title:'采样实验',widths:[320,425,760,1252],code:withProbe(`<main id="instrument" data-widget-lab>
    <div data-row><label for="in">输入<span>电压</span></label><output data-value>0.39 V</output></div>
    <input id="in" type="range" max="5"><div data-row><button>电压一</button><button>电压二</button></div>
    <div data-row><output>通道 1</output><output>就绪</output></div>
    <div style="min-height:88px">通道与采样设置</div>
    <div data-row><button data-primary>启动转换</button><button id="tail-btn">下一步</button></div>
    <p data-widget-lines="2" id="sample-msg" style="font-size:13px;min-height:2.8em">待机</p>
    <hr><div id="result-bits" style="height:92px">D7 至 D0</div>
    <div data-grid><div>二进制<br><output data-value>0001 0011</output></div>
      <div>十六进制<br><output data-value>13H</output></div>
      <div>十进制<br><output data-value id="sample-code">0</output></div></div>
    <div style="min-height:190px">判定表</div><small>结果保持到下一次转换</small>
  </main>`)},
  {key:'flow',title:'工位模拟',widths:[760,1252],code:withProbe(`<main id="flow" data-widget-lab>
    <div data-grid><output>转速 1×</output><output>已暂停</output><output>在途 2</output><output>成品 7</output></div>
    <div>守恒检查通过</div><hr>
    <div data-row><button>运行</button><button>复位</button><input type="range" aria-label="速度"></div>
    <div data-row><button>设为堵塞</button><button>恢复</button></div>
    <div data-row><button>全部</button><button>忙碌</button><button>空闲</button></div>
    <h3>工位图</h3>
    <div style="overflow-x:auto;border:1px solid"><svg viewBox="0 0 1120 440" style="width:100%;min-width:920px;height:auto;display:block">
      <rect width="1120" height="440" fill="var(--surface2)"/></svg></div>
    <div style="height:180px">工位明细</div><button id="tail-btn">确认</button>
  </main>`)},
  {key:'controls',title:'电平与相位',widths:[320,350,425,760,1252],code:withProbe(`<main id="controls-lab" data-widget-lab>
    <div data-row><label for="phase">曲轴角度（拖动逐度观察）</label><output id="angle-out">0°</output></div>
    <input id="phase" type="range" max="719"/>
    <div data-row><label for="power">电平</label><output>0.39 V</output></div>
    <input id="power" type="range" max="5"/>
    <div style="display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px">
      <label for="rate">速度</label><input id="rate" type="range" min=".25" max="2" step=".25" value="1"><output id="rate-out">1×</output>
    </div>
    <div data-row><span>8 位并行输出（D7 高位 → D0 低位）</span><output id="mode" data-widget-label="阶段">就绪</output></div>
    <div data-row><strong>当前二进制输出</strong><output id="binary" data-value>—</output></div>
    <svg viewBox="0 0 360 240" style="width:100%;height:auto"><circle cx="180" cy="120" r="100"/></svg>
    <div data-grid><div>输入 0 V</div><div>最高 5 V</div></div>
    <button id="tail-btn">确认</button></main>`)},
  { key:'lab',title:'图例与图形容器',code:withProbe(`<main data-widget-lab>
    <div data-row><label for="gain">电压</label><output data-value>2.5 V</output></div>
    <input id="gain" type="range"><button data-primary>开始</button>
    <div data-row><small id="step-note">待机</small><output>BUSY</output></div>
    <div data-widget-stage><svg viewBox="0 0 360 190" style="width:100%;height:auto">
      <path stroke="currentColor" d="M20 10V165H350" fill="none"/>
      <text x="20" y="184">0 V</text><text x="165" y="184">2.5 V</text><g><text id="last-tick" text-anchor="end" x="361" y="184">5 V</text></g>
    </svg></div>
    <small>灰线为理想输出，红点为上一次记录。</small>
    <div data-grid>
      <div>位置<br><output data-value>0.0%</output><div>0 mm</div></div>
      <div>当前步骤<br><output data-value>采样</output></div>
      <div>通道一<br><output data-value>5 V</output></div>
      <div>通道二<br><output data-value>0 V</output></div>
    </div>
    <div data-grid>
      <div>当前冲程<br><output data-value>排气冲程</output></div>
      <div>运动方向<br><output data-value>上行</output></div>
      <div>活塞位置<br><output data-value id="distance">距上止点 0.0 mm</output></div>
      <div>进气门<br><output data-value>关闭</output></div>
      <div>排气门<br><output data-value>开 · 9.4 mm</output></div>
    </div>
    <button id="tail-btn">确认读数</button>
  </main>`) },
  { key: 'lights', title: '灯位调光台（模拟）', code: LIGHTS },
  { key: 'dual-svg', title: '双图与读数（模拟）', code: DUAL_SVG },
  { key: 'legacy', title: '旧版读数与明细表', code: LEGACY, widths:[300,366,586,641,1252] },
]

const pre = document.getElementById('report') as HTMLPreElement
const summaryEl = document.getElementById('summary') as HTMLDivElement
const port = document.getElementById('port') as HTMLElement
const seat = document.getElementById('composer') as HTMLElement
const stage = document.getElementById('stage') as HTMLElement
const lines: string[] = []
let finished = false
let activeWin: Window | null = null
const inbox: Geom[] = []

function renderReport(final?: boolean) {
  const failCount = lines.filter(l => l.startsWith('FAIL')).length
  summaryEl.textContent = final === undefined
    ? `demo-layout 回归：运行中…（当前失败行 ${failCount}）`
    : `demo-layout 回归：${final ? 'PASS' : 'FAIL'}（失败行 ${failCount}）`
  pre.textContent = lines.join('\n')
}
function finish(pass: boolean, extra?: string) {
  if (finished) return
  finished = true
  clearTimeout(timer)
  if (extra) lines.push(extra)
  renderReport(pass)
  document.body.dataset.result = pass ? 'pass' : 'fail'
}
const timer = setTimeout(() => finish(false, 'FAIL 超时（105s 未完成）'), 105000)
window.addEventListener('message', e => {
  // 核对来源：必须来自当前挂载的 sandbox iframe contentWindow，且 opaque origin 为 'null'。
  if (e.source !== activeWin || e.origin !== 'null' || e.data?.type !== 'rig:geom') return
  inbox.push(e.data as Geom)
})
window.addEventListener('error', e => finish(false, `FAIL 未捕获异常：${(e.error && e.error.stack) || e.message}`))
window.addEventListener('unhandledrejection', e => finish(false, `FAIL 未处理 Promise 拒绝：${(e.reason && e.reason.stack) || String(e.reason)}`))

const raf = () => new Promise<void>(r => requestAnimationFrame(() => r()))
async function settle(frames = 3) { for (let i = 0; i < frames; i++) await raf() }
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

function frameNow() {
  const iframe = stage.querySelector('iframe') as HTMLIFrameElement | null
  const shell = stage.querySelector('.wtd') as HTMLElement | null
  const preview = stage.querySelector('.wtd-preview') as HTMLElement | null
  if (!iframe?.contentWindow || !shell || !preview) throw new Error('iframe / .wtd / .wtd-preview 未挂载')
  if (iframe.getAttribute('sandbox') !== 'allow-scripts') throw new Error('沙箱不是严格 allow-scripts：' + iframe.getAttribute('sandbox'))
  activeWin = iframe.contentWindow
  return { iframe, win: iframe.contentWindow, shell, preview }
}

async function probe(tag: string, opts: { toBottom?: boolean; setToken?: string; doClick?: boolean } = {}): Promise<Geom> {
  const { win } = frameNow()
  for (let attempt = 0; attempt < 20; attempt++) {
    const mark = inbox.length
    win.postMessage({ type: 'rig:probe', tag, ...opts }, '*')
    for (let k = 0; k < 15; k++) {
      const found = inbox.slice(mark).find(g => g.tag === tag)
      if (found) return found
      await sleep(40)
    }
  }
  throw new Error(`等待内页 postMessage 几何超时（${tag}）`)
}

function checkCardButtons(shell: HTMLElement): string {
  const cr = shell.getBoundingClientRect()
  const list = [...shell.querySelectorAll<HTMLButtonElement>('.wtd-bar button')]
    .filter(b => b.getClientRects().length > 0)
    .map(b => ({ t: b.getAttribute('aria-label') || b.textContent?.trim(), r: b.getBoundingClientRect() }))
  let bad = ''
  for (let i = 0; i < list.length; i++) {
    const { t, r } = list[i]
    if (r.left < cr.left - 1 || r.right > cr.right + 1) bad += `工具栏按钮横向裁切[${t}];`
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j].r
      if (Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 1)
        bad += `工具栏按钮碰撞[${t}/${list[j].t}];`
    }
  }
  return bad
}

async function checkCard(state: string, errs: string[], opts: { fitBudget?: boolean } = {}) {
  const { iframe, shell, preview } = frameNow()
  const fitBudget = opts.fitBudget !== false
  const g = await probe(state)
  if (state.startsWith('legacy ') && iframe.clientWidth > preview.clientWidth+1)
    errs.push(`FAIL ${state} 明细表撑宽了整个演示`)
  const scale = iframe.getBoundingClientRect().width / (iframe.clientWidth || 1)
  const textPx = g.minFont * scale
  if (g.docW > g.w + 2) errs.push(`FAIL ${state} 内页横向溢出 docW=${g.docW} > innerW=${g.w}`)
  if (g.btnBad) errs.push(`FAIL ${state} ${g.btnBad}`)
  const cb = checkCardButtons(shell)
  if (cb) errs.push(`FAIL ${state} ${cb}`)
  if (textPx < 11 - 0.05) errs.push(`FAIL ${state} 缩放后文字过小：${textPx.toFixed(2)}px (<11px, 内页最小字号=${g.minFont}px × iframe缩放=${scale.toFixed(3)}, contentH=${g.contentH})`)

  if (fitBudget && !shell.matches(':popover-open')) {
    const barH = shell.querySelector<HTMLElement>('.wtd-bar')!.offsetHeight
    const footH = shell.querySelector<HTMLElement>('.wtd-footer')?.offsetHeight ?? 0
    const room = Math.min(window.innerHeight, port.clientHeight)
    const regular = demoBudget(room, seat.offsetHeight, barH, footH, false)
    const budget = g.split ? Math.max(regular,room-seat.offsetHeight-barH-footH-42) : regular
    const prevH = preview.getBoundingClientRect().height
    // 卡片正文（预览）不超 demoBudget 可用预算；卡片整体 + 回复尾注余量不超出滚动框可用区。
    if (prevH > budget + 2) errs.push(`FAIL ${state} 预览卡片高度超预算 previewH=${prevH.toFixed(1)} > budget=${budget} (portH=${port.clientHeight})`)
    const avail = room - seat.offsetHeight - 36
    if (barH + prevH + footH > avail + 2) errs.push(`FAIL ${state} 卡片总高超可用预算 ${(barH + prevH + footH).toFixed(1)} > ${avail}`)
  }
  return g
}

async function checkBottomReachable(tag: string, errs: string[]) {
  const { iframe, preview, win } = frameNow()
  // 用户可滚动外层会话、预览容器或 iframe 内部到达底部。
  preview.scrollIntoView({ block: 'start' })
  port.scrollTop = port.scrollHeight
  preview.scrollTop = preview.scrollHeight
  await settle(3)
  const g = await probe(tag + '-bottom', { toBottom: true })
  preview.scrollTop = preview.scrollHeight
  // The instrument deliberately has only readouts after the last action.
  // Verify the action is reachable by scrolling back from the results.
  if (tag.startsWith('instrument ')) {
    const rect=iframe.getBoundingClientRect()
    preview.scrollTop+=rect.top+g.tailViewY*rect.width/iframe.clientWidth -
      (preview.getBoundingClientRect().top+preview.clientHeight/2)
  }
  await settle(2)
  const ir = iframe.getBoundingClientRect(), pr = preview.getBoundingClientRect(), por = port.getBoundingClientRect()
  const scale = ir.width / (iframe.clientWidth || 1)
  const screenY = ir.top + g.tailViewY * scale
  const visTop = Math.max(pr.top, por.top)
  const visBottom = Math.min(pr.bottom, por.bottom, seat.getBoundingClientRect().top, window.innerHeight)
  if (!(g.tailInView && g.hitOk && screenY >= visTop - 2 && screenY <= visBottom + 2)) {
    errs.push(`FAIL ${tag} 底部按钮无法通过 .wtd-preview/内页滚动到达：screenY=${screenY.toFixed(1)} 可见区[${visTop.toFixed(1)},${visBottom.toFixed(1)}] hitOk=${g.hitOk} inIframeView=${g.tailInView}`)
  }
  const clicked = await probe(tag + '-after-click', { toBottom: true, doClick: true })
  if (clicked.clicked < 1) errs.push(`FAIL ${tag} 底部按钮点击后未产生状态变化`)
}

async function runOne(item: (typeof CASES)[number], w: number, h: number) {
  const tagBase = `${item.key} w=${w} 框高=${h}`
  const errs: string[] = []
  const root = createRoot(stage)
  try {
    stage.style.width = w + 'px'
    port.style.height = h + 'px'
    port.scrollTop = 0
    root.render(
      <DemoFence code={item.code} lang="widget-html" streaming={false} meta={item.title}
        useInteractivePreview={fn => fn(true)}>{item.code}</DemoFence>,
    )
    await settle(8)
    const f0 = frameNow()
    const win0 = f0.win, iframe0 = f0.iframe
    const token = `tok-${item.key}-${w}-${h}`
    await probe(tagBase + '-init0', { setToken: token })
    await settle(8) // 等首次 widget:height 与缩放稳定
    await checkCard(`${tagBase} 初始预览`, errs)

    const assertSameFrame = (where: string) => {
      const cur = frameNow()
      if (cur.iframe !== iframe0 || cur.win !== win0) errs.push(`FAIL ${tagBase} ${where} iframe/window 被替换`)
      return cur
    }
    if (item.key==='instrument' || item.key==='flow') {
      const toggle=f0.shell.querySelector<HTMLButtonElement>('.wtd-size')!
      toggle.click();await settle(6)
      const raw=await checkCard(tagBase+' 原始排版',errs,{fitBudget:false})
      if (raw.token!==token) errs.push('FAIL '+tagBase+' 切换排版丢失页面')
      toggle.click();await settle(6)
      assertSameFrame('恢复预览')
      await checkCard(tagBase+' 恢复预览',errs)
    }

    // 代码 -> 预览，iframe window 与内页值不变。
    const codeBtn = [...f0.shell.querySelectorAll<HTMLButtonElement>('.wtd-bar button')].find(b => b.textContent?.trim() === '代码')
    if (!codeBtn) errs.push(`FAIL ${tagBase} 缺少「代码」按钮`)
    else {
      codeBtn.click(); await settle(4)
      const cur = assertSameFrame('切到代码视图后')
      if (cur.preview.getAttribute('aria-hidden') !== 'true' || !cur.shell.querySelector('pre.wtd-code')) errs.push(`FAIL ${tagBase} 代码视图未生效`)
      const prevBtn = [...cur.shell.querySelectorAll<HTMLButtonElement>('.wtd-bar button')].find(b => b.textContent?.trim() === '预览')
      prevBtn?.click(); await settle(5)
      assertSameFrame('切回预览后')
    }

    // 放大 -> 收起。
    const sizeBtn = f0.shell.querySelector<HTMLButtonElement>('button[aria-label="放大"]')
    if (!sizeBtn) errs.push(`FAIL ${tagBase} 缺少「放大」按钮`)
    else {
      sizeBtn.click(); await settle(6)
      const exp = assertSameFrame('放大后')
      if (!exp.shell.matches(':popover-open')) errs.push(`FAIL ${tagBase} 点击放大后未进入 popover-open`)
      await checkCard(`${tagBase} 放大态`, errs, { fitBudget: false })
      exp.shell.querySelector<HTMLButtonElement>('button[aria-label="收起"]')?.click()
      await settle(6)
      const back = assertSameFrame('收起后')
      if (back.shell.matches(':popover-open')) errs.push(`FAIL ${tagBase} 点击收起后仍保持 popover-open`)
      await checkCard(`${tagBase} 收起后预览`, errs)
    }

    await checkBottomReachable(tagBase, errs)
    const fin = await probe(tagBase + '-token-check')
    if (fin.token !== token) errs.push(`FAIL ${tagBase} 内页 window 标记丢失（${fin.token} !== ${token}），iframe 可能被重载/替换`)
    activeWin = null
  } catch (err) {
    errs.push(`FAIL ${tagBase} 异常中断：${(err as Error)?.stack || String(err)}`)
  } finally {
    activeWin = null
    root.unmount()
    stage.innerHTML = ''
  }
  if (errs.length) lines.push(...errs)
  else lines.push(`PASS ${tagBase}（预算内、缩放文字≥11px、按钮无越界碰撞、底部可滚动到达、切换 iframe 不变）`)
  renderReport()
}

async function main() {
  await document.fonts?.ready
  for (const item of CASES) {
    for (const w of item.widths ?? WIDTHS) {
      for (const h of HEIGHTS) await runOne(item, w, h)
    }
  }
  const count=CASES.reduce((n,item)=>n+(item.widths??WIDTHS).length*HEIGHTS.length,0)
  finish(!lines.some(l => l.startsWith('FAIL')), `完成 ${CASES.length} 种演示，共 ${count} 组布局。`)
}
void main().catch(err => finish(false, `FAIL 执行异常：${(err && err.stack) || String(err)}`))

import test from 'node:test'
import assert from 'node:assert/strict'
import { planRepair, buildCorrection, extractWidgetFences } from '../src/host/repair.ts'

const htmlFence = (body: string, title = '预检测试') =>
  ['```widget-html' + (title ? ' ' + title : ''), body, '```'].join('\n')

// 先 1..14 再 28..15，共 28 个对象（合法下标 0..27）。
const PINS_DECL =
  'const PINS = [' +
  Array.from({ length: 14 }, (_, i) => `{n:${i + 1}}`).join(',') + ',' +
  Array.from({ length: 14 }, (_, i) => `{n:${28 - i}}`).join(',') +
  '];'

function expectWidgetHtmlFailure(
  body: string,
  check: { detail?: RegExp; numbers?: string[]; noLeak?: string[] } = {},
) {
  const failures = planRepair(htmlFence(body), new Set())
  assert.equal(failures.length, 1, `expected 1 diagnostic, got ${JSON.stringify(failures.map(f => f.type))}`)
  const failure = failures[0]!
  assert.equal(failure.type, 'widget-html')
  assert.equal(typeof failure.fingerprint, 'string')
  assert.ok(failure.fingerprint.length > 0)
  assert.ok(Number.isInteger(failure.index) && failure.index >= 1)

  if (check.detail) {
    assert.match(failure.detail, check.detail)
  }
  for (const num of check.numbers ?? []) {
    assert.ok(failure.detail.includes(num), `detail should mention ${num}: ${failure.detail}`)
  }

  const correction = buildCorrection(failures)
  assert.ok(correction.length > 0)
  assert.ok(correction.includes('widget-html'), 'correction should mention widget-html')
  assert.ok(!/<script\b/i.test(correction), 'correction must not leak <script> markup')
  for (const secret of check.noLeak ?? []) {
    assert.ok(!correction.includes(secret), `buildCorrection leaked script/string fragment: ${secret}`)
  }
  return failures
}

test('widget-html 内 JS 语法错误产生 1 条诊断，correction 不泄露脚本与字符串', () => {
  const body = [
    '<main><p id="out">ready</p></main>',
    '<script>',
    'const MSG = "SECRET_SYNTAX_TOKEN_9d2f";',
    'function broken( {',
    '  document.getElementById("out").textContent = MSG;',
    '}',
    '</script>',
  ].join('\n')
  expectWidgetHtmlFailure(body, {
    noLeak: ['SECRET_SYNTAX_TOKEN_9d2f', 'function broken(', 'getElementById("out")'],
  })
})

test('常量数组 PINS[28 - row] 首轮取到第 length 项（undefined），函数内读 p.n 报错', () => {
  const body = [
    '<div id="grid"></div>',
    '<script>',
    PINS_DECL,
    'const TAG = "PINS_SECRET_TOKEN_41ab";',
    'function makeCell(p) { return p.n; }',
    'const out = [];',
    'for (let row = 0; row < 14; row++) {',
    '  out.push(makeCell(PINS[28 - row]));',
    '}',
    'console.log(TAG, out);',
    '</script>',
  ].join('\n')
  expectWidgetHtmlFailure(body, {
    detail: /下标|越界/,
    numbers: ['28'],
    noLeak: ['PINS_SECRET_TOKEN_41ab', 'PINS[28', 'makeCell(PINS', 'PINS_DECL'],
  })
})

test('for (i = 0; i <= array.length; i++) arr[i].name 越界访问第 length 项', () => {
  const body = [
    '<ul id="list"></ul>',
    '<script>',
    'const array = [{name:"alpha"},{name:"beta"},{name:"gamma"}];',
    'const SECRET = "LOOP_SECRET_TOKEN_77c1";',
    'const names = [];',
    'for (let i = 0; i <= array.length; i++) {',
    '  names.push(array[i].name);',
    '}',
    'document.getElementById("list").dataset.names = names.join(",") + SECRET;',
    '</script>',
  ].join('\n')
  expectWidgetHtmlFailure(body, {
    detail: /下标|越界/,
    numbers: ['3'],
    noLeak: ['LOOP_SECRET_TOKEN_77c1', 'array[i].name', 'alpha'],
  })
})

test('直接字面量 arr[2].x 越界产生 1 条诊断并带下标与越界说明', () => {
  const body = [
    '<p id="v"></p>',
    '<script>',
    'const arr = [{x:10},{x:20}];',
    'const LABEL = "LITERAL_SECRET_TOKEN_52e9";',
    'const val = arr[2].x;',
    'document.getElementById("v").textContent = LABEL + val;',
    '</script>',
  ].join('\n')
  expectWidgetHtmlFailure(body, {
    detail: /下标|越界/,
    numbers: ['2'],
    noLeak: ['LITERAL_SECRET_TOKEN_52e9', 'arr[2].x', 'const arr ='],
  })
})

test('合规的 14 + row 访问同一 PINS 列表不报诊断', () => {
  const body = [
    '<script>',
    PINS_DECL,
    'function makeCell(p) { return p.n; }',
    'const out = [];',
    'for (let row = 0; row < 14; row++) {',
    '  out.push(makeCell(PINS[14 + row]));',
    '}',
    '</script>',
  ].join('\n')
  assert.deepEqual(planRepair(htmlFence(body), new Set()), [])
})

test('扩容 push 后再按下标访问不报诊断', () => {
  const body = [
    '<script>',
    'const arr = [{x:1}];',
    'arr.push({x:2}, {x:3});',
    'const first = arr[2].x;',
    'const items = [{name:"a"}];',
    'for (let k = 0; k < 4; k++) items.push({name:"item" + k});',
    'for (let i = 0; i <= 4; i++) { const n = items[i].name; }',
    '</script>',
  ].join('\n')
  assert.deepEqual(planRepair(htmlFence(body), new Set()), [])
})

test('可选链与兜底（?. / ?? / 短路判断）不报越界诊断', () => {
  const body = [
    '<script>',
    PINS_DECL,
    'const arr = [{x:1}];',
    'const results = [];',
    'for (let row = 0; row < 14; row++) {',
    '  const p = PINS[28 - row];',
    '  results.push(p?.n ?? 0);',
    '}',
    'const v = arr[2]?.x ?? arr[0].x;',
    'const w = arr.length > 5 ? arr[5].name : "fallback";',
    '</script>',
  ].join('\n')
  assert.deepEqual(planRepair(htmlFence(body), new Set()), [])
})

test('字符串、模板字符串、JS 注释与 HTML 注释里外观相同的代码不报诊断', () => {
  const body = [
    '<!-- <script>const arr=[1]; arr[2].x; for (let i=0;i<=array.length;i++) array[i].name</script> -->',
    '<script>',
    PINS_DECL,
    'const s1 = "for (let i = 0; i <= array.length; i++) array[i].name";',
    "const s2 = 'const arr = [1]; arr[2].x';",
    'const tpl = `for (const row of [0]) makeCell(PINS[28 - row]);`;',
    '// for (let i = 0; i <= array.length; i++) arr[i].name',
    '/* const PINS2 = [1]; PINS2[28 - row].n; function broken( { */',
    'function makeCell(p) { return p && p.n; }',
    'const safe = [s1.length, s2.length, tpl.length, makeCell(PINS[0])];',
    '</script>',
  ].join('\n')
  assert.deepEqual(planRepair(htmlFence(body), new Set()), [])
})

test('普通 html 围栏里的坏 JS 与越界代码不参与 widget 预检', () => {
  const body = [
    '<script>',
    'function broken( {',
    'for (let i = 0; i <= array.length; i++) array[i].name;',
    '</script>',
  ].join('\n')
  const text = ['```html 示例', body, '```'].join('\n') + '\n\n```html\n<script>const a = ;</script>\n```'
  assert.deepEqual(planRepair(text, new Set()), [])
  assert.deepEqual(extractWidgetFences(text), [])
})

test('widget-html 内的 JSON script（application/json 等非 JS 类型）不被当作脚本检查', () => {
  const body = [
    '<script type="application/json">',
    '{"loop":"for (i=0;i<=array.length;i++) array[i].name","oob":"arr[2].x","arr":[1,2]}',
    '</script>',
    '<script type="application/ld+json">{ not valid js at all ; arr[99].x </script>',
    '<script>const ok = [{name:"a"}]; ok[0].name;</script>',
  ].join('\n')
  assert.deepEqual(planRepair(htmlFence(body), new Set()), [])
})

test('HTML、widget-html、widget-3d 与普通 widget 混合时 extractWidgetFences 只返回普通 widget', () => {
  const plain1 = '{"type":"card","title":"甲","body":"正文"}'
  const plain2 = '{"type":"card","title":"乙","body":"正文2"}'
  const text = [
    '前言',
    '```widget',
    plain1,
    '```',
    '```html',
    '<script>for(let i=0;i<=a.length;i++)a[i].x</script>',
    '```',
    '```widget-html 演示',
    '<script>const a=[1];a[2].x</script>',
    '```',
    '```widget-3d 三维',
    '{"preset":"cube"}',
    '```',
    '```widget 普通标题',
    plain2,
    '```',
    '```json',
    '{"type":"card"}',
    '```',
  ].join('\n')
  assert.deepEqual(extractWidgetFences(text), [plain1, plain2])
})

test('去重：同一失败指纹放入 corrected 后不再重复报诊断', () => {
  const body = [
    '<script>',
    'const arr = [{x:1},{x:2}];',
    'arr[2].x;',
    '</script>',
  ].join('\n')
  const text = ['正文', htmlFence(body), htmlFence(body)].join('\n\n')
  const first = planRepair(text, new Set())
  assert.ok(first.length >= 1)
  assert.ok(first.every(f => f.type === 'widget-html'))
  const corrected = new Set(first.map(f => f.fingerprint))
  assert.deepEqual(planRepair(text, corrected), [])
})

test('未调用的函数体内的越界代码不报诊断', () => {
  const body = [
    '<button id="go">运行</button>',
    '<script>',
    'const array = [{name:"a"},{name:"b"}];',
    'const arr = [{x:1},{x:2}];',
    'function neverCalled() {',
    '  return arr[2].x;',
    '}',
    'function alsoNeverCalled() {',
    '  const names = [];',
    '  for (let i = 0; i <= array.length; i++) names.push(array[i].name);',
    '  return names;',
    '}',
    'const PINS = [{n:1}];',
    'function maybeLater() { return PINS[28].n; }',
    '</script>',
  ].join('\n')
  assert.deepEqual(planRepair(htmlFence(body), new Set()), [])
})

test('只跟踪初始化时实际调用的脚本和分支，诊断同时提供取值和访问行号', () => {
  const bad = `<script>
  (() => {
    const data = [{n:1},{n:2}];
    function cell(d, side) {
      if (side === 'right') return d.n;
      return 0;
    }
    for (let i=0; i<1; i++) cell(data[2-i], "right");
  })()
  </script>`
  expectWidgetHtmlFailure(bad,{detail:/第 8 行.*下标 2.*第 5 行/})
  const good=bad.replace('"right"','"left"')
  assert.deepEqual(planRepair(htmlFence(good),new Set()),[])
  assert.deepEqual(planRepair(['````markdown',htmlFence(bad),'````'].join('\n'),new Set()),[])
})

test('能识别受作用域限定的查询函数和缺失 ID，不回传 ID、脚本、标题', () => {
  const page=`<main id="app"><output id="volts"></output></main>
  <script>
  (function() {
    const root=document.getElementById('app');
    const pick=id=>root.querySelector('#'+id);
    const extra=document.createElement('span');
    extra.innerHTML='<b>Hi</b>';
    root.appendChild(extra);
    function render() {
      pick('volts').setAttribute('aria-label','reading');
      pick('SECRET_MISSING').textContent='SECRET_TEXT';
    }
    render();
  })()
  </script>`
  expectWidgetHtmlFailure(page,{detail:/第 5 行.*ID.*第 11 行/,noLeak:['SECRET_MISSING','SECRET_TEXT']})
  assert.deepEqual(planRepair(htmlFence(page.replace('SECRET_MISSING','volts')),new Set()),[])
  for (const code of [
    "document.getElementById('missing').onclick=()=>{}",
    "const x = document.querySelector('#missing'); x.textContent='hi'",
  ]) expectWidgetHtmlFailure('<script>'+code+'</script>',{detail:/ID/, noLeak:['missing']})
  for (const code of [
    "const x=document.getElementById('x'); if(x) x.remove()",
    "document.getElementById('x')?.remove()",
    "const el=document.createElement('div'); el.id='new'; document.body.append(el);document.getElementById('new').remove()",
    "document.body.innerHTML='<div id=x></div>';document.getElementById('x').remove()",
    "const el=document.createElement('div');el.setAttribute('id','a');document.body.append(el);document.getElementById('a').remove()",
    "function start(){const x=document.querySelector('#x');if(!x)return; x.remove()} start()",
    "const a=[1,2]; for(let i=0;i<=a.length;i++){if(i>=a.length)break; a[i].toString()}",
    "const a=[1,2]; const b=a; b[2]=4; a[2].toString()",
    "const a=[1,2]; if(true){const a=[1,2,3];a[2].toString()}",
    "const a=[1,2]; try { a[2].toString() } catch {}",
    "const word='a';function deferred(){return document.querySelector('#x').value}",
  ]) assert.deepEqual(planRepair(htmlFence('<script>'+code+'</script>'),new Set()),[],code)
})

test('脚本预检跳过静态模板、外部脚本、被截断的围栏，尊重模块和 3D 语义', () => {
  for (const sample of [
    '<template><script>const y=;</script></template>',
    '<script src="not-loaded.js">const invalid=</script>',
    '<script nomodule>const invalid=</script>',
    '<script type="module">export const x = 42;</script>',
    '<script>function f(){f()} f()</script>',
    '<script>for(;;){}</script>',
    '<script>'+ 'a'.repeat(128001) + ' = ;</script>'
  ]) assert.deepEqual(planRepair(htmlFence(sample),new Set()),[])
  assert.deepEqual(planRepair('```widget-html\n<script>const x=;</script>',new Set()),[])
  const three=htmlFence('<script>const x=;</script>').replace('widget-html','widget-3d')
  const errors=planRepair(three,new Set())
  assert.equal(errors.length,1)
  assert.equal(errors[0]?.type,'widget-3d')
  assert.doesNotMatch(buildCorrection(errors),/preset|<script>/)
  assert.deepEqual(planRepair(three.replace('const x=;', 'if (!window.ok) return; DSH3D.show({});'),new Set()),[])
})

test('初次绘制前集合尚未赋值，或尚未采样却提前格式化',()=>{
  const assembly=`<script>
    if (new Map().size !== 0) throw Error('data');
    let allEdges;
    function init(){allEdges=[1,2]}
    for (const e of allEdges) draw(e);
    init();
  </script>`
  expectWidgetHtmlFailure(assembly,{detail:/第 5 行.*遍历.*undefined.*第 3 行/,noLeak:['allEdges','draw(e)']})
  const sampling=`<script>
    const S={locked:null,sample:null};
    function paint(){
      if(S.locked!==null) S.locked.toFixed(1)
      const notes=['idle',S.sample.toFixed(2)];
    }
    document.onclick=()=>{S.sample=2;paint()};
    paint()
  </script>`
  expectWidgetHtmlFailure(sampling,{detail:/第 5 行.*null.*第 2 行/,noLeak:['S.sample','toFixed']})
  for (const js of [
    'let items; for (const x of items) {}',
    'let v=null;function init(v){v=1}if(window.go)init();v.x',
    'const s={v:null}; const x=s["v"];x.toFixed(1)',
    'let data; function show(){return data.length} show()',
  ]) expectWidgetHtmlFailure('<script>'+js+'</script>',{detail:/null|undefined/})
})

test('不把模板、守卫、赋值、未知分支或闭包初始化误诊为缺失',()=>{
  const template='<template id="t"><b id="ready"></b><script>const a=;</script></template>'+
    '<script>document.body.appendChild(document.getElementById("t").content.cloneNode(true));document.getElementById("ready").textContent="ok"</script>'
  assert.deepEqual(planRepair(htmlFence(template),new Set()),[])
  for (const js of [
    'let a;function init(){a=[]} init();for(const x of a){}',
    'let a;function init(){if(window.stop)return;a=[]}init();for(const x of a){}',
    'let a;if(isReady())a=[];for(const x of a){}',
    'let a; [0].forEach(()=>a=[]);for(const x of a){}',
    'let a;({a}=getData());for(const x of a){}',
    'let x=null;const o={init(){x={y:0}}};o.init();x.y',
    'const o={x:null,init(){this.x=0}};o.init();o.x.toFixed(2)',
    'const S={v:null}; const p=S; p.v=2; S.v.toFixed(2)',
    'const S={v:null};Object.assign(S,{v:5});S.v.toFixed(2)',
    'const S={v:null};S.v ??= 2; S.v.toFixed(2)',
    'const S={v:null};if(S.v!=null) S.v.toFixed(2)',
    'const S={v:null}; S.v==null?"—":S.v.toFixed(2)',
    'const S={v:null}; S.v?.toFixed(2)',
    'const S={v:null}; (S.v??2).toFixed(2)',
    'const S={v:null,...config};S.v.toFixed(2)',
    'let x;document.onclick=()=>x.length',
    'let x=null;try{x=[]}catch{};for(const k of x){}',
  ]) assert.deepEqual(planRepair(htmlFence('<script>'+js+'</script>'),new Set()),[],js)
})

test('三种围栏共用边界、扫描和修正消息预算',()=>{
  const wrap=(s:string,lang='widget')=>['~~~'+lang,s,'~~~'].join('\n')
  for (const lang of ['widget','widget-3d','widget-html']) {
    const text=wrap(lang==='widget-html'?'<script>const a=;</script>':'{',lang)
    assert.deepEqual(planRepair(text.slice(0,-3),new Set()),[])
    assert.deepEqual(planRepair(text.replace(/^/gm,'    '),new Set()),[])
    assert.deepEqual(planRepair(text.replace(/~~~$/,'    ~~~'),new Set()),[])
    assert.equal(planRepair(text.replace(/^/gm,'   '),new Set()).length,1)
  }
  assert.deepEqual(planRepair(wrap('a'.repeat(128001)),new Set()),[])
  assert.match(planRepair(wrap('a'.repeat(8001)),new Set())[0]!.detail,/8000/)
  assert.deepEqual(planRepair(' '.repeat(512001)+wrap('!'),new Set()),[])
  const a=wrap('a'.repeat(127999)), b=wrap('b'.repeat(127999))
  assert.equal(planRepair([a,b,htmlFence('<script>const x=;</script>')].join('\n'),new Set()).length,2)
  const many=Array.from({length:120},(_,i)=>wrap(JSON.stringify({type:'UNTRUSTED_'+i+'x'.repeat(1800)}))).join('\n')
  const failures=planRepair(many,new Set())
  assert.equal(extractWidgetFences(many).length,64)
  assert.equal(failures.length,10)
  assert.ok(buildCorrection(failures).length<5500)
  assert.doesNotMatch(buildCorrection(failures),/UNTRUSTED|excerpt=/)
})

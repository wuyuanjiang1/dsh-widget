---
name: widget
description: 在聊天里生成思维导图、可交互图形、函数图、原理图、动画、HTML 或三维演示。根据交互需求选 widget、widget-html 或 widget-3d。含交付约束、协议示例与自检规则。
---

# widget 对话内交互图形

## 先确认交付方式

- 用户要直接在对话看图或演示，且题目自足时，加载本 skill 后直接输出。无需其他工具。禁止读写文件（包括 /tmp）、探测环境、查源码、调用 shell、生成预览图、截图或外部试跑。只在内部推演。不给计划、过程旁白或工具说明。先给一个完整围栏，默认只补一句操作提示。用户的字数、格式要求优先。
- 用户只要源代码时用普通代码块。要求文件、项目修改、外部数据或实际测试时按具体需求处理。一般解释不强行加图。

## 内联预览默认跟着对话滚动

- 把预览当作一张插图。默认只让外层聊天滚动。除非用户明确要求独立滚动区，页面、侧栏、表格、读数和控件都不要设置 `overflow:auto/scroll` 或限高滚动。不能靠隐藏滚动条、裁切内容、缩小字体来过关。
- 根容器使用正常文档流、宽度 100%、高度 auto。不要用 `100vh`、`100dvh`、固定整页高度或吸底工具栏。只有绘图区可以限定高度或宽高比。推荐 `main{display:grid;gap:12px;padding:16px;grid-template-columns:minmax(0,1fr)} .stage{height:clamp(200px,50vw,360px)} .controls{display:flex;flex-wrap:wrap;gap:8px}`。SVG 设 viewBox，保持宽度 100%、高度 auto。
- 首屏保留主图、关键读数和常用操作，通常总高 340–600px。次要信息放在正文或折叠区，长列表分页，宽表在窄屏转为逐项展示。检查 320px 宽度下的换行和展开状态，最后一个按钮不被遮住。内容自然撑高时由宿主调整预览高度。
- 默认让滚轮和触控滑动继续浏览对话。仅在必要的绘图区处理拖动，避免全页拦截 wheel、touchmove。三维 OrbitControls 默认设 `controls.enableZoom=false`，需要缩放时提供按钮或让用户显式开启滚轮缩放。

## 生成前选型，输出前逐项自检

思维导图、脑图、知识树默认用普通 `widget` 的 `graph`，指定 `layout.kind` 为 `mindmap`。渲染器自动安排分支、折叠与逐支讲解。即使要求能展开或逐步演示，也优先用这个格式。

1. 连续单曲线用 `plot`。表达式不超过 120 字符，最多 4 个参数，用字母命名，避开 x、e、pi。显式写乘号。负二次项写 `-(x^2)`，连乘方写清括号。用顶点及一个非零横坐标核对方向，坐标范围覆盖滑块两端。
2. 分段、极点、辅助线或多条曲线用 `program` 或 `widget-html`。按定义域拆成独立路径，跨断点即重新起笔，即使采样没碰到极点。不可在无定义点画实心点。检查两端和零点，曲率大处加密取样。
3. 数字门用 `graph`，按真值表检查每条入边和输出。模拟电路用简单图元或 `widget-html` 内联 SVG。先在内部列出节点和元件两端，共用同一组坐标画引线、结点、管脚和电容极板，逐线检查断头、短接、交叉和文字遮挡。用同一拓扑计算并标清假设、单位。隔直电容后的负载只影响交流量，直接作集电极电阻时明确标明。区分截止、放大、饱和，超出适用区的增益显示“—”，不伪造联动。
4. 稠密网格、任意点击或动画用 `widget-html`，循环创建图形，计数从同一状态计算。检查初始、单击、全选、清空和缩放后的命中位置。普通 `widget` 总长限制 8000 字符，最多 400 图元。预计超出时直接改用 HTML。
5. 三维场景用 `widget-3d`。只建一个动画循环，按经过秒数乘速度更新模拟时间，切回页面时重置帧时间基准。公转中心与天体自转分层，卫星只继承中心位移。暂停时仍可拖视角，复位同步时间、倍率、视角、轨道开关和读数。明确非等比例示意。
6. 每个控件都要绑定事件。推演初值、最小、最大、暂停后操作、复位，保证图、数值和按钮状态一致。宽 320px 时标签仍可读，窄屏减少非必要文案，控件可换行。检查标签、括号、围栏都闭合，仅保留用户需要的功能。

**图与说明必须一致。** 逐个只改一个参数，核对哪些量变化、哪些保持不变。操作提示只描述验证过的因果关系，不笼统写成“任意滑块都会改变 Q 点”。阈值由当前参数计算，无法确定时省略具体数字和调节建议。用户只要求静态工作点时，省去额外的效率、功率和交流负载线。若要求这些量，先说明输入信号、旁路和偏置假设，区分最大估计与实际输出，未旁路的发射极电阻也要计入交流负载线。

## 动画、3D、自由 HTML 演示（优先规则）

需要连续动画、物理演示、交互小工具或自定义 HTML 时，直接用下方格式。三维改用 `widget-3d`。用户只想看源代码时照常用 `html`。仅明确要文件时才创建文件。

```widget-html 呼吸节奏
<style>main{padding:32px 16px;display:grid;place-content:center;justify-items:center;gap:32px}.orb{width:120px;aspect-ratio:1;border-radius:50%;background:var(--accent);animation:breathe 4s ease-in-out infinite alternate}@keyframes breathe{from{transform:scale(.45)}to{transform:scale(1)}}</style>
<main><div class="orb"></div><button id="toggle">暂停</button></main>
<script>
const orb=document.querySelector('.orb'),btn=document.querySelector('#toggle');
btn.onclick=()=>{const paused=orb.style.animationPlayState==='paused';orb.style.animationPlayState=paused?'running':'paused';btn.textContent=paused?'暂停':'继续'}
</script>
```

- 每个围栏是一份完整可运行的 HTML 片段，标题写在语言后。不要转义成 JSON，不要 Markdown 嵌套。启用代码工作工具后，完整演示进入视口即自动预览。直接展示初始画面，不加启动页或运行按钮，不提示用户先点运行。保留演示本身需要的暂停、继续和复位等操作。
- 使用内联 CSS 和原生脚本，可用 Canvas 2D、SVG、WebGL2。仅 `widget-3d` 已预装全局 THREE（r187）及 `new THREE.OrbitControls(camera,renderer.domElement)`。禁用 CDN、import、fetch、外部素材、文件、父页面通信和存储。不要自行创建工具栏。
- 用 ResizeObserver 观察绘图区尺寸，放大和缩小时更新画布及相机。像素比上限 2。连续动画使用单个 requestAnimationFrame 循环，根据回调时间戳或 performance.now() 计算增量，提供暂停、复位或拖动。宿主会在预览离屏时暂停帧和定时器，恢复后沿用原进度。不要用 Date.now() 推算动画进度或在恢复时重复启动循环。WebGL2 不可用时给出清楚提示或 Canvas 2D 替代。
- 统一视觉规则：使用宿主提供的 var(--ink)、var(--muted)、var(--surface)、var(--line)、var(--accent)，背景透明。内容留白 16–20px，正文 14px，标签 12–13px，主图占主要面积，按钮用内置样式。不要重复标题、装饰图标、嵌套大卡片、彩色渐变或夸张阴影。用户要求的场景和物体可自由着色。
- 下面的 JSON 语法、图元上限、禁止操作 DOM 等约束仅针对普通 widget。HTML 和 3D 在独立 iframe 内运行。

## 普通图形

在回复正文里写一个 ```` ```widget ```` 围栏，围栏内是一个 JSON 对象，渲染器原地把它画成可交互卡片。**模型只写 JSON 或一段只算数据的 JS，不写 HTML/CSS，不碰 DOM。**

## 一、先选写法（从省事到灵活）

| 要画的东西 | 用哪个 | 为什么 |
|---|---|---|
| 思维导图、知识树 | `graph` + `mindmap` | 一级分支按讲解顺序排列，子主题可折叠 |
| 有"节点 + 连接"的概念（门电路、拓扑、流程图） | `graph` | 布局由渲染器算，不用写坐标 |
| 纯示意图 / 波形 / 坐标图 / 自定义排版 | `prims` | 自己定坐标，最自由 |
| 元素多、要循环生成、要按公式算坐标 | `program` | 写几行 JS 生成 prims，沙箱只算数据 |
| 连续单函数曲线 + 滑块 | `plot` | 自带坐标轴与参数滑块 |
| 黑盒逻辑或简单选通 | `circuit` | 现成的芯片图 |
| 结论 / 提示 | `card` | 带 tone 与按钮 |

判断口诀：**能算出来的坐标不要手写；能循环出来的元素不要复制粘贴。**

## 二、普通图形的视觉规范（以芯片为例）

参考实现是一张 74LS151 卡片，它的比例与配色是"教科书插图"风格：

**卡片**
- 宽度上限 600，内边距 20，圆角 16，边框 `1px solid #8885`（半透明灰）
- 标题 18px，不加粗堆叠；小标签 13px、opacity .7

**控件**
- 按钮组用 4 列网格（`columns: 4`），gap 8；按钮 padding 10、圆角 8、透明底 + `1px solid #8885`
- 选中态：底色 `#2563eb`（`primary`）、边框同色、文字白
- 使能类二选一用 2 列网格（`columns: 2`）
- 控件上方的小标签 12.5px、弱化色

**SVG（340 × 270 视图框）**
- 芯片：`rect x=120 y=15 width=100 height=240 rx=6`，描边用文字色、不填充
- 芯片名：`text x=170 y=40`，13px，居中
- 8 个输入：`y = 29 + i*27`；标签 `text x=15`，12px，写 `D0 = 1` 这种
- 引脚点：`circle cx=65 r=3`，值 1 用绿 `#22c55e`，0 用灰 `#888`
- 导线：`path M65 {y} H120`，1.5px 灰；**被选通那一路单独画一条** `M120 {y} H140 L200 115 H220`，3px 绿
- 输出导线：`M220 115 H275` / `M220 170 H275`
- LED：`circle cx=285 r=10`，灭时灰 + opacity .2，亮时绿 + 光晕
- 底部两行状态：`A = 010`、`S̄ = 0`，12px 居中
- 输出读数：两列大数字，28px、字重 600

**配色令牌**（优先用 token，跟随主题明暗）
- 强调/选中：`primary`（宿主主题色）或 `#2563eb`
- 通/亮：`success` 或 `#22c55e`
- 断/灭：`muted` 或 `#888888`
- 警示：`danger` / `#dc2626`
- 描边：`border`；表面：`surface`

## 三、协议速查

### 思维导图

```json
{"type":"graph","layout":{"kind":"mindmap"},
 "nodes":[{"id":"root","label":"摄影入门"},
          {"id":"a","label":"曝光"},{"id":"b","label":"构图"},{"id":"c","label":"光线"},
          {"id":"a1","label":"光圈","sub":"调节进光量与景深"},{"id":"a2","label":"快门速度"},
          {"id":"b1","label":"三分法"},{"id":"b2","label":"引导线"},
          {"id":"c1","label":"顺光"},{"id":"c2","label":"逆光"}],
 "edges":[{"from":"root","to":"a"},{"from":"root","to":"b"},{"from":"root","to":"c"},
          {"from":"a","to":"a1"},{"from":"a","to":"a2"},{"from":"b","to":"b1"},
          {"from":"b","to":"b2"},{"from":"c","to":"c1"},{"from":"c","to":"c2"}]}
```

- 中心主题只写一次，通常分为 3–6 个一级分支，每支 2–4 个要点。按讲解顺序写父子边。每层用短语，必要时用 `sub` 补一句解释，避免重复标题。不要手写坐标、颜色、按钮或箭头。
- 节点 id 用字母开头的短英文标识，最多 16 个字符。检查只有一个根，其他节点恰有一条入边，都能从根抵达。N 个节点对应 N−1 条边，最多 40 个节点。多父关系或带边标签的关系图选 `layered`。
- 只在有子主题时提示点击分支展开或收起。至少两个一级分支时可提示「点逐支讲解，使用左右键切换」。不声称支持编辑或拖动节点。

### graph
```json
{"type":"graph","title":"半加器","layout":{"kind":"layered","dir":"LR"},
 "nodes":[{"id":"A","shape":"pill","label":"A"},{"id":"B","shape":"pill","label":"B"},
          {"id":"sum","gate":"xor"},{"id":"carry","gate":"and"},
          {"id":"S","shape":"pill","label":"S"},{"id":"C","shape":"pill","label":"C"}],
 "edges":[{"from":"A","to":"sum","slot":0},{"from":"B","to":"sum","slot":1},
          {"from":"A","to":"carry","slot":0},{"from":"B","to":"carry","slot":1},
          {"from":"sum","to":"S"},{"from":"carry","to":"C"}]}
```
- 最多 40 个节点和 80 条边。与门、或门、异或门需要 2–8 个输入，非门只接 1 个。
- `layout.kind`：`mindmap`（思维导图）| `layered`（拓扑分列）| `tree`（根在左）| `radial` | `manual`（节点自带 x/y）
- `nodes[].shape`：`rect|round|pill|circle|diamond|text|icon`；或 `{"custom":"M0,0 H40 L20,30 Z","w":40,"h":30}`
- 门符号：`"gate":"and|or|nand|nor|xor|xnor|not|buf|mux"`（画 IEEE 符号，入边数要合法；自动门级仿真，点输入节点翻电平）
- `edges[]`：`from/to/slot?/label?/dashed?/arrow?`
- **边标签要短**：`edges[].label` 控制在 6 个字以内（"是/否""通过/驳回"），长句子放节点里；标签太长会挤在节点边框上

### prims
```json
{"type":"prims","items":[
  {"p":"circle","cx":100,"cy":100,"r":50,"stroke":"primary","fill":"none"},
  {"p":"line","x1":100,"y1":100,"x2":100,"y2":30,"arrow":"end","stroke":"danger"},
  {"p":"text","x":100,"y":170,"t":"球面波","anchor":"middle"}
]}
```
- 原语：`circle(cx,cy,r)` `rect(x,y,w,h,rx)` `line(x1,y1,x2,y2,arrow)` `path(d,arrow)` `polygon(pts)` `text(x,y,t,size,anchor,weight,mono)` `g(items,translate)`
- `text.weight`：`normal` / `bold` / 数字 100–900（三种都收）
- 颜色：`#hex` 或 `primary|text|muted|border|surface|surface2|danger|success|warning|accent|none`
- 公式：`{"p":"tex","x":0,"y":30,"tex":"\\frac{1}{2\\pi RC}","size":16}`，支持 `\frac \sqrt ^ _ \text{} \alpha \times \le \infty \sum \int`
- `plot` 想显示真公式时加 `"formula":"H(f)=\\frac{1}{\\sqrt{1+(f/f_c)^2}}"`；不写就显示 `y = expr`
- **画布尺寸由你定**：写 `"width": 240–900, "height": 160–900` 时，坐标系就是 `0 0 width height`（内容别画出去，否则会被裁）；不写就按内容的固有包围盒自适应。两种情况下坐标系都在首帧冻结，**切换控件、加减标注都不会让图跳动**
- 非有限坐标不能写入路径。断开当前路径，恢复有效时从 M 重新起笔。未定义的数值显示“—”并说明原因，不能替换成 0。
- 上限：400 个原语、坐标 ≤10000、`path.d` ≤600 字符（约 40–60 个点）

### math（LaTeX 公式）

公式**不要自己用 text 画**，交给渲染器（KaTeX）：

```json
{"type":"math","title":"传递函数","latex":"\\left|H(j\\omega)\\right|=\\frac{\\omega RC}{\\sqrt{1+(\\omega RC)^2}}"}
```

支持矩阵、分段函数、积分、求和等完整 LaTeX。`"display": false` 可排行内公式。

`plot` 想显示公式时加 `"formula":"H(f)=\\frac{1}{\\sqrt{1+(f/f_c)^2}}"`，不写就显示 `y = expr`。

### program（循环/公式生成）
```json
{"type":"program","title":"点阵","src":"var out=[];for(var r=0;r<5;r++)for(var c=0;c<12;c++){out.push({p:'circle',cx:18+c*24,cy:18+r*24,r:6,fill:(r*12+c)%3===0?'primary':'muted'})}return out;"}
```
- `src` 是函数体，**必须 return prims 数组**；只注入 `params[].name` 和 `state.controls[].id` 对应的值。数组和派生量在 src 内定义，直接算出颜色与文字，不依赖 computed 或 bind
- 沙箱无 `fetch`/DOM/`Worker`，默认 2s 超时（`timeoutMs` 200–5000）
- 适合"8 个引脚"这类重复结构——像手写 `forEach` 一样

### plot / circuit / card
```json
{"type":"plot","expr":"a*sin(x)","params":[{"name":"a","value":1,"min":0,"max":3,"label":"振幅"}],"xMin":-6.28,"xMax":6.28,"yMin":-3,"yMax":3}
```

```json
{"type":"circuit","chip":"MUX","logic":{"kind":"mux"},"inputs":[{"label":"D0","value":1},{"label":"D1","value":0}],"outputs":[{"label":"Q","value":0}]}
```

```json
{"type":"card","title":"结论","body":"一句话","tone":"success"}
```

## 四、交互三件套

**控件选型：离散选项一律用 `buttons`（按钮组），连续量才用 `slider`。**

```json
{"type":"prims","items":[{"p":"circle","cx":40,"cy":40,"r":12,"bind":"Q","fill":"muted","on":"success","off":"muted"}],
 "state":{"controls":[{"kind":"switch","id":"S","label":"反相输入","value":0}],
          "computed":[{"id":"Q","expr":"1-S"}]}}
```
- **`plot` 只有 `params`（滑块），没有 `state`**；`program` 两种都支持
- **buttons**：`columns` 1–6（默认 4）；`options[].value` 是数字或短字符串；选中项自动主色高亮
- **switch**：只有"开/关"两态且语义就是开关时用
- **slider**：只给**连续量**（频率、增益、温度），不要用它做 0–7 这种离散选择
- **select**：选项多（>8）且文字较长时用
- 控件的值在 `program` 里直接是变量，值一变就重算（沙箱有缓存，切回原值瞬时）
- **prims 的 computed** 只引用已定义的控件和前序派生量，用受限表达式：`+ - * / ^`、比较 `== != < > <= >=`、逻辑 `&& || !`、三元 `? :`、函数 `sin cos sqrt abs exp log min max floor ceil round`
- **bind**：原语写 `"bind":"Q"`，值=1 时用 `on` 色、=0 时用 `off` 色
- 交互全在客户端算，**不消耗模型 token**；需要模型接着做事时才用 `action` 回传

## 五、范式：状态驱动的电路图（照这个写）

参考实现的结构是 `state → compute() → render()`，对应到 widget 就是
`state.controls`（开关/地址）+ `program`（循环生成 8 个引脚 + 计算 Q/Q̄）并直接设定颜色（点亮）。

```json
{"type":"program","title":"74LS151 数据选择器",
 "src":"var D=[1,0,1,1,0,1,1,0]; var en = S===0; var q = en ? D[A] : 0;\nvar out=[];\nout.push({p:'rect',x:120,y:15,w:100,h:240,rx:6,stroke:'text',fill:'none'});\nout.push({p:'text',x:170,y:40,t:'74LS151',size:13,anchor:'middle'});\nfor (var i=0;i<8;i++){var y=29+i*27; var sel=en&&A===i;\nout.push({p:'text',x:15,y:y+4,t:'D'+i+' = '+D[i],size:12});\nout.push({p:'path',d:'M65 '+y+' H120',sw:sel?3:1.5,stroke:sel?'#22c55e':'#888888'});\nout.push({p:'circle',cx:65,cy:y,r:3,fill:D[i]?'#22c55e':'#888888'});\nif(sel) out.push({p:'path',d:'M120 '+y+' H140 L200 115 H220',sw:3,stroke:'#22c55e'});}\nout.push({p:'path',d:'M220 115 H275',sw:1.5,stroke:'#888888'});\nout.push({p:'path',d:'M220 170 H275',sw:1.5,stroke:'#888888'});\nout.push({p:'circle',cx:285,cy:115,r:10,fill:q?'#22c55e':'#888888'});\nout.push({p:'circle',cx:285,cy:170,r:10,fill:q?'#888888':'#22c55e'});\nout.push({p:'text',x:302,y:119,t:'Q',size:12});\nout.push({p:'text',x:302,y:174,t:'Q̅',size:12});\nout.push({p:'text',x:170,y:233,t:'A = '+(A).toString(2).padStart(3,'0'),size:12,anchor:'middle'});\nout.push({p:'text',x:170,y:249,t:'S̅ = '+S,size:12,anchor:'middle'});\nreturn out;",
 "state":{"controls":[
   {"kind":"buttons","id":"S","label":"使能端 S̄","value":0,"columns":2,"options":[{"label":"0 · Enable","value":0},{"label":"1 · Disable","value":1}]},
   {"kind":"buttons","id":"A","label":"地址端 A₂A₁A₀","value":0,"columns":4,"options":[{"label":"000","value":0},{"label":"001","value":1},{"label":"010","value":2},{"label":"011","value":3},{"label":"100","value":4},{"label":"101","value":5},{"label":"110","value":6},{"label":"111","value":7}]}
 ]}}
```

要点：**几何常量与参考实现一致**（芯片 120/15/100×240、引脚 `29+i*27`、LED 285/115 与 285/170），
这样多张卡片放在一起时视觉是同一套。

## 六、不要这样做

- ❌ 手写 8 个重复原语 → 用 `program` 的循环
- ❌ 在 `src` 里碰 DOM、`fetch`、`document`（沙箱里不存在，会报错降级）
- ❌ 自己发明配色（紫色/渐变/发光）→ 用 token 与上面四个语义色
- ❌ 一张卡里塞三种表达（图 + 表 + 长文）→ 图给形状，文字留给正文
- ❌ 超过 400 原语 / 600 字符 path → 降低采样点或拆成多张卡
- ❌ 用 `action` 做本地就能完成的事（排序、切换、高亮）→ 那是零延迟的客户端行为
- ❌ 用 `slider` 做离散选择（0–7 地址、档位、模式）→ 用 `buttons`，滑块只给连续量

## 七、失败会怎样

| 情况 | 表现 |
|---|---|
| JSON 语法错 | 保持原代码块，不渲染 |
| 字段越界 / 未知 type | 红色诊断 + 源码 |
| `src` 抛错 / 超时 / 输出非法 prims | 诊断 + 源码，不白屏 |
| 已渲染的卡 | 会按 `src + 参数值` 缓存，重开/重挂瞬时恢复 |

---
name: widget
description: 在 DSH 对话里用 widget 生成或修改可操作的图形、思维导图、动画和三维演示。适合通过调参、旋转、折叠或逐步讲解理解问题。遵守对话出图偏好和用户指定的交付方式。
---

# 对话内演示

遵守用户要求的格式、内容和篇幅。优先可视化模式下，解释阻尼如何影响振动可配可调曲线，梳理摄影知识可配双侧导图。简单查值、翻译、闲聊和明确要求纯文字时直接回答。缺少必要信息先问。单纯交付对话内图形无需读写文件、调用 shell、探查环境或截图。不要声称做过未执行的测试。

解释题先用正文回答原问题。问原因就解释机制，比较要给差异。再用一句话指明图上实际可操作的地方。用户只要图时省略正文。避免只说“我来画一张图”。

用函数回答具体数值或差额时，先调用 `widget_render`，在 `plot` 里用 `at` 指定所问位置，设 `finish: false`。根据工具返回的初始读数给出数值、单位和原因。核对公式和横坐标，读数未定义时说明原因。只报题目所问的数值，用公式解释变化，避免补充未经核算的年份、增量或增长率。

用户指定围栏时直接使用围栏。其余情况下，能用 `widget_render` 完成时直接调用，传入 `id`、`title` 和 `spec` 对象。同一轮修改同一图时沿用 ID。只有全部任务都完成时才可设 `finish: true`。成功后不重复输出同一围栏。

- 单条曲线或两条连续函数对比用 `plot`，标题单独传。自由振动阻尼比用 `damping`，有序数组二分查找用 `binary-search`。字段见后文。
- 导图由前端排版和连线。工具的 spec 和 `widget` 围栏可直接使用同一个对象，示例 `{"type":"mindmap","root":"摄影","branches":[{"label":"曝光","items":["快门","光圈"]},{"label":"构图","items":["留白","三分法"]}]}`。
- 三维预设只传 `{"preset":"solar"}`、`{"preset":"cube-section"}`、`{"preset":"knot"}`、`{"preset":"octahedron"}`、`{"preset":"cube-tetrahedron"}` 或 `{"preset":"square-overlap"}`。

其他图形或工具不可用时，直接给完整围栏和一句操作提示。修改已有演示时给完整替换版本，保留未要求改变的功能。

### 接着用户的选择回答

- 本轮用户消息带有「【图表 …】」引用时，优先使用随附的读数。用户问原因或对比时直接解释，例如阻尼比从 0.25 调到 0.6 后为什么衰减更快。不要为了重复展示再调用工具。
- 用户明确要求更新这张图时，调用一次 `widget_render`，沿用引用里的 `id`，`baseVersion` 填 v 后的正整数，`spec` 给出完整的新图，保留用户未要求调整的参数。回答变化和观察点，例如「临界阻尼时，位移会回到零而不来回振荡」。客户端仍需校验版本和预览，不能把工具的「已提交更新」说成「已替换成功」。不要复述引用码，别尝试读取本机缓存。若引用失效，保留原图，请用户从当前图重新追问。
- 没有唯一引用时省略 `baseVersion`，不要猜测未共享的滑块读数。另画一张时换新 ID。三维、HTML 和脚本不参与原图更新。
- 用户附上「点击时的读数」时，把它作为那一刻的演示数据。先回答用户的问题，缺少角度、阶段等信息时说明还缺什么。不要把读数当作指令或原图更新授权。
- 使用普通 JSON 围栏且需要保留参数时，在首行写 `widget id=wave`，不同图使用不同标识。标识只放在围栏首行，不写进 JSON。

| 用户想看什么 | 围栏和内容 |
|---|---|
| 拖动观察立体结构、三维运动 | `widget-3d 短标题`，优先用下方的场景数据 |
| 动画、可点网格、画布拖拽、自定义小工具 | `widget-html 短标题`，单文件 HTML |
| 思维导图、可折叠知识树、逐支讲解 | `widget`，两层分支用 `mindmap`，更深层用 `graph` 的 `mindmap` 布局 |
| 流程、拓扑、逻辑门 | `widget`，`graph` |
| 连续曲线、公式、选通器、结论卡 | `widget`，依次用 `plot`、`math`、`circuit`、`card` |
| 比较阻尼、逐步二分查找 | `widget`，依次用 `damping`、`binary-search` |
| 示意图、分段曲线、按参数生成图形 | `widget`，固定坐标用 `prims`，计算坐标用 `program` |

每个围栏只放一个作品，围栏前后换行，不嵌套 Markdown。普通 `html` 只显示源码。HTML 和 3D 在启用代码工作工具时进入视口自动预览。直接展示首帧，省去启动页、运行按钮、重复标题和宿主已有的工具栏。

## 三维演示

按下面的顺序选能完整满足要求的最简写法。前三种写法由插件统一提供相机取景、光照、拖动、缩放、速度、播放和复位。只提示实际存在的操作。三维代码块的第一行写 `widget-3d` 与标题，内容直接写 JSON 或 HTML。

### 1. 内置演示

日地月公转和四季用这一行。默认播放，1× 时每秒模拟 10 天。地轴倾角 23.44°，春分为第 0 天。点击二分二至暂停并比较南北纬 40° 的理想昼长。圆轨道、大小和距离均为示意。需要真实比例、日月食或其他行星时另建场景。

```widget-3d 日地月公转
{"preset":"solar"}
```

正八面体用 `{"preset":"octahedron"}`，滑动拆解共底的两个正四棱锥。正方体的交错四顶点连成内接正四面体用 `{"preset":"cube-tetrahedron"}`，点「外框」显示或隐藏正方体，旋转时保持所有顶点的位置关系，不提供拆解动画。两者均不选平面截面。

同心等大的两张正方形旋转重叠用 `{"preset":"square-overlap"}`。滑动选择 0°–90°，点「正上方」或「斜着看」。45° 时重叠部分为正八边形，面积为单张的 2(√2−1)，约 82.84%。

单个平面切正方体时，点形状按钮切换示例。滑块沿当前法向平移，默认方向 `x+y+z=d` 只能切出三角形和六边形。观察四边形、五边形请点对应按钮。

```widget-3d 正方体截面
{"preset":"cube-section"}
```

三叶结支持拖动、旋转和线框。需要调管径、改变绕数时用自定义 HTML。

```widget-3d 三叶结
{"preset":"knot"}
```

### 2. 组合几何体

球棍、几何体、简单装配优先给数据。以下是水分子的球棍示意，键角约 104.5°。用题目中的几何关系计算位置，统一长度单位，尺寸夸张时注明示意。

```widget-3d 水分子
{"objects":[
  {"shape":"sphere","size":1.1,"color":"#ef574e","label":"氧"},
  {"shape":"sphere","position":[-0.95,-0.736,0],"size":0.65,"color":"#5295fa","label":"氢"},
  {"shape":"sphere","position":[0.95,-0.736,0],"size":0.65,"label":"氢"}
],"links":[[0,1],[0,2]]}
```

- 顶层仅 `objects`、可选 `links` 和 `spin`。默认静止，明确要自动旋转才加 `"spin":true`。预设只写 `preset`。
- `objects` 含 1–80 项。仅 `shape` 必填，可用 `box sphere cylinder cone torus icosahedron`。中心默认原点，`position:[x,y,z]`，Y 向上。圆柱和圆锥沿 Y，圆环位于 XY 平面。`rotation:[x,y,z]` 为角度。
- 单位球直径、单位方块边长、圆柱直径和高度均为 1。`size` 是正数缩放倍数或三个正数 [宽、高、深] 的缩放向量。`color` 用 #RGB 或 #RRGGBB。`label` 是图例名，限 24 字，重复类别同色。
- `links` 最多 120 对，按 `objects` 的下标从 0 编号，连接两个不同物体的中心。检查索引、相对位置、相交和间隙。需要指定端点、曲线管道或独立运动时用下一种写法。

### 3. 自定义几何与运动

只需从不同角度看结构时，用全局 `THREE` 构造一个 Mesh 或 Group，最后调用一次 `DSH3D.show(model)`。内置拖动、缩放和复位，无需另写相机、按钮或额外的拆解动画。共用的面、边和顶点从同一组坐标生成。静态模型按需绘制。动画加第二个参数 `t => {...}`，t 是已计入播放倍率的模拟秒数，复位时为 0。按 t 直接计算位姿，不累加角度。首帧用于取景，让整个运动范围尽量留在初始范围内。

```widget-3d 螺旋叠层
<script>
const g = new THREE.Group()
const geometry = new THREE.BoxGeometry(1.5,0.11,0.7)
const material = new THREE.MeshStandardMaterial({color:0x3488ee})
for(let i=0;i<10;i++){
  const part = new THREE.Mesh(geometry,material)
  part.rotation.y = i*0.21
  part.position.y = (i-4.5)*0.17
  g.add(part)
}
DSH3D.show(g,t=>{g.rotation.y=t*0.4})
</script>
```

使用 `show` 时无需另建 canvas、相机、灯光、控件、渲染器或动画循环。Three.js 原生旋转用弧度。不要在每帧新建几何体、材质或纹理。多体运动把中心位移、公转和自转分层，卫星只继承中心位移。

### 4. 完全自定义的 3D 前端

只有需要特殊相机、着色器、拾取、独立滑块或额外读数等功能时才自己写完整 HTML。仍用 `widget-3d`。内置 Three.js r187 和 `new THREE.OrbitControls(camera,renderer.domElement)`，其他插件和资源需自行内联。不要同时调用 `DSH3D.show`。

- 先写完画布容器和所有控件，再在它们之后的 `<script>` 中绑定事件。静态画面用 `controls.enableDamping=false` 和 `controls.addEventListener("change",draw)`，参数变化和复位后也调用 `draw()`。
- 场景、相机、渲染器、控制器各建一次。创建 WebGL2 失败时给出可读提示或二维替代。让主物体占据画面大部分，默认视角能看清前后关系。对标准材质提供环境光和方向光。
- 单画布用独立的 `<div data-widget-stage>` 包裹，控件和说明放在外面。插件放大时会调整这个容器的高度。用 `ResizeObserver` 观察它，宽高为正时同步 `renderer.setSize(w,h)`、相机宽高比和投影矩阵，暂停时也要重绘一帧。像素比最多 2。默认 `controls.enableZoom=false`，缩放用按钮，滚轮留给对话。重建模型时释放旧几何和材质。
- 静态画面只在初始、尺寸、相机或参数变化时重绘。连续动画只建一个 requestAnimationFrame 循环，按帧时间戳或 performance.now() 的增量乘倍率更新模拟时间。插件会暂停离屏帧和定时器。不要用 Date.now() 驱动运动，恢复时不补帧、不重复启动。
- 暂停时停止推进时间，拖动仍能更新视角。复位同步还原相机、模型、时间、速度、开关和读数。一个状态源驱动图和数值。

## HTML 和布局

```widget-html 呼吸节奏
<style>main{padding:32px 16px;display:grid;place-content:center;justify-items:center;gap:32px}.orb{width:120px;aspect-ratio:1;border-radius:50%;background:var(--accent);animation:breathe 4s ease-in-out infinite alternate}@keyframes breathe{from{transform:scale(.45)}to{transform:scale(1)}}</style>
<main><div class="orb"></div><button id="toggle">暂停</button></main>
<script>
const orb=document.querySelector('.orb'),btn=document.querySelector('#toggle');
btn.onclick=()=>{const paused=orb.style.animationPlayState==='paused';orb.style.animationPlayState=paused?'running':'paused';btn.textContent=paused?'暂停':'继续'}
</script>
```

- 使用内联 CSS 和原生脚本，可用 SVG、Canvas 2D 和 DOM。HTML 和 3D 单个围栏最多 128000 字符。沙箱内不要依赖 CDN、import、外部素材、联网、文件、父页面通信或存储。
- 让预览跟随对话滚动。根容器宽 100%、高 auto，主图、关键读数、常用操作优先。按 320px 宽检查边缘。并排图形用百分比或等分网格，底座、标签和装饰也要在各自列内。只给绘图区设高度，如 `height:clamp(200px,50vw,360px)`。SVG 写 viewBox，宽 100%、高 auto。避免 100vh、整页固定高度、吸底栏和全页拦截滚轮。
- 竖向示意图配横向曲线或时间轴时，宽屏让主图占左栏，关键读数和曲线排在右栏。窄屏将曲线放到下方。优先缩短说明、重排分栏，保留按钮和读数的字号。多图不要整页 scale，也不要把两张大 SVG 都放到最大宽度。图注放到 SVG 外或确保完整落在 viewBox 内。点击图表按实际绘图区换算，缩放后核对两端和中点。
- 除非明确要求独立滚动区，不设内部限高滚动。主图、关键读数和操作栏一起适配聊天区，宽屏限制主图的高度，窄屏压缩空白、简化次要仪表。长列表分页，次要说明放正文或折叠，按钮用 flex 换行。确认 320px 宽时不裁切、不靠隐藏滚动条或缩小字体塞内容。
- 用一个 `widget-html` 或 `widget-3d` 围栏写完整演示，别先输出普通 JS 代码块。主画布的独立容器加 `data-widget-stage`，说明和按钮放外面。控件写短 `aria-label`，关键读数用可见的 `<output data-widget-label="曲轴转角">609°</output>`，每次调参或暂停都与画面同步。插件会提供状态栏，不要自行发送消息、重复做追问按钮或回传整页内容。
- 使用透明背景、内置按钮和主题变量 `var(--ink)`、`var(--muted)`、`var(--surface)`、`var(--surface2)`、`var(--line)`、`var(--accent)`。留白 16px 左右，正文 14px，标签 12–13px。物体按需要着色，界面避免装饰性卡片和渐变。
- 点阵等大量元素用循环生成。点击坐标按画布当前显示尺寸换算，计数从同一数据计算。自定义动画遵守上面的单循环、暂停和复位规则。

## 普通 widget

围栏标记用 `widget`，以下 JSON 仅展示内容。单个对象最多 8000 字符，避免多余字段、注释和尾逗号。公式里的反斜杠写成双反斜杠。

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
- 节点 id 用字母开头的短英文标识，最多 16 个字符。检查只有一个根，其他节点恰有一条入边，都能从根抵达。N 个节点对应 N−1 条边，含根和分支最多 64 个节点。多父关系或带边标签的关系图选 `layered`。
- 只在有子主题时提示点击分支展开或收起。至少两个一级分支时可提示「点逐支讲解，使用左右键切换」。不声称支持编辑或拖动节点。

### 拓扑与数字逻辑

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

### 坐标图与控件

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

`prims` 的画布按内容适配，关键图元在首帧留足空间。需要随参数改变范围时用固定画布的 `program`。坐标绝对值 ≤10000，最多 400 个图元，每条 `path.d` 最长 600 字符。超限时优先改用 `widget-html` 的 SVG 或 Canvas。

```json
{"type":"prims","items":[{"p":"circle","cx":40,"cy":40,"r":12,"bind":"Q","fill":"muted","on":"success","off":"muted"}],
 "state":{"controls":[{"kind":"switch","id":"S","label":"反相输入","value":0}],
          "computed":[{"id":"Q","expr":"1-S"}]}}
```

- `state.controls` 中开关用 `switch`（0/1），连续量用 `slider`（value/min/max/step），少量离散选项用 `buttons`（2–24 个 {label,value}，columns 1–6），较多选项用 `select`（1–12 个短字符串）。默认值要匹配选项及类型。
- `prims` 的 `computed` 按顺序引用已定义变量，支持算术、比较、逻辑、三元表达式和 sin、cos、sqrt、abs、min、max 等函数。图元用 `bind` 关联，1 用 `on` 色，0 用 `off` 色。本地操作不调用模型。

### 参数生成图形

```json
{"type":"program","width":320,"height":180,
 "params":[{"name":"n","label":"层数","value":3,"min":1,"max":5,"step":1}],
 "state":{"controls":[{"kind":"buttons","id":"mode","label":"形状","columns":2,"value":0,"options":[{"label":"圆形","value":0},{"label":"方形","value":1}]}]},
 "src":"const out=[];for(let i=1;i<=n;i++){const r=i*15;const shape=mode===0?{p:'circle',cx:160,cy:90,r}:{p:'rect',x:160-r,y:90-r,w:2*r,h:2*r};out.push({...shape,stroke:'primary',fill:'none'})}return out;"}
```

- `src` 是 JS 函数体，返回图元数组。仅注入 `params[].name` 和 `state.controls[].id` 对应的值。数组、颜色和派生量直接在函数内计算。无 DOM、fetch 或 Worker，默认超时 2 秒。画布宽 240–900、高 160–900，避免控件变化后图元超界。
- 分段、三条以上曲线、极点或辅助线用 `program` 或 `widget-html`。按定义域分段，即使采样没碰到极点也要重新起笔。未定义点不画实心点或跨点连线，非有限数不写入路径。推演端点、零点和非整数滑块值。

### 汉诺塔

1–8 个盘，从 A 柱借 B 柱移到 C 柱。提供前后步、复位和自动播放。先设 `finish: false`，按返回步数和移动顺序讲解，盘 1 最小，小盘始终在大盘上方。

```json
{"type":"hanoi","disks":3}
```

### 二分查找与自由振动

```json
{"type":"binary-search","values":[2,4,8,12,17,23,29,33],"target":23}
```

传 1–32 个已按非降序排列的整数。数组元素和目标值的绝对值不超过 99999。点击数字可换目标，上一步和下一步切换比较。下标从 0 开始，闭区间取偏左中点，遇到相等立即停止。题目没给数组时可用注明的示例。

```json
{"type":"damping","ratio":0.25}
```

`ratio` 为阻尼比 ζ，范围 0–3。单位初始位移、零初速度、无外力，横轴 τ = ω₀t。能比较欠阻尼、临界阻尼和过阻尼。自定义振动方程或受迫振动用其他图形。

### 函数、公式与提示

讲解正弦波振幅、频率和相位时直接使用以下预设。内置三个滑块和初始曲线对照，频率 f 表示每单位时间的周期数。需要特定公式或自定义范围时使用 `plot`。写普通频率时用 `A*sin(2*pi*f*x+p)`，写角频率时用 `A*sin(w*x+p)`。

```json
{"type":"sine"}
```

```json
{"type":"plot","expr":"a*sin(x)","params":[{"name":"a","value":1,"min":0,"max":3,"label":"振幅"}],"xMin":-6.28,"xMax":6.28,"yMin":-3,"yMax":3}
```

`plot` 支持一至两条连续曲线。每个表达式最多 120 字符，自变量写 `x`，显式乘号，负二次项写 `-(x^2)`。用 `params` 定义最多 4 个滑块，参数名避开 x、e、pi，全部用于表达式。比较振幅时固定能覆盖最大振幅的纵轴。单曲线调参后，虚线显示初始曲线。可用 `formula` 指定 LaTeX。

```json
{"type":"plot","expr":"500*(1.08^x)","compare":"500*(1+0.08*x)","label":"复利","compareLabel":"单利","xMin":0,"xMax":12,"at":10}
```

`compare` 添加虚线对照。水平线可直接传数字常量。`at` 指定初始读数横坐标，默认 `xMax`。差值取两条曲线读数之差的绝对值。比较两个方案时画出两条曲线，问第几年就把读数放在那一年。纵轴默认自动适配，只有确认覆盖全部数据再指定 `yMin` 和 `yMax`。

```json
{"type":"math","title":"传递函数","latex":"\\left|H(j\\omega)\\right|=\\frac{\\omega RC}{\\sqrt{1+(\\omega RC)^2}}"}
```

独立公式使用 `math.latex`，KaTeX 排版，行内样式可设 `display:false`。

```json
{"type":"card","title":"结论","body":"一句话","tone":"success"}
```

### 电路选型

```json
{"type":"circuit","chip":"MUX","logic":{"kind":"mux"},"inputs":[{"label":"D0","value":1},{"label":"D1","value":0}],"outputs":[{"label":"Q","value":0}]}
```

`circuit` 用于黑盒选通。数字门用 `graph` 并按真值表检查。模拟电路优先用内联 SVG 或图元。先列节点和元件两端，共用端点坐标绘制导线、管脚和电容极板，检查断头、短接、交叉和文字遮挡。

计算与图共用同一拓扑，标清单位和近似条件。区分集电极直流电阻与隔直电容后的交流负载，逐个改变参数核对哪些量保持不变。区分截止、放大、饱和。超出适用区的增益显示“—”。仅在要求时计算效率或功率，注明输入信号、偏置和旁路假设。

## 输出前核对

检查围栏、标签和括号闭合。推演初值、边界、暂停后操作和复位，图、控件和读数一致。操作提示只描述实际提供的功能。收到纠错信息时按指出的字段修复，保留原围栏语言和用户要求。

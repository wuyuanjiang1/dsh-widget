---
name: widget
description: 只要回答里要出现曲线/分布/波形/时序/流程/结构/示意/对比/范围/判据，或用户说"画出来/示意/看看/演示/能调"，就用 ```widget 围栏在对话里画可交互卡片。含协议速查（graph/prims/program/plot/circuit/card）、视觉规范、state 交互三件套、74LS151 范式。
---

# widget：对话内可交互图形

在回复正文里写一个 ```` ```widget ```` 围栏，围栏内是一个 JSON 对象，渲染器原地把它画成可交互卡片。**模型只写 JSON 或一段只算数据的 JS，不写 HTML/CSS，不碰 DOM。**

## 一、先选写法（从省事到灵活）

| 要画的东西 | 用哪个 | 为什么 |
|---|---|---|
| 有"节点 + 连接"的概念（门电路、拓扑、思维导图、流程图） | `graph` | 布局由渲染器算，不用写坐标 |
| 纯示意图 / 波形 / 坐标图 / 自定义排版 | `prims` | 自己定坐标，最自由 |
| 元素多、要循环生成、要按公式算坐标 | `program` | 写几行 JS 生成 prims，沙箱只算数据 |
| 数学函数曲线 + 滑块 | `plot` | 自带坐标轴与参数滑块 |
| 黑盒芯片选通（74LS151 那种方框 + 引脚） | `circuit` | 现成的芯片图 |
| 结论 / 提示 | `card` | 带 tone 与按钮 |

**先判断交付形态**：用户说"画出来 / 示意 / 看看 / 演示"→ 用 widget 卡片；
只有明确要"文件 / 网页 / 能保存的成品"时才去生成 HTML/SVG 文件。默认是卡片。

判断口诀：**能算出来的坐标不要手写；能循环出来的元素不要复制粘贴。**

## 二、视觉规范（照抄这套，别自创）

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

### graph
```json
{"type":"graph","title":"半加器","layout":{"kind":"layered","dir":"LR","gapX":60},
 "nodes":[{"id":"A","shape":"pill","label":"A"},{"id":"x1","gate":"xor","label":"S"}],
 "edges":[{"from":"A","to":"x1","slot":0}],
 "state":{...},"note":"S = A⊕B"}
```
- `layout.kind`：`layered`（拓扑分列）| `tree`（根在左）| `radial` | `manual`（节点自带 x/y）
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
- **坐标必须先过滤非有限值**：`sin(x)/x` 在 x=0、`sqrt(负数)`、`log(0)` 都会产出 `NaN`/`Infinity`，写进 `path.d` 会让整张卡失败。循环里加一句 `if (!isFinite(y)) continue;`
- **显示数值前先校验**：凡是把计算结果拼进 `text` 的，先判断 `if (!isFinite(v)) v = 0`；凡是查表拿到的值，先判断 `if (v === undefined) v = 0`。否则卡片上会出现 `NaN` 或 `undefined` —— 用户看到的是"算错了"，比不画更糟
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
- `src` 是函数体，**必须 return prims 数组**；`params`/`state` 里的名字可直接当变量用
- 沙箱无 `fetch`/DOM/`Worker`，默认 2s 超时（`timeoutMs` 200–5000）
- 适合"8 个引脚"这类重复结构——像手写 `forEach` 一样

### plot / circuit / card
```json
{"type":"plot","expr":"a*sin(b*x)","params":[{"name":"a","value":1,"min":0,"max":3,"label":"振幅"}],"xMin":-6.28,"xMax":6.28}
{"type":"circuit","chip":"74LS151","logic":{"kind":"mux"},"inputs":[{"label":"D0","value":1}],"outputs":[{"label":"Q","value":0}]}
{"type":"card","title":"结论","body":"一句话","tone":"success","buttons":[{"label":"生成报告","action":"make_report"}]}
```

## 四、交互三件套

**控件选型：离散选项一律用 `buttons`（按钮组），连续量才用 `slider`。**

```json
"state":{
  "controls":[
    {"kind":"buttons","id":"S","label":"使能端 S̄","value":0,"columns":2,
     "options":[{"label":"0 · Enable","value":0},{"label":"1 · Disable","value":1}]},
    {"kind":"buttons","id":"A","label":"地址端 A₂A₁A₀","value":0,"columns":4,
     "options":[{"label":"000","value":0},{"label":"001","value":1},{"label":"010","value":2},{"label":"011","value":3},
                {"label":"100","value":4},{"label":"101","value":5},{"label":"110","value":6},{"label":"111","value":7}]}
  ],
  "computed":[{"id":"Q","expr":"S == 1 ? 0 : D[A]"},{"id":"Qbar","expr":"1 - Q"}]
}
```
- **`plot` 只有 `params`（滑块），没有 `state`**；`program` 两种都支持
- **buttons**：`columns` 1–6（默认 4）；`options[].value` 是数字或短字符串；选中项自动主色高亮
- **switch**：只有"开/关"两态且语义就是开关时用
- **slider**：只给**连续量**（频率、增益、温度），不要用它做 0–7 这种离散选择
- **select**：选项多（>8）且文字较长时用
- 控件的值在 `program` 里直接是变量，值一变就重算（沙箱有缓存，切回原值瞬时）
- **computed** 用受限表达式：`+ - * / ^`、比较 `== != < > <= >=`、逻辑 `&& || !`、三元 `? :`、下标 `arr[i]`、函数 `sin cos sqrt abs exp log min max floor ceil round`
- **bind**：原语写 `"bind":"Q"`，值=1 时用 `on` 色、=0 时用 `off` 色
  ```json
  {"p":"circle","cx":285,"cy":115,"r":10,"fill":"#888888","bind":"Q","on":"#22c55e","off":"#888888"}
  {"p":"path","d":"M120 29 H140 L200 115 H220","sw":1.5,"stroke":"#888888","bind":"sel0","on":"#22c55e","off":"#888888"}
  ```
- 交互全在客户端算，**不消耗模型 token**；需要模型接着做事时才用 `action` 回传

## 五、范式：状态驱动的电路图（照这个写）

参考实现的结构是 `state → compute() → render()`，对应到 widget 就是
`state.controls`（开关/地址）+ `program`（循环生成 8 个引脚 + 计算 Q/Q̄）+ `bind`/`on`/`off`（点亮）。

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

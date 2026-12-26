# dsh-widget

**dsh-widget 让 DeepSeek Harness 在回答里直接放一张能操作的图。** 试着问「为什么二分查找这么快？」看完解释，可以在原地按「下一步」看搜索范围缩小，点另一个数字再试一次。操作在本地完成，无需重新提问。

[下载 ZIP](https://github.com/wuyuanjiang1/dsh-widget/archive/refs/heads/main.zip) · [快速安装](#快速安装) · [出图偏好](#出图偏好) · [放大演示](#放大演示) · [三维示例](docs/scenes.md) · [控件写法](#控件写法) · [常见问题](#常见问题)

![拖动三叶结查看背面，逐支讲解摄影入门思维导图，再拖动阻尼系数滑块观察振动曲线](docs/widget-demo-01212a71.gif)

*插件实录，依次展示旋转模型、讲解思维导图和调整阻尼。*

## 快速安装

1. [下载 ZIP](https://github.com/wuyuanjiang1/dsh-widget/archive/refs/heads/main.zip) 并解压。仓库已包含构建产物。
2. 在 DSH 桌面端打开 **插件 → Add plugin**，选择解压后包含 `package.json` 的插件目录，启用插件。
3. 要看 HTML 或 3D 演示，请开启 DSH 的 **代码工作工具**。三维演示还需要 WebGL2。
4. 新建对话，发送下面这句话。

> 画一条能调振幅的正弦曲线，振幅从 0 到 3。

拖到 0 时，曲线应该变成水平线。接着试试「演示日地月公转，可以暂停、调速和隐藏轨道线」。

<details>
<summary>命令行安装、版本要求与升级</summary>

插件声明支持 Node.js ≥ 20 和 DeepSeek Harness `^0.2.2-rc.1 || ^0.3.0-rc.1`。HTML 和 3D 依赖 Chat 视图的 `conversation.chat.markdown.fence` 接口。没有该接口的旧版只支持普通 JSON 图表。

已安装 `dsh` 命令时，可直接添加本地仓库。

```sh
git clone https://github.com/wuyuanjiang1/dsh-widget.git
cd dsh-widget
dsh plugin --profile desktop add "$PWD"
```

Web 端将最后一行的 `desktop` 换成 `web`。用 Git 安装且工作区干净时，在仓库目录运行 `git pull --ff-only` 即可更新。用 ZIP 安装时，将新版解压到原插件目录。升级后重新加载插件并刷新 DSH 窗口。

</details>

## 出图偏好

v0.8 默认 **优先可视化**。直接问「弹簧的阻力越大，小球就一定停得越快吗？」模型可以在解释旁配一张图。切换到过阻尼，看看它为什么反而需要更久才能回到平衡位置附近。只想读文字时，加一句「只用文字解释」即可。

| 偏好 | `visualMode` | 适用场景 |
| --- | --- | --- |
| 优先可视化（默认） | `visual` | 解释参数变化、算法步骤、方案差异、空间运动和知识结构时，主动考虑加一张能操作的图 |
| 智能判断 | `auto` | 关系较复杂、需要反复比较或明确要求时画图 |
| 仅明确要求 | `explicit` | 你提出画图、演示或修改图形时才画 |

偏好会影响模型的选择。闲聊、翻译、简单查值仍建议用文字，缺少数据时先询问。模型漏掉明确要求的曲线、导图或内置三维演示时，插件会在支持的宿主上尝试补图，与格式纠错合计每轮最多一次。普通解释不会自动追加模型请求。

支持 `widget_render` 的宿主可以直接接收曲线、阻尼振动、二分查找、思维导图、日地月、正方体截面和三叶结。工具执行成功后，图会留在回答末尾。同轮用相同 ID 修改时保留最后成功的一版。旧版宿主没有末尾展示区时，查看工具行即可。工具不可用或需要自定义图形时，仍可使用原来的代码块。

从 v0.8.2 起，工具收到 `finish: true` 时会核对本轮已经写出的正文。解释题还没有正文时，工具会把控制权交回模型继续作答。用户明确只要图时，可以直接以图结束。插件能检查格式和部分缺漏，具体结论仍需核对。

问某一点的函数值或两条曲线的差额时，`widget_render` 会把初始读数返回给模型，方便它核对正文中的数字。拖动滑块只更新本地画面，不会再次请求模型。

<details>
<summary>如何更改偏好</summary>

在插件配置中找到「对话出图偏好」。如果本地安装没有显示该项，可以在插件目录的 `cordis.patch.yml` 中给已有的 `dsh-widget` 条目加上 `config`。下面的例子切换到智能判断。

```yaml
- insert:
    - id: dsh-widget
      name: '@wuyuan/dsh-widget'
      config:
        visualMode: auto
```

重新加载插件后新建对话。恢复默认时把值改为 `visual`。

</details>

## 在对话里试一试

> 二分查找为什么快？用从 1 到 15 的整数里找 11 为例，一步步讲给我听。

![二分查找第二步，比较 12 和 11，下一步只需检查 9、10、11](docs/shots/binary-search.png)

第一次比较 8，第二次比较 12。接下来只剩 9、10、11 三个候选。按「上一步」可以回看刚才排除了哪些数字。

> 年利率都是 5%，一万元放 20 年，单利和每年复利最后差多少？

![同一坐标系里的复利和单利曲线，读数停在第 20 年，差额为 6532.98 元](docs/shots/plot-compare.png)

实线和虚线共用一个读数位置。按年计息、不追加本金时，第 20 年的两个本息合计分别约为 26,532.98 元和 20,000 元，相差约 6,532.98 元。差值取绝对值，与两条曲线的先后顺序无关。点击曲线区域固定读数，用左右键移动，按 Esc 回到初始位置。

## 放大演示

> 在对话里演示地球绕太阳公转，标出春分、夏至、秋分和冬至。让我暂停、调速、拖动视角。

![放大后的地球公转演示，轨道、季节标注、播放速度和说明同屏显示](docs/shots/earth-expanded.png)

点右上角的 **放大**，画布会给按钮和说明留出空间。点 **收起** 或按 **Esc** 回到对话。放大和收起共用同一个预览，暂停的演示不会重播。

上图使用自定义三维页面。也可以用[内置日地月预设](docs/scenes.md#日地月公转)对比夏至和冬至时南北半球的昼长。

## 三维演示

> 在对话里做一座缓慢旋转的双螺旋梯子。让我暂停后拖动视角，看看每根横档是怎么连到两侧扶手上的。

| 三叶结 · 切换线框 | 双螺旋梯子 · 暂停观察 |
| :---: | :---: |
| [![彩色三叶结和旋转、线框控件](docs/shots/scene-knot.png)](docs/scenes.md#三叶结) | [![蓝橙两条螺旋扶手与银色横档](docs/shots/scene-helix.png)](docs/scenes.md#双螺旋梯子) |
| **正方体截面 · 平移切面** | **日地月公转 · 比较昼长** |
| [![平面切过正方体的六个面，得到正六边形](docs/shots/scene-section.png)](docs/scenes.md#正方体截面) | [![夏至的地轴方向，以及南北纬 40 度的昼长](docs/shots/scene-solar.png)](docs/scenes.md#日地月公转) |

点击上图查看对应源码。插件内置 Three.js r187 和 OrbitControls，负责取景、灯光和视角控制，无需从 CDN 加载。

## 在对话里试试

### 思维导图

> 把摄影入门整理成一张思维导图，按曝光、构图、光线、镜头、色彩、后期分成六支，每支列三个要点。

[![摄影入门思维导图，六个一级分支和十八个要点](docs/shots/mind-map.png)](SKILL.md#思维导图)

简单导图可以把 `widget_render` 的 `spec` 直接放进 `widget` 代码块。插件会自动生成节点和连线。更深的层级仍可用 [graph 写法](SKILL.md#思维导图)。

```widget
{"type":"mindmap","root":"摄影","branches":[{"label":"曝光","items":["光圈","快门"]},{"label":"构图","items":["三分法","留白"]}]}
```

点击分支可以单独展开或收起。点 **逐支讲解** 后，用左右方向键切换主题，按 **Esc** 恢复讲解前的展开状态。窄屏自动改为纵向排列，跟着对话滚动。

### 函数、电路和动画

| 想看什么 | 可以直接发给 DSH |
| --- | --- |
| 函数断点 | 画 y = 1/(x − a)，让我拖动 a。用虚线标出竖直渐近线，两侧曲线分开画。 |
| 电路响应 | 画 RC 高通滤波器，拖动电阻和电容时，同步更新截止频率和幅频曲线。 |
| 动画对比 | 并排放两个单摆，初始摆角相同，摆长分别可调，支持一起暂停和复位。 |
| 可点击的点阵 | 做一个 32 × 32 点阵，点击格子切换亮灭，显示亮点总数，提供全亮和清空。 |

## 控件写法

插件附带的 [SKILL.md](SKILL.md) 会指导模型选择格式。需要指定输出或排查问题时，可以对照下表。

| Markdown 代码块 | 内容 | 用途 |
| --- | --- | --- |
| `widget` | 一个 JSON 对象 | 函数、阻尼振动、二分查找、公式、流程图、思维导图、电路、参数图和提示卡 |
| `widget-html 标题` | 单文件 HTML，内联 CSS 和脚本 | SVG、Canvas 2D、动画和自定义交互 |
| `widget-3d 标题` | 场景 JSON、内联脚本或完整 HTML | 三维模型和动画 |

### 从一行场景数据开始

````markdown
```widget-3d 日地月公转
{"preset":"solar"}
```
````

这行数据会生成可拖动的日地月模型，1× 时每秒模拟 10 天。模型采用圆轨道，天体大小和间距经过简化。把 `solar` 换成 `knot` 可以查看三叶结，换成 `cube-section` 可以切换三角形到六边形的四个截面示例。

- **组合几何体**　用 `objects` 描述形状、尺寸和位置，用 `links` 连接物体。参见[甲烷分子](docs/scenes.md#甲烷分子)。
- **自定义运动**　用 Three.js 构造模型，再调用 `DSH3D.show(model, t => { ... })`。回调收到的 `t` 是计入播放倍率的模拟秒数。静态模型只传 `model`。参见[双螺旋梯子](docs/scenes.md#双螺旋梯子)。
- **自定义界面**　需要额外滑块、特殊相机或拾取交互时，可以直接写完整 HTML。参见[可调管径的三叶结](docs/torus-knot.md)。

<details>
<summary>查看普通图表和 HTML 动画示例</summary>

### 正弦曲线

![拖动振幅滑块，正弦曲线的波峰和波谷随之变化](docs/shots/sine.png)

只想弄清楚振幅、频率和相位的区别，可以在 `widget` 里直接写 `{"type":"sine"}`。插件会生成三个滑块，频率 f 表示每单位时间内的周期数。需要自定义参数范围时，也可以完整写出函数。

````markdown
```widget
{"type":"plot","expr":"a*sin(2*pi*f*x+p)",
 "params":[{"name":"a","label":"振幅","value":1,"min":0,"max":3},
           {"name":"f","label":"频率","value":1,"min":0.1,"max":3},
           {"name":"p","label":"相位","value":0,"min":-3.14,"max":3.14}],
 "xMin":-2,"xMax":2,"yMin":-3,"yMax":3}
```
````

单曲线调参后，虚线会保留初始形状。传入 `compare` 时，虚线始终表示第二个函数。两个函数共享滑块和横轴，`at` 指定初始读数位置。纵轴留空时自动适配两条曲线。间断函数仍建议用 `program` 按定义域分段绘制。

````markdown
```widget
{"type":"plot","expr":"10000*1.05^x","compare":"10000*(1+0.05*x)",
 "label":"复利","compareLabel":"单利","xMin":0,"xMax":30,"at":20}
```
````

### 二分查找与阻尼

````markdown
```widget
{"type":"binary-search","values":[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15],"target":11}
```

```widget
{"type":"damping","ratio":0.25}
```
````

二分查找接受 1–32 个非降序整数，闭区间取靠左的中点。阻尼演示从单位位移、零初速度开始，阻尼比可在 0 到 3 之间调节。它展示无外力的自由振动。

### 呼吸节奏

````markdown
```widget-html 呼吸节奏
<style>
  main { display:grid; justify-items:center; gap:24px; padding:24px }
  .dot { width:100px; height:100px; border-radius:50%; background:var(--accent);
         animation:breathe 4s ease-in-out infinite alternate }
  @keyframes breathe { from { transform:scale(.4) } to { transform:scale(1) } }
</style>
<main><div class="dot"></div><button>暂停</button></main>
<script>
  const dot = document.querySelector('.dot')
  const button = document.querySelector('button')
  button.onclick = () => {
    const paused = dot.style.animationPlayState === 'paused'
    dot.style.animationPlayState = paused ? 'running' : 'paused'
    button.textContent = paused ? '暂停' : '继续'
  }
</script>
```
````

可用主题变量 `--ink`、`--muted`、`--line`、`--surface` 和 `--accent`。让预览随内容撑高，给绘图区设置宽高比，控件自然换行。

</details>

## 常见问题

**为什么只看到代码？**

等回复生成完成，再检查代码块标记和「代码工作工具」开关。普通 `html` 只展示源码。单个 `widget` 上限为 8,000 字符，HTML 和 3D 上限为 128,000 字符。三维预览提示 WebGL2 不可用时，可检查硬件加速或要求模型改画二维示意图。

**滚出屏幕后还会一直绘制吗？**

HTML 和 3D 首次进入视口时自动预览。完全滚出视口、切到 **代码** 或隐藏页面时，插件会暂停动画帧、定时器和正在播放的动画。回来后从原进度继续，手动暂停的动画保持暂停。普通 `program` 卡片离屏后也会暂停提交新计算。

为了保留视角和参数，暂停期间仍会保留 WebGL 上下文和显存资源。点 **停止** 会卸载演示，点 **重新运行** 从初始状态开始。

**自定义页面怎么适配放大？**

把主画布放进单独的 `<div data-widget-stage>`，将按钮和说明放在容器外面。用 `ResizeObserver` 监听容器，尺寸变化时重算绘图尺寸和相机投影，暂停时也重绘一帧。参见[完整示例](docs/torus-knot.md)。

旧页面如果只有一个画布，且父容器是 `#stage` 或 `.stage`，插件会尝试自动适配。普通短页面按内容确定弹窗高度。多画布布局由页面自行安排。

**为什么有时预览里还有滚动条？**

内联预览最高 1,600 px。超长内容、代码视图和放大模式可以独立滚动。自定义页面还可能设置自己的滚动区域。可以追问「让页面跟着对话滚动，长列表分页，说明放在图外」。

**复制的代码能独立运行吗？**

工具栏复制的是模型生成的内容。场景 JSON 和 `DSH3D.show` 依赖插件提供的运行时。独立 HTML 在插件外使用时，需要自行提供所引用的库和样式。

**插件会检查模型算得对不对吗？**

插件会检查普通控件和三维场景 JSON 的结构。在支持纠错的宿主中，每回合最多请求一次修正。公式、单位、几何关系和物理假设仍需核对。参见[模型验收题](test/model-cases.md)。

<details>
<summary>运行边界和安全说明</summary>

- 普通图形最多 400 个图元。一般关系图最多 40 个节点，可折叠思维导图最多 64 个节点，超过 25 个节点时先展示主分支。组合三维场景支持 1–80 个物体和最多 120 条连接。
- 宿主只对围栏做静态校验，不运行模型生成的 JavaScript。`widget_render` 使用受限的数学表达式解析器计算 `plot` 的初始读数，限指定了 `at` 或 `compare` 的曲线。旧配置 `runtimeCheck` 已失效，可直接删除。
- `program` 只在客户端沙箱 iframe 的 Web Worker 中运行，默认超时 2 秒。运行时错误在卡片内提示，不再触发回合内自动纠错。
- HTML 和 3D 在只允许脚本的沙箱 iframe 中运行。内容安全策略限制外部脚本、网络连接、子页面和表单提交。自定义脚本仍可能持续计算，演示没有 CPU 硬超时，也无法保证完全断网。只想看源码时，请在打开对话前关闭「代码工作工具」。

</details>

## 开发

开发建议使用 Node.js 26。克隆仓库后运行以下命令。

```sh
npm ci
npm run check
```

`npm run check` 会检查 TypeScript 类型、构建宿主和客户端，运行协议、示例、交互和沙箱测试。修改源码后请一并提交更新的 `lib/`，让用户可以直接从仓库安装。

## 许可证

本项目采用 [MITNC-1.0（MIT + NO CLAUDE）](LICENSE) 源码可用许可证。除第 2 条列明的 Anthropic 及其他排除对象外，使用者可按条款使用、修改、分发和商用。再分发时须保留版权声明、许可声明和第 2 条排除条款。

第三方组件沿用各自的许可证，详见 [Three.js 许可证](lib/three-LICENSE.txt) 等随附声明。

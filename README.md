# dsh-widget

**在 DeepSeek Harness 对话里生成可以直接操作的图。** 试着问「画一个三叶结，让我拖着转」。模型把图放进回答，你可以换个角度、切换线框，或者接着问下一句。拖动和调参都在本地完成。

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

v0.8 默认 **优先可视化**。试着直接问「阻尼越大，振动为什么消失得越快？」模型可以在解释旁配一条曲线，让你拖动阻尼系数观察振幅变化。只想读文字时，加一句「只用文字解释」即可。

| 偏好 | `visualMode` | 适用场景 |
| --- | --- | --- |
| 优先可视化（默认） | `visual` | 解释参数变化、空间运动、知识结构时，主动考虑加一张能操作的图 |
| 智能判断 | `auto` | 关系较复杂、需要反复比较或明确要求时画图 |
| 仅明确要求 | `explicit` | 你提出画图、演示或修改图形时才画 |

偏好会影响模型的选择。闲聊、翻译、简单查值仍建议用文字，缺少数据时先询问。模型漏掉明确要求的曲线、导图或内置三维演示时，插件会在支持的宿主上尝试补图，与格式纠错合计每轮最多一次。普通解释不会自动追加模型请求。

支持 `widget_render` 的宿主可以直接接收连续函数曲线、可折叠思维导图、日地月和三叶结。工具执行成功后，图会留在回答末尾。同轮用相同 ID 修改时保留最后成功的一版。旧版宿主没有末尾展示区时，查看工具行即可。工具不可用或需要自定义图形时，仍可使用原来的代码块。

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

## 放大演示

> 在对话里演示地球绕太阳公转，标出春分、夏至、秋分和冬至。让我暂停、调速、拖动视角。

![放大后的地球公转演示，轨道、季节标注、播放速度和说明同屏显示](docs/shots/earth-expanded.png)

点右上角的 **放大**，画布会给按钮和说明留出空间。点 **收起** 或按 **Esc** 回到对话。放大和收起共用同一个预览，暂停的演示不会重播。

这是 v0.7.2 用自定义三维页面渲染的示例。想要更简单的日地月模型，可以直接用[内置预设](docs/scenes.md#日地月公转)。

## 三维演示

> 在对话里做一座缓慢旋转的双螺旋梯子。让我暂停后拖动视角，看看每根横档是怎么连到两侧扶手上的。

| 三叶结 · 切换线框 | 双螺旋梯子 · 暂停观察 |
| :---: | :---: |
| [![彩色三叶结和旋转、线框控件](docs/shots/scene-knot.png)](docs/scenes.md#三叶结) | [![蓝橙两条螺旋扶手与银色横档](docs/shots/scene-helix.png)](docs/scenes.md#双螺旋梯子) |
| **甲烷分子 · 观察四面体** | **日地月公转 · 切换轨道** |
| [![碳原子与四个氢原子组成的球棍模型](docs/shots/scene-methane.png)](docs/scenes.md#甲烷分子) | [![太阳、地球和月球的圆轨道示意与模拟天数](docs/shots/scene-solar.png)](docs/scenes.md#日地月公转) |

点击上图查看对应源码。插件内置 Three.js r187 和 OrbitControls，负责取景、灯光和视角控制，无需从 CDN 加载。

## 在对话里试试

### 思维导图

> 把摄影入门整理成一张思维导图，按曝光、构图、光线、镜头、色彩、后期分成六支，每支列三个要点。

[![摄影入门思维导图，六个一级分支和十八个要点](docs/shots/mind-map.png)](SKILL.md#思维导图)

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
| `widget` | 一个 JSON 对象 | 函数、公式、流程图、思维导图、电路、参数图和提示卡 |
| `widget-html 标题` | 单文件 HTML，内联 CSS 和脚本 | SVG、Canvas 2D、动画和自定义交互 |
| `widget-3d 标题` | 场景 JSON、内联脚本或完整 HTML | 三维模型和动画 |

### 从一行场景数据开始

````markdown
```widget-3d 日地月公转
{"preset":"solar"}
```
````

这行数据会生成可拖动的日地月模型，1× 时每秒模拟 10 天。模型采用圆轨道，天体大小和间距经过简化。把 `solar` 换成 `knot` 即可查看三叶结。

- **组合几何体**　用 `objects` 描述形状、尺寸和位置，用 `links` 连接物体。参见[甲烷分子](docs/scenes.md#甲烷分子)。
- **自定义运动**　用 Three.js 构造模型，再调用 `DSH3D.show(model, t => { ... })`。回调收到的 `t` 是计入播放倍率的模拟秒数。静态模型只传 `model`。参见[双螺旋梯子](docs/scenes.md#双螺旋梯子)。
- **自定义界面**　需要额外滑块、特殊相机或拾取交互时，可以直接写完整 HTML。参见[可调管径的三叶结](docs/torus-knot.md)。

<details>
<summary>查看普通图表和 HTML 动画示例</summary>

### 正弦曲线

![拖动振幅滑块，正弦曲线的波峰和波谷随之变化](docs/shots/sine.png)

````markdown
```widget
{"type":"plot","expr":"a*sin(x)",
 "params":[{"name":"a","label":"振幅","value":1,"min":0,"max":3}],
 "xMin":-6.28,"xMax":6.28,"yMin":-3,"yMax":3}
```
````

`plot` 适合一条连续曲线。多个分支或间断点可用 `program` 按定义域分别生成图元。其他类型包括 `graph`、`prims`、`circuit`、`math` 和 `card`。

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

- 普通图形最多 400 个图元，思维导图最多 40 个节点。组合三维场景支持 1–80 个物体和最多 120 条连接。
- 从 v0.7.1 起，DSH 宿主只做静态校验，不执行模型生成的代码。旧配置 `runtimeCheck` 已失效，可直接删除。
- `program` 只在客户端沙箱 iframe 的 Web Worker 中运行，默认超时 2 秒。运行时错误在卡片内提示，不再触发回合内自动纠错。
- HTML 和 3D 在只允许脚本的沙箱 iframe 中运行。内容安全策略限制外部脚本、网络连接、子页面和表单提交。自定义脚本仍可能持续计算，演示没有 CPU 硬超时，也无法保证完全断网。只想看源码时，请在打开对话前关闭「代码工作工具」。

</details>

## 开发

开发建议使用 Node.js 26。克隆仓库后运行以下命令。

```sh
npm ci
npm run check
```

`npm run check` 会构建宿主和客户端，运行协议、示例、交互和沙箱测试。修改源码后请一并提交更新的 `lib/`，让用户可以直接从仓库安装。

[MIT 许可证](LICENSE) · [Three.js 许可证](lib/three-LICENSE.txt)

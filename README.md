# dsh-widget

**让 DeepSeek Harness 的回答变成可以动手试的图。** 拖动滑块看曲线变化，逐步播放一次 TCP 握手，或者转动一个三维模型。图和操作都留在对话里。

[安装](#安装) · [试试这几句话](#试试这几句话) · [写一个控件](#写一个控件) · [常见问题](#常见问题) · [开发](#开发)

> 在对话里画一个三维三叶结。拖动旋转，滑块调管径，可以切换线框和复位。只在操作时重绘。

[![三叶结的实际预览，顶部可切换预览与代码，下方有管径滑块、线框和复位按钮](docs/shots/torus-knot.png)](docs/torus-knot.md)

[查看上图的完整 3D 示例](docs/torus-knot.md) · 使用插件内置的 Three.js，无需加载 CDN。

## 安装

需要 DeepSeek Harness `^0.2.2-rc.1 || ^0.3.0-rc.1` 和 Node.js 20 或更高版本。普通图形、HTML 和 3D 演示在 DSH Desktop `0.3.0-rc.1` 的 Chat 视图中测试过；`0.2.2-rc.5` 及之后的 `0.2.x` 版本同样受支持。

**桌面端**　[下载仓库 ZIP](https://github.com/wuyuanjiang1/dsh-widget/archive/refs/heads/main.zip)，解压后打开 DSH 的 **插件 → Add plugin**，选择包含 `package.json` 的目录。仓库已带构建产物，可以直接安装。

**命令行**　如果已安装 `dsh` 命令，也可以从本地目录添加插件。

```sh
git clone https://github.com/wuyuanjiang1/dsh-widget.git
cd dsh-widget
dsh plugin --profile desktop add "$PWD"
```

使用 Web 端时，把最后一行的 `desktop` 换成 `web`。启用插件后打开新对话，先试一句「画一条能调振幅的正弦曲线」。看到滑块后，把振幅拖到 0，曲线应变成水平线。

**从旧版升级**　用 Git 安装且本地无改动时，在仓库目录运行 `git pull --ff-only`。用 ZIP 安装时，用新版替换原插件目录。重新加载插件并刷新已打开的 DSH 窗口，让旧版脚本退出。v0.6.0 修复了快速调参后切走会话，旧卡片仍可能持续占用 CPU 的问题。

## 试试这几句话

| 想看什么 | 直接发给 DSH |
| --- | --- |
| 数学函数 | 画出 y = 1/(x − a)，让我拖动 a。用虚线标出渐近线，两侧曲线分开画。 |
| 动画 | 并排放两个单摆，分别调节摆长。给它们相同的初始摆角，可以一起暂停、复位。 |
| 交互工具 | 做一个 32 × 32 的点阵，点一下切换亮灭，显示亮点总数，支持全亮和清空。 |
| 三维场景 | 画出日地月的公转关系。可以拖动视角、暂停、加速和显示轨道，标明哪些比例经过简化。 |

普通图表在回复完成后自动显示，拖滑块和切换选项在本地计算。开启 DSH 的「代码工作工具」后，完整的 HTML 和 3D 演示进入可见区域时会自动预览。滚出视口、切到 **代码** 或隐藏页面时会暂停，回到预览后从原来的进度继续。点 **停止** 可以卸载当前演示，之后用工具栏的 **重新运行** 恢复。

| TCP 三次握手 | 傅里叶分解 |
| --- | --- |
| ![逐步查看客户端和服务端之间的报文](docs/shots/tcp.png) | ![对照时域波形与频谱](docs/shots/fourier.png) |
| **RC 高通滤波器** | **有丝分裂** |
| ![调节电路参数，观察截止频率](docs/shots/rc-filter.png) | ![六个阶段的细胞变化](docs/shots/mitosis.png) |

### 用思维导图逐支讲解

> 在对话里做一张摄影入门思维导图。按曝光、构图、光线、镜头、色彩和后期分成六支，每支列三个要点，可以折叠和逐支讲解。

![从摄影入门向左右展开的六个分支和十八个要点](docs/shots/mind-map.png)

点击分支可单独收起或展开。点 **逐支讲解** 后，使用左右方向键切换主题，按 **Esc** 回到讲解前的展开状态。窄屏会改为纵向排列，跟随对话滚动。

模型使用 `widget` 的 `graph` 格式，设置 `"layout":{"kind":"mindmap"}`。每个节点用 `label` 写关键词，`sub` 可补一句说明。边从父节点指向子节点，按讲解顺序填写。整张图只有一个根，最多 40 个节点。详见 [JSON 示例](SKILL.md#思维导图)。

## 写一个控件

日常使用只要描述想看到的变化。插件附带的 [SKILL.md](SKILL.md) 会指导模型选择 Markdown 代码块。想指定格式或排查问题时，可以直接参考下面的约定。

| 代码块标记 | 内容 | 适用场景 |
| --- | --- | --- |
| `widget` | 一个 JSON 对象 | 函数、公式、节点图、带参数的示意图 |
| `widget-html 标题` | 单文件 HTML，可内联 CSS 和 JavaScript | SVG、Canvas 2D、动画、自定义控件 |
| `widget-3d 标题` | HTML，另有全局 `THREE` 和 `THREE.OrbitControls` | 支持 WebGL2 的三维场景，见[三叶结源码](docs/torus-knot.md) |

### 一条能调振幅的曲线

````markdown
```widget
{
  "type": "plot",
  "expr": "a*sin(x)",
  "params": [{"name":"a","label":"振幅","value":1,"min":0,"max":3}],
  "xMin": -6.28, "xMax": 6.28,
  "yMin": -3, "yMax": 3
}
```
````

`plot` 适合连续的单条曲线。要画多个分支或标注断点，可以用 `program` 按定义域分别生成图元。其他类型还有 `graph`（节点和连线）、`prims`（自定义矢量图）、`circuit`（数字选通）、`math`（KaTeX 公式）和 `card`（提示卡）。

### 一个能暂停的动画

````markdown
```widget-html 呼吸节奏
<style>
  main { display:grid; justify-items:center; gap:24px; padding:24px }
  .dot { width:100px; height:100px; border-radius:50%; background:var(--accent);
         animation:breathe 4s ease-in-out infinite alternate }
  @keyframes breathe { from { transform:scale(.4) } to { transform:scale(1) } }
</style>
<main>
  <div class="dot"></div>
  <button>暂停</button>
</main>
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

预览会随内容调整高度。让控件自然换行，只给绘图区设高度，滚轮就可以继续浏览对话。主题色可用 `--ink`、`--muted`、`--line`、`--surface` 和 `--accent`。

## 常见问题

**为什么只看到代码？**

先等回复结束。普通 `html` 代码块只显示源码。自动预览需要 DSH 开启「代码工作工具」，并支持 `conversation.chat.markdown.fence` 接口。缺少该接口的旧版只能使用普通 JSON 图表。单个 HTML 或 3D 代码块超过 128,000 字符也会保留源码。

**为什么预览里还有滚动条？**

内联预览最高 1,600 px，超长内容、代码视图和放大模式可以独立滚动。插件会保留生成页面自己的滚动设置。可以追问「让预览跟着聊天滚动，去掉内部限高，长列表分页，说明放到图外」。

**切走会话后还会占用 CPU 吗？**

`program` 卡片在离开视口或页面隐藏时暂停提交新计算，卸载后会丢弃迟到的结果。HTML 和 3D 演示首次可见时才启动。预览完全离屏后，插件暂停动画帧、定时器、运行中的 CSS 和 SVG 动画及音视频，保留控件状态和三维视角。恢复时不补跑错过的帧或定时器，手动暂停的动画仍会保持暂停。

暂停期间仍会保留 WebGL 上下文和显存资源。自定义脚本如果用其他方式连续计算，仍可能消耗资源。需要完全卸载时点 **停止**。

**图能显示，计算就一定对吗？**

普通图表会校验结构。在支持纠错的宿主中，插件每回合最多请求模型修正一次。公式、单位、电路连接和近似条件仍需核对。[模型验收题](test/model-cases.md) 给出了断点、点阵计数和三维运动的检查方法。

<details>
<summary>查看运行限制和安全说明</summary>

- 普通 `widget` 限 8,000 字符，图元最多 400 个。部分图元无效时，渲染器会尽量保留其余内容并给出诊断。
- `program` 的客户端计算运行在隔离 iframe 的 Worker 里，默认超时 2 秒。宿主默认还会用 `node:vm` 预检，限时 300 毫秒。`node:vm` 不提供安全隔离，可在插件配置中设 `runtimeCheck: false` 关闭这一步。
- HTML 和 3D 在仅允许脚本的沙箱 iframe 中运行。内容安全策略限制外部脚本、网络连接、子页面和表单提交。演示没有 CPU 硬超时，也无法保证完全断网。若希望只看代码，请在打开对话前关闭 DSH 的「代码工作工具」。
- 复制 3D 代码时只复制模型写的源码。要在插件外运行，需自行提供 Three.js r187 和 OrbitControls。

</details>

## 开发

仓库已提交 `lib/`，便于从 Git 直接安装。开发建议使用 Node.js 26。

```sh
npm ci
npm run check
```

`npm run check` 先构建宿主和客户端，再运行协议、渲染、交互生命周期及沙箱测试。修改源码后，请一并提交更新的 `lib/`。模型能否独立生成正确控件，按[验收题](test/model-cases.md)在 DSH 新会话里另测。

[MIT 许可证](LICENSE) · [Three.js 许可证](lib/three-LICENSE.txt)

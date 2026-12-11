# dsh-widget

![poster](docs/poster.png)

这个插件让 DeepSeek Harness 能**直接在对话里画交互图**。

不是贴一张图片，是能点的那种：开关能拨，滑块能拖，数字当场变。

## 用起来什么样

你就正常提要求，比如：

> 画个单摆，摆长能调

它会直接给你一张图，旁边有个摆长滑块。你拖一下，摆长和周期都跟着变。

再比如：

> TCP 三次握手画出来

它就给你时序图，点一下走一帧，SYN、SYN+ACK、ACK 依次亮起来。

还有这些：

| | |
|---|---|
| ![8 位加法器](docs/shots/adder.png) | ![TCP 三次握手](docs/shots/tcp.png) |
| 进位怎么传的，点按钮换算例看 | 一步步走完三次握手 |
| ![有丝分裂](docs/shots/mitosis.png) | ![傅里叶](docs/shots/fourier.png) |
| 有丝分裂六个阶段，一格一个 | 左边波形，右边频谱 |
| ![RC 高通](docs/shots/rc-filter.png) | ![米氏方程](docs/shots/michaelis.png) |
| RC 高通，截止频率可以调 | 米氏方程，渐近线和 Km 都标了 |

这些都是模型现场画的，不是预先做好的图。

## 怎么装

```sh
dsh plugin --profile desktop add /path/to/dsh-widget
```

或者桌面端：**插件 → Add plugin**，选这个目录。

要 DSH `^0.2.2-rc.1`，Node ≥ 20。

装完不用再配置，新会话里直接说需求就行。

## 坏了怎么办

基本不用你管。

- 围栏写错了（字段名拼错、数值越界）→ 插件会在你看到坏图之前让模型重写一遍，实测有效
- 某几个图元画不出来 → 丢掉那几个，剩下的照常画，卡片下面会注明丢了什么
- 程序跑死了 → 300ms 超时，直接报出来

最坏的情况就是显示一行诊断，不会白屏。

## 图会不会跳

不会。

坐标系在第一帧就定住，后面你切开关、拖滑块、加标注，都只是内容变，**框不动**。

卡片宽度跟着聊天栏走，高度由内容决定。想让某张图更高或更宽，可以指定：

```json
{"type":"program","width":600,"height":400,...}
```

## 公式用 LaTeX 排

公式交给 KaTeX，模型只写 LaTeX 源码：

| | |
|---|---|
| ![传递函数](docs/shots/math-transfer.png) | ![矩阵](docs/shots/math-matrix.png) |
| 传递函数、绝对值、根号 | 旋转矩阵 |
| ![分段函数](docs/shots/math-piecewise.png) | ![曲线配公式](docs/shots/math-plot.png) |
| 分段函数 + 积分 | 曲线和公式同步 |

```json
{"type":"math","latex":"\\left|H(j\\omega)\\right|=\\frac{\\omega RC}{\\sqrt{1+(\\omega RC)^2}}"}
```

用 **KaTeX 的 MathML 输出**，不是它默认的 HTML+CSS：这样不用带 60 个字体文件，
颜色直接继承主题，包体积也可控（client bundle 80KB → 349KB）。

## 颜色跟着 DSH 主题走

卡片的文字、边框、底色、强调色全部走 DSH 的 CSS 变量，**切换明暗主题自动跟随**，不用你调：

![浅色与深色](docs/shots/theme-compare.png)

模型写 `"stroke":"primary"` 这种语义色名就行，具体色值由渲染器按当前主题解析。

## 细节

### 支持哪些类型

- `graph` — 电路、拓扑、思维导图、流程图。给节点和连线，布局自动算，不用写坐标
- `prims` — 示意图、波形、自定义图形。圆/线/路径/文字，自己摆位置
- `program` — 需要循环生成或按公式算坐标的。写几行 JS 返回图元数组，沙箱里执行
- `plot` — 数学函数曲线，带滑块
- `circuit` — 芯片选通，点引脚看输出
- `card` — 结论、提示卡

### 交互

按钮、滑块、开关、下拉都有。**离散选项用按钮，连续量用滑块。**

```json
"state": {
  "controls": [
    {"kind":"buttons","id":"A","label":"地址","value":0,"columns":4,
     "options":[{"label":"000","value":0},{"label":"001","value":1}]},
    {"kind":"slider","id":"f","label":"频率","value":50,"min":1,"max":100}
  ],
  "computed": [{"id":"Q","expr":"on == 1 ? D[A] : 0"}]
}
```

交互全在客户端算，不耗模型 token。

### 安全

模型只写 JSON，不写 HTML/CSS/JS。

表达式用自写的求值器，不跑 `eval`。需要算数据时在沙箱里跑（iframe + Worker），没有网络和 DOM。

Host 侧的运行时预检用 `node:vm`——它不是安全沙箱，介意可以在插件配置里 `runtimeCheck: false` 关掉。

### 已知限制

- **要不要画由模型判断**。说"画出来 / 示意 / 能调"很稳；问"怎么表示"这种，它倾向直接给文字。想图就直说。
- **物理正确性由模型负责**。插件保证能画，不保证算得对。工程级模拟需要接专业求解器。
- **坐标系冻结的代价**：内容如果在第一帧之后大幅外扩，超出部分会被裁。

### 开发

```sh
npm run build                          # 构建
npm test                               # 103 项单测
npx tsx test/render-check.ts <目录>    # 真浏览器渲染态校验
npx tsx test/shots.ts                  # 抓 README 截图
```

## License

MIT

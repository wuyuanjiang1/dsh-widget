# 交互卡片示例

[返回首页](../README.md) · [流水线与排队](#流水线与排队模拟) · [引脚图](#双列直插引脚图) · [三维演示](scenes.md)

插件从同一份 [SKILL.md](../SKILL.md) 提供完整的 `widget` 技能和模型按需读取的 `widget-lab` 实验说明。实验说明包含布局、计时、复位和读数示例。手动使用 `/widget` 仍可查看完整协议。

例如，同时要 ADC0809 引脚图和转换实验时，可以在一条回复里先用 `widget` 放 `pinout` 对象，再用 `widget-html` 放实验。前者负责分组和逐脚说明，后者负责通道、电压、控制信号与读数。只查引脚时，直接调用 `widget_render` 交付一张图即可。

| Markdown 代码块 | 内容 | 用途 |
| --- | --- | --- |
| `widget` | 一个 JSON 对象 | 函数、阻尼振动、二分查找、公式、流程图、流水线与排队模拟、思维导图、引脚图、电路、参数图和提示卡 |
| `widget-html 标题` | 单文件 HTML，内联 CSS 和脚本 | SVG、Canvas 2D、动画和自定义交互 |
| `widget-3d 标题` | 场景 JSON、内联脚本或完整 HTML | 三维模型和动画 |

## 从一行场景数据开始

````markdown
```widget-3d 日地月公转
{"preset":"solar"}
```
````

这行数据会生成可拖动的日地月模型，1× 时每秒模拟 10 天。模型采用圆轨道，天体大小和间距经过简化。把 `solar` 换成 `knot` 可以查看三叶结，换成 `cube-section` 可以切换三角形到六边形的四个截面示例。

| 三维预设 | 可操作的内容 |
| --- | --- |
| `octahedron` | 滑动拆开两个正四棱锥，观察共用的正方形 |
| `cube-tetrahedron` | 连接交错四顶点，切换正方体外框 |
| `square-overlap` | 调整同心等大正方形的相对角度，切换正上方和斜视，对照交集与面积 |

- **组合几何体**　用 `objects` 描述形状、尺寸和位置，用 `links` 连接物体。参见[甲烷分子](scenes.md#甲烷分子)。
- **自定义运动**　用 Three.js 构造模型，再调用 `DSH3D.show(model, t => { ... })`。回调收到的 `t` 是计入播放倍率的模拟秒数。静态模型只传 `model`。参见[双螺旋梯子](scenes.md#双螺旋梯子)。
- **自定义界面**　需要额外滑块、特殊相机或拾取交互时，可以直接写完整 HTML。参见[可调管径的三叶结](torus-knot.md)。

## 正弦曲线

![拖动振幅滑块，正弦曲线的波峰和波谷随之变化](shots/sine.png)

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

## 双列直插引脚图

使用内置的 ADC0809-N 顶视图时只需给出型号和封装。选择「数据与使能」后，点 D0 可以单独查看该引脚的说明。

````markdown
```widget
{"type":"pinout","chip":"ADC0809-N","package":"PDIP-28"}
```
````

其他 DIP 或 PDIP 芯片需要提供完整的 `pins` 数组，每项包含脚号 `n`、名称 `name`、分组 `group` 和说明 `detail`。脚数须为 4 至 64 的偶数，脚号从 1 连续编号，输入顺序不限。插件检查缺号和重复，具体功能请对照器件手册。

## 流水线与排队模拟

> 做个能跑的快递分拣模拟。入口接 17 和 43 两台扫码机，再汇到 8 号打包台。我想先看哪条传送带会满，再暂停打包台，观察上游变化，最后清障恢复。

先调小 **到达间隔**，观察两条传送带。然后选中 **8 号打包台**，点 **模拟堵塞**。停机时传送带上的工件会等待，上游也会停止向该站发件。已完工但没有其他可用下游的工位会保留工件并显示「待转出」。点 **清障** 可继续。展开 **数量守恒** 可以核对等候、在途、工位内和成品之和是否等于累计投入，也能看到各条传送带上的件号。**传送详情** 只列当前工位相连的传送带。

![另一条含 12 个工位、三处分流的自动包装线](shots/flow.png)

调用 `widget_render` 时，插件还会按初始配置从空状态预演 30 秒，给出第 30 秒的计数和这期间最先满载的传送带。预演假设所有工位正常运行，不改变卡片进度。调参或停机后的数值以卡片实时读数为准。

带标识的卡片可保存进度。没有 `id=` 的正文 `flow` 卡片也能把当前读数带入追问，重新打开后从头开始。

以下两张图都用 `flow`。模型只提供工位、连接和时间等配置，插件负责计时、调度和绘制。第一张是合流的分拣线，第二张是三个取餐台共用一个等候队列。

````markdown
```widget
{"type":"flow","mode":"line","entry":"入口 A","exit":"出口 B","interval":1,"travel":0.6,"capacity":3,
 "stations":[{"id":8,"name":"打包","seconds":1.5},
             {"id":17,"name":"扫码","seconds":0.8,"next":[8]},
             {"id":43,"name":"扫码","seconds":2.4,"next":[8]}]}
```

```widget
{"type":"flow","mode":"queue","interval":1.5,"autoplay":false,
 "stations":[{"id":"C","name":"取餐台","seconds":6},
             {"id":"A","name":"取餐台","seconds":3},
             {"id":"B","name":"取餐台","seconds":4}]}
```
````

- **流水线**按 `next` 连接，输入顺序不限。入口自动向空闲的首站供件，入口、出口名不占工位。多个后继择一分流，优先选择在途和工位内件数之和较小的可用支路。单条传送带先进先出，合流按到达时间、再按件号接收。不同支路的工件可以先后超越。「工位内」含加工中和完工待转出的工件，「在途」含带上等待交接的工件。堵塞会暂停该站的取件、加工和转出，已经在途的工件可以到达后等待。
- **排队**省略 `next`。按到达顺序轮流分给空闲窗口，点击窗口停办或恢复，停办时保留原来的服务进度。占用率按实际处理时间除以模拟总时间计算，等待和停机都不计入。
- **时间**以秒为单位，最多一位小数。首件在 0.1 秒到达。到达间隔 `interval` 为 0.1–30，单站耗时 `seconds` 为 0.1–120，传送耗时 `travel` 为 0.1–10。默认进入视口后运行，可设 `autoplay:false`。单步前进 0.1 秒并暂停。复位会清空计数和日志、解除停机并暂停。
- **规模**为 1–24 站、最多 36 条传送带，单带容量 `capacity` 为 1–6 件。入口等候人数不设队长上限，事件日志显示最近 48 条。窄屏可在图内滑动或用下拉框定位。循环返工、优先队列和多件组装请用自定义实验。

## 汉诺塔

```widget
{"type":"hanoi","disks":3}
```

支持 1–8 个盘，按最少步数从 A 借 B 移到 C。可以前后逐步查看，也可以自动播放。

## 二分查找与阻尼

````markdown
```widget
{"type":"binary-search","values":[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15],"target":11}
```

```widget
{"type":"damping","ratio":0.25}
```
````

二分查找接受 1–32 个非降序整数，闭区间取靠左的中点。阻尼演示从单位位移、零初速度开始，阻尼比可在 0 到 3 之间调节。它展示无外力的自由振动。

## 呼吸节奏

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

可用主题变量 `--ink`、`--muted`、`--line`、`--surface`、`--surface2` 和 `--accent`。让预览随内容撑高，给绘图区设置宽高比，控件自然换行。

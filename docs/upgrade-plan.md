# dsh-widget 升级方案 · 让需要操作的回答稳定出图

最初基于 dsh-widget v0.7.2 和 [DeepSeek Harness GenUI v0.15.5](https://github.com/pengyue-polaron/deepseek-harness-genui/tree/23d429a322cb39eb9c7f647a018a4b119ef4ffe6)。P0、P1 已有本地实现，P2 和下方量化目标仍为提案。对比依据是源码和本机宿主接口检查，尚未用同一模型做两款插件的触发率对照实验。

## 先看用户会得到什么

用户问「为什么阻尼增大会让振动更快消失？」时，即便没有说“画图”，回答也能附上一张可调阻尼的曲线。拖动后再问「把我现在这个值跟最初的对比」，模型能根据用户选择的参数更新原图。若修改失败，原图仍然可用。

这个体验需要分别解决三个问题：模型是否选择出图，生成的内容能否运行，成功的卡片是否留在回答里。只统计最后看到多少张卡，很难判断是哪一步出了问题。

## GenUI 为什么看起来总有界面

| 环节 | GenUI 的做法 | 我们可以借用的部分 |
| --- | --- | --- |
| 判断何时出图 | 在[宿主注册两段常驻提示](https://github.com/pengyue-polaron/deepseek-harness-genui/blob/23d429a322cb39eb9c7f647a018a4b119ef4ffe6/src/runtime.ts#L43-L47)。[触发规则](https://github.com/pengyue-polaron/deepseek-harness-genui/blob/23d429a322cb39eb9c7f647a018a4b119ef4ffe6/src/prompt.ts#L11-L21)覆盖关联选择、因果或空间关系、反复查看实时数据。简单问答、摘要、改写仍用文字。 | 我们也有[常驻提示](../src/host/index.ts)，但侧重用户主动要求演示。补上按任务意图选择组件的正反例。 |
| 交付组件 | 通过 [genui_create / genui_update](https://github.com/pengyue-polaron/deepseek-harness-genui/blob/23d429a322cb39eb9c7f647a018a4b119ef4ffe6/src/tools.ts#L320-L410) 提交文件并取得结构化结果。创建或更新返回 `ready` 且为 `embedded` 时，工具主动调用 `exec.concludeTurn()` 结束回合。 | 为常见图表提供一个简短的结构化工具，保留围栏兼容旧对话。 |
| 让结果留在对话里 | [记录本轮成功的创建、更新和回滚调用](https://github.com/pengyue-polaron/deepseek-harness-genui/blob/23d429a322cb39eb9c7f647a018a4b119ef4ffe6/src/client/turn-receipt.ts#L60-L107)，[在工具行与回答末尾展示](https://github.com/pengyue-polaron/deepseek-harness-genui/blob/23d429a322cb39eb9c7f647a018a4b119ef4ffe6/src/client/index.tsx#L837-L884)。没有成功记录时直接返回空。[按作品选择主卡](https://github.com/pengyue-polaron/deepseek-harness-genui/blob/23d429a322cb39eb9c7f647a018a4b119ef4ffe6/src/client/ledger.ts#L14-L34)，避免叠放两套交互界面。 | 工具行显示轻量状态，正文已有卡片就不追加。折叠工具记录、重新打开会话也能看到结果。 |
| 继续操作 | [按会话读回保存的数据](https://github.com/pengyue-polaron/deepseek-harness-genui/blob/23d429a322cb39eb9c7f647a018a4b119ef4ffe6/src/tools.ts#L411-L436)，[版本管理](https://github.com/pengyue-polaron/deepseek-harness-genui/blob/23d429a322cb39eb9c7f647a018a4b119ef4ffe6/src/artifacts/registry.ts#L218-L329)支持失败恢复。 | 我们已有按钮动作和本地缓存，缺少对话内统一的控件状态、稳定标识和版本回退。 |
| 生成质量 | [设计规范和交互约定](https://github.com/pengyue-polaron/deepseek-harness-genui/blob/23d429a322cb39eb9c7f647a018a4b119ef4ffe6/src/prompt.ts#L32-L56)配合[本地编译和依赖白名单](https://github.com/pengyue-polaron/deepseek-harness-genui/blob/23d429a322cb39eb9c7f647a018a4b119ef4ffe6/src/artifacts/builder.ts#L1-L20)。多文件 React 适合复杂表单与工作流。 | 为图例、单位、主控件和动态读数统一样式。继续用现成的三维、导图和函数渲染器，减少模型手写页面的机会。 |

**关键判断**　回答末尾的展示逻辑能提高已有应用的可见性。它无法把一条没有工具调用的纯文本回答变成应用。v0.7.2 的 [WidgetFence](../src/client/index.tsx) 依赖模型先写对围栏，[planRepair](../src/host/repair.ts) 只能检查已经出现的围栏。漏画与画错需要分开处理。

## 分阶段实施

### P0 · v0.8　让常见任务稳定出图

[宿主工具](../src/host/visual.ts)、[参数校验](../src/shared/render.ts) 和 [对话展示](../src/client/tool-card.tsx) 已接入。[自动化测试](../test/render-tool.test.mts) 覆盖三个偏好、失败回退、会话隔离、结果回放和重复展示。真实模型的出图率仍待测量。

1. 设置提供「优先可视化」「智能判断」「仅明确要求」三档，默认优先可视化。用户明确说只要文字、源码或文件时优先遵守。闲聊、翻译、简单查值、缺少关键数据时避免硬塞卡片。
2. 在宿主提示中放少量对照例子。问「振幅是什么」可用文字，问「振幅和频率分别怎样影响波形」优先双滑块曲线。显式画图请求优先级更高。简单预设直接给出最短写法，不强制先加载整份 Skill。
3. 提供一个只接收声明式数据的工具 `widget_render({id, title, spec})`。首批只接 `plot`、思维导图和内置三维预设，复用原有静态校验器。旧围栏、自定义 HTML 和脚本继续走原路径。宿主不得编译或执行模型脚本。
4. 客户端按会话、轮次、作品 ID 合并工具结果。优先保留正文中已有的同一卡片，成功结果缺少正文卡片时才挂到 `conversation.chat.turnTail`。工具行只保留摘要或定位按钮。不支持末尾插槽时回退到工具行，缺少工具服务时继续用围栏。工具失败时展示可恢复提示，绝不把空壳当作成功。仅在用户只要一张图、宿主确认已接收有效结果且没有其他任务时，才考虑调用 `exec.concludeTurn()`。多步骤任务要允许继续输出。
5. 仅对明确要求可交互结果、信息充分且整轮既无目标围栏也无成功工具结果的请求，尝试一次补发提示。与现有格式修复共用每回合一次的预算。取消、子会话、权限关闭、用户明确要求纯文字时跳过。隐式请求不自动重试。

本机 DSH Desktop 0.3.0-rc.2 包内可见 `conversation.chat.turnTail` 列表插槽、`tool.call.toolview` 工具视图和 `concludeTurn()` 接口。当前用模拟事件验证了回放和去重，并在浏览器中操作过四种示例。仍需在桌面端实测工具折叠、会话重开和跨版本行为。

### P1 · v0.9　让下一轮能接着改

- [本地快照](../src/client/selection-store.ts) 按会话、工具调用和图形内容区分。曲线和阻尼保存参数与固定读数位置，算法保存步骤，导图保存展开节点与讲解进度。原生 JSON 围栏通过首行的 `id=...` 标识作品。拖动只更新画面，松手合并写入。程序控件只保存数值和枚举。
- [追问](../src/client/draft.ts) 使用 DSH 的输入框追加接口。只在用户点击时向同一会话追加可编辑草稿，不自动发送。旧宿主提供复制选项。沿用 `widget_render`，不提供能遍历或静默读取本地选择的工具。
- [版本检查](../src/shared/revision.ts) 只绑定当前用户消息中的唯一引用。目标 ID 和版本须匹配。模型省略 `baseVersion` 时可以从本轮同 ID 引用中补全。客户端另外核对会话、版本、一次性标识和本地编辑状态。只对原生声明式工具图做[试渲染与撤销](../src/client/selection-frame.tsx)，校验失败、超时或渲染出错时保留原图。
- [工具回归](../test/revision.test.mts) 与[界面回归](../test/selection-flow.test.mts) 覆盖跨会话、工具行移交、重复提交、并发编辑、撤销和存储降级。浏览器验证使用打包后的客户端和模拟的 DSH 插槽。正式发布前仍需用真实桌面会话验证模型生成与草稿操作。非默认的 PTC 间接调用暂不支持带版本更新。

### P2 · v1.0　把稳定体验做成内置组件

- 优先增加对比曲线、参数实验、时间轴、分步讲解和条件选择。主题、控件分组、单位、图例、暂停和复位交给前端。先用内置组件解决高频需求，再评估复杂 React 页面。
- 保持对话内预览为默认入口。仅在内容确实需要更大空间时提供侧栏，并复用同一状态。折叠、切换代码和离屏时暂停，避免多份 WebGL 场景同时运行。
- 保留桌面端现有权限控制。暂不引入本地服务、外部请求代理或全局工具调用限制。GenUI 的[访问边界](https://github.com/pengyue-polaron/deepseek-harness-genui/blob/23d429a322cb39eb9c7f647a018a4b119ef4ffe6/SECURITY.md)和[检索预算](https://github.com/pengyue-polaron/deepseek-harness-genui/blob/23d429a322cb39eb9c7f647a018a4b119ef4ffe6/src/runtime/discovery-budget.ts#L83-L94)有各自的适用范围。

## 如何判断值得升级

固定同一个 DSH 版本、模型、权限和采样设置，分别只启用一款插件。比较当前版本、P0 原型和 GenUI。准备 40 道基线题，每题独立跑 3 次。失败也计入分母，记录首个可操作画面的等待时间、输出 token、补发次数和结果。下列数值是候选验收门槛。

| 分组 | 题数 | 验收方法 |
| --- | ---: | --- |
| 明确要求画图 | 10 | 30 次里至少 29 次出现可操作的正确组件 |
| 隐含可视化需求 | 10 | 30 次里至少 24 次提供与问题相关、交互有用的组件 |
| 普通文字任务 | 10 | 30 次里至多 1 次无关出图，明确要求纯文字时零出图 |
| 连续修改与恢复 | 10 | 分别检查追问、折叠、重开和失败回退。同一作品只有一张活动卡，跨会话串数据为零 |

每次出图还要实操一次主控件，确认预期画面或数值发生变化。仅出现代码块、空白容器、静态截图和错误提示都不计成功。首轮先单独试验触发提示与展示位置，再决定是否引入额外的补发调用。

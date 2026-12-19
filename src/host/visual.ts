import { prepareCard, TOOL, type Card } from '../shared/render.ts'

export type Mode = 'visual' | 'auto' | 'explicit'
export const choice: Record<Mode,string> = {
  visual:'优先可视化。即使用户没有说“画图”，解释参数变化、空间运动、知识结构、因果对比时，只要动手操作有帮助，主动配一张可操作的图。例如问“阻尼为什么让振动越来越弱”就给可调阻尼曲线。',
  auto:'智能判断。仅当用户明确要求，或存在难以用文字说明的因果、空间关系以及需要反复比较的参数时出图。',
  explicit:'仅明确要求。只在用户明确要求图形、交互、动画、演示或修改已有图形时出图，其余使用文字。',
}

export const renderTool = {
  name: TOOL,
  description:'在当前对话中直接交付交互图。支持连续函数曲线、可折叠思维导图、三叶结及日地月三维预设。输入声明式 JSON，不接受脚本。',
  guidance: {
    order:'STRUCTURED_OUTPUT',
    text:`当任务适合出图，以下三类优先直接调用 widget_render，无需加载技能，无需再输出同一围栏。一个图用一个 id，同轮修改沿用 id。需要的解释放在调用前，只有图是最后一项交付时才设 finish=true。校验失败按提示修正一次。其余图形按 widget 技能使用围栏。
spec 示例：
曲线 {"type":"plot","expr":"a*sin(x)","xMin":-6.28,"xMax":6.28,"yMin":-3,"yMax":3,"params":[{"name":"a","label":"振幅","min":0,"max":3,"value":1}]}。最多四个滑块，参数必须用于表达式，避开 x、pi、e。乘法写 *，幂写 ^，负二次项写 -(x^2)。调振幅时固定纵轴范围。
导图 {"type":"mindmap","root":"摄影","branches":[{"label":"曝光","items":["光圈","快门"]},{"label":"构图","items":["三分法","留白"]}]}。总节点不超过40。
三维 {"preset":"knot"} 或 {"preset":"solar"}。需要其他模型或专门控件时用 widget-3d 围栏。`,
  },
  parameters:{
    type:'object', additionalProperties:false, required:['id','title','spec'],
    properties:{
      id:{type:'string',description:'本轮图形标识，用简短英文，如 wave'},
      title:{type:'string',description:'简短图名，最多40字符'},
      spec:{type:'object',additionalProperties:true,description:'plot 或 mindmap 对象，或只有 preset 字段的三维预设。直接传对象。'},
      finish:{type:'boolean',description:'仅当已经完成全部用户要求并以此图结束回复时设为 true。默认 false。'},
    },
  },
  output:{
    schema:{type:'object',additionalProperties:false,required:['card','id','title','kind','code'],
      properties:{card:{type:'string'},id:{type:'string'},title:{type:'string'},kind:{type:'string'},code:{type:'string'}}},
    presentationMeta: (_args:unknown, card:Card) => card,
    render: (_args:unknown, card:Card) => [{type:'text',text:'[widget:ok] '+card.id+' 已提交到对话，无需重复输出此图。'}],
  },
  async execute(args:unknown, exec:{concludeTurn?:()=>void; signal?:AbortSignal}) {
    exec.signal?.throwIfAborted()
    const card = prepareCard(args)
    if (typeof card === 'string') throw new Error('[widget:invalid] '+card)
    if ((args as {finish?: boolean}).finish === true) exec.concludeTurn?.()
    return card
  },
}

function intentText(request:string) {
  return request.replace(/(?:不要|无需|不需要|不用|不|别)(?:创建|生成|写入|保存|导出|下载|提供|给)?(?:任何)?(?:文件|源码|代码|截图|视频)/g,'')
}

export function textOnly(request:string) {
  return /(?:不要|无需|不需要|别|不用|禁止).{0,8}(?:画|图|动画|组件|控件|可视化|演示|交互|工具)|只(?:用|要|给|需|想|输出|返回|提供|写|看|需要|想要){0,3}(文字|文本|解释|代码|口述)|纯文|源码|源代码|文件|导出|下载|截图|视频|翻译|改写|\b(?:no|without|don't|do not)\b.{0,12}(chart|diagram|widget|draw|plot|graph)|\b(text|code) only\b/i.test(intentText(request))
}

// An implicit preference never spends an extra model step.
export function missingVisual(request:string, answer:string) {
  if (!request || !answer || request.length > 1200 || textOnly(request)) return false
  if (/```|不要|无需|不需要|别画|不用画|(?:如何|怎么|教我).{0,5}(?:画|绘制|生成|做)|需要哪些|有什么用|[不无]法|不想|不画|不出图|how (?:do I|to) (draw|plot)/i.test(intentText(request))) return false
  if (/```|!\[|请.{0,8}(提供|补充|确认|告诉)|缺少|无法|不能|不支持|权限|关闭|请问|\b(?:cannot|unable|missing|denied|provide)\b|[?？]\s*$/i.test(answer)) return false
  return /(?:画|绘制|生成|做|展示|整理成|演示|用一[张幅条个]|给我一[张幅条个]).{0,36}(?:函数图|曲线|思维导图|脑图|可交互图|交互式图|三叶结|日地月)|(?:draw|plot|create|show).{0,35}(?:curve|graph|mind ?map|trefoil|interactive plot)/i.test(request)
}

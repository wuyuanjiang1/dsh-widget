import { hanoiMoves } from '../shared/hanoi.ts'
import { marker, sharedRevision } from '../shared/revision.ts'
import { prepareCard, TOOL, type Card } from '../shared/render.ts'
import { compileExpr, plotValue, type Plot } from '../shared/protocol.ts'

export type Mode = 'visual' | 'auto' | 'explicit'
export const choice: Record<Mode,string> = {
  visual:'优先可视化。用户即使没说“画图”，讲解参数变化、方案对比、算法步骤、知识结构、空间关系和运动时，优先在正文旁主动配一张可操作的图。能调参就让用户调参，能逐步推演就让用户切换步骤，知识结构和因果取舍可用双侧导图。不要用字符画或代码框代替可用的交互演示。',
  auto:'智能判断。仅当用户明确要求，或存在难以用文字说明的因果、空间关系以及需要反复比较的参数时出图。',
  explicit:'仅明确要求。只在用户明确要求图形、交互、动画、演示或修改已有图形时出图，其余使用文字。',
}

export type RenderContext = {
  agent?:{session?:{id?:unknown}}
  callId?:string
  concludeTurn?:()=>void
  signal?:AbortSignal
}

// Only the validated arithmetic grammar is evaluated.
// No labels, free text, program source or script enter the receipt.
function initialReading(card:Card) {
  if (card.kind!=='plot') return null
  const spec:Plot=JSON.parse(card.code)
  if (spec.at===undefined && !spec.compare) return null
  const x=spec.at??spec.xMax
  const params=spec.params??[]
  const names=params.map(p=>p.name)
  const vars={...Object.fromEntries(params.map(p=>[p.name,p.value])),x}
  const main=compileExpr(spec.expr,names)
  const other=spec.compare ? compileExpr(spec.compare,names) : null
  const a=main(vars)
  const b=other ? other(vars) : null
  const gap=a===null || b===null ? null : Math.abs(a-b)
  const description=`图中初始读数（按显示精度）x=${x}，实线 expr=${plotValue(a)}`+
    (spec.compare?`，虚线 compare=${plotValue(b)}，绝对差=${plotValue(gap)}`:'')
  // Include an exact integer crossover only when the ordering reverses.
  // This is a local reading, never a claim of a unique root or future trend.
  let crossing=''
  if (other && Number.isSafeInteger(spec.xMin) && Number.isSafeInteger(spec.xMax)
      && spec.xMax-spec.xMin<=100) {
    let previous:number|null=null, tied:number|null=null
    for (let at=spec.xMin;at<=spec.xMax;at++) {
      const input={...vars,x:at}
      const first=main(input), second=other(input)
      if (first===null || second===null) { previous=tied=null; continue }
      const sign=Math.sign(first-second)
      if (tied!==null && sign!==0 && previous===-sign) {
        crossing=`整数点核对：x=${at-1} 两者均为 ${plotValue(tied)}，x=${at} 实线 expr=${plotValue(first)}，虚线 compare=${plotValue(second)}。`
        break
      }
      if (sign===0 && previous && tied===null) tied=first
      else { previous=sign; tied=null }
    }
  }
  return {description,crossing,main:plotValue(a),gap:gap===null?null:plotValue(gap)}
}

export function canEndWithCard(request:string, text:string, card:Card) {
  // A preamble or a code block is insufficient. When uncertain, just let the
  // host run the usual next step after tool delivery. Never send a repair here.
  const body = text.replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)/g,'').replace(/[*_#>]/g,'').trim()
  const graphicOnly = /(?:(?:只|仅)(?:要|给|需|输出|展示|返回|显示)我?(?:一张|一个|这张)?(?:交互式?|可交互的?)?(?:图形?|曲线|图表|思维导图|演示)|\b(?:chart|plot|diagram|visual) only)[。！!.\s]*$/i
  if (graphicOnly.test(request) && !/(?:为什么|为何|如何|多少|分析|原因|结论|提示|数值|步骤|解释|并说|另|还要|\b(?:why|how|explain|and)\b)/i.test(request)) return true
  if (!/[\p{L}\p{N}]/u.test(body) || /^(?:好[的啊]?|可以|当然|ok|sure)[。.!！]?$/i.test(body)) return false
  if (/^(?:好的?[，,。！! ]*)?(?:我来|我会|下面|请看|给你|这里|这就|先来|看这|let me|here(?:'s| is))[^。！？.!?\n]{0,42}[：:。.!！]?$/i.test(body)) return false
  if (/(?:多少|差额|几(?:次|年|天|元|倍)|\bhow (?:much|many)\b)/i.test(request)) {
    if (!/\d/.test(body)) return false
    const reading=initialReading(card)
    // A supplied formula can be right while the model's mental arithmetic is
    // wrong. If the expected value is absent, give the host a chance to finish
    // the answer with the actual numbers, without issuing a repair message.
    if (reading) {
      const expected=reading.gap!==null && /差|difference/i.test(request) ? reading.gap : reading.main
      const numbers=body.replace(/(\d)[,，](?=\d{3}\b)/g,'$1').match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)??[]
      if (!numbers.some(n=>Number(n)===Number(expected))) return false
    }
  }
  return true
}

const guidance = `任务适合交互图时，优先调用 widget_render，无需加载技能。只提示图上实际有的操作。按题意选择一次交付：
• 具体函数值或方案差额：先用 plot 指定 at 并设 finish=false，不要心算或提前报数。工具已交付图，读取返回值后只写正文，给出数值、单位和原因。不要为了结束再次调用工具。
• 一般解释题：先用正文回答原问题，再调用一次工具，设 finish=true。用户只要图时省略正文。
同轮改图沿用 id。成功后不重复正文、工具或围栏。校验失败最多修正一次，仍失败改用围栏。用户指定围栏或需其他自定义图形时直接按 widget 技能输出围栏。
收到「【图表 …】」引用时，以用户附上的当前读数为准。只问原因或差异就直接解释，不重复出图。明确要求修改时沿用引用中的 id，baseVersion 填 v 后的整数，spec 给出完整新图，沿用未要求改变的参数。改图时只讲变化和观察点，客户端尚需验证，切勿声称已经替换成功。不要复述引用码。另画一张时换新 id。没有唯一引用或另画新图时省略 baseVersion。
spec 直接传对象，数字不要带单位。
• 解释正弦波振幅、频率与相位时直接用 {"type":"sine"}。内置三个滑块，式子为 A*sin(2*pi*f*x+p)，频率 f 的单位是每单位时间的周期数。指定其他范围才改用 plot，普通频率 f 和角频率 ω=2πf 不混用。
• 连续函数 {"type":"plot","expr":"a*sin(x)","xMin":-6.28,"xMax":6.28,"yMin":-3,"yMax":3,"params":[{"name":"a","label":"振幅","min":0,"max":3,"value":1}]}。自变量 x，乘法写 *，幂写 ^。最多四个滑块，都要用于表达式，避开 x、pi、e。比较振幅时固定纵轴。单曲线调参后才出现初始值虚线。
• 比较两种变化趋势用同图双曲线 {"type":"plot","expr":"500*1.08^x","compare":"500*(1+0.08*x)","label":"复利","compareLabel":"单利","xMin":0,"xMax":12,"at":10}。at 设为题目所问的横坐标，显示两值和差。省略 yMin、yMax 自动适配两条曲线。
• 自由振动 {"type":"damping","ratio":0.25}。从静止释放，调阻尼比 0–3，对比欠阻尼、临界和过阻尼。
• 二分查找 {"type":"binary-search","values":[2,4,8,12,17,23,29,33],"target":23}。传题目中的升序整数数组，最多 32 项，下标从 0 起，闭区间取偏左中点。点「上一步」「下一步」回看，直接点数组里的数字换目标。
• 汉诺塔 {"type":"hanoi","disks":3}。1–8 个盘从 A 借 B 移到 C。先设 finish=false，按返回的步数和顺序讲解。小盘在上，盘 1 最小。可逐步回放或自动播放。
• 概念关系、学习路径或利弊对照 {"type":"mindmap","root":"摄影","branches":[{"label":"曝光","items":["光圈","快门"]},{"label":"构图","items":["三分法","留白"]}]}。建议 3–6 支，每支 2–4 项，含根和分支最多 64 个节点。
• 三维仅传 preset。日地月和四季 {"preset":"solar"}，点击二分二至比较南北纬 40° 昼长。仅用单平面切正方体时选 {"preset":"cube-section"}，点形状按钮切换示例。滑块只平移当前切面，默认方向 x+y+z=d 只能切出三角形和六边形（如 d=0.5、1.5），四边形和五边形需换方向。三叶结 {"preset":"knot"}。
• 正八面体或两个正四棱锥共底拼合 {"preset":"octahedron"}，拖动拆解或播放，公共底面不算外表面。正方体交错四顶点构成内接正四面体用 {"preset":"cube-tetrahedron"}，只支持旋转、缩放、切换外框和复位，没有拆解动画。勿用截面代替。
• 两个同心等大正方形绕中心旋转重叠用 {"preset":"square-overlap"}，滑块 0°–90°、点「正上方」或「斜着看」，播放在 0° 和 90° 间往返，点 45° 定格。45° 交集为正八边形，占单张面积 2(√2−1) ≈ 82.84%。
其他三维用 widget-3d 围栏，优先场景数据或 DSH3D.show(model)。自建页面先写控件再绑定事件，视角和参数变化时同步重绘、更新读数，按最大位移取景。320px 下所有图形、底座及描边均留在列内。`

// Answer from the same legal moves as the card. Bound the receipt for large puzzles.
function hanoiReading(card:Card) {
  if (card.kind!=='hanoi') return ''
  const {disks}=JSON.parse(card.code)
  const moves=hanoiMoves(disks)
  const trace=disks<=4 ? moves.map(({disk,from,to})=>disk+'号 '+from+'→'+to).join('，')+'。' : ''
  return '最少 '+moves.length+' 步。盘 1 最小，小盘始终在大盘上方。'+trace
}

export function createRenderTool(turnOf:(exec:RenderContext)=>{request:string;text:string}|undefined) {
  return {
    name: TOOL,
    description:'在当前对话中直接交付交互图。支持函数对比、阻尼振动、二分查找、汉诺塔、思维导图、四季与日地月、正方体截面、正八面体、内接四面体、正方形旋转重叠、三叶结。输入声明式 JSON。',
    guidance: {order:'STRUCTURED_OUTPUT',text:guidance},
    parameters:{
      type:'object', additionalProperties:false, required:['id','title','spec'],
      properties:{
        id:{type:'string',description:'本轮图形标识，用简短英文，如 wave'},
        baseVersion:{type:'integer',description:'仅修改本条用户消息所引用的图时填写版本正整数，沿用原 id。'},
        title:{type:'string',description:'简短图名，最多40字符'},
        spec:{type:'object',additionalProperties:true,description:'type 为 plot、sine、damping、binary-search、hanoi、mindmap 的对象，或只有 preset 字段的三维预设。直接传对象。'},
        finish:{type:'boolean',description:'仅当正文已完整回答问题，或用户明确只要图时设 true。默认 false，图已交付，无需再调用一次。'},
      },
    },
    output:{
      schema:{type:'object',additionalProperties:false,required:['card','id','title','kind','code'],
        properties:{card:{type:'string'},id:{type:'string'},title:{type:'string'},kind:{type:'string'},code:{type:'string'},
          update:{type:'object',additionalProperties:false,required:['baseVersion','token'],
            properties:{baseVersion:{type:'integer'},token:{type:'string'}}}}},
      presentationMeta: (_args:unknown, card:Card) => card,
      render: (_args:unknown, card:Card) => {
        const reading=initialReading(card)
        const action=card.update?' 已提交更新。客户端核对版本并预览成功后才替换原图。只解释图上要观察的变化，不要宣称已经替换。':' 已出图。'
        return [{type:'text',text:'[widget:ok] '+card.id+action+hanoiReading(card)+
          (reading?reading.description+'。'+reading.crossing+'按读数核对所问位置和数值，若前文有误请纠正。只报题目所问的数值。解释趋势用原公式，勿另举未经核算的年份、增量或增长率。':'')+
          '无需再调用工具确认。已答完或用户只要图时直接结束，否则只用正文补上答案。'+
          (card.update?'\n'+marker(card.id,card.update):'')}]
      },
    },
    async execute(args:unknown, exec:RenderContext) {
      exec.signal?.throwIfAborted()
      if (!args || typeof args!=='object' || Array.isArray(args)) throw new Error('[widget:invalid] 需要图表对象')
      const {baseVersion,...input}=args as Record<string,unknown>
      const card = prepareCard(input)
      if (typeof card === 'string') throw new Error('[widget:invalid] '+card)
      const turn=turnOf(exec)
      const update=turn && sharedRevision(turn.request,card.id)
      if (baseVersion!==undefined && (!update || (baseVersion!==update.baseVersion && baseVersion!==String(update.baseVersion)))) {
        throw new Error('[widget:invalid] 当前用户消息没有匹配的图表引用或版本。保留原图，不要重试覆盖。')
      }
      if (update && card.kind==='scene') throw new Error('[widget:invalid] 三维预览请另取 id 创建，不可覆盖原图')
      if (update) card.update=update
      if (input.finish===true && turn && canEndWithCard(turn.request,turn.text,card)) exec.concludeTurn?.()
      return card
    },
  }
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

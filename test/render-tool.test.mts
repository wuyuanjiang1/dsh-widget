import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { apply, Config } from '../lib/index.js'
import { canEndWithCard, type createRenderTool } from '../src/host/visual.ts'
import type { widgetTurns } from '../src/client/tool-card.tsx'
import { compileExpr, validateWidget } from '../src/shared/protocol.ts'
import { validateFenceBody } from '../src/host/repair.ts'
import { receipt } from '../src/shared/render.ts'

function setup(visualMode?:string) {
  const events = new Map()
  let prompt = ''
  let tool!:ReturnType<typeof createRenderTool>
  apply({
    inject(keys:string[],fn:Function) {
      if (keys.includes('tools')) fn({tools:{register(t:typeof tool){ tool=t }}})
    },
    systemPrompt:{ getSectionOrder:()=>0, section:({text}:{text:string})=>{prompt=text} },
    on:(event:string, fn:Function)=>events.set(event,fn),
    logger:{warn:assert.fail},
  }, visualMode ? {visualMode} : undefined)
  return {events,prompt,tool}
}
const {prompt,tool,events}=setup()
assert.equal(Config({}).visualMode,'visual')
assert.match(prompt,/优先可视化/)
assert.equal(setup('oops').prompt,prompt)
assert.match(setup('auto').prompt,/智能判断/)
assert.match(setup('explicit').prompt,/仅明确要求/)
assert.equal(tool.name,'widget_render')
// Every copyable JSON object in the active tool guidance must survive dispatch
// and a replay from the history even on hosts that do not save presentationMeta.
const kinds=new Set()
for(const [,raw] of tool.guidance.text.matchAll(/(\{.+?\})(?=[，。])/g)) {
  const spec=JSON.parse(raw)
  const args={spec,title:'示例',id:'a'}
  const card=await tool.execute(args,{})
  if (spec.type==='flow') {
    const reply=tool.output.render(args,card)[0].text
    assert.match(reply,/单步.*0\.1 秒/)
    assert.match(reply,/复位.*清零并暂停/)
    assert.match(reply,spec.mode==='line'?/工位分流 1 处（5）.*模拟堵塞.*清障/:/点击窗口停办或恢复/)
  }
  kinds.add(spec.type || spec.preset)
  assert.deepEqual(receipt(card,[]),card)
  assert.deepEqual(receipt(null,tool.output.render(args,card),JSON.stringify(args)),card)
  if (spec.type) assert.equal(validateFenceBody(raw).ok,true)
}
assert.deepEqual(kinds,new Set(['plot','sine','mindmap','pinout','flow','binary-search','damping','knot','solar','cube-section','hanoi','octahedron','cube-tetrahedron','square-overlap']))

// A prediction must come from the same simulation as the actual card.
const scan={id:'scan',title:'分拣',spec:{type:'flow',mode:'line',interval:0.5,travel:0.6,capacity:3,
  stations:[{id:17,seconds:0.8,next:[8]},{id:43,seconds:2.6,next:[8]},{id:8,seconds:1.4}]}}
const scanCard=await tool.execute(scan,{})
const scanText=tool.output.render(scan,scanCard)[0].text
assert.match(scanText,/入口直接供给 17、43/)
assert.match(scanText,/预演.*第 30 秒时，累计投入 60，等候 31，在途 6，工位内 3，成品 20/)
assert.match(scanText,/加工中 2 件、待转出 1 件/)
assert.match(scanText,/最早达到容量（3 件）的传送带为 17→8，时间 5\.1 秒/)
assert.equal(canEndWithCard('哪条带先满，具体第几秒？','43 号先满。',scanCard),false)
assert.equal(canEndWithCard('只要一张图','',scanCard),true)
const slow={...scan,spec:{...scan.spec,interval:30}}
assert.match(tool.output.render(slow,await tool.execute(slow,{}))[0].text,/没有传送带达到容量/)
const desk={id:'desk',title:'等候',spec:{type:'flow',mode:'queue',interval:1.5,autoplay:false,
  stations:[{id:'A',seconds:5},{id:'B',seconds:8}]}}
const deskText=tool.output.render(desk,await tool.execute(desk,{}))[0].text
assert.match(deskText,/点「运行」开始.*第 30 秒时，总到达 20，等候 10，服务中 2，离开 8/)
assert.doesNotMatch(deskText,/传送带|在途/)
assert.match(deskText,/上次到达在 28\.6 秒，下次到达在 30\.1 秒/)

assert.equal(compileExpr('-x^2+a1',['a1'])({x:3,a1:2}),-7)
assert.equal(compileExpr('(-x)^2',[])({x:3}),9)
assert.equal(compileExpr('2^-2',[])({}),0.25)
assert.equal(compileExpr('2^3^2',[])({}),512)
const plot={id:'wave',title:'振动',spec:{type:'plot',expr:'a*sin(x)',xMin:-6,xMax:6,
  params:[{name:'a',label:'振幅',min:0,max:3,value:1}]}}
const map={id:'study',title:'摄影基础',spec:{type:'mindmap',root:'摄影',branches:[
  {label:'曝光',items:['快门','光圈']},{label:'构图',items:['留白','三分法']}]}}
const solar={id:'orbit',title:'日地月',spec:{preset:'solar'}}
// The pinout is one deliverable. A text-only instruction here would override
// the skill precisely when the model is about to produce the experiment.
const pins={id:'pins',title:'接线',spec:{type:'pinout',chip:'ADC0809-N',package:'PDIP-28'}}
const pinCard=await tool.execute(pins,{})
const pinResponse=tool.output.render(pins,pinCard)
assert.match(pinResponse[0].text,/另需实验.*widget-html/)
assert.doesNotMatch(pinResponse[0].text,/只用正文/)
assert.deepEqual(receipt(null,pinResponse,JSON.stringify(pins)),pinCard)
assert.ok(typeof pinCard!=='string' && pinCard.kind==='pinout')
assert.equal(canEndWithCard('给我一张 ADC0809-N 的 PDIP-28 可点引脚图，只要图，不要电压仿真。','',pinCard),true)
assert.equal(canEndWithCard('请给可点击的管脚图和八路采集实验。','接线表已附。',pinCard),false)
assert.equal(canEndWithCard('一起做引脚图和转换过程。','8 脚是 D3。',pinCard),false)
assert.equal(canEndWithCard('标出地址线并解释用途。','地址线选择输入通道。',pinCard),true)
const graphResponse=tool.output.render(plot,await tool.execute(plot,{}))
assert.match(graphResponse[0].text,/只用正文/)
assert.doesNotMatch(graphResponse[0].text,/widget-html/)

let finished=0
const exec={concludeTurn:()=>finished++}
const wave=await tool.execute(plot,exec)
// Reproduce the quoted numbers from the DSH damped-oscillation call.
const damped={id:'damping',title:'阻尼振动',spec:{
  type:'plot',expr:'exp(-b*x)*cos(x)',xMin:'0',xMax:'30',yMin:'-1.2',yMax:'1.2',
  params:[{name:'b',min:'0',max:'1',value:'0.15'}],
}}
const dampedCard=await tool.execute(damped,exec)
const normalized=JSON.parse(dampedCard.code)
assert.deepEqual(normalized,{
  type:'plot',title:damped.title,expr:damped.spec.expr,xMin:0,xMax:30,yMin:-1.2,yMax:1.2,
  params:[{name:'b',label:'b',min:0,max:1,value:0.15,step:0.01}],
})
assert.equal(validateFenceBody(JSON.stringify(damped.spec)).ok,true)
assert.deepEqual(receipt(dampedCard,[]),dampedCard)
assert.deepEqual(receipt(null,tool.output.render(damped,dampedCard),JSON.stringify(damped)),dampedCard)
const time=await tool.execute({...damped,spec:{...damped.spec,expr:'exp(-b*t)*cos(t)'}},exec)
assert.deepEqual(time,dampedCard)
const namedTime=await tool.execute({...plot,spec:{...plot.spec,expr:'sin(t*x)',params:[{...plot.spec.params[0],name:'t'}]}},exec)
assert.equal(JSON.parse(namedTime.code).expr,'sin(t*x)')
const onlyInComparison=await tool.execute({...plot,spec:{...plot.spec,expr:'sin(x)',compare:'a*x',at:'0'}},exec)
assert.equal(JSON.parse(onlyInComparison.code).at,0)
assert.equal(compileExpr('.5*x',[])({x:3}),1.5)
// Reproduce the fixed-price plan and the ordinary/angular frequency mismatch.
const horizontal=await tool.execute({...plot,spec:{type:'plot',expr:18,compare:'6+2*x',xMin:0,xMax:12,at:6}},exec)
assert.equal(JSON.parse(horizontal.code).expr,'18')
assert.deepEqual(receipt(horizontal,[]),horizontal)
const describe=(card:typeof wave)=>tool.output.render({},card)[0].text
assert.match(describe(horizontal),/x=6，实线 expr=18，虚线 compare=18，绝对差=0/)
assert.doesNotMatch(describe(wave),/初始读数/)
const rates=await tool.execute({...plot,spec:{type:'plot',expr:'16*x',compare:'45+7*x',xMin:0,xMax:12,at:9}},exec)
assert.match(describe(rates),/x=9，.*绝对差=36。.*x=5 两者均为 80，x=6 实线 expr=96，虚线 compare=87/)
for(const [expr,compare,xMax] of [['(x-2)^2','0',10],['x-5','0',101],['1/(x-5)','0',10]]) {
  const check=await tool.execute({...plot,spec:{type:'plot',expr,compare,xMin:0,xMax,at:1}},exec)
  assert.doesNotMatch(describe(check),/整数点核对/)
}
const hanoi=await tool.execute({...plot,spec:{type:'hanoi',disks:3}},exec)
assert.match(describe(hanoi),/最少 7 步.*1号 A→C，2号 A→B，1号 C→B，3号 A→C，1号 B→A，2号 B→C，1号 A→C/)
for(const spec of [{type:'hanoi'},{type:'hanoi',disks:0},{type:'hanoi',disks:9},{type:'hanoi',disks:2.5},
    {type:'hanoi',disks:3,extra:true},{preset:'octahedron',spin:true},{preset:'cube-tetrahedron',objects:[]},{preset:'square-overlap',angle:45}]) {
  await assert.rejects(tool.execute({...plot,spec},exec),/widget:invalid/)
  assert.equal(receipt({...hanoi,code:JSON.stringify(spec)},[]),null)
}
const saving='10000*1.05^x', simple='10000*(1+0.05*x)'
for(const [expr,compare] of [[saving,simple],[simple,saving]]) {
  const spec={type:'plot',expr,compare,label:'不要回传标签',xMin:0,xMax:30,at:'20'}
  const result=await tool.execute({...plot,spec},exec)
  const msg=describe(result)
  assert.match(msg,/x=20，.*绝对差=6532\.98。/)
  assert.match(msg,expr===saving?/expr=26532\.98，虚线 compare=20000/:/expr=20000，虚线 compare=26532\.98/)
  assert.doesNotMatch(msg,/不要回传标签|10000\*|1\.05\^/)
  const request='20 年后复利与单利相差多少？'
  assert.equal(canEndWithCard(request,'差额是 13,065.95 元。',result),false)
  assert.equal(canEndWithCard(request,'最后差了 6,532.98 元。',result),true)
  assert.equal(canEndWithCard('请只给图','',result),true)
}
const coffee=await tool.execute({...plot,spec:{type:'plot',expr:'20+a*0.5^(x/10)',xMin:0,xMax:60,at:30,
  params:[{name:'a',min:0,max:100,value:70}]}},exec)
assert.match(describe(coffee),/x=30，实线 expr=28\.75。/)
assert.equal(canEndWithCard('半小时后是多少度？','半小时后为 28.75°C。',coffee),true)
assert.equal(canEndWithCard('半小时后是多少度？','初始温度是 90°C。',coffee),false)
const outside=await tool.execute({...plot,spec:{type:'plot',expr:'sqrt(x)',compare:0,xMin:-2,xMax:2,at:-1}},exec)
assert.match(describe(outside),/expr=未定义，虚线 compare=0，绝对差=未定义/)
assert.doesNotMatch(describe(outside),/NaN|Infinity/)
const atEnd=await tool.execute({...plot,spec:{type:'plot',expr:'x',compare:0,xMin:-2,xMax:2}},exec)
assert.match(describe(atEnd),/x=2，实线 expr=2，虚线 compare=0，绝对差=2/)
for (const value of [0,-5,1e-9,1e22]) {
  const fixed=validateWidget({type:'plot',expr:'x',compare:value,xMin:0,xMax:4})
  assert.ok(fixed.ok && fixed.widget.type==='plot')
  assert.equal(compileExpr(fixed.widget.compare!,[])({x:1}),value)
}
for (const bad of [true,false,[],null,{},NaN,Infinity,-Infinity]) {
  assert.equal(validateWidget({type:'plot',expr:bad,xMin:0,xMax:4}).ok,false)
}
const sineArgs={id:'sine',title:'振幅、频率和相位',spec:{type:'sine'}}
const sine=await tool.execute(sineArgs,exec)
assert.equal(sine.kind,'plot')
const sinusoid=JSON.parse(sine.code)
// Check the serialized HTML attributes with exact decimal units. Binary
// floating-point comparisons alone miss the last-step error in Chromium.
const phase=sinusoid.params[2]
const decimal=(n:number)=>{
  const [whole,fraction='']=String(n).split('.')
  return BigInt(whole+fraction.padEnd(20,'0'))
}
assert.equal(decimal(phase.min)+100n*decimal(phase.step),0n)
assert.equal(200n*decimal(phase.step),decimal(phase.max)-decimal(phase.min))
const old=JSON.parse(sine.code)
old.params[2].step=Math.PI/100
assert.deepEqual(receipt({...sine,code:JSON.stringify(old)},[]),sine)
const y=compileExpr(sinusoid.expr,sinusoid.params.map(p=>p.name))
for(const f of [.25,.5,1,2,4]) {
  assert.ok(Math.abs(y({x:.25/f,A:2,f,p:0})!-2)<1e-10)
  assert.ok(Math.abs(y({x:1/f,A:1,f,p:0})!)<1e-10)
  assert.ok(Math.abs(y({x:0,A:3,f,p:Math.PI/2})!-3)<1e-10)
}
assert.equal(validateFenceBody('{"type":"sine","expr":"x"}').ok,false)
for(const spec of [
  {...plot.spec,expr:'a*sin(b*x)'},{...plot.spec,expr:'a*t+x'},{...plot.spec,expr:'a*t',compare:'cos(x)'},
  {...plot.spec,expr:'a*sin(x)',compare:'z*x'},{...plot.spec,at:'-8'},{...plot.spec,at:' '},
  {...plot.spec,compareLabel:'对照'},{...plot.spec,compare:'cos(x)',compareLabel:' '},
  {...plot.spec,compare:'cos(x)',label:'w'.repeat(25)},{...plot.spec,compare:'x'.repeat(121)},
  {...plot.spec,expr:'sin(x)',params:[{...plot.spec.params[0],name:'sin'}]},
  {type:'damping',ratio:-.01},{type:'damping',ratio:'3.1'},{type:'damping',ratio:'0.2s'},{type:'damping',script:'bad'},
  ...[[],[1,3,2],[.1],['0x20'],[true],[100000],Array(33).fill(1)].map(values=>({type:'binary-search',values,target:1})),
  {type:'binary-search',values:[1],target:1.1},{type:'binary-search',values:[1],target:'-100000'},
]){
  await assert.rejects(tool.execute({...plot,spec},exec),/widget:invalid/)
  assert.equal(validateFenceBody(JSON.stringify(spec)).ok,false,JSON.stringify(spec))
}
const binaryArgs={id:'b',title:'查找',spec:{type:'binary-search',values:['-3',0,'0',2],target:'1'}}
const binary=await tool.execute(binaryArgs,exec)
assert.deepEqual(JSON.parse(binary.code).values,[-3,0,0,2])
const dampingArgs={id:'d',title:'自由振动',spec:{type:'damping'}}
const damping=await tool.execute(dampingArgs,exec)
assert.equal(JSON.parse(damping.code).ratio,.25)
assert.equal(receipt({...damping,kind:'plot'},[]),null)
assert.equal(receipt({...binary,code:JSON.stringify({...binaryArgs.spec,values:[3,2]})},[]),null)
const param={...damped.spec.params[0],value:' 0.15 ',step:'0.05'}
const mixed=await tool.execute({...damped,spec:{...damped.spec,xMax:30,params:[param]}},exec)
assert.equal(JSON.parse(mixed.code).params[0].step,0.05)
const legacy={...damped.spec,params:undefined,state:{controls:[{...param,kind:'slider',id:'b'}]}}
const parsed=validateWidget(legacy)
assert.ok(parsed.ok && parsed.widget.type==='plot')
assert.deepEqual(parsed.widget.params,JSON.parse(mixed.code).params)
for (const bad of ['', '  ', '0x10', '1s', 'NaN', 'Infinity', '1.0.0', '9'.repeat(400), null, false, [], {}]) {
  const spec={...damped.spec,xMin:bad}
  await assert.rejects(tool.execute({...damped,spec},exec),/plot\.xMin/)
  assert.equal(validateFenceBody(JSON.stringify(spec)).ok,false)
}
for (const bad of [{xMin:'9',xMax:'10',yMin:'2',yMax:'1'}, {xMax:'0'}, {xMax:'10001'},
  ...[{step:'0'},{step:'-1'},{step:'1px'},{value:'1.5'},{max:'0'},{min:' '}].map(p=>({params:[{...param,...p}]})),
]) await assert.rejects(tool.execute({...damped,spec:{...damped.spec,...bad}},exec),/widget:invalid/)
assert.equal(validateWidget({...damped.spec,xMin:'9',xMax:'10'}).ok,true)
const mind=await tool.execute(map,exec)
const orbit=await tool.execute(solar,exec)
assert.equal(JSON.parse(mind.code).nodes.length,7)
assert.equal(JSON.parse(mind.code).edges.length,6)
assert.deepEqual(receipt(mind,[]),mind)
for (const spec of [map.spec,{...map.spec,title:'摄影课'},JSON.parse(mind.code)]) {
  assert.equal(validateFenceBody(JSON.stringify(spec)).ok,true)
}
for (const spec of [{...map.spec,root:' '},{...map.spec,branches:[]},{...map.spec,title:9},
  {...map.spec,branches:[{label:'bad',items:[{}]}]},
  {...map.spec,branches:[{label:'too big',items:Array(63).fill('x')}]},
]) assert.equal(validateFenceBody(JSON.stringify(spec)).ok,false)
for (const total of [40,43,64]) {
  const branches=Array.from({length:10},(_,i)=>({label:'第'+i+'支',items:Array(Math.floor((total-11+i)/10)).fill('要点')}))
  const spec={...map.spec,branches}
  const large=await tool.execute({...map,spec},exec)
  assert.equal(validateFenceBody(JSON.stringify(spec)).ok,true)
  assert.deepEqual(receipt(large,[]),large)
  assert.equal(JSON.parse(large.code).nodes.length,total)
  assert.equal(validateFenceBody(JSON.stringify({...JSON.parse(large.code),layout:{kind:'tree'}})).ok,total<=40)
}
assert.equal(orbit.kind,'scene')
assert.equal((await tool.execute({...solar,spec:{preset:'knot'}},exec)).kind,'scene')
assert.equal(finished,0)
for(const spec of [
  {type:'program',src:'1'}, {html:'<script>'}, {preset:'solar',src:'0'}, {preset:'unknown'},
  {...plot.spec,expr:'a*unknown(x)'}, {...plot.spec,expr:'sin(x)'}, {...plot.spec,expr:'a*constructor(x)'}, {...plot.spec,xMin:9}, {...plot.spec,yMin:1,yMax:1},
  {...plot.spec,params:[...plot.spec.params,...plot.spec.params]},
  {...map.spec,branches:[{label:'a',items:Array(63).fill('b')}]},
]) await assert.rejects(tool.execute({...plot,spec,finish:true},exec),/widget:invalid/)
await assert.rejects(tool.execute({...plot,finish:true},{...exec,signal:AbortSignal.abort()}))
assert.equal(finished,0)
const next={...plot,spec:{...plot.spec,expr:'a*cos(x)'},finish:true}
const updated=await tool.execute(next,exec)
assert.equal(finished,0,'unknown session cannot finish the turn')
const content=tool.output.render(plot,wave)
assert.deepEqual(receipt(undefined,content,JSON.stringify(plot)),wave)
assert.equal(receipt(undefined,content,JSON.stringify(map)),null)
assert.equal(receipt({...orbit,code:'<script>alert(1)</script>'},content,JSON.stringify(plot)),null)
assert.equal(receipt({...wave,code:JSON.stringify({...plot.spec,expr:'bad(x)'})},content),null)

const text=(text:string)=>[{type:'text',text}]
const event=(type:string,data={})=>({type,data:{turn:1,...data}})
const call=(callId:string,args:unknown=plot)=>event('tool/call',{callId,name:tool.name,arguments:JSON.stringify(args)})
const result=(callId:string,meta:unknown=wave,isError=false,body=content)=>event('tool/result',{
  message:{source:{callId},isError,content:body},meta})
const ask='请画一条可调振幅的正弦曲线'
const answer='振幅决定波峰的高度。'
const fence=(spec:object)=>['```widget',JSON.stringify(spec),'```'].join('\n')

// Replay the host order, including another simultaneous session with the same call ID.
const emit=(id:string,e:unknown)=>events.get('session/event')({id},e)
async function tryFinish(id:string,request:string,body:string,expected:boolean) {
  const before=finished
  emit(id,event('turn/start'))
  emit(id,event('user/message',{source:{kind:'user'},content:text(request)}))
  emit(id,event('assistant/message',{message:{content:[{type:'reasoning',text:'不可见的草稿'},...text(body)]}}))
  emit(id,call('same',next))
  const ctx={...exec,agent:{session:{id}},callId:'same'}
  await tool.execute(next,{...ctx,callId:'different'})
  await tool.execute(plot,ctx)
  assert.equal(finished,before)
  await tool.execute(next,ctx)
  assert.equal(finished,before+Number(expected),request+' / '+body)
  emit(id,result('same'))
  await tool.execute(next,ctx)
  emit(id,event('turn/end'))
  await tool.execute(next,ctx)
  assert.equal(finished,before+Number(expected))
}
emit('other',event('turn/start'))
emit('other',event('assistant/message',{message:{content:text(answer)}}))
emit('other',call('same',next))
await tryFinish('active','为什么有时停得慢？','',false)
await tryFinish('active','复利和单利差多少？','我来画一张图。',false)
await tryFinish('active','为什么振动衰减？',fence(plot.spec),false)
await tryFinish('active',ask,answer,true)
await tryFinish('active','多少年能翻倍？','',false)
await tryFinish('active','仅输出一张图','',true)
await tryFinish('active','只给图和一句提示','',false)
await tryFinish('active','不用解释，只给数值','',false)
await tryFinish('active','解释原因并给图','好的！',false)
await tryFinish('active','两个方案相差多少？','下图给出比较。',false)
await tryFinish('active','两个方案相差多少？','差 25 元，第二个方案更贵。',true)
await tryFinish('active','Chart only.','',true)
emit('other',event('turn/end'))
// Replay a model requesting finish immediately after the pin diagram.
// A separate voltage experiment is still owed even after a substantive sentence.
for (const [question,expected] of [
  ['帮我把 ADC0809 的 28 脚接法和电压实验都演示出来。',false],
  ['只要可点的管脚图，不要电压实验。',true],
] as const) {
  const id='pinout-finish'
  const before=finished
  const input={...pins,finish:true}
  emit(id,event('turn/start'))
  emit(id,event('user/message',{source:{kind:'user'},content:text(question)}))
  emit(id,event('assistant/message',{message:{content:text('D3 对应第 8 脚。')}}))
  emit(id,call('pin',input))
  await tool.execute(input,{...exec,agent:{session:{id}},callId:'pin'})
  assert.equal(finished,before+Number(expected),question)
  emit(id,result('pin',pinCard,false,pinResponse))
  emit(id,event('turn/end'))
}
assert.match(content[0].text,/正文/)
function corrections(request:string,reply=answer,extra:unknown[]=[],options={aborted:false,child:false}) {
  const session={id:'s',header:options.child ? {parentSession:'root'} : {}}
  const messages:string[]=[]
  const agent={session,steer:(msg:any)=>messages.push(msg.content[0].text)}
  const emit=(e:unknown)=>events.get('session/event')(session,e)
  emit(event('turn/start'))
  emit(event('user/message',{source:{kind:'user'},content:text(request)}))
  extra.forEach(emit)
  emit(event('assistant/message',{message:{content:text(reply)}}))
  const stop=()=>events.get('agent/turn-stopping')({agent,turn:1,signal:options})
  stop()
  stop()
  emit(event('turn/end'))
  stop()
  return messages
}
assert.deepEqual(corrections('画思维导图',fence(map.spec)),[])
assert.equal(corrections('画思维导图',fence({...map.spec,root:''})).length,1)
assert.equal(corrections(ask).length,1)
assert.equal(corrections(ask+'，只给图和一句提示，不创建文件。').length,1)
assert.equal(corrections('用一张可折叠的思维导图讲摄影入门').length,1)
for(const req of ['振幅有什么用','给我解释一下曲线','帮我画曲线，只返回文本','不要画曲线','怎么画曲线','如何生成思维导图','画曲线需要哪些数据','生成思维导图文件','只写代码，画正弦曲线','draw a curve, text only']) {
  assert.deepEqual(corrections(req),[],req)
}
for(const reply of ['请提供数据','参数是什么？',fence(plot.spec)]) assert.deepEqual(corrections(ask,reply),[])
assert.deepEqual(corrections(ask,answer,[call('a'),result('a')]),[])
// In PTC the parent program can succeed with no output. Only the nested
// dispatch, keyed by its opaque subCallId, counts as the delivery.
const ptc={rootCallId:'program',parentCallId:'program',subCallId:'opaque-id',name:tool.name,arguments:plot}
const dispatchStart={type:'tool/ptc-dispatch-start',data:ptc}
const dispatch={type:'tool/ptc-dispatch',data:{...ptc,isError:false,content,meta:wave}}
const program=event('tool/call',{name:'run_code',callId:'program',arguments:'{"code":"await tools.widget_render(args)"}'})
assert.deepEqual(corrections(ask,answer,[program,dispatchStart,dispatch,result('program',null,false,[])]),[])
assert.deepEqual(corrections(ask,answer,[dispatchStart,{...dispatch,data:{...dispatch.data,meta:undefined}}]),[])
assert.equal(corrections(ask,answer,[program,result('program',wave)]).length,1)
assert.equal(corrections(ask,answer,[dispatch]).length,1)
assert.deepEqual(corrections(ask,answer,[dispatchStart,{...dispatch,data:{...ptc,isError:true,content:text('permission denied')}}]),[])
assert.equal(corrections(ask,answer,[dispatchStart,{...dispatch,data:{...ptc,isError:true,content:text('[widget:invalid] bad spec')}}]).length,1)
const nestedExec={agent:{session:{id:'ptc'}},callId:ptc.subCallId,rootCallId:ptc.rootCallId}
const nested=await tool.execute(plot,nestedExec)
assert.equal(nested.summary,content[0].text)
assert.deepEqual(tool.output.render(plot,nested),content)
assert.deepEqual(tool.output.presentationMeta(plot,nested),wave)
assert.equal('summary' in await tool.execute(plot,{...nestedExec,rootCallId:ptc.subCallId}),false)
emit('ptc',event('turn/start'))
emit('ptc',event('user/message',{source:{kind:'user'},content:text('【图表 '+plot.id+' · v3 · Abcd1234】\n更新此图')}))
emit('ptc',program)
emit('ptc',dispatchStart)
const revise={...plot,baseVersion:3}
assert.deepEqual((await tool.execute(revise,nestedExec)).update,{baseVersion:3,token:'Abcd1234'})
await assert.rejects(tool.execute(revise,{...nestedExec,callId:'program'}),/没有匹配/)
await assert.rejects(tool.execute(revise,{...nestedExec,agent:{session:{id:'other'}}}),/没有匹配/)
emit('ptc',dispatch)
await assert.rejects(tool.execute(revise,nestedExec),/没有匹配/)
emit('ptc',event('turn/end'))
assert.deepEqual(corrections(ask,answer,[call('a'),result('a',null,true,text('permission denied'))]),[])
assert.equal(corrections(ask,answer,[call('a'),result('a',null,true,text('[widget:invalid] xMin'))]).length,1)
assert.equal(corrections(ask,fence({type:'plot'})).length,1)
assert.deepEqual(corrections(ask,answer,[],{aborted:true,child:false}),[])
assert.deepEqual(corrections(ask,answer,[],{aborted:false,child:true}),[])

const dom=new JSDOM('<!doctype html><main></main>',{pretendToBeVisual:true})
const w=dom.window
Object.assign(globalThis,{window:w,document:w.document,HTMLElement:w.HTMLElement,Node:w.Node,IS_REACT_ACT_ENVIRONMENT:true})
const {createElement:h,act}=await import('react')
const {createRoot}=await import('react-dom/client')
const {apply:client}=await import('../src/client/index.tsx')
const views=new Map()
let def!:typeof widgetTurns
const dispose=client({
  inject(_:string[],fn:Function){fn(this)},
  slots:{inject(_:string,cb:Function){cb()},register(spec:any,view:any){views.set(spec.key??spec.name,view);return ()=>{}}},
  configForms:{developerTools:{enabled:{}}},
  uiConversation:{events:{register(d:typeof widgetTurns){if(d.kind==='dsh-widget')def=d;return ()=>{}}}},
} as any)
const start=event('turn/start')
assert.equal(def.match(start)?.role,'start')
assert.equal(def.match(event('tool/call',{name:'read'})),null)
let state=def.start(null,{event:start})
const step=(e:typeof start)=>{state=def.update({state},{event:e})}
const cards=()=>def.buildLocationData({state},'turn')?.value
step(result('foreign'))
assert.equal(cards(),undefined)
step(call('a'))
step(result('a',null))
step(call('b',next))
step(result('b',updated))
step(call('c'))
step(result('c',wave,true))
assert.deepEqual(cards(),[{card:updated,calls:['a','b']}])
assert.equal(def.buildLocationData({state},'step'),null)
// A real model sent the same chart twice, changing only finish to true.
// Both tool rows must defer to the single chart at the end of the message.
step(call('repeat',next))
step(result('repeat',updated))
assert.deepEqual(cards(),[{card:updated,calls:['a','b','repeat']}])

const root=createRoot(document.querySelector('main')!)
const preview={useInteractivePreview:(fn:Function)=>fn(false)}
const show=async(tail:boolean,body='',sessionId='s')=>{
  const data=new Map<string,unknown>([['dsh-widget',cards()],['turn-tail',{closing:body ? {blocks:[{kind:'text',text:body}]} : null}]])
  await act(async()=>root.render(h('div',{},
    h(views.get(tool.name),{...preview,sessionId:'s',phase:'result',callId:'a',block:{meta:wave}}),
    tail && h(views.get('conversation.chat.turnTail'),{...preview,sessionId,turn:{data}}))))
}
const renderMap=async(code:string,streaming:boolean)=>{
  await act(async()=>root.render(h(views.get('widget'),{lang:'widget',code,streaming,onWidgetAction:()=>{}},'raw')))
}
const compact=JSON.stringify(map.spec)
await renderMap(compact.slice(0,-2),true)
assert.equal(document.querySelectorAll('.wtm,.wt-diag').length,0)
assert.doesNotMatch(document.querySelector('main')!.textContent!,/raw/)
await renderMap(compact,true)
const early=document.querySelector('.wtm')
assert.ok(early)
await renderMap(compact,false)
assert.equal(document.querySelector('.wtm'),early)
await renderMap(mind.code,false)
assert.ok(document.querySelector('.wtm'))
await renderMap(JSON.stringify({...map.spec,branches:[]}),false)
assert.ok(document.querySelector('details:not([open]) .wt-diag'))
const count=()=>document.querySelectorAll('input[type=range]').length
await show(false)
assert.equal(count(),1)
await show(true)
assert.equal(count(),1)
assert.match(document.querySelector('small')!.textContent!,/已生成/)
await show(true,fence({title:'标题变化',...next.spec}))
assert.equal(count(),0)
await show(true,fence({...next.spec,xMin:'-6',xMax:'6',params:[{name:'a',label:'振幅',min:'0',max:'3',value:'1'}]}))
assert.equal(count(),0,'quoted numbers in the fence must not duplicate the tool card')
await show(true,fence(plot.spec))
assert.equal(count(),1)
await show(true,'','another-session')
assert.equal(count(),2)
step(call('m',map))
step(result('m',mind))
await show(true,fence(map.spec))
assert.equal(document.querySelectorAll('.wtm').length,0)
step(call('o',solar))
step(result('o',orbit))
await show(true)
assert.equal(document.querySelectorAll('.wtm').length,1)
assert.equal(document.querySelectorAll('.wtd').length,1)
assert.equal(document.querySelectorAll('iframe').length,0)
await show(false)
assert.equal(count(),1)
step(call('d',dampingArgs))
step(result('d',damping))
step(call('search',binaryArgs))
step(result('search',binary))
await show(true)
assert.equal(document.querySelectorAll('.wt-search').length,1)
assert.equal(count(),2)
await show(true,fence(dampingArgs.spec)+'\n'+fence(binaryArgs.spec))
assert.equal(document.querySelectorAll('.wt-search').length,0)
assert.equal(count(),1)
step(call('sine',sineArgs))
step(result('sine',sine))
await show(true,fence(sineArgs.spec))
assert.equal(count(),2,'sine shorthand does not duplicate the normalized plot')
await renderMap(JSON.stringify(sineArgs.spec),false)
assert.equal(count(),3)
await renderMap(JSON.stringify(binaryArgs.spec),false)
assert.equal(document.querySelectorAll('.wt-search').length,1)
await renderMap(JSON.stringify(dampingArgs.spec),false)
assert.equal(document.querySelectorAll('.wt-chart input').length,1)
await act(async()=>root.unmount())
dispose()
w.close()
console.log('Visual preferences, declarative tools, recovery, replay, session isolation and chat placement passed')

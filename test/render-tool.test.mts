import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { apply, Config } from '../lib/index.js'
import type { renderTool } from '../src/host/visual.ts'
import type { widgetTurns } from '../src/client/tool-card.tsx'
import { compileExpr } from '../src/shared/protocol.ts'
import { receipt } from '../src/shared/render.ts'

function setup(visualMode?:string) {
  const events = new Map()
  let prompt = ''
  let tool!:typeof renderTool
  apply({
    inject(keys:string[],fn:Function) {
      if (keys.includes('tools')) fn({tools:{register(t:typeof renderTool){ tool=t }}})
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

assert.equal(compileExpr('-x^2+a1',['a1'])({x:3,a1:2}),-7)
assert.equal(compileExpr('(-x)^2',[])({x:3}),9)
assert.equal(compileExpr('2^-2',[])({}),0.25)
assert.equal(compileExpr('2^3^2',[])({}),512)
const plot={id:'wave',title:'振动',spec:{type:'plot',expr:'a*sin(x)',xMin:-6,xMax:6,
  params:[{name:'a',label:'振幅',min:0,max:3,value:1}]}}
const map={id:'study',title:'摄影基础',spec:{type:'mindmap',root:'摄影',branches:[
  {label:'曝光',items:['快门','光圈']},{label:'构图',items:['留白','三分法']}]}}
const solar={id:'orbit',title:'日地月',spec:{preset:'solar'}}
let finished=0
const exec={concludeTurn:()=>finished++}
const wave=await tool.execute(plot,exec)
const mind=await tool.execute(map,exec)
const orbit=await tool.execute(solar,exec)
assert.equal(JSON.parse(mind.code).nodes.length,7)
assert.equal(JSON.parse(mind.code).edges.length,6)
assert.equal(orbit.kind,'scene')
assert.equal((await tool.execute({...solar,spec:{preset:'knot'}},exec)).kind,'scene')
assert.equal(finished,0)
for(const spec of [
  {type:'program',src:'1'}, {html:'<script>'}, {preset:'solar',src:'0'}, {preset:'unknown'},
  {...plot.spec,expr:'a*unknown(x)'}, {...plot.spec,expr:'sin(x)'}, {...plot.spec,expr:'a*constructor(x)'}, {...plot.spec,xMin:9}, {...plot.spec,yMin:1,yMax:1},
  {...plot.spec,params:[...plot.spec.params,...plot.spec.params]},
  {...map.spec,branches:[{label:'a',items:Array(39).fill('b')}]},
]) await assert.rejects(tool.execute({...plot,spec,finish:true},exec),/widget:invalid/)
await assert.rejects(tool.execute({...plot,finish:true},{...exec,signal:AbortSignal.abort()}))
assert.equal(finished,0)
const next={...plot,spec:{...plot.spec,expr:'a*cos(x)'},finish:true}
const updated=await tool.execute(next,exec)
assert.equal(finished,1)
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
assert.equal(corrections(ask).length,1)
assert.equal(corrections(ask+'，只给图和一句提示，不创建文件。').length,1)
assert.equal(corrections('用一张可折叠的思维导图讲摄影入门').length,1)
for(const req of ['振幅有什么用','给我解释一下曲线','帮我画曲线，只返回文本','不要画曲线','怎么画曲线','如何生成思维导图','画曲线需要哪些数据','生成思维导图文件','只写代码，画正弦曲线','draw a curve, text only']) {
  assert.deepEqual(corrections(req),[],req)
}
for(const reply of ['请提供数据','参数是什么？',fence(plot.spec)]) assert.deepEqual(corrections(ask,reply),[])
assert.deepEqual(corrections(ask,answer,[call('a'),result('a')]),[])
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
  uiConversation:{events:{register(d:typeof widgetTurns){def=d;return ()=>{}}}},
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

const root=createRoot(document.querySelector('main')!)
const preview={useInteractivePreview:(fn:Function)=>fn(false)}
const show=async(tail:boolean,body='',sessionId='s')=>{
  const data=new Map<string,unknown>([['dsh-widget',cards()],['turn-tail',{closing:body ? {blocks:[{kind:'text',text:body}]} : null}]])
  await act(async()=>root.render(h('div',{},
    h(views.get(tool.name),{...preview,sessionId:'s',phase:'result',callId:'a',block:{meta:wave}}),
    tail && h(views.get('conversation.chat.turnTail'),{...preview,sessionId,turn:{data}}))))
}
const count=()=>document.querySelectorAll('input[type=range]').length
await show(false)
assert.equal(count(),1)
await show(true)
assert.equal(count(),1)
assert.match(document.querySelector('small')!.textContent!,/已生成/)
await show(true,fence({title:'标题变化',...next.spec}))
assert.equal(count(),0)
await show(true,fence(plot.spec))
assert.equal(count(),1)
await show(true,'','another-session')
assert.equal(count(),2)
step(call('m',map))
step(result('m',mind))
step(call('o',solar))
step(result('o',orbit))
await show(true)
assert.equal(document.querySelectorAll('.wtm').length,1)
assert.equal(document.querySelectorAll('.wtd').length,1)
assert.equal(document.querySelectorAll('iframe').length,0)
await show(false)
assert.equal(count(),1)
await act(async()=>root.unmount())
dispose()
w.close()
console.log('Visual preferences, declarative tools, recovery, replay, session isolation and chat placement passed')

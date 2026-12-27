import {createRoot} from 'react-dom/client'
import {cardCss} from '../../src/client/card-styles.ts'
import {DemoFence} from '../../src/client/demo.tsx'
import {FlowView} from '../../src/client/flow-view.tsx'
import {createSandbox} from '../../src/client/sandbox.ts'
import {validateFlow} from '../../src/shared/flow.ts'

const host=document.querySelector('main')!
const port=document.querySelector<HTMLElement>('#port')!
const result=document.querySelector<HTMLElement>('#result')!
const app=createRoot(host)
const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms))
function check(ok:unknown,why:string):asserts ok { if (!ok) throw Error(why) }
async function until(condition:()=>boolean,message:string) {
  for (let i=0;i<40;i++) {
    if (condition()) return
    await delay(50)
  }
  throw Error(message)
}

// Read via postMessage even when all clocks in the opaque child are stopped.
const html=`<body><input type="range" aria-label="测试">
<style>@keyframes move{to{transform:translateX(20px)}} i{display:block;animation:move 1s infinite}</style>
<i>●</i><script>
let frames=0, timers=0
setInterval(()=>timers++,30)
function draw(){frames++;requestAnimationFrame(draw)}
requestAnimationFrame(draw)
addEventListener('message',event=>{
  if(event.source===parent && event.data==='activity:read')
    parent.postMessage({kind:'activity:reply',frames,timers,now:performance.now(),animation:document.getAnimations()[0]?.playState},'*')
})
</script>`
type Sample={frames:number;timers:number;now:number;animation?:string}
function read(frame:HTMLIFrameElement) {
  return new Promise<Sample>((resolve,reject)=>{
    const timer=setTimeout(()=>{removeEventListener('message',reply);reject(Error('子页面无响应'))},1200)
    function reply(event:MessageEvent) {
      if(event.source!==frame.contentWindow || event.origin!=='null' || event.data?.kind!=='activity:reply')return
      removeEventListener('message',reply)
      clearTimeout(timer)
      resolve(event.data)
    }
    addEventListener('message',reply)
    frame.contentWindow!.postMessage('activity:read','*')
  })
}

async function run(){
  check(document.hasFocus(),'请在前台打开测试页')
  const parsed=validateFlow({type:'flow',mode:'line',autoplay:true,stations:[
    {id:1,seconds:1,next:[2]},{id:2,seconds:1.2},
  ]})
  if(!parsed.ok) throw Error(parsed.error)
  app.render(<><style>{cardCss}</style><FlowView spec={parsed.spec}/></>)
  const tick=()=>Number(host.querySelector<HTMLElement>('.wt-flow')?.dataset.tick)
  await until(()=>tick()>0,'时钟未启动')
  const scenarios=[
    {name:'滚出视口',set:(off:boolean)=>{port.scrollTop=off?port.scrollHeight:0}},
    {name:'面板隐藏',set:(off:boolean)=>{port.style.visibility=off?'hidden':''}},
    {name:'面板透明',set:(off:boolean)=>{port.style.opacity=off?'0':''}},
    {name:'页面离开',set:(off:boolean)=>{dispatchEvent(new PageTransitionEvent(off?'pagehide':'pageshow'))}},
  ]
  for(const {name,set} of scenarios){
    set(true)
    await delay(160)
    const before=tick()
    await delay(500)
    check(tick()===before,name+'时模拟仍在运行')
    set(false)
    await until(()=>tick()>before,name+'恢复后模拟未继续')
    check(tick()-before<=3,name+'后补算了后台时间')
  }
  host.querySelector<HTMLButtonElement>('.wt-f-buttons button')!.click()
  const paused=tick()
  port.scrollTop=port.scrollHeight
  await delay(100)
  port.scrollTop=0
  await delay(450)
  check(tick()===paused,'手动暂停后意外恢复')

  app.render(<DemoFence lang="widget-html" code={html} streaming={false} useInteractivePreview={()=>true} children={null}/>)
  await until(()=>!!host.querySelector('iframe'),'未创建演示')
  const iframe=host.querySelector('iframe')!, child=iframe.contentWindow
  check(iframe.sandbox.value==='allow-scripts','沙箱权限异常')
  await delay(240)
  for (const {name,set} of scenarios) {
    set(true)
    await delay(160)
    const a=await read(iframe)
    await delay(240)
    const b=await read(iframe)
    check(b.frames===a.frames && b.timers===a.timers && b.now===a.now && b.animation==='paused',name+'时内页没有完全暂停')
    set(false)
    await delay(240)
    const c=await read(iframe)
    check(c.frames>b.frames && c.timers>b.timers && c.animation==='running',name+'后内页未继续')
    check(iframe.contentWindow===child && iframe.isConnected,'恢复时重建了演示')
  }
  app.render(null)
  await until(()=>!iframe.isConnected,'切换后 iframe 未卸载')

  // A slow, cancelled computation must not block the next visible card.
  const sandbox=createSandbox(document.body)
  try {
    check((await sandbox.run('return 1',1500)).ok,'脚本沙箱未启动')
    const a=new AbortController(), b=new AbortController()
    const first=sandbox.run('const end=performance.now()+500;while(performance.now()<end){};return 1',1500,[],{},a.signal)
    const queued=sandbox.run('return 2',1500,[],{},b.signal)
    const next=sandbox.run('return 3',1500)
    await delay(20)
    b.abort()
    a.abort()
    const [one,two,three]=await Promise.all([first,queued,next])
    check(!one.ok && !two.ok && three.ok && three.json==='3','取消任务干扰了可见卡片')
  } finally { sandbox.dispose() }
  result.textContent='通过。流水线、沙箱动画、计时器、手动暂停、恢复与脚本取消。'
  document.body.dataset.result='pass'
}
void run().catch(error=>{
  result.textContent=String(error)
  document.body.dataset.result='fail'
}).finally(()=>app.unmount())

import {createRoot} from 'react-dom/client'
import {FlowView} from '../../src/client/flow-view.tsx'
import {SelectionFrame} from '../../src/client/selection-frame.tsx'
import {selectionSpec} from '../../src/client/selection-spec.ts'
import {css} from '../../src/client/styles.ts'
import {cardCss} from '../../src/client/card-styles.ts'
import {validateFlow} from '../../src/shared/flow.ts'

const sessionId='dsh-widget-rig-flow-'+crypto.randomUUID()
const prefix='dsh-widget:selection:1:'+JSON.stringify(sessionId)+':'
const root=document.querySelector<HTMLElement>('#stage')!
const result=document.querySelector<HTMLElement>('#result')!
const app=createRoot(root)
const frame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
const cases=[
  {mode:'line',title:'自动包装流水线（乱序工位，长短支线与共用出口）',stations:[
    {id:71,name:'成品出货'},{id:6,name:'切割',next:[71]},{id:22,name:'精磨',next:[71]},
    {id:9,name:'备料',next:[14,6]},{id:14,name:'粗磨',next:[22]},
  ]},
  {mode:'queue',title:'门诊排队',stations:[11,35,27,52,18,43].map(id=>({id,name:'诊室 '+id}))},
  {mode:'line',title:'六件满载的短直带',capacity:6,travel:10,
    stations:[{id:1,seconds:0.1,next:[2]},{id:2,seconds:12}]},
  {mode:'line',title:'长链',stations:Array.from({length:24},(_,i)=>({
    id:i,name:'检测工位与长名称混排 QC-'+i,next:i===23?[]:[i+1],
  }))},
]
let context=''
function check(ok:unknown,why:string):asserts ok {
  if (!ok) throw Error(context+' · '+why)
}
function get<T extends HTMLElement=HTMLElement>(selector:string) {
  const node=root.querySelector<T>(selector)
  check(node,'缺少 '+selector)
  return node
}
function inside(element:Element,container:Element) {
  const inner=element.getBoundingClientRect(), outer=container.getBoundingClientRect()
  return inner.top>=outer.top-1 && inner.bottom<=outer.bottom+1 && inner.left>=outer.left-1 && inner.right<=outer.right+1
}
function geometry() {
  const card=get('.wt-selection')
  const box=card.getBoundingClientRect()
  const slider=get('input[type=range]').getBoundingClientRect()
  const map=get('.wt-f-scroll')
  check(card.scrollWidth<=card.clientWidth+1,'外框横向溢出')
  for (const group of [
    '.wt-f-node','.wt-f-controls button,.wt-f-controls select,.wt-slider>*',
    '.wt-f-filter button,.wt-f-filter>span','.wt-f-stats b','.wt-f-check>*',
    '.wt-f-choose>*','.wt-f-readings span','.wt-state-bar button',
  ]) {
    const nodes=Array.from(root.querySelectorAll<HTMLElement>(group))
    check(nodes.length,'未命中 '+group)
    nodes.forEach((el,i)=>{
      if (!el.closest('.wt-f-scroll')) check(inside(el,card),group+' 越过卡片')
      if (el.tagName!=='SELECT') check(el.scrollWidth<=el.clientWidth+1,group+' 横向裁切')
      const a=el.getBoundingClientRect()
      for (const peer of nodes.slice(i+1)) {
        const b=peer.getBoundingClientRect()
        check(Math.min(a.right,b.right)-Math.max(a.left,b.left)<=1 ||
          Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)<=1,group+' 相交')
      }
    })
  }
  return [box.height,slider.width,slider.top-box.top,slider.left-box.left,map.clientHeight]
}
async function run() {
  const report:string[]=[]
  for (const fixture of cases) for (const width of [320,375,425,760,1252]) {
    const parsed=validateFlow({...fixture,type:'flow',autoplay:false})
    if (!parsed.ok) throw Error(parsed.error)
    const spec=parsed.spec
    context=fixture.title+' · '+width+'px'
    root.style.width=width+'px'
    app.render(<><style>{cardCss+css}</style>
      <SelectionFrame key={context} spec={selectionSpec(spec)!} binding={{sessionId,id:'test',source:context,updatable:false}}>
        <FlowView spec={spec}/>
      </SelectionFrame></>)
    await frame()
    await frame()
    const tick=()=>Number(get('.wt-flow').dataset.tick)
    const click=async(selector:string)=>{
      const b=get<HTMLButtonElement>(selector)
      check(!b.disabled,selector+' 不可点')
      b.click()
      await frame()
    }
    const input=get<HTMLInputElement>('input[type=range]')
    const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!
    for (const open of [false,true]) {
      if (open) await click('.wt-footer .wt-state-bar button')
      check(!!root.querySelector('.wt-state-readings')===open,'读数开关')
      const baseline=geometry()
      function stable() {
        check(geometry().every((v,i)=>Math.abs(v-baseline[i])<=1),'高度或滑轨移动')
      }
      for (const v of ['0.1','5','1.5','0.1']) {
        set.call(input,v)
        input.dispatchEvent(new Event('input',{bubbles:true}))
        const before=tick()
        await click('.wt-f-buttons button:nth-child(2)')
        check(input.value===v && tick()===before+1,'调速或单步失败')
        stable()
      }
      const select=get<HTMLSelectElement>('.wt-f-choose select')
      select.value=String(spec.stations.length-1)
      select.dispatchEvent(new Event('change',{bubbles:true}))
      await frame()
      const selected=get('[data-current=true]')
      check(inside(selected,get('.wt-f-scroll')),'定位工位后未显示完整')
      await click('[data-stop]')
      check(selected.dataset.status==='down','停机失败')
      stable()
      await click('.wt-f-filter button:last-child')
      check(root.querySelectorAll('[data-station]:not(:disabled)').length===1,'筛选失败')
      await click('.wt-f-choose button:last-child')
      check(root.querySelector('.wt-f-empty'),'清障后空状态缺失')
      stable()
      await click('.wt-tools button')
      check(tick()===0 && input.value==='1','复位失败')
      stable()
    }
    if (spec.capacity===6) {
      const baseline=geometry()
      set.call(input,'0.1')
      input.dispatchEvent(new Event('input',{bubbles:true}))
      const step=get<HTMLButtonElement>('.wt-f-buttons button:nth-child(2)')
      for (let n=1;n<=110;n++) {
        step.click()
        await Promise.resolve()
        check(tick()===n,'单步丢失')
        const dots=Array.from(root.querySelectorAll<SVGPathElement>('[data-parcel]'))
        if (n<=101) check(dots.length===Math.min(n-1,6),'在途圆点数量')
        let head=Infinity
        for (const dot of dots) {
          const pos=-Number(dot.getAttribute('stroke-dashoffset'))
          const point=dot.getPointAtLength(dot.getTotalLength()*pos/100)
          check(head-point.x>=5.5,'传送圆点粘连或次序错误')
          head=point.x
        }
        if (n%10===0) {
          await frame()
          check(geometry().every((v,i)=>Math.abs(v-baseline[i])<=1),'满载时布局变化')
        }
      }
    }
    report.push(context+'　通过')
  }
  result.textContent=report.join('\n')
  document.body.dataset.result='pass'
}

void run().catch(e=>{
  document.body.dataset.result='fail'
  result.textContent=String(e)
}).finally(()=>{
  app.unmount()
  for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) localStorage.removeItem(key)
})

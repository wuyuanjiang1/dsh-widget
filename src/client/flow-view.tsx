import {useCallback, useContext, useLayoutEffect, useMemo, useRef, useState} from 'react'
import {compileFlow, type Flow, type Network} from '../shared/flow.ts'
import {advanceFlow, flowCounters, flowCounts, LAST_TICK, occupancy, setStopped, type FlowState} from '../shared/flow-engine.ts'
import {CardHeader, Icon, ResetButton} from './card-ui.tsx'
import {Slider} from './controls.tsx'
import {runClock} from './flow-clock.ts'
import {flowCss} from './flow-css.ts'
import {filters, FlowMap, matches, stationLabel, type Filter} from './flow-map.tsx'
import {checkpoint, rates, resumePosition, startPosition, type Position} from './flow-selection.ts'
import {SelectionContext} from './use-selection.ts'

const time=(tick:number)=>(tick/10).toFixed(1)+' s'
const title=(spec:Flow)=>spec.title??(spec.mode==='queue'?'排队模拟':'流水线模拟')
function eventText(net:Network,e:FlowState['log'][number]) {
  const id=net.nodes[e.station]?.id
  const ticket=e.job?'#'+e.job+' ':''
  switch (e.kind) {
    case 'in':return ticket+'到达 · '+net.spec.entry
    case 'start':return ticket+'进入 '+id
    case 'send':return ticket+id+' → '+net.nodes[e.to!].id
    case 'exit':return ticket+'离开 '+id+' · '+net.spec.exit
    case 'stop':return id+' 停机'+(ticket?' · 保留 '+ticket:'')
    case 'resume':return id+' 恢复运行'
  }
}

function Balance({net,sim:s,counts}:{net:Network; sim:FlowState; counts:ReturnType<typeof flowCounts>}) {
  const [open,setOpen]=useState(false)
  const {waiting,active,transit,valid}=counts
  const queue=net.spec.mode==='queue'
  return <>
    <div className="wt-f-check" data-valid={valid}>
      <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>
        {valid?<><Icon name="done"/>数量守恒</>:'核算异常'}<Icon name={open?'expand':'next'}/>
      </button>
      <span>{queue?'未离开 ':'在制 '}{waiting+transit+active}</span>
      <span>{time(s.tick)}</span>
    </div>
    {open && <div className="wt-f-balance" role="region" tabIndex={0} aria-label="数量核对">
      <strong>{queue?'总到达 = 等候 + 服务中 + 离开':'累计投入 = 等候 + 在途 + 工位内 + 成品'}</strong>
      <div>{s.arrived} {s.arrived===counts.total?'=':'≠'} {waiting} + {!queue && transit+' + '}{active} + {s.finished}</div>
      {waiting>0 && <div>入口等候　#{s.issued+1} 至 #{s.arrived}</div>}
      {net.nodes.map((n,i)=><div key={n.id}>
        {stationLabel(n)}　{s.work[i].job?'#'+s.work[i].job:'空'}{s.work[i].down?' · 停机':''}
      </div>)}
      {!queue && net.links.length>0 && <>
        <strong>传送带 · 队首在左</strong>
        {net.links.map(({from,to},i)=><div key={i} data-belt={i}>
          {net.nodes[from].id} → {net.nodes[to].id}　{s.belts[i].length} 件　{s.belts[i].map(j=>'#'+j.job).join('、')}
        </div>)}
      </>}
    </div>}
  </>
}

function Journal({net,sim}:{net:Network; sim:FlowState}) {
  const [open,setOpen]=useState(false)
  const last=sim.log[0]
  return <div className="wt-f-journal">
    <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>
      <Icon name={open?'expand':'next'}/>事件日志
      <span>{last?time(last.tick)+' · '+eventText(net,last):'暂无事件'}</span>
    </button>
    {open && <div className="wt-f-events" role="region" tabIndex={0} aria-label="本次运行最近 48 条事件">
      {sim.log.length===0?'运行或单步后可查看最近 48 条事件':sim.log.map((e,i)=>
        <div key={i}><span>{time(e.tick)}</span><span>{eventText(net,e)}</span></div>)}
    </div>}
  </div>
}

function Inspector({net,p,select,toggle,restore}:{
  net:Network; p:Position; select:(i:number)=>void; toggle:(i:number)=>void; restore:()=>void
}) {
  const {sim:s,focus}=p
  const queue=net.spec.mode==='queue', w=s.work[focus], n=net.nodes[focus]
  const [details,setDetails]=useState(false)
  const anyDown=s.work.some(x=>x.down)
  const list=(edges:number[],direction:'from'|'to',fallback:string)=>
    edges.map(i=>net.nodes[net.links[i][direction]].id).join('、') || fallback
  const path=list(n.inputs,'from',net.spec.entry)+' → '+n.id+' → '+list(n.outputs,'to',net.spec.exit)
  const choose=useMemo(()=>
    <div className="wt-f-choose">
      <select aria-label={queue?'查看窗口':'定位工位'} value={focus} onChange={e=>select(+e.currentTarget.value)}>
        {net.nodes.map((node,i)=><option key={node.id} value={i}>{stationLabel(node)}</option>)}
      </select>
      <button type="button" className="wt-btn" onClick={()=>toggle(focus)} data-stop={n.id}>
        {queue?(w.down?'恢复服务':'暂停服务'):(w.down?'清障':'模拟堵塞')}
      </button>
      <button type="button" className="wt-quiet" onClick={restore} disabled={!anyDown}>全部恢复</button>
    </div>,[net,focus,select,toggle,restore,w.down,anyDown])
  return <div className="wt-f-inspector">
    {choose}
    <div className="wt-f-readings">
      <span>{w.job?'#'+w.job:w.down?'已停机':'空闲'}</span>
      <span>剩余 {time(w.left)}</span>
      <span>占用率 {occupancy(s,focus)}%</span>
      <span>{queue?'已服务 ':'已转出 '}{w.sent}</span>
    </div>
    <button type="button" className="wt-f-more" onClick={()=>setDetails(!details)} aria-expanded={details}>
      <Icon name={details?'expand':'next'}/>{queue?'排队详情':'传送详情'}<span title={path}>{path}</span>
    </button>
    {details && <div className="wt-f-details" tabIndex={0} role="region" aria-label="工位详情">
      <div>{stationLabel(n)} · 每次 {n.seconds} 秒{w.down?' · 已停机，保留进度':''}</div>
      <div>{net.spec.entry} · {s.arrived===s.issued?'暂无等候':'等候 #'+(s.issued+1)+' 至 #'+s.arrived}</div>
      {!queue && <div>每条带最多 {net.spec.capacity} 件 · 传送 {net.spec.travel} 秒 · 队首在左</div>}
      {[...n.inputs,...n.outputs].map(i=>{
        const {from,to}=net.links[i]
        return <div key={i}>{net.nodes[from].id} → {net.nodes[to].id}　{s.belts[i].map(j=>'#'+j.job).join('、')||'空'}</div>
      })}
      <div>占用率按实际{queue?'服务':'加工'}时间占模拟总时间计算，停机和等待转出都不计入。</div>
    </div>}
  </div>
}

export function FlowView({spec}:{spec:Flow}) {
  // Stable across host re-renders, reset when a different network is shown.
  return <Simulation key={JSON.stringify(spec)} spec={spec}/>
}

function Simulation({spec}:{spec:Flow}) {
  const port=useContext(SelectionContext)
  const [net]=useState(()=>compileFlow(spec))
  const [p,setPosition]=useState(()=>resumePosition(net,port?.initial.flow)??startPosition(net))
  const current=useRef(p)
  const [playing,setPlaying]=useState(spec.autoplay && !port?.initial.flow)
  const [filter,setFilter]=useState<Filter>('all')
  const root=useRef<HTMLDivElement>(null)
  const s=p.sim
  const queue=spec.mode==='queue'
  const counts=flowCounts(s)
  const halted=!counts.valid || s.tick>=LAST_TICK
  // Aim for at least two presentations of each service/transfer at 1×.
  const batch=s.interval<4 || (!queue && net.travelTicks<4) || net.nodes.some(n=>n.duration<4) ? 1 : 2

  const commit=useCallback((next:Position)=>{
    current.current=next
    setPosition(next)
    port?.change('flow',checkpoint(next))
  },[port])
  useLayoutEffect(()=>port?.onShare?.(()=>{
    setPlaying(false)
    port.change('flow',checkpoint(current.current))
  }),[port])
  useLayoutEffect(()=>{
    if (!playing || halted) return
    return runClock(root.current!,p.speed,batch,steps=>{
      const prev=current.current
      const next={...prev,sim:advanceFlow(net,prev.sim,steps)}
      current.current=next
      setPosition(next)
      port?.preview?.('flow',checkpoint(next))
    })
  },[net,playing,p.speed,batch,port,halted])
  function step() {
    setPlaying(false)
    const prev=current.current
    commit({...prev,sim:advanceFlow(net,prev.sim)})
  }
  function reset() {
    setPlaying(false)
    setFilter('all')
    commit(startPosition(net))
    const el=root.current?.querySelector('.wt-f-scroll')
    if (el) {el.scrollLeft=0; el.scrollTop=0}
  }
  const stop=useCallback((i:number)=>{
    const prev=current.current
    commit({...prev,focus:i,sim:setStopped(prev.sim,i,!prev.sim.work[i].down)})
  },[commit])
  const restore=useCallback(()=>{
    const prev=current.current
    const sim=prev.sim.work.reduce((s,_,i)=>setStopped(s,i,false),prev.sim)
    commit({...prev,sim})
  },[commit])
  const select=useCallback((focus:number)=>{
    if (!matches(current.current.sim.work[focus],filter)) setFilter('all')
    commit({...current.current,focus})
  },[commit,filter])
  // Leave native selects and the range control alone while the clock ticks.
  const controls=useMemo(()=>
    <div className="wt-f-controls">
      <div className="wt-f-buttons">
        <button type="button" className="wt-btn wt-primary" disabled={halted} onClick={()=>{
          setPlaying(!playing)
          commit(current.current)
        }}><Icon name={playing && !halted?'pause':'play'}/>{playing && !halted?'暂停':'运行'}</button>
        <button type="button" className="wt-btn" onClick={step} title="前进 0.1 秒并暂停" disabled={halted}>单步</button>
        <select aria-label="模拟速度" value={p.speed} onChange={e=>commit({...current.current,speed:+e.currentTarget.value})}>
          {rates.map(r=><option key={r} value={r}>{r}×</option>)}
        </select>
      </div>
      <Slider label="到达间隔 (秒)" min={0.1} max={Math.min(30,Math.max(5,2*spec.interval))}
        step={0.1} value={s.interval/10} onChange={v=>{
          const prev=current.current
          commit({...prev,sim:{...prev.sim,interval:Math.round(v*10)}})
        }}/>
    </div>,[playing,halted,net,commit,p.speed,s.interval,spec.interval])
  const counters=flowCounters(net,s,counts)
  const count=s.work.filter(w=>matches(w,filter)).length
  return <div ref={root} className="wt-root wt-flow" data-mode={spec.mode} data-tick={s.tick} data-playing={playing && !halted}>
    <style>{flowCss}</style>
    <CardHeader icon="flow" title={title(spec)}>
      <ResetButton disabled={false} onReset={reset}/>
    </CardHeader>
    <div className="wt-f-stats">
      {Object.entries(counters).map(([label,value])=>
        <div key={label} data-counter={label}><span>{label}</span><b data-digits={String(value).length}>{value}</b></div>)}
    </div>
    <Balance net={net} sim={s} counts={counts}/>
    {s.tick>=LAST_TICK && <div role="status">已达时间上限，复位后可继续。</div>}
    {controls}
    <div className="wt-f-filter">
      <div className="wt-segments" role="group" aria-label="按状态筛选">
        {(Object.keys(filters) as Filter[]).map(k=>
          <button key={k} type="button" aria-pressed={filter===k} onClick={()=>setFilter(k)}>{filters[k]}</button>)}
      </div>
      <span>{count} / {net.nodes.length}</span>
    </div>
    <FlowMap net={net} sim={s} focus={p.focus} filter={filter} empty={count===0} onClick={queue?stop:select}/>
    <Inspector net={net} p={p} select={select} toggle={stop} restore={restore}/>
    <Journal net={net} sim={s}/>
  </div>
}

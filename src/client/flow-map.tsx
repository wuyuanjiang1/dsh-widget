import {memo, useLayoutEffect, useMemo, useRef, useState} from 'react'
import type {Network, Station} from '../shared/flow.ts'
import {occupancy, stationStatus, type FlowState} from '../shared/flow-engine.ts'

export const filters={all:'全部', busy:'忙碌', idle:'空闲', down:'停机'}
export type Filter=keyof typeof filters

export function stationLabel({id,name}:Station) {
  return name.split(/[^a-zA-Z0-9_-]+/).includes(id)?name:id+' '+name
}

export function matches(w:FlowState['work'][number],filter:Filter) {
  const status=stationStatus(w)
  return filter==='all' || status===filter || filter==='busy' && status==='held'
}

const height=78
const row=height+10

// Use fixed-size HTML controls above an SVG wiring layer. A bypass over one
// or more intermediate stages has its own lane, outside all node rectangles.
export function layoutLine(net:Network,available:number) {
  // Reserve the space just once. Feeding a full belt must not resize the map.
  const gap=Math.max(32,6+net.spec.capacity*7)
  const columns=net.levels.length
  const rows=Math.max(...net.levels.map(l=>l.length))
  const terminals=net.spec.mode==='line' && available>=columns*(118+gap)+230 &&
    net.nodes.every((node,i)=>node.outputs.length || net.levels.at(-1)?.includes(i))
  const inset=terminals?100+gap:0
  const usable=available-2*inset
  // Fit a whole number of layers at the starting scroll position.
  const shown=Math.max(1,Math.min(columns,Math.floor((usable+gap)/(104+gap))))
  const w=Math.max(104,Math.min(182,Math.floor((usable-gap*(shown-1))/shown)))
  const boxes:{x:number;y:number;column:number}[]=[]
  net.levels.forEach((level,column)=>level.forEach((index,i)=>{
    boxes[index]={column,x:inset+column*(w+gap),y:(i+(rows-level.length)/2)*row}
  }))
  const lanes:number[]=[]
  const bypass=net.links.map(({from,to})=>{
    const a=boxes[from].column,b=boxes[to].column
    if (a+1===b) return -1
    let lane=lanes.findIndex(end=>end<=a)
    if (lane<0) lane=lanes.length
    lanes[lane]=b
    return lane
  })
  const top=lanes.length ? 12+lanes.length*9 : 0
  for (const box of boxes) box.y+=top
  const paths=net.links.map(({from,to},i)=>{
    const x=boxes[from].x+w, y=boxes[from].y+height/2
    const end=boxes[to].x, target=boxes[to].y+height/2
    const middle=x+gap/2
    const d=bypass[i]<0
      ?'M'+x+' '+y+' C'+middle+' '+y+' '+middle+' '+target+' '+(end-4)+' '+target
      :'M'+x+' '+y+' h10 V'+(6+bypass[i]*9)+' H'+(end-10)+' V'+target+' H'+(end-4)
    // SVG paths use a normalized length of 100. The chord is a lower bound on
    // the length, including for the curves and right-angle bypasses.
    const spacing=Math.min(66/Math.max(1,net.spec.capacity-1),800/Math.hypot(end-4-x,target-y))
    return {d,spacing,arrow:'M'+(end-7)+' '+(target-4)+' l6 4 -6 4Z'}
  })
  const width=2*inset+columns*w+(columns-1)*gap
  const endY=top+(rows-1)*row/2
  const ends=terminals ? [
    {x:0,label:net.spec.entry,connections:net.sources},
    {x:width-100,label:net.spec.exit,connections:net.levels[columns-1]},
  ].map(({x,label,connections},index)=>({
    x,label,y:endY,links:connections.map(i=>{
      const a=index===0?x+100:boxes[i].x+w
      const b=index===0?boxes[i].x:x
      const y1=(index===0?endY:boxes[i].y)+height/2
      const y2=(index===0?boxes[i].y:endY)+height/2
      return 'M'+a+' '+y1+' C'+(a+16)+' '+y1+' '+(b-16)+' '+y2+' '+b+' '+y2
    }),
  })) : []
  return {width,height:top+rows*row-10,w,boxes,paths,ends}
}

// Keep dots ordered even when two successive items are less than a pixel
// apart in simulated time. Reserve space for every following item as well.
function parcels(net:Network,sim:FlowState,i:number,{d,spacing}:Layout['paths'][number]) {
  const belt=sim.belts[i]
  let front=80
  // A belt has at most six slots. Keep them mounted so a transfer doesn't
  // trigger the host's document-wide child-list observers.
  return Array.from({length:net.spec.capacity},(_,index)=>{
    const item=belt[index]
    let position=0
    if (item) {
      const progress=1-Math.max(0,item.ready-sim.tick)/net.travelTicks
      const rear=10+(belt.length-1-index)*spacing
      position=Math.min(front,Math.max(rear,10+progress*70))
      front=position-spacing
    }
    return <path key={index} data-parcel={item?.job} display={item?undefined:'none'} d={d} stroke="var(--wf-busy)" strokeWidth="5"
      pathLength="100" strokeDasharray=".01 101" strokeDashoffset={-position} strokeLinecap="round"/>
  })
}

type MapProps={
  net:Network; sim:FlowState; focus:number; filter:Filter; onClick:(index:number)=>void; empty:boolean
}

type Layout=ReturnType<typeof layoutLine>
const StationButton=memo(function StationButton({net,layout,index,current,visible,status,percent,progress,onClick}:{
  net:Network;layout:Layout;index:number;current:boolean;visible:boolean;status:ReturnType<typeof stationStatus>
  percent:number;progress:number;onClick:MapProps['onClick']
}) {
  const queue=net.spec.mode==='queue',node=net.nodes[index],label=stationLabel(node)
  const state={idle:'空闲',busy:queue?'服务中':'加工中',held:'待转出',down:queue?'停办':'堵塞'}[status]
  const box=layout.boxes[index]
  return <button type="button" className="wt-f-node" data-station={node.id} data-status={status}
    style={queue?{height}:{position:'absolute',left:box.x,top:box.y,width:layout.w,height}}
    title={label+' · '+node.seconds+' 秒 · 占用率 '+percent+'%'}
    disabled={!visible} aria-hidden={!visible} aria-pressed={queue?status==='down':current}
    aria-label={label+'，'+state+'，占用率 '+percent+'%'+(queue?(status==='down'?'，点击恢复':'，点击停办'):'')}
    data-current={current} onClick={()=>onClick(index)}>
      <strong>{label}</strong>
      <span><span>{state}</span><span>{percent}%</span></span>
      <span className="wt-f-track"><span style={{transform:'scaleX('+progress+')'}}/></span>
  </button>
})

export function FlowMap({net,sim,focus,filter,onClick,empty}:MapProps) {
  const queue=net.spec.mode==='queue'
  const panel=useRef<HTMLDivElement>(null)
  const [width,setWidth]=useState(0)
  useLayoutEffect(()=>{
    const el=panel.current!
    const measure=()=>setWidth(Math.max(0,el.clientWidth-8))
    measure()
    if (typeof ResizeObserver==='undefined') return
    const observer=new ResizeObserver(measure)
    observer.observe(el)
    return ()=>observer.disconnect()
  },[])
  const layout=useMemo(()=>layoutLine(net,width),[net,width])
  const wires=useMemo(()=>queue?null:<>
    {layout.ends.flatMap(e=>e.links).map((d,i)=>
      <path key={i} d={d} stroke="var(--wf-wire)" strokeWidth="1.5" strokeDasharray="3 3"/>)}
    {layout.paths.map(({d,arrow},i)=><g key={i}>
      <path d={d} stroke="var(--wf-wire)" strokeWidth="1.5"/>
      <path d={arrow} fill="var(--wf-wire)"/>
    </g>)}
  </>,[layout,queue])

  // Only pan inside the diagram. Selecting a station must not move the chat.
  useLayoutEffect(()=>{
    const el=panel.current!
    const button=el.querySelectorAll('button')[focus]
    if (!button) return
    const area=el.getBoundingClientRect(), b=button.getBoundingClientRect()
    if (b.left<area.left || b.right>area.left+el.clientWidth)
      el.scrollLeft+=b.left-area.left-(el.clientWidth-b.width)/2
    if (b.top<area.top || b.bottom>area.top+el.clientHeight)
      el.scrollTop+=b.top-area.top-(el.clientHeight-b.height)/2
  },[focus,width])
  return <>
    <div className="wt-f-caption">
      <span>{queue?'点击窗口停办或恢复':'点选工位查看去向或模拟堵塞'}</span>
      <span>{!queue && width>0 && layout.width>width?'左右滑动':'百分比为占用率'}</span>
    </div>
    <div className="wt-f-map">
    {empty && <div className="wt-f-empty">暂无符合条件的{queue?'窗口':'工位'}</div>}
    <div className="wt-f-scroll" ref={panel} tabIndex={0} role="region" aria-label={queue?'服务窗口':'流水线拓扑'}>
      <div className={queue?'wt-f-queue':'wt-f-line'}
        style={queue?undefined:{width:layout.width,height:layout.height}}>
        {!queue && <svg width={layout.width} height={layout.height} aria-hidden="true" fill="none"
          opacity={filter==='all'?1:0.35}>
          {wires}
          {layout.paths.map((path,i)=>parcels(net,sim,i,path))}
        </svg>}
        {layout.ends.map(({x,y,label},i)=>
          <div key={i} className="wt-f-terminal" style={{left:x,top:y,height}}>
            <strong title={label}>{label}</strong>
            <span>{i===0?'等候 '+(sim.arrived-sim.issued):'成品 '+sim.finished}</span>
          </div>)}
        {net.nodes.map((node,i)=>{
          const w=sim.work[i]
          return <StationButton key={node.id} net={net} layout={layout} index={i} onClick={onClick}
            current={focus===i} visible={matches(w,filter)} status={stationStatus(w)}
            percent={occupancy(sim,i)} progress={w.job?1-w.left/node.duration:0}/>
        })}
      </div>
    </div>
    </div>
  </>
}

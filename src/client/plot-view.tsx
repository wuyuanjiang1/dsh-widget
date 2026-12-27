import { FigureExport } from './figure-export.tsx'
import { Slider } from './controls.tsx'
import { CardHeader, ResetButton } from './card-ui.tsx'
import React, { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { compileExpr, plotNumber as fmt, plotValue as display, type Plot, type Damping } from '../shared/protocol.ts'
import { jsExprToTex } from '../shared/tex.ts'
import { MathView } from './math-view.tsx'
import { useBaseline, useSelection } from './use-selection.ts'

type Curve = (x:number)=>number|null
type ChartProps = Pick<Plot,'xMin'|'xMax'|'yMin'|'yMax'|'at'|'height'|'label'|'compareLabel'> & {
  main:Curve
  reference?:Curve
  canCompare?:boolean
  note?:string
  xLabel?:string
  description:string
}

const clamp = (n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n))
const ticks = (a:number,b:number,count:number) => Array.from({length:count+1},(_,i)=>a+(b-a)*(i/count))
const sensible = (n:number|null):n is number => n!==null && Number.isFinite(n)

// Grid labels should land on readable numbers, even when the fitted y range
// comes from very precise function samples. Bound the loop for tiny intervals.
function grid(lo:number,hi:number,count:number) {
  const step=(hi-lo)/count
  const scale=10**Math.floor(Math.log10(step))
  const unit=([1,2,2.5,5,10].find(v=>v*scale>=step)??10)*scale
  const first=Math.ceil(lo/unit-1e-10)
  if (!Number.isSafeInteger(first) || !Number.isFinite(unit) || !unit) return [lo,hi]
  return Array.from({length:count+1},(_,i)=>(first+i)*unit).filter(v=>v<=hi+unit*1e-10)
}

function axisText(n:number) {
  if (n===0) return '0'
  const rounded=Number(n.toPrecision(6))
  return String(rounded).length<=7 ? String(rounded) : n.toExponential(1).replace('e+','e')
}

function sample({main,reference,xMin,xMax,yMin,yMax}:ChartProps) {
  const xs = ticks(xMin,xMax,480)
  const points = xs.map(main)
  const other = reference ? xs.map(reference) : []
  const valid = [...points,...other].filter(sensible)
  if (!valid.length) return null
  const min = Math.min(...valid), max = Math.max(...valid)
  const pad = min===max ? Math.max(1,Math.abs(min)*.1) : (max-min)*.06
  const low = yMin ?? Math.min(min-pad,(yMax ?? max)-pad)
  const high = yMax ?? Math.max(max+pad,(yMin ?? min)+pad)
  if (!Number.isFinite(high-low) || high<=low) return null
  const scale=(values:(number|null)[])=>Math.max(0,...values.filter(sensible).map(Math.abs))
  return {points,other,low,high,min,max,mainScale:scale(points),otherScale:scale(other),clipped:min<low || max>high}
}

// Split paths at holes. Clip individual line segments at the axes instead of
// sending off-screen or enormous coordinates to the SVG renderer.
function linePath(points:(number|null)[], low:number,high:number, left:number,right:number,top:number,bottom:number) {
  const dx = (right-left)/(points.length-1)
  const sy = (y:number)=>bottom-(y-low)/(high-low)*(bottom-top)
  const pt = (x:number,y:number)=>x.toFixed(2)+','+sy(y).toFixed(2)
  let path='',drawing=false
  for (let i=1; i<points.length; i++) {
    const a=points[i-1], b=points[i]
    if (!sensible(a) || !sensible(b) || Math.max(a,b)<low || Math.min(a,b)>high) {
      drawing=false
      continue
    }
    const x=left+(i-1)*dx, start=clamp(a,low,high), end=clamp(b,low,high)
    if (!drawing || start!==a) path+='M'+pt(start===a?x:x+dx*((start-a)/(b-a)),start)
    path+='L'+pt(end===b?x+dx:x+dx*((end-a)/(b-a)),end)
    drawing=end===b
  }
  return path
}

// Suppress round-off such as sin(2π) relative to the curve's own scale,
// without erasing genuinely small signals. The draft uses the same rule.
function zero(v:number|null,scale=0) {
  return sensible(v) && Math.abs(v)<Number.EPSILON*16*Math.min(1,scale) ? 0 : v
}
export function fixedReading(main:Curve,x:number,min:number,max:number) {
  const value=main(x)
  if (value===null || value===0 || Math.abs(value)>=Number.EPSILON*16) return value
  const data=sample({main,xMin:min,xMax:max,description:''})
  return zero(value,data?.mainScale)
}

function Chart(props:ChartProps) {
  const {main,reference,xMin,xMax,yMin,yMax,at=xMax,label='y',compareLabel='对照',xLabel='x'}=props
  const [pinned,setPinned]=useSelection('at',at)
  const [hover,setHover]=useState<number|null>(null)
  const pos=hover??pinned
  const [fit,setFit]=useState(false)
  const ref=useRef<SVGSVGElement>(null)
  const [width,setWidth]=useState(600)
  useLayoutEffect(()=>{
    if (!ref.current || typeof ResizeObserver==='undefined') return
    const observer=new ResizeObserver(([entry])=>{
      if (entry.contentRect.width) setWidth(Math.max(260,Math.round(entry.contentRect.width)))
    })
    observer.observe(ref.current)
    return ()=>observer.disconnect()
  },[])
  // A pointer move only evaluates the single readout. It never resamples the curves.
  const data=useMemo(()=>sample(props),[main,reference,xMin,xMax,yMin,yMax])
  const height=props.height??clamp(Math.round(width*.44),174,285)
  const low=data ? (fit ? Math.min(data.low,data.min) : data.low) : 0
  const high=data ? (fit ? Math.max(data.high,data.max) : data.high) : 1
  const ys=grid(low,high,clamp(Math.floor((height-34)/23),2,6))
  const left=12+7*Math.max(3,...ys.map(y=>axisText(y).length))
  // Thin long tick labels rather than overlapping them on a narrow screen.
  const ticksX=grid(xMin,xMax,width<400?4:7)
  const pitch=10+7*Math.max(...ticksX.map(x=>axisText(x).length),2)
  const spacing=(ticksX[1]-ticksX[0])/(xMax-xMin)*(width-left-42)
  const stride=spacing>0?Math.max(1,Math.ceil(pitch/spacing)):1
  const xs=ticksX.filter((_,i)=>i%stride===0)
  const right=width-Math.max(13,4*Math.max(...xs.map(x=>axisText(x).length))), top=10, bottom=height-24
  const paths=useMemo(()=>data && [data.points,data.other].map(p=>linePath(p,low,high,left,right,top,bottom)),[data,low,high,left,right,bottom])
  const sx=(x:number)=>left+(x-xMin)/(xMax-xMin)*(right-left)
  const sy=(y:number)=>bottom-(y-low)/(high-low)*(bottom-top)
  const value=zero(main(pos),data?.mainScale), second=zero(reference?.(pos)??null,data?.otherScale)
  const difference=sensible(value) && sensible(second)?Math.abs(value-second):null
  function point(e:PointerEvent<SVGSVGElement>,pin:boolean) {
    const rect=e.currentTarget.getBoundingClientRect()
    if (!rect.width) return
    const ratio=clamp(((e.clientX-rect.left)/rect.width*width-left)/(right-left),0,1)
    // Snap short integer domains (e.g. full years) to whole values near the pointer.
    const x=xMin+ratio*(xMax-xMin)
    const unit=(xMax-xMin)/(right-left)
    const next=clamp(Math.abs(x-Math.round(x))<Math.min(.15,3*unit) ? Math.round(x) : x,xMin,xMax)
    setHover(pin?null:next)
    if (pin) setPinned(next)
  }
  function move(e:KeyboardEvent) {
    const step=Number.isInteger(xMax-xMin) && xMax-xMin>=10 && xMax-xMin<=100 ? 1 : (xMax-xMin)/100
    const next=({ArrowRight:pos+step,ArrowUp:pos+step,ArrowLeft:pos-step,ArrowDown:pos-step,Home:xMin,End:xMax,Escape:at} as Record<string,number>)[e.key]
    if (typeof next==='number') {e.preventDefault();setHover(null);setPinned(clamp(next,xMin,xMax))}
  }
  const readout=`${xLabel} = ${fmt(pos)}，${label} = ${display(value)}`+(reference?`，${compareLabel} = ${display(second)}`:'')+
    (sensible(difference)?`，相差 ${display(difference)}`:'')
  const marker=(v:number|null,color:string)=>sensible(v) && v>=low && v<=high &&
    <circle cx={sx(pos)} cy={sy(v)} r="4" fill={color} stroke="var(--wt-paper)" strokeWidth="1.5"/>
  return <>
    <div className="wt-readout" data-compare={props.canCompare || undefined}
      data-long={Math.max(label.length,compareLabel.length)>5 || undefined}>
      <span>{xLabel} = <b>{fmt(pos)}</b></span>
      <span className="wt-main-value">{label} <b>{display(value)}</b></span>
      {reference && <span className="wt-other-value">{compareLabel} <b>{display(second)}</b></span>}
      {sensible(difference) && <span title="两条曲线读数之差的绝对值">差值 <b>{display(difference)}</b></span>}
    </div>
    <svg ref={ref} className="wt-plot" viewBox={`0 0 ${width} ${height}`} style={{height}} tabIndex={0}
      role="slider" aria-label={props.description} aria-valuemin={xMin} aria-valuemax={xMax}
      aria-valuenow={pos} aria-valuetext={readout} onKeyDown={move}
      onPointerDown={e=>point(e,true)} onPointerLeave={()=>setHover(null)}
      onPointerMove={e=>{if(e.pointerType==='mouse'||e.buttons)point(e,!!e.buttons)}}>
      <title>移动指针或按左右键读数，点击固定，按 Esc 回到初始位置</title>
      {ys.map((y,i)=><g key={'y'+i}>
        <line className="grid" x1={left} x2={right} y1={sy(y)} y2={sy(y)}/>
        <text x={left-8} y={sy(y)+4} textAnchor="end">{axisText(y)}</text>
      </g>)}
      {xs.map((x,i)=><g key={'x'+i}>
        <line className="grid" x1={sx(x)} x2={sx(x)} y1={top} y2={bottom}/>
        <text x={sx(x)} y={height-5} textAnchor="middle">{axisText(x)}</text>
      </g>)}
      <line className="axis" x1={left} x2={right} y1={sy(clamp(0,low,high))} y2={sy(clamp(0,low,high))}/>
      <line className="axis" x1={sx(clamp(0,xMin,xMax))} x2={sx(clamp(0,xMin,xMax))} y1={top} y2={bottom}/>
      {paths?.[1] && <path className="reference" d={paths[1]}/>}
      {paths?.[0] && <path className="curve" d={paths[0]}/>}
      <line x1={sx(pos)} x2={sx(pos)} y1={top} y2={bottom} stroke="currentColor" strokeDasharray="3 3" opacity=".5"/>
      {marker(second,'var(--wt-other)')}
      {marker(value,'var(--wt-main)')}
    </svg>
    {props.note && <div className="wt-plot-hint">
      {!data ? '此范围内没有可绘制的有限值，请检查定义域。' :
        data.clipped ? <button type="button" className="wt-link" onClick={()=>setFit(!fit)}>
          {fit?'恢复指定纵轴':'部分数据超出纵轴，显示完整曲线'}</button> : props.note}
    </div>}
  </>
}

export function PlotView({spec}:{spec:Plot}) {
  const {params=[],compare,expr}=spec
  const initial=useMemo(()=>Object.fromEntries(params.map(p=>[p.name,p.value])),[spec])
  const [values,setValues]=useSelection<Record<string,number>>('params',initial)
  // selectionSpec.restore validates and copies a complete parameter set.
  const baseline=useBaseline()
  const pinned=!compare && baseline && typeof baseline==='object' ? baseline as Record<string,number> : undefined
  const changed=params.some(p=>values[p.name]!==p.value)
  const [fn,other]=useMemo(()=>{
    const names=params.map(p=>p.name)
    return [compileExpr(expr,names),compare ? compileExpr(compare,names) : undefined] as const
  },[spec])
  const main=useMemo(()=>(x:number)=>fn({...values,x}),[values,fn])
  const reference=useMemo(()=>{
    if(other) return (x:number)=>other({...values,x})
    if(pinned) return (x:number)=>fn({...pinned,x})
    if(changed) return (x:number)=>fn({...initial,x})
    return undefined
  },[changed,other,values,initial,fn,pinned])
  return <div className="wt-root wt-chart" style={spec.width ? {maxWidth:spec.width} : undefined}>
    <CardHeader icon="plot" title={spec.title || '函数图像'}>
      {params.length>0 && <ResetButton disabled={!changed} label="重置参数" onReset={()=>setValues(initial)}/>}
      <FigureExport/>
    </CardHeader>
    {(!compare || spec.formula) && <MathView latex={spec.formula??'y = '+jsExprToTex(expr)} display/>}
    <Chart {...spec} main={main} reference={reference} label={spec.label??(compare?'主曲线':'y')}
      canCompare={!!compare||!!params.length} compareLabel={compare ? spec.compareLabel : pinned?'对照值':'初始值'}
      note={!compare && params.length && !pinned?'点击固定读数 · 调参后虚线为初始值':'点击或按左右键固定读数'} description={'函数图 y = '+expr}/>
    {pinned && <div className="wt-pinned-label">虚线对照 · {params.map(p=>(p.label??p.name)+' = '+fmt(pinned[p.name])).join('、')}</div>}
    {params.map(p=><Slider key={p.name} label={p.label??p.name}
      min={p.min} max={p.max} step={p.step} value={values[p.name]??p.value}
      onChange={v=>setValues(old=>({...old,[p.name]:v}))}/>)}
  </div>
}

// Free response from rest at unit displacement. Dimensionless time τ = ω₀t.
// The real-root form avoids multiplying cosh by a decaying exponential.
export function displacement(z:number,t:number) {
  if (z===1) return (1+t)*Math.exp(-t)
  if (z<1) {
    const w=Math.sqrt(1-z*z)
    return Math.exp(-z*t)*(Math.cos(w*t)+z*Math.sin(w*t)/w)
  }
  const r=Math.sqrt(z*z-1)
  return ((z+r)*Math.exp((-z+r)*t)-(z-r)*Math.exp((-z-r)*t))/(2*r)
}

export const dampingMode=(z:number)=>z===0?'无阻尼':z<1?'欠阻尼':z===1?'临界阻尼':'过阻尼'

export function DampingView({spec}:{spec:Damping}) {
  const [z,setZ]=useSelection('ratio',spec.ratio)
  const main=useMemo(()=>(t:number)=>displacement(z,t),[z])
  const baseline=useBaseline()
  const pinned=typeof baseline==='number'
  const reference=useMemo(()=>(t:number)=>displacement(pinned?baseline:1,t),[baseline])
  const mode=dampingMode(z)
  return <div className="wt-root wt-chart wt-damping">
    <CardHeader icon="plot" title={spec.title || '阻尼对自由振动的影响'}>
      <ResetButton disabled={z===spec.ratio} onReset={()=>setZ(spec.ratio)}/>
      <FigureExport/>
    </CardHeader>
    <div className="wt-sub">从位移 1 处静止释放 · 归一化时间 τ = ω₀t</div>
    <Chart main={main} reference={z===1 && !pinned?undefined:reference} canCompare xMin={0} xMax={15} yMin={-1} yMax={1}
      at={5} label={mode} xLabel="τ" compareLabel={pinned?'自选对照':'临界阻尼'} description="不同阻尼比下的位移"/>
    {pinned && <div className="wt-pinned-label">虚线对照 · 阻尼比 ζ = {fmt(baseline)}</div>}
    <div className="wt-damping-controls">
      <Slider label="阻尼比 ζ" min={0} max={3} step={.01} value={z} onChange={setZ}/>
      <div className="wt-segments" role="group" aria-label="阻尼预设">
        {[.25,1,2].map((n,i)=><button key={n} type="button"
          aria-pressed={z===n} onClick={()=>setZ(n)}>{['欠阻尼','临界阻尼','过阻尼'][i]}</button>)}
      </div>
    </div>
    <div className="wt-note">{z===0?'没有阻力，振幅保持不变。':z<1?'小球越过平衡位置，振幅逐渐衰减。':
      z===1?'在不振荡的情况下，回到平衡附近最快。':'阻力过大，回到平衡附近反而更慢。'}</div>
  </div>
}

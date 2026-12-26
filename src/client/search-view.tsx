import React from 'react'
import { useSelection } from './use-selection.ts'
import type { BinarySearch } from '../shared/protocol.ts'

// Keep the diagram, comparison count and explanation on one trace. Intervals
// are inclusive and we use the lower midpoint, even for an even number of keys.
export function traceSearch(values:number[],target:number) {
  const steps:{left:number;right:number;mid:number}[]=[]
  let left=0, right=values.length-1
  while (left<=right) {
    const mid=Math.floor((left+right)/2)
    steps.push({left,right,mid})
    if (values[mid]===target) break
    if (values[mid]<target) left=mid+1
    else right=mid-1
  }
  return steps
}

// Keep the last comparison visible on a miss, but do not count eliminated
// entries as candidates or invent one more comparison for the empty range.
export function searchReading(values:number[],target:number,step:number) {
  const steps=traceSearch(values,target)
  const {left,mid,right}=steps[step]
  const probe=values[mid]
  const found=probe===target
  const last=step===steps.length-1
  const next=steps[step+1]
  const rest=next?next.right-next.left+1:0
  const candidates=last && !found ? 0 : right-left+1
  return {left,mid,right,probe,found,last,rest,candidates}
}

export function SearchView({spec}:{spec:BinarySearch}) {
  const {values}=spec
  const [target,setTarget]=useSelection('target',spec.target)
  const [step,setStep]=useSelection('step',0)
  const {left,mid,right,probe,found,last,rest,candidates}=searchReading(values,target,step)
  const retained=(i:number)=>probe<target?i>mid:i<mid
  const change=(value:number)=>{setTarget(value);setStep(0)}
  return <div className="wt-root wt-search">
    <div className="wt-title">{spec.title||'二分查找'}</div>
    <div className="wt-search-head">
      <span>查找 <strong>{target}</strong></span>
      <span>候选 <strong>{candidates}</strong> / {values.length}</span>
      <span>第 <strong>{step+1}</strong> 次比较</span>
    </div>
    <div className="wt-array" style={{gridTemplateColumns:'repeat(auto-fit,minmax('+Math.max(33,12+8*Math.max(...values.map(n=>String(n).length)))+'px,1fr))'}}>
      {values.map((v,i)=>{
        const outside=i<left||i>right
        const state=i===mid ? (found?'found':'probe') : outside||found?'out':retained(i)?'keep':'cut'
        return <button type="button" key={i} data-state={state} onClick={()=>change(v)}
          aria-label={`查找 ${v}，下标 ${i}`} aria-current={i===mid?'step':undefined}>
          <small>{i}</small><b>{v}</b>
        </button>
      })}
    </div>
    <div className="wt-search-explain" aria-live="polite">
      <strong>{probe} {found?'=':probe<target?'<':'>'} {target}</strong>
      {found ? `找到目标，下标为 ${mid}（第 ${mid+1} 项）。` :
        last ? '候选区间已空，目标不在数组中。' :
        `排除中点和${probe<target?'左':'右'}侧，下一步只查高亮的 ${rest} 项。`}
    </div>
    <div className="wt-chart-foot">
      <span>点击数字可以换目标 · 下标从 0 开始</span>
      <div className="wt-row">
        <button type="button" className="wt-link" onClick={()=>change(spec.target)} disabled={step===0 && target===spec.target}>复位</button>
        <button type="button" className="wt-btn" disabled={!step} onClick={()=>setStep(step-1)}>上一步</button>
        <button type="button" className="wt-btn wt-primary" onClick={()=>setStep(last?0:step+1)}>{last?'再看一次':'下一步'}</button>
      </div>
    </div>
  </div>
}

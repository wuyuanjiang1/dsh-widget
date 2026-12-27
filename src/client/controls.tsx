import type { CSSProperties } from 'react'
import { plotNumber } from '../shared/protocol.ts'
import type { Control } from '../shared/state.ts'

type SliderProps = {
  label:string
  min:number
  max:number
  step?:number
  value:number
  onChange:(value:number)=>void
}

export function Slider({label,min,max,step,value,onChange}:SliderProps) {
  return <label className="wt-slider">
    <span>{label}</span>
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value}
      onChange={e=>onChange(e.currentTarget.valueAsNumber)}/>
    <span className="vv">{plotNumber(value)}</span>
  </label>
}

// The same state.controls contract is used by both programs and primitive drawings.
export function ControlRow({c,value=c.value,onChange}:{
  c:Control; value?:number|string; onChange:(value:number|string)=>void
}) {
  const label=c.label??c.id
  switch(c.kind) {
    case 'slider':
      return <Slider label={label} min={c.min} max={c.max} step={c.step} value={Number(value)} onChange={onChange}/>
    case 'buttons': {
      const columns=Math.min(c.columns??4,c.options.length)
      return <div className="wt-options" role="group" aria-label={label}>
        {c.label && <div className="wt-ctl-label">{c.label}</div>}
        <div className="wt-btns" style={{'--wt-cols':columns,'--wt-narrow-cols':columns===4?2:Math.min(columns,3)} as CSSProperties}>
          {c.options.map((o,i)=><button key={i} type="button" aria-pressed={o.value===value}
            onClick={()=>onChange(o.value)}>{o.label}</button>)}
        </div>
      </div>
    }
    case 'switch':
      return <label className="wt-slider">
        <span>{label}</span>
        <input type="checkbox" aria-label={label} checked={value===1} onChange={e=>onChange(e.currentTarget.checked?1:0)}/>
        <span className="vv">{value===1?'1':'0'}</span>
      </label>
    case 'select':
      return <label className="wt-slider">
        <span>{label}</span>
        <select value={value} onChange={e=>onChange(e.currentTarget.value)}>
          {c.options.map(o=><option key={o} value={o}>{o}</option>)}
        </select>
      </label>
  }
}

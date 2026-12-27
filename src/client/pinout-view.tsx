import React from 'react'
import { adcSource, isAdc, type Pin, type Pinout } from '../shared/pinout.ts'
import { useSelection } from './use-selection.ts'
import { CardHeader, ResetButton } from './card-ui.tsx'
import { pinCss } from './pinout-styles.ts'

// Only validated ascending pins reach the view. Mirror the second half for
// a package viewed from above, independently of the order in the prompt.
export function PinoutView({spec}:{spec:Pinout}) {
  const {chip,pins}=spec
  const [group,setGroup]=useSelection('group','')
  const [pin,setPin]=useSelection<number|null>('pin',null)
  const groups=Array.from(new Set(pins.map(p=>p.group)))
  const selected=pins.find(p=>p.n===pin)
  const active=pins.filter(p=>!group || p.group===group)
  const first=pins.slice(0,pins.length/2), second=pins.slice(first.length).reverse()
  function choose(g:string) { setGroup(g);setPin(null) }
  function cell(p:Pin,side:'left'|'right') {
    return <button type="button" className={'wt-lead '+side} data-pin={p.n}
      data-lit={group && group===p.group?'yes':undefined} aria-pressed={pin===p.n}
      aria-label={p.n+' 脚 '+p.name+'，'+p.group}
      onClick={()=>{
        if (group && group!==p.group) setGroup('')
        setPin(pin===p.n?null:p.n)
      }}>
      <span>{p.name}</span><b>{p.n}</b>
    </button>
  }
  return <div className="wt-root wt-pinout" onKeyDown={e=>{
    if (e.key==='Escape' && (group || pin)) {e.stopPropagation();choose('')}
  }}>
    <style>{pinCss}</style>
    <CardHeader icon="circuit" title={spec.title||chip+' 引脚图'}>
      <ResetButton disabled={!group&&!pin} onReset={()=>choose('')}/>
    </CardHeader>
    <div className="wt-package">
      <div className="wt-pin-board" role="group" aria-label={chip+' 顶视图，缺口朝上'}>
        <div className="wt-dip" style={{gridRow:"1 / span "+first.length}} aria-hidden="true"><span>{chip.length<=14 && first.length>=6?chip:null}</span></div>
        {first.map((p,i)=><React.Fragment key={p.n}>
          {cell(p,'left')}{cell(second[i],'right')}
        </React.Fragment>)}
      </div>
      <div className="wt-pin-panel">
        <div className="wt-pin-meta"><strong>{chip}</strong><span>{spec.package} · 顶视图</span></div>
        <div className="wt-row wt-pin-filter" role="group" aria-label="按功能高亮">
          {['',...groups].map(g=><button key={g} type="button" className="wt-btn"
            aria-pressed={group===g} onClick={()=>choose(group===g?'':g)}>{g||'全部'}</button>)}
        </div>
        <div className="wt-pin-info" role="status" aria-live="polite" aria-atomic="true">
          <strong>{selected?selected.n+' 脚 · '+selected.name:group?group+' · '+active.length+' 脚':'缺口朝上 · 从左上角开始'}</strong>
          <div>{selected?selected.detail:group?'点亮的引脚属于同一组。选择其中一脚查看用途。':
            '左列自上而下，右列自下而上，按逆时针编号。点选分组高亮，或直接选择任一引脚。'}</div>
        </div>
        <div className="wt-pin-note">{isAdc(chip)
          ? <><a href={adcSource} target="_blank" rel="noopener noreferrer">TI 数据手册 · 图 1</a>　仅适用于双列直插封装</>
          : '按所提供的引脚表绘制。接线前请核对型号和封装。'}</div>
      </div>
    </div>
  </div>
}

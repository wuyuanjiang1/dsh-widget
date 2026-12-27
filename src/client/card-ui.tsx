import type { ReactNode } from 'react'

const paths = {
  plot: 'M3 4v16h18M3 13c3 0 3-7 6-7s3 10 6 10 3-7 6-7',
  map: 'M8 12h2q2 0 2-2V7q0-2 2-2h2M10 12q2 0 2 2v3q0 2 2 2h2M8 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M21 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M21 19a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6M7 10h6',
  hanoi: 'M12 3v3M9 6h6a2 2 0 0 1 0 4H9a2 2 0 0 1 0-4ZM7 10h10a2 2 0 0 1 0 4H7a2 2 0 0 1 0-4ZM5 14h14a2 2 0 0 1 0 4H5a2 2 0 0 1 0-4Z',
  flow: 'M2 9h6v6H2ZM16 3h6v6h-6ZM16 15h6v6h-6ZM8 12h4M16 6h-2q-2 0-2 2v8q0 2 2 2h2',
  play: 'M6 4v16l13-8Z',
  pause: 'M8 5v14M16 5v14',
  circuit: 'M6 6h12v12H6zM9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3',
  drawing: 'M3 18V6q0-2 2-2h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2ZM3 16l5-5 4 4 3-3 6 6M16 8h.01',
  cube: 'M12 2 21 7v10l-9 5-9-5V7ZM3 7l9 5 9-5M12 12v10',
  code: 'M7 7 2 12l5 5m10-10 5 5-5 5M14 4l-4 16',
  reset: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  stop: 'M5 5h14v14H5Z',
  copy: 'M9 9h11v11H9ZM15 6V4H4v11h2',
  done: 'M4 12l6 6L20 6',
  full: 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
  small: 'M10 4v6H4m16 0h-6V4m0 16v-6h6M4 14h6v6',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  target: 'M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6',
  save: 'M12 3v12m-5-5 5 5 5-5M4 15v4q0 1 1 1h14q1 0 1-1v-4',
  dock: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM13 4v16',
  next: 'm9 6 6 6-6 6',
  prev: 'm15 6-6 6 6 6',
  expand: 'm6 9 6 6 6-6',
  reply: 'm9 5-6 6 6 6m-6-6h10q8 0 8 8',
  send: 'm3 11 18-8-7 18-3-7-8-3Zm8 3L21 3',
}

export function Icon({name}: {name:keyof typeof paths}) {
  return <svg className="wt-icon" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth={name==='more'?3.6:1.8} strokeLinejoin="round" strokeLinecap="round">
    <path d={paths[name]}/>
  </svg>
}

// The host measures the complete demo header, including narrow layouts, to size its iframe.
type Heading = {
  icon:keyof typeof paths
  title:string
  children?:ReactNode
  demo?:boolean
}
export function CardHeader({icon,title,children,demo}:Heading) {
  return <div className={demo?'wt-head wtd-bar':'wt-head'}>
    <div className={demo?'wt-heading wtd-name':'wt-heading'} title={title}>
      <Icon name={icon}/><span>{title}</span>
    </div>
    {children && <div className="wt-tools">{children}</div>}
  </div>
}

export function ResetButton({disabled,onReset,label='复位'}:{disabled:boolean; onReset:()=>void; label?:string}) {
  return <button type="button" className="wt-quiet" disabled={disabled} onClick={onReset}>
    <Icon name="reset"/>{label}
  </button>
}

export function StepButtons({back,next,first,finished,repeat}:{
  back:()=>void; next:()=>void; first:boolean; finished:boolean; repeat?:boolean
}) {
  const again=finished && repeat
  return <div className="wt-steps">
    <button type="button" className="wt-btn" disabled={first} onClick={back}><Icon name="prev"/>上一步</button>
    <button type="button" className="wt-btn wt-primary" disabled={finished && !repeat} onClick={next}>
      {again?'再看一次':'下一步'}<Icon name={again?'reset':'next'}/>
    </button>
  </div>
}

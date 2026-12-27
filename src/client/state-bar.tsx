import type {ReactNode} from 'react'
import {Icon} from './card-ui.tsx'

type Props={open:boolean; toggle:()=>void; ask:()=>void; children?:ReactNode; busy?:boolean; askLabel?:string}

export function StateBar({open,toggle,ask,children,busy,askLabel='用当前状态追问'}:Props) {
  return <div className="wt-state-bar">
    <button className="wt-state-toggle" type="button" aria-expanded={open} onClick={toggle}>
      当前状态<Icon name="expand"/>
    </button>
    {children}
    <button className="wt-state-ask" type="button" disabled={busy} onClick={ask} title="追加到输入框，确认后再发送">
      <Icon name="reply"/>{askLabel}
    </button>
  </div>
}

import React, {type ReactNode} from 'react'

type Props={open:boolean; toggle:()=>void; ask:()=>void; children?:ReactNode; busy?:boolean}

export function StateBar({open,toggle,ask,children,busy}:Props) {
  return <div className="wt-state-bar">
    <button type="button" aria-expanded={open} onClick={toggle}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 5h3m3 0h6M2 11h6m3 0h3"/><circle cx="6.5" cy="5" r="1.5"/><circle cx="9.5" cy="11" r="1.5"/></svg>
      当前状态
    </button>
    {children}
    <button className="wt-state-ask" type="button" disabled={busy} onClick={ask} title="追加到输入框，确认后再发送">
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3 2 7l4 4M2 7h7q5 0 5 6"/></svg>
      用当前状态追问
    </button>
  </div>
}

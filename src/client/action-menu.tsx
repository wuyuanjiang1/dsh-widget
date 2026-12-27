import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './card-ui.tsx'

// Only mount secondary actions on demand. A disclosure keeps normal Tab order,
// including in a popover. Escape closes it before the surrounding large preview.
export function ActionMenu({children, label='更多操作', icon='more'}:{
  children:ReactNode; label?:string; icon?:'more'|'save'
}) {
  const [open,setOpen]=useState(false)
  const area=useRef<HTMLDivElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  function close() {
    setOpen(false)
    trigger.current?.focus({preventScroll:true})
  }
  useEffect(()=>{
    if (!open) return
    const outside=(event:Event)=>{
      if (!area.current?.contains(event.target as Node)) setOpen(false)
    }
    const dismiss=()=>setOpen(false)
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('focusin',outside,true)
    window.addEventListener('blur',dismiss)
    return ()=>{
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('focusin',outside,true)
      window.removeEventListener('blur',dismiss)
    }
  },[open])
  return <div className="wtd-more" ref={area} onKeyDown={e=>{
    if (open && e.key==='Escape') {
      e.preventDefault()
      e.stopPropagation()
      close()
    }
  }}>
    <button className="wt-quiet" type="button" ref={trigger} aria-expanded={open}
      title={label} aria-label={label} onClick={()=>setOpen(!open)}><Icon name={icon}/></button>
    {open && <div className="wtd-menu" role="group" aria-label={label} onClick={e=>{
      if ((e.target as Element).closest('button')) close()
    }}>{children}</div>}
  </div>
}

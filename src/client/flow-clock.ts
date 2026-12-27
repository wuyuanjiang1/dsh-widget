import {TICKS_PER_SECOND} from '../shared/flow-engine.ts'
import {observeActivity} from './activity.ts'

// Slow conveyors can present two ticks together. Keep short transfers and
// short service times legible, and always integrate in exact 0.1 s steps.
export function runClock(root:HTMLElement,speed:number,batch:1|2,advance:(ticks:number)=>void) {
  // A folded turn can later be revealed without remounting. Observe it too.
  if (root.closest('[data-wt-trial]')) return
  let visible=false
  let handle:ReturnType<typeof setTimeout>|undefined
  let previous=0, fraction=0, disposed=false
  const period=1000/TICKS_PER_SECOND
  const delay=period*batch
  function pulse() {
    handle=undefined
    if (disposed || !visible || document.hidden || !root.isConnected) return
    const now=performance.now()
    fraction+=Math.min(250,Math.max(0,now-previous))*speed/period
    previous=now
    const ticks=Math.floor(fraction)
    fraction-=ticks
    if (ticks) advance(ticks)
    if (!disposed && visible) handle=setTimeout(pulse,delay)
  }
  const stop=observeActivity(root,active=>{
    visible=active
    if (active) {
      if (handle!==undefined) return
      previous=performance.now()
      handle=setTimeout(pulse,delay)
    } else {
      clearTimeout(handle)
      handle=undefined
    }
  })
  return ()=>{
    disposed=true
    stop()
    clearTimeout(handle)
  }
}

import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react'

// The provider owns validation, persistence and the explicit draft action.
// A control only sees its own initial value and reports committed React changes.
// No provider (old host or anonymous fence) is exactly local useState.
export type Selection = {
  initial: Record<string,unknown>
  baseline?: unknown
  change: (name:string,value:unknown)=>void
  // An advancing clock can update an open readout without continuously
  // editing the stored version. The view commits on user action or share.
  preview?: (name:string,value:unknown)=>void
  onShare?: (pause:()=>void)=>()=>void
}
export const SelectionContext = createContext<Selection | null>(null)

// The footer owns this control. The plot reads the pinned parameters without
// remounting its sliders or losing the point fixed by pointer/keyboard.
export function useBaseline() {
  return useContext(SelectionContext)?.baseline
}

// Freeze a running demonstration at the exact step the user is sharing.
// An automatic next step would otherwise invalidate the editable draft.
export function usePauseOnShare(setPlaying:(playing:boolean)=>void) {
  const scope=useContext(SelectionContext)
  useLayoutEffect(()=>scope?.onShare?.(()=>setPlaying(false)),[scope,setPlaying])
}

export function useSelection<T>(name:string, initial:T | (()=>T)) {
  const scope=useContext(SelectionContext)
  const pair=useState<T>(()=>scope && Object.hasOwn(scope.initial,name)
    ? scope.initial[name] as T
    : typeof initial==='function' ? (initial as ()=>T)() : initial)
  const value=pair[0]
  const previous=useRef(value)
  useLayoutEffect(()=>{
    if (Object.is(previous.current,value)) return
    previous.current=value
    scope?.change(name,value)
  },[scope,name,value])
  return pair
}

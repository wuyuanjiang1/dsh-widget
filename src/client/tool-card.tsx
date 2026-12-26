import React, { useLayoutEffect, useSyncExternalStore, type ComponentType } from 'react'
import { TOOL, receipt, validateGraphInput, type Card } from '../shared/render.ts'
import { validateWidget } from '../shared/protocol.ts'
import { DemoFence } from './demo.tsx'

const DATA_KEY = 'dsh-widget'
type Entry = { card:Card; calls:string[] }
type TurnState = { turn:number; pending:Map<string,string>; entries:Entry[] }
type ToolEvent = {
  type:string
  data:{
    turn:number; name?:string; arguments?:string; callId?:string; meta?:unknown
    message?:{source?:{callId?:string}; content?:unknown; isError?:boolean}
  }
}

// Derive cards from the host's replayable events, never from other sessions or raw Markdown.
export const widgetTurns = {
  kind: DATA_KEY,
  match({type,data}:ToolEvent) {
    if (!['turn/start','tool/call','tool/result'].includes(type) || !Number.isInteger(data?.turn)) return null
    if (type==='tool/call' && data.name!==TOOL) return null
    return {id:String(data.turn),role:type==='turn/start'?'start':'update'}
  },
  start(_:unknown,{event}:{event:ToolEvent}):TurnState {
    return {turn:event.data.turn,pending:new Map(),entries:[]}
  },
  update({state}:{state:TurnState},{event}:{event:ToolEvent}):TurnState {
    const {data} = event
    if (event.type==='tool/call' && data.callId && data.name===TOOL) {
      return {...state,pending:new Map(state.pending).set(data.callId,data.arguments ?? '')}
    }
    const msg=data.message, call=msg?.source?.callId
    if (!call || !state.pending.has(call)) return state
    const pending=new Map(state.pending)
    pending.delete(call)
    const card=msg.isError ? null : receipt(data.meta,msg.content,state.pending.get(call))
    if (!card) return {...state,pending}
    const entries=state.entries.slice()
    const index=entries.findIndex(item=>item.card.id===card.id)
    if (index<0) entries.push({card,calls:[call]})
    else entries[index]={card,calls:[...entries[index]!.calls,call]}
    return {...state,pending,entries}
  },
  buildLocationData({state}:{state?:TurnState},scope:string) {
    if (scope!=='turn' || !state?.entries.length) return null
    return {kind:'turn',key:DATA_KEY,turn:state.turn,value:state.entries}
  },
}

type Hook = (selector:(v:boolean)=>boolean)=>boolean
type Base = {sessionId:string;useInteractivePreview?:Hook}
type Row = Base & {phase:string;callId:string;block:{meta?:unknown;content?:unknown;isError?:boolean;call?:{argsRaw?:string}}}
type Turn = Base & {turn:{data:{get:(key:string)=>unknown}}}
export type Host = {
  slots:{inject:(name:string,cb:()=>unknown)=>unknown;register:(spec:object,view:unknown)=>()=>void}
  configForms:{developerTools:{enabled:unknown}}
  inject?:(keys:string[],cb:(ctx:Host)=>unknown)=>unknown
  uiConversation?:{events:{register:(def:typeof widgetTurns)=>()=>void}}
}
const disabled: Hook = () => false

// Only hide a tool-row preview while its corresponding tail is actually mounted.
// On legacy hosts, or while the turn is still open, the row remains usable.
function createOwnership() {
  const mounted=new Map<string,number>()
  const subscribers=new Set<()=>void>()
  const notify=()=>subscribers.forEach(fn=>fn())
  return {
    mount(keys:string[]) {
      keys.forEach(k=>mounted.set(k,(mounted.get(k) ?? 0)+1))
      notify()
      return ()=>{
        for (const k of keys) {
          const count = mounted.get(k) ?? 0
          if (count <= 1) mounted.delete(k)
          else mounted.set(k,count-1)
        }
        notify()
      }
    },
    subscribe(fn:()=>void) { subscribers.add(fn);return ()=>{subscribers.delete(fn)} },
    has:(key:string)=>mounted.has(key),
  }
}

function codeKey(code:string) {
  try {
    let spec=JSON.parse(code)
    if (!spec || typeof spec!=='object') return null
    // Compare a repeated Markdown plot with the normalized tool result, including slider defaults.
    if (['plot','sine','damping','binary-search'].includes(spec.type)) {
      const result=validateWidget(spec)
      if (!result.ok) return null
      spec=result.widget
    }
    if (spec.type==='mindmap' || (spec.type==='graph' && spec.layout?.kind==='mindmap')) {
      const result=validateGraphInput(spec)
      if (!result.ok) return null
      spec=result.spec
    }
    delete spec.title
    return JSON.stringify(spec,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])) : v)
  } catch { return null }
}

export function registerCards(ctx:Host, Widget:ComponentType<{code:string;lang:string;streaming:boolean;children:React.ReactNode;onWidgetAction:()=>void}>) {
  const owner=createOwnership()
  const key=(session:string,id:string)=>JSON.stringify([session,id])
  const inject=()=>({hooks:{interactivePreview:ctx.configForms.developerTools.enabled}})
  function View({card,hook}:{card:Card;hook?:Hook}) {
    if (card.kind==='scene') return <DemoFence lang="widget-3d" code={card.code} meta={card.title} streaming={false} useInteractivePreview={hook??disabled}>{null}</DemoFence>
    return <Widget code={card.code} lang="widget" streaming={false} onWidgetAction={()=>{}}>{null}</Widget>
  }
  function ToolRow({phase,block,callId,sessionId,useInteractivePreview}:Row) {
    const covered=useSyncExternalStore(owner.subscribe,()=>owner.has(key(sessionId,callId)))
    if (phase!=='result') return <span role="status">正在准备交互图…</span>
    const card=!block.isError && receipt(block.meta,block.content,block.call?.argsRaw)
    if (!card) return <span role="status">交互图未生成，可让模型用 widget 代码块重试。</span>
    return covered ? <small>已生成 · {card.title}</small> : <View card={card} hook={useInteractivePreview}/>
  }
  function Tail({turn,sessionId,useInteractivePreview}:Turn) {
    const entries=turn.data.get(DATA_KEY) as Entry[] | undefined
    useLayoutEffect(()=>{
      if (entries?.length) return owner.mount(entries.flatMap(entry=>entry.calls.map(call=>key(sessionId,call))))
    },[sessionId,entries])
    if (!entries?.length) return null
    const tail=turn.data.get('turn-tail') as {closing?:{blocks?:{kind:string;text:string}[]}} | undefined
    const text=tail?.closing?.blocks?.filter(b=>b.kind==='text').map(b=>b.text).join('\n') ?? ''
    const inBody=new Set([...text.matchAll(/^[ \t]*```widget(?:-3d)?(?:[ \t][^\n]*)?\n([\s\S]*?)\n[ \t]*```[ \t]*\r?$/gm)]
      .filter(m=>m[1]!.length<=8000).map(m=>codeKey(m[1]!)).filter(Boolean))
    return <>{entries.map(({card})=>inBody.has(codeKey(card.code)) ? null :
      <View key={card.id} card={card} hook={useInteractivePreview}/>)}</>
  }

  ctx.slots.inject('tool.call.toolview',()=>ctx.slots.register({name:'tool.call.toolview',key:TOOL,inject},ToolRow))
  ctx.inject?.(['uiConversation'], scope=>{
    const events=scope.uiConversation?.events
    if (!events?.register) return
    const dispose=events.register(widgetTurns)
    scope.slots.inject('conversation.chat.turnTail',()=>{
      try { return scope.slots.register({name:'conversation.chat.turnTail',id:'dsh-widget/tail',order:45,inject},Tail) }
      catch { return undefined } // Earlier chain-slot hosts retain the tool row.
    })
    return dispose
  })
}

import React, { useLayoutEffect, useSyncExternalStore, type ComponentType } from 'react'
import { TOOL, receipt, readCard, validateGraphInput, widgetArgs, type Card } from '../shared/render.ts'
import { validateFlow } from '../shared/flow.ts'
import { validatePinout } from '../shared/pinout.ts'
import { validateWidget } from '../shared/protocol.ts'
import { parseScene } from '../shared/scene.ts'
import { parseFirstJson } from '../shared/loose-json.ts'
import { DemoFence } from './demo.tsx'
import { draftFor, type DraftHost } from './draft.ts'
import type { CardBinding } from './selection-frame.tsx'
import { revisionSlot, selectionsFor } from './selection-store.ts'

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

function addCard(previous:Entry[],card:Card,call:string) {
  const entries=previous.slice()
  const index=entries.findIndex(item=>item.card.id===card.id)
  // A row may already have committed one proposal before the tail mounts.
  // Keep proposals distinct until the session's accepted slot is known.
  if (index<0 || card.update || entries[index].card.update) entries.push({card,calls:[call]})
  else entries[index]={card,calls:[...entries[index]!.calls,call]}
  return entries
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
    return {...state,pending,entries:addCard(state.entries,card,call)}
  },
  buildLocationData({state}:{state?:TurnState},scope:string) {
    if (scope!=='turn' || !state?.entries.length) return null
    return {kind:'turn',key:DATA_KEY,turn:state.turn,value:state.entries}
  },
}

// Nested calls have no data.turn. DSH supplies their turn via the resolved
// location, after match(). Fold settled dispatches in session order and let
// only turn/end publish the turn key. Never inspect the run_code program.
const PTC_KEY = 'dsh-widget-ptc'
type Dispatch = {type:string;seq:number;data:{
  turn?:number;name?:string;subCallId?:string;isError?:boolean;meta?:unknown;content?:unknown;arguments?:unknown
}}
type DispatchState = {turn:number;entries:Entry[];closed:boolean}
type Reader = {previous(kind:string):{state:DispatchState}|undefined}
export const ptcTurns = {
  kind:PTC_KEY,
  match({type,seq,data}:Dispatch) {
    if (type==='turn/end' && Number.isInteger(data?.turn)) return {id:'end:'+data.turn,role:'start'}
    if (type!=='tool/ptc-dispatch' || data?.name!==TOOL || data.isError!==false ||
      typeof data.subCallId!=='string' || !data.subCallId || !Number.isSafeInteger(seq)) return null
    return {id:'dispatch:'+seq,role:'start'}
  },
  start(_:unknown,{event,location}:{event:Dispatch;location?:{turn?:{turn:number}}},reader?:Reader):DispatchState {
    const {data}=event
    const closed=event.type==='turn/end'
    const turn=closed?data.turn:location?.turn?.turn
    if (turn===undefined || !Number.isSafeInteger(turn) || turn<0) return {turn:-1,entries:[],closed}
    const prev=reader?.previous?.(PTC_KEY)?.state
    const entries=prev?.turn===turn && !prev.closed ? prev.entries : []
    if (closed || !data.subCallId) return {turn,entries,closed}
    const card=receipt(data.meta,data.content,widgetArgs(data.arguments))
    return {turn,closed,entries:card ? addCard(entries,card,data.subCallId) : entries}
  },
  update:({state}:{state:DispatchState})=>state,
  buildLocationData({state}:{state?:DispatchState},scope:string) {
    if (scope!=='turn' || !state?.closed || !state.entries.length) return null
    return {kind:'turn',key:PTC_KEY,turn:state.turn,value:state.entries}
  },
}

type Hook = (selector:(v:boolean)=>boolean)=>boolean
type Base = {sessionId:string;useInteractivePreview?:Hook;appendToDraft?:(text:string)=>boolean}
type Row = Base & {phase:string;callId:string;block:{meta?:unknown;content?:unknown;isError?:boolean;call?:{argsRaw?:string}|null}}
type Turn = Base & {turn:{data:{get:(key:string)=>unknown}}}
export type Host = DraftHost & {
  slots:{inject:(name:string,cb:()=>unknown)=>unknown;register:(spec:object,view:unknown)=>()=>void}
  configForms:{developerTools:{enabled:unknown}}
  inject?:(keys:string[],cb:(ctx:Host)=>unknown)=>unknown
  uiConversation?:{events:{register:(def:typeof widgetTurns|typeof ptcTurns)=>()=>void}}
}
const disabled: Hook = () => false
const toolSource=(callId:string,card:Card)=>'tool:'+callId+'\n'+card.code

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

const record=(v:unknown):v is Record<string,unknown> => !!v && typeof v==='object' && !Array.isArray(v)

function stableJson(value:unknown) {
  return JSON.stringify(value,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])) : v)
}

// Normalize tool-supported declarative types without executing scripts.
// Callers pass the complete JSON object so unknown keys (like id) or invalid
// titles still fail the same validators used by the body renderers.
function widgetSpec(spec:Record<string,unknown>) {
  let normalized:unknown=spec
  if (['plot','sine','damping','binary-search','hanoi'].includes(spec.type as string)) {
    const result=validateWidget(spec)
    if (!result.ok) return null
    normalized=result.widget
  } else if (spec.type==='pinout' || spec.type==='flow') {
    const result=spec.type==='flow' ? validateFlow(spec) : validatePinout(spec)
    if (!result.ok) return null
    normalized=result.spec
  } else if (spec.type==='mindmap' || spec.type==='graph') {
    const result=validateGraphInput(spec)
    if (!result.ok) return null
    normalized=result.spec
  } else return null
  if (record(normalized)) {
    const {title:_,...rest}=normalized
    normalized=rest
  }
  return 'widget:'+stableJson(normalized)
}

// Inspect a closing-body fence statically. Only fences the current renderers can
// display as-is may stand in for a tool card; scripts, raw HTML and JSON that fails
// validation (including extra top-level id or invalid title) never suppress a card.
function bodyFence(code:string,three:boolean,info:string) {
  if (code.length>8000 || !code.trimStart().startsWith('{')) return null
  let key:string|null=null
  if (three) {
    const scene=parseScene(code)
    key=scene?.ok ? 'scene:'+stableJson(scene.scene) : null
  } else {
    const parsed=parseFirstJson(code)
    if (parsed.ok && record(parsed.value)) key=widgetSpec(parsed.value)
  }
  if (!key) return null
  // Explicit same-id replacement is declared only in fence metadata: id=xxx.
  const id=/(?:^|[ \t])id=([a-zA-Z0-9_-]{1,48})(?=[ \t]|$)/.exec(info)?.[1] ?? null
  return {id,key}
}

function bodyText(turn:Turn['turn']) {
  const tail=turn.data.get('turn-tail') as {closing?:unknown;blocks?:unknown} | undefined
  const closing=record(tail?.closing) ? tail.closing : undefined
  const blocks=Array.isArray(closing?.blocks) ? closing.blocks
    : Array.isArray(tail?.blocks) ? tail.blocks : []
  return blocks.filter(b=>record(b) && b.kind==='text' && typeof b.text==='string')
    .map(b=>(b as {text:string}).text).join('\n')
}

function visibleTailCards(entries:Entry[],text:string) {
  const replacedIds=new Set<string>()
  const inBody=new Set<string>()
  const pattern=/^[ \t]*(`{3,})(widget(?:-3d)?)((?:[ \t]+[^\n`]*)?)\r?\n([\s\S]*?)\r?\n[ \t]*\1[ \t]*\r?$/gm
  const fences=[...text.matchAll(pattern)]
  for (const match of fences) {
    const info=bodyFence(match[4]!,match[2]==='widget-3d',(match[3] ?? '').trim())
    if (!info) continue
    inBody.add(info.key)
    // Explicit same-id body replacement; scripts and invalid JSON never get here.
    if (info.id) replacedIds.add(info.id)
  }
  // An older answer may end with a same-title custom model after multiple
  // attempts at one preset. Keep the earlier card accessible. A title alone
  // is not evidence of replacement, and we never run the script here.
  const single=fences.length===1 ? fences[0] : undefined
  const foldTitle=entries.length===1 && entries[0].calls.length>1 &&
    single?.[2]==='widget-3d' && single[4].length<=128000 &&
    /^\s*<script\s*>[\s\S]*?\bDSH3D\.show\s*\([\s\S]*<\/script\s*>\s*$/i.test(single[4])
    ? single[3].trim() : null
  const out:{card:Card;fold:boolean}[]=[]
  const seenIds=new Set<string>()
  const seenKeys=new Set<string>()
  // A mixed group must reach the version-aware selector even when the last
  // entry happens to be the base card (e.g. partial history hydration).
  const proposals=new Map(entries.filter(e=>e.card.update).map(e=>[e.card.id,e.card]))
  for (let i=entries.length-1;i>=0;i--) {
    const card=proposals.get(entries[i].card.id)??entries[i].card
    if (seenIds.has(card.id)) continue
    seenIds.add(card.id)
    const key=bodyFence(card.code,card.kind==='scene','')?.key
    if (key && !card.update) {
      // Same normalized chart already rendered in body, or body explicitly owns this id.
      if (inBody.has(key) || replacedIds.has(card.id)) continue
      // Identical declarative scene/preset within the tail.
      if (card.kind==='scene' && seenKeys.has(key)) continue
      seenKeys.add(key)
    }
    out.unshift({card,fold:card.kind==='scene' && card.title===foldTitle})
  }
  return out
}

export function registerCards(ctx:Host, Widget:ComponentType<{code:string;lang:string;streaming:boolean;children:React.ReactNode;onWidgetAction:()=>void;binding?:CardBinding}>, dock?:import('./demo-dock.tsx').DemoDock) {
  const owner=createOwnership()
  const key=(session:string,id:string)=>JSON.stringify([session,id])
  const inject=(id:string)=>({hooks:{interactivePreview:ctx.configForms.developerTools.enabled},appendToDraft:draftFor(ctx,id)})
  function View({card,useInteractivePreview:hook,sessionId,callId,appendToDraft}:Base & {card:Card;callId?:string}) {
    if (card.kind==='scene') return <DemoFence lang="widget-3d" code={card.code} meta={card.title} streaming={false}
      {...{sessionId,appendToDraft,dock}} useInteractivePreview={hook??disabled}>{null}</DemoFence>
    const binding=sessionId && callId ? {sessionId,id:card.id,source:toolSource(callId,card),appendToDraft,update:card.update,updatable:true} : undefined
    if (card.update && !binding) return <small>无法确认会话，原图已保留。</small>
    return <Widget binding={binding} code={card.code} lang="widget" streaming={false} onWidgetAction={()=>{}}>{null}</Widget>
  }
  function ToolRow({phase,block,callId,sessionId,useInteractivePreview,appendToDraft}:Row) {
    const covered=useSyncExternalStore(owner.subscribe,()=>owner.has(key(sessionId,callId)))
    if (phase!=='result') return <span role="status">正在准备交互图…</span>
    const card=!block.isError && receipt(block.meta,block.content,block.call?.argsRaw)
    if (!card) return <span role="status">交互图未生成，可让模型用 widget 代码块重试。</span>
    return covered ? <small>{card.update?'已提交更新':'已生成'} · {card.title}</small>
      : <View {...{card,sessionId,callId,useInteractivePreview,appendToDraft}}/>
  }
  function ReplayedUpdate({attempts,...base}:Base & {attempts:Entry[]}) {
    const store=selectionsFor(base.sessionId)
    const selected=useSyncExternalStore(store.subscribe,()=>{
      let pending:Entry|undefined, original:Entry|undefined, previous:Entry|undefined
      for (const entry of attempts) {
        const {card,calls}=entry
        const u=card.update, call=calls.at(-1)
        if (!u) {original=entry; continue}
        if (!call) continue
        const slot=revisionSlot(toolSource(call,card),card.id,u)
        const ref=store.locate(card.id,u,slot)
        if (!ref) continue
        const page=store.get(ref)
        if (page.slot===slot) return entry
        if (store.matches(ref,u,card.id)) pending=entry
        if (page.previous?.slot===slot) previous=entry
      }
      return pending??original??previous??attempts.at(-1)!
    })
    return <View {...base} card={selected.card} callId={selected.calls.at(-1)}/>
  }
  function Tail({turn,sessionId,useInteractivePreview,appendToDraft}:Turn) {
    const raw=turn.data.get(DATA_KEY), nested=turn.data.get(PTC_KEY)
    const entries=React.useMemo<Entry[]>(()=>[raw,nested].flatMap(list=>Array.isArray(list) ? list.flatMap(entry=>{
      if (!record(entry) || !Array.isArray(entry.calls)) return []
      const card=readCard(entry.card)
      return card ? [{card,calls:entry.calls.filter(c=>typeof c==='string')}] : []
    }) : []),[raw,nested])
    useLayoutEffect(()=>{
      if (entries.length) return owner.mount(entries.flatMap(entry=>entry.calls.map(call=>key(sessionId,call))))
    },[sessionId,entries])
    if (!entries.length) return null
    const cards=visibleTailCards(entries,bodyText(turn))
    return <>{cards.map(({card,fold})=>{
      if (card.update) return <ReplayedUpdate key={card.id} attempts={entries.filter(e=>e.card.id===card.id)}
        {...{sessionId,useInteractivePreview,appendToDraft}}/>
      const callId=entries.find(entry=>entry.card===card)?.calls.at(-1)
      const view=<View key={card.id} {...{card,callId,sessionId,useInteractivePreview,appendToDraft}}/>
      return fold ? <details key={card.id}>
        <summary>查看此前的预设图 · {card.title}</summary>{view}
      </details> : view
    })}</>
  }

  ctx.slots.inject('tool.call.toolview',()=>ctx.slots.register({name:'tool.call.toolview',key:TOOL,inject},ToolRow))
  ctx.inject?.(['uiConversation'], scope=>{
    const events=scope.uiConversation?.events
    if (!events?.register) return
    const disposePtc=events.register(ptcTurns)
    const dispose=events.register(widgetTurns)
    scope.slots.inject('conversation.chat.turnTail',()=>{
      try { return scope.slots.register({name:'conversation.chat.turnTail',id:'dsh-widget/tail',order:45,inject},Tail) }
      catch { return undefined } // Earlier chain-slot hosts retain the tool row.
    })
    return ()=>{dispose();disposePtc()}
  })
}

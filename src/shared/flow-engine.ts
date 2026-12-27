import type {Network} from './flow.ts'

// Time is in tenths of a simulated second. No timers, DOM references or random
// choices enter this state. A manual step and an automatic step are identical.
export const TICKS_PER_SECOND=10
export const LAST_TICK=99_999_999
type Work = {job:number; left:number; busy:number; sent:number; down:boolean}
type Parcel = {job:number; ready:number}
type Event = {tick:number; kind:'in'|'start'|'send'|'exit'|'stop'|'resume'; job:number; station:number; to?:number}
export type FlowState = {
  tick:number
  interval:number
  lastArrival:number
  arrived:number
  issued:number
  cursor:number
  finished:number
  finishedSum:number
  work:Work[]
  belts:Parcel[][]
  log:Event[]
}

export function initialFlow(net:Network):FlowState {
  return {
    tick:0, interval:Math.round(net.spec.interval*TICKS_PER_SECOND), lastArrival:0,
    arrived:0, issued:0, cursor:0, finished:0, finishedSum:0,
    work:net.nodes.map(()=>({job:0,left:0,busy:0,sent:0,down:false})),
    belts:net.links.map(()=>[]), log:[],
  }
}

export function stationStatus(w:Work) {
  if (w.down) return 'down'
  return w.job===0 ? 'idle' : w.left>0 ? 'busy' : 'held'
}

function record(s:FlowState,kind:Event['kind'],job:number,station=-1,to?:number) {
  s.log.unshift({tick:s.tick,kind,job,station,to})
  if (s.log.length>48) s.log.pop()
}

export function setStopped(state:FlowState,station:number,down:boolean) {
  if (!state.work[station] || state.work[station].down===down) return state
  const next={...state,work:state.work.slice(),log:state.log.slice()}
  const current=next.work[station]={...state.work[station],down}
  record(next,down?'stop':'resume',current.job,station)
  return next
}

// Prefer an available route with less backlog. Rotate ties, so equally fast
// parallel lines receive work even when every delivery finds both lines empty.
function route(net:Network,s:FlowState,i:number) {
  const {outputs}=net.nodes[i]
  let choice=-1, cost=Infinity
  for (let j=0;j<outputs.length;j++) {
    const edge=outputs[(s.work[i].sent+j)%outputs.length]
    const to=s.work[net.links[edge].to]
    const count=s.belts[edge].length
    if (to.down || count>=net.spec.capacity) continue
    const load=count+(to.job?1:0)
    if (load<cost) {choice=edge;cost=load}
  }
  return choice
}

function start(net:Network,s:FlowState,i:number,job:number) {
  s.work[i].job=job
  s.work[i].left=net.nodes[i].duration
  record(s,'start',job,i)
}

function tick(net:Network,s:FlowState) {
  s.tick++
  // Identifiers in the single input FIFO are exactly [issued+1, arrived].
  // This interval stays constant-size even when all servers are stopped.
  if (!s.arrived || s.tick-s.lastArrival>=s.interval) {
    s.lastArrival=s.tick
    record(s,'in',++s.arrived)
  }
  // 1. Finish work already in service. A stopped station neither works nor
  // releases a finished item. A full belt holds it here until space is free.
  for (const [i,w] of s.work.entries()) {
    if (w.down || !w.job) continue
    if (w.left>0) {w.left--;w.busy++}
    if (w.left>0) continue
    if (net.nodes[i].outputs.length) {
      const edge=route(net,s,i)
      if (edge<0) continue
      s.belts[edge].push({job:w.job,ready:s.tick+net.travelTicks})
      record(s,'send',w.job,i,net.links[edge].to)
    } else {
      s.finished++
      s.finishedSum+=w.job
      record(s,'exit',w.job,i)
    }
    w.sent++
    w.job=0
  }
  // 2. Merge by actual arrival time, then by ticket. A new transfer always
  // spends at least one tick in transit. Iteration order cannot skip a stage.
  for (const [i,node] of net.nodes.entries()) {
    if (s.work[i].down || s.work[i].job) continue
    let from=-1
    for (const edge of node.inputs) {
      const head=s.belts[edge][0]
      if (!head || head.ready>s.tick) continue
      const best=s.belts[from]?.[0]
      if (!best || head.ready<best.ready || (head.ready===best.ready && head.job<best.job)) from=edge
    }
    if (from>=0) start(net,s,i,s.belts[from].shift()!.job)
  }
  // 3. Dispatch queued arrivals only to idle entry stations.
  const first=s.cursor
  for (let n=0;n<net.sources.length && s.issued<s.arrived;n++) {
    const slot=(first+n)%net.sources.length
    const i=net.sources[slot]
    if (s.work[i].down || s.work[i].job) continue
    start(net,s,i,++s.issued)
    s.cursor=(slot+1)%net.sources.length
  }
}

export function advanceFlow(net:Network,state:FlowState,steps=1) {
  if (!Number.isSafeInteger(steps) || steps<=0 || state.tick>=LAST_TICK) return state
  const s={...state,work:state.work.map(w=>({...w})),belts:state.belts.map(b=>b.slice()),log:state.log.slice()}
  const end=Math.min(LAST_TICK,state.tick+steps)
  while (s.tick<end) tick(net,s)
  return s
}

// Report only completed steps, exactly as the client displays them. Track ties
// and transfers that fill and drain before the bounded preview ends.
export function previewFlow(net:Network) {
  const state=initialFlow(net)
  const firstFull=net.links.map(()=>0)
  while (state.tick<30*TICKS_PER_SECOND) {
    tick(net,state)
    for (let i=0;i<firstFull.length;i++) {
      if (!firstFull[i] && state.belts[i].length===net.spec.capacity) firstFull[i]=state.tick
    }
  }
  return {state,firstFull}
}

/** Include queued, moving, waiting-to-transfer and stopped jobs, exactly once.
 * Also check the sum of ticket numbers; simple totals alone miss replacements. */
export function flowCounts(s:FlowState) {
  const ids=new Set<number>()
  let active=0, transit=0, sum=s.finishedSum, valid=true
  function own(job:number) {
    if (!Number.isInteger(job) || job<1 || job>s.issued || ids.has(job)) valid=false
    ids.add(job)
    sum+=job
  }
  for (const w of s.work) if (w.job) {active++;own(w.job)}
  for (const belt of s.belts) for (const p of belt) {transit++;own(p.job)}
  const waiting=s.arrived-s.issued
  const total=waiting+transit+active+s.finished
  return {waiting,transit,active,total,valid:valid && waiting>=0 && total===s.arrived &&
    sum===s.issued*(s.issued+1)/2}
}

/** Common labels and units for the on-screen counters and the tool receipt. */
export function flowCounters(net:Network,s:FlowState,counts=flowCounts(s)) {
  const {waiting,active,transit}=counts
  return net.spec.mode==='queue'
    ?{'总到达':s.arrived,'等候':waiting,'服务中':active,'离开':s.finished}
    :{'累计投入':s.arrived,'等候':waiting,'在途':transit,'工位内':active,'成品':s.finished}
}

export function occupancy(state:FlowState,i:number) {
  return state.tick ? Math.round(100*state.work[i].busy/state.tick) : 0
}

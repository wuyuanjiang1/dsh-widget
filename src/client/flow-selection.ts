import {compileFlow, type Flow, type Network} from '../shared/flow.ts'
import {flowCounts, initialFlow, LAST_TICK, occupancy, stationStatus, type FlowState} from '../shared/flow-engine.ts'
import type {SelectionSpec} from './selection-spec.ts'

export const rates=[0.5,1,2,4,8]
export type Position={sim:FlowState; focus:number; speed:number}

export const startPosition=(net:Network):Position=>({sim:initialFlow(net),focus:net.sources[0],speed:1})

// Keep the checkpoint small enough for both the current and undo slots. The
// event log and auto-play flag are transient. Never save HTML or model labels.
export function checkpoint({sim:s,focus,speed}:Position) {
  return {focus,speed, tick:s.tick, interval:s.interval,last:s.lastArrival,cursor:s.cursor,
    arrived:s.arrived,issued:s.issued,finished:s.finished,sum:s.finishedSum,
    work:s.work.map(w=>[w.job,w.left,w.busy,w.sent,w.down]),
    belts:s.belts.map(q=>q.map(p=>[p.job,p.ready]))}
}

function int(n:unknown,max:number,min=0):n is number {
  return typeof n==='number' && Number.isSafeInteger(n) && n>=min && n<=max
}

// A stored checkpoint is untrusted, including its array lengths and ticket IDs.
// A stale or invalid one starts the current network empty.
export function resumePosition(net:Network,value:unknown):Position|undefined {
  if (!value || typeof value!=='object') return
  const {focus,speed,tick,interval,last,cursor,arrived,issued,finished,sum,work,belts}=value as Record<string,unknown>
  if (!int(tick,LAST_TICK) || !int(interval,300,1) || !int(last,tick,tick?1:0) ||
      !int(arrived,last,tick?1:0) || !int(issued,arrived) || !int(finished,issued) ||
      !int(sum,issued*(issued+1)/2,finished*(finished+1)/2) ||
      !int(focus,net.nodes.length-1) || !int(cursor,net.sources.length-1) ||
      typeof speed!=='number' || !rates.includes(speed) ||
      !Array.isArray(work) || work.length!==net.nodes.length ||
      !Array.isArray(belts) || belts.length!==net.links.length) return
  const s:FlowState={tick,interval,lastArrival:last,cursor,arrived,issued,finished,
    finishedSum:sum,work:[],belts:[],log:[]}
  let exits=0, starts=0
  for (const [i,row] of work.entries()) {
    if (!Array.isArray(row) || row.length!==5) return
    const [job,left,busy,sent,down]=row
    const n=net.nodes[i]
    if (!int(job,issued) || !int(left,job?n.duration:0) || !int(busy,tick) ||
        !int(sent,issued) || typeof down!=='boolean' ||
        sent*n.duration+(job?n.duration-left:0)!==busy) return
    if (!n.outputs.length) exits+=sent
    if (!n.inputs.length) starts+=sent+Number(!!job)
    s.work.push({job,left,busy,sent,down})
  }
  if (exits!==finished || starts!==issued) return
  for (const q of belts) {
    if (!Array.isArray(q) || q.length>net.spec.capacity) return
    const restored:FlowState['belts'][number]=[]
    let previous=0
    for (const item of q) {
      if (!Array.isArray(item) || item.length!==2 || !int(item[0],issued,1) ||
          !int(item[1],tick+net.travelTicks,previous+1)) return
      previous=item[1]
      restored.push({job:item[0],ready:item[1]})
    }
    s.belts.push(restored)
  }
  return flowCounts(s).valid ? {sim:s,focus,speed} : undefined
}

export function flowSelection(spec:Flow,title:string):SelectionSpec {
  const net=compileFlow(spec)
  return {
    title:spec.title?title:spec.mode==='queue'?'排队模拟':'流水线模拟',
    restore(raw) {
      const p=resumePosition(net,raw.flow)
      return p?{flow:checkpoint(p)}:{}
    },
    describe(raw) {
      const {sim:s,focus,speed}=resumePosition(net,raw.flow)??startPosition(net)
      const {waiting,transit,active}=flowCounts(s)
      const w=s.work[focus],n=net.nodes[focus]
      const status={down:'停机',idle:'空闲',busy:'忙碌',held:'等待转出'}[stationStatus(w)]
      const stopped=net.nodes.filter((_,i)=>s.work[i].down).map(n=>n.id)
      return '模拟 '+(s.tick/10).toFixed(1)+' 秒，'+speed+'×，间隔 '+s.interval/10+' 秒。'+
        (spec.mode==='queue'
          ?'到达 '+s.arrived+'，等候 '+waiting+'，服务中 '+active+'，离开 '+s.finished
          :'投入 '+s.arrived+'，入口等候 '+waiting+'，在途 '+transit+'，工位内 '+active+'，成品 '+s.finished)+
        '。选中 '+n.id+' '+n.name+'（'+status+'，占用率 '+occupancy(s,focus)+'%'+
        (w.job?'，编号 '+w.job+'，剩余 '+w.left/10+' 秒':'')+'）'+
        (stopped.length?'。停机 '+stopped.join('、'):'')
    },
  }
}

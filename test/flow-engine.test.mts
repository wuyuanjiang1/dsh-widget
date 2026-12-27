import {test} from 'node:test'
import assert from 'node:assert/strict'
import {compileFlow, validateFlow, type Network} from '../src/shared/flow.ts'
import {advanceFlow, flowCounters, flowCounts, previewFlow, initialFlow, LAST_TICK, occupancy, setStopped, stationStatus, type FlowState} from '../src/shared/flow-engine.ts'
import {checkpoint, flowSelection, resumePosition, startPosition} from '../src/client/flow-selection.ts'
import {layoutLine} from '../src/client/flow-map.tsx'

function network(input:unknown) {
  const result=validateFlow(input)
  if (!result.ok) throw Error(result.error)
  return compileFlow(result.spec)
}

const line=network({type:'flow',mode:'line',capacity:2,travel:0.5,interval:0.2,stations:[
  {id:71,seconds:0.6},{id:14,seconds:0.3,next:[22]},{id:9,seconds:0.2,next:[14,6]},
  {id:22,seconds:0.2,next:[71]},{id:6,seconds:0.8,next:[71]},
]})
const queue=network({type:'flow',mode:'queue',interval:1.5,autoplay:false,stations:[
  {id:'C',seconds:6},{id:'A',seconds:3},{id:'B',seconds:4},
]})
const ids=(net:Network)=>net.levels.map(l=>l.map(i=>net.nodes[i].id))
const jobs=(s:FlowState)=>[...s.work.map(w=>w.job).filter(Boolean),...s.belts.flat().map(p=>p.job)]

test('flow 乱序工位按依赖分层，跨层路径从顶部绕行，布局与时钟无关',()=>{
  assert.deepEqual(ids(line),[['9'],['14','6'],['22'],['71']])
  for (const width of [0,290,389,726,1220]) {
    const {boxes,paths,w,height,width:size}=layoutLine(line,width)
    for (const b of boxes) {
      assert.ok(b.x>=0 && b.x+w<=size && b.y>=0 && b.y+78<=height)
      for (const other of boxes) if (b!==other)
        assert.ok(Math.abs(b.x-other.x)>=w || Math.abs(b.y-other.y)>=78)
    }
    const bypass=paths.find(p=>p.d.includes(' V'))!
    assert.ok(Number(/ V(\d+) /.exec(bypass.d)?.[1])<Math.min(...boxes.map(b=>b.y)))
  }
})

test('flow 单步先到达再处理，批量推进与逐步相同，复位无残留',()=>{
  const start=initialFlow(queue)
  const first=advanceFlow(queue,start)
  assert.equal(first.tick,1)
  assert.deepEqual(first.work.map(w=>w.job),[1,0,0])
  assert.equal(first.work[0].left,60)
  assert.equal(occupancy(first,0),0)
  const third=advanceFlow(queue,first,30)
  assert.deepEqual(third.work.map(w=>w.job),[1,2,3])
  assert.deepEqual(third.work.map(w=>w.left),[30,15,40])
  assert.equal(occupancy(third,0),97)
  const completed=advanceFlow(queue,third,15)
  assert.equal(completed.finished,1)
  assert.equal(completed.finishedSum,2)
  assert.deepEqual(completed.work.map(w=>w.job),[1,4,3])
  for (const net of [line,queue]) {
    const initial=initialFlow(net)
    let s=initial
    for (let i=0;i<427;i++) s=advanceFlow(net,s)
    assert.deepEqual(advanceFlow(net,initial,427),s)
    assert.deepEqual(initial,initialFlow(net))
    for (const n of [0,-1,NaN,Infinity,1.5]) assert.equal(advanceFlow(net,s,n),s)
    assert.equal(s.log.length,48)
  }
  assert.deepEqual(start,initialFlow(queue))
})

test('flow 末端停机形成背压，已做完的上游工件在停机期间不能趁机转出',()=>{
  const net=network({type:'flow',mode:'line',capacity:1,travel:0.2,interval:0.1,
    stations:[{id:8,seconds:0.1,next:[17]},{id:17,seconds:1}]})
  let s=advanceFlow(net,initialFlow(net),6)
  assert.equal(stationStatus(s.work[0]),'held')
  const held=s.work[0]
  assert.equal(held.job,3)
  assert.equal(s.belts[0][0].job,2)
  assert.equal(s.work[1].job,1)
  s=setStopped(s,0,true)
  const stopped=advanceFlow(net,s,65)
  assert.deepEqual(stopped.work[0],{...held,down:true})
  assert.equal(stopped.belts[0].length,0)
  assert.equal(stopped.finished,2)
  assert.equal(held.busy,3) // Includes work completed but still waiting for a free belt.
  assert.equal(occupancy(stopped,0),Math.round(300/71))
  s=setStopped(stopped,0,false)
  s=advanceFlow(net,s)
  assert.equal(s.belts[0][0].job,3)
  assert.equal(s.work[0].job,4)
  s=setStopped(s,1,true)
  const more=advanceFlow(net,s,30)
  assert.equal(more.work[1].job,0)
  assert.equal(more.belts[0][0].job,3)
  assert.equal(stationStatus(more.work[0]),'held')
  assert.ok(flowCounts(more).valid)
  assert.ok(advanceFlow(net,setStopped(more,1,false),100).finished>3)
})

test('flow 独立追踪 6000 步的路线与每条带 FIFO，反复堵塞、变速、恢复，无重复或漏件',()=>{
  let s=initialFlow(line)
  const finished=new Set<number>(), routes=new Map<number,string[]>()
  const belts=line.links.map(()=>[] as number[])
  for (let t=1;t<=6000;t++) {
    if (t%211===1) s=setStopped(s,Math.floor(t/211)%5,true)
    if (t%211===95) s=s.work.reduce((v,_,i)=>setStopped(v,i,false),s)
    if (t%377===0) s={...s,interval:t%2?5:1}
    const before=s
    s=advanceFlow(line,s)
    for (const ev of s.log.filter(e=>e.tick===s.tick && e.job>0 && e.kind!=='stop' && e.kind!=='resume').reverse()) {
      if (ev.kind==='in') continue
      const n=line.nodes[ev.station]
      const route=routes.get(ev.job)??[]
      if (ev.kind==='start') {
        if (route.length) {
          const edge=line.links.findIndex(l=>line.nodes[l.from].id===route.at(-1) && l.to===ev.station)
          assert.ok(edge>=0)
          assert.equal(belts[edge].shift(),ev.job)
        } else assert.equal(n.id,'9')
        routes.set(ev.job,[...route,n.id])
      } else if (ev.kind==='send') {
        const edge=n.outputs.find(i=>line.links[i].to===ev.to)!
        belts[edge].push(ev.job)
        assert.ok(belts[edge].length<=2)
      } else if (ev.kind==='exit') {
        assert.ok(!finished.has(ev.job))
        assert.ok(['9-14-22-71','9-6-71'].includes(route.join('-')))
        finished.add(ev.job)
      }
    }
    for (let i=0;i<s.work.length;i++) if (s.work[i].down) assert.deepEqual(s.work[i],before.work[i])
    assert.deepEqual(s.belts.map(b=>b.map(p=>p.job)),belts)
    const live=jobs(s)
    assert.ok(!live.some(j=>finished.has(j)))
    assert.equal(new Set(live).size+finished.size,s.issued)
    assert.ok(flowCounts(s).valid)
    if (t%100===0) assert.ok(resumePosition(line,checkpoint({...startPosition(line),sim:s})))
  }
  assert.ok(finished.size>500)
  assert.ok(s.work.every(w=>w.sent>0))
})

test('flow 全部停办时长队列空间有界，恢复严格按共同等候顺序，计数可连续核对',()=>{
  let s=initialFlow(queue)
  for (let i=0;i<3;i++) s=setStopped(s,i,true)
  s=advanceFlow(queue,{...s,interval:1},50000)
  assert.equal(s.arrived,50000)
  assert.equal(s.issued,0)
  assert.ok(JSON.stringify(s).length<5000)
  assert.equal(flowCounts(s).waiting,50000)
  for (let i=0;i<3;i++) s=setStopped(s,i,false)
  let last=0
  for (let i=0;i<5000;i++) {
    s=advanceFlow(queue,s)
    const batch=s.log.filter(e=>e.tick===s.tick && e.kind==='start').reverse()
    for (const e of batch) assert.equal(e.job,++last)
    assert.ok(flowCounts(s).valid)
  }
  assert.ok(last>300)
  assert.equal(s.issued,last)
  assert.ok(s.work.every(w=>w.sent>60))
  assert.ok(!flowCounts({...s,finishedSum:s.finishedSum+1}).valid)
})

test('flow 只恢复经过校验的有限快照，读数含停机工位，恢复后与原仿真继续一致',()=>{
  const s=setStopped(advanceFlow(line,initialFlow(line),130),1,true)
  const pos={sim:s,focus:1,speed:4}
  const data=checkpoint(pos)
  const restored=resumePosition(line,JSON.parse(JSON.stringify(data)))!
  assert.deepEqual(restored,{...pos,sim:{...s,log:[]}})
  assert.deepEqual(advanceFlow(line,restored.sim,300),advanceFlow(line,s,300))
  const fields=flowSelection(line.spec,'流水线')
  assert.match(fields.describe({flow:data}),/13.0 秒，4×.*停机 14/)
  for (const bad of [{speed:1000},{tick:-1},{interval:301},{issued:0},{sum:data.sum+1},{focus:50},
    {work:data.work.slice(1)},{work:[['3'],...data.work.slice(1)]},{belts:[[[0,0]],...data.belts.slice(1)]},
    {belts:data.belts.map(()=>[[1,100],[2,90]])},{cursor:33}]) {
    assert.deepEqual(fields.restore({flow:{...data,...bad}}),{})
  }
  const dupe=advanceFlow(queue,initialFlow(queue),31)
  dupe.work[1].job=1
  dupe.finishedSum++
  assert.equal(flowCounts(dupe).valid,false)
  assert.ok(!resumePosition(queue,data))
})

test('flow 模拟时间上限保持整数精度且不反绕',()=>{
  const net=network({type:'flow',mode:'queue',interval:0.1,stations:[{id:1,seconds:0.1}]})
  const tick=LAST_TICK-2
  const s={...initialFlow(net),arrived:tick,issued:tick,lastArrival:tick,tick,
    finished:tick-1,finishedSum:(tick-1)*tick/2,work:[{job:tick,left:1,busy:tick-1,sent:tick-1,down:false}]}
  const end=advanceFlow(net,s,10)
  assert.equal(end.tick,LAST_TICK)
  assert.equal(end.arrived,LAST_TICK)
  assert.ok(flowCounts(end).valid && Number.isSafeInteger(end.finishedSum))
  assert.ok(resumePosition(net,checkpoint({...startPosition(net),sim:end})))
  assert.equal(advanceFlow(net,end),end)
})

test('flow 回执逐步预演对齐实际播放，保留各支路首次满载时刻和同时满载的工位',()=>{
  const scan=network({type:'flow',mode:'line',capacity:3,travel:0.6,interval:0.5,
    stations:[{id:17,seconds:0.8,next:[8]},{id:43,seconds:2.6,next:[8]},{id:8,seconds:1.4}]})
  const {state,firstFull}=previewFlow(scan)
  assert.deepEqual(firstFull,[51,110])
  assert.deepEqual(flowCounters(scan,state),{累计投入:60,等候:31,在途:6,工位内:3,成品:20})
  const simultaneous=network({type:'flow',mode:'line',interval:0.1,capacity:1,
    stations:[{id:17,seconds:0.2,next:[8]},{id:43,seconds:0.1,next:[8]},{id:8,seconds:1.4}]})
  assert.deepEqual(previewFlow(simultaneous).firstFull,[3,3])
  const sparse=network({type:'flow',mode:'line',interval:30,
    stations:[{id:'x',next:['y']},{id:'y'}]})
  assert.deepEqual(previewFlow(sparse).firstFull,[0])
  assert.deepEqual(previewFlow(queue).firstFull,[])
  for (const net of [scan,simultaneous,sparse,queue,line]) {
    const preview=previewFlow(net)
    assert.deepEqual(preview.state,advanceFlow(net,initialFlow(net),300))
    assert.equal(flowCounts(preview.state).valid,true)
    assert.deepEqual(preview,previewFlow(net))
  }
})

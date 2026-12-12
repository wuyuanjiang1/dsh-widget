import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import {createSandbox, disposeSharedSandbox, getSharedSandbox} from '../src/client/sandbox.ts'

const dom = new JSDOM('<main></main>')
const w = dom.window
Object.assign(globalThis,{window:w,document:w.document})
const main = document.querySelector('main')!
let adds=0, removes=0
const add=w.addEventListener.bind(w), remove=w.removeEventListener.bind(w)
w.addEventListener=(kind,...args)=>{ if(kind==='message') adds++; add(kind,...args) }
w.removeEventListener=(kind,...args)=>{ if(kind==='message') removes++; remove(kind,...args) }

const sandbox=createSandbox(main)
const calls: string[]=[]
const first=sandbox.run('first',1000)
const second=sandbox.run('second',1000)
const child=main.querySelector('iframe')!.contentWindow!
child.postMessage=({id})=>{ calls.push(id) }
const message=(data:object)=>w.dispatchEvent(new w.MessageEvent('message',{source:child,data:{__wt:1,...data}}))
const finish=(id:string)=>message({kind:'result',ok:true,id,json:id})
message({kind:'ready'})
await Promise.resolve()
assert.equal(calls.length,2)
finish(calls[1])
finish(calls[0])
assert.deepEqual(await first,{ok:true,json:calls[0]})
assert.deepEqual(await second,{ok:true,json:calls[1]})
for(let i=2;i<52;i++){
  const next=sandbox.run('again',1000)
  await Promise.resolve()
  finish(calls[i])
  assert.deepEqual(await next,{ok:true,json:calls[i]})
}
assert.deepEqual([adds,removes],[1,0])
const pending=sandbox.run('pending',1000)
await Promise.resolve()
sandbox.dispose()
assert.equal((await pending).ok,false)
assert.equal(main.childElementCount,0)
assert.deepEqual([adds,removes],[1,1])

const shared=getSharedSandbox()
const booting=shared.run('booting',1000)
disposeSharedSandbox()
assert.deepEqual(await booting,{ok:false,reason:'沙箱已销毁'})
assert.equal(document.querySelector('iframe'),null)
assert.deepEqual([adds,removes],[2,2])
w.close()
console.log('Sandbox concurrent messages, one listener and disposal passed')

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import * as THREE from 'three'
import { parseScene } from '../src/shared/scene.ts'
import { planRepair,buildCorrection } from '../src/host/repair.ts'
import { demoDocument } from '../src/client/demo.tsx'

const fence = (s:string) => '```widget-3d 结构图\n'+s+'\n```'
const sphere = {shape:'sphere'}
for (const spec of [
  {preset:'bad'}, {preset:'solar',spin:true}, {objects:[]},
  {objects:[{shape:'cube'}]}, {objects:[{...sphere,position:[1,2]}]},
  {objects:[{...sphere,size:[1,-1,1]}]}, {objects:[{...sphere,color:'url(x)'}]},
  {objects:[sphere],links:[[0,1]]}, {objects:[sphere],links:[[0,0]]},
  {objects:Array(81).fill(sphere)}, {objects:[sphere],spin:'false'},
]) {
  const text=fence(JSON.stringify(spec))
  const failures=planRepair(text,new Set())
  assert.equal(failures.length,1)
  assert.equal(failures[0].type,'widget-3d')
  assert.match(buildCorrection(failures),/widget-3d/)
  assert.deepEqual(planRepair(text,new Set([failures[0].fingerprint])),[])
}
assert.equal(parseScene('<div>legacy</div>'),null)
assert.equal(planRepair(fence('{"objects":['),new Set()).length,1)
assert.equal(planRepair(fence('<script>const scene={}</script>'),new Set()).length,0)
assert.equal(parseScene('{"objects":[{"shape":"box","size":[1,2,3],"rotation":[0,45,0]}]}')?.ok,true)

// Run the skill examples with real Three.js geometry. Substitute only the renderer,
// input adapter and browser clock so tests also run on machines without WebGL.
Object.assign(globalThis,{__WIDGET_THREE__:'',__WIDGET_SCENE__:readFileSync('src/client/scene-runtime.js','utf8')})
const skill = readFileSync('SKILL.md','utf8')
const examples = [...skill.matchAll(/^```widget-3d .+\n([\s\S]+?)\n```$/gm)].map(m=>m[1]!)
const modes = new Set<string>()
function simulate(code:string,webgl=true) {
  let scene:THREE.Scene
  const frames = new Map<number,FrameRequestCallback>()
  let next=0
  const dom = new JSDOM(demoDocument(code,true),{runScripts:'dangerously',beforeParse(w){
    w.requestAnimationFrame = f=>{frames.set(++next,f);return next}
    w.cancelAnimationFrame = id=>{frames.delete(id)}
    const context = {createRadialGradient:()=>({addColorStop(){}}),fillRect(){}}
    w.HTMLCanvasElement.prototype.getContext = ((kind:string)=>kind==='2d'?context:webgl?{}:null) as any
    Object.defineProperties(w.HTMLElement.prototype,{clientWidth:{get:()=>640},clientHeight:{get:()=>320}})
    Object.assign(w,{ResizeObserver:class {observe(){}},THREE:{...THREE,
      WebGLRenderer:class {
        setPixelRatio(){} setSize(){}
        render(s:THREE.Scene,c:THREE.Camera){scene=s;s.updateMatrixWorld();assert.ok(c.position.length()>0)}
      },
      OrbitControls:class { update(){} saveState(){} reset(){} addEventListener(){} },
    }})
  }})
  const doc=dom.window.document
  doc.dispatchEvent(new dom.window.Event('DOMContentLoaded',{bubbles:true}))
  const click=(name:string)=> {
    const button=[...doc.querySelectorAll('button')].find(el=>el.textContent===name)
    assert.ok(button,name)
    button.click()
  }
  function advance(t:number) {
    const pending=[...frames.values()]
    frames.clear()
    for (const fn of pending) fn(t)
  }
  return {doc,click,advance,frames,scene:()=>scene!,close:()=>dom.window.close()}
}
for(const code of examples) {
  assert.deepEqual(planRepair(fence(code),new Set()),[])
  const parsed=parseScene(code)
  const mode=parsed?.ok ? ('preset' in parsed.scene ? parsed.scene.preset : 'objects') : 'custom'
  modes.add(mode)
  const {click,doc,advance,frames,scene,close}=simulate(code)
  assert.equal(doc.querySelector('[role=alert]'),null)
  assert.ok(scene(),mode)
  const animated=mode==='solar'||mode==='custom'
  assert.equal(frames.size,animated?1:0)
  if(!animated)click('旋转')
  advance(0)
  advance(100)
  click('暂停')
  assert.equal(frames.size,0)
  if(mode==='solar'){
    assert.equal(doc.querySelector('output')!.value,'1.0 天')
    click('轨道')
    const rings:THREE.Mesh[]=[]
    scene().traverse((o:any)=>{if(o.geometry?.isRingGeometry||o.geometry?.type==='RingGeometry')rings.push(o)})
    assert.equal(rings.length,2)
    assert.ok(rings.every(o=>!o.visible))
  } else click('线框')
  click('继续')
  click('复位')
  assert.equal(frames.size,animated?1:0)
  if(mode==='solar') assert.equal(doc.querySelector('output')!.value,'0.0 天')
  close()
}
assert.deepEqual(modes,new Set(['solar','knot','objects','custom']))
const unsafe=simulate(JSON.stringify({objects:[{shape:'sphere',label:'</script><b>x</b>'}]}))
assert.equal(unsafe.doc.querySelector('b'),null)
assert.equal(unsafe.doc.querySelector('.d3-legend')!.textContent,'</script><b>x</b>')
unsafe.close()
const fallback=simulate('{"preset":"solar"}',false)
assert.match(fallback.doc.body.textContent!,/WebGL2/)
assert.equal(fallback.frames.size,0)
fallback.close()
console.log('3D skill examples, geometry, controls, repair, escaping and WebGL2 fallback passed')

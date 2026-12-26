import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildSync } from 'esbuild'
import { JSDOM } from 'jsdom'
import * as THREE from 'three'
import { parseScene } from '../src/shared/scene.ts'
import { planRepair,buildCorrection } from '../src/host/repair.ts'
import { demoDocument } from '../src/client/demo.tsx'
import { sectionPolygon } from '../src/client/cube-section.js'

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
const runtime=buildSync({entryPoints:['src/client/scene-runtime.js'],bundle:true,format:'iife',target:'es2022',write:false})
Object.assign(globalThis,{__WIDGET_THREE__:'',__WIDGET_SCENE__:runtime.outputFiles[0].text})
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
    const axis=scene().getObjectByName('earth-axis')!
    const direction=()=>new THREE.Vector3(0,1,0).transformDirection(axis.matrixWorld)
    const initial=direction()
    for(const [season,hours,sign] of [['春分','12.0',0],['夏至','14.8',1],['秋分','12.0',0],['冬至','9.2',-1]] as const) {
      click(season)
      assert.equal(frames.size,0)
      assert.equal(doc.querySelector('.d3-tabs [aria-pressed=true]')!.textContent,season)
      assert.equal(doc.querySelector('.d3-daylight span')!.textContent,'北纬 40° 昼长 '+hours+' h')
      assert.equal(doc.querySelector('.d3-hours:nth-child(2) span')!.textContent,'南纬 40° 昼长 '+(24-Number(hours)).toFixed(1)+' h')
      const lengths=[...doc.querySelectorAll<HTMLElement>('.d3-hours-track div')].map(b=>parseFloat(b.style.width))
      assert.equal(lengths[0]+lengths[1],100)
      assert.equal(Math.sign(lengths[0]-lengths[1]),sign)
      assert.ok(initial.distanceTo(direction())<1e-9)
      const toSun=axis.getWorldPosition(new THREE.Vector3()).negate().normalize()
      assert.ok(Math.abs(direction().dot(toSun)-sign*Math.sin(23.44*Math.PI/180))<1e-8)
    }
  } else if(mode==='cube-section'){
    click('外框')
    const slider=doc.querySelector('input')!
    for(const shape of ['三角形','四边形','五边形','六边形']){
      click(shape)
      assert.equal(doc.querySelector('.d3-tabs strong')!.textContent,'截面为'+shape)
      if(shape==='三角形')assert.equal(doc.querySelector('output')!.value,'x + y + z = 0.50')
      assert.equal(frames.size,0)
    }
    slider.value='.55'
    slider.dispatchEvent(new doc.defaultView!.Event('input'))
    assert.equal(doc.querySelector('.d3-tabs strong')!.textContent,'截面为三角形')
    assert.equal(doc.querySelector('output')!.value,'x + y + z = 0.55')
  } else click('线框')
  click('继续')
  click('复位')
  assert.equal(frames.size,animated?1:0)
  if(mode==='solar') assert.equal(doc.querySelector('output')!.value,'0.0 天')
  if(mode==='cube-section') assert.equal(doc.querySelector('output')!.value,'x + y + z = 1.50')
  close()
}
assert.deepEqual(modes,new Set(['solar','knot','cube-section','objects','custom']))
for (const normal of [[1,1,1],[1,1,0],[2,3,4]]) {
  const n=new THREE.Vector3(...normal)
  for (let i=1; i<100*(n.x+n.y+n.z); i++) {
    const points:THREE.Vector3[]=sectionPolygon(THREE,normal,i/100)
    const count=points.length
    assert.ok(count>=3 && count<=6)
    points.forEach((p,j)=>{
      assert.ok(Math.abs(p.dot(n)-i/100)<1e-8)
      assert.ok(p.toArray().filter(v=>v===0 || v===1).length>=2)
      const a=points[(j+1)%count]!.clone().sub(p)
      const b=points[(j+2)%count]!.clone().sub(p)
      assert.ok(a.cross(b).dot(n)>0)
    })
  }
}
assert.deepEqual(sectionPolygon(THREE,[1,1,1],0),[])
const unsafe=simulate(JSON.stringify({objects:[{shape:'sphere',label:'</script><b>x</b>'}]}))
assert.equal(unsafe.doc.querySelector('b'),null)
assert.equal(unsafe.doc.querySelector('.d3-legend')!.textContent,'</script><b>x</b>')
unsafe.close()
const fallback=simulate('{"preset":"solar"}',false)
assert.match(fallback.doc.body.textContent!,/WebGL2/)
assert.equal(fallback.frames.size,0)
fallback.close()
console.log('3D skill examples, geometry, controls, repair, escaping and WebGL2 fallback passed')

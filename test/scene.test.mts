import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildSync } from 'esbuild'
import { JSDOM } from 'jsdom'
import * as THREE from 'three'
import { parseScene } from '../src/shared/scene.ts'
import { planRepair,buildCorrection } from '../src/host/repair.ts'
import { demoDocument } from '../src/client/demo.tsx'
import { overlap } from '../src/client/geometry-lessons.js'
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
// A standalone model may name its top vertex after a read-only Window property.
{
  const code='<script>const top = new THREE.Mesh(new THREE.BoxGeometry()); DSH3D.show(top) // end\n</script>'
  const example=simulate(code)
  assert.equal(example.doc.querySelector('[role=alert]'),null)
  assert.ok(example.scene())
  assert.equal(example.doc.defaultView!.top,example.doc.defaultView)
  example.close()
  for(const html of [
    '<p>Model</p>'+code,
    '<script>const g = {}</script><script>DSH3D.show(g)</script>',
    '<script type="module">DSH3D.show(g)</script>',
    '<script>const g = 42</script>',
  ]) assert.ok(demoDocument(html,true).endsWith(html))
  assert.ok(demoDocument(code,false).endsWith(code))
}
const skill = readFileSync('SKILL.md','utf8')
const examples = [...skill.matchAll(/^```widget-3d .+\n([\s\S]+?)\n```$/gm)].map(m=>m[1]!)
const modes = new Set<string>()
function simulate(code:string,webgl=true) {
  let scene:THREE.Scene, camera:THREE.Camera
  const work={draws:0,resizes:0}
  let stageResize=()=>{}
  const frames = new Map<number,FrameRequestCallback>()
  let next=0
  const dom = new JSDOM(demoDocument(code,true),{runScripts:'dangerously',beforeParse(w){
    w.requestAnimationFrame = f=>{frames.set(++next,f);return next}
    w.cancelAnimationFrame = id=>{frames.delete(id)}
    const context = {createRadialGradient:()=>({addColorStop(){}}),fillRect(){}}
    w.HTMLCanvasElement.prototype.getContext = ((kind:string)=>kind==='2d'?context:webgl?{}:null) as any
    Object.defineProperties(w.HTMLElement.prototype,{clientWidth:{get:()=>640},clientHeight:{get:()=>320}})
    Object.assign(w,{ResizeObserver:class {
      constructor(public callback:()=>void) {}
      observe(el:HTMLElement){if(el.classList.contains('d3-stage'))stageResize=this.callback}
    },THREE:{...THREE,
      WebGLRenderer:class {
        setPixelRatio(){} setSize(){work.resizes++}
        render(s:THREE.Scene,c:THREE.Camera){work.draws++;scene=s;camera=c;s.updateMatrixWorld();assert.ok(c.position.length()>0)}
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
  return {doc,click,advance,frames,work,stageResize,scene:()=>scene!,camera:()=>camera!,close:()=>dom.window.close()}
}
{
  const sample=simulate('{"preset":"knot"}')
  const {advance,click,work}=sample
  const first=work.draws
  assert.equal(work.resizes,1)
  sample.stageResize()
  assert.equal(work.draws,first)
  assert.equal(work.resizes,1)
  click('旋转')
  for (let i=0;i<120;i++) advance(i*1000/120)
  assert.equal(work.draws-first,30,'120 Hz display should only need 30 automatic draws')
  click('暂停')
  advance(1500)
  assert.equal(work.draws-first,30)
  const zoom=sample.camera().zoom
  click('+')
  assert.ok(sample.camera().zoom>zoom)
  assert.equal(work.draws-first,31,'manual view changes are immediate')
  assert.equal(work.resizes,1,'zoom must not reallocate the drawing buffer')
  sample.close()
}
// Two halves start together and move apart. Fit their tips without
// pre-running the model callback or changing zoom on each tick.
{
  const code=`<script>
    const g=new THREE.Group()
    const top=new THREE.Mesh(new THREE.SphereGeometry(.04))
    const bottom=top.clone()
    g.add(top,bottom)
    DSH3D.show(g,t=>{
      const height=t>0?1.4:1
      top.position.y=height
      bottom.position.y=-height
      document.body.dataset.ticks=String(1+Number(document.body.dataset.ticks||0))
    })
  </script>`
  const example=simulate(code)
  assert.equal(example.doc.body.dataset.ticks,'1')
  const eye=example.camera().position.clone()
  example.advance(0)
  example.advance(100)
  assert.equal(example.doc.body.dataset.ticks,'3')
  const camera=example.camera()
  assert.ok(eye.equals(camera.position))
  camera.lookAt(0,0,0)
  camera.updateMatrixWorld()
  for(const y of [-1.44,1.44]){
    const tip=new THREE.Vector3(0,y,0).project(camera)
    assert.ok(Math.abs(tip.x)<1 && Math.abs(tip.y)<1,'expanded tips inside frame')
  }
  example.close()
}

// Compare every slider value against the independent formula for four
// triangular corners cut off an axis-aligned square of side 2.
{
  const example=simulate('{"preset":"square-overlap"}')
  const {doc,scene,click,advance}=example
  const slider=doc.querySelector('input')!
  const planes:THREE.Mesh[]=[]
  scene().traverse(o=>{if(o instanceof THREE.Mesh)planes.push(o)})
  const rotating=planes[1], shared=planes[2]
  for(let i=0;i<=180;i++) {
    const deg=i/2, a=deg*Math.PI/180
    const c=Math.cos(a), s=Math.sin(a)
    slider.value=String(deg)
    slider.dispatchEvent(new doc.defaultView!.Event('input'))
    const {points,ratio}=overlap(a)
    const expected=i===0||i===180?1:1-(s+c-1)**2/(2*c*s)
    assert.ok(Math.abs(ratio-expected)<1e-12)
    assert.equal(points.length,expected===1 ? 4 : 8)
    assert.equal(rotating.rotation.z,a)
    assert.equal(shared.geometry.drawRange.count,(points.length-2)*3)
    assert.equal(doc.querySelector('output')!.value,deg+'°')
    assert.ok(doc.querySelector('strong')!.textContent!.includes((expected*100).toFixed(2)+'%'))
    const positions=shared.geometry.getAttribute('position')
    points.forEach(([x,y],j)=>{
      assert.ok(Math.hypot(x-positions.getX(j),y-positions.getY(j))<1e-6)
      const limits=[Math.abs(x),Math.abs(y),Math.abs(c*x+s*y),Math.abs(-s*x+c*y)]
      assert.ok(Math.max(...limits)<=1+1e-10)
      assert.ok(limits.filter(v=>Math.abs(v-1)<1e-10).length>=2)
    })
  }
  click('45°')
  assert.equal(doc.querySelector('strong')!.textContent,'重叠 82.84% · 8 边形')
  click('正上方')
  const eye=example.camera().position.clone()
  click('斜着看')
  assert.ok(!example.camera().position.equals(eye))
  click('继续')
  advance(0); advance(100)
  assert.ok(slider.valueAsNumber>45)
  click('复位')
  assert.equal(slider.value,'0')
  assert.equal(rotating.rotation.z,0)
  example.close()
}
{
  const example=simulate('{"preset":"octahedron"}')
  const {doc,scene,click}=example
  const halves:THREE.Mesh[]=[]
  scene().traverse(o=>{if(o instanceof THREE.Mesh && o.geometry.index?.count===12)halves.push(o)})
  assert.equal(halves.length,2)
  const vertices=new Set(),edges=new Set()
  for(const {geometry} of halves) {
    const pts=geometry.getAttribute('position')
    const indices=geometry.index!.array
    for(let i=0;i<indices.length;i++) {
      const a=new THREE.Vector3().fromBufferAttribute(pts,indices[i])
      const b=new THREE.Vector3().fromBufferAttribute(pts,indices[i%3===2?i-2:i+1])
      assert.equal(a.distanceToSquared(b),2)
      vertices.add(a.toArray().join(','))
      edges.add([a.toArray().join(','),b.toArray().join(',')].sort().join('/'))
    }
  }
  assert.equal(vertices.size,6)
  assert.equal(edges.size,12)
  click('拆开')
  assert.equal(doc.querySelector('input')!.value,'100')
  const camera=example.camera() as THREE.PerspectiveCamera
  camera.lookAt(0,0,0)
  camera.updateMatrixWorld()
  for(const half of halves) {
    assert.equal(Math.abs(half.parent!.position.y),.52)
    const pts=half.geometry.getAttribute('position')
    for(let i=0;i<pts.count;i++) {
      const p=new THREE.Vector3().fromBufferAttribute(pts,i).applyMatrix4(half.matrixWorld).project(camera)
      assert.ok(Math.abs(p.x)<1 && Math.abs(p.y)<1)
    }
  }
  click('复位')
  assert.equal(doc.querySelector('input')!.value,'0')
  assert.ok(halves.every(o=>o.parent!.position.y===0))
  example.close()
}
{
  const example=simulate('{"preset":"cube-tetrahedron"}')
  const points:THREE.Vector3[]=[]
  example.scene().traverse(o=>{
    if(o instanceof THREE.Mesh && o.geometry.index?.count===12) {
      const pos=o.geometry.getAttribute('position')
      for(let i=0;i<pos.count;i++)points.push(new THREE.Vector3().fromBufferAttribute(pos,i))
    }
  })
  assert.equal(points.length,4)
  for(const [i,p] of points.entries()) {
    assert.equal(p.x*p.y*p.z,1)
    for(const q of points.slice(i+1)) assert.equal(p.distanceToSquared(q),8)
  }
  example.click('外框')
  example.close()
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

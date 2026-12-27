// Bundled as a separate inline script inside the existing opaque-origin 3D iframe.
import {octahedron,cubeTetrahedron,squareOverlap} from './geometry-lessons.js'
import {cubeSection} from './cube-section.js'

const T = window.THREE
const tau = 2 * Math.PI
const palette = ['#3982ed','#f59d40','#17ab91','#a176dd','#e65c7d','#6bbcdc']
const solid = color => new T.MeshStandardMaterial({color,roughness:.38,metalness:.08})
const ball = (radius,material) => new T.Mesh(new T.SphereGeometry(radius,48,32),material)

function assemble({objects,links = [],spin}) {
  const model = new T.Group()
  const legend = new Map()
  const parts = objects.map(({shape,position=[0,0,0],rotation=[0,0,0],size=1,color,label},i) => {
    const geometry = {
      box:()=>new T.BoxGeometry(),
      sphere:()=>new T.SphereGeometry(.5,40,24),
      cylinder:()=>new T.CylinderGeometry(.5,.5,1,48),
      cone:()=>new T.ConeGeometry(.5,1,48),
      torus:()=>new T.TorusGeometry(.38,.12,20,80),
      icosahedron:()=>new T.IcosahedronGeometry(.5),
    }[shape]()
    const paint = color ?? legend.get(label) ?? palette[i%palette.length]
    if (label) legend.set(label,paint)
    const mesh = new T.Mesh(geometry,solid(paint))
    mesh.position.fromArray(position)
    mesh.rotation.set(...rotation.map(T.MathUtils.degToRad))
    mesh.scale.fromArray(Array.isArray(size) ? size : [size,size,size])
    model.add(mesh)
    return mesh
  })
  for (const [a,b] of links) {
    const start = parts[a].position, end = parts[b].position
    const delta = end.clone().sub(start)
    const length = delta.length()
    if (!length) continue
    const radius = Math.min(length*.06,parts[a].scale.length()*.075,parts[b].scale.length()*.075)
    const bar = new T.Mesh(new T.CylinderGeometry(radius,radius,length,16),solid('#adb9cd'))
    bar.position.lerpVectors(start,end,.5)
    bar.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize())
    model.add(bar)
  }
  return {model,legend,autoplay:spin}
}

function knot() {
  const geometry = new T.TorusKnotGeometry(1,.28,256,32,2,3)
  const uv = geometry.getAttribute('uv')
  const colors = []
  for (let i=0;i<uv.count;i++) {
    const hue = .64+.16*Math.cos(tau*uv.getX(i)+1)
    colors.push(...new T.Color().setHSL(hue,.84,.53,T.SRGBColorSpace).toArray())
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const model = new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.32}))
  model.rotation.z = Math.PI/2
  return {model}
}

function solar() {
  const model = new T.Group()
  const sunlight = new T.PointLight(0xffecd0,18)
  const sun = ball(.47,new T.MeshBasicMaterial({color:0xffd578}))
  const tilt = T.MathUtils.degToRad(23.44)
  const earth = new T.Group()
  earth.name='earth-axis'
  earth.rotation.z=-tilt
  earth.scale.setScalar(1.3)
  const world = ball(.31,new T.MeshLambertMaterial({color:'#3489fb'}))
  const gold = new T.MeshBasicMaterial({color:'#ffda7d'})
  const axis = new T.Mesh(new T.CylinderGeometry(.012,.012,1.18,10),gold)
  const pole = ball(.041,gold)
  pole.position.y=.59
  const equator = new T.Mesh(new T.TorusGeometry(.311,.007,8,80),new T.MeshBasicMaterial({color:'#bae2ff'}))
  equator.rotation.x=Math.PI/2
  earth.add(world,axis,pole,equator)
  const moon = ball(.093,solid('#d8e1f3'))
  const orbit = (radius,color) => {
    const geometry = new T.RingGeometry(radius-.014,radius+.014,192)
    const ring = new T.Mesh(geometry,new T.MeshBasicMaterial({color,side:T.DoubleSide}))
    ring.rotation.x = -Math.PI/2
    return ring
  }
  const year = orbit(2.5,0x45618c), month = orbit(.65,0x8298c0)
  const system = new T.Group()
  system.add(earth,moon,month)
  const glow = document.createElement('canvas')
  glow.width=glow.height=128
  const ctx = glow.getContext('2d')
  const gradient = ctx.createRadialGradient(64,64,0,64,64,64)
  for (const [r,a] of [[0,1],[.36,.91],[.49,.28],[.75,.07],[1,0]]) gradient.addColorStop(r,'rgba(255,156,50,'+a+')')
  ctx.fillStyle=gradient
  ctx.fillRect(0,0,128,128)
  const halo = new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(glow),depthWrite:false,blending:T.AdditiveBlending}))
  halo.scale.setScalar(2.55)
  model.add(sun,halo,sunlight,system,year)
  const period=365.256
  let north,south,buttons
  function setup({host,el,seek}) {
    const panel=el(host,'div','','d3-lesson')
    const row=el(panel,'div','','d3-tabs')
    buttons=['春分','夏至','秋分','冬至'].map((name,i)=>{
      const b=el(row,'button',name)
      b.onclick=()=>seek(i*period/40)
      return b
    })
    el(row,'span','地轴倾角 23.44° · 金点指向北极')
    const info=el(panel,'div','','d3-daylight')
    function daylight(latitude) {
      const row=el(info,'div','','d3-hours')
      const label=el(row,'span')
      label.setAttribute('data-widget-label',latitude)
      const track=el(row,'div','','d3-hours-track')
      track.setAttribute('aria-hidden','true')
      const fill=el(track,'div')
      return hours=>{
        const text=latitude+' 40° 昼长 '+hours.toFixed(1)+' h'
        if (label.textContent===text) return
        label.textContent=text
        fill.style.width=(hours/24*100).toFixed(1)+'%'
      }
    }
    north=daylight('北纬')
    south=daylight('南纬')
    el(info,'small','理想昼长 · 忽略大气折射')
  }
  // The moon inherits the Earth's translation, never its axial spin.
  function animate(t) {
    const days = t*10
    // Northern vernal equinox at day zero. Earth's north pole always points
    // toward +X and +Y, so the Sun is on the north side at the June solstice.
    const a = tau*days/period, b = tau*days/27.322 + .8
    system.position.set(-2.5*Math.sin(a),0,-2.5*Math.cos(a))
    moon.position.set(.65*Math.cos(b),0,-.65*Math.sin(b))
    if (buttons) {
      const declination=Math.asin(Math.sin(tilt)*Math.sin(a))
      const hours=24/Math.PI*Math.acos(-Math.tan(T.MathUtils.degToRad(40))*Math.tan(declination))
      north(hours)
      south(24-hours)
      buttons.forEach((btn,i)=>{
        const active=String(Math.cos(a-i*tau/4)>.99996)
        if (btn.getAttribute('aria-pressed')!==active) btn.setAttribute('aria-pressed',active)
      })
    }
    return days.toFixed(1)+' 天'
  }
  return {model,animate,setup,orbits:[year,month],autoplay:true,legend:new Map([['太阳','#ffc35b'],['地球','#428ef5'],['月球','#c5ccda']])}
}

const style = `
.d3-stage{height:clamp(240px,55vw,460px);position:relative}
.d3-space{background:radial-gradient(ellipse at center,#182643,#080e1c);color:#eff5ff}
.d3-legend,.d3-controls{display:flex;gap:8px 14px;align-items:center;flex-wrap:wrap;font-size:13px}
.d3-legend{padding:10px 16px;overflow-wrap:anywhere}
.d3-legend:empty{display:none}
.d3-legend i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px}
.d3-legend output{margin-left:auto}
.d3-controls{border-top:1px solid color-mix(in srgb,var(--line) 68%,transparent);padding:10px 16px;gap:6px}
.d3-controls button,.d3-controls select,.d3-tabs button{padding:5px 10px;font-size:13px;font-weight:500;line-height:18px;min-height:32px}
.d3-controls [aria-pressed=true],.d3-tabs button[aria-pressed=true]{
  background:color-mix(in srgb,var(--accent) 10%,transparent);
  color:color-mix(in srgb,var(--accent) 77%,var(--ink));border-color:transparent
}
.d3-controls button:focus-visible,.d3-tabs button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.d3-controls button:disabled{opacity:.4;cursor:default}
.d3-controls small{color:var(--muted);font-size:12px}
.d3-lesson{padding:12px 16px;display:grid;gap:10px;font-size:13px}
.d3-tabs,.d3-slice,.d3-daylight{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.d3-tabs span,.d3-daylight small{color:var(--muted);font-size:12px}
.d3-daylight{column-gap:18px;font-variant-numeric:tabular-nums}
.d3-hours{display:flex;gap:8px;align-items:center;flex:1 1 196px}
.d3-hours span{min-width:124px}
.d3-hours-track{border-radius:4px;height:7px;flex:1;background:#32466b;overflow:hidden}
.d3-hours-track div{height:100%;background:#f2b441}
.d3-slice input{flex:1;min-width:90px;margin:0}
.d3-slice output{min-width:130px;text-align:right}
.d3-tabs strong{margin-left:auto;color:var(--ink);font-weight:550}
@media(max-width:480px){
  .d3-tabs{gap:5px}
  .d3-tabs button{padding:4px 7px}
  .d3-lesson{padding:10px}
  .d3-daylight{column-gap:10px}
}
@media(max-width:420px){
  .d3-controls{display:grid;grid-template-columns:1fr 1.5fr 1fr .8fr .8fr 1fr;gap:5px;padding:10px 8px}
  .d3-controls button,.d3-controls select{min-width:0;padding:5px 2px}
  .d3-controls small{grid-column:1/-1}
}
@media(max-width:269px){.d3-controls{grid-template-columns:repeat(3,1fr)}}
`

function mount(options) {
  if (!document.body) {
    addEventListener('DOMContentLoaded',()=>mount(options),{once:true})
    return
  }
  const {model,animate,orbits,autoplay=false,legend=new Map(),setup,frame:cubeFrame}=options
  if (document.querySelector('.d3-stage')) throw Error('每张演示只调用一次 DSH3D.show')
  const el = (container,tag,text='',cls='') => {
    const item=document.createElement(tag)
    item.className=cls
    item.textContent=text
    container.append(item)
    return item
  }
  el(document.head,'style',style)
  const host = el(document.body,'main')
  const panel = el(host,'div','',orbits?'d3-space':'')
  const labels = el(panel,'div','','d3-legend')
  const stage = el(panel,'div','','d3-stage')
  const canvas = el(stage,'canvas')
  const context = canvas.getContext('webgl2',{antialias:true,alpha:true})
  if (!context) {
    stage.textContent='当前环境不支持 WebGL2，请开启硬件加速，或改用二维示意图。'
    return
  }
  const renderer = new T.WebGLRenderer({canvas,context,alpha:true})
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(36,1,.01,100)
  const controls = new T.OrbitControls(camera,canvas)
  controls.enablePan = controls.enableZoom = false
  const pivot = new T.Group()
  const centered = new T.Group().add(model)
  pivot.add(centered)
  scene.add(pivot,new T.HemisphereLight(0xffffff,0x9eaed4,orbits ? .55 : 1.7))
  if (!orbits) {
    const key = new T.DirectionalLight(0xfff7eb,2.15)
    key.position.set(4,6,4)
    const rim = new T.DirectionalLight(0xbfe7ff,1.3)
    rim.position.set(-4,3,-3)
    scene.add(key,rim)
  }
  for (const [name,color] of legend) {
    const item = el(labels,'span')
    el(item,'i').style.backgroundColor=color
    item.append(name)
  }
  const days = orbits && el(labels,'output')
  if (days) days.setAttribute('data-widget-label','公转时间')
  const bar = document.createElement('div')
  bar.className='d3-controls'
  const action = (name,fn) => {
    const button=el(bar,'button',name)
    button.onclick=fn
    return button
  }
  let playing=autoplay, zoom=1, elapsed=0, last=null, frame=null
  const draw = () => renderer.render(scene,camera)
  function pose() {
    if (animate) {
      const result=animate(elapsed)
      if (days && days.value!==result) days.value=result
    } else pivot.rotation.y=elapsed*.55
  }
  pose()
  const bounds = new T.Box3().setFromObject(model,true)
  if (bounds.isEmpty()) throw Error('请向场景添加可见的几何体')
  const center = orbits ? new T.Vector3() : bounds.getCenter(new T.Vector3())
  // Estimate the enclosing sphere from actual vertices: a box diagonal wastes
  // most of the available height for spheres, coils and flattened assemblies.
  const point = new T.Vector3()
  let radius = orbits ? 3.25 : .001
  if (!orbits) model.traverse(part=>{
    const positions = part.geometry?.attributes?.position
    if (!positions) return
    if (part.isInstancedMesh || part.isSkinnedMesh) {
      radius = Math.max(radius,bounds.getSize(point).length()/2)
      return
    }
    for (let i=0;i<positions.count;i++) {
      point.fromBufferAttribute(positions,i).applyMatrix4(part.matrixWorld)
      radius = Math.max(radius,point.distanceTo(center))
    }
  })
  centered.position.copy(center).negate()
  const eye = new T.Vector3(...(options.eye ?? (orbits ? [0,.86,1] : [.4,.28,1]))).normalize()
  // An animated custom model may open up beyond its first pose. Reserve
  // headroom once, without sampling user callbacks or refitting each frame.
  const extent = options.extent ?? (animate && !orbits ? radius * 4/3 : radius)
  camera.position.copy(eye).multiplyScalar(extent*3.65)
  camera.near=radius*.02
  camera.far=radius*40
  controls.update()
  controls.saveState()
  let width=0, height=0, appliedZoom=0
  function resize() {
    const w=stage.clientWidth,h=stage.clientHeight
    if (!w || !h) return
    if (width!==w || height!==h) {
      width=w
      height=h
      renderer.setSize(w,h)
    } else if (zoom===appliedZoom) return
    appliedZoom=zoom
    camera.aspect=w/h
    camera.zoom=Math.min(1,camera.aspect)*zoom*(orbits?1.10:1)
    camera.updateProjectionMatrix()
    draw()
  }
  function tick(t) {
    frame=null
    if (!playing) return
    // Limit automatic WebGL work on high-refresh displays. Keep pointer
    // changes immediate and integrate the full interval between draws.
    if (last!==null && t-last<1000/30-.5) {
      frame=requestAnimationFrame(tick)
      return
    }
    if (last!==null) elapsed+=Math.min(.1,Math.max(0,(t-last)/1000))*Number(speed.value)
    last=t
    pose()
    draw()
    frame=requestAnimationFrame(tick)
  }
  function playback(value) {
    playing=value
    play.textContent=playing?'暂停':elapsed?'继续':animate?'播放':'旋转'
    last=null
    if (frame!==null) cancelAnimationFrame(frame)
    frame=playing?requestAnimationFrame(tick):null
  }
  const play=action('',()=>playback(!playing))
  const speed=el(bar,'select')
  speed.setAttribute('aria-label','速度')
  for (const k of [.5,1,2,4]) el(speed,'option',k+'×').value=k
  speed.value='1'
  speed.onchange=()=>{last=null}
  const toggle=action(orbits?'轨道':cubeFrame?'外框':'线框',()=>switchMode(toggle.getAttribute('aria-pressed')!=='true'))
  toggle.setAttribute('data-widget-label',toggle.textContent)
  function switchMode(active) {
    toggle.setAttribute('aria-pressed',String(active))
    if (orbits) for (const track of orbits) track.visible=active
    else if (cubeFrame) cubeFrame.visible=active
    else model.traverse(part=>{
      if (!part.isMesh) return
      for (const material of [part.material].flat()) material.wireframe=active
    })
    draw()
  }
  function setZoom(value) {
    zoom=Math.min(2,Math.max(.5,value))
    smaller.disabled=zoom<=.5
    larger.disabled=zoom>=2
    resize()
  }
  const smaller=action('−',()=>setZoom(zoom-.25))
  smaller.setAttribute('aria-label','缩小视图')
  const larger=action('+',()=>setZoom(zoom+.25))
  larger.setAttribute('aria-label','放大视图')
  function view(direction) {
    camera.position.fromArray(direction).setLength(extent*3.65)
    controls.update()
    draw()
  }
  const resetLesson=setup?.({host,el,draw,view,seek:t=>{
    elapsed=t
    playback(false)
    pose()
    draw()
  }})
  host.append(bar)
  action('复位',()=>{
    elapsed=0
    speed.value='1'
    pose()
    controls.reset()
    resetLesson?.()
    switchMode(!!(orbits||cubeFrame))
    setZoom(1)
    playback(autoplay)
  })
  el(bar,'small',orbits?'圆轨道示意 · 大小与距离非等比':'拖动旋转视角')
  toggle.setAttribute('aria-pressed',String(!!(orbits||cubeFrame)))
  controls.addEventListener('change',draw)
  if (orbits) pose()
  new ResizeObserver(resize).observe(stage)
  resize()
  playback(autoplay)
}

window.DSH3D = {
  render(spec) {
    const presets=new Map([
      ['solar',solar], ['knot',knot], ['cube-section',cubeSection],
      ['octahedron',octahedron], ['cube-tetrahedron',cubeTetrahedron], ['square-overlap',squareOverlap],
    ])
    const preset=presets.get(spec.preset)
    mount(preset ? preset(T) : assemble(spec))
  },
  show(model, animate) {
    if (!model?.isObject3D) throw Error('DSH3D.show 需要 THREE.Group 或 Mesh')
    mount({model,animate,autoplay:!!animate})
  },
}

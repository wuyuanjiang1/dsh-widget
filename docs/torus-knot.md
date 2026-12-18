# 三维圆环结

在 DSH 里试试这句话。

> 用 widget-3d 在对话里画一个三叶结。拖动能绕着它看，用滑块调管径，能切换线框和实体，提供复位按钮。只在操作时重绘。

[内置三叶结](scenes.md#三叶结)支持旋转和线框。这个自定义版本还可以调节管径。让模型原样输出这个代码块即可复现。插件在启动预览时提供 `THREE` 和 `THREE.OrbitControls`。

![自定义三叶结管径滑块和线框按钮](shots/torus-knot.png)

````markdown
```widget-3d 三叶结 · Torus knot
<style>
  #stage { height:clamp(240px,44vw,440px) }
  footer, label { display:flex; align-items:center; gap:10px }
  footer { flex-wrap:wrap; padding:10px 20px 18px; gap:12px }
  label { flex:1; min-width:190px }
  input { flex:1; min-width:60px; max-width:220px }
  output { color:var(--muted) }
  button[aria-pressed=true] { background:var(--surface) }
</style>
<div id="stage" data-widget-stage></div>
<footer>
  <label>管径 <input type="range" min="0.12" max="0.76" step="0.02" value="0.58"><output>0.58</output></label>
  <button id="mesh" aria-pressed="false">线框</button>
  <button id="reset">复位</button>
</footer>
<script>
const stage = document.querySelector('#stage')
const slider = document.querySelector('input')
const wire = document.querySelector('#mesh')
const canvas = document.createElement('canvas')
const context = canvas.getContext('webgl2', {antialias:true, alpha:true})
if (!context) {
  stage.textContent = '当前环境不支持 WebGL2，请在支持硬件加速的环境中打开。'
  document.querySelector('footer').remove()
} else {
  const renderer = new THREE.WebGLRenderer({canvas, context, alpha:true})
  stage.append(canvas)
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100)
  camera.position.set(0, 0, 5.5)
  const controls = new THREE.OrbitControls(camera, canvas)
  controls.enableZoom = controls.enablePan = false
  const material = new THREE.MeshStandardMaterial({vertexColors:true, roughness:0.34})
  const knot = new THREE.Mesh(new THREE.BufferGeometry(), material)
  knot.rotation.z = Math.PI / 2
  scene.add(knot, new THREE.HemisphereLight(0xffffff, 0xacc0ff, 1.45))
  const key = new THREE.DirectionalLight(0xffffff, 2.1)
  key.position.set(3, 5, 4)
  scene.add(key)
  function draw() { renderer.render(scene, camera) }
  function rebuild() {
    const diameter = slider.valueAsNumber
    document.querySelector('output').value = diameter.toFixed(2)
    const segments = material.wireframe ? 120 : 320
    const sides = material.wireframe ? 14 : 40
    const geometry = new THREE.TorusKnotGeometry(1, diameter / 2, segments, sides, 2, 3)
    const colors = []
    for (let i = 0; i <= segments; i++) {
      const hue = 0.64 + 0.16 * Math.cos(i / segments * 2 * Math.PI + 1)
      const color = new THREE.Color().setHSL(hue, 0.84, 0.53, THREE.SRGBColorSpace)
      for (let j = 0; j <= sides; j++) colors.push(color.r, color.g, color.b)
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    knot.geometry.dispose()
    knot.geometry = geometry
    wire.setAttribute('aria-pressed', String(material.wireframe))
    draw()
  }
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.zoom = Math.min(1, camera.aspect)
    camera.updateProjectionMatrix()
    draw()
  }
  slider.oninput = rebuild
  wire.onclick = () => { material.wireframe = !material.wireframe; rebuild() }
  document.querySelector('#reset').onclick = () => {
    controls.reset()
    slider.value = slider.defaultValue
    material.wireframe = false
    rebuild()
  }
  controls.addEventListener('change', draw)
  new ResizeObserver(resize).observe(stage)
  rebuild()
  resize()
}
</script>
```
````

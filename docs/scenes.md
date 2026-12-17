# 三维演示源码

[返回首页](../README.md) · [场景字段和约束](../SKILL.md#三维演示) · [自定义页面](torus-knot.md)

在启用插件和「代码工作工具」的 DSH 对话里，先写「请直接原样输出下面的代码块，保留围栏和标题」，再粘贴任一示例。GitHub 展示的是静态截图，拖动、调速和复位在 DSH 预览里操作。

## 三叶结

拖动改变视角，点「线框」看管面网格。点「旋转」后可调速，复位会回到静止状态。想自己调管径，可以试试[带滑块的版本](torus-knot.md)。

![三叶结预览](shots/scene-knot.png)

````markdown
```widget-3d 三叶结
{"preset":"knot"}
```
````

## 双螺旋梯子

两条扶手用同一条螺旋的相反半径生成，每根横档连接同一高度的两个端点。`DSH3D.show` 把模拟秒数传给回调。1× 时每 30 秒转一圈，暂停后仍可拖动观察。

![双螺旋梯子预览](shots/scene-helix.png)

````markdown
```widget-3d 双螺旋梯子
<script>
const ladder = new THREE.Group()
const radius = 1.15
const height = 6
const angle = 3 * Math.PI
function point(u, side) {
  const a = angle * (u - 0.5)
  return new THREE.Vector3(
    side * radius * Math.cos(a),
    height * (u - 0.5),
    side * radius * Math.sin(a)
  )
}
const cap = new THREE.SphereGeometry(0.1, 20, 14)
for (const side of [1, -1]) {
  const material = new THREE.MeshStandardMaterial({
    color: side === 1 ? 0x2086d4 : 0xe77438,
    roughness: 0.45
  })
  const path = new THREE.CatmullRomCurve3(
    Array.from({length: 121}, (_, i) => point(i / 120, side))
  )
  const rail = new THREE.TubeGeometry(path, 240, 0.1, 16, false)
  ladder.add(new THREE.Mesh(rail, material))
  for (const u of [0, 1]) {
    const end = new THREE.Mesh(cap, material)
    end.position.copy(point(u, side))
    ladder.add(end)
  }
}
const bar = new THREE.CylinderGeometry(0.055, 0.055, 2 * radius, 16)
const metal = new THREE.MeshStandardMaterial({color: 0x95a6b9, roughness: 0.5})
const up = new THREE.Vector3(0, 1, 0)
for (let i = 0; i <= 18; i++) {
  const u = i / 18
  const a = point(u, 1)
  const b = point(u, -1)
  const rung = new THREE.Mesh(bar, metal)
  rung.position.addVectors(a, b).multiplyScalar(0.5)
  rung.quaternion.setFromUnitVectors(up, a.sub(b).normalize())
  ladder.add(rung)
}
DSH3D.show(ladder, t => { ladder.rotation.y = t * Math.PI / 15 })
</script>
```
````

## 甲烷分子

碳原子位于原点，四个氢原子在正四面体的顶点。每条连接从下标 0 的碳原子指向一个氢原子，键角约为 109.47°。球的尺寸仅用于示意。

![甲烷分子预览](shots/scene-methane.png)

````markdown
```widget-3d 甲烷分子 CH₄
{"objects":[
  {"shape":"sphere","size":1.25,"color":"#414955","label":"碳"},
  {"shape":"sphere","position":[1,1,1],"size":0.78,"color":"#D8E7F7","label":"氢"},
  {"shape":"sphere","position":[1,-1,-1],"size":0.78,"color":"#D8E7F7","label":"氢"},
  {"shape":"sphere","position":[-1,1,-1],"size":0.78,"color":"#D8E7F7","label":"氢"},
  {"shape":"sphere","position":[-1,-1,1],"size":0.78,"color":"#D8E7F7","label":"氢"}
],"links":[[0,1],[0,2],[0,3],[0,4]]}
```
````

## 日地月公转

1× 时每秒模拟 10 天。暂停后切换轨道线或拖动视角，观察月球的公转中心。示例采用圆轨道，天体大小和间距均经过简化。

![日地月公转预览](shots/scene-solar.png)

````markdown
```widget-3d 日地月公转
{"preset":"solar"}
```
````

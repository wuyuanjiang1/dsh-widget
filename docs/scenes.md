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

1× 时每秒模拟 10 天，起点是春分。金点标出北极方向，地轴与轨道平面的法线夹角约为 23.44°。点「夏至」或「冬至」会暂停公转，方便比较南北纬 40° 的昼长。夏至时北纬 40° 约有 14.8 小时白天，南纬 40° 约有 9.2 小时，冬至时两者互换。

昼长按圆轨道、地轴方向固定的简化模型计算，忽略大气折射和太阳视半径。天体大小和间距均经过简化。

![日地月公转预览](shots/scene-solar.png)

````markdown
```widget-3d 日地月公转
{"preset":"solar"}
```
````

## 正方体截面

![正方体的六边形截面和切面位置滑块](shots/scene-section.png)

````markdown
```widget-3d 正方体截面
{"preset":"cube-section"}
```
````

以单位正方体为例。选「三角形」时，平面 x + y + z = 0.5 切过同一顶角的三条棱。把常数拖到 1.5，平面穿过六个面，得到正六边形。选「四边形」或「五边形」还会改变切面方向。点「外框」可以单独看截面。

每次平移都重新计算平面与 12 条棱的交点。经过同一个顶点的多条棱只计一次。几何体默认静止，拖动视角或按「旋转」观察。

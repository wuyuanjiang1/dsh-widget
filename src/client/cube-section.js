// Intersect the 12 edges of [0,1]^3 with n·p=d. Sorting around the centroid
// in the cutting plane gives the true polygon, even when a vertex is on it.
export function sectionPolygon(T, normal, d) {
  const n = new T.Vector3(...normal)
  const points = []
  for (let axis=0; axis<3; axis++) {
    if (!normal[axis]) continue
    for (let i=0; i<4; i++) {
      const p = new T.Vector3()
      p.setComponent((axis+1)%3,i%2)
      p.setComponent((axis+2)%3,i>>1)
      const s = (d-n.dot(p))/normal[axis]
      if (s < -1e-8 || s > 1+1e-8) continue
      p.setComponent(axis,Math.min(1,Math.max(0,s)))
      if (points.every(other=>other.distanceToSquared(p)>1e-12)) points.push(p)
    }
  }
  if (points.length<3) return []
  const center = points.reduce((s,p)=>s.add(p),new T.Vector3()).divideScalar(points.length)
  const u = points[0].clone().sub(center).normalize()
  const v = new T.Vector3().crossVectors(n,u).normalize()
  const angle = p=>Math.atan2(p.dot(v)-center.dot(v),p.dot(u)-center.dot(u))
  return points.sort((a,b)=>angle(a)-angle(b))
}

const modes = [
  ['三角形',[1,1,1],.5,'x + y + z'],
  ['四边形',[1,1,0],.95,'x + y'],
  ['五边形',[2,3,4],3.5,'2x + 3y + 4z'],
  ['六边形',[1,1,1],1.5,'x + y + z'],
]
export function cubeSection(T) {
  const model = new T.Group()
  const frame = new T.Group()
  const face = new T.BoxGeometry(2,2,2)
  frame.add(new T.Mesh(face,new T.MeshBasicMaterial({color:0x6499cd,transparent:true,opacity:.085,depthWrite:false})))
  frame.add(new T.LineSegments(new T.EdgesGeometry(face),new T.LineBasicMaterial({color:0x7992ac})))
  const fill = new T.MeshBasicMaterial({color:0x23b69b,side:T.DoubleSide,transparent:true,opacity:.76,depthWrite:false})
  const edge = new T.LineBasicMaterial({color:0x007f70})
  const cut = new T.Mesh(new T.BufferGeometry(),fill)
  const outline = new T.LineLoop(new T.BufferGeometry(),edge)
  const dot = new T.SphereGeometry(.042,16,12)
  const paint = new T.MeshBasicMaterial({color:0x075b5a})
  const corners = Array.from({length:6},()=>new T.Mesh(dot,paint))
  model.add(frame,cut,outline,...corners)
  let mode=modes[3], distance=mode[2]
  function section() {
    const points=sectionPolygon(T,mode[1],distance)
    const count=points.length
    // Replace both geometries together. Their index buffers depend on the
    // number of intersected faces. Release obsolete GPU buffers immediately.
    const centered = points.map(p=>p.multiplyScalar(2).subScalar(1))
    cut.geometry.dispose()
    outline.geometry.dispose()
    cut.geometry=new T.BufferGeometry().setFromPoints(centered)
    const triangles=[]
    for (let i=2; i<count; i++) triangles.push(0,i-1,i)
    cut.geometry.setIndex(triangles)
    outline.geometry=new T.BufferGeometry().setFromPoints(centered)
    corners.forEach((mesh,i)=>{
      mesh.visible=i<count
      if (mesh.visible) mesh.position.copy(centered[i])
    })
    return count
  }
  section()
  function setup({host,el,draw}) {
    const panel=el(host,'div','','d3-lesson')
    const row=el(panel,'div','','d3-tabs')
    const buttons=modes.map(m=>{
      const button=el(row,'button',m[0])
      button.onclick=()=>select(m)
      return button
    })
    const status=el(row,'strong')
    status.setAttribute('data-widget-label','当前形状')
    const label=el(panel,'label','','d3-slice')
    el(label,'span','平移切面')
    const input=el(label,'input')
    input.setAttribute('aria-label','平移切面')
    input.type='range'
    input.min='0.1'
    input.step='0.01'
    const formula=el(label,'output')
    function update() {
      distance=input.valueAsNumber
      const count=section()
      status.textContent='截面为'+modes[count-3][0]
      formula.value=mode[3]+' = '+distance.toFixed(2)
      buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===count-3)))
      draw()
    }
    input.oninput=update
    function select(m) {
      mode=m
      input.max=String(mode[1].reduce((a,b)=>a+b)-.1)
      input.value=String(mode[2])
      update()
    }
    select(modes[3])
    return ()=>select(modes[3])
  }
  return {model,setup,frame,legend:new Map([['单位正方体','#7992ac'],['截面','#23b69b']])}
}

// All vertices are in model coordinates. The same points define surfaces,
// edge strokes, markers, and the polygon whose area is shown in the lesson.
function surface(T, points, triangles, color, opacity=1) {
  const geometry = new T.BufferGeometry().setFromPoints(points)
  geometry.setIndex(triangles)
  geometry.computeVertexNormals()
  return new T.Mesh(geometry,new T.MeshStandardMaterial({
    color, side:T.DoubleSide, flatShading:true, transparent:opacity<1, opacity, depthWrite:opacity===1,
  }))
}

function marker(T, point, color) {
  const mesh = new T.Mesh(new T.SphereGeometry(.042,16,12),new T.MeshBasicMaterial({color}))
  mesh.position.copy(point)
  return mesh
}

function lines(T, points, color) {
  return new T.LineSegments(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color}))
}

// A single clock also drives manual scrubbing. Seeking pauses playback;
// dragging the camera is independent of this clock.
function lesson({host,el,seek,view}, label, max, step, speed, stops, top, oblique) {
  const panel=el(host,'div','','d3-lesson')
  const tabs=el(panel,'div','','d3-tabs')
  for (const [name,value] of stops) el(tabs,'button',name).onclick=()=>seek(value/speed)
  el(tabs,'button','正上方').onclick=()=>view(top)
  el(tabs,'button','斜着看').onclick=()=>view(oblique)
  const status=el(tabs,'strong')
  status.setAttribute('data-widget-label','几何读数')
  const row=el(panel,'label','','d3-slice')
  el(row,'span',label)
  const input=el(row,'input')
  input.type='range'
  input.setAttribute('aria-label',label)
  input.min='0'
  input.max=String(max)
  input.step=String(step)
  input.oninput=()=>seek(input.valueAsNumber/speed)
  const output=el(row,'output')
  return (value,reading,detail)=>{
    input.value=String(value)
    input.setAttribute('aria-valuetext',reading)
    output.value=reading
    status.textContent=detail
  }
}

function oscillate(t, speed, max, step) {
  const phase=(t*speed)%(2*max)
  return Math.round((max-Math.abs(phase-max))/step)*step
}

export function octahedron(T) {
  const model=new T.Group()
  // The square lies in XZ. Both apices are exactly one circumradius away.
  const ring=[[1,0],[0,1],[-1,0],[0,-1]].map(([x,y])=>new T.Vector3(x,0,y))
  const halves=[1,-1].map(sign=>{
    const group=new T.Group()
    const apex=new T.Vector3(0,sign,0)
    const side=surface(T,[...ring,apex],[0,1,4,1,2,4,2,3,4,3,0,4],sign>0?0x468bea:0xf4a042,.82)
    const base=surface(T,ring,[0,1,2,2,3,0],0x27b699,.58)
    const edges=lines(T,ring.flatMap((p,i)=>[p,ring[(i+1)%4],p,apex]),0x203856)
    const rim=new T.Group().add(...ring.map(p=>marker(T,p,0x077562)))
    group.add(side,base,edges,rim,marker(T,apex,0x203856))
    model.add(group)
    return {group,base,rim}
  })
  const travel=.52, speed=32
  let update
  function animate(t) {
    const value=oscillate(t,speed,100,1)
    const delta=travel*value/100
    halves[0].group.position.y=delta
    halves[1].group.position.y=-delta
    // At zero there are four shared vertices and no exterior square face.
    halves[1].rim.visible=halves[0].base.visible=halves[1].base.visible=value>0
    update?.(value,value+'%',value?'两个正方形底面相对':'6 个顶点 · 12 条棱 · 8 个面')
  }
  function setup(api) {
    update=lesson(api,'拆解',100,1,speed,[['拼合',0],['拆开',100]],[0,1,.00001],[.44,.38,1])
    animate(0)
  }
  return {model,animate,setup,eye:[.44,.24,1],extent:1+travel+.042,
    legend:new Map([['上四棱锥','#468bea'],['下四棱锥','#f4a042'],['共用底面','#27b699']])}
}

export function cubeTetrahedron(T) {
  const model=new T.Group(), frame=new T.Group()
  const cube=new T.BoxGeometry(2,2,2)
  frame.add(new T.Mesh(cube,new T.MeshBasicMaterial({color:0x6499cd,transparent:true,opacity:.07,depthWrite:false})))
  frame.add(new T.LineSegments(new T.EdgesGeometry(cube),new T.LineBasicMaterial({color:0x7992ac})))
  const vertices=[]
  for (const x of [-1,1]) for(const y of [-1,1]) {
    const point=new T.Vector3(x,y,x*y)
    vertices.push(point)
    model.add(marker(T,point,0xaf4908))
    frame.add(marker(T,new T.Vector3(x,y,-x*y),0x7992ac))
  }
  const faces=surface(T,vertices,[0,1,2,0,3,1,1,3,2,2,3,0],0xf39b34,.68)
  const edges=vertices.flatMap((p,i)=>vertices.slice(i+1).flatMap(q=>[p,q]))
  model.add(frame,faces,lines(T,edges,0xa24007))
  return {model,frame,legend:new Map([['正方体','#7992ac'],['内接正四面体','#f39b34'],['6 条面对角线','#a24007']])}
}

const square=[[-1,-1],[1,-1],[1,1],[-1,1]]

// Clip the rotating square against the four half-planes of the fixed one.
// Coordinates are in XY for both the overlay and the rotating sheet.
export function overlap(angle) {
  const c=Math.cos(angle), s=Math.sin(angle)
  let points=square.map(([x,y])=>[x*c-y*s,x*s+y*c])
  for (const [axis,sign] of [[0,1],[1,1],[0,-1],[1,-1]]) {
    const next=[]
    for (let i=0;i<points.length;i++) {
      const p=points[i], q=points[(i+1)%points.length]
      const a=sign*p[axis]-1, b=sign*q[axis]-1
      if (a<=1e-12) next.push(p)
      if ((a>1e-12 && b< -1e-12)||(b>1e-12 && a< -1e-12)) {
        const u=a/(a-b)
        next.push([p[0]+u*(q[0]-p[0]),p[1]+u*(q[1]-p[1])])
      }
    }
    points=next
  }
  const twiceArea=points.reduce((area,[x,y],i)=>{
    const [u,v]=points[(i+1)%points.length]
    return area+x*v-y*u
  },0)
  return {points,ratio:twiceArea/8}
}

export function squareOverlap(T) {
  const model=new T.Group()
  function sheet(color,edge,z) {
    const mesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({color,side:T.DoubleSide}))
    mesh.position.z=z
    mesh.add(new T.LineSegments(new T.EdgesGeometry(mesh.geometry),new T.LineBasicMaterial({color:edge})))
    model.add(mesh)
    return mesh
  }
  sheet(0x93baf0,0x195ba7,-.002)
  const rotating=sheet(0xffbe79,0xbb5517,0)
  const shared=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({color:0x279c86,side:T.DoubleSide}))
  // An intersection of two squares has at most eight vertices.
  const positions=new T.BufferAttribute(new Float32Array(8*3),3)
  shared.geometry.setAttribute('position',positions)
  shared.geometry.setIndex([0,1,2,0,2,3,0,3,4,0,4,5,0,5,6,0,6,7])
  // Keep the intersection visible when orbiting below the paper, too.
  shared.material.depthTest=false
  shared.renderOrder=1
  shared.position.z=.002
  model.add(shared)
  const speed=12, step=.5
  let update,last
  function animate(t) {
    const degrees=oscillate(t,speed,90,step)
    if (update && degrees===last) return
    const angle=degrees*Math.PI/180
    rotating.rotation.z=angle
    const {points,ratio}=overlap(angle)
    points.forEach(([x,y],i)=>positions.setXYZ(i,x,y,0))
    positions.needsUpdate=true
    shared.geometry.setDrawRange(0,3*(points.length-2))
    update?.(degrees,degrees+'°','重叠 '+(100*ratio).toFixed(2)+'% · '+points.length+' 边形')
    if (update) last=degrees
  }
  function setup(api) {
    update=lesson(api,'角度',90,step,speed,[['0°',0],['45°',45],['90°',90]],[0,0,1],[.45,-.85,1])
    animate(0)
  }
  return {model,setup,animate,extent:1.42,eye:[0,0,1],
    legend:new Map([['下层纸片','#93baf0'],['上层纸片','#ffbe79'],['重叠区域','#279c86']])}
}

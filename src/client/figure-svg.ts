/** Rebuild a standalone illustration from the two built-in views. Never copy
 * DOM nodes, CSS, IDs or ancestor data into an exported document. */
type Ink = typeof light
const light = { paper:'#ffffff', ink:'#202837', dim:'#5b6573', rule:'#dbe0e7', main:'#2f54c8', other:'#0b7d69' }
const dark = { paper:'#20242b', ink:'#e6eaf1', dim:'#adb7c7', rule:'#414956', main:'#86a5ff', other:'#52cbb0' }
const styleOf = (el:Element) => el.ownerDocument.defaultView?.getComputedStyle(el)
const widthOf = (el:Element) => el.getBoundingClientRect().width
const bounded = (n:number,lo:number,hi:number) => Math.max(lo,Math.min(hi,n))
const round = (n:number) => Math.round(n*100)/100

function palette(root:Element) {
  const t=root.closest('[data-theme]')?.getAttribute('data-theme')
  if (t==='dark' || t==='light') return t==='dark'?dark:light
  const rgb=styleOf(root.closest('.wt-selection') ?? root)?.backgroundColor.match(/^rgb\((\d+), (\d+), (\d+)\)$/)
  if (rgb) return +rgb[1]*.213 + +rgb[2]*.715 + +rgb[3]*.072<128 ? dark:light
  return styleOf(root)?.colorScheme==='dark' ? dark:light
}

function visible(el:Element,root:Element) {
  for (let node:Element|null=el;node;node=node.parentElement) {
    const css=styleOf(node)
    if (node.hasAttribute('hidden') || css?.display==='none' || css?.visibility==='hidden' || css?.opacity==='0') return false
    if (node===root) break
  }
  return true
}

function clean(str:string) {
  return str.replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,'')
    .replace(/\s+/g,' ').trim().slice(0,1024)
}

// Read only the known inline text structure, including units in <b> or
// <small>. Exclude hidden annotations and elements from outside the view.
function caption(el:Element|null) {
  if (!el) return ''
  return clean(Array.from(el.childNodes,n=>{
    if (n.nodeType===3) return n.nodeValue
    if (n.nodeType===1 && (n as Element).matches('b,span,small') && visible(n as Element,el))
      return (n as Element).children.length?'':n.textContent
    return ''
  }).join(''))
}
function direct(el:Element) {
  return clean([...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join(''))
}

const escape=(value:string)=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function svg(name:'svg'|'title'|'g'|'text'|'path'|'line'|'rect'|'circle',
  attrs:Record<string,string|number|undefined>,body='') {
  const pairs=Object.entries(attrs).filter(([,v])=>v!==undefined).map(([k,v])=>
    ' '+k+'="'+(typeof v==='number'?round(v):escape(v!))+'"').join('')
  return '<'+name+pairs+(body?'>'+body+'</'+name+'>':'/>')
}

function text(s:string,x:number,y:number,size:number,fill:string,weight=400,anchor='start') {
  return svg('text',{x,y,fill,'font-size':size,'font-weight':weight,'text-anchor':anchor},escape(s))
}

function lines(s:string,width:number,size:number) {
  const result:string[]=[]
  let line='',w=0
  for (const char of s) {
    const advance=size*(/[ilI .,:;()]/.test(char) ? .4 : /[a-z0-9]/.test(char) ? .68 : 1.05)
    if (line && w+advance>width) { result.push(line); line=''; w=0 }
    line+=char
    w+=advance
  }
  if (line) result.push(line)
  return result
}

// Only the absolute path commands used by linePath and MindMap.connect.
// Keep both byte length and numeric range bounded even for modified DOM.
function path(el:Element) {
  const raw=el.getAttribute('d') ?? ''
  if (raw.length>120000 || !/^M[MLVCQ0-9.,eE+\s-]+$/.test(raw)) return
  const parts=raw.match(/[MLVCQ]|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g)
  if (!parts || parts.length>16000 || parts.join('')!==raw.replace(/[\s,]/g,'')) return
  const arity:Record<string,number>={M:2,L:2,V:1,C:6,Q:4}
  let draw=false
  for(let i=0;i<parts.length;) {
    const command=parts[i++], count=arity[command]
    if (!count || i+count>parts.length) return
    if (command!=='M') draw=true
    for(let j=0;j<count;j++) {
      const n=Number(parts[i++])
      if (!Number.isFinite(n) || Math.abs(n)>100000) return
    }
  }
  if (draw) return parts.join(' ')
}

function chart(root:Element,ink:Ink,readings:boolean) {
  const plot=root.querySelector('svg.wt-plot')
  const [, ,w,h]=(plot?.getAttribute('viewBox') ?? '').split(/[,\s]+/).map(Number)
  if (!plot || !(w>=40 && w<=10000 && h>=40 && h<=10000)) throw Error('导出曲线 SVG 失败，绘图区无效。')
  let curves='',hasCurve=false
  const number=(el:Element,key:string)=>Number(el.getAttribute(key) ?? NaN)
  for (const el of plot.querySelectorAll(':scope > :is(path,line,circle), :scope > g > :is(line,text)')) {
    if (!visible(el,plot)) continue
    if (el.localName==='path') {
      if (!el.matches('.curve,.reference')) continue
      const d=path(el)
      if (!d) continue
      const ref=el.classList.contains('reference')
      // An explicit y range may contain only the comparison curve.
      hasCurve=true
      curves+=svg('path',{d,fill:'none',stroke:ref?ink.other:ink.main,
        'stroke-width':ref?2:2.5,'stroke-linejoin':'round','stroke-dasharray':ref?'6 4':undefined})
      continue
    }
    const keys=el.localName==='line'?['x1','y1','x2','y2']:el.localName==='circle'?['cx','cy']:['x','y']
    const values=keys.map(key=>number(el,key))
    if (values.some((v,i)=>!Number.isFinite(v)||v< -1||v>(i%2?h:w)+1)) continue
    if (el.localName==='line') {
      const [x1,y1,x2,y2]=values
      const grid=el.classList.contains('grid'),axis=el.classList.contains('axis')
      curves+=svg('line',{x1,y1,x2,y2,stroke:grid?ink.rule:ink.dim,opacity:axis ? .8 : grid ? 1 : .5,'stroke-dasharray':axis?undefined:'3 4'})
    } else if (el.localName==='circle') {
      curves+=svg('circle',{cx:values[0],cy:values[1],r:4,fill:el.getAttribute('fill')==='var(--wt-other)'?ink.other:ink.main,
        stroke:ink.paper,'stroke-width':1.5})
    } else if (!el.children.length && /^[-+.0-9eE]{1,18}$/.test(direct(el))) {
      curves+=text(direct(el),values[0],values[1],11,ink.dim,400,el.getAttribute('text-anchor')==='end'?'end':'middle')
    }
  }
  if (!hasCurve) throw Error('导出曲线 SVG 失败，当前没有有效曲线。')
  const width=bounded(Math.round(widthOf(root))||760,360,1400)
  const inner=width-40
  let body='',y=0,x=20
  if (readings) {
    for (const item of root.querySelectorAll('.wt-readout > span')) {
      if (!visible(item,root)) continue
      const primary=item.classList.contains('wt-main-value'), reference=item.classList.contains('wt-other-value')
      const indent=primary||reference?28:0
      const s=caption(item)
      const columns=lines(s,inner-indent,13)
      const size=indent+Array.from(s).length*13+22
      if (x>20 && x+size>width-20) { x=20; y+=24 }
      if (indent) body+=svg('line',{x1:x,x2:x+21,y1:y+10,y2:y+10,stroke:primary?ink.main:ink.other,
        'stroke-width':2.3,'stroke-dasharray':reference?'6 4':undefined})
      columns.forEach((line,i)=>body+=text(line,x+indent,y+14+i*20,13,ink.ink,500))
      y+=Math.max(0,columns.length-1)*20
      x+=size
    }
    y+=30
  }
  const height=inner*h/w
  body+=svg('svg',{x:20,y,width:inner,height,viewBox:'0 0 '+w+' '+h,overflow:'hidden'},curves)
  y+=height
  if (readings) {
    const values:string[]=[]
    for (const row of root.querySelectorAll('.wt-slider')) {
      if (visible(row,root)) values.push(caption(row.querySelector('span'))+'：'+caption(row.querySelector('.vv')))
    }
    const pin=root.querySelector('.wt-pinned-label')
    const labels=[[values.join('　'),ink.ink],[pin && visible(pin,root)?caption(pin):'',ink.other]]
    for (const [str,colour] of labels) {
      for (const line of lines(str,inner,13)) {
        y+=23
        body+=text(line,20,y,13,colour)
      }
    }
  }
  return {width,height:y,body}
}

// Preserve the browser's actual line breaks (including CJK and mixed scripts).
// A DOM Range is read-only and never becomes part of the exported document.
function measured(node:Text) {
  const range=node.ownerDocument.createRange()
  if (!range.getBoundingClientRect) return []
  const out:{box:DOMRect;value:string}[]=[]
  let i=0
  for (const char of node.data) {
    range.setStart(node,i)
    range.setEnd(node,i+=char.length)
    const rect=range.getBoundingClientRect()
    if (!rect.height) continue
    // Fallback fonts may place Latin text, subscripts and CJK glyphs at
    // different tops on the same baseline. Group by vertical overlap.
    const line=out.at(-1)
    if (line) {
      const overlap=Math.min(line.box.bottom,rect.bottom)-Math.max(line.box.top,rect.top)
      if (overlap>=Math.min(line.box.height,rect.height)/2) {
        line.value+=char
        if (rect.height>line.box.height) line.box=rect
        continue
      }
    }
    out.push({box:rect,value:char})
  }
  return out.map(line=>clean(line.value)).filter(Boolean)
}

function mindMap(root:Element,ink:Ink,readings:boolean) {
  const stage=root.querySelector('.wtm-stage')
  const nodes=stage?[...stage.querySelectorAll('.wtm-root[data-topic],.wtm-node[data-topic]')].filter(el=>visible(el,root)):[]
  if (!stage || !nodes.length) throw Error('导出思维导图 SVG 失败，没有可见节点。')
  const area=stage.getBoundingClientRect()
  const live=area.width>0 && area.height>0 && nodes.every(el=>widthOf(el)>0)
  const width=bounded(Math.round(area.width)||720,360,1440)
  const scale=live?Math.min(1,width/area.width):1
  const focus=readings?root.querySelector('.wtm-focus-path'):null
  let y=0,body='',drawing=''
  if (focus && visible(focus,root)) {
    for (const line of lines('已选路径：'+caption(focus),width-40,13)) {
      body+=text(line,20,y+14,13,ink.dim)
      y+=20
    }
  }
  const keys=new Set(nodes.map(el=>el.getAttribute('data-topic')))
  if (live) for (const edge of stage.querySelectorAll('.wtm-lines path[data-to]')) {
    if (!keys.has(edge.getAttribute('data-to')) || !keys.has(edge.getAttribute('data-from'))) continue
    const d=path(edge)
    if (d) drawing+=svg('path',{d,fill:'none',stroke:colour(edge.getAttribute('stroke'),ink.main),
      'stroke-width':edge.getAttribute('data-depth')==='1'?2.4:1.5,opacity:.76})
  }
  let flowY=8
  for (const el of nodes) {
    const central=el.classList.contains('wtm-root')
    const branch=el.closest('.wtm-branch')
    const head=!!branch && !el.closest('.wtm-detail')
    const selected=el.matches('[data-selected=true],[aria-pressed=true]')
    const accent=colour(styleOf(el)?.getPropertyValue('--branch'),ink.main)
    const row=el.closest('.wtm-row')
    const box=(row && widthOf(row)?row:el).getBoundingClientRect()
    const left=live?box.left-area.left:central?20:head?42:70
    const top=live?box.top-area.top:flowY
    const w=live?box.width:width-left-20
    const span=el.querySelector(':scope > span') ?? el
    const small=span.querySelector('small')
    const size=central?15:head?13:12
    const content=(source:Element,font:number)=>{
      const node=[...source.childNodes].find(n=>n.nodeType===3)
      const rows=node && live ? measured(node as Text) : []
      return rows.length?rows:lines(direct(source),Math.max(24,w-10),font)
    }
    const main=content(span,size)
    const sub=small && visible(small,root)?content(small,11):[]
    const textH=main.length*size*1.38+sub.length*14
    const h=live?box.height:textH+14
    const x=left+w/2
    const dimmed=branch?.getAttribute('data-focus')==='false'
    if (central || head || selected) drawing+=svg('rect',{x:left,y:top,width:w,height:h,rx:7,
      fill:central?ink.ink:accent,'fill-opacity':central?1:.13,stroke:selected?accent:'none','stroke-width':2})
    let offset=top+(h-textH)/2
    for (const line of main) {
      drawing+=text(line,x,offset+size*1.05,size,central?ink.paper:dimmed?ink.dim:ink.ink,head||central?600:400,'middle')
      offset+=size*1.38
    }
    for (const line of sub) {
      drawing+=text(line,x,offset+11,11,central?ink.paper:ink.dim,400,'middle')
      offset+=14
    }
    flowY+=h+5
  }
  const dx=live?(width-area.width*scale)/2:0
  body+=svg('g',{transform:'translate('+round(dx)+' '+round(y)+') scale('+round(scale)+')'},drawing)
  return {width,height:y+(live?area.height*scale:flowY),body}
}

function colour(value:string|null|undefined,fallback:string) {
  return /^#[0-9a-f]{6}$/i.test(value?.trim()??'') ? value!.trim() : fallback
}

export function figureSvg(card:HTMLElement,readings:boolean):string {
  const root=card?.matches?.('.wt-selection') ? card.querySelector('.wt-root') : card
  if (!root?.matches?.('.wt-root.wt-chart,.wt-root.wtm')) throw Error('仅支持内置曲线和思维导图。')
  const ink=palette(root)
  const map=root.classList.contains('wtm')
  const title=caption(root.querySelector('.wt-heading > span')) || (map?'思维导图':'函数图像')
  const {width,height,body}=map?mindMap(root,ink,readings):chart(root,ink,readings)
  const titles=lines(title,width-40,17)
  const offset=28+titles.length*24
  const total=Math.ceil(height+offset+20)
  if (!Number.isFinite(total) || total>30000) throw Error('图形过大，请收起部分分支。')
  const k=Math.min(1,2400/total)
  return svg('svg',{xmlns:'http://www.w3.org/2000/svg',width:Math.ceil(width*k),height:Math.ceil(total*k),
    viewBox:'0 0 '+width+' '+total,role:'img','font-family':"system-ui,'PingFang SC','Microsoft YaHei',sans-serif"},
    svg('title',{},escape(title))+svg('rect',{x:0,y:0,width,height:total,fill:ink.paper})+
    titles.map((s,i)=>text(s,20,33+24*i,17,ink.ink,650)).join('')+
    svg('g',{transform:'translate(0 '+offset+')'},body))
}

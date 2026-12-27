import { useState } from 'react'
import { ActionMenu } from './action-menu.tsx'
import { figureSvg } from './figure-svg.ts'

async function rasterize(source:Blob) {
  const url=URL.createObjectURL(source)
  try {
    const image=new Image()
    image.src=url
    await image.decode()
    const canvas=document.createElement('canvas')
    canvas.width=image.naturalWidth*2
    canvas.height=image.naturalHeight*2
    const ctx=canvas.getContext('2d')
    if (!ctx) throw Error()
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(
      data=>data?resolve(data):reject(Error()),'image/png'))
  } finally { URL.revokeObjectURL(url) }
}

// The export boundary is the current built-in figure. Never capture chat
// pixels, the footer, another card or an executable sandbox.
export function FigureExport() {
  const [readings,setReadings]=useState(true)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  async function save(button:HTMLButtonElement,format:'png'|'svg') {
    const card=button.closest<HTMLElement>('.wt-root')
    if (!card || busy) return
    setBusy(true)
    setError('')
    try {
      const src=new Blob([figureSvg(card,readings)],{type:'image/svg+xml;charset=utf-8'})
      const data=format==='svg'?src:await rasterize(src)
      if (!card.isConnected) return
      const anchor=document.createElement('a')
      anchor.download=(card.classList.contains('wtm')?'思维导图':'曲线图')+'.'+format
      const url=anchor.href=URL.createObjectURL(data)
      try { anchor.click() } finally { window.setTimeout(()=>URL.revokeObjectURL(url),15000) }
    } catch {
      setError(format==='png'?'未能生成 PNG，可尝试导出 SVG。':'未能生成图片，请等图形显示完整后再试。')
    } finally { setBusy(false) }
  }
  return <>
    {error && <span role="alert" className="wt-export-error">{error}</span>}
    <ActionMenu label="导出图片" icon="save">
      <label><input type="checkbox" checked={readings} onChange={e=>setReadings(e.currentTarget.checked)}/>附带当前读数</label>
      {(['png','svg'] as const).map(format=><button type="button" key={format}
        disabled={busy} className="wt-quiet" onClick={e=>void save(e.currentTarget,format)}>
        导出 {format.toUpperCase()}
      </button>)}
    </ActionMenu>
  </>
}

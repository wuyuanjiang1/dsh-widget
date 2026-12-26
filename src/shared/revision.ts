// A reference is issued by the client for an explicit draft action. The tool
// never receives a session ID, a storage key or a way to enumerate selections.
export type Revision = {baseVersion:number; token:string}

export function validRevision(value:unknown): value is Revision {
  if (!value || typeof value!=='object' || Array.isArray(value)) return false
  const r=value as Revision
  return Object.keys(r).length===2 && typeof r.token==='string' && /^[a-zA-Z0-9_-]{8}$/.test(r.token)
    && Number.isSafeInteger(r.baseVersion) && r.baseVersion>=1 && r.baseVersion<=999999999
}

export const marker=(id:string,r:Revision)=>'【图表 '+id+' · v'+r.baseVersion+' · '+r.token+'】'

// Only a single unambiguous line from this turn's real user message can
// designate a card. Model output, tool arguments and older turns cannot.
export function sharedRevision(text:string,id:string):Revision|undefined {
  const pattern=/^【图表 ([A-Za-z0-9_-]{1,48}) · v([1-9]\d{0,8}) · ([A-Za-z0-9_-]{8})】[ \t]*\r?$/gm
  const m=pattern.exec(text)
  if (!m || m[1]!==id || pattern.exec(text)) return
  return {baseVersion:Number(m[2]),token:m[3]!}
}

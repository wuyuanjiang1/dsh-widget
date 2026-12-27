import type { Revision } from '../shared/revision.ts'
import type { Values } from './selection-spec.ts'

type Page = {slot:string; values:Values}
export type Snapshot = Page & {version:number; token?:string; id?:string; previous?:Page}
const EMPTY:Snapshot={slot:'original',values:{},version:1}
const LIMIT=64
const MAX_CHARS=16_384
const isKey=(k:unknown):k is string=>typeof k==='string' && /^[0-9a-f]{16}$/.test(k)
const isPage=(p:unknown):p is Page=>{
  if (!p || typeof p!=='object') return false
  const {slot,values}=p as Page
  return (slot==='original' || isKey(slot)) && !!values && typeof values==='object' && !Array.isArray(values)
}
function isSnapshot(v:unknown):v is Snapshot {
  if (!isPage(v)) return false
  const {version,token,previous,id}=v as Snapshot
  return Number.isSafeInteger(version) && version>=1 && version<=999999999 &&
    (id===undefined || typeof id==='string' && /^[a-zA-Z0-9_-]{1,48}$/.test(id)) &&
    (token===undefined || typeof token==='string' && /^[a-zA-Z0-9_-]{8}$/.test(token)) &&
    (previous===undefined || isPage(previous))
}

// Stable across history replay. This is an address, not an authorization:
// edits also need a live, single-use reference in the exact session.
export function fingerprint(parts:string[]) {
  const s=JSON.stringify(parts)
  let a=2166136261,b=5381
  for (let i=0;i<s.length;i++) {
    a=Math.imul(a^s.charCodeAt(i),16777619)
    b=Math.imul(b,33)^s.charCodeAt(i)
  }
  return [a,b].map(n=>(n>>>0).toString(16).padStart(8,'0')).join('')
}

export function newToken() {
  const alphabet='0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-'
  return Array.from(crypto.getRandomValues(new Uint8Array(8)),x=>alphabet[x&63]).join('')
}

export function revisionSlot(source:string,id:string,update?:Revision) {
  return update ? fingerprint([source,id,update.token]) : 'original'
}

function decode(raw:string|null):Snapshot {
  if (!raw || raw.length>MAX_CHARS) return EMPTY
  try {
    const page=JSON.parse(raw)
    if (isSnapshot(page)) return page
  } catch { /* stale or corrupt cache */ }
  return EMPTY
}

type Listener=()=>void
// A separate key per card prevents windows editing different charts from
// overwriting each other's data. Never persist chart code or conversation text.
export class Selections {
  private prefix:string
  private disk:Storage|null
  private raw=new Map<string,string|null>()
  private data=new Map<string,Snapshot>()
  private failed=new Set<string>()
  private indexed=false
  private listeners=new Set<Listener>()
  private editing=new Map<string,symbol>()
  get mounted() { return this.listeners.size>0 }
  persistent(ref:string) { return !!this.disk && !this.failed.has(ref) }
  key(ref:string) { return this.prefix+ref }

  // An anonymous fence owns a private, memory-only store for its lifetime.
  constructor(session:string|null) {
    this.prefix='dsh-widget:selection:1:'+JSON.stringify(session)+':'
    try { this.disk=session===null?null:window.localStorage } catch { this.disk=null }
  }
  private refresh(ref:string) {
    if (!this.disk || !isKey(ref)) return false
    let raw
    try { raw=this.disk.getItem(this.key(ref)) } catch { this.failed.add(ref); return false }
    if (raw===(this.raw.get(ref)??null)) return false
    if (raw===null) this.raw.delete(ref)
    else this.raw.set(ref,raw)
    const next=decode(raw)
    this.failed.delete(ref)
    if (next===EMPTY) this.data.delete(ref)
    else this.data.set(ref,next)
    return true
  }
  private notify=()=>this.listeners.forEach(fn=>fn())
  private onStorage=(e:StorageEvent)=>{
    if (e.key===null) {
      for (const ref of this.raw.keys()) this.refresh(ref)
      this.notify()
    } else if (e.key.startsWith(this.prefix) && this.refresh(e.key.slice(this.prefix.length))) this.notify()
  }
  subscribe=(fn:Listener)=>{
    if (this.disk && !this.listeners.size) {
      window.addEventListener('storage',this.onStorage)
      for (const ref of this.raw.keys()) this.refresh(ref)
    }
    this.listeners.add(fn)
    return ()=>{
      this.listeners.delete(fn)
      if (!this.listeners.size) {
        window.removeEventListener('storage',this.onStorage)
        this.indexed=false
      }
    }
  }
  get(ref:string) {
    if (!this.data.has(ref)) this.refresh(ref)
    return this.data.get(ref)??EMPTY
  }
  // The draft only carries a short, single-use code. Resolve it locally
  // even if DSH virtualizes the initial card or opens on the newest turn.
  locate(id:string,update:Revision,slot:string) {
    if (!this.indexed && this.disk) {
      this.indexed=true
      try {
        for (let i=0;i<this.disk.length;i++) {
          const k=this.disk.key(i)
          if (k?.startsWith(this.prefix)) this.refresh(k.slice(this.prefix.length))
        }
      } catch { /* use in-memory pages */ }
    }
    for (const [ref,page] of this.data) {
      if (page.id===id && (page.slot===slot || page.previous?.slot===slot || page.token===update.token)) return ref
    }
    return ''
  }
  // Only enumerate our own session's records on first save of a new card.
  private prune(keep:string) {
    const disk=this.disk
    if (disk && disk.length>LIMIT) {
      const keys:{ref:string;time:number}[]=[]
      for (let i=0;i<disk.length;i++) {
        const key=disk.key(i)
        if (!key?.startsWith(this.prefix)) continue
        const ref=key.slice(this.prefix.length)
        if (!isKey(ref)) continue
        const raw=disk.getItem(key)
        let time=0
        try {if (raw && raw.length<=MAX_CHARS) time=Number(JSON.parse(raw).time)||0} catch {}
        keys.push({ref,time})
      }
      let excess=keys.length-LIMIT
      for (const {ref} of keys.sort((a,b)=>a.time-b.time)) {
        if (excess<=0) break
        if (ref===keep || this.editing.has(ref)) continue
        disk.removeItem(this.key(ref))
        this.raw.delete(ref);this.data.delete(ref);this.failed.delete(ref)
        excess--
      }
    }
    for (const ref of this.data.keys()) {
      if (this.data.size<=LIMIT) break
      if (ref===keep || this.editing.has(ref)) continue
      this.data.delete(ref);this.raw.delete(ref);this.failed.delete(ref)
    }
  }
  // From the first value change until pointer release, a pending proposal must
  // not win a race with a drag which hasn't reached storage yet.
  isEditing(ref:string) { return this.editing.has(ref) }
  busy(ref:string,owner:symbol,dirty:boolean) {
    if (this.editing.has(ref) && this.editing.get(ref)!==owner) return false
    if (dirty===this.editing.has(ref)) return true
    if (dirty) this.editing.set(ref,owner)
    else this.editing.delete(ref)
    this.notify()
    return true
  }
  private write(ref:string,expected:Snapshot,next:Snapshot|null) {
    if (!isKey(ref) || this.editing.has(ref) || (next && !isSnapshot(next))) return false
    if (this.refresh(ref)) this.notify()
    if (this.get(ref)!==expected) return false
    const fresh=!this.raw.has(ref)
    const key=this.key(ref)
    if (this.disk) {
      try {
        if (next) {
          const raw=JSON.stringify({...next,time:Date.now()})
          if (raw.length>MAX_CHARS) return false
          this.disk.setItem(key,raw)
          this.raw.set(ref,raw)
        } else {
          this.disk.removeItem(key)
          this.raw.delete(ref)
        }
        this.failed.delete(ref)
      } catch {
        // Preserve edits in this window, but do not claim a failed clear or
        // replacement succeeded. Try persistent storage again on the next edit.
        this.failed.add(ref)
        if (!next || next.slot!==expected.slot) return false
      }
    }
    this.data.delete(ref)
    if (next) this.data.set(ref,next)
    if (fresh && next) {
      try { this.prune(ref) } catch { /* storage was revoked after the write */ }
    }
    this.notify()
    return true
  }
  save(ref:string,expected:Snapshot,values:Values) {
    const next={...expected,values,version:expected.version+1,token:undefined}
    return this.write(ref,expected,next) ? next : null
  }
  share(ref:string,expected:Snapshot,id:string,token:string) {
    const next={...expected,id,token}
    return this.write(ref,expected,next) ? next : null
  }
  matches(ref:string,update:Revision,id:string) {
    const {token,baseVersion}=update
    const before=this.get(ref)
    return before.id===id && before.version===baseVersion && before.token===token
  }
  decline(ref:string,update:Revision,id:string) {
    const before=this.get(ref)
    return this.matches(ref,update,id) && this.write(ref,before,{...before,token:undefined})
  }
  accept(ref:string,update:Revision,id:string,slot:string,values:Values={}) {
    const before=this.get(ref)
    if (!this.matches(ref,update,id) || !isKey(slot)) return false
    return this.write(ref,before,{slot,id,values,version:before.version+1,
      previous:{slot:before.slot,values:before.values}})
  }
  undo(ref:string,expected:Snapshot) {
    if (!expected.previous) return false
    return this.write(ref,expected,{...expected.previous,id:expected.id,version:expected.version+1})
  }
  clear(ref:string,expected:Snapshot) {
    return this.write(ref,expected,null)
  }
}

const sessions=new Map<string,Selections>()
export function selectionsFor(session:string) {
  const saved=sessions.get(session)
  if (saved) return saved
  for (const [key,store] of sessions) {
    if (sessions.size<12) break
    if (!store.mounted) sessions.delete(key)
  }
  const store=new Selections(session)
  sessions.set(session,store)
  return store
}

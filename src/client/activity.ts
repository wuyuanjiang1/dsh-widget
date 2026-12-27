// A card needs both a visible rectangle and an active host. Intersection alone
// cannot see a transparent pane or a retained, visibility:hidden conversation.
export function observeActivity(root:HTMLElement, change:(active:boolean)=>void) {
  const doc=root.ownerDocument, win=doc.defaultView!
  let inView=typeof IntersectionObserver==='undefined'
  let pageHidden=false, disposed=false, active:boolean|undefined
  let focused=false
  function sync() {
    if (disposed) return
    const next=inView && !pageHidden && !doc.hidden && focused && root.isConnected &&
      !root.closest('[hidden]') && (root.checkVisibility?.({opacityProperty:true,visibilityProperty:true,
        contentVisibilityAuto:true}) ?? true)
    if (active===next) return
    active=next
    change(next)
  }
  // Watch only ancestors of cards in the viewport. Changes to controls, text
  // and every other card in a long thread should cost nothing here.
  let listeners:AbortController|undefined
  function watch() {
    listeners?.abort()
    listeners=undefined
    if (!inView) return
    pageHidden=false
    focused=typeof root.checkVisibility!=='function' || doc.hasFocus()
    listeners=new win.AbortController()
    const {signal}=listeners
    const styles=new win.MutationObserver(sync)
    signal.addEventListener('abort',()=>styles.disconnect(),{once:true})
    for (let el:HTMLElement|null=root;el;el=el.parentElement)
      styles.observe(el,{attributes:true,attributeFilter:['class','style','hidden']})
    doc.addEventListener('visibilitychange',sync,{signal})
    doc.addEventListener('transitionend',transition,{signal,capture:true})
    doc.addEventListener('animationend',transition,{signal,capture:true})
    win.addEventListener('pagehide',hide,{signal})
    win.addEventListener('pageshow',show,{signal})
    win.addEventListener('focus',focus,{signal})
    win.addEventListener('blur',blur,{signal})
  }
  function transition(event:Event) {
    if (inView && (event.target as Element)?.contains?.(root)) sync()
  }
  const observer=inView ? null : new IntersectionObserver(entries=>{
    if (disposed) return
    const entry=entries.at(-1)
    const next=!!entry?.isIntersecting && (entry.intersectionRatio===undefined || entry.intersectionRatio>0)
    if (next!==inView) { inView=next; watch() }
    sync()
  },{threshold:[0,0.000001]})
  function hide() { pageHidden=true; sync() }
  function show() { pageHidden=false; sync() }
  function focus() { focused=true; sync() }
  function blur() {
    // Clicking a sandbox control blurs the parent window too. Allow the
    // browser to finish moving focus into the child before asking hasFocus().
    queueMicrotask(()=>{ if (!disposed) { focused=doc.hasFocus(); sync() } })
  }
  watch()
  observer?.observe(root)
  sync()
  return ()=>{
    disposed=true
    observer?.disconnect()
    listeners?.abort()
  }
}

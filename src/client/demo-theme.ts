/** srcdoc can follow the OS even when the chat is using a different theme.
 * Forward only resolved colours, never CSS declarations or arbitrary host tokens. */
function rgb(colour:string) {
  return /^rgb\(\d{1,3}, \d{1,3}, \d{1,3}\)$/.test(colour) ? colour : undefined
}

export function demoTheme(shell:HTMLElement) {
  const style=window.getComputedStyle(shell)
  const paper=rgb(style.backgroundColor)
  const [r,g,b]=paper?.slice(4,-1).split(', ').map(Number) ?? []
  const dark=paper ? .213*r+.715*g+.072*b<128 : style.colorScheme==='dark'
  return {dark,paper,ink:rgb(style.color),line:rgb(style.borderTopColor),accent:rgb(style.accentColor)}
}

export function watchDemoTheme(shell:HTMLElement,sync:()=>void) {
  // Ignore DOM changes inside the chat. Changing theme must never reload a scene.
  const media=window.matchMedia?.('(prefers-color-scheme: dark)')
  const observer=new window.MutationObserver(sync)
  const roots=new Set([document.documentElement,document.body,shell.closest('[data-theme]')])
  for (const root of roots) if (root)
    observer.observe(root,{attributes:true,attributeFilter:['class','style','data-theme','data-color-scheme']})
  media?.addEventListener('change',sync)
  return ()=>{
    observer.disconnect()
    media?.removeEventListener('change',sync)
  }
}

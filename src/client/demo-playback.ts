/**
 * Runs inside the sandbox before Three.js and the demo capture their clocks.
 * Keep the frame, scene and controls alive. Only the parent can change visibility.
 */
export const playback = `
(() => {
  const now = performance.now.bind(performance)
  const raf = requestAnimationFrame.bind(window)
  const caf = cancelAnimationFrame.bind(window)
  const later = setTimeout.bind(window)
  const clear = clearTimeout.bind(window)
  let pausedAt = null, skipped = 0, serial = 0
  const clock = () => (pausedAt ?? now()) - skipped
  // Three.Clock and typical frame loops use performance.now() with rAF timestamps.
  Object.defineProperty(performance, 'now', { configurable: true, value: clock })

  const frames = new Map()
  function queueFrame(id, task) {
    task.handle = raf(time => {
      if (pausedAt !== null || !frames.delete(id)) return
      task.fn.call(window, Math.max(0, time - skipped))
    })
  }
  window.requestAnimationFrame = fn => {
    const id = ++serial
    const task = { fn }
    frames.set(id, task)
    if (pausedAt === null) queueFrame(id, task)
    return id
  }
  window.cancelAnimationFrame = id => {
    const task = frames.get(Number(id))
    if (task && frames.delete(Number(id))) caf(task.handle)
  }

  // Deadlines are in visible time. Keep the remaining delay, never replay a backlog.
  const timers = new Map()
  function queueTimer(id, task) {
    task.handle = later(() => {
      if (pausedAt !== null || !timers.has(id)) return
      if (task.repeat) {
        task.due = clock() + task.delay
        queueTimer(id, task)
      } else timers.delete(id)
      task.fn.apply(window, task.args)
    }, Math.max(0, task.due - clock()))
  }
  function schedule(fn, delay, args, repeat) {
    if (typeof fn !== 'function') throw new TypeError('Expected a timer callback')
    delay = Math.max(0, Number(delay) || 0)
    const id = ++serial
    const task = { fn, args, repeat, delay, due: clock() + delay }
    timers.set(id, task)
    if (pausedAt === null) queueTimer(id, task)
    return id
  }
  window.setTimeout = (fn, delay, ...args) => schedule(fn, delay, args, false)
  window.setInterval = (fn, delay, ...args) => schedule(fn, delay, args, true)
  window.clearTimeout = window.clearInterval = id => {
    const task = timers.get(Number(id))
    if (task && timers.delete(Number(id))) clear(task.handle)
  }

  // Resume only animations that were playing when the preview left the screen.
  const animations = new Set(), svgs = new Set(), media = new Set()
  function pause() {
    pausedAt = now()
    for (const task of frames.values()) caf(task.handle)
    for (const task of timers.values()) clear(task.handle)
    for (const anim of document.getAnimations?.() ?? []) {
      if (anim.playState !== 'running') continue
      const time = anim.currentTime
      anim.pause()
      if (time !== null) anim.currentTime = time
      animations.add(anim)
    }
    for (const svg of document.querySelectorAll('svg')) {
      if (svg.ownerSVGElement || !svg.pauseAnimations || svg.animationsPaused()) continue
      svg.pauseAnimations()
      svgs.add(svg)
    }
    for (const el of document.querySelectorAll('video,audio')) {
      if (el.paused || el.ended) continue
      el.pause()
      media.add(el)
    }
  }
  function resume() {
    skipped += now() - pausedAt
    pausedAt = null
    for (const [id, task] of frames) queueFrame(id, task)
    for (const [id, task] of timers) queueTimer(id, task)
    for (const anim of animations) if (anim.playState === 'paused') anim.play()
    for (const svg of svgs) if (svg.isConnected) svg.unpauseAnimations()
    for (const el of media) if (el.isConnected) el.play().catch(() => {})
    animations.clear()
    svgs.clear()
    media.clear()
  }
  addEventListener('message', event => {
    if (event.source !== parent || event.data?.type !== 'widget:visibility') return
    if (event.data.visible === false && pausedAt === null) pause()
    if (event.data.visible === true && pausedAt !== null) resume()
  })
})()
`

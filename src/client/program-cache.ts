/**
 * program 结果缓存：HMR 重载会重新挂载已渲染的卡片，
 * 如果每次都重跑沙箱，既浪费又容易在第二次超时（表现为"已渲染的卡又变成超时"）。
 * 按 (src + 参数值) 指纹缓存已验证的 prims JSON，重挂载时直接命中。
 */
const PREFIX = 'wt-prog:'
/** 进程内缓存：重挂卡片时直接命中，不再起沙箱、不再 new Function 编译 */
const mem = new Map<string, string>()
const MEM_MAX = 60
const MAX_ENTRY = 200_000

function hash(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36) + '-' + s.length.toString(36)
}

export function cacheGet(key: string): string | null {
  const hot = mem.get(key)
  if (hot !== undefined) return hot
  try {
    const v = localStorage.getItem(PREFIX + hash(key))
    if (typeof v !== 'string' || v.length > MAX_ENTRY) return null
    if (mem.size >= MEM_MAX) mem.clear()
    mem.set(key, v)
    return v
  } catch { return null }
}

export function cacheSet(key: string, json: string): void {
  if (json.length > MAX_ENTRY) return
  if (mem.size >= MEM_MAX) mem.clear()
  mem.set(key, json)
  try { localStorage.setItem(PREFIX + hash(key), json) } catch { /* quota / disabled */ }
}

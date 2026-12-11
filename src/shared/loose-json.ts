/**
 * 宽容 JSON 解析：模型常把对象写闭合后又补几个字段（`{...},"note":...}`），
 * 或把 JSON 和说明文字写进同一个围栏。这里取**第一个完整平衡的对象**，
 * 解析成功就用它；完全解析不了才报错。
 */
export function parseFirstJson(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  const trimmed = text.trim()
  try { return { ok: true, value: JSON.parse(trimmed) } } catch { /* 继续尝试截断 */ }
  const start = trimmed.indexOf('{')
  if (start < 0) return { ok: false, error: '找不到 JSON 对象（必须以 { 开头）' }
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < trimmed.length; i++) {
    const ch = trimmed[i]!
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') { inString = true; continue }
    if (ch === '{' || ch === '[') depth++
    else if (ch === '}' || ch === ']') {
      depth--
      if (depth === 0) {
        const candidate = trimmed.slice(start, i + 1)
        try { return { ok: true, value: JSON.parse(candidate) } } catch (error) {
          return { ok: false, error: `JSON 解析失败：${error instanceof Error ? error.message : String(error)}` }
        }
      }
    }
  }
  return { ok: false, error: 'JSON 未闭合（缺少 } 或 ]）' }
}

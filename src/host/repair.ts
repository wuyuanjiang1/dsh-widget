/**
 * 回合内自修复：把校验失败的 ```widget 围栏诊断 steer 回同一回合，让模型重发。
 *
 * 为什么需要：真实使用里没有人会打开浏览器替你验证，卡片必须自己发现坏掉并修。
 *
 * 边界：
 *  - 只处理「模型自己写过 widget 围栏」的回合；没有围栏就完全不介入。
 *  - 每回合最多一次修正，同一段围栏内容只修一次（按内容指纹去重），避免死循环。
 *  - 子会话（subagent）不介入：它的输出不直接给用户。
 *  - 回合被取消时不 steer。
 *
 * 围栏修复只做静态校验。program.src 在此处始终是数据，执行和运行时错误处理交给客户端。
 */
import { checkHtml } from '../shared/html-preflight.ts'
import { validateFlow } from '../shared/flow.ts'
import { validatePinout } from '../shared/pinout.ts'
import { createHash } from 'node:crypto'
import { validateWidget } from '../shared/protocol.ts'
import { FENCE_TYPES, validateGraphInput } from '../shared/render.ts'
import { validatePrims } from '../shared/prims.ts'
import { validateProgram } from '../shared/program.ts'
import { parseFirstJson } from '../shared/loose-json.ts'
import { parseScene } from '../shared/scene.ts'

export type FenceFailure = { index: number; fingerprint: string; type: string; detail: string; script?:boolean }
const maxFailures=10

/** 抽出正文里所有 ```widget 围栏（容忍 ```widget 后带空格/大小写）。 */
function widgetFences(text: string) {
  const bodies: {body:string; lang:string}[] = []
  if (text.length>512000) return bodies
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    // Consume non-widget blocks too, so that a quoted example inside a
    // longer Markdown fence is not mistaken for an executable demo.
    const start = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`]*)/.exec(lines[i]!)
    if (!start) continue
    const lang=start[2].toLowerCase(), marker=start[1]
    if (marker[0]==='`' && lines[i].slice(lines[i].indexOf(marker)+marker.length).includes('`')) continue
    let j=i+1
    while (j<lines.length) {
      const end=/^ {0,3}(`{3,}|~{3,})[ \t]*\r?$/.exec(lines[j]!)
      if (end && end[1].startsWith(marker)) break
      j++
    }
    if (/^widget(?:-html|-3d)?$/.test(lang) && j<lines.length)
      bodies.push({body:lines.slice(i+1,j).join('\n'),lang})
    if (bodies.length>=64) break
    i=j
  }
  return bodies
}

export function extractWidgetFences(text: string): string[] {
  return widgetFences(text).filter(f=>f.lang==='widget').map(f=>f.body)
}

function fingerprint(body: string): string {
  return createHash('sha1').update(body).digest('hex').slice(0, 10)
}

/** 与客户端 widgetOf 完全一致的判定顺序。 */
export function validateFenceBody(body: string): { ok: true; type: string } | { ok: false; type: string; detail: string } {
  const text = body.trim()
  if (text.length === 0) return { ok: false, type: '?', detail: '围栏是空的' }
  if (text.length>8000) return {ok:false,type:'?',detail:'普通 widget 最多 8000 字符，请精简 JSON。'}
  if (!text.startsWith('{')) return { ok: false, type: '?', detail: '围栏内容必须以 { 开头（这里是 JSON，不是代码）' }
  const loose = parseFirstJson(text)
  if (!loose.ok) return { ok: false, type: '?', detail: loose.error }
  const parsed: unknown = loose.value
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return { ok: false, type: '?', detail: '根节点必须是对象' }
  const type = (parsed as { type?: unknown }).type
  if (typeof type !== 'string') return { ok: false, type: '?', detail: '缺少 type 字段' }
  if (!FENCE_TYPES.has(type)) return { ok: false, type:'?', detail: `未知 type（支持 ${[...FENCE_TYPES].join(' / ')}）` }
  const result = type === 'program' ? validateProgram(parsed)
    : type === 'flow' ? validateFlow(parsed)
    : type === 'pinout' ? validatePinout(parsed)
    : type === 'graph' || type === 'mindmap' ? validateGraphInput(parsed)
    : type === 'prims' ? validatePrims((parsed as { items?: unknown }).items ?? [])
    : validateWidget(parsed)
  if (!result.ok) return { ok: false, type, detail: result.error }
  return { ok: true, type }
}

/** 找出需要修正的围栏；已修正过的指纹跳过。 */
export function planRepair(text: string, corrected: ReadonlySet<string>): FenceFailure[] {
  const failures: FenceFailure[] = []
  const seen=new Set(corrected)
  let budget=256000
  widgetFences(text).forEach(({body,lang}, i) => {
    if (failures.length>=maxFailures || body.length>128000 || body.length>budget) return
    const fp = fingerprint(lang==='widget'?body:lang+'\n'+body)
    if (seen.has(fp)) return
    seen.add(fp)
    budget-=body.length
    if (lang!=='widget') {
      const scene=lang==='widget-3d'?parseScene(body):null
      if (scene) {
        if (!scene.ok) failures.push({index:i+1,fingerprint:fp,type:lang,detail:scene.error.slice(0,320)})
      } else {
        const detail=checkHtml(body,lang==='widget-3d')
        if (detail) failures.push({index:i+1,fingerprint:fp,type:lang,detail,script:true})
      }
      return
    }
    const result = validateFenceBody(body)
    if (!result.ok) {
      failures.push({ index: i + 1, fingerprint: fp, type: result.type, detail: result.detail.slice(0,320) })
    }
  })
  return failures
}

/** 组装 steer 的修正消息（模型看到的文本）。 */
export function buildCorrection(failures: readonly FenceFailure[]): string {
  failures=failures.slice(0,maxFailures)
  const list = failures.map((f) => [
    `fence=${f.index} fingerprint=${f.fingerprint} type=${f.type}`,
    `error=${f.detail.slice(0,320).replace(/\s+/g,' ')}`,
  ].join('\n')).join('\n\n')
  return [
    `[widget-repair ${failures.map((f) => '#' + f.fingerprint).join(' ')}]`,
    '',
    '以下演示未通过校验。请**只重发修正后的围栏**，保留原围栏语言，跳过已通过的卡片和正文。',
    '',
    list,
    '',
    ...failures.some(f=>f.script) ? ['保留标题、全部交互和读数，给出完整可运行的演示。先初始化数据再创建视图、绑定事件、首次渲染。未采样时显示占位符，按阶段计算。核对首尾两项，编号和数组下标分开，乱序或倒序用唯一编号建立 Map 并校验缺项。不要仅用可选链或吞错来掩盖缺失数据。'] : [],
    ...failures.some(f=>!f.script && f.type==='widget-3d') ? ['widget-3d 用 {"preset":"solar"}、{"preset":"knot"}、{"preset":"cube-section"}、{"preset":"octahedron"}、{"preset":"cube-tetrahedron"}、{"preset":"square-overlap"} 或包含 objects 的 JSON。links 从 0 编号。'] : [],
    ...failures.some(f=>!f.script && f.type!=='widget-3d') ? ['普通 widget 的 type 使用 '+[...FENCE_TYPES].join('/')+'。program.src 返回图元数组。'] : [],
  ].join('\n')
}

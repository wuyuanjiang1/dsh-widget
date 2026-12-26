import { readFileSync } from 'node:fs'
import { parseSkillFile } from '../src/host/index.ts'
import { validateFenceBody } from '../src/host/repair.ts'
import { validateState, evalState } from '../src/shared/state.ts'
import { checkProgramRuntime } from './program-worker.ts'

let pass = 0, fail = 0
const t = (name: string, ok: boolean, detail = ''): void => {
  ok ? pass++ : fail++
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? '  ' + detail : ''}`)
}

const lf = readFileSync('SKILL.md', 'utf8')
const crlf = lf.replace(/\n/g, '\r\n')
const bom = '\uFEFF' + crlf

const a = parseSkillFile(lf)
const examples = [...a.content.matchAll(/^```json\n([\s\S]*?)\n```$/gm)]
const types = new Set<string>()
for (const [, body] of examples) {
  const example = JSON.parse(body!)
  const result = validateFenceBody(body!)
  t(`Skill 示例 ${example.type} 通过协议校验`, result.ok, result.ok ? '' : result.detail)
  types.add(example.type)
  if (example.type === 'program') {
    const params = [...(example.params ?? []), ...(example.state?.controls ?? [])]
    const names = params.map(p=>p.name ?? p.id)
    for (const side of ['min','max']) {
      const values = Object.fromEntries(params.map((p,i) => [names[i],p[side] ?? p.options?.at(side==='min'?0:-1)?.value ?? p.value]))
      const run = checkProgramRuntime(example.src,names,values)
      t('program 示例在控件边界可绘制 '+side,run.ok && run.count>0 && !run.dropped,run.ok?'':run.detail)
    }
  }
  if (example.state) {
    const st = validateState(example.state)
    t(`${example.type} 示例的控件可初始化`, st.ok, st.ok ? '' : st.error)
    if (st.ok) {
      const initial = Object.fromEntries(st.spec.controls.map(c => [c.id, c.value]))
      const { errors } = evalState(st.spec, initial, {})
      t(`${example.type} 示例的表达式无需外部变量`, errors.length === 0, errors.join(', '))
    }
  }
}
for (const type of ['graph','prims','program','binary-search','damping','sine','plot','math','circuit','card']) {
  t('Skill 包含有效示例 '+type,types.has(type))
}
t('LF 正常解析', a.ok && a.description.includes('widget'), a.description.slice(0, 40))

const b = parseSkillFile(crlf)
t('CRLF 也能解析（Windows 检出）', b.ok, b.reason ?? '')
t('CRLF 与 LF 描述一致', a.description === b.description)

const c = parseSkillFile(bom)
t('带 BOM + CRLF 也能解析', c.ok, c.reason ?? '')

t('正文不含 frontmatter', !a.content.startsWith('---') && a.content.includes('widget'))
t('正文长度接近原文', Math.abs(a.content.length - lf.length) < 400, `${a.content.length} vs ${lf.length}`)

const bad = parseSkillFile('没有 frontmatter 的普通文本\n第二行')
t('无 frontmatter 不抛异常', bad.ok === false && bad.reason === 'frontmatter 缺失')
t('无 frontmatter 时正文仍可用', bad.content.includes('普通文本'))
t('无 frontmatter 时描述降级为首行', bad.description === '没有 frontmatter 的普通文本')

const noDesc = parseSkillFile('---\nname: widget\n---\n正文')
t('缺 description 不抛异常', noDesc.ok === false && noDesc.reason === 'frontmatter 缺少 description')

const crOnly = parseSkillFile(lf.replace(/\n/g, '\r'))
t('纯 CR（老 Mac）也能解析', crOnly.ok, crOnly.reason ?? '')

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)

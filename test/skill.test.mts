import { readFileSync } from 'node:fs'
import { parseSkillFile } from '../src/host/index.ts'

let pass = 0, fail = 0
const t = (name: string, ok: boolean, detail = ''): void => {
  ok ? pass++ : fail++
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? '  ' + detail : ''}`)
}

const lf = readFileSync('SKILL.md', 'utf8')
const crlf = lf.replace(/\n/g, '\r\n')
const bom = '\uFEFF' + crlf

const a = parseSkillFile(lf)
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

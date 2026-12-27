import { readFileSync } from 'node:fs'
import { parseSkillFile, experimentGuide } from '../src/host/index.ts'
import { validatePinout } from '../src/shared/pinout.ts'
import { planRepair, validateFenceBody } from '../src/host/repair.ts'
import { validateState, evalState } from '../src/shared/state.ts'
import { checkProgramRuntime } from './program-worker.ts'

import { JSDOM } from 'jsdom'
import { demoDocument } from '../src/client/demo.tsx'

let pass = 0, fail = 0
const t = (name: string, ok: boolean, detail = ''): void => {
  ok ? pass++ : fail++
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? '  ' + detail : ''}`)
}

const lf = readFileSync('SKILL.md', 'utf8')
const crlf = lf.replace(/\n/g, '\r\n')
const bom = '\uFEFF' + crlf

const a = parseSkillFile(lf)
const labs = new Map([...a.content.matchAll(/^```widget-html (.+?)\n([\s\S]*?)\n```$/gm)].map(m=>[m[1],m[2]]))
t('完整技能中的围栏无需模型纠错',planRepair(a.content,new Set()).length===0)
const excerpt = experimentGuide(a.content)
t('实验技能保留全部演示示例',!!excerpt && labs.size>=2 && [...labs.values()].every(body=>excerpt.includes(body!)))
t('实验技能可独立使用且比完整技能短一半以上',!!excerpt && excerpt.length<a.content.length/2 &&
  excerpt.includes('PDIP-28') && excerpt.includes('输出前核对') && !excerpt.includes('## 三维演示') &&
  !planRepair(excerpt,new Set()).length)
t('Windows 与 macOS 加载相同的实验技能',experimentGuide(parseSkillFile(bom).content)===excerpt)
t('缺章节时回退到完整技能',experimentGuide(a.content.replace('## HTML 和布局','## 改名'))===undefined)
const lab = labs.get('时间与路程')
if (lab) {
  // Only this repository's instructional example. No generated code or external resources.
  const page = new JSDOM(demoDocument(lab,false), {runScripts:'outside-only'})
  const doc = page.window.document
  const main = doc.querySelector('[data-widget-lab]')!
  const slider = main.querySelector('input')!
  const action = main.querySelector<HTMLButtonElement>('button[data-primary]')!
  const reading = (label:string) => main.querySelector('output[data-widget-label="'+label+'"]')?.textContent
  page.window.eval(main.nextElementSibling!.textContent!)
  t('实验布局使用插件提供的基础样式',!!action && !!main.querySelector('[data-grid]') && doc.querySelector('style')!.textContent!.includes('[data-widget-lab]'))
  slider.value = '4'
  slider.dispatchEvent(new page.window.Event('input'))
  t('改变输入不覆盖已记录的结果',reading('时间')==='4 s' && reading('已记录路程')==='10 m')
  action.click()
  t('点击后才更新带单位的读数',reading('已记录路程')==='8.0 m')
  page.window.close()
} else t('技能包含可运行的实验示例',false)
const polling = labs.get('轮询测点')
if (polling) {
  // Deterministic ticks. A second live handle or an advance during reset is a failure.
  const page = new JSDOM(demoDocument(polling,false), {runScripts:'outside-only'})
  const doc = page.window.document
  const get = (id:string) => doc.getElementById(id)!
  const pending = new Map<number,()=>void>()
  let handle = 0
  Object.assign(page.window,{
    setInterval(fn:()=>void) { pending.set(++handle,fn); return handle },
    clearInterval(id:number) { pending.delete(id) },
  })
  function tick() { for (const advance of [...pending.values()]) advance() }
  function at(site:string,count:number) {
    return get('site').textContent===site && get('count').textContent===String(count)
  }
  page.window.eval(doc.querySelector('[data-widget-lab]')!.nextElementSibling!.textContent!)
  t('乱序数据按业务编号取首帧，计数从零开始',at('7 · 西站',0) && !pending.size)
  get('play').click()
  tick()
  t('运行只有一个时钟',at('31 · 东站',1) && pending.size===1)
  get('play').click()
  tick()
  t('暂停期间不前进',at('31 · 东站',1) && !pending.size)
  get('step').click()
  t('暂停后可单步',at('42 · 北站',2) && !pending.size)
  get('play').click()
  get('step').click()
  tick()
  t('末项后单步回首项并停止自动前进',at('7 · 西站',3) && !pending.size)
  get('play').click()
  const previous = handle
  get('reset').click()
  tick()
  t('运行中复位还原初值并取消回调',at('7 · 西站',0) && !pending.size)
  get('play').click()
  tick()
  t('第二轮使用新时钟，仍只推进一次',handle>previous && pending.size===1 && at('31 · 东站',1))
  get('reset').click()
  page.window.close()
} else t('技能包含可步进的计时示例',false)

// Validate the same pin recipe that the model can copy into its answer.
const body = a.content.match(/^```widget\n(\{"type":"pinout",.+?\})\n```$/m)?.[1]
const native = validatePinout(body && JSON.parse(body))
t('引脚图与实验可以在同一条回答里完整交付',!!body && !!lab && !!excerpt?.includes(body) &&
  validateFenceBody(body).ok && planRepair(['```widget',body,'```','','```widget-html',lab,'```'].join('\n'),new Set()).length===0)
if (native.ok) {
  const pinRows = a.content.split('| PDIP-28 脚号 |')[1]?.split('\n\n')[0] ?? ''
  const pairs = [...pinRows.matchAll(/^\| (.+?) \| ([\d ]+) \|$/gm)].flatMap(([,names,numbers])=>{
    const labels = names!.split(' ')
    return numbers!.split(' ').map((n,i)=>[Number(n),labels[i]] as const)
  })
  const pins = new Map(pairs)
  t('技能里的每个信号与插件的顶视图对应，覆盖 28 个独立脚号',
    pairs.length===28 && pins.size===28 && native.spec.pins.every(p=>pins.get(p.n)===p.name.replace(/^ADD /,'')))
} else t('混合示例使用可验证的引脚数据',false)

const examples = [...a.content.matchAll(/^```(?:json|widget)\n([\s\S]*?)\n```$/gm)]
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
for (const type of ['graph','prims','program','flow','pinout','binary-search','hanoi','damping','sine','plot','math','circuit','card']) {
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

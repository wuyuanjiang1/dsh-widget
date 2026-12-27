import { FigureExport } from './figure-export.tsx'
import { CardHeader, Icon } from './card-ui.tsx'
import React, { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react'
import type { GraphSpec, Topic } from '../shared/graph.ts'
import { mindMapCss } from './mind-map-css.ts'
import { useSelection } from './use-selection.ts'
import { focusPath } from './mind-focus.ts'

const colors = ['#2563eb', '#089477', '#8b5acc', '#db7125', '#cf4877', '#1285ac']
const label = (topic: Topic) => topic.label?.trim() || topic.id

// 分支按原顺序分成两列。折叠时仍按完整子树分配，避免节点跳到另一侧。
function splitBranches(branches: Topic[]) {
  const weight = (node: Topic): number => Math.max(1, node.children.reduce((n, c) => n + weight(c), 0))
  const sizes = branches.map(weight)
  const total = sizes.reduce((a, b) => a + b, 0)
  let split = 0, sum = 0, best = Infinity
  for (let i = 1; i < sizes.length; i++) {
    sum += sizes[i - 1]!
    const diff = Math.abs(total - 2 * sum)
    if (diff < best) { split = i; best = diff }
  }
  return split
}

// 文本换行交给浏览器。连线只读取排版后的边界，绝对定位的 SVG 不参与尺寸计算。
function connect(stage: HTMLElement) {
  const area = stage.getBoundingClientRect()
  const stacked = stage.ownerDocument.defaultView!.getComputedStyle(stage).getPropertyValue('--stacked').trim() === '1'
  const boxes = new Map<string, DOMRect>()
  for (const el of stage.querySelectorAll<HTMLElement>('[data-topic]')) {
    boxes.set(el.dataset.topic!, (el.closest('.wtm-row') ?? el).getBoundingClientRect())
  }
  for (const line of stage.querySelectorAll<SVGPathElement>('path[data-from]')) {
    const a = boxes.get(line.dataset.from!)!
    const b = boxes.get(line.dataset.to!)!
    const left = !stacked && line.dataset.side === 'left'
    const direction = left ? -1 : 1
    const x = (left ? a.left : a.right) - area.left
    const y = a.top + a.height / 2 - area.top
    const u = (left ? b.right : b.left) - area.left
    const v = b.top + b.height / 2 - area.top
    const depth = Number(line.dataset.depth)
    if (depth > 2 || (stacked && depth === 1)) {
      const start = u - direction * 12
      const top = a.bottom - area.top
      line.setAttribute('d', `M${start} ${top} V${v-7} Q${start} ${v} ${u} ${v}`)
    } else {
      const mid = (x + u) / 2
      line.setAttribute('d', `M${x} ${y} C${mid} ${y} ${mid} ${v} ${u} ${v}`)
    }
  }
}

export function MindMap({ root, spec }: { root: Topic; spec: GraphSpec }) {
  const stage = useRef<HTMLDivElement>(null)
  const branches = root.children
  const split = splitBranches(branches)
  const overview = branches.filter(b => b.children.length).map(n => n.id)
  const [closed, setClosed] = useSelection<string[]>('closed', () => (
    spec.nodes.length > 25 ? overview : branches.flatMap(n => n.children.filter(c => c.children.length).map(c => c.id))
  ))
  const [guide, setGuide] = useSelection<{ step: number; closed: string[] } | null>('guide', null)
  const current = guide && branches[guide.step]
  const [focus, setFocus] = useSelection<string | null>('focus', null)
  const chain = focusPath(root, focus, guide ? guide.closed : closed, guide?.step)
  const selected = chain.at(-1)
  const present = (step: number) => setGuide({ step, closed: [] })
  const guideButton = useRef<HTMLButtonElement>(null)
  const step = guide?.step ?? 0
  const lines: React.ReactNode[] = []

  useLayoutEffect(() => {
    const el = stage.current!
    const update = () => connect(el)
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(el)
    for (const node of el.querySelectorAll('[data-topic]')) observer.observe(node)
    return () => observer.disconnect()
  }, [root, closed, guide])

  // Never leave an invisible focus behind after collapsing an ancestor or switching guide branch.
  useEffect(() => {
    if (focus !== null && !selected) setFocus(null)
  }, [focus, selected])

  function navigate(e: React.KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === 'Escape' && selected) {
      setFocus(null)
      e.preventDefault()
      e.stopPropagation()
      return
    }
    if (!guide) return
    if (e.key === 'Escape') setGuide(null)
    else if (e.key === 'ArrowLeft' && step > 0) present(step - 1)
    else if (e.key === 'ArrowRight' && step < branches.length - 1) present(step + 1)
    else return
    e.preventDefault()
    e.stopPropagation()
    guideButton.current?.focus({ preventScroll: true })
  }

  const text = (n: Topic) => <span>{label(n)}{n.sub && <small>{n.sub}</small>}</span>
  function branch(n: Topic, parent: Topic, index: number, depth: number): React.ReactNode {
    const side = index < split ? 'left' : 'right'
    const color = colors[index % colors.length]!
    const focused = current === branches[index]
    const selectNode = () => {
      if (guide && !focused) present(index)
      setFocus(focus === n.id ? null : n.id)
    }
    const open = guide ? focused && !guide.closed.includes(n.id) : !closed.includes(n.id)
    const toggle = () => {
      if (guide && !focused) { present(index); return }
      const next = new Set(guide ? guide.closed : closed)
      if (open) next.add(n.id)
      else next.delete(n.id)
      if (guide) setGuide({ step, closed: [...next] })
      else setClosed([...next])
    }
    lines.push(<path key={n.id} data-from={parent.id} data-to={n.id} data-side={side}
      data-depth={depth} stroke={color} strokeWidth={depth === 1 ? 2.4 : 1.5}
      opacity={current && !focused ? .25 : depth === 1 ? .82 : .55}/>)
    const expandable = n.children.length > 0
    return <div key={n.id} className={depth === 1 ? 'wtm-branch' : 'wtm-detail'}
      style={{'--branch':color} as CSSProperties} data-focus={current ? focused : undefined}>
      {expandable ? <div className="wtm-row">
        <button type="button" className="wtm-node" data-topic={n.id} aria-expanded={open}
          data-selected={selected?.id === n.id || undefined} onClick={toggle}>{text(n)}
          <span className="wtm-count" aria-hidden="true">{open ? '−' : '+' + n.children.length}</span>
        </button>
        <button type="button" className="wtm-pick" aria-pressed={selected?.id === n.id}
          aria-label={(selected?.id === n.id ? '取消选择 ' : '选中 ') + label(n)}
          title={selected?.id === n.id ? '取消选择' : '选中该节点供追问'} onClick={selectNode}>
          <Icon name="target"/>
        </button>
      </div>
        : <button type="button" className="wtm-node" data-topic={n.id} aria-pressed={selected?.id === n.id}
          data-selected={selected?.id === n.id || undefined}
          title={selected?.id === n.id ? '再次点击取消选择' : '点击选中该节点供追问'}
          onClick={selectNode}>{text(n)}</button>}
      {expandable && open && <div className="wtm-children" style={depth >= 5 ? {paddingInline:0} : undefined}>
        {n.children.map(child => branch(child, n, index, depth + 1))}
      </div>}
    </div>
  }
  const items = branches.map((n, i) => branch(n, root, i, 1))
  const title = spec.title && spec.title !== label(root) ? spec.title : '思维导图'
  return <section className="wt-root wtm" aria-label={title} onKeyDown={navigate}>
    <style>{mindMapCss}</style>
    <CardHeader icon="map" title={title}>
      {guide && <>
        <button className="wt-quiet" type="button" aria-label="上一分支" disabled={!step} onClick={() => present(step-1)}><Icon name="prev"/></button>
        <span aria-live="polite">{step + 1} / {branches.length} · {label(current!)}</span>
        <button className="wt-quiet" type="button" aria-label="下一分支" disabled={step === branches.length-1} onClick={() => present(step+1)}><Icon name="next"/></button>
      </>}
      {!guide && overview.length > 0 && <button className="wt-quiet" type="button" onClick={() => setClosed(closed.length ? [] : [...overview])}>
        {closed.length ? '全部展开' : '收起分支'}</button>}
      {branches.length > 1 && <button className="wt-btn" ref={guideButton} type="button"
        title={guide ? '左右方向键切换，Esc 结束' : '按顺序聚焦每个一级分支'}
        onClick={() => guide ? setGuide(null) : present(0)}>{guide ? '结束讲解' : '逐支讲解'}</button>}
      <FigureExport/>
    </CardHeader>
    {selected && <div className="wtm-focus" role="status">
      <span className="wtm-focus-path" title={chain.map(n => label(n)).join(' › ')}>{chain.map((n, i) =>
        <React.Fragment key={n.id}>{i > 0 && <span className="wtm-sep" aria-hidden="true"> › </span>}{label(n)}</React.Fragment>)}</span>
      <button className="wt-quiet" type="button" aria-label="取消节点选择" onClick={() => setFocus(null)}>取消选择</button>
    </div>}
    <div className="wtm-stage" ref={stage} data-single={branches.length < 2}>
      <svg className="wtm-lines" aria-hidden="true" fill="none">{lines}</svg>
      <div className="wtm-root" data-topic={root.id}>{text(root)}</div>
      <div className="wtm-side wtm-left">{items.slice(0,split)}</div>
      <div className="wtm-side wtm-right">{items.slice(split)}</div>
    </div>
    {spec.note && <div className="wtm-note">{spec.note}</div>}
  </section>
}

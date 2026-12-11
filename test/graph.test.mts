import { validateGraph, layoutGraph, compileGraph } from '../src/shared/graph.ts'
import { validatePrims } from '../src/shared/prims.ts'
let pass = 0, fail = 0
const t = (name: string, ok: boolean, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${name}${detail ? '  ' + detail : ''}`) }

// 半加器（layered, 门语义）
const half = { type:'graph', title:'半加器', layout:{kind:'layered'}, nodes:[{id:'A',shape:'pill',label:'A'},{id:'B',shape:'pill',label:'B'},{id:'x1',gate:'xor',label:'S'},{id:'a1',gate:'and',label:'C'},{id:'S',shape:'pill',label:'S'},{id:'C',shape:'pill',label:'C'}], edges:[{from:'A',to:'x1',slot:0},{from:'B',to:'x1',slot:1},{from:'A',to:'a1',slot:0},{from:'B',to:'a1',slot:1},{from:'x1',to:'S'},{from:'a1',to:'C'}] }
const r = validateGraph(half); t('半加器 validate', r.ok, r.ok?'':r.error)
if (r.ok) { const L = layoutGraph(r.spec); const col = (id:string) => L.placed.find(p=>p.id===id)!.x; t('半加器 3 列：A/B < x1/a1 < S/C', col('A') === col('B') && col('x1') === col('a1') && col('x1') > col('A') && col('S') > col('x1'), `A@${col('A')} x1@${col('x1')} S@${col('S')}`)
  const c = compileGraph(r.spec); const vp = validatePrims(c.prims); t('编译产物通过 prims 校验', vp.ok, vp.ok ? `${c.prims.length} top-level prims, ${c.width}×${c.height}` : vp.error) }

// 思维导图（tree）
const mind = { type:'graph', title:'思维导图', layout:{kind:'tree',dir:'LR'}, nodes:[{id:'root',shape:'round',label:'中心主题',fill:'primary',color:'primary'},{id:'a',shape:'round',label:'分支 A'},{id:'b',shape:'round',label:'分支 B'},{id:'a1',shape:'text',label:'A1'},{id:'a2',shape:'text',label:'A2'},{id:'b1',shape:'text',label:'B1'}], edges:[{from:'root',to:'a'},{from:'root',to:'b'},{from:'a',to:'a1'},{from:'a',to:'a2'},{from:'b',to:'b1'}] }
const r2 = validateGraph(mind); t('思维导图 validate', r2.ok, r2.ok?'':r2.error)
if (r2.ok) { const L = layoutGraph(r2.spec); const P = (id:string)=>L.placed.find(p=>p.id===id)!; t('tree: 子节点在父右侧', P('a').x > P('root').x && P('a1').x > P('a').x && P('a1').y !== P('a2').y, `root@${P('root').x},${P('root').y} a@${P('a').x},${P('a').y} a1@${P('a1').x},${P('a1').y} a2@${P('a2').x},${P('a2').y}`); t('编译产物通过 prims 校验', validatePrims(compileGraph(r2.spec).prims).ok) }
// radial
const r3 = validateGraph({ ...mind, layout:{kind:'radial'} }); if (r3.ok) { const L = layoutGraph(r3.spec); const P = (id:string)=>L.placed.find(p=>p.id===id)!; const cx = P('root').x + P('root').w/2, cy = P('root').y + P('root').h/2; const dist = (id:string) => Math.hypot(P(id).x + P(id).w/2 - cx, P(id).y + P(id).h/2 - cy); t('radial: a/b 等距，a1 更远', Math.abs(dist('a') - dist('b')) < 1 && dist('a1') > dist('a'), `a=${dist('a').toFixed(0)} b=${dist('b').toFixed(0)} a1=${dist('a1').toFixed(0)}`) }

// 波面图（manual + custom shape）
const wave = { type:'graph', title:'球面波 vs 平面波', layout:{kind:'manual'}, nodes:[{id:'c',x:120,y:120,shape:{custom:'M0,0 A20,20 0 1 1 0.1,0 Z',w:40,h:40},label:'',color:'primary'},{id:'src',x:135,y:135,w:10,h:10,shape:'circle',fill:'text',color:'text'}], edges:[] }
const r4 = validateGraph(wave); t('波面图 custom shape validate', r4.ok, r4.ok?'':r4.error)
if (r4.ok) t('custom shape 编译通过', validatePrims(compileGraph(r4.spec).prims).ok)

// custom shape 注入
const r5 = validateGraph({ ...wave, nodes:[{id:'c',x:0,y:0,shape:{custom:'M0,0 L10,10"}<script>',w:10,h:10}}] }); t('拒绝: custom shape 注入', !r5.ok, r5.ok?'ACCEPTED!!':r5.error.slice(0,40))

// 拒绝路径
for (const [name, bad] of [
  ['未知 layout', { ...half, layout:{kind:'force'} }],
  ['edge 指向不存在节点', { ...half, edges:[{from:'A',to:'zz'}] }],
  ['自连', { ...half, edges:[{from:'A',to:'A'}] }],
  ['and 门只 1 输入', { ...half, edges:[{from:'A',to:'x1',slot:0},{from:'B',to:'x1',slot:1},{from:'A',to:'a1',slot:0},{from:'x1',to:'S'},{from:'a1',to:'C'}] }],
  ['环路', { ...half, edges:[{from:'x1',to:'a1',slot:0},{from:'a1',to:'x1',slot:0},{from:'B',to:'x1',slot:1},{from:'A',to:'a1',slot:1},{from:'x1',to:'S'},{from:'a1',to:'C'}] }],
  ['manual 缺坐标', { ...wave, nodes:[{id:'c',shape:'circle'}] }],
  ['未知 shape', { ...half, nodes:[{id:'A',shape:'script'}] }],
  ['edge 未知字段 href', { ...half, edges:[{from:'A',to:'x1',href:'javascript:x'}] }],
  ['节点 id 重复', { ...half, nodes:[...half.nodes,{id:'A',shape:'pill'}] }],
] as [string, unknown][]) { const rr = validateGraph(bad); t(`拒绝: ${name}`, !rr.ok, rr.ok ? 'ACCEPTED!!' : rr.error.slice(0, 40)) }
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)

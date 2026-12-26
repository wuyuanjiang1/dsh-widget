import { parseFirstJson } from './loose-json.ts'

const shapes = ['box','sphere','cylinder','cone','torus','icosahedron'] as const
type Vec3 = [number,number,number]
type Part = {shape:typeof shapes[number]; position?:Vec3; rotation?:Vec3; size?:number|Vec3; color?:string; label?:string}
const presets = ['solar','knot','cube-section','octahedron','cube-tetrahedron','square-overlap'] as const
export type SceneSpec = {preset:typeof presets[number]} | {objects:Part[]; links?:[number,number][]; spin?:boolean}
type Result = {ok:true; scene:SceneSpec} | {ok:false; error:string}

const record = (v:unknown): v is Record<string,unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const scalar = (v:unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 10000
const vector = (v:unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(scalar)
const positive = (v:unknown) => scalar(v) && v >= 0.001

/** Only JSON-shaped widget-3d bodies enter this path. Existing HTML is left untouched. */
export function parseScene(body:string): Result | null {
  if (!/^[\s]*[\[{]/.test(body)) return null
  const fail = (error:string):Result => ({ok:false,error})
  if (body.length > 128000) return fail('三维场景超过 128000 字符')
  const parsed = parseFirstJson(body)
  if (!parsed.ok) return fail(parsed.error)
  const spec = parsed.value
  if (!record(spec)) return fail('请用一个 JSON 对象，几何体写在 objects 数组中')
  if ('preset' in spec) {
    const preset = presets.find(name => name === spec.preset)
    if (!preset) return fail('preset 只支持 '+presets.join('、')+'，其他场景使用 objects')
    if (Object.keys(spec).length !== 1) return fail('预设只填写 preset，定制场景使用 objects 或 DSH3D.show')
    return {ok:true,scene:{preset}}
  }
  const {objects,links,spin} = spec
  if (!Array.isArray(objects) || !objects.length || objects.length > 80) return fail('objects 需要 1–80 个几何体')
  const extra = Object.keys(spec).find(k=>!['objects','links','spin'].includes(k))
  if (extra) return fail('未知字段 ' + extra + '，场景可用 objects、links、spin')
  if (spin !== undefined && typeof spin !== 'boolean') return fail('spin 应为 true 或 false')
  for (const [i,item] of objects.entries()) {
    const at = 'objects['+i+']'
    if (!record(item) || !shapes.some(name=>name===item.shape)) return fail(at+'.shape 可用 '+shapes.join('/'))
    const key = Object.keys(item).find(k=>!['shape','position','rotation','size','color','label'].includes(k))
    if (key) return fail(at+' 未知字段 '+key+'，可用 shape、position、rotation、size、color、label')
    for (const name of ['position','rotation']) {
      if (item[name] !== undefined && !vector(item[name])) return fail(at+'.'+name+' 应为三个绝对值不超过 10000 的数')
    }
    const {size,color,label} = item
    if (size !== undefined && !positive(size) && !(vector(size) && size.every(positive))) return fail(at+'.size 应为一个或三个正数，范围 0.001–10000')
    if (color !== undefined && (typeof color !== 'string' || !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color))) return fail(at+'.color 应为 #RGB 或 #RRGGBB')
    if (label !== undefined && (typeof label !== 'string' || label.length>24)) return fail(at+'.label 最多 24 字符')
  }
  if (links !== undefined) {
    if (!Array.isArray(links) || links.length>120) return fail('links 最多 120 条')
    for (const [i,pair] of links.entries()) {
      if (!Array.isArray(pair) || pair.length!==2 || pair[0]===pair[1] || !pair.every(j=>Number.isInteger(j) && j>=0 && j<objects.length))
        return fail('links['+i+'] 需要两个不同的 objects 下标，从 0 开始')
    }
  }
  return {ok:true,scene:spec as SceneSpec}
}

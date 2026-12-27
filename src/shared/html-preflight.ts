/**
 * Parse the HTML and walk JavaScript syntax. No browser, evaluator, DOM emulation
 * or script-derived text in the repair prompt. Unknown paths are left alone.
 */
import { parse, type DefaultTreeAdapterTypes as HTML } from 'parse5'
import { parse as javascript, type AnyNode, type Program, type ForStatement } from 'acorn'

type Script = {source:string; line:number; module:boolean}
type Fn = Extract<AnyNode,{type:'FunctionDeclaration'|'ArrowFunctionExpression'|'FunctionExpression'}>
type Empty = {empty:'null'|'undefined'; line:string}
type Closure = {fn:Fn; scope:Scope}
type Fact = number|string|boolean|{length:number}|{missing:string}|{element:true}|Closure|
  Empty|{nulls:Map<string,Empty>; methods:Map<string,Closure>}|undefined
type Scope = {vars:Map<string,Fact>; outer?:Scope}

function scriptsIn(body:string) {
  const scripts:Script[]=[], ids=new Set<string>()
  let template=false
  const nodes:HTML.Node[]=[parse(body,{sourceCodeLocationInfo:true})]
  while (nodes.length) {
    const node=nodes.pop()!
    if ('childNodes' in node) for (const child of node.childNodes) nodes.push(child)
    if (!('tagName' in node)) continue
    // Inert content may later be cloned into the document. Its scripts are
    // not startup code, and the live set of IDs cannot be proved here.
    if (node.tagName==='template') {template=true;continue}
    const attr=(name:string)=>node.attrs.find(a=>a.name===name)?.value
    const id=attr('id')
    if (id) ids.add(id)
    if (node.tagName!=='script' || attr('src')!==undefined || attr('nomodule')!==undefined) continue
    const type=attr('type')?.trim().toLowerCase()
    if (type && type!=='module' && !/^(?:text|application)\/(?:java|ecma)script$/.test(type)) continue
    const start=node.sourceCodeLocation?.startTag
    if (!start) continue
    const source=node.childNodes.map(c=>'value' in c?c.value:'').join('')
    if (source.trim()) scripts.push({source,line:start.endLine,module:type==='module'})
  }
  return {scripts:scripts.reverse(),ids:template?undefined:ids}
}

const name=(node:AnyNode|null|undefined)=>node?.type==='Identifier'?node.name:undefined
const isFunction=(node:AnyNode):node is Fn=>node.type==='ArrowFunctionExpression' ||
  node.type==='FunctionExpression' || node.type==='FunctionDeclaration'
function children(node:AnyNode):AnyNode[] {
  const out:AnyNode[]=[]
  for (const v of Object.values(node)) {
    if (Array.isArray(v)) {
      for (const item of v) if (item && typeof item.type==='string') out.push(item)
    } else if (v && typeof v.type==='string') out.push(v)
  }
  return out
}

// Do not assume a literal's length if the array escapes, is passed by alias,
// is resized or is written to anywhere, even in a deferred callback.
function unsafeNames(tree:Program) {
  const unsafe=new Set<string>(), writes=new Set<AnyNode>()
  const stack:[AnyNode,AnyNode?][]=[[tree]]
  let dynamicDOM=false, markup=false, idAttribute=false, remaining=30000
  while (stack.length) {
    if (--remaining<0) return null
    const [n,p]=stack.pop()!
    if (n.type==='AssignmentExpression' || n.type==='ForOfStatement' || n.type==='ForInStatement') writes.add(n.left)
    if (n.type==='UpdateExpression' || n.type==='UnaryExpression' && n.operator==='delete') writes.add(n.argument)
    // Creating a node or toggling aria-pressed does not introduce a new ID.
    // If the page actually assigns IDs dynamically we cannot prove absence.
    if (n.type==='MemberExpression') {
      const k=n.computed && n.property.type==='Literal'?n.property.value:name(n.property)
      if (writes.has(n) && (k==='id' || k===undefined)) dynamicDOM=true
      if (k==='setAttribute' && p?.type==='CallExpression') {
        const attr=p.arguments[0]
        if (attr?.type!=='Literal' || attr.value==='id') dynamicDOM=true
      }
      if (k==='innerHTML' || k==='outerHTML' || k==='write' || k==='insertAdjacentHTML') markup=true
    }
    if (n.type==='Literal' && typeof n.value==='string' && /\bid\s*=/i.test(n.value) ||
        n.type==='TemplateElement' && /\bid\s*=/i.test(n.value.raw)) idAttribute=true
    if (n.type==='Identifier') {
      if (n.name==='document' && !(p?.type==='MemberExpression' && p.object===n)) dynamicDOM=true
      if (p?.type==='MemberExpression' && p.object===n) {
        if (writes.has(p) || !p.computed && !/^(?:length|find|findIndex|includes|indexOf|at|slice|join)$/.test(name(p.property)??'')) unsafe.add(n.name)
      } else if (p?.type!=='VariableDeclarator' || p.id!==n) unsafe.add(n.name)
    }
    for (const c of children(n)) stack.push([c,n])
  }
  return {unsafe,writes,dynamicDOM:dynamicDOM || markup && idAttribute}
}

function lookup(scope:Scope|undefined,key:string):Fact {
  for (let s=scope;s;s=s.outer) if (s.vars.has(key)) return s.vars.get(key)
}

const field=(n:AnyNode)=>n.type==='Identifier'?n.name:
  n.type==='Literal' && typeof n.value==='string'?n.value:undefined

function inspect(tree:Program, line:number, ids:Set<string>|undefined) {
  const facts=unsafeNames(tree)
  if (!facts) return
  const {unsafe,dynamicDOM,writes}=facts
  let error:string|undefined, remaining=30000, mutationBudget=60000, generation=0
  const analyzed=new WeakMap<Closure,number>()
  const visitedLoops = new WeakMap<ForStatement, ReturnType<typeof loopBehavior>>()
  const where=(n:AnyNode)=>'围栏第 '+(line+(n.loc?.start.line??1)-1)+' 行'
  // Only retain "uninitialized" while we can account for all writes. In an
  // unknown branch a write is possible, never certain. Forget that fact even
  // if the write is in a helper passed to an opaque synchronous callback.
  function forget(target:AnyNode,s:Scope) {
    if (target.type==='Identifier') {
      for (let scope:Scope|undefined=s;scope;scope=scope.outer) if (scope.vars.has(target.name)) {
        scope.vars.set(target.name,undefined)
        break
      }
    } else if (target.type==='MemberExpression') {
      const object=lookup(s,name(target.object)??'')
      if (typeof object!=='object' || !('nulls' in object)) return
      const key=target.computed && target.property.type!=='Literal'?undefined:field(target.property)
      if (key===undefined) {object.nulls.clear();object.methods.clear()}
      else {object.nulls.delete(key);object.methods.delete(key)}
    } else if (target.type==='ObjectPattern' || target.type==='ArrayPattern' ||
      target.type==='AssignmentPattern' || target.type==='RestElement' || target.type==='Property') {
      for (const part of children(target)) if (--mutationBudget>=0) forget(part,s)
    }
  }
  function uncertain(node:AnyNode|null|undefined,s:Scope) {
    if (!node) return
    const stack:[AnyNode,Scope][]=[[node,s]], seen=new Set<AnyNode>()
    while (stack.length && --mutationBudget>=0) {
      const [n,scope]=stack.pop()!
      if (seen.has(n)) continue
      seen.add(n)
      if (writes.has(n)) forget(n,scope)
      if (n.type==='Identifier') {
        const v=lookup(scope,n.name)
        if (typeof v==='object' && 'fn' in v && analyzed.get(v)!==generation) {
          analyzed.set(v,generation)
          stack.push([v.fn,v.scope])
        }
      }
      if (isFunction(n) || n.type==='BlockStatement') {
        const vars=new Map<string,Fact>()
        if (isFunction(n)) {
          for (const param of n.params) if (param.type==='Identifier') vars.set(param.name,undefined)
        } else for (const st of n.body) {
          if (st.type==='VariableDeclaration') for (const d of st.declarations)
            if (d.id.type==='Identifier') vars.set(d.id.name,undefined)
        }
        const inner={vars,outer:scope}
        if (n.type==='BlockStatement') for (const st of n.body) stack.push([st,inner])
        else stack.push([n.body,inner])
        continue
      }
      if (n.type==='CallExpression') for (const arg of n.arguments) {
        const v=lookup(scope,name(arg)??'')
        if (typeof v==='object' && 'nulls' in v) v.nulls.clear()
      }
      for (const child of children(n)) stack.push([child,scope])
    }
  }
  function visit(n:AnyNode|null|undefined, s:Scope, depth:number):Fact {
    if (!n || error || depth>60 || mutationBudget<0 || --remaining<0) return
    const read=(node?:AnyNode|null)=>visit(node,s,depth+1)
    if (isFunction(n)) return {fn:n,scope:s}
    switch(n.type) {
      case 'Program': case 'BlockStatement': {
        const inner:Scope={vars:new Map(),outer:s}
        for (const st of n.body) if (st.type==='FunctionDeclaration' && st.id)
          inner.vars.set(st.id.name,{fn:st,scope:inner})
        for (const [i,st] of n.body.entries()) {
          if (st.type==='FunctionDeclaration') continue
          const value=visit(st,inner,depth+1)
          if (st.type==='ReturnStatement') return value
          if (exits(st) || remaining<0 || mutationBudget<0 || error) break
          if (st.type==='IfStatement' && (mayExit(st.consequent) || st.alternate && mayExit(st.alternate))) {
            // A failing invariant before any declarations must not hide the
            // entire initialization sequence after it.
            if (!st.alternate && st.consequent.type==='ThrowStatement') continue
            for (const rest of n.body.slice(i+1)) uncertain(rest,inner)
            break
          }
        }
        return
      }
      case 'VariableDeclaration':
        for (const d of n.declarations) {
          const value=read(d.init)
          if (d.id.type!=='Identifier') continue
          const key=d.id.name
          if (!d.init || typeof value==='object' && ('nulls' in value || 'empty' in value)) generation++
          if (n.kind==='let' && !d.init) s.vars.set(key,{empty:'undefined',line:where(d)})
          else if (n.kind==='let' && typeof value==='object' && 'empty' in value) s.vars.set(key,value)
          else s.vars.set(key,n.kind!=='const' || typeof value==='object' && 'length' in value && unsafe.has(key) ? undefined:value)
        }
        return
      case 'Identifier': return lookup(s,n.name)
      case 'Literal':
        if (n.value===null) return {empty:'null',line:where(n)}
        if (typeof n.value==='string' || typeof n.value==='boolean' ||
          typeof n.value==='number' && Number.isSafeInteger(n.value)) return n.value
        return
      case 'ObjectExpression': {
        const nulls=new Map<string,Empty>(),methods=new Map<string,Closure>()
        for (const p of n.properties) {
          if (p.type==='SpreadElement') {read(p.argument);nulls.clear();methods.clear();continue}
          if (p.computed) read(p.key)
          const value=read(p.value), key=p.computed?undefined:field(p.key)
          if (key===undefined) {nulls.clear();methods.clear();continue}
          if (p.kind==='init' && typeof value==='object' && 'fn' in value) methods.set(key,value)
          else methods.delete(key)
          if (p.kind==='init' && typeof value==='object' && 'empty' in value) nulls.set(key,value)
          else nulls.delete(key)
        }
        return nulls.size||methods.size?{nulls,methods}:undefined
      }
      case 'ArrayExpression':
        for (const item of n.elements) read(item)
        return n.elements.every(item=>item && item.type!=='SpreadElement')?{length:n.elements.length}:undefined
      case 'UnaryExpression': {
        const a=read(n.argument)
        return n.operator==='-' && typeof a==='number'?-a:undefined
      }
      case 'BinaryExpression': {
        const a=read(n.left), b=read(n.right)
        if (n.operator==='+' && typeof a==='string' && typeof b==='string' && a.length+b.length<=128) return a+b
        if (typeof a==='number' && typeof b==='number') {
          const v=n.operator==='+' ? a+b : n.operator==='-' ? a-b : n.operator==='*' ? a*b : NaN
          if (Number.isSafeInteger(v)) return v
          if (n.operator==='<') return a<b
          if (n.operator==='>') return a>b
          if (n.operator==='<=') return a<=b
          if (n.operator==='>=') return a>=b
        }
        if (a!==undefined && b!==undefined && typeof a!=='object' && typeof b!=='object') {
          if (n.operator==='===') return a===b
          if (n.operator==='!==') return a!==b
        }
        return
      }
      case 'ForOfStatement': {
        const items=read(n.right)
        if (typeof items==='object' && 'empty' in items)
          error=where(n)+'遍历的值仍为 '+items.empty+'（'+items.line+'）。先初始化集合再遍历，检查初始化函数的调用顺序。'
        uncertain(n,s)
        return
      }
      case 'ChainExpression': case 'TryStatement': case 'SwitchStatement':
      case 'WhileStatement': case 'DoWhileStatement': case 'ForInStatement':
      case 'ClassDeclaration': case 'ClassExpression': uncertain(n,s);return
      case 'LogicalExpression': read(n.left);uncertain(n.right,s);return
      case 'AssignmentExpression': {
        read(n.left)
        if (['&&=','||=','??='].includes(n.operator)) uncertain(n.right,s)
        else read(n.right)
        forget(n.left,s)
        return
      }
      case 'IfStatement': case 'ConditionalExpression': {
        const condition=read(n.test)
        if (typeof condition==='boolean') return read(condition?n.consequent:n.alternate)
        uncertain(n.consequent,s)
        uncertain(n.alternate,s)
        return
      }
      case 'MemberExpression': {
        const ref=read(n.object)
        if (!ref || typeof ref!=='object' || n.optional) return
        if ('missing' in ref) {error=ref.missing+'属性访问在'+where(n)+'。';return}
        if ('empty' in ref) {
          error=where(n)+'在值仍为 '+ref.empty+' 时读取了属性或调用方法（'+ref.line+'）。先初始化，未采样的读数显示占位符，按当前阶段再计算。'
          return
        }
        if ('nulls' in ref) {
          const key=n.computed?read(n.property):name(n.property)
          return typeof key==='string'?ref.nulls.get(key):undefined
        }
        if (!('length' in ref)) return
        if (!n.computed) return name(n.property)==='length'?ref.length:undefined
        const i=read(n.property)
        if (typeof i==='number' && (i<0 || i>=ref.length))
          return {missing:where(n)+'的数组下标 '+i+' 越界（长度 '+ref.length+'），取到 undefined 后读取了属性。'}
        return
      }
      case 'ForStatement': {
        const loop=countedLoop(n,read)
        if (!loop) {uncertain(n,s);return}
        let behavior=visitedLoops.get(n)
        if (!behavior) {
          behavior=loopBehavior(n.body,loop.key,writes)
          visitedLoops.set(n,behavior)
        }
        if (behavior.modified) {uncertain(n,s);return}
        // Only sample the boundaries. A million iterations costs two visits.
        for (const i of new Set([loop.first,loop.last])) {
          visit(n.body,{vars:new Map([[loop.key,i]]),outer:s},depth+1)
          if (behavior.canExit) break
        }
        return
      }
      case 'CallExpression': {
        const callee=read(n.callee)
        const args=n.arguments.map(read)
        if (n.callee.type==='MemberExpression') {
          const obj=lookup(s,name(n.callee.object)??'')
          if (typeof obj==='object' && 'nulls' in obj) {
            // Method calls can mutate both 'this' and closed-over bindings.
            obj.nulls.clear()
            const prop=n.callee.property
            const method=n.callee.computed && prop.type!=='Literal'?undefined:field(prop)
            for (const [key,v] of obj.methods) if (method===undefined || key===method) uncertain(v.fn,v.scope)
          }
        }
        if (ids && !dynamicDOM && n.callee.type==='MemberExpression' &&
          !n.callee.computed && typeof args[0]==='string') {
          const parent=lookup(s,name(n.callee.object)??'')
          const root=name(n.callee.object)==='document' || typeof parent==='object' && 'element' in parent
          const method=name(n.callee.property)
          const id=method==='getElementById'?args[0]:method==='querySelector' && /^#[a-zA-Z_][\w-]*$/.test(args[0])?args[0].slice(1):''
          if (root && id) return ids.has(id)?{element:true}:
            {missing:where(n)+'按 ID 查找的元素不存在。请核对标记和选择器是否一致。'}
        }
        if (!callee || typeof callee!=='object' || !('fn' in callee) || n.arguments.some(a=>a.type==='SpreadElement')) {
          for (const arg of args) if (typeof arg==='object') {
            if ('nulls' in arg) arg.nulls.clear()
            if ('fn' in arg) uncertain(arg.fn,arg.scope)
          }
          return
        }
        const {fn,scope}=callee
        if (fn.async || fn.generator || fn.params.some(p=>p.type!=='Identifier')) {uncertain(n,s);return}
        const vars=new Map<string,Fact>()
        fn.params.forEach((p,i)=>vars.set(name(p)!,args[i]))
        return visit(fn.body,{vars,outer:scope},depth+1)
      }
      case 'ReturnStatement':return read(n.argument)
      default: for (const child of children(n)) read(child)
    }
  }
  visit(tree,{vars:new Map()},0)
  return error
}

function countedLoop(n:ForStatement, read:(node?:AnyNode|null)=>Fact) {
  const {init,test,update}=n
  if (init?.type!=='VariableDeclaration' || init.declarations.length!==1 ||
    test?.type!=='BinaryExpression' || update?.type!=='UpdateExpression') return
  const first=read(init.declarations[0].init), key=name(init.declarations[0].id), bound=read(test.right)
  if (!key || name(test.left)!==key || name(update.argument)!==key || typeof first!=='number' || typeof bound!=='number') return
  const up=update.operator==='++'
  if (!(up?['<','<=']:['>','>=']).includes(test.operator)) return
  const last=bound+(test.operator.length===2?0:up?-1:1)
  if (!Number.isSafeInteger(last) || (up?last<first:last>first)) return
  return {first,last,key}
}

const exits=(a:AnyNode)=>a.type==='BreakStatement' || a.type==='ReturnStatement' || a.type==='ThrowStatement' || a.type==='ContinueStatement'
const mayExit=(a:AnyNode)=>exits(a) || a.type==='BlockStatement' && a.body.some(exits)
function loopBehavior(body:AnyNode,key:string,writes:Set<AnyNode>) {
  const stack:AnyNode[]=[body]
  let canExit=false, modified=false
  while (stack.length) {
    const a=stack.pop()!
    if (writes.has(a) && name(a)===key) modified=true
    if (isFunction(a)) continue
    if (exits(a)) canExit=true
    for (const c of children(a)) stack.push(c)
  }
  return {modified,canExit}
}

export function checkHtml(body:string,three=false):string|undefined {
  if (body.length>128000 || !/<script\b/i.test(body)) return
  try {
    const {scripts,ids}=scriptsIn(body)
    if (scripts.length>32) return
    const wrapped=three && /\bDSH3D\.show\s*\(/.test(body) && /^\s*<script\s*>[\s\S]*<\/script\s*>\s*$/i.test(body)
    for (const script of scripts) {
      let tree:Program
      try {
        tree=javascript(script.source,{locations:true,ecmaVersion:'latest',sourceType:script.module?'module':'script',
          allowReturnOutsideFunction:wrapped && scripts.length===1})
      } catch(e) {
        const loc=(e as {loc?:{line:number;column:number}})?.loc
        if (e instanceof SyntaxError && loc)
          return '围栏第 '+(script.line+loc.line-1)+' 行，脚本行内第 '+(loc.column+1)+' 列有 JavaScript 语法错误。检查括号、引号和变量声明。'
        continue
      }
      const problem=inspect(tree,script.line,scripts.length===1?ids:undefined)
      if (problem) return problem
    }
  } catch { /* a parser limit or unsupported shape must never abort the user's turn */ }
}

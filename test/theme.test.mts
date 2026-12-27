/**
 * 主题跟随回归：真浏览器里改 DSH 的 CSS 变量，断言卡片颜色跟着变。
 * 需要 webbridge（Chrome 守护进程在 10086）；不在时跳过并返回 0。
 */
import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const dir=join(import.meta.dirname,'rig')
if (!existsSync(join(dir,'dist','rig.js'))) throw Error('请先运行 npm run build:rig')
const server=createServer((req,res)=>{
  const path=req.url ?? ''
  if (path!='/theme.html' && !/^\/dist\/[a-z0-9_-]+\.js$/i.test(path)) {
    res.writeHead(404).end()
    return
  }
  try {
    const body=readFileSync(join(dir,path))
    res.writeHead(200,{'content-type':path.endsWith('.html')?'text/html;charset=utf-8':'text/javascript'})
    res.end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise<void>(ok=>server.listen(8967,'127.0.0.1',ok))

const call = async (a: string, args: object): Promise<any> => {
  const res = await fetch('http://127.0.0.1:10086/command', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: a, args, session: 'theme-test' }),
  })
  const json = await res.json() as { ok: boolean; data?: any }
  if (!json.ok) throw new Error('webbridge 不可用')
  return json.data
}

try {
  const opened=await call('navigate',{url:'http://127.0.0.1:8967/theme.html',newTab:true,group_title:'主题测试'})
    .then(()=>true,()=>false)
  if (!opened) console.log('跳过：webbridge 未开启，也可在浏览器里直接运行 theme.html')
  else {
    const code='JSON.stringify([document.body.dataset.result,document.querySelector("#report")?.textContent])'
    let result, report
    for(let i=0; i<45 && !result; i++) {
      await new Promise(r=>setTimeout(r,200))
      ;[result,report]=JSON.parse((await call('evaluate',{code})).value)
    }
    if (result!=='pass') throw Error(report ?? '主题测试超时')
    console.log(report)
  }
} finally { server.close() }

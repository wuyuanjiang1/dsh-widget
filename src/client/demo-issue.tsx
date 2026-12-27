import React, { useState } from 'react'

// A sandbox can forge an error. Accept only fixed categories and a bounded
// source line; never take instructions, exception text or stacks from a frame.
const hints={
  SyntaxError:'脚本语法错误，请核对括号、引号和重复声明。',
  ReferenceError:'脚本引用了不可用的变量，请核对拼写、作用域和初始化顺序。',
  TypeError:'脚本访问了不可用的值，请检查数据下标、元素选择器和函数参数。',
  RangeError:'脚本超出可用范围，请检查输入边界和递归终止条件。',
  Error:'演示在运行时中断，请检查初始化和操作后的状态变化。',
}
export function runtimeIssue(event:MessageEvent,frame:HTMLIFrameElement,code:string,doc:string) {
  if (!frame.isConnected || !frame.contentWindow || event.source!==frame.contentWindow || event.origin!=='null' ||
      event.data?.type!=='widget:runtime-error') return
  const {kind,line}=event.data
  if (typeof kind!=='string' || !Object.hasOwn(hints,kind)) return
  const offset=doc.endsWith(code)?doc.slice(0,doc.length-code.length).split('\n').length-1:-1
  const loc=offset>=0 && Number.isSafeInteger(line) && line>offset && line<=offset+code.split('\n').length
    ? '围栏第 '+(line-offset)+' 行，':''
  return loc+kind+'。'+hints[kind as keyof typeof hints]
}

export function DemoIssue({detail,three,preflight,retry,appendToDraft}:{
  detail:string;three:boolean;preflight:boolean;retry:()=>void;appendToDraft?:(text:string)=>boolean
}) {
  const [result,setResult]=useState<'added'|'copy'|null>(null)
  const prompt='请修正这条回复中的 '+(three?'widget-3d':'widget-html')+' 演示。'+detail+
    '保留原有功能和标题，核对首次加载、边界操作和复位，只重发这一张完整的演示。'
  return <details className="wtd-issue">
    <summary>{preflight?'此版预览未通过检查':'此版演示已停止'} · 查看原因和修正选项</summary>
    <div>{detail}</div>
    <div className="wt-row">
      <button type="button" className="wt-btn" disabled={result==='added'}
        onClick={()=>setResult(appendToDraft?.(prompt)?'added':'copy')}>写入修正草稿</button>
      <button type="button" className="wt-quiet" onClick={retry}>{preflight?'仍要预览':'重新运行'}</button>
    </div>
    {result==='added' && <div role="status">已加入输入框，确认后再发送。</div>}
    {result==='copy' && <div role="status">请手动复制到输入框。<div>{prompt}</div></div>}
  </details>
}

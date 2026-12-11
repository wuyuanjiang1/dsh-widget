/**
 * LaTeX 公式渲染：KaTeX + MathML 输出。
 *
 * 为什么用 `output: 'mathml'`：KaTeX 默认输出依赖它自己的 CSS 和 60 个字体文件，
 * 塞进插件会让包体积翻倍，还要处理字体路径。MathML 由浏览器原生排版，
 * **零 CSS、零字体**，颜色直接继承主题（currentColor）。
 *
 * 安全：`trust: false` 禁掉 \href / \htmlClass 这类可注入 HTML 的宏，
 * `maxExpand` / `maxSize` 限制展开规模，`throwOnError: false` 保证坏公式只是显示红色原文。
 */
import { createElement as h, useMemo } from 'react'
import katex from 'katex'

export function MathView({ latex, display = false }: { latex: string; display?: boolean }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, {
        output: 'mathml',
        displayMode: display,
        throwOnError: false,
        trust: false,
        strict: false,
        maxExpand: 400,
        maxSize: 20,
      })
    } catch (error) {
      return null
    }
  }, [latex, display])

  if (html === null) return h('div', { className: 'wt-math-err' }, `公式解析失败：${latex}`)
  return h('div', {
    className: display ? 'wt-math wt-math-block' : 'wt-math',
    // KaTeX 输出的 MathML 不含脚本；trust:false 已禁用危险宏
    dangerouslySetInnerHTML: { __html: html },
  })
}

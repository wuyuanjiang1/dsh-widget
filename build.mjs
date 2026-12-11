/**
 * 两份产物：
 *  lib/index.js   — Host 半（ESM，node），systemPrompt 注入
 *  lib/client.js  — Client 半（CJS，浏览器），走 window.__ModuleLoader__.load 协议
 * React / react-dom 保持 external，由宿主模块表提供，避免双 React。
 */
import { rm, mkdir } from 'node:fs/promises'
import { build } from 'tsdown'

await rm('lib', { recursive: true, force: true })
await mkdir('lib', { recursive: true })

const define = {
  'process.env.NODE_ENV': JSON.stringify('production'),
  'import.meta.env.MODE': JSON.stringify('production'),
  'import.meta.env': JSON.stringify({ MODE: 'production' }),
}

await build({
  name: 'host', entry: { index: 'src/host/index.ts' }, outDir: 'lib', format: ['esm'],
  platform: 'node', target: 'es2024', dts: false, clean: false, sourcemap: false,
  outputOptions: { entryFileNames: '[name].js' },
})

await build({
  name: 'client', entry: { client: 'src/client/index.tsx' }, outDir: 'lib', format: ['cjs'],
  platform: 'browser', dts: false, clean: false, sourcemap: false, minify: true,
  deps: { neverBundle: ['react', 'react/jsx-runtime', 'react-dom/client', '@deepseek-ai/cordis'], alwaysBundle: (id) => !/^react(-dom)?(\/|$)|^@deepseek-ai\/cordis$/.test(id) },
  define,
  outputOptions: {
    entryFileNames: 'client.js', codeSplitting: false,
    banner: `window.__ModuleLoader__.load({ id: "@wuyuan/dsh-widget", factory: (require) => {`,
    footer: 'return module.exports; } });',
    intro: 'var module = { exports: {} }; var exports = module.exports;',
  },
})
console.log('built lib/index.js + lib/client.js')

/**
 * 两份产物：
 *  lib/index.js   — Host 半（ESM，node），systemPrompt 注入
 *  lib/client.js  — Client 半（CJS，浏览器），走 window.__ModuleLoader__.load 协议
 * React / react-dom 保持 external，由宿主模块表提供，避免双 React。
 */
import { rm, mkdir, copyFile, readFile, writeFile } from 'node:fs/promises'
import { build } from 'tsdown'
import { build as bundle } from 'esbuild'

// Ship one offline Three.js runtime as source text. Only a running 3D iframe evaluates it.
const three = await bundle({
  stdin: { contents: `export * from 'three'; export { OrbitControls } from 'three/addons/controls/OrbitControls.js'`, resolveDir: process.cwd() },
  format: 'iife', globalName: 'THREE', platform: 'browser', target: 'es2022',
  bundle: true, minify: true, write: false, legalComments: 'inline',
})
const scene = await bundle({
  entryPoints: ['src/client/scene-runtime.js'], bundle: true, format: 'iife',
  platform: 'browser', target: 'es2022', minify: true, write: false,
})

await rm('lib', { recursive: true, force: true })
await mkdir('lib', { recursive: true })

const define = {
  __WIDGET_THREE__: JSON.stringify(three.outputFiles[0].text),
  __WIDGET_SCENE__: JSON.stringify(scene.outputFiles[0].text),
  'process.env.NODE_ENV': JSON.stringify('production'),
  'import.meta.env.MODE': JSON.stringify('production'),
  'import.meta.env': JSON.stringify({ MODE: 'production' }),
}

await build({
  name: 'host', entry: { index: 'src/host/index.ts' }, outDir: 'lib', format: ['esm'],
  deps: { neverBundle: ['@deepseek-ai/schemastery'] }, platform: 'node', target: 'es2024', dts: false, clean: false, sourcemap: false,
  outputOptions: { entryFileNames: '[name].js' },
})

await build({
  name: 'client', entry: { client: 'src/client/index.tsx' }, outDir: 'lib', format: ['cjs'],
  platform: 'neutral', inputOptions: { platform: 'browser' }, dts: false, clean: false, sourcemap: false, minify: true,
  deps: { neverBundle: ['react', 'react/jsx-runtime', 'react-dom/client', '@deepseek-ai/cordis'], alwaysBundle: (id) => !/^react(-dom)?(\/|$)|^@deepseek-ai\/cordis$/.test(id) },
  define,
  outputOptions: {
    entryFileNames: 'client.js', codeSplitting: false,
    banner: `window.__ModuleLoader__.load({ id: "@wuyuan/dsh-widget", factory: (require) => {`,
    footer: 'return module.exports; } });',
    intro: 'var module = { exports: {} }; var exports = module.exports;',
  },
})
await copyFile('node_modules/three/LICENSE', 'lib/three-LICENSE.txt')
await copyFile('node_modules/katex/LICENSE', 'lib/katex-LICENSE.txt')
const parserLicenses = await Promise.all(['acorn','parse5','entities'].map(async name =>
  name+'\n'+await readFile('node_modules/'+name+'/LICENSE','utf8')))
await writeFile('lib/validation-LICENSE.txt',parserLicenses.join('\n\n'))
console.log('built lib/index.js + lib/client.js')

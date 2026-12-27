import { build } from 'tsdown'
await build({
  name: 'rig', entry: {
    rig: 'test/rig/entry.tsx', layout: 'test/rig/layout.tsx', flow: 'test/rig/flow.tsx',
    'demo-layout': 'test/rig/demo-layout.tsx', branches: 'test/rig/branches.tsx', activity: 'test/rig/activity.tsx',
  }, outDir: 'test/rig/dist',
  format: ['esm'], platform: 'browser', dts: false, sourcemap: false, clean: true,
  deps: { alwaysBundle: ['katex'] },
  define: { 'process.env.NODE_ENV': '"production"' },
  // React 与 react-dom 打进产物，rig 不依赖任何 CDN
  outputOptions: { entryFileNames: '[name].js', codeSplitting: true },
})
console.log('rig built')

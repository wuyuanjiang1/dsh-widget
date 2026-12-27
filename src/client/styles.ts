import { rangeStyles } from './range-styles.ts'
import { cardCss } from './card-styles.ts'

/** 可复用的样式：用宿主 --dsw-* 主题 token，不写死颜色。 */
export const css = `
.wt-title { font-weight: 650; font-size: 15px; margin: 0 0 8px; }
.wt-math { font-size: 1.02em; color: inherit; overflow-x: auto; overflow-y: hidden; }
.wt-math-block { margin: 6px 0 10px; }
.wt-math math { font-size: 1em; }
.wt-math-err { font-size: 12px; color: #b91c1c; }
.wt-formula { margin: 2px 0 6px; display: block; }
.wt-formula svg { display: block; max-width: 100%; }
.wt-sub,.wt-note,.wt-hint { font-size:12.5px; line-height:1.6; color:var(--wt-dim); }
.wt-sub { margin:0 0 10px; }
.wt-note { margin:8px 0 0; }
.wt-hint { margin-inline-start:auto; }
.wt-grid { display: grid; gap: 8px; }
.wt-wrap { position: relative; display: grid; grid-template-columns: auto auto auto; align-items: stretch; margin-top: 12px; min-height: 240px; }
.wt-wires { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
.wt-wires path { fill: none; stroke: var(--dsw-alias-border-l2, #d4d7dc); stroke-width: 2; transition: stroke .15s, stroke-width .15s; stroke-linejoin: round; }
.wt-wires path.hot { stroke: var(--dsw-alias-button-info-fill, #4d6bfe); stroke-width: 3; }
.wt-wires path.q { stroke: var(--dsw-alias-label-primary, #1f2328); }
.wt-wires path.q.lit { stroke: var(--dsw-alias-button-info-fill, #4d6bfe); stroke-width: 3; }
.wt-pins { display: flex; flex-direction: column; justify-content: space-between; padding: 18px 0; z-index: 1; }
.wt-pin { display: flex; align-items: center; gap: 10px; font-size: 14px; margin: 6px 0; font-variant-numeric: tabular-nums; background: none; border: 0; color: inherit; font: inherit; padding: 0; text-align: left; }
.wt-pin.na { cursor: default; }
.wt-pin.tog { cursor: pointer; }
.wt-pin .n { color: var(--dsw-alias-label-secondary, #6b7280); min-width: 28px; }
.wt-pin .v { font-weight: 700; min-width: 12px; transition: color .15s; }
.wt-pin.sel .v, .wt-pin.sel .n { color: var(--dsw-alias-button-info-fill, #4d6bfe); }
.wt-pin .pt { width: 9px; height: 9px; border-radius: 50%; background: var(--dsw-alias-border-l2, #d4d7dc); transition: background .15s; }
.wt-pin.sel .pt { background: var(--dsw-alias-button-info-fill, #4d6bfe); }
.wt-chip { border: 2px solid var(--dsw-alias-label-primary, #1f2328); border-radius: 8px; padding: 14px 20px; display: flex; flex-direction: column; justify-content: space-between; align-items: center; min-width: 170px; z-index: 1; background: var(--dsw-alias-bg-layer-1, #ffffff); }
.wt-chip .nm { font-size: 20px; font-weight: 700; letter-spacing: .5px; }
.wt-chip .st { font-size: 13px; color: var(--dsw-alias-label-secondary, #6b7280); }
.wt-outs { display: flex; flex-direction: column; justify-content: space-around; padding: 24px 0; z-index: 1; }
.wt-out { display: flex; align-items: center; gap: 10px; margin: 10px 0; }
.wt-out .pt { width: 9px; height: 9px; border-radius: 50%; background: var(--dsw-alias-border-l2, #d4d7dc); }
.wt-out .lamp { width: 24px; height: 24px; border-radius: 50%; background: var(--dsw-alias-bg-layer-2, #f3f4f6); transition: background .2s, box-shadow .2s; }
.wt-out.lit .lamp { background: var(--dsw-alias-button-info-fill, #4d6bfe); box-shadow: 0 0 10px color-mix(in srgb, var(--dsw-alias-button-info-fill, #4d6bfe) 70%, transparent); }
.wt-out .nm { font-weight: 700; font-style: italic; }
.wt-chart { --wt-other:light-dark(#087966,#52cbb0); }
.wt-readout,.wt-search-head { display:flex; align-items:center; flex-wrap:wrap; gap:5px 16px; margin:0 0 12px; font-size:13px; color:var(--wt-dim); }
.wt-readout b,.wt-search-head strong { color:var(--wt-ink); font-weight:600; }
/* Allocate readout positions from the card width, never from the current
   digits or from the presence of the second curve on this frame. */
.wt-readout { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); column-gap:10px; align-items:start; }
.wt-readout[data-compare] { grid-template-columns:1fr 1.45fr 1.45fr 1fr; }
.wt-readout > span { min-width:0; }
.wt-readout b { white-space:nowrap; }
.wt-readout[data-long] b { display:block; }
.wt-plot-hint { font-size:12.5px; line-height:1.6; min-height:1lh; color:var(--wt-dim); margin:0 0 6px; }
.wt-plot-hint .wt-link { padding:0; color:var(--wt-accent); font:inherit; }
.wt-pinned-label { font-size:12.5px; color:var(--wt-other); line-height:1.6; margin-bottom:6px }
.wt-chart .wt-slider .vv { width:8ch; }
.wt-damping .wt-slider .vv { width:4.5ch; }
.wt-damping .wt-segments button { font-weight:550; }
@container (max-width:560px) {
  .wt-readout[data-compare] { grid-template-columns:repeat(2,minmax(0,1fr)); grid-template-rows:repeat(2,minmax(1lh,auto)); }
}
@container (max-width:340px) {
  .wt-readout { font-size:12px; }
  .wt-readout :is(.wt-main-value,.wt-other-value)::before { width:10px; margin-right:4px; }
}
@container (max-width:278px) {
  .wt-readout b { display:block; }
  .wt-readout[data-compare] { grid-template-rows:repeat(2,minmax(2lh,auto)); }
  .wt-damping .wt-note,.wt-plot-hint { min-height:2lh; }
}
.wt-damping-controls { display:flex; align-items:center; flex-wrap:wrap; gap:6px 18px; }
.wt-damping-controls .wt-slider { flex:1 1 235px; }
@container (max-width:490px) {
  .wt-damping-controls .wt-segments { width:100%; }
  .wt-hint { margin-inline-start:0; }
}
.wt-link { border:none; color:inherit; background:transparent; font:inherit; font-size:12px; padding:5px 0; cursor:pointer; }
.wt-link:not(:disabled):hover { text-decoration:underline; }
.wt-main-value::before,.wt-other-value::before { content:''; display:inline-block; width:16px; vertical-align:middle; border-top:2px solid var(--wt-main); margin-right:6px; }
.wt-other-value::before { border-top:2px dashed var(--wt-other); }
.wt-plot { display:block; width:100%; cursor:crosshair; touch-action:pan-y; margin:0 auto 12px; }
.wt-plot .curve,.wt-plot .reference { fill:none; stroke:var(--wt-main); stroke-width:2.5; stroke-linejoin:round; }
.wt-plot .reference { stroke:var(--wt-other); stroke-width:2; stroke-dasharray:6 4; }
.wt-plot .grid { stroke:var(--wt-rule); stroke-width:1; stroke-dasharray:3 4; }
.wt-plot .axis { stroke:var(--wt-dim); stroke-width: 1; }
.wt-plot text { fill:var(--wt-dim); font-size:11px; }
.wt-array { display:grid; gap:5px; margin:12px 0; }
.wt-array button { display:grid; gap:3px; background:none; font:inherit; color:inherit; padding:0; border:0; cursor:pointer; }
.wt-array small { color:var(--wt-dim); font-size:11px; }
.wt-array b { font-size:13px; padding:7px 4px; border:1px solid transparent; border-radius:7px; font-weight:550; }
.wt-array [data-state="out"] b,.wt-array [data-state="cut"] b { background:color-mix(in srgb,currentColor 5%,transparent); color:var(--wt-dim); }
.wt-array [data-state="out"] { opacity:.48; }
.wt-array [data-state="cut"] b { text-decoration:line-through; }
.wt-array [data-state="keep"] b { background:color-mix(in srgb,var(--wt-main) 10%,transparent); border-color:color-mix(in srgb,var(--wt-main) 38%,transparent); }
.wt-array [data-state="probe"] b { background:var(--wt-main); color:light-dark(white,#101725); }
.wt-array [data-state="found"] b { background:#087966; color:white; }
.wt-array button:hover b { outline:1px solid var(--wt-main); }
.wt-playback { display:flex; align-items:center; flex-wrap:wrap; gap:10px 16px; margin-top:14px; font-size:13px; }
.wt-playback > :first-child { flex:1 1 300px; }
.wt-playback > :last-child { margin-inline-start:auto; }
.wt-playback strong { display:inline-block; margin-right:10px; font-weight:600; }
.wt-steps { flex-wrap:wrap; }
.wt-tower { display:block; width:100%; max-width:490px; height:auto; margin:0 auto; }
.wt-slider { display:grid; grid-template-columns:minmax(0,auto) minmax(38%,1fr) auto; align-items:center; gap:10px; margin:6px 0; min-height:26px; font-size:13px; }
.wt-slider input { width:100%; min-width:0; margin:0; accent-color:var(--wt-main); cursor:pointer; }
.wt-slider { --control-ink:var(--wt-ink); --control-paper:var(--wt-paper) }
${rangeStyles('.wt-slider input[type=range]')}
.wt-slider .vv { font-weight:550; min-width:4ch; text-align:right; }
.wt-slider:has(select) { grid-template-columns:auto minmax(0,1fr); }
.wt-slider:has(input[type="checkbox"]) { grid-template-columns:auto auto auto; }
.wt-card { border-inline-start:3px solid var(--wt-main); }
.wt-card.success { border-inline-start-color:#2fa36b; }
.wt-card.warning { border-inline-start-color:#e0902a; }
.wt-card.danger { border-inline-start-color:#d5484a; }
.wt-body { white-space: pre-wrap; }
.wt-actions { display: flex; align-items:center; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
.wt-diag { font-size: 12.5px; color: #d5484a; margin: 4px 0 8px; }
.wt-sent { font-size: 12px; color: var(--dsw-alias-label-secondary, #6b7280); }
@container (max-width: 480px) { .wt-wrap { grid-template-columns: 1fr; } .wt-wires { display: none; } }
`
export const primCss = `
.wt-prims { display: block; width: 100%; max-width: 520px; height: auto; margin: 8px auto 0; }
.wt-prims [data-bind] { transition: opacity .15s; }
.wt-bare { display:block; }
.wt-pan { overflow-x:auto; max-width:100%; }
.wt-controls { display:flex; flex-wrap:wrap; gap:6px 20px; margin-top:10px; align-items:center; }
.wt-controls > * { min-width:0; max-width:100%; }
.wt-controls .wt-slider:has(input[type="range"]) { flex:1 1 230px; }
.wt-controls select { font:inherit; min-width:0; color:inherit; background:var(--wt-paper); border:1px solid var(--wt-line); border-radius:7px; padding:5px 8px; }
.wt-btns { display:grid; grid-template-columns:repeat(var(--wt-cols),minmax(0,1fr)); gap:6px; margin:6px 0 2px; }
@container (max-width:420px) {
  .wt-options { width:100%; }
  .wt-btns { grid-template-columns:repeat(var(--wt-narrow-cols),minmax(0,1fr)); }
}
.wt-btns button { min-width:0; padding-inline:6px; }
.wt-ctl-label { font-size:12.5px; color:var(--wt-dim); margin:6px 0 4px; }
`
export const programCss = `
.wt-sandbox { position: absolute; width: 1px; height: 1px; overflow: hidden; left: -9999px; top: 0; }
.wt-program-err { margin-top: 6px; }
.wt-src { font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--dsw-alias-label-secondary, #6b7280); background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.03)); border-radius: 6px; padding: 8px 10px; margin: 6px 0 0; max-height: 180px; overflow: auto; white-space: pre-wrap; }
`
export const cssWithLogic = cardCss + css + primCss + programCss
export const tagCss = `
.wt-warn { font-size: 11px; color: #b45309; margin-top: 6px; opacity: .9; }.wt-tag { display:none; font-size: 10px; color: var(--dsw-alias-label-secondary, #6b7280); opacity: .55; margin-top: 6px; letter-spacing: .02em; }`
export const logicCss = `
.wt-logic { display: block; width: 100%; height: auto; max-width: 100%; margin-top: 8px; }
.wt-logic .wt-wire { fill: none; stroke: var(--dsw-alias-border-l2, #d4d7dc); stroke-width: 2; stroke-linejoin: round; transition: stroke .15s, stroke-width .15s; }
.wt-logic .wt-wire.hot { stroke: var(--dsw-alias-button-info-fill, #4d6bfe); stroke-width: 2.5; }
.wt-logic .wt-node { cursor: default; }
.wt-logic .wt-node[role="button"] { cursor: pointer; }
.wt-logic .wt-node[role="button"]:hover .wt-in { stroke: var(--dsw-alias-button-info-fill, #4d6bfe); }
.wt-logic .wt-in, .wt-logic .wt-out { fill: var(--dsw-alias-bg-layer-1, #ffffff); stroke: var(--dsw-alias-border-l2, #d4d7dc); stroke-width: 2; transition: fill .15s, stroke .15s; }
.wt-logic .wt-in.on, .wt-logic .wt-out.on { fill: var(--dsw-alias-button-info-fill, #4d6bfe); stroke: var(--dsw-alias-button-info-fill, #4d6bfe); }
.wt-logic .wt-in.on + .wt-in-val, .wt-logic .wt-out.on + .wt-in-val { fill: #fff; }
.wt-logic .wt-in-val { font-size: 12px; font-weight: 700; fill: var(--dsw-alias-label-primary, #1f2328); font-family: inherit; }
.wt-logic .wt-lbl { font-size: 12px; fill: var(--dsw-alias-label-secondary, #6b7280); font-family: inherit; }
.wt-logic .wt-out-lbl { fill: var(--dsw-alias-label-primary, #1f2328); font-weight: 600; }
.wt-logic .wt-gate-body { fill: var(--dsw-alias-bg-layer-1, #ffffff); stroke: var(--dsw-alias-label-primary, #1f2328); stroke-width: 2; transition: stroke .15s, fill .15s; }
.wt-logic .wt-gate.on .wt-gate-body { stroke: var(--dsw-alias-button-info-fill, #4d6bfe); fill: color-mix(in srgb, var(--dsw-alias-button-info-fill, #4d6bfe) 8%, var(--dsw-alias-bg-layer-1, #ffffff)); }
.wt-logic .wt-gate-bubble { fill: var(--dsw-alias-bg-layer-1, #ffffff); stroke: var(--dsw-alias-label-primary, #1f2328); stroke-width: 2; }
.wt-logic .wt-gate.on .wt-gate-bubble { stroke: var(--dsw-alias-button-info-fill, #4d6bfe); }
.wt-logic .wt-gate-xor { fill: none; stroke: var(--dsw-alias-label-primary, #1f2328); stroke-width: 2; }
.wt-logic .wt-gate.on .wt-gate-xor { stroke: var(--dsw-alias-button-info-fill, #4d6bfe); }
.wt-logic .wt-gate-lbl { font-size: 10px; font-weight: 700; fill: var(--dsw-alias-label-primary, #1f2328); font-family: inherit; letter-spacing: .04em; }
`


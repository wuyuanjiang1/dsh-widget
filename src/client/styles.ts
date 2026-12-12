/** 可复用的样式：用宿主 --dsw-* 主题 token，不写死颜色。 */
export const css = `
.wt-root { font-family: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif); color: var(--dsw-alias-label-primary, #1f2328); background: var(--dsw-alias-bg-layer-1, #ffffff); border: 1px solid var(--dsw-alias-border-l2, #d4d7dc); border-radius: 16px; padding: 18px 20px; margin: 14px 0; font-size: 14px; line-height: 1.5; }
.wt-title { font-weight: 650; font-size: 15px; margin: 0 0 8px; }
.wt-math { font-size: 1.02em; color: inherit; overflow-x: auto; overflow-y: hidden; }
.wt-math-block { margin: 6px 0 10px; }
.wt-math math { font-size: 1em; }
.wt-math-err { font-size: 12px; color: #b91c1c; }
.wt-formula { margin: 2px 0 6px; display: block; }
.wt-formula svg { display: block; max-width: 100%; }
.wt-sub { font-size: 12.5px; color: var(--dsw-alias-label-secondary, #6b7280); margin: 0 0 10px; }
.wt-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.wt-btn { border: 1px solid var(--dsw-alias-border-l2, #d4d7dc); background: transparent; color: inherit; border-radius: 999px; padding: 6px 14px; font: inherit; font-size: 13px; cursor: pointer; font-variant-numeric: tabular-nums; transition: background .15s, color .15s; }
.wt-btn:hover { border-color: var(--dsw-alias-label-primary, #1f2328); }
.wt-btn[aria-pressed="true"] { background: var(--dsw-alias-label-primary, #1f2328); color: var(--dsw-alias-bg-layer-1, #ffffff); border-color: var(--dsw-alias-label-primary, #1f2328); }
.wt-btn.wt-primary { background: var(--dsw-alias-button-info-fill, #4d6bfe); color: #fff; border-color: var(--dsw-alias-button-info-fill, #4d6bfe); }
.wt-btn.wt-primary:hover { filter: brightness(1.08); }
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
.wt-plot { display: block; width: 100%; max-width: 520px; height: auto; margin: 8px auto 0; }
.wt-plot .curve { fill: none; stroke: var(--dsw-alias-button-info-fill, #4d6bfe); stroke-width: 2.5; stroke-linejoin: round; }
.wt-plot .grid { stroke: var(--dsw-alias-border-l2, #d4d7dc); stroke-width: 1; stroke-dasharray: 3 4; }
.wt-plot .axis { stroke: var(--dsw-alias-label-secondary, #6b7280); stroke-width: 1; }
.wt-plot text { fill: var(--dsw-alias-label-secondary, #6b7280); font-size: 10px; }
.wt-slider { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 10px; margin: 6px 0; font-size: 13px; }
.wt-slider input { width: 100%; accent-color: var(--dsw-alias-button-info-fill, #4d6bfe); }
.wt-slider .vv { font-variant-numeric: tabular-nums; min-width: 40px; text-align: right; }
.wt-card { border-left: 4px solid var(--dsw-alias-button-info-fill, #4d6bfe); padding-left: 12px; }
.wt-card.success { border-color: #2fa36b; } .wt-card.warning { border-color: #e0902a; } .wt-card.danger { border-color: #d5484a; } .wt-card.info { border-color: var(--dsw-alias-button-info-fill, #4d6bfe); }
.wt-body { white-space: pre-wrap; }
.wt-actions { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
.wt-diag { font-size: 12.5px; color: #d5484a; margin: 4px 0 8px; }
.wt-sent { font-size: 12px; color: var(--dsw-alias-label-secondary, #6b7280); }
@media (max-width: 640px) { .wt-wrap { grid-template-columns: 1fr; } .wt-wires { display: none; } }
`
export const primCss = `
.wt-prims { display: block; width: 100%; max-width: 520px; height: auto; margin: 8px auto 0; }
.wt-prims [data-bind] { transition: opacity .15s; }
.wt-bare { display: block; }
.wt-controls { display: flex; flex-wrap: wrap; gap: 6px 20px; margin-top: 10px; min-height: 34px; align-content: flex-start; }
.wt-controls .wt-slider { grid-template-columns: auto minmax(90px, 180px) auto; }
.wt-controls select { font: inherit; font-size: 13px; color: inherit; background: var(--dsw-alias-bg-layer-1, #ffffff); border: 1px solid var(--dsw-alias-border-l2, #d4d7dc); border-radius: 6px; padding: 2px 6px; }
`

export const btnCss = `
.wt-btns { display: grid; gap: 8px; margin: 6px 0 2px; }
.wt-btns button { padding: 9px 10px; border: 1px solid var(--dsw-alias-border-l2, #8885); border-radius: 8px; background: transparent; color: inherit; font: inherit; font-size: 13px; cursor: pointer; transition: background .12s, border-color .12s, color .12s; }
.wt-btns button:hover { background: var(--dsw-alias-bg-layer-2, #8882); }
.wt-btns button[aria-pressed="true"] { background: var(--dsw-alias-button-info-fill, #2563eb); border-color: var(--dsw-alias-button-info-fill, #2563eb); color: #fff; }
.wt-ctl-label { font-size: 12.5px; color: var(--dsw-alias-label-secondary, #6b6a70); margin: 10px 0 4px; }
`
export const programCss = `
.wt-sandbox { position: absolute; width: 1px; height: 1px; overflow: hidden; left: -9999px; top: 0; }
.wt-program-err { margin-top: 6px; }
.wt-src { font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--dsw-alias-label-secondary, #6b7280); background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.03)); border-radius: 6px; padding: 8px 10px; margin: 6px 0 0; max-height: 180px; overflow: auto; white-space: pre-wrap; }
`
export const cssWithLogic = css + primCss + programCss + btnCss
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
.wt-note { font-size: 12.5px; color: var(--dsw-alias-label-secondary, #6b7280); margin-top: 8px; }
`


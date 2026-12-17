export const mindMapCss = `
.wt-root.wtm {
  --paper:var(--dsw-alias-bg-layer-1,#fff);
  --ink:var(--dsw-alias-label-primary,#202124);
  --line:var(--dsw-alias-border-l2,#e2e4e8);
  --muted:var(--dsw-alias-label-secondary,#686c74);
  container-type:inline-size; padding:0; min-width:0; max-width:100%; color:var(--ink);
  border-color:var(--line); background:var(--paper); text-align:start; overflow-wrap:anywhere;
}
.wtm * { box-sizing:border-box; min-width:0 }
.wtm button { font:inherit; cursor:pointer; color:inherit; background:none; border:0; margin:0; white-space:normal }
.wtm button:focus-visible { outline:2px solid var(--dsw-alias-button-info-fill,#4d6bfe); outline-offset:2px }
.wtm-head,.wtm-title,.wtm-tools { display:flex; align-items:center; gap:6px }
.wtm-head { justify-content:space-between; padding:10px 14px; border-bottom:1px solid var(--line); flex-wrap:wrap }
.wtm-title { font-size:14px; font-weight:600; gap:9px }
.wtm-title svg { flex:none; color:var(--muted) }
.wtm-tools { flex-wrap:wrap; color:var(--muted); font-size:12px; gap:4px; font-variant-numeric:tabular-nums }
.wtm-tools button { border-radius:8px; padding:6px 10px; min-height:30px; line-height:18px }
.wtm-tools button:last-child { color:var(--ink); background:color-mix(in srgb,var(--ink) 6%,var(--paper)) }
.wtm-tools button[aria-label] { font-size:22px }
.wtm-tools button:hover:not(:disabled) { background:color-mix(in srgb,var(--ink) 10%,var(--paper)) }
.wtm-tools button:disabled { opacity:.4; cursor:default }
.wtm-note { font-size:12px; color:var(--muted); padding:0 16px 12px }
.wtm-stage {
  --stacked:0; display:grid; grid-template-columns:1fr clamp(94px,16cqw,144px) 1fr;
  position:relative; align-items:center; gap:clamp(24px,5cqw,64px); padding:26px 14px;
}
.wtm-lines { position:absolute; inset:0; width:100%; height:100%; pointer-events:none }
.wtm-root,.wtm-node { position:relative; display:flex; align-items:center; overflow-wrap:anywhere; white-space:pre-line }
.wtm-root { grid-area:1/2; justify-self:center; background:var(--ink); color:var(--paper);
  padding:12px 15px; border-radius:14px; text-align:center; font-weight:650; font-size:16px; text-wrap:balance }
.wtm-side,.wtm-children { display:flex; flex-direction:column }
.wtm-side { gap:24px }
.wtm-left { grid-area:1/1; --flow:row-reverse; --align:flex-end; --text:right }
.wtm-right { grid-area:1/3 }
.wtm-branch { display:flex; align-items:center; gap:clamp(14px,3cqw,36px); flex-direction:var(--flow,row) }
.wtm .wtm-node { text-align:var(--text,left); width:fit-content; max-width:100%; gap:5px; padding:4px 8px;
  font-size:13px; line-height:1.45; flex-direction:var(--flow,row); border-radius:7px; text-wrap:pretty }
.wtm .wtm-branch > .wtm-node {
  background:color-mix(in srgb,var(--branch) 13%,var(--paper)); font-weight:600;
  color:color-mix(in srgb,var(--branch) 57%,var(--ink)); font-size:14px;
  border-radius:10px; padding:8px 10px; text-wrap:balance;
}
.wtm .wtm-branch:has(> .wtm-children) > .wtm-node { max-width:46% }
.wtm .wtm-node:hover:is(button) { background:color-mix(in srgb,var(--branch) 21%,var(--paper)) }
.wtm-count { flex:none; color:color-mix(in srgb,var(--branch) 70%,var(--ink)); font-size:12px; font-weight:500 }
.wtm-node small,.wtm-root small { display:block; font-size:12px; margin-top:3px; font-weight:400 }
.wtm-node small { color:var(--muted) }
.wtm-children { flex:1; gap:5px }
.wtm-detail { display:flex; flex-direction:column; align-items:var(--align,flex-start) }
.wtm-detail > .wtm-children { width:100%; padding-left:18px; gap:2px }
.wtm-left .wtm-detail > .wtm-children { padding:0 18px 0 0 }
.wtm-branch[data-focus=false] > .wtm-node { color:var(--muted); background:color-mix(in srgb,var(--ink) 5%,var(--paper)) }
.wtm-branch[data-focus=true] > .wtm-node { box-shadow:0 0 0 1.5px var(--branch) }
.wtm-stage[data-single=true] { grid-template-columns:auto 1fr }
.wtm-stage[data-single=true]:has(.wtm-right:empty) { display:flex; justify-content:center }
.wtm-stage[data-single=true] .wtm-right:empty {display:none}
.wtm-stage[data-single=true] .wtm-left {display:none}
.wtm-stage[data-single=true] .wtm-root { grid-area:1/1; max-width:35cqw }
.wtm-stage[data-single=true] .wtm-right {grid-area:1/2}
@container (max-width:609px) {
  .wtm-stage { --stacked:1; display:flex; flex-direction:column; align-items:stretch; gap:15px; padding:18px 12px }
  .wtm-stage .wtm-root,.wtm-stage[data-single=true] .wtm-root { align-self:flex-start; max-width:100% }
  .wtm-side { gap:15px; padding-left:22px }
  .wtm-side:empty { display:none }
  .wtm-left { --flow:row; --align:flex-start; --text:left }
  .wtm-left .wtm-detail > .wtm-children { padding:0 0 0 18px }
  .wtm-branch { gap:clamp(14px,6cqw,40px) }
}
@container (max-width:360px) {
  .wtm-head { padding:8px }
  .wtm-tools button { padding:5px 7px }
  .wtm .wtm-branch > .wtm-node { font-size:13px; padding:7px }
  .wtm .wtm-node { padding:4px }
}
`

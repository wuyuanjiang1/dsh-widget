export const mindMapCss = `
.wt-root.wtm {
  --paper:var(--wt-paper);
  --ink:var(--wt-ink);
  --muted:var(--wt-dim);
  --wt-inset:0px;
  text-align:start;
}
.wtm * { box-sizing:border-box; min-width:0 }
.wtm :where(button.wtm-node) { font:inherit; cursor:pointer; color:inherit; background:none; border:0; margin:0; white-space:normal }
.wtm .wt-tools span { font-size:12px; max-width:22ch; overflow:hidden; white-space:nowrap; text-overflow:ellipsis }
.wtm-note { font-size:12px; color:var(--muted); padding:0 16px 12px }
.wtm-stage {
  --stacked:0; display:grid; grid-template-columns:1fr clamp(94px,16cqw,144px) 1fr;
  position:relative; align-items:center; gap:clamp(24px,5cqw,64px); padding:26px 14px;
}
.wtm-lines { position:absolute; inset:0; width:100%; height:100%; pointer-events:none }
.wtm-root,.wtm-node { position:relative; display:flex; align-items:center; overflow-wrap:anywhere; white-space:pre-line }
.wtm-root { grid-area:1/2; justify-self:center; background:var(--ink); color:var(--paper);
  padding:12px 15px; border-radius:10px; text-align:center; font-weight:650; font-size:16px; text-wrap:balance }
.wtm-side,.wtm-children { display:flex; flex-direction:column }
.wtm-side { gap:24px }
.wtm-left { grid-area:1/1; --flow:row-reverse; --align:flex-end; --text:right }
.wtm-right { grid-area:1/3 }
.wtm-branch { display:flex; align-items:center; gap:clamp(14px,3cqw,36px); flex-direction:var(--flow,row) }
.wtm .wtm-node { text-align:var(--text,left); width:fit-content; max-width:100%; gap:5px; padding:4px 8px;
  font-size:13px; line-height:1.45; flex-direction:var(--flow,row); border-radius:7px; text-wrap:pretty }
.wtm .wtm-row { display:flex; align-items:center; gap:4px; flex-direction:var(--flow,row); max-width:100% }
.wtm .wtm-branch > .wtm-node,
.wtm .wtm-branch > .wtm-row .wtm-node {
  background:color-mix(in srgb,var(--branch) 13%,var(--paper)); font-weight:600;
  color:color-mix(in srgb,var(--branch) 57%,var(--ink)); font-size:14px;
  border-radius:8px; padding:8px 10px; text-wrap:balance;
}
.wtm .wtm-branch:has(> .wtm-children) > .wtm-row { max-width:calc(46% + 30px) }
.wtm .wtm-node:hover:is(button) { background:color-mix(in srgb,var(--branch) 21%,var(--paper)) }
.wtm-count { flex:none; color:color-mix(in srgb,var(--branch) 70%,var(--ink)); font-size:12px; font-weight:500 }
.wtm :where(button.wtm-pick) {
  font:inherit; cursor:pointer; flex:none; display:inline-flex; align-items:center; justify-content:center;
  min-width:24px; min-height:24px; padding:3px; border:0; border-radius:50%;
  color:color-mix(in srgb,var(--branch) 65%,var(--ink)); background:transparent;
}
.wtm .wtm-pick:hover { background:color-mix(in srgb,var(--branch) 22%,var(--paper)) }
.wtm .wtm-pick[aria-pressed=true] { background:var(--branch); color:white }
button.wtm-node[aria-pressed] { cursor:pointer }
.wtm .wtm-node[data-selected=true] {
  box-shadow:0 0 0 2px var(--branch); background:color-mix(in srgb,var(--branch) 24%,var(--paper));
}
.wtm-node small,.wtm-root small { display:block; font-size:12px; margin-top:3px; font-weight:400 }
.wtm-node small { color:var(--muted) }
.wtm-children { flex:1; gap:5px }
.wtm-detail { display:flex; flex-direction:column; align-items:var(--align,flex-start) }
.wtm-detail > .wtm-children { width:100%; padding-left:18px; gap:2px }
.wtm-left .wtm-detail > .wtm-children { padding:0 18px 0 0 }
.wtm-branch[data-focus=false] > .wtm-row > .wtm-node { color:var(--muted); background:color-mix(in srgb,var(--ink) 5%,var(--paper)) }
.wtm-branch[data-focus=true] > .wtm-row > .wtm-node { box-shadow:0 0 0 1.5px var(--branch) }
.wtm-focus {
  display:flex; align-items:center; justify-content:space-between; gap:8px;
  margin:0 14px 2px; padding:3px 6px 3px 10px; border-radius:8px;
  background:color-mix(in srgb,var(--ink) 5%,var(--paper)); font-size:12px; line-height:1.5; color:var(--ink);
}
.wtm-focus-path { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.wtm-sep { color:var(--muted) }
.wtm .wtm-focus button {
  font:inherit; font-size:12px; flex:none; cursor:pointer; border:0; border-radius:6px;
  background:none; color:var(--muted); padding:2px 7px; min-height:26px;
}
.wtm .wtm-focus button:hover { background:color-mix(in srgb,var(--ink) 8%,var(--paper)); color:var(--ink) }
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
  .wtm .wtm-branch > .wtm-node,.wtm .wtm-branch > .wtm-row .wtm-node { font-size:13px; padding:7px }
  .wtm .wtm-node { padding:4px }
}
`

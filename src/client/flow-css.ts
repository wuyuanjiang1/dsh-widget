export const flowCss=`
.wt-flow {
  contain:layout;
  --wf-busy:light-dark(#087659,#62d6ac); --wf-warn:light-dark(#a54c08,#ffc686);
  --wf-wire:color-mix(in srgb,var(--wt-dim) 60%,var(--wt-paper));
}
.wt-flow * { box-sizing:border-box }
.wt-flow > .wt-head { flex-wrap:nowrap }
.wt-flow > .wt-head .wt-tools { flex:none }
.wt-selection:has(.wt-flow) .wt-state-readings { height:3lh; overflow:auto; scrollbar-width:thin }
.wt-flow select { color:inherit; font:inherit; font-size:13px; min-width:0; max-width:100%; height:32px;
  margin:0; border:1px solid var(--wt-line); border-radius:7px; padding:0 6px;
  cursor:pointer; background:var(--wt-paper); text-overflow:ellipsis }
.wt-f-stats { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); text-align:center }
.wt-flow[data-mode=queue] .wt-f-stats { grid-template-columns:repeat(4,minmax(0,1fr)) }
.wt-f-stats > div { display:flex; flex-direction:column; justify-content:center; gap:2px; min-width:0 }
.wt-f-stats > div+div { border-inline-start:1px solid var(--wt-rule) }
.wt-f-stats span { font-size:12px; color:var(--wt-dim) }
.wt-f-stats b { font-size:clamp(20px,4cqi,25px); line-height:32px; font-weight:620; white-space:nowrap }
.wt-f-check,.wt-f-caption,.wt-f-readings,.wt-f-filter {
  display:flex; align-items:center; justify-content:space-between; gap:6px;
  font-size:12px; color:var(--wt-dim); line-height:20px; white-space:nowrap }
.wt-f-check { margin:8px 0 12px; padding-bottom:10px; border-bottom:1px solid var(--wt-rule) }
.wt-f-check button { display:flex; margin:0; padding:0; border:0; min-height:24px; font:inherit;
  background:none; cursor:pointer; gap:3px; align-items:center; color:var(--wf-busy) }
.wt-f-check button .wt-icon { width:14px; height:14px }
.wt-f-balance { height:156px; overflow:auto; margin:0 0 12px; padding:10px 12px; font-size:12px;
  line-height:22px; background:var(--wt-wash); border-radius:8px }
.wt-f-check[data-valid=false] button { color:var(--wf-warn) }
.wt-f-check span:last-child { font-weight:600; color:var(--wt-ink) }
.wt-f-controls { display:grid; grid-template-columns:auto 1fr; gap:20px; align-items:center; margin-bottom:10px }
.wt-f-buttons { display:grid; grid-template-columns:90px 64px 72px; gap:6px }
.wt-f-controls .wt-slider { margin:0; grid-template-columns:auto minmax(0,1fr) 4ch }
.wt-f-controls .wt-slider .vv { width:4ch }
.wt-f-filter { justify-content:start; gap:12px }
.wt-f-filter > span { min-width:6ch; text-align:end }
.wt-f-caption { margin:8px 0 5px; white-space:normal }
.wt-f-caption span:last-child { white-space:nowrap }
.wt-f-map { position:relative }
.wt-f-empty { position:absolute; inset:0; display:grid; place-content:center; background:var(--wt-wash);
  border-radius:10px; color:var(--wt-dim); font-size:13px; pointer-events:none }
.wt-f-map:has(.wt-f-empty) .wt-f-scroll { visibility:hidden }
.wt-f-terminal { position:absolute; width:100px; display:flex; justify-content:center; flex-direction:column;
  align-items:center; gap:2px; font-size:12px; line-height:18px; color:var(--wt-dim) }
.wt-f-terminal strong { max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
  font-size:13px; color:var(--wt-ink) }
.wt-f-scroll { position:relative; margin:0 -4px; overflow:auto; padding:4px; max-height:362px; scrollbar-width:thin }
.wt-f-queue { display:grid; gap:8px; grid-template-columns:repeat(auto-fit,minmax(min(100%,124px),1fr)) }
.wt-f-line { position:relative; margin:0 auto }
.wt-f-line > svg { position:absolute; inset:0; max-width:none; display:block; pointer-events:none }
.wt-flow .wt-f-node {
  contain:layout;
  --wf-status:var(--wt-dim); appearance:none; display:flex; flex-direction:column;
  justify-content:space-between; margin:0; min-width:0; padding:9px; border:1px solid var(--wt-line);
  border-radius:10px; background:var(--wt-paper); color:inherit; font:inherit; font-size:13px;
  line-height:19px; text-align:start; white-space:nowrap; cursor:pointer;
}
.wt-flow .wt-f-node[data-current=true] { border-color:var(--wt-ink); box-shadow:0 0 0 1px var(--wt-ink) inset }
.wt-flow .wt-f-node[data-status=busy] { --wf-status:var(--wf-busy) }
.wt-flow .wt-f-node:is([data-status=down],[data-status=held]) {
  --wf-status:var(--wf-warn); background:color-mix(in srgb,var(--wf-warn) 7%,var(--wt-paper))
}
.wt-flow .wt-f-node:not(:disabled):hover { border-color:var(--wt-ink); background:var(--wt-wash) }
.wt-flow .wt-f-node:disabled { visibility:hidden }
.wt-f-node > strong { display:block; width:100%; font-weight:600; text-overflow:ellipsis; overflow:hidden }
.wt-f-node > span { display:flex; width:100%; align-items:center; justify-content:space-between;
  font-size:12px; line-height:18px; color:var(--wt-dim) }
.wt-f-node > span > span:first-child { color:var(--wf-status) }
.wt-f-node .wt-f-track { height:4px; background:var(--wt-rule); border-radius:3px; overflow:hidden }
.wt-f-track span { width:100%; height:100%; transform-origin:left; background:var(--wf-status); border-radius:inherit }
.wt-f-inspector { border-top:1px solid var(--wt-rule); margin-top:10px; padding:10px 0 6px }
.wt-f-choose { display:grid; grid-template-columns:minmax(0,1fr) 88px 72px; gap:6px }
.wt-f-choose button { padding-inline:4px }
.wt-f-readings { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:2px 8px; margin:7px 0 3px }
.wt-f-readings span:first-child { color:var(--wt-ink); font-weight:600 }
.wt-f-journal { border-top:1px solid var(--wt-rule); padding-top:5px; margin-bottom:-6px }
.wt-f-journal > button,.wt-f-more {
  display:flex; align-items:center; gap:5px; width:100%; padding:4px 0; min-height:30px;
  font:inherit; font-size:13px; font-weight:550; white-space:nowrap; border:none;
  color:inherit; background:transparent; cursor:pointer; text-align:start;
}
.wt-f-journal > button span,.wt-f-more span {
  margin-inline-start:auto; font-weight:400; font-size:12px; line-height:20px;
  overflow:hidden; white-space:nowrap; text-overflow:ellipsis; color:var(--wt-dim)
}
.wt-f-events,.wt-f-details { height:150px; overflow:auto; font-size:12px; line-height:22px;
  padding:8px 10px; background:var(--wt-wash); border-radius:8px; margin:4px 0 6px }
.wt-f-details { height:112px }
.wt-f-events > div { display:flex; gap:12px }
.wt-f-events > div span:first-child { flex:none; min-width:10ch; color:var(--wt-dim) }
@container (max-width:550px) {
  .wt-selection:has(.wt-flow) .wt-state-readings { height:5lh }
  .wt-f-controls { grid-template-columns:1fr; gap:10px }
  .wt-f-buttons { grid-template-columns:minmax(80px,1.5fr) 1fr 1fr }
  .wt-f-filter { justify-content:space-between; gap:5px }
  .wt-f-filter .wt-segments { flex:1; flex-wrap:nowrap }
  .wt-f-filter .wt-segments button { padding-inline:4px }
  .wt-f-readings { grid-template-columns:repeat(2,minmax(0,1fr)) }
  .wt-f-stats b:is([data-digits="5"],[data-digits="6"]) { font-size:clamp(13px,3cqi,18px) }
  .wt-f-stats b:is([data-digits="7"],[data-digits="8"]) { font-size:clamp(11px,2.25cqi,15px); letter-spacing:-.4px }
}
@container (max-width:315px) {
  .wt-f-stats span { letter-spacing:-.4px }
  .wt-f-caption { font-size:11.5px }
  .wt-f-check { font-size:11.5px; gap:2px }
  .wt-f-check button { gap:0 }
  .wt-f-choose { grid-template-columns:minmax(0,1fr) 72px 64px; gap:4px }
}
`

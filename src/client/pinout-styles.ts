export const pinCss=`
.wt-package { display:grid; grid-template-columns:minmax(0,1fr); gap:14px; align-items:start }
.wt-pin-board {
  --gap:clamp(40px,16cqw,100px);
  display:grid; grid-template-columns:minmax(0,1fr) var(--gap) minmax(0,1fr); grid-auto-flow:row;
  position:relative; min-width:0; width:100%; max-width:560px; justify-self:center; padding:9px 0;
  max-height:min(70dvh,640px); overflow:auto; overscroll-behavior:auto;
}
.wt-dip {
  position:relative; grid-column:2; margin-block:-9px; min-height:0; width:var(--gap);
   background:#27292d; color:#eeeff1; border-radius:10px;
  display:grid; place-items:center; pointer-events:none; overflow:hidden;
}
.wt-dip::before { content:""; position:absolute; top:0; width:24px; height:12px; border-radius:0 0 20px 20px; background:var(--wt-paper) }
.wt-dip::after { content:""; position:absolute; left:6px; top:18px; width:7px; height:7px; border-radius:50%; background:#dfe1e5 }
.wt-dip span { writing-mode:vertical-rl; letter-spacing:.11em; font-size:13px; font-weight:600; white-space:nowrap; transform:rotate(180deg) }
.wt-pinout .wt-lead {
  display:flex; align-items:center; justify-content:flex-end; gap:5px; min-width:0; min-height:30px;
  appearance:none; border:0; padding:2px 0; cursor:pointer; background:transparent;
  color:var(--wt-ink); font:inherit; line-height:1.25; font-size:13px; font-weight:500;
}
.wt-pinout .wt-lead.left {grid-column:1; text-align:end; border-radius:6px 0 0 6px}
.wt-pinout .wt-lead.right {grid-column:3; text-align:start; flex-direction:row-reverse; border-radius:0 6px 6px 0}
.wt-lead span {min-width:0; overflow-wrap:anywhere}
.wt-pinout .wt-lead b {
  display:grid; place-items:center; min-width:30px; flex:none; font-size:12px; line-height:20px;
  background:var(--wt-wash); color:var(--wt-dim); border:1px solid var(--wt-line);
}
.wt-lead.left b { border-radius:5px 0 0 5px }
.wt-lead.right b { border-radius:0 5px 5px 0 }
.wt-pinout button.wt-lead:focus-visible {outline-offset:-2px}
.wt-pinout .wt-lead:hover {background:var(--wt-wash)}
.wt-pinout .wt-lead[data-lit] {color:var(--wt-accent); background:var(--wt-tint)}
.wt-pinout .wt-lead[data-lit] b {background:var(--wt-main); color:var(--wt-paper); border-color:transparent}
.wt-pinout .wt-lead[aria-pressed=true] {background:var(--wt-action); color:var(--wt-action-text)}
.wt-pinout .wt-lead[aria-pressed=true] b {background:transparent; color:inherit; border-color:transparent}
.wt-pin-panel {display:grid; min-width:0; gap:14px}
.wt-pin-meta {display:flex; align-items:baseline; gap:4px 10px; flex-wrap:wrap; justify-content:space-between; color:var(--wt-dim); font-size:12px}
.wt-pin-meta strong {font-size:16px; font-weight:600; color:var(--wt-ink)}
.wt-pin-filter .wt-btn {border-radius:99px; line-height:18px; font-size:12px; padding:4px 10px; min-height:30px}
.wt-pin-filter .wt-btn[aria-pressed=true],.wt-pin-filter .wt-btn[aria-pressed=true]:hover {background:var(--wt-action);color:var(--wt-action-text); border-color:transparent}
.wt-pin-info {border-top:1px solid var(--wt-rule); padding-top:12px; line-height:1.6}
.wt-pin-info strong {display:block; font-size:15px; margin-bottom:5px}
.wt-pin-info div {font-size:13px; min-height:3lh}
.wt-pin-note {font-size:12px; color:var(--wt-dim)}
.wt-pin-note a {color:inherit; text-underline-offset:3px}
@container (min-width:620px) {
 .wt-package {grid-template-columns:minmax(0,1.1fr) minmax(0,1fr); align-items:center; gap:clamp(20px,5cqw,72px); max-width:1000px; margin-inline:auto}
 .wt-pin-panel {gap:18px}
}
@container (max-width:619px) {
 .wt-pin-panel {display:contents}
 .wt-pin-meta {grid-row:1}
 .wt-pin-filter {grid-row:2}
 .wt-pin-board {grid-row:3; max-height:min(52dvh,456px)}
 .wt-pin-info div {min-height:4lh}
}
`

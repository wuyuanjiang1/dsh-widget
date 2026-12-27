/** Shared by declarative widgets and the host side of sandboxed demos.
 * A selection owns its surface, so its content and follow-up stay in one card. */
export const cardCss = `
.wt-root,.wt-selection,.wtd,.wt-state-history {
  --wt-ink:var(--dsw-alias-label-primary,light-dark(#202837,#e6eaf1));
  --wt-dim:var(--dsw-alias-label-secondary,light-dark(#626c7b,#adb7c7));
  --wt-paper:var(--dsw-alias-bg-layer-1,light-dark(#fff,#20242b));
  --wt-line:var(--dsw-alias-border-l2,light-dark(#dbe0e7,#414956));
  --wt-rule:color-mix(in srgb,var(--wt-line) 68%,var(--wt-paper));
  --wt-wash:color-mix(in srgb,var(--wt-ink) 5%,var(--wt-paper));
  --wt-main:var(--dsw-alias-button-info-fill,light-dark(#355cda,#86a5ff));
  --wt-accent:color-mix(in srgb,var(--wt-main) 77%,var(--wt-ink));
  --wt-tint:color-mix(in srgb,var(--wt-main) 10%,var(--wt-paper));
  --wt-action:light-dark(#101010,#f4f4f5);
  --wt-action-text:light-dark(#fff,#171717);
  --wt-radius:16px;
  --wt-gutter:16px;
  font-family:var(--dsw-font-family,-apple-system,BlinkMacSystemFont,"PingFang SC",system-ui,sans-serif);
  font-variant-numeric:tabular-nums;
  color:var(--wt-ink);
  box-sizing:border-box; overflow-wrap:anywhere; text-align:start;
}
.wt-root,.wt-selection,.wtd {
  container-type:inline-size; width:100%; min-width:0; margin:12px auto;
  border:1px solid var(--wt-line); border-radius:var(--wt-radius);
  background:var(--wt-paper); font-size:14px; line-height:1.5;
}
.wt-root { --wt-inset:var(--wt-gutter); padding:var(--wt-inset) }
.wt-selection > .wt-content > .wt-root { margin:0; border:0; background:transparent }
.wt-head,.wt-heading,.wt-tools,.wt-row,.wt-steps { display:flex; align-items:center; gap:6px }
.wt-head {
  flex-wrap:wrap; justify-content:space-between; gap:4px 12px;
  padding:8px var(--wt-gutter); min-height:48px; box-sizing:border-box;
  border-bottom:1px solid var(--wt-rule);
}
.wt-root > .wt-head {
  margin:calc(-1 * var(--wt-inset)) calc(-1 * var(--wt-inset)) var(--wt-inset);
}
.wt-heading { flex:1 1 auto; min-width:0; font-size:14px; font-weight:600; gap:8px }
.wt-heading span { min-width:0; display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; text-wrap:pretty }
.wt-icon { flex:none; display:block; width:16px; height:16px }
.wt-heading .wt-icon { width:18px; height:18px; color:var(--wt-dim) }
.wt-tools { flex-wrap:wrap; justify-content:flex-end; margin-inline-start:auto; font-size:13px; color:var(--wt-dim); gap:4px }
.wtd-more { position:relative }
.wtd-menu {
  position:absolute; inset-inline-end:0; top:calc(100% + 4px); z-index:5; padding:4px;
  width:152px; border:1px solid var(--wt-line); border-radius:10px; background:var(--wt-paper);
  box-shadow:0 5px 18px #0002;
}
.wtd-menu .wt-quiet { width:100%; justify-content:flex-start; gap:9px; color:var(--wt-ink) }
.wtd-more > button[aria-expanded=true] { background:var(--wt-wash); color:var(--wt-ink) }
.wtd-menu label { display:flex; align-items:center; gap:8px; min-height:32px; padding:4px 8px; cursor:pointer; border-bottom:1px solid var(--wt-line) }
.wtd-menu input { margin:0; accent-color:var(--wt-action) }
.wt-export-error { max-width:28ch; font-size:12px; text-align:end }
.wt-row { flex-wrap:wrap }
.wt-btn,.wt-quiet,.wt-state-bar button,.wt-state-info button,.wt-segments button,.wt-btns button {
  appearance:none; box-sizing:border-box; display:inline-flex; align-items:center; justify-content:center;
  border:1px solid transparent; border-radius:7px; background:transparent; color:inherit;
  font:inherit; font-size:13px; font-weight:500; line-height:18px; text-align:center;
  gap:5px; margin:0; min-height:32px; max-width:100%; padding:5px 10px;
  cursor:pointer; overflow-wrap:anywhere; transition:background-color .13s, color .13s;
}
.wt-btn,.wt-btns button { background:var(--wt-paper); border-color:var(--wt-line); color:var(--wt-ink) }
.wt-quiet,.wt-state-bar button,.wt-state-info button { color:var(--wt-dim); padding-inline:7px }
.wt-tools .wt-quiet { min-width:32px }
:is(.wt-btn,.wt-quiet,.wt-state-bar button,.wt-state-info button,.wt-segments button,.wt-btns button):hover:not(:disabled) {
  background:var(--wt-wash); color:var(--wt-ink);
}
.wt-btn.wt-primary {
  color:var(--wt-action-text); background:var(--wt-action); border-color:transparent; border-radius:999px;
}
.wt-btn.wt-primary:hover:not(:disabled) { color:var(--wt-action-text); background:color-mix(in srgb,var(--wt-action) 85%,var(--wt-paper)) }
:is(.wt-root,.wtd,.wt-selection,.wt-state-history) button:disabled { opacity:.48; cursor:default }
:is(.wt-root,.wtd,.wt-selection,.wt-state-history) :is(button,input,summary,select,[tabindex]):focus-visible {
  outline:2px solid var(--wt-main); outline-offset:2px;
}
.wt-segments {
  display:flex; flex-wrap:wrap; background:var(--wt-wash); padding:3px; gap:2px;
  border-radius:9px; color:var(--wt-dim);
}
.wt-segments button { flex:auto; padding:4px 10px; min-height:28px; border-radius:6px }
:is(.wt-quiet,.wt-btns button,.wt-btn)[aria-pressed=true] { color:var(--wt-accent); background:var(--wt-tint); border-color:transparent }
.wt-segments button[aria-pressed=true],.wt-segments button[aria-pressed=true]:hover {
  background:var(--wt-paper); color:var(--wt-accent); box-shadow:0 1px 3px #0002; font-weight:600;
}
.wt-footer {
  flex:none; border-top:1px solid var(--wt-rule); padding:6px calc(var(--wt-gutter) - 7px);
  border-radius:0 0 var(--wt-radius) var(--wt-radius);
}
.wt-state-bar { display:flex; align-items:center; gap:4px 8px; flex-wrap:wrap; font-size:12px; line-height:1.5; color:var(--wt-dim) }
.wt-state-history { margin-block:10px }
.wt-state-bar button,.wt-state-info button { font-size:12.5px }
.wt-state-toggle[aria-expanded=true] .wt-icon { transform:rotate(180deg) }
.wt-state-bar .wt-state-ask { margin-inline-start:auto; color:var(--wt-accent); font-weight:550 }
.wt-state-bar .wt-state-ask:hover:not(:disabled) { background:var(--wt-tint); color:var(--wt-accent) }
.wt-state-info,.wt-state-notice { font-size:13px; line-height:1.65; padding:10px 12px; border-radius:8px; margin:4px 6px 8px; background:var(--wt-wash) }
.wt-state-info .wt-state-bar { justify-content:space-between; margin-top:4px }
.wt-state-info .wt-baseline { margin-inline-start:auto; color:var(--wt-accent); font-weight:550; background:var(--wt-tint) }
.wt-state-readings[data-reserve] { display:grid; grid-template-columns:minmax(0,1fr) }
.wt-state-readings[data-reserve] > span,.wt-state-readings[data-reserve]::before { grid-area:1/1 }
.wt-state-readings[data-reserve]::before { content:attr(data-reserve); visibility:hidden; user-select:none; pointer-events:none }
.wt-state-info button { min-height:28px; padding:4px 6px }
.wt-state-notice { background:transparent; color:var(--wt-dim); padding:0 2px; font-size:12.5px }
.wt-state-copy { white-space:pre-wrap; user-select:all; padding:8px; border-radius:6px; background:var(--wt-paper) }
@container (min-width:340px) {
  [data-conversation-scroll] :is(.wt-selection,.wtd:not(:popover-open)) .wt-footer > .wt-state-bar { padding-inline-end:32px }
}
@container (max-width:420px) {
  .wt-head { gap:4px 6px; padding:7px 12px }
  .wt-heading { gap:6px }
  .wt-tools { gap:2px }
  .wt-tools button,.wt-steps button,.wt-segments button { padding-inline:7px }
  .wt-state-bar { gap:4px }
}
@media (prefers-reduced-motion:reduce) {
  .wt-btn,.wt-quiet,.wt-state-bar button,.wt-state-info button,.wt-segments button,.wt-btns button { transition:none }
}
`

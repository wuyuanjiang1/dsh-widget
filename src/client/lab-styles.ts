import { rangeStyles } from './range-styles.ts'

// Shared, opt-in defaults in the isolated document. A model can describe the
// experiment in semantic HTML without having to recreate the card chrome.
export const labStyles = `
:where([data-widget-lab]) {
  --control-ink:var(--ink); --control-paper:var(--wtd-paper,light-dark(white,#20242b));
  display:grid; grid-template-columns:minmax(0,1fr); align-content:start;
  gap:16px; padding:clamp(10px,3vw,16px); font-size:14px;
}
:where([data-widget-lab] *) { min-width:0 }
:where([data-widget-lab] [data-row]) {
  display:flex; gap:6px 12px; flex-wrap:wrap; align-items:center; justify-content:space-between;
}
/* A changing explanation and a short state code should keep sharing one row.
   Use the panel's width, including inside a sidebar or a two-column layout. */
:where([data-widget-lab] [data-row]:has(> small[id]:first-child + output:last-child)) {
  display:grid; grid-template-columns:minmax(0,1fr) auto; container:dsh-status / inline-size;
}
@container dsh-status (max-width:480px) {
  :where([data-widget-lab] [data-row] > small[id]:first-child) { min-block-size:2lh }
}
/* Keep a changing code on its own line when its suffix would wrap. Ordinary
   label/value pairs (e.g. the voltage above a slider) stay side by side. */
:where([data-widget-lab] [data-row]:has(> strong:first-child + output[data-value]:last-child, > span:first-child + output[data-widget-label]:not([data-value]):last-child)) {
  container:dsh-heading / inline-size;
}
@container dsh-heading (max-width:420px) {
  :where([data-widget-lab] [data-row] > strong:first-child + output[data-value]:last-child,
         [data-widget-lab] [data-row] > span:first-child + output[data-widget-label]:not([data-value]):last-child) { flex-basis:100% }
}
/* Keep the thumb still when a label grows from 0° to 359° (359°).
   A two-line budget also accommodates units on either side of the row. */
:where([data-widget-lab] [data-row]:has(> label:first-child + output:last-child):has(+ input[type=range])) {
  display:grid; grid-template-columns:minmax(0,1fr) fit-content(48%); container:dsh-slider-label / inline-size;
}
:where([data-widget-lab] [data-row]:has(+ input[type=range]) > label + output) { text-align:end }
@container dsh-slider-label (max-width:360px) {
  :where([data-widget-lab] [data-row] > label:first-child:has(+ output:last-child)) {
    min-block-size:2lh; align-content:center;
  }
}
/* A narrow readout panel can need a fourth line even on a wide screen. */
:where([data-widget-lab] :is(div,section,aside):has(> [data-widget-lines="3"])) {
  container:dsh-explanation / inline-size;
}
[data-widget-lab] [data-widget-lines="3"] { min-block-size:3lh }
@container dsh-explanation (max-width:320px) {
  [data-widget-lab] [data-widget-lines="3"] { min-block-size:4lh }
}
@media (max-width:459px) {
  :where([data-widget-lab] [role=group]:not([data-widget-fixed]):has(> button:nth-child(6):last-child)) > button {
    flex:1 1 27%;
  }
}
:where([data-widget-lab] output) { font-weight:600; color:var(--ink); font-variant-numeric:tabular-nums }
:where([data-widget-lab] output[data-value]) { font-size:clamp(18px,3.5vw,24px); line-height:1.3 }
:where([data-widget-lab] input[type=range]) { width:100%; margin:0 }
/* A grid/flex row with an auto-sized readout must leave the same track
   under the pointer when e.g. 1× changes to 1.75×. */
:where([data-widget-lab] label:first-child + input[type=range] + output:last-child) {
  min-inline-size:7ch; text-align:end;
}
${rangeStyles(':where([data-widget-lab] input[type=range])')}
:where([data-widget-lab] button) { min-height:34px }
/* A row of equally flexible controls should wrap between actions before
   wrapping short button labels into separate characters. */
:where([data-widget-lab] > div:has(> button:first-child + button + button + button + button:last-child)) > button {
  flex-basis:max-content !important;
}
:where([data-widget-lab] button[data-primary]) {
  background:light-dark(#101010,#f4f4f5); color:light-dark(white,#171717);
  border:0; border-radius:999px; font-weight:550; min-height:36px; padding:7px 18px;
}
:where([data-widget-lab] button[data-primary]:hover:not(:disabled)) { background:light-dark(#333,#d7d7d7) }
:where([data-widget-lab] hr) { margin:2px 0; border:0; border-top:1px solid var(--line) }
/* Allow nine em at the 16px floor before adding another column. With less
   space a second digit can push a unit to a new line while a slider moves. */
:where([data-widget-lab] [data-grid]) {
  display:grid; gap:10px; grid-template-columns:repeat(auto-fit,minmax(min(100%,144px),1fr));
  container:dsh-readings / inline-size;
}
/* Keep three or four readings balanced even inside the narrower of two panels.
   Let the cell width determine the font and reserve space for secondary units. */
:where([data-widget-lab] [data-grid]:has(> div:nth-child(3):last-child > output[data-value])) {
  grid-template-columns:repeat(3,minmax(0,1fr));
}
:where([data-widget-lab] [data-grid]:has(> :nth-child(4):last-child)) {
  grid-template-columns:repeat(4,minmax(0,1fr));
}
@container dsh-readings (max-width:610px) {
  :where([data-widget-lab] [data-grid]:has(> :nth-child(4):last-child) > *) { grid-column:span 2 }
}
@container dsh-readings (max-width:270px) {
  :where([data-widget-lab] [data-grid] > *) { grid-column:1/-1 }
}
:where([data-widget-lab] [data-grid] > div:has(> output[data-value])) { container:dsh-value / inline-size }
:where([data-widget-lab] [data-grid] > div > output[data-value]) { font-size:clamp(16px,11cqi,24px) }
@container dsh-value (max-width:185px) {
  [data-widget-lab] [data-grid] output[data-value] + div:not(:has(*)) { min-block-size:2lh }
}
:where([data-widget-lab] small) { color:var(--muted); font-size:12px }
`

/** Only trusted selectors are supplied, never model or user input. */
export const rangeStyles = (selector:string) => `
${selector} {
  appearance:none; box-sizing:border-box; border:0; border-radius:999px; height:24px;
  padding:0 2px; cursor:pointer; background:color-mix(in srgb,var(--control-ink) 7%,var(--control-paper));
}
${selector}::-webkit-slider-thumb {
  appearance:none; width:20px; height:20px; border-radius:50%; background:#fff;
  border:1px solid #0002; box-shadow:0 1px 3px #0002;
}
${selector}::-moz-range-thumb {
  width:18px; height:18px; border-radius:50%; background:#fff; border:1px solid #0002; box-shadow:0 1px 3px #0002;
}
@media (forced-colors:active) { ${selector},${selector}::-webkit-slider-thumb { appearance:auto } }
`

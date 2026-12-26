/** The measured flow must grow with the copy so fitContent can report real overflow. */
export const PASSAGE_CSS = `
.k-passage{background:var(--bg);--room:calc(var(--sc-grid-h) - var(--pad-t) - var(--pad-b))}
.k-passage.illustrated .k-in{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);align-items:center;gap:48px}
.k-passage img{display:block;width:100%;height:var(--room);object-fit:contain}
.passage{flex:none;color:var(--body);font-size:38px;line-height:1.34;overflow-wrap:anywhere}
.passage h1{font-size:1.46em;line-height:1.12;letter-spacing:var(--display-tracking);margin:0;text-wrap:balance}
.passage p{white-space:pre-line;text-wrap:pretty}
.passage strong{color:var(--ink);font-weight:700}
.passage p::before{content:"";display:block;width:1.85em;height:var(--rule-size);margin:0 0 .55em;background:var(--acc)}
.passage h1+p::before{margin-top:.58em}
.passage:only-child{max-width:960px;align-self:center;width:100%;text-align:center;font-size:46px}
.passage:only-child p{text-wrap:balance}
.passage:only-child p::before{margin-inline:auto}
@media (max-aspect-ratio: 6/5){
  .passage{font-size:37px}
  .passage:only-child{font-size:42px}
  .k-passage.illustrated .k-in{display:flex;align-items:stretch;justify-content:flex-start;gap:32px}
  .k-passage img{height:calc(var(--room) * .56);min-height:calc(var(--room) * .34);object-position:center bottom}
}
`;

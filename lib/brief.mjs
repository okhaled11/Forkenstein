import { check } from "./io.mjs";
import { randomBytes } from "node:crypto";
export const esc = (x) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const link = (url, label) =>
  /^https:\/\/github\.com\//.test(url)
    ? `<a rel="noreferrer" href="${esc(url)}">${esc(label)} ↗</a>`
    : esc(label);
const styles = `
*{box-sizing:border-box}body{margin:0;background:#f6f6f0;color:#162f32;font:16px/1.55 "Segoe UI",system-ui,sans-serif;overflow-wrap:anywhere}
main,header{width:min(1120px,92%);margin:auto}header,.row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}
header{padding:22px 0;border-bottom:1px solid #bdcbc6}header strong,.tag,th,small,code,.metric{font:600 12px/1.6 Consolas,monospace;letter-spacing:.055em}
header strong{font-size:15px;letter-spacing:.14em}i{display:inline-block;width:22px;height:22px;vertical-align:middle;background:repeating-linear-gradient(135deg,#007562 0 5px,transparent 5px 8px);margin-right:10px}
h1,h2,h3{line-height:1.14;letter-spacing:-.035em;margin:0}h1{font-size:clamp(32px,5vw,58px);margin:12px 0 32px;max-width:26ch}h2{font-size:27px;margin:34px 0 16px}h3{font-size:21px}p{margin:8px 0;color:#455b5c}small,.tag{color:#506566}main>.tag{margin-top:36px}
section,article,details,.scroll,.metrics{border:1px solid #d6dfdb;border-radius:12px;background:white;padding:22px;margin:12px 0}section{background:#113638;color:white;border:0;padding:clamp(20px,3vw,36px)}section h2{margin:6px 0 12px}section p{color:#d4e7e2;max-width:85ch}section .tag{color:#bbf4b0}
.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:16px}.metric{border-left:3px solid #52aa91;padding-left:14px;text-transform:uppercase}.metric b{font:650 26px/1.3 "Segoe UI",sans-serif;display:block}
.parts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:14px}.parts article{margin:0;border-top:3px solid #007562}.parts h3{margin:8px 0 14px}code,pre{white-space:pre-wrap;overflow-wrap:anywhere}code{color:#006556;font-size:14px}pre{font:14px/1.55 Consolas,monospace;background:#f3f6f5;padding:14px;border-radius:6px;max-height:440px;overflow:auto}
a,.eligible,.verified{color:#006858}a{text-underline-offset:3px}.failed,.rejected{color:#b53424}.claimed,.provisional{color:#945206}.inspected{color:#245ca1}.unknown{color:#626d70}
.scroll{overflow:auto;padding:0}table{border-collapse:collapse;width:100%;text-align:left;white-space:nowrap}th,td{border-bottom:1px solid #dee6e3;padding:14px}th{background:#e7efeb}td{font-size:14px}meter{accent-color:#00876a}summary,button{cursor:pointer;font-weight:600}details{padding:12px 16px}article:target{outline:2px solid #00876a}.evidence{padding:8px 0;border-top:1px solid #e2e9e6}input,select,button{border:1px solid #b7c8c3;border-radius:7px;padding:9px 12px;font:inherit;background:white;color:inherit;max-width:100%}button{font-size:14px;background:#113638;color:white}footer{margin:42px 0;padding:20px 0;border-top:1px solid #bdcbc6;font-size:13px}
@media print{body{background:white;font-size:11pt}main,header{width:100%}button,input,select{display:none}section,section p,section .tag{background:white;color:black}section{border:1px solid}article,section,.metrics{break-inside:avoid}pre,.scroll{max-height:none;overflow:visible}table{white-space:normal}td,th{font-size:9pt;padding:4px}h2{break-after:avoid}}
`;
export function page(id, feature, kind, content, screenshots = false) {
  const nonce = randomBytes(18).toString("base64");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; ${screenshots ? "img-src data:;" : ""} style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'"><title>${esc(feature)} · Forkenstein</title><style>${styles}</style></head>
<body><header><strong><i></i>FORKENSTEIN</strong><small>${esc(id)}</small><button id="print">Print / Save PDF</button></header><main><div class="tag">${kind} &nbsp; / &nbsp; ENGINEERING REPORT</div><h1>${esc(feature)}</h1>${content}
<footer>Forkenstein © 2027 Omar Khaled · MIT · Original projects retain their own licenses.</footer></main>
<script nonce="${nonce}">document.getElementById("print").onclick=()=>window.print();
const f=document.querySelector('#filter'),s=document.querySelector('#status');
function update(){document.querySelectorAll('tbody tr').forEach(r=>{r.hidden=!(r.cells[0].textContent.toLowerCase().includes(f.value.toLowerCase())&&(!s.value||s.value===r.dataset.state))})}
if(f)f.oninput=s.onchange=update;
for(const b of document.querySelectorAll('[data-copy]')) b.onclick=async()=>{try{await navigator.clipboard.writeText(b.previousElementSibling.textContent);b.textContent="Copied"}catch{b.textContent="Select the draft above to copy"}};
</script></body></html>`;
}
export const metrics = (items) =>
  '<div class="metrics">' +
  items
    .map(([k, v]) => `<div class="metric"><b>${esc(v)}</b>${esc(k)}</div>`)
    .join("") +
  "</div>";

export function message(repo, status, url) {
  return (
    "Thanks for maintaining " +
    repo +
    "! I found your work through Forkenstein and " +
    (status === "used" ? "used" : "learned from") +
    " the implementation here.\n" +
    url
  );
}
export function contributions(rows, notes = []) {
  check(Array.isArray(notes), "Expected an array of project notes");
  if (!notes.length) return "";
  const cards = notes.map((n) => {
    const c = rows.find((r) => (r.repo || r.id) === n.source);
    const hit = c?.evidence?.find((h) => h.file === n.file);
    check(
      c &&
        (hit || c.included?.includes(n.file)) &&
        ["used", "learned", "considered"].includes(n.status) &&
        [n.part, n.reason, n.impact, n.target, n.alternative].every(
          (x) => typeof x === "string" && x.trim(),
        ),
      "Supply an inspected source, file, status, part, reason, alternative, target and impact",
    );
    const url = hit?.url || (c.url && c.url + n.file);
    const draft =
      c.repo && n.status !== "considered" && /^[\w.-]+\/[\w.-]+$/.test(c.repo)
        ? `<details><summary>Thank the maintainers</summary><p>Review this draft. Share only where the project welcomes feedback. Nothing is sent automatically.</p><pre>${esc(message(c.repo, n.status, url))}</pre><button data-copy>Copy draft</button> ${link("https://github.com/" + c.repo, "Open repository")}</details>`
        : "";
    return `<article><div class="tag">${esc(n.status.toUpperCase())} · ${esc(n.source)} · ${esc(c.license)}</div><h3>${esc(n.part)}</h3><code>${link(url, n.file)} → ${esc(n.target)}</code><p><b>Why this source</b> · ${esc(n.reason)}</p><p><b>Alternative</b> · ${esc(n.alternative)}</p><p><b>Project impact</b> · ${esc(n.impact)}</p>${draft}</article>`;
  });
  return (
    '<h2>Project decisions</h2><p>Recorded by the project team. These notes do not change test results.</p><div class="parts">' +
    cards.join("") +
    "</div>"
  );
}

export function routingSummary(r, cache, graphs = 0) {
  if (!r) return "";
  return `<article><div class="tag">SMART ROUTING · ${esc(r.level.toUpperCase())}</div><p>${esc(r.reason)} · Planned roles · ${esc(r.roles.join(", "))}</p><p>Search cache · ${esc(cache?.search ?? "unused")} · Pinned source hits · ${esc(cache?.source?.hits ?? 0)} · Analysis hits · ${esc((cache?.analysisHits ?? 0) + graphs)}</p></article>`;
}
export function discoveryPage(id, d, notes) {
  return page(
    id,
    d.feature,
    "SOURCE DISCOVERY",
    `<section><div class="tag">INSPECTION ONLY</div><h2>${esc(d.verdict)}</h2><p>Matches show where to start reading. Confirm behavior and reuse rights before integrating.</p></section>
 ${routingSummary(d.routing, d.cache)}
 ${metrics([
   ["Found", d.found],
   ["Inspected", d.inspected],
   ["Source matches", d.matches.length],
   ["Not inspected", d.scope.uninspected],
 ])}
 ${contributions(d.matches, notes)}
 <h2>Source comparison</h2><p>Ordered by keyword coverage, license evidence and match quality. Missing terms reflect only the sampled files.</p>
 ${d.matches
   .map(
     (
       c,
     ) => `<article><div class="row"><h3>${esc(c.repo)}</h3><small>${link(c.licenseUrl, c.license)} · ${c.licenseEvidence ? "License evidence found" : "Review license"}${c.archived ? " · Archived" : ""}</small></div>
 <p><b>Matched</b> · ${esc(c.matched.join(", "))} &nbsp; <b>Missing</b> · ${esc(c.unmatched.join(", ") || "None")}</p>
 ${c.evidence.map((h) => `<div class="evidence">${link(h.url, h.file + ":" + h.line)} · ${esc(h.matches.join(", "))}<pre>${esc(h.excerpt)}</pre></div>`).join("")}
 ${c.warnings.map((w) => "<p>" + esc(w) + "</p>").join("")}</article>`,
   )
   .join("")}
 <h2>Search limits</h2><p>${d.scope.partial ? "Partial results. " : ""}${esc(d.warnings.join(" "))}</p>
 ${d.excluded.map((x) => "<p>" + esc(x.repo + " · " + x.reason) + "</p>").join("")}
 <details><summary>Queries and sampling budget</summary><pre>${esc(JSON.stringify({ queries: d.queries, scope: d.scope }, null, 2))}</pre></details>`,
  );
}

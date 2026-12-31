import { save, safe } from "./io.mjs";
import { randomBytes } from "node:crypto";
import { badge, genomePanel } from "./dashboard.mjs";
import { explain, contrast } from "./engine.mjs";
const esc = (x) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const md = (x) => esc(x).replace(/[\r\n|]/g, " ");
const section = (title, content) =>
  "<details><summary>" +
  esc(title) +
  "</summary><pre>" +
  esc(JSON.stringify(content, null, 2)) +
  "</pre></details>";
function view(c) {
  return (
    '<article id="c-' +
    esc(c.id) +
    '"><h3>' +
    esc(c.id) +
    " <small>" +
    esc(c.sha?.slice(0, 10) || c.digest.slice(0, 10)) +
    "</small></h3><p>" +
    esc(explain(c)) +
    "</p>" +
    genomePanel(c) +
    c.coverage
      .map(
        (r) =>
          '<div class="evidence"><b>' +
          esc(r.id) +
          '</b> <span class="' +
          esc(r.status) +
          '">' +
          esc(r.status) +
          "</span> " +
          (r.file
            ? '<a href="' +
              esc(
                (c.url || "sources/" + c.id + "/") +
                  r.file +
                  (c.url ? "#L" + r.line : ""),
              ) +
              '">' +
              esc(r.file + ":" + r.line) +
              "</a> " +
              esc(r.excerpt)
            : "") +
          "</div>",
      )
      .join("") +
    section("Acceptance cases and timings", {
      confidence: c.confidence,
      ...c.lab,
    }) +
    section("Files, provenance and integration cost", {
      source: c.url || c.local,
      parts: c.parts,
      license: c.license,
      notices: c.notices,
      dependencies: c.dependencies,
      newDependencies: c.newDependencies,
      bytes: c.bytes,
      entry: c.entry,
      files: c.included,
      digest: c.digest,
    }) +
    "</article>"
  );
}
function verdictIsTie([a, b], priority) {
  return (
    b?.state === "eligible" &&
    a.exactScore === b.exactScore &&
    (priority !== "size" || a.codeBytes === b.codeBytes) &&
    (priority !== "simplicity" ||
      a.newDependencies.length === b.newDependencies.length)
  );
}
export function report(dir, data) {
  const { id, config, rows, discovery, errors, reviews, profile } = data;
  const winner = rows.find((c) => c.state === "eligible");
  const priority = config.priority || "coverage";
  const title =
    winner && verdictIsTie(rows, priority)
      ? "Tied on measured priorities"
      : winner
        ? "Leading candidate · " + (winner.repo || winner.id)
        : config.githubOnly
          ? "No verified GitHub winner"
          : "No verified winner";
  const verdict = "Priority: " + priority + ". " + contrast(rows, priority);
  const reasons = rows.map(
    (c) =>
      md(c.id) +
      " — " +
      md(explain(c)) +
      " · " +
      (c.codeBytes ?? c.bytes) +
      " source bytes · " +
      c.newDependencies.length +
      " new declared dependencies",
  );
  const matrix = [
    "| Candidate | " +
      config.requirements.map((r) => md(r.id)).join(" | ") +
      " |",
    "|---|" + config.requirements.map(() => "---|").join(""),
    ...rows.map(
      (c) =>
        "| " +
        md(c.id) +
        " | " +
        c.coverage
          .map(
            (r) =>
              r.status + (r.file ? " (" + md(r.file) + ":" + r.line + ")" : ""),
          )
          .join(" | ") +
        " |",
    ),
  ].join("\n");
  const output = {
    "badge.svg": badge(winner),
    "tournament.json": discovery.tournament || [],
    "genome.json": Object.fromEntries(rows.map((c) => [c.id, c.genome])),
    "graphs.json": Object.fromEntries(rows.map((c) => [c.id, c.graph])),
    "confidence.json": Object.fromEntries(
      rows.map((c) => [c.id, c.confidence]),
    ),
    "alternatives.json": data.alternatives || [],
    "run.json": data,
    "requirements.json": config,
    "candidates.json": discovery,
    "coverage.json": Object.fromEntries(rows.map((c) => [c.id, c.coverage])),
    "benchmarks.json": Object.fromEntries(rows.map((c) => [c.id, c.lab])),
    "decision.md": [
      "# " + md(config.feature),
      ...rows
        .filter((r) => r.github)
        .map(
          (r) =>
            r.repo +
            " · " +
            r.url +
            (r.entry || r.coverage.find((x) => x.file)?.file || ""),
        ),
      "## " + md(title),
      md(verdict),
      ...reasons,
      matrix,
      "Sources and omissions are recorded in run.json. Agent reviews are advisory.",
      ...reviews.map(
        (r) => "## " + r.role + " • " + r.status + "\n" + esc(r.text),
      ),
    ].join("\n\n"),
    "rejected.md": [
      "# Rejected or provisional",
      ...rows.flatMap((c, i) => (c.state === "eligible" ? [] : [reasons[i]])),
      ...errors.map((e) => md(e.id + " " + e.error)),
    ].join("\n\n"),
    "attribution.md": [
      "# Source provenance",
      ...rows.map(
        (c) =>
          md(
            c.id +
              " — " +
              (c.url || c.local || "assembly") +
              " — " +
              c.license +
              " — " +
              c.notices.join(", "),
          ) +
          "\n" +
          (c.parts || [])
            .map((p) => md(p.source + " → " + p.to + " — " + p.reason))
            .join("\n"),
      ),
    ].join("\n\n"),
  };
  for (const [file, value] of Object.entries(output))
    save(safe(dir, file), value);
  for (const row of rows)
    if (row.supply)
      save(safe(dir, "sbom/" + row.id + ".cdx.json"), row.supply.sbom);
  const columns = config.requirements
    .map(
      (r) =>
        '<th title="' +
        esc(r.label) +
        '">' +
        esc(r.id) +
        (r.required === false ? "" : " *") +
        "</th>",
    )
    .join("");
  const body = rows
    .map(
      (c) =>
        '<tr data-state="' +
        c.state +
        '"><td><a href="#c-' +
        esc(c.id) +
        '">' +
        esc(c.id) +
        '</a></td><td class="' +
        c.state +
        '">' +
        c.state +
        '</td><td><meter min="0" max="100" value="' +
        c.score +
        '"></meter> ' +
        c.score +
        "%</td>" +
        c.coverage
          .map((r) => '<td class="' + r.status + '">' + r.status + "</td>")
          .join("") +
        "<td>" +
        (c.codeBytes ?? c.bytes) +
        "</td><td>" +
        c.newDependencies.length +
        "</td></tr>",
    )
    .join("");
  const nonce = randomBytes(18).toString("base64");
  save(
    safe(dir, "report.html"),
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'"><title>Forkenstein • ${esc(config.feature)}</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;padding:4vw;max-width:1320px;background:#101514;color:#edf4ec;font:16px/1.6 system-ui}header,.row{display:flex;align-items:center;gap:18px;flex-wrap:wrap;justify-content:space-between}header{font:700 15px monospace;letter-spacing:2px;color:#b4fa78;border-bottom:1px solid #394740;padding-bottom:22px}h1{font-size:clamp(32px,5vw,62px);letter-spacing:-.05em;line-height:1.08;max-width:950px;margin:44px 0 24px}h2{letter-spacing:-.035em}h3{font-size:22px;margin:0}small,p,pre{color:#b2c0ba}section,article,details,input,select{border:1px solid #34453d;border-radius:12px;background:#17201e;color:inherit;padding:16px;margin:12px 0}section{border-left:5px solid #b4fa78;padding:22px}section h2,section p{margin:0}.scroll{overflow:auto}table{border-collapse:collapse;width:100%;white-space:nowrap;text-align:left}td,th{padding:14px;border-bottom:1px solid #33433e;font:14px monospace}th{color:#98aca3}a,.verified,.eligible{color:#b4fa78}.failed,.rejected{color:#ff978c}.claimed,.provisional{color:#fac578}.inspected{color:#8cd9ff}.unknown{color:#abbab4}summary{cursor:pointer}details{padding:10px 14px}pre{white-space:pre-wrap;overflow-wrap:anywhere}.evidence{font:14px/2 monospace;overflow-wrap:anywhere}meter{accent-color:#b4fa78}article:target{border-color:#b4fa78}input,select{font:inherit;padding:8px 12px;max-width:100%}
</style><header>⚡ FORKENSTEIN <small>${esc(id)}</small></header>
<h1>${esc(config.feature)}</h1><section><h2>${esc(title)}</h2><p>${esc(verdict)}</p></section>
${data.court?.status === "retested" ? "<section><b>" + esc(data.court.changed ? "Decision changed" : "Decision retained") + "</b> · " + esc(data.court.before || "none") + " → " + esc(data.court.after || "none") + "<p>" + esc(data.court.reason) + "</p></section>" : ""}
<p>${discovery.found.length} search hits after deduplication · ${rows.length} evaluated · ${errors.length} skipped · ${reviews.filter((r) => r.status === "complete").length}/3 agent reviews</p>
<div class="row"><h2>Coverage</h2><div><input id="filter" aria-label="Filter candidates" placeholder="Find candidate"> <select id="status" aria-label="Status"><option value="">All states</option><option>eligible</option><option>provisional</option><option>rejected</option><option>baseline</option></select></div></div>
<div class="scroll"><table><thead><tr><th>Candidate</th><th>Decision</th><th>Verified</th>${columns}<th>Source bytes</th><th>New deps</th></tr></thead><tbody>${body}</tbody></table></div>
<p>* Mandatory · ${config.requirements.map((r) => esc(r.id + " = " + r.label)).join(" · ")}</p>
${section("Search scope, warnings and skipped candidates", { scope: data.scope, discovery, errors })}${section("Target and acceptance contract", { profile, config })}${section("Alternative strategies", data.alternatives)}${data.court ? section("Court decision", data.court) : ""}
<h2>Review panel</h2>${reviews.length ? reviews.map((r) => "<details><summary>" + esc(r.role + " · " + r.status) + "</summary><pre>" + esc(r.text) + "</pre></details>").join("") : "<p>Run the review command to request three independent assessments.</p>"}
${data.court?.testimony?.length ? "<h2>Earlier court testimony</h2>" + data.court.testimony.map((r) => "<details><summary>" + esc(r.role) + "</summary><pre>" + esc(r.text) + "</pre></details>").join("") : ""}
<h2>Evidence</h2>${rows.map(view).join("")}
<footer>Forkenstein © 2027 Omar Khaled · MIT · Individual source files retain their own licenses.</footer>
<script nonce="${nonce}">const f=document.querySelector('#filter'),s=document.querySelector('#status');function update(){document.querySelectorAll('tbody tr').forEach(r=>{r.hidden=!(r.cells[0].textContent.toLowerCase().includes(f.value.toLowerCase())&&(!s.value||s.value===r.dataset.state))})}f.oninput=s.onchange=update</script></html>`,
  );
}

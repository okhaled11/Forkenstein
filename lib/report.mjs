import { save, safe } from "./io.mjs";
import { page, metrics, contributions, esc, routingSummary } from "./brief.mjs";
import { badge, genomePanel } from "./dashboard.mjs";
import { explain } from "./engine.mjs";
const md = (x) => esc(x).replace(/[\r\n|]/g, " ");
const section = (title, content) =>
  "<details><summary>" +
  esc(title) +
  "</summary><pre>" +
  esc(JSON.stringify(content, null, 2)) +
  "</pre></details>";
function view(c, projectCopy) {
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
            ? projectCopy && !c.url
              ? esc(r.file + ":" + r.line + " " + r.excerpt)
              : '<a href="' +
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
import { decision } from "./decision.mjs";
import { statusHtml } from "./agent.mjs";
export function report(dir, data) {
  save(safe(dir, "report.html"), comparisonPage(data, undefined, dir));
}
export function comparisonPage(data, notes, dir) {
  const { id, config, rows, discovery, errors, reviews, profile } = data;
  const outcome = decision(data);
  const winner = rows.find((c) => c.id === outcome.winner);
  const priority = config.priority || "coverage";
  const title =
    outcome.status === "tie"
      ? "Tied on measured priorities"
      : winner
        ? "Leading candidate · " + (winner.repo || winner.id)
        : config.githubOnly
          ? "No verified GitHub winner"
          : "No verified winner";
  const verdict =
    "Priority: " +
    priority +
    ". " +
    outcome.why.replace(
      /\d+\.\d{4,}%/g,
      (value) => Number.parseFloat(value).toFixed(2) + "%",
    );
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
  if (dir) {
    const output = {
      "verdict.json": outcome,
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
  }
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
  const parts = rows.flatMap((c) =>
    (c.parts || []).map((p) => {
      const donor = rows.find((r) => r.id === p.from);
      return `<article><div class="tag">${esc(donor?.repo || p.from)} · ${esc(donor?.license)}</div><h3>${esc(p.reason)}</h3><code>${donor?.url ? '<a href="' + esc(p.source) + '">' + esc(p.file) + "</a>" : esc(p.file)} → ${esc(c.id + "/" + p.to)}</code></article>`;
    }),
  );
  return page(
    id,
    config.feature,
    "REUSE ASSESSMENT",
    `<section><div class="tag">DECISION</div><h2>${esc(title)}</h2><p>${esc(verdict)}</p></section>
${data.environment ? statusHtml(data.environment) : ""}
${routingSummary(data.routing, { search: discovery.searchCache, source: discovery.sourceCache }, data.scope?.cacheHits)}
${metrics([
  ["Evaluated", rows.length],
  ["Requirements", config.requirements.length],
  ["Manual checks", config.requirements.filter((r) => !r.cases?.length).length],
  ["Skipped", errors.length],
])}
${contributions(rows, notes)}
${parts.length ? '<h2>Assembly map</h2><p>Files combined for evaluation. Integration into the application requires separate confirmation.</p><div class="parts">' + parts.join("") + "</div>" : ""}
<h2>Why each candidate matters</h2>
${rows
  .map((c) => {
    const label = (r) =>
      config.requirements.find((q) => q.id === r.id)?.label || r.id;
    const labels = (status) =>
      c.coverage
        .filter((r) => r.status === status)
        .map(label)
        .join(", ");
    const delta = winner?.coverage
      .filter(
        (r) =>
          r.status === "verified" &&
          !c.coverage.some((q) => q.id === r.id && q.status === "verified"),
      )
      .map(label);
    return `<article><div class="row"><h3><a href="#c-${esc(c.id)}">${esc(c.repo || c.id)}</a></h3><small>${esc(c.license)} · ${esc(c.state)}</small></div>
<p>${esc(explain(c))}</p>
${["verified", "inspected", "failed", "claimed", "unknown"].map((k) => (labels(k) ? '<p><b class="' + k + '">' + k.toUpperCase() + "</b> · " + esc(labels(k)) + "</p>" : "")).join("")}
${delta?.length ? "<p><b>Additional checks passed by " + esc(winner.id) + "</b> · " + esc(delta.join(", ")) + "</p>" : ""}
<p>${c.codeBytes ?? c.bytes} source bytes · ${c.newDependencies.length} new declared dependencies</p></article>`;
  })
  .join("")}
${data.court?.status === "retested" ? "<section><b>" + esc(data.court.changed ? "Decision changed" : "Decision retained") + "</b> · " + esc(data.court.before || "none") + " → " + esc(data.court.after || "none") + "<p>" + esc(data.court.reason) + "</p></section>" : ""}
<p>${discovery.found.length} search hits after deduplication · ${rows.length} evaluated · ${errors.length} skipped · ${reviews.filter((r) => r.status === "complete").length}/${reviews.length || data.routing?.roles.length || 3} CLI reviews</p>
<div class="row"><h2>Coverage</h2><div><input id="filter" aria-label="Filter candidates" placeholder="Find candidate"> <select id="status" aria-label="Status"><option value="">All states</option><option>eligible</option><option>provisional</option><option>rejected</option><option>baseline</option></select></div></div>
<div class="scroll"><table><thead><tr><th>Candidate</th><th>Decision</th><th>Verified</th>${columns}<th>Source bytes</th><th>New deps</th></tr></thead><tbody>${body}</tbody></table></div>
<p>* Mandatory · ${config.requirements.map((r) => esc(r.id + " = " + r.label)).join(" · ")}</p>
<details><summary>Technical appendix</summary>${section("Decision and manual checks", outcome)}${section("Search scope, warnings and skipped candidates", { scope: data.scope, discovery, errors })}${section("Target and acceptance contract", { profile, config })}${section("Alternative strategies", data.alternatives)}${data.court ? section("Court decision", data.court) : ""}
</details><h2>Review panel</h2>${reviews.length ? reviews.map((r) => "<details><summary>" + esc(r.role + " · " + r.status) + "</summary><pre>" + esc(r.text) + "</pre></details>").join("") : "<p>Use review --preview to inspect the planned assessments offline.</p>"}
${data.court?.testimony?.length ? "<h2>Earlier court testimony</h2>" + data.court.testimony.map((r) => "<details><summary>" + esc(r.role) + "</summary><pre>" + esc(r.text) + "</pre></details>").join("") : ""}
<h2>Evidence</h2>${rows.map((c) => view(c, !dir)).join("")}
`,
  );
}

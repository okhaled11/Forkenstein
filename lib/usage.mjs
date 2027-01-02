import { read, check, save, safe } from "./io.mjs";
import { folder } from "./project-report.mjs";
import { page, esc, metrics } from "./brief.mjs";

export function usage(text) {
  const totals = { input: 0, cached: 0, output: 0, turns: 0 };
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const e = JSON.parse(line);
    check(!["turn.failed", "error"].includes(e.type), "Incomplete Codex run");
    if (e.type !== "turn.completed") continue;
    const u = e.usage;
    check(
      u &&
        [u.input_tokens, u.cached_input_tokens, u.output_tokens].every(
          (n) => Number.isSafeInteger(n) && n >= 0,
        ) &&
        u.cached_input_tokens <= u.input_tokens,
      "Invalid usage",
    );
    totals.input += u.input_tokens;
    totals.cached += u.cached_input_tokens;
    totals.output += u.output_tokens;
    totals.turns++;
  }
  check(
    totals.turns > 0 && totals.input + totals.output > 0,
    "No completed Codex usage found",
  );
  return {
    ...totals,
    total: totals.input + totals.output,
    uncached: totals.input - totals.cached,
  };
}
export function compareUsage(a, b, notes = []) {
  const scratch = usage(read(a)),
    skill = usage(read(b));
  const change = +((skill.total / scratch.total - 1) * 100).toFixed(2);
  const id =
    "usage-" +
    new Date().toISOString().replace(/[:.]/g, "-") +
    "-" +
    crypto.randomUUID().slice(0, 6);
  const report = safe(folder(id), "report.html");
  const rows = [
    ["Turns", "turns"],
    ["Input including cache", "input"],
    ["Cached input", "cached"],
    ["Uncached input", "uncached"],
    ["Output", "output"],
    ["Total tokens", "total"],
  ];
  const body =
    `<section><div class="tag">FORKENSTEIN VS FROM SCRATCH</div><h2>${Math.abs(change)}% ${change < 0 ? "fewer" : change > 0 ? "more" : "change in"} tokens</h2><p>One pair of recorded runs. Token counts alone do not determine price, account quota or quality.</p></section>` +
    metrics([
      ["From scratch", scratch.total],
      ["With skill", skill.total],
      ["Difference", skill.total - scratch.total],
    ]) +
    '<div class="scroll"><table><thead><tr><th>Metric</th><th>From scratch</th><th>With skill</th></tr></thead><tbody>' +
    rows
      .map(
        ([name, key]) =>
          `<tr><td>${name}</td><td>${scratch[key]}</td><td>${skill[key]}</td></tr>`,
      )
      .join("") +
    "</tbody></table></div><h2>How to read this comparison</h2><p>Change = (skill total ÷ scratch total − 1) × 100. Cached input is included once. This report covers only the supplied logs. It excludes any other searches, tests and worker sessions.</p>" +
    notes.map((n) => "<p>" + esc(n) + "</p>").join("");
  save(report, page(id, "AI token usage", "BENCHMARK", body), true);
  return { scratch, skill, change, report };
}

import { check, json } from "./io.mjs";
import { walkGraph } from "./graph.mjs";
import { extract, preview } from "./integration.mjs";
import { debate, retryCourt } from "./court.mjs";
import { scan, registry } from "./supply.mjs";
import { report } from "./report.mjs";
import { port } from "./port.mjs";
import { verifiedDecision } from "./decision.mjs";
export const extraCommands = [
  "port",
  "verdict",
  "court",
  "graph",
  "impact",
  "extract",
  "transplant",
  "audit",
  "genome",
  "alternatives",
  "confidence",
  "tournament",
];
export async function runExtra(cmd, run, arg, dest, v, mode) {
  const { dir, data } = run;
  check(
    data.rows.every((c) => c.graph && c.supply),
    "Run a new comparison with version 2 first",
  );
  if (cmd === "verdict") {
    const result = verifiedDecision(dir, data);
    if (v["require-comparison"] && !result.compared) process.exitCode = 1;
    if (
      (v["require-winner"] || v.claim !== undefined) &&
      (!result.githubOnly ||
        !result.winner ||
        (v.claim !== undefined && result.winner !== v.claim))
    )
      process.exitCode = 1;
    return result;
  }
  if (cmd === "court")
    return v.cases ? retryCourt(run, json(v.cases), mode) : debate(dir, data);
  if (cmd === "alternatives") return data.alternatives;
  if (cmd === "tournament")
    return { scope: data.scope, rounds: data.discovery.tournament };
  if (cmd === "confidence")
    return data.rows.map((r) => ({ candidate: r.id, ...r.confidence }));
  let row = arg ? data.rows.find((c) => c.id === arg) : data.rows[0];
  if (
    !row &&
    arg &&
    !dest &&
    ["extract", "impact", "transplant"].includes(cmd)
  ) {
    dest = arg;
    row = data.rows[0];
  }
  check(row, "Unknown candidate");
  if (cmd === "port") return port(dir, data, row, dest);
  if (cmd === "graph") return row.graph;
  if (cmd === "genome") return row.genome;
  if (cmd === "impact") return walkGraph(row.graph, dest || row.entry, true);
  if (cmd === "audit") {
    if (v.registry) {
      row.supply.registry = await registry(row.supply);
      report(dir, data);
      if (row.supply.registry.some((c) => c.error)) process.exitCode = 1;
    }
    if (v.osv) {
      row.supply.osv = await scan(row.supply);
      report(dir, data);
      if (row.supply.osv.status === "incomplete") process.exitCode = 1;
    }
    return row.supply;
  }
  if (cmd === "extract")
    return extract(dir, data, row, dest, v.out, mode, v.symbol);
  check(
    v.preview,
    "Use transplant --preview. Export separately with extract --out.",
  );
  const result = preview(
    dir,
    data,
    row,
    dest,
    mode,
    v["project-tests"],
    v.out,
    v.build,
  );
  row.confidence.targetBuild = result.build
    ? result.build.exit === 0
      ? "passed"
      : "failed"
    : "not tested";
  row.confidence.targetTests =
    result.projectTests === "not run"
      ? "not tested"
      : result.projectTests.exit === 0
        ? "passed"
        : "failed";
  row.confidence.previewCommit = result.commit;
  report(dir, data);
  if (
    (result.build && result.build.exit !== 0) ||
    (result.projectTests !== "not run" && result.projectTests.exit !== 0)
  )
    process.exitCode = 1;
  return result;
}

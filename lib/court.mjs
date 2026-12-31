import { assess, evidence } from "./review.mjs";
import { check, safe, home, save, snapshot } from "./io.mjs";
import { sourceFiles } from "./provenance.mjs";
import { hostAllowed } from "./integration.mjs";
import { validate, rank, evaluate } from "./engine.mjs";
import { summarize } from "./selection.mjs";
import { report } from "./report.mjs";
import { reviewPayload } from "./privacy.mjs";
export async function debate(dir, data, runner = assess) {
  const prompt = evidence(data);
  const pair = await Promise.all(
    ["Advocate", "Challenger"].map((role) => runner(role, prompt)),
  );
  check(
    pair.every((r) => r.status === "complete"),
    "Court incomplete. Check Codex login.",
  );
  const judge = await runner(
    "Judge",
    prompt + "\nTestimony:\n" + reviewPayload(pair),
  );
  data.court = { testimony: [...pair, judge], status: "awaiting review" };
  report(dir, data);
  check(judge.status === "complete", "Judge failed");
  const proposal = JSON.parse(
    judge.text.slice(judge.text.indexOf("{"), judge.text.lastIndexOf("}") + 1),
  );
  check(Array.isArray(proposal.requirements), "Judge did not provide cases");
  validate({
    ...data.config,
    requirements: [...data.config.requirements, ...proposal.requirements],
  });
  const dest = safe(dir, "proposed-cases.json");
  save(dest, proposal);
  return {
    proposal,
    file: dest,
    next: "Review the expected results before passing this file to court --cases",
  };
}
export function retryCourt({ dir, data }, proposal, mode) {
  check(
    proposal.requirements?.length &&
      proposal.requirements.every((r) => r.cases?.length),
    "Supply new requirements with cases",
  );
  const config = {
    ...data.config,
    requirements: [...data.config.requirements, ...proposal.requirements],
  };
  validate(config);
  check(
    mode === "docker" ||
      (mode === "trusted" && data.rows.every((c) => hostAllowed(data, c))),
    "Select --docker or explicitly trust local fixtures with --trusted-local",
  );
  const id = crypto.randomUUID();
  const next = safe(home, "runs/" + id);
  const rows = data.rows.map((c) => {
    const files = sourceFiles(dir, c);
    const row = evaluate(
      config,
      c,
      { ...c, files, cache: "retest" },
      mode,
      data.profile,
    );
    delete row.confidence;
    check(!row.lab.error, c.id + ": " + row.lab.error);
    snapshot(safe(next, "sources/" + row.id), files);
    return row;
  });
  rank(rows, config.priority);
  const before = data.rows.find((r) => r.state === "eligible")?.id || null,
    after = rows.find((r) => r.state === "eligible")?.id || null;
  const court = {
    ...data.court,
    status: "retested",
    before,
    after,
    reason: proposal.reason,
    added: proposal.requirements.map((r) => r.id),
    changed: before !== after,
  };
  const result = {
    ...data,
    config,
    id,
    rows,
    created: new Date().toISOString(),
    previousRun: data.id,
    reviews: [],
    court,
  };
  summarize(result);
  report(next, result);
  save(safe(home, "latest.json"), { id });
  return { id, ...court, report: safe(next, "report.html") };
}

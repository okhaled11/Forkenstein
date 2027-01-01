import { isDeepStrictEqual as equal } from "node:util";
import { rank, contrast } from "./engine.mjs";
import { verify } from "./provenance.mjs";
function complete(row, r, mustPass = true) {
  const results = row.lab.results.filter((t) => t.id === r.id);
  return (
    r.cases?.length > 0 &&
    results.length === r.cases.length &&
    results.every((t, i) => {
      const c = r.cases[i];
      return (
        typeof t.pass === "boolean" &&
        equal(t.args, c.args) &&
        t.fn === (c.export || "default") &&
        (!mustPass ||
          (t.pass &&
            (c.throws
              ? t.exception === c.throws
              : !t.exception && !t.error && equal(t.value, c.expected))))
      );
    })
  );
}
export function decision(data) {
  const { config, scope } = data,
    priority = config.priority || "coverage";
  const rows = rank([...data.rows], priority);
  const manual = config.requirements
    .filter((r) => !r.cases?.length)
    .map(({ id, label, required }) => ({
      id,
      label,
      required: required !== false,
    }));
  const qualified = rows.filter(
    (r) =>
      r.state === "eligible" &&
      r.licenseOK &&
      (!config.githubOnly ||
        (r.github &&
          r.licensePath &&
          r.notices.includes(r.licensePath) &&
          config.licenses.includes(r.license) &&
          r.lab.mode === "docker" &&
          !r.parts &&
          !r.native &&
          !r.local &&
          /^[a-f0-9]{40}$/.test(r.sha) &&
          r.url === "https://github.com/" + r.repo + "/blob/" + r.sha + "/")) &&
      config.requirements.every((q) => q.required === false || complete(r, q)),
  );
  const [a, b] = qualified;
  const tie =
    b &&
    a.exactScore === b.exactScore &&
    (priority !== "size" || a.codeBytes === b.codeBytes) &&
    (priority !== "simplicity" ||
      a.newDependencies.length === b.newDependencies.length);
  const winner = tie ? null : a;
  const tested = rows.filter(
    (r) =>
      r.github &&
      r.lab.mode === "docker" &&
      config.requirements.every(
        (q) => q.required === false || complete(r, q, false),
      ),
  );
  const compared =
    !!winner &&
    tested.some(
      (r) =>
        r.sha !== winner.sha &&
        (r.origin || r.repo).toLowerCase() !==
          (winner.origin || winner.repo).toLowerCase(),
    );
  const why = !a
    ? "No candidate meets the source, license and test requirements."
    : contrast([a, ...rows.filter((r) => r !== a)], priority);
  return {
    compared,
    testedSources: tested.map((r) => ({
      id: r.id,
      repo: r.repo,
      commit: r.sha,
      origin: r.origin,
    })),
    status: tie ? "tie" : a ? "verified" : "insufficient",
    githubOnly: !!config.githubOnly,
    winner: winner?.id ?? null,
    repo: winner?.repo,
    commit: winner?.sha,
    url: winner?.url && winner.url + winner.entry,
    license: winner?.license,
    priority,
    why,
    scope,
    manual,
    qualified: qualified.map((r) => r.id),
    comparison: rows.map((r) => ({
      id: r.id,
      state: r.state,
      missing: r.missing,
      licenseOK: r.licenseOK,
      score: r.score,
      cases: r.lab.results.length,
      issues: r.warnings,
    })),
    warnings: [...data.discovery.warnings, ...data.errors],
  };
}
export function verifiedDecision(dir, data) {
  if (data.rows.length) verify(dir, data);
  return decision(data);
}

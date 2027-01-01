import { check, legal, digest, project } from "./io.mjs";
import { runLab } from "./lab.mjs";
import { analyze } from "./graph.mjs";
import { references } from "./matching.mjs";
export function validate(cfg) {
  check(
    typeof cfg.feature === "string" &&
      cfg.feature.trim() &&
      Array.isArray(cfg.requirements) &&
      cfg.requirements.length,
    "Feature and requirements required",
  );
  const ids = new Set();
  for (const r of cfg.requirements) {
    check(
      typeof r.id === "string" &&
        /^[a-z][\w-]*$/i.test(r.id) &&
        !ids.has(r.id) &&
        r.label,
      "Each requirement needs a unique ID and label",
    );
    ids.add(r.id);
    check(
      Number.isFinite(r.weight ?? 1) && (r.weight ?? 1) > 0,
      "Weight must be positive",
    );
    check(
      r.required === undefined || typeof r.required === "boolean",
      "required must be boolean",
    );
    for (const c of r.cases || [])
      check(
        Array.isArray(c.args) &&
          Object.hasOwn(c, "expected") !== Object.hasOwn(c, "throws") &&
          (!Object.hasOwn(c, "throws") ||
            (typeof c.throws === "string" && c.throws.length > 0)),
        "Cases need args and exactly one of expected or throws",
      );
    for (const term of r.terms || [])
      check(typeof term === "string" && term.trim(), "Invalid search term");
  }
  for (const [key, n] of [
    ["limit", 100],
    ["pages", 10],
    ["shortlist", 100],
    ["screenLimit", 100],
    ["maxFiles", 100],
  ])
    if (cfg[key] != null)
      check(
        Number.isInteger(cfg[key]) && cfg[key] > 0 && cfg[key] <= n,
        "Invalid " + key,
      );
  check(
    cfg.requirements.some((r) => r.required !== false),
    "At least one mandatory requirement required",
  );
  check(
    Array.isArray(cfg.licenses) && cfg.licenses.length,
    "Set allowed SPDX licenses",
  );
}
function evidence(files, r) {
  const [match] = references({ files }, r.terms || []);
  if (match)
    return {
      status: "inspected",
      file: match.file,
      line: match.line,
      excerpt: match.excerpt,
    };
  let claim;
  for (const [file, body] of Object.entries(files)) {
    if (legal(file)) continue;
    const lines = body.split("\n");
    const line = lines.findIndex((s) =>
      r.terms?.some((t) => s.toLowerCase().includes(t.toLowerCase())),
    );
    if (line < 0) continue;
    const hit = {
      file,
      line: line + 1,
      excerpt: lines[line].trim().slice(0, 180),
    };
    if (/\.(md|rst|txt)$/i.test(file)) claim = { status: "claimed", ...hit };
  }
  return claim || { status: "unknown" };
}
export function licenseIssues(files, license) {
  const issues = [];
  for (const [name, body] of Object.entries(files)) {
    if (legal(name) && name.includes("/"))
      issues.push("Review nested notice " + name);
    for (const match of body.matchAll(
      /SPDX-License-Identifier:\s*([^\r\n*]+)/gi,
    )) {
      if (match[1].trim() !== license) issues.push("Review SPDX in " + name);
    }
  }
  return [...new Set(issues)];
}
export function evaluate(cfg, spec, source, mode, profile = project()) {
  const { files, ...meta } = source;
  let pkg = {};
  try {
    pkg = JSON.parse(files["package.json"] || "{}") || {};
  } catch {
    meta.warnings.push("Unreadable package.json");
  }
  const entry =
    spec.entry ||
    [
      "index.mjs",
      "index.js",
      "index.cjs",
      "index.ts",
      "index.mts",
      "index.cts",
      "main.py",
      pkg.main?.replace?.(/^\.\//, ""),
    ].find((x) => x && Object.hasOwn(files, x));
  const lab = runLab(files, entry, cfg.requirements, mode);
  const coverage = cfg.requirements.map((r) => {
    const hit = evidence(files, r),
      runs = lab.results.filter((t) => t.id === r.id);
    return {
      id: r.id,
      required: r.required !== false,
      weight: r.weight ?? 1,
      ...hit,
      status:
        runs.length && runs.length === r.cases?.length
          ? runs.every((t) => t.pass)
            ? "verified"
            : "failed"
          : hit.status,
    };
  });
  const missing = coverage
    .filter((c) => c.required && c.status !== "verified")
    .map((c) => c.id);
  const notices = Object.keys(files).filter(legal);
  const issues = licenseIssues(files, meta.license);
  meta.warnings = [...new Set([...meta.warnings, ...issues])];
  const licenseOK =
    meta.rights ??
    (!issues.length &&
      !meta.incompleteNotices &&
      !!meta.license &&
      !["NOASSERTION", "UNKNOWN", "NONE"].includes(meta.license) &&
      cfg.licenses.includes(meta.license) &&
      notices.some(
        (k) => /^(license|licence|copying)(\.|-|$)/i.test(k) && files[k].trim(),
      ));
  const blocked =
    coverage.some((c) => c.required && c.status === "failed") ||
    (!licenseOK &&
      meta.license &&
      !["UNKNOWN", "NOASSERTION"].includes(meta.license) &&
      !cfg.licenses.includes(meta.license) &&
      !meta.parts);
  const state = blocked
    ? "rejected"
    : missing.length || !licenseOK
      ? "provisional"
      : "eligible";
  const github = !!(
    spec.repo &&
    meta.sha &&
    meta.url &&
    !meta.parts &&
    !meta.local &&
    !meta.native
  );
  const baseline = cfg.githubOnly && !github;
  const ratio = (statuses) =>
    (100 *
      coverage.reduce(
        (n, c) => n + (statuses.includes(c.status) ? c.weight : 0),
        0,
      )) /
    coverage.reduce((n, c) => n + c.weight, 0);
  const deps = { ...pkg.dependencies, ...pkg.peerDependencies };
  const graph = meta.graph ?? analyze(files);
  const dependencies = [...new Set([...Object.keys(deps), ...graph.packages])];
  const exactScore = ratio(["verified"]);
  const codeBytes = Object.entries(files).reduce(
    (n, [name, body]) =>
      n +
      (legal(name) ||
      /\.(md|rst|txt)$/i.test(name) ||
      /^(package(-lock)?\.json|yarn\.lock)$/i.test(name)
        ? 0
        : Buffer.byteLength(body)),
    0,
  );
  return {
    id: spec.id,
    repo: spec.repo,
    entry,
    ...meta,
    graph,
    strategy: meta.native
      ? "native"
      : spec.parts
        ? "compose"
        : spec.strategy || (spec.repo ? "extract" : "local"),
    undeclared: graph.packages.filter((d) => !Object.hasOwn(deps, d)),
    state: baseline ? "baseline" : state,
    github,
    baseline: !!baseline,
    licenseOK: !!licenseOK,
    missing,
    notices,
    coverage,
    exactScore,
    score:
      exactScore === 100 ? 100 : Math.min(99.99, Number(exactScore.toFixed(2))),
    codeBytes,
    signals: ratio(["inspected", "claimed"]),
    digest: digest(files),
    bytes: Object.values(files).reduce((n, x) => n + Buffer.byteLength(x), 0),
    included: Object.keys(files),
    dependencies: deps,
    newDependencies: dependencies.filter(
      (d) => !Object.hasOwn(profile.dependencies, d),
    ),
    lab,
  };
}
export function rank(rows, priority = "coverage") {
  check(
    ["coverage", "simplicity", "size"].includes(priority),
    "Unknown priority",
  );
  const order = ["eligible", "provisional", "rejected", "baseline"];
  const cost = (c) =>
    priority === "simplicity"
      ? c.newDependencies.length
      : priority === "size"
        ? (c.codeBytes ?? c.bytes)
        : 0;
  return rows.sort(
    (a, b) =>
      order.indexOf(a.state) - order.indexOf(b.state) ||
      cost(a) - cost(b) ||
      (b.exactScore ?? b.score) - (a.exactScore ?? a.score) ||
      b.signals - a.signals ||
      a.id.localeCompare(b.id),
  );
}
export function contrast(rows, priority) {
  const [a, b] = rows;
  if (!a || a.state !== "eligible")
    return "No candidate has verified all mandatory cases and passed the reuse filter.";
  if (!b)
    return "Only one candidate was evaluated. Compare another with challenge before assuming it is the best fit.";
  if (b.baseline)
    return "This is the only qualified GitHub source. Local and generated options are shown for comparison only.";
  const prefix = a.id + " vs " + b.id + " — ";
  if (b.state !== "eligible")
    return (
      prefix +
      "the alternative must resolve " +
      [...b.missing, ...(b.licenseOK ? [] : ["license policy"])].join(", ") +
      " to qualify."
    );
  if (priority === "size" && a.codeBytes !== b.codeBytes)
    return (
      prefix +
      (b.codeBytes - a.codeBytes) +
      " fewer source bytes. Compare complete builds before drawing bundle-size conclusions."
    );
  if (
    priority === "simplicity" &&
    a.newDependencies.length !== b.newDependencies.length
  )
    return (
      prefix +
      (b.newDependencies.length - a.newDependencies.length) +
      " fewer new declared dependencies. Check undeclared imports."
    );
  if ((a.exactScore ?? a.score) !== (b.exactScore ?? b.score))
    return (
      prefix +
      "verified coverage " +
      (a.exactScore ?? a.score) +
      "% vs " +
      (b.exactScore ?? b.score) +
      "%. Extra passes for " +
      a.id +
      ": " +
      a.coverage
        .filter(
          (c, i) =>
            c.status === "verified" && b.coverage[i].status !== "verified",
        )
        .map((c) => c.id)
        .join(", ") +
      ". Reweight optional cases to revisit this tradeoff."
    );
  return (
    prefix +
    "tied on measured priorities. Static hints and then ID order break the display tie only."
  );
}
export function explain(c) {
  return [
    c.state,
    c.baseline ? "comparison only, outside GitHub selection" : undefined,
    c.score + "% weighted checks verified",
    c.missing.length
      ? "unverified mandatory: " + c.missing.join(", ")
      : "all mandatory cases passed",
    c.native
      ? "generated runtime wrapper"
      : c.licenseOK
        ? "license metadata and notice found"
        : "reuse policy unresolved or excluded",
    c.lab.error,
    ...c.warnings,
  ]
    .filter(Boolean)
    .join(" · ");
}

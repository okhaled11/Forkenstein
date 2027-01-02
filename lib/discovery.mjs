import { licenseIssues } from "./engine.mjs";
import { check } from "./io.mjs";
import { search, fetchSource, request } from "./github.mjs";
import { screen, assessSample } from "./selection.mjs";
import { route } from "./routing.mjs";

import { words, queriesFor, references, expansions } from "./matching.mjs";
export async function find(
  feature,
  {
    queries = [],
    language,
    terms = [],
    limit = 20,
    level,
    cache,
    screenLimit,
    pages = 1,
    maxFiles,
    get = cache?.get ?? request,
  } = {},
) {
  const routing = route({ feature }, level);
  screenLimit ??= routing.inspect;
  maxFiles ??= routing.files;
  const lines = cache?.lines ?? references;
  check(
    feature?.trim() && Number.isInteger(limit) && limit >= 1 && limit <= 100,
    "Supply public keywords and a limit of 1–100",
  );
  check(
    [screenLimit, maxFiles].every(
      (n) => Number.isInteger(n) && n >= 1 && n <= 100,
    ),
    "Choose 1–100 samples and files",
  );
  const aliases = expansions(feature);
  const tokens = [
    ...new Set([
      ...words(feature.replace(/\S+:\S+/g, "")),
      ...aliases,
      ...queries.flatMap((q) => words(q.replace(/\S+:\S+/g, ""))),
    ]),
  ];
  const needles = terms.length ? terms : tokens;
  const cfg = {
    feature,
    queries: queriesFor(feature, queries, language),
    limit,
    maxFiles,
    pages,
    licenses: ["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC"],
    requirements: [{ id: "feature", terms: needles }],
  };
  const discovery = cache
    ? await cache.discover(cfg, get)
    : await search(cfg, get);
  const pool = screen(discovery.found, cfg, new Set()).slice(0, screenLimit);
  const results = [],
    excluded = [];
  let inspected = 0;
  let index = 0;
  async function inspect() {
    while (index < pool.length) {
      const rec = pool[index++],
        name = rec.item.repo;
      try {
        const source = await fetchSource(rec.item, cfg, get);
        inspected++;
        const hits = lines(source, needles);
        if (
          tokens.length &&
          !(needles === tokens ? hits : lines(source, tokens)).length
        ) {
          excluded.push({
            repo: name,
            reason: "No primary feature keyword in sampled code",
            warnings: source.warnings,
          });
          continue;
        }
        if (!hits.length) {
          excluded.push({
            repo: name,
            reason: "No implementation line matched the requested terms",
            warnings: source.warnings,
          });
          continue;
        }
        assessSample(rec, source, cfg);
        const all = new Set(hits.flatMap((h) => h.matches));
        const matched = needles.filter((t) =>
          all.has(t.toLowerCase().replace(/[^\p{L}\d]/gu, "")),
        );
        const licenseFile =
          source.licensePath ||
          Object.keys(source.files).find((f) =>
            /^(?:licen[cs]e|copying)(?:\.|-|$)/i.test(f),
          );
        const licenseEvidence =
          !!licenseFile &&
          !licenseIssues(source.files, source.license).length &&
          !source.incompleteNotices &&
          cfg.licenses.includes(source.license);
        const evidence = [
          ...new Set(
            [...all].map((term) => hits.find((h) => h.matches.includes(term))),
          ),
        ];
        results.push({
          repo: name,
          origin: source.origin,
          sourceFiles: Object.keys(source.files).length,
          treeEntries: source.treeSize,
          commit: source.sha,
          license: source.license,
          licenseEvidence,
          licenseUrl: licenseFile ? source.url + licenseFile : undefined,
          matched,
          unmatched: terms.filter((t) => !matched.includes(t)),
          evidence,
          warnings: source.warnings,
          archived: source.archived,
          metadataScore: rec.metadataScore,
        });
      } catch (e) {
        excluded.push({ repo: name, reason: e.message });
      }
    }
  }
  await Promise.all([inspect(), inspect()]);
  results.sort(
    (a, b) =>
      b.matched.length - a.matched.length ||
      Number(b.licenseEvidence) - Number(a.licenseEvidence) ||
      b.evidence[0].quality - a.evidence[0].quality ||
      b.metadataScore - a.metadataScore ||
      a.repo.localeCompare(b.repo),
  );
  const origins = new Set(),
    commits = new Set(),
    matches = [];
  for (const result of results) {
    const key = result.origin.toLowerCase();
    if (origins.has(key) || commits.has(result.commit)) {
      excluded.push({
        repo: result.repo,
        reason: "Duplicate upstream or commit " + result.commit,
      });
      continue;
    }
    origins.add(key);
    commits.add(result.commit);
    matches.push(result);
  }
  return {
    feature,
    routing,
    cache: cache?.stats,
    aliases,
    scope: {
      pages,
      limit,
      screenLimit,
      maxFiles,
      uninspected: discovery.found.length - inspected,
      partial:
        !!discovery.warnings.length ||
        discovery.queries.some((q) => q.incomplete || q.total > pages * limit),
    },
    queries: discovery.queries,
    warnings: discovery.warnings,
    found: discovery.found.length,
    attempted: pool.length,
    inspected,
    terms: needles,
    matches,
    excluded,
    verdict: matches.length
      ? "Source matches only. No acceptance tests ran."
      : "No source match. Refine keywords or check GitHub access.",
  };
}
export function display(result) {
  const lines = [
    result.found +
      " GitHub repositories found · " +
      result.inspected +
      " inspected · " +
      result.matches.length +
      " with source evidence",
    result.verdict,
    result.scope.uninspected +
      " not inspected. Search is bounded to the retrieved sample.",
  ];
  for (const c of result.matches) {
    lines.push(
      "\n" +
        c.repo +
        " · " +
        c.license +
        (c.licenseEvidence ? "" : " (review license)") +
        (c.archived ? " · archived" : ""),
      "Matched: " +
        c.matched.join(", ") +
        (c.unmatched.length ? " · missing: " + c.unmatched.join(", ") : ""),
    );
    for (const hit of c.evidence)
      lines.push("  " + hit.url, "  " + hit.excerpt);
  }
  for (const item of result.excluded)
    lines.push(item.repo + " — " + item.reason);
  return [...lines, ...result.warnings]
    .join("\n")
    .replace(/[\u0000-\u0009\u000B-\u001f\u007f-\u009f]/g, "");
}

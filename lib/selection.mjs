import { hash, digest, home, safe, json, save } from "./io.mjs";
import { analyze } from "./graph.mjs";
import { words, sourceFile } from "./matching.mjs";
import fs from "node:fs";
export function screen(found, cfg, explicit) {
  const terms = words(
    [cfg.feature, ...cfg.requirements.flatMap((r) => r.terms || [])].join(" "),
  );
  return found
    .filter((x) => !explicit.has(x.repo.toLowerCase()))
    .map((item) => {
      const corpus = [
        item.repo,
        item.description,
        ...(item.topics || []),
        ...item.hits.map((h) => h.path),
      ]
        .join(" ")
        .toLowerCase();
      const matches = terms.filter((t) => corpus.includes(t));
      const channels = new Set(item.hits.map((h) => h.mode)).size;
      const allowed = cfg.licenses.includes(item.license);
      return {
        item,
        matches,
        channels,
        metadataScore:
          matches.length * 3 +
          channels +
          (allowed ? 2 : 0) +
          item.hits.reduce((n, h) => n + 4 / (h.rank || 1), 0) -
          (/\b(awesome|tutorials?|examples?|interview|cheatsheet|curated)\b/i.test(
            item.repo + " " + item.description,
          )
            ? 8
            : 0),
        reason: "outside metadata budget",
      };
    })
    .sort(
      (a, b) =>
        b.metadataScore - a.metadataScore ||
        a.item.repo.localeCompare(b.item.repo),
    );
}
export function assessSample(rec, source, cfg) {
  const text = Object.entries(source.files)
    .filter(([k]) => sourceFile(k))
    .map(([, s]) => s)
    .join("\n")
    .toLowerCase();
  rec.requirements = cfg.requirements
    .filter((r) => r.terms?.some((term) => text.includes(term.toLowerCase())))
    .map((r) => r.id);
  rec.license = source.license;
  rec.staticScore =
    rec.metadataScore +
    rec.requirements.length * 5 +
    (cfg.licenses.includes(source.license) && !source.incompleteNotices
      ? 10
      : 0);
  rec.reason = "outside test budget";
}
export function graphCache(files, cfg, profile, source, refresh = false) {
  const key = hash(
    JSON.stringify([
      "2.2.0",
      source.sha,
      digest(files),
      cfg.requirements,
      profile,
    ]),
  );
  const p = safe(home, "cache/graph/" + key + ".json");
  if (!refresh && fs.existsSync(p)) {
    try {
      const saved = json(p);
      if (hash(JSON.stringify(saved.graph)) === saved.checksum)
        return { graph: saved.graph, cache: "hit" };
    } catch {}
  }
  const graph = analyze(files);
  save(p, { graph, checksum: hash(JSON.stringify(graph)) });
  return { graph, cache: "miss" };
}
export function nativeOptions(cfg) {
  if (!cfg.alternatives) return [];
  const items = [
    [
      "basename",
      /file name|filename|basename|path separator/i,
      "import path from 'node:path'; export default path.win32.basename;",
    ],
    [
      "clone",
      /deep clone|structuredclone/i,
      "export default value=>structuredClone(value);",
    ],
    [
      "escape",
      /escape.*reg(ular expression|exp|ex)/i,
      "export default value=>RegExp.escape(value);",
    ],
    [
      "dedupe",
      /dedup|unique array/i,
      "export default items=>[...new Set(items)];",
    ],
  ];
  return items
    .filter(([, re]) => re.test(cfg.feature))
    .map(([id, , code]) => ({
      id: "native-" + id,
      entry: "index.mjs",
      native: true,
      code,
    }));
}
export function summarize(data) {
  const { rows, config, discovery, errors } = data;
  for (const c of rows) {
    const tested = c.coverage.filter((r) =>
      ["verified", "failed"].includes(r.status),
    ).length;
    c.confidence = {
      testedRequirements: tested,
      totalRequirements: c.coverage.length,
      evidencePercent: Math.round((100 * tested) / c.coverage.length),
      cases: c.lab.results.length,
      licenseEvidence: c.licenseOK,
      dependencyIssues: c.graph?.issues.length ?? null,
      targetBuild: c.confidence?.targetBuild ?? "not tested",
      targetTests: c.confidence?.targetTests ?? "not tested",
      previewCommit: c.confidence?.previewCommit ?? null,
      confidence:
        c.state !== "eligible"
          ? "low"
          : tested === c.coverage.length &&
              !c.graph?.issues.length &&
              !c.newDependencies.length
            ? "high for supplied cases"
            : "partial",
    };
  }
  const names = new Set(rows.map((x) => x.repo?.toLowerCase()));
  data.scope = {
    found: discovery.found.length,
    partial:
      !!discovery.warnings.length ||
      discovery.queries.some(
        (q) =>
          q.incomplete || q.total > (config.pages ?? 1) * (config.limit ?? 10),
      ),
    unexamined: discovery.found.filter(
      (f) =>
        !names.has(f.repo.toLowerCase()) &&
        !discovery.tournament?.some(
          (t) => t.item.repo === f.repo && t.staticScore != null,
        ),
    ).length,
    evaluatedHits: discovery.found.filter((x) =>
      names.has(x.repo.toLowerCase()),
    ).length,
    skipped: errors.length,
    executed: rows.filter((c) => c.lab.results.length).length,
    cacheHits: rows.filter((c) => c.cache === "hit").length,
  };
  data.alternatives = ["package", "extract", "compose", "native", "local"].map(
    (strategy) => ({
      strategy,
      candidates: rows.filter((c) => c.strategy === strategy).map((c) => c.id),
      bestEligible:
        rows.find((c) => c.strategy === strategy && c.state === "eligible")
          ?.id || null,
    }),
  );
}

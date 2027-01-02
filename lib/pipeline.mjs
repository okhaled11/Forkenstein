import fs from "node:fs";
import path from "node:path";
import {
  home,
  root,
  check,
  safe,
  save,
  local,
  hash,
  snapshot,
  project,
  json,
} from "./io.mjs";
import { search, fetchSource } from "./github.mjs";
import { reuseCache } from "./reuse-cache.mjs";
import { route } from "./routing.mjs";
import { validate, evaluate, rank } from "./engine.mjs";
import { report } from "./report.mjs";
import { trace, sourceFiles } from "./provenance.mjs";
import {
  screen,
  assessSample,
  graphCache,
  nativeOptions,
  summarize,
} from "./selection.mjs";
import { genome, inventory } from "./supply.mjs";
export function loadRun(id) {
  const p = safe(
    home,
    "runs/" + (id || json(path.join(home, "latest.json")).id),
  );
  return { dir: p, data: json(safe(p, "run.json")) };
}
export function assemble(spec, sources) {
  const files = Object.create(null),
    parts = [],
    donors = new Set();
  for (const part of spec.parts) {
    const donor = sources.get(part.from);
    check(
      donor && Object.hasOwn(donor.files, part.file),
      "Missing donor file " + part.file,
    );
    safe(home, part.to);
    check(
      !Object.hasOwn(files, part.to) && part.reason,
      "Duplicate destination or missing reason",
    );
    files[part.to] = donor.files[part.file];
    donors.add(part.from);
    parts.push({
      ...part,
      source: (donor.row.url || part.from + "/") + part.file,
      sourceDigest: donor.row.digest,
      fileDigest: hash(files[part.to]),
    });
  }
  for (const id of donors) {
    const donor = sources.get(id);
    for (const k of donor.row.notices) {
      const key = "licenses/" + id + "/" + k;
      check(!Object.hasOwn(files, key), "Notice collision");
      files[key] = donor.files[k];
    }
  }
  return {
    files,
    parts,
    license: [...donors].map((id) => sources.get(id).row.license).join(" AND "),
    rights: [...donors].every((id) => sources.get(id).row.licenseOK),
    warnings: [
      "Review combined license obligations and imports before adoption",
    ],
  };
}
export async function pipeline(
  cfg,
  {
    base = root,
    mode,
    extra = [],
    get,
    previous,
    refresh = false,
    level,
    environment,
  } = {},
) {
  validate(cfg);
  const routing = route(cfg, level);
  const requested = Boolean(
    cfg.queries?.length ||
      cfg.candidates?.some((s) => s.repo) ||
      extra.some((s) => s.repo),
  );
  if (cfg.localOnly && requested)
    throw Error("Local-only runs cannot use GitHub queries or repositories");
  if (!requested && !cfg.localOnly)
    throw Error(
      'Provide GitHub queries or repositories. Use find "keywords" for discovery, or --local-only for an explicit offline comparison.',
    );
  cfg = { ...cfg, githubOnly: !cfg.localOnly };
  const id =
    new Date().toISOString().replace(/[:.]/g, "-") +
    "-" +
    crypto.randomUUID().slice(0, 6);
  const dir = safe(home, "runs/" + id);
  fs.mkdirSync(dir, { recursive: true });
  const profile = previous?.data.profile || project();
  const cache = reuseCache(refresh);
  const custom = Boolean(get);
  get ??= cache.get;
  const discovery = custom
    ? await search(cfg, get)
    : await cache.discover(cfg, get);
  discovery.sourceCache = cache.stats.source;
  discovery.searchCache = cache.stats.search;
  const specs = [...(cfg.candidates || []), ...extra];
  const names = new Set(
    specs.filter((s) => s.repo).map((s) => s.repo.toLowerCase()),
  );
  const tournament = screen(discovery.found, cfg, names);
  const budget = cfg.shortlist ?? routing.shortlist;
  const samples = new Map();
  for (const rec of tournament.slice(
    0,
    cfg.screenLimit ??
      (cfg.shortlist ? Math.min(budget * 2, 100) : routing.inspect),
  )) {
    try {
      const source = await fetchSource(
        rec.item,
        { maxFiles: routing.files, ...cfg },
        get,
      );
      assessSample(rec, source, cfg);
      samples.set(rec.item.repo, source);
    } catch (e) {
      rec.reason = e.message;
    }
  }
  for (const rec of tournament
    .filter((x) => x.staticScore != null)
    .sort((a, b) => b.staticScore - a.staticScore)
    .slice(0, budget)) {
    rec.reason = "finalist";
    specs.push({ ...rec.item, id: rec.item.repo.replace("/", "--") });
  }
  discovery.tournament = tournament;
  const sources = new Map(),
    ids = new Set(),
    seen = new Map(),
    errors = [];
  const evaluateOne = (spec, source, lab) => {
    const row = evaluate(
      cfg,
      spec,
      { ...source, ...graphCache(source.files, cfg, profile, source, refresh) },
      lab,
      profile,
    );
    snapshot(safe(dir, "sources/" + row.id), source.files);
    sources.set(row.id, { row, files: source.files });
  };
  if (!previous)
    for (const spec of nativeOptions(cfg)) {
      ids.add(spec.id);
      evaluateOne(
        spec,
        {
          files: { "index.mjs": spec.code },
          native: true,
          license: "Runtime API",
          rights: true,
          warnings: [
            "Built-in API using a generated wrapper. Review runtime compatibility.",
          ],
        },
        mode,
      );
    }
  for (const spec of [...specs, ...(cfg.assemblies || [])]) {
    check(
      typeof spec.id === "string" &&
        /^[a-z0-9][\w.-]*$/i.test(spec.id) &&
        !ids.has(spec.id.toLowerCase()),
      "Invalid or duplicate candidate ID " + spec.id,
    );
    ids.add(spec.id.toLowerCase());
    try {
      const old = previous?.data.rows.find((r) => r.id === spec.id);
      if (old) {
        check(
          old.graph && old.supply,
          "Refresh old runs using version 2 before challenging",
        );
        const files = sourceFiles(previous.dir, old);
        snapshot(safe(dir, "sources/" + old.id), files);
        const current =
          cfg.githubOnly && !old.github
            ? { ...old, state: "baseline", baseline: true }
            : old;
        sources.set(old.id, { row: current, files });
        continue;
      }
      if (spec.parts) {
        evaluateOne(
          spec,
          assemble(spec, sources),
          mode === "trusted" &&
            spec.parts.some((p) => !sources.get(p.from)?.row.local)
            ? undefined
            : mode,
        );
        continue;
      }
      check(
        Boolean(spec.local) !== Boolean(spec.repo),
        "Choose exactly one source",
      );
      const source = spec.local
        ? {
            local: spec.local,
            files: local(safe(base, spec.local)),
            license: spec.license || "UNKNOWN",
            warnings: [],
          }
        : (samples.get(spec.repo) ?? (await fetchSource(spec, cfg, get)));
      if (spec.repo) {
        const key = source.sha;
        if (seen.has(key) && !spec.entry && !spec.files) {
          errors.push({
            id: spec.id,
            error: "Same upstream commit as " + seen.get(key),
          });
          continue;
        }
        seen.set(key, spec.id);
      }
      evaluateOne(
        spec,
        source,
        mode === "trusted" && !spec.local ? undefined : mode,
      );
    } catch (e) {
      errors.push({ id: spec.id, error: e.message });
    }
  }
  const rows = rank(
    [...sources.values()].map((s) => s.row),
    cfg.priority,
  );
  const data = {
    routing,
    environment,
    version: "2.6.0",
    id,
    created: new Date().toISOString(),
    previousRun: previous?.data.id,
    profile,
    config: cfg,
    discovery,
    errors,
    rows,
    reviews: [],
  };
  for (const row of rows) {
    const { files } = sources.get(row.id);
    row.genome = genome(files, row, rows);
    row.supply ??= inventory(files, row.graph);
  }
  summarize(data);
  report(dir, data);
  save(safe(home, "latest.json"), { id });
  return { dir, data };
}
export function stage(dir, data, id, destination) {
  const row = data.rows.find((r) => r.id === id);
  check(row?.state === "eligible", "Only eligible candidates can be staged");
  const files = sourceFiles(dir, row);
  const provenance = trace(dir, data, id);
  const dest = safe(root, destination);
  check(!fs.existsSync(dest), "Destination already exists");
  check(!Object.hasOwn(files, "FORKENSTEIN.json"), "Attribution collision");
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const temp = fs.mkdtempSync(
    path.join(path.dirname(dest), ".forkenstein-stage-"),
  );
  try {
    snapshot(temp, files);
    save(
      path.join(temp, "FORKENSTEIN.json"),
      {
        run: data.id,
        candidate: id,
        digest: row.digest,
        source: row.url || row.local,
        parts: row.parts,
        provenance,
        notices: row.notices,
        license: row.license,
        checks: row.coverage,
      },
      true,
    );
    fs.renameSync(temp, dest);
  } finally {
    if (fs.existsSync(temp)) fs.rmSync(temp, { recursive: true, force: true });
  }
  return dest;
}

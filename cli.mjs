#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { check, json, save, safe, home, root, project } from "./lib/io.mjs";
import { search, repo } from "./lib/github.mjs";
import { pipeline, loadRun, stage } from "./lib/pipeline.mjs";
import { decision } from "./lib/decision.mjs";
import { rank, explain } from "./lib/engine.mjs";
import { review } from "./lib/review.mjs";
import { report } from "./lib/report.mjs";
import { receipt, undo } from "./lib/integration.mjs";
import { summarize } from "./lib/selection.mjs";
import { extraCommands, runExtra } from "./lib/commands.mjs";
import { trace, verify } from "./lib/provenance.mjs";
const help = `Forkenstein · evidence-based code selection
  find "feature" [--query alias] [--term symbol] [--language JavaScript] [--json]
    --pages 2 --inspect 10 --files 16    Bound query pages, repository samples and file reads
                                    Search public GitHub sources without writing files
  install-skill                     Install the Codex skill once for this user
  storage                           Show this project's external data directory
  run --config -                    Read a JSON contract from stdin
  --local-only                      Explicitly compare only local data
  demo                              Run the bundled offline comparison
  graph [candidate]                 Inspect JS, TS, Python, Go or Rust references
  impact candidate file-or-symbol   Show reverse dependencies
  verdict [--claim id] [--require-winner] [--require-comparison]  Validate a GitHub winner
  port candidate file.ts           Preview a simple Angular template as JSX
  extract candidate [feature] [--symbol]       Plan the dependency closure
    --out directory                 Retest and write a new export
  transplant candidate --preview    Check in a detached worktree or scratch directory
  undo directory                    Move an unchanged export to rollback storage
  tournament | confidence           Explain screening and evidence scope
  alternatives | genome [candidate] Show strategies or source contributions
  audit candidate [--osv]           Inspect SBOM and optionally query OSV
  court [--cases file]              Debate, or retest approved cases in a new run
  mcp                               Start a read-only stdio MCP server
  connect client [project]          Print a project-specific MCP configuration
  --project-tests --build           Opt in to worktree tests and npm build
  audit candidate --registry        Check up to 20 public npm packages
  --alternatives                    Include supported built-in API candidates
  --refresh                         Rebuild cached dependency graphs
  Use --docker or --trusted-local for retesting and previews.
  inspect                           Print the current project profile
  init "feature"                    Write forkenstein.json
  search "query" [--mode repositories|issues|code] [--limit 10]
  run [--config file] [--docker | --trusted-local] [--agents]
  challenge owner/repo [--entry file] [--docker] [--agents]
  optimize coverage|size|simplicity
  review                            Request three parallel Codex reviews
  report                            Print HTML report path
  why candidate                     Show checks and sources
  trace candidate [file]            Follow exact donor files and reasons
  verify                            Check saved snapshots and donor links
  stage candidate new-directory     Export a passing snapshot with notices
  Use --run ID to select an earlier stored run. See README.md for examples.`;
async function main() {
  const options = Object.fromEntries(
    [
      "require-comparison",
      "symbol",
      "require-winner",
      "help",
      "json",
      "local-only",
      "docker",
      "trusted-local",
      "agents",
      "refresh",
      "alternatives",
      "preview",
      "osv",
      "project-tests",
      "build",
      "registry",
    ].map((k) => [k, { type: "boolean" }]),
  );
  for (const option of ["term", "query"])
    options[option] = { type: "string", multiple: true };
  options.language = { type: "string" };
  for (const k of [
    "claim",
    "config",
    "run",
    "entry",
    "limit",
    "mode",
    "out",
    "cases",
    "pages",
    "inspect",
    "files",
  ])
    options[k] = { type: "string" };
  const {
    positionals: [cmd, arg, dest],
    values: v,
  } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options,
  });
  if (!cmd || v.help || cmd === "help") return console.log(help);
  check(
    !fs.lstatSync(home, { throwIfNoEntry: false })?.isSymbolicLink(),
    "Invalid output directory",
  );
  const cfgPath = v.config || "forkenstein.json";
  if (cmd === "storage") return console.log(home);
  if (cmd === "install-skill")
    return console.log((await import("./lib/install.mjs")).install());
  if (cmd === "find") {
    check(!v["local-only"], "find requires public GitHub access");
    const { find, display } = await import("./lib/discovery.mjs");
    const result = await find(arg, {
      language: v.language,
      queries: v.query,
      terms: v.term,
      limit: Number(v.limit || 20),
      pages: Number(v.pages ?? 1),
      screenLimit: Number(v.inspect ?? 6),
      maxFiles: Number(v.files ?? 8),
    });
    console.log(v.json ? JSON.stringify(result, null, 2) : display(result));
    if (!result.matches.length) process.exitCode = 1;
    return;
  }
  if (cmd === "mcp") return (await import("./lib/mcp.mjs")).serve();
  if (cmd === "connect")
    return console.log(
      JSON.stringify(
        (await import("./lib/connect.mjs")).connection(arg, dest),
        null,
        2,
      ),
    );
  if (cmd === "undo") return console.log(JSON.stringify(undo(arg), null, 2));
  if (cmd === "inspect") return console.log(JSON.stringify(project(), null, 2));
  if (cmd === "init") {
    check(arg, "Supply a feature");
    save(
      cfgPath,
      {
        feature: arg,
        queries: [{ q: arg }],
        limit: 10,
        shortlist: 3,
        maxFiles: 12,
        licenses: ["MIT", "Apache-2.0", "BSD-3-Clause"],
        priority: "coverage",
        requirements: [
          {
            id: "core",
            label: arg,
            required: true,
            weight: 1,
            terms: [arg],
            cases: [],
          },
        ],
        candidates: [],
        assemblies: [],
      },
      true,
    );
    return console.log(
      "Created " + cfgPath + ". Add acceptance cases before making a decision.",
    );
  }
  if (cmd === "search") {
    const limit = Number(v.limit || 10);
    check(
      arg && Number.isInteger(limit) && limit > 0 && limit <= 100,
      "Enter a query and a limit of 1–100",
    );
    const result = await search({
      queries: [{ q: arg, mode: v.mode }],
      limit,
      pages: Number(v.pages ?? 1),
    });
    console.log(JSON.stringify(result, null, 2));
    if (result.warnings.length) process.exitCode = 1;
    return;
  }
  check(
    [
      "run",
      ...extraCommands,
      "demo",
      "challenge",
      "optimize",
      "review",
      "why",
      "verify",
      "trace",
      "stage",
      "report",
    ].includes(cmd),
    "Unknown command. Run --help",
  );
  check(!(v.docker && v["trusted-local"]), "Choose a single lab");
  let run;
  const mode = v.docker ? "docker" : v["trusted-local"] ? "trusted" : undefined;
  if (cmd === "demo") {
    const base = path.join(import.meta.dirname, "demo");
    run = await pipeline(
      { ...json(path.join(base, "config.json")), alternatives: v.alternatives },
      {
        refresh: v.refresh,
        base,
        mode: v.docker ? "docker" : "trusted",
      },
    );
  } else if (cmd === "run") {
    const cfg =
      cfgPath === "-"
        ? JSON.parse(fs.readFileSync(0, "utf8").replace(/^\uFEFF/, ""))
        : json(cfgPath);
    if (v["local-only"]) cfg.localOnly = true;
    if (v.alternatives) cfg.alternatives = true;
    run = await pipeline(cfg, { mode, refresh: v.refresh });
  } else if (cmd === "challenge") {
    const last = loadRun(v.run);
    const config = structuredClone(last.data.config);
    config.queries = [];
    config.localOnly = false;
    config.candidates = last.data.rows
      .filter((c) => c.repo || c.local || c.native)
      .map((c) => ({
        id: c.id,
        repo: c.repo,
        local: c.local,
        license: c.license,
        entry: c.entry,
        ref: c.sha,
        files: c.included,
      }));
    config.candidates.push({
      id: repo(arg).replace("/", "--"),
      repo: arg,
      entry: v.entry,
    });
    run = await pipeline(config, { mode, previous: last });
  } else run = loadRun(v.run);
  const { dir, data } = run;
  if (extraCommands.includes(cmd))
    return console.log(
      JSON.stringify(await runExtra(cmd, run, arg, dest, v, mode), null, 2),
    );
  if (cmd === "trace")
    return console.log(JSON.stringify(trace(dir, data, arg, dest), null, 2));
  if (cmd === "verify")
    return console.log(JSON.stringify(verify(dir, data), null, 2));
  if (cmd === "why") {
    const row = data.rows.find((r) => r.id === arg);
    check(row, "Unknown candidate");
    return console.log(explain(row), JSON.stringify(row, null, 2));
  }
  if (cmd === "stage") {
    const output = stage(dir, data, arg, dest);
    receipt(dest, data.id);
    return console.log(output);
  }
  if (cmd === "optimize") {
    rank(data.rows, arg || "invalid");
    data.config.priority = arg;
    summarize(data);
    data.reviews = [];
    report(dir, data);
  }
  if (
    cmd === "review" ||
    (v.agents && ["demo", "run", "challenge"].includes(cmd))
  ) {
    data.reviews = await review(data);
    report(dir, data);
    for (const r of data.reviews) console.log(r.role, r.status);
    if (data.reviews.some((r) => r.status === "failed")) process.exitCode = 1;
  }
  if (cmd !== "report") {
    if (data.config.githubOnly)
      console.log(
        decision(data).status === "tie"
          ? "Tie on measured priorities. No winner."
          : decision(data).winner
            ? "Verified GitHub candidate for this sample: " +
              decision(data).repo
            : "No verified GitHub winner. Local solutions cannot substitute.",
      );
    for (const c of data.rows) {
      console.log(c.repo || c.id, explain(c));
      if (c.github)
        console.log(
          c.url + (c.entry || c.coverage.find((x) => x.file)?.file || ""),
        );
    }
    for (const e of [
      ...data.discovery.warnings,
      ...data.errors.map((e) => e.id + " " + e.error),
    ])
      console.error(e);
    if (
      !data.rows.length ||
      (data.config.githubOnly && !data.rows.some((c) => c.github)) ||
      data.errors.length ||
      data.rows.some((c) => c.lab.error)
    )
      process.exitCode = 1;
  }
  console.log(path.join(dir, "report.html"));
}
main().catch((e) => {
  console.error("Forkenstein:", e.message);
  process.exitCode = 1;
});

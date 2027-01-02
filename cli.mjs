#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { check, json, save, safe, home, root, project } from "./lib/io.mjs";
import { search, repo } from "./lib/github.mjs";
import { pipeline, loadRun, stage } from "./lib/pipeline.mjs";
import { decision } from "./lib/decision.mjs";
import { rank, explain } from "./lib/engine.mjs";
import { review, previewReview } from "./lib/review.mjs";
import { route, briefFind } from "./lib/routing.mjs";
import { reuseCache } from "./lib/reuse-cache.mjs";
import { report } from "./lib/report.mjs";
import { receipt, undo } from "./lib/integration.mjs";
import { summarize } from "./lib/selection.mjs";
import { extraCommands, runExtra } from "./lib/commands.mjs";
import { trace, verify } from "./lib/provenance.mjs";
import {
  saveDiscovery,
  publishLocal,
  annotate,
} from "./lib/project-report.mjs";
const help = `Forkenstein · evidence-based code selection
  find "feature" [--query alias] [--term symbol] [--language JavaScript] [--json]
    --pages 2 --inspect 10 --files 16    Bound query pages, repository samples and file reads
                                    Use --no-project-report for in-memory discovery
  doctor [--docker]                 Inspect project and check Docker runtimes
  agent [--config FILE|-]           Prepare Docker and report, optionally evaluate a contract
  usage SCRATCH.jsonl SKILL.jsonl   Compare completed Codex JSONL logs locally
  finish-windows                    Start Docker, pull images and run smoke tests
  browser FILE --trusted-local --config FILE   Test a reviewed standalone HTML page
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
  route "feature" [--config FILE|-] Show chosen review roles and default search budget
  --level auto|lite|standard|deep    Override routing for discovery, runs and reviews
  --brief                           Compact find JSON for the assistant
  --refresh                         Rebuild search, source and analysis caches
  Use --docker or --trusted-local for retesting and previews.
  inspect                           Print the current project profile
  init "feature"                    Write forkenstein.json
  search "query" [--mode repositories|issues|code] [--limit 10]
  run [--config file] [--docker | --trusted-local] [--agents]
  challenge owner/repo [--entry file] [--docker] [--agents]
  optimize coverage|size|simplicity
  review [--preview]                Request routed reviews or inspect inputs offline
  report                            Print HTML report path
  thanks N URL --run ID [--confirm DIGEST]  Preview or publish a GitHub Discussions reply
  annotate --run ID                 Read project decisions as a JSON array on stdin
  find, run, challenge              Save a project report unless --no-project-report
  demo, report, optimize, review    Add --project-report for a local copy
  why candidate                     Show checks and sources
  trace candidate [file]            Follow exact donor files and reasons
  verify                            Check saved snapshots and donor links
  stage candidate new-directory     Export a passing snapshot with notices
  Use --run ID to select an earlier stored run. See README.md for examples.`;
async function main() {
  const options = Object.fromEntries(
    [
      "project-report",
      "no-project-report",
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
      "brief",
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
    "confirm",
    "level",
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
  if (v.level) route({}, v.level);
  if (cmd === "route") {
    check(arg || v.config, "Supply a feature or --config");
    const cfg = v.config
      ? cfgPath === "-"
        ? JSON.parse(fs.readFileSync(0, "utf8").replace(/^\uFEFF/, ""))
        : json(cfgPath)
      : { feature: arg };
    return console.log(JSON.stringify(route(cfg, v.level), null, 2));
  }
  if (cmd === "usage") {
    const { compareUsage } = await import("./lib/usage.mjs");
    return console.log(JSON.stringify(compareUsage(arg, dest), null, 2));
  }
  if (cmd === "agent") {
    check(!v["trusted-local"], "The agent never runs candidates on the host");
    const cfg = v.config
      ? cfgPath === "-"
        ? JSON.parse(fs.readFileSync(0, "utf8").replace(/^\uFEFF/, ""))
        : json(cfgPath)
      : null;
    const { prepare, environmentReport } = await import("./lib/agent.mjs");
    const info = prepare();
    let report, verdict, runId;
    if (cfg) {
      try {
        const { data } = await pipeline(cfg, {
          mode: info.ready ? "docker" : undefined,
          environment: info,
          level: v.level,
          refresh: v.refresh,
        });
        runId = data.id;
        verdict = decision(data);
        report = publishLocal(data.id, data);
        if (
          !data.rows.length ||
          data.errors.length ||
          data.rows.some((r) => r.lab.error)
        )
          process.exitCode = 1;
      } catch (e) {
        console.error("Environment report:", environmentReport(info));
        throw e;
      }
    }
    report ??= environmentReport(info);
    console.log(JSON.stringify({ ...info, runId, verdict, report }, null, 2));
    if (!info.ready) process.exitCode = 1;
    return;
  }
  if (cmd === "finish-windows")
    return (await import("./lib/finish-windows.mjs")).finish();
  if (cmd === "doctor") {
    const { doctor } = await import("./lib/diagnostics.mjs");
    const result = doctor(v.docker);
    console.log(JSON.stringify(result, null, 2));
    if (v.docker && !result.ready) process.exitCode = 1;
    return;
  }
  if (cmd === "browser") {
    check(
      v["trusted-local"] && !v.docker,
      "Browser checks require a reviewed --trusted-local HTML file",
    );
    const { browserCheck } = await import("./lib/browser.mjs");
    const plan =
      cfgPath === "-"
        ? JSON.parse(fs.readFileSync(0, "utf8").replace(/^\uFEFF/, ""))
        : json(cfgPath);
    const result = await browserCheck(arg, plan);
    console.log(JSON.stringify(result, null, 2));
    if (!result.pass) process.exitCode = 1;
    return;
  }
  if (cmd === "storage") return console.log(home);
  if (cmd === "install-skill")
    return console.log((await import("./lib/install.mjs")).install());
  const localReport =
    !v["no-project-report"] &&
    (v["project-report"] || ["find", "run", "challenge"].includes(cmd));
  if (cmd === "thanks") {
    const { thanks } = await import("./lib/thanks.mjs");
    return console.log(
      JSON.stringify(await thanks(v.run, arg, dest, v.confirm), null, 2),
    );
  }
  if (cmd === "annotate")
    return console.log(
      annotate(
        v.run,
        JSON.parse(fs.readFileSync(0, "utf8").replace(/^\uFEFF/, "")),
      ),
    );
  if (cmd === "find") {
    check(!v["local-only"], "find requires public GitHub access");
    const { find, display } = await import("./lib/discovery.mjs");
    const result = await find(arg, {
      level: v.level,
      cache: localReport ? reuseCache(v.refresh) : undefined,
      language: v.language,
      queries: v.query,
      terms: v.term,
      limit: Number(v.limit || 20),
      pages: Number(v.pages ?? 1),
      screenLimit: v.inspect === undefined ? undefined : Number(v.inspect),
      maxFiles: v.files === undefined ? undefined : Number(v.files),
    });
    if (localReport) Object.assign(result, saveDiscovery(result));
    console.log(
      v.brief
        ? JSON.stringify(briefFind(result))
        : v.json
          ? JSON.stringify(result, null, 2)
          : display(result),
    );
    if (result.report && !v.json && !v.brief) console.log(result.report);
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
        level: v.level,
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
    run = await pipeline(cfg, { mode, refresh: v.refresh, level: v.level });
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
    run = await pipeline(config, {
      mode,
      previous: last,
      level: v.level,
      refresh: v.refresh,
    });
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
    if (v.level || !data.routing) data.routing = route(data.config, v.level);
    if (cmd === "review" && v.preview) {
      const preview = previewReview(data);
      if (localReport) {
        const { savePreview } = await import("./lib/project-report.mjs");
        preview.report = savePreview(data, preview);
      }
      return console.log(JSON.stringify(preview, null, 2));
    }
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
  console.log(
    localReport
      ? publishLocal(
          data.id,
          data,
          cmd === "demo"
            ? json(path.join(import.meta.dirname, "demo/decisions.json"))
            : undefined,
        )
      : path.join(dir, "report.html"),
  );
}
main().catch((e) => {
  console.error("Forkenstein:", e.message);
  process.exitCode = 1;
});

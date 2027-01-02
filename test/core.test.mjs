import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { search, fetchSource } from "../lib/github.mjs";
import { review } from "../lib/review.mjs";
import { evaluate, validate, rank } from "../lib/engine.mjs";
import { safe } from "../lib/io.mjs";
import { runLab } from "../lib/lab.mjs";

test("a passing implementation still needs a permitted license and a notice", () => {
  const requirements = [{ id: "x", cases: [{ args: [5], expected: 5 }] }];
  const config = { requirements, licenses: ["MIT"] };
  function decide(license, extra) {
    return evaluate(
      config,
      { id: "fixture" },
      {
        license,
        warnings: [],
        files: { "index.mjs": "export default x=>x", ...extra },
      },
      "trusted",
    );
  }
  assert.equal(decide("MIT", {}).state, "provisional");
  assert.equal(decide("GPL-3.0", { LICENSE: "fixture" }).state, "rejected");
  assert.equal(decide("MIT", { LICENSE: "fixture" }).state, "eligible");
});

test("named async exports, exceptions and object results use host-side expectations", () => {
  const result = runLab(
    {
      "a.mjs":
        "export async function f(n){if(!n)throw Error('zero');return {n}}",
    },
    "a.mjs",
    [
      {
        id: "f",
        cases: [
          { export: "f", args: [2], expected: { n: 2 } },
          { export: "f", args: [0], expected: { n: 0 } },
        ],
      },
    ],
    "trusted",
  );
  assert.deepEqual(
    result.results.map((x) => x.pass),
    [true, false],
  );
});

test("a missing Docker executable leaves checks unverified", () => {
  const old = process.env.PATH;
  try {
    process.env.PATH = "";
    const result = runLab(
      { "a.mjs": "export default ()=>1" },
      "a.mjs",
      [{ id: "f", cases: [{ args: [], expected: 1 }] }],
      "docker",
    );
    assert.ok(result.error);
    assert.deepEqual(result.results, []);
  } finally {
    process.env.PATH = old;
  }
});
const cli = path.resolve(import.meta.dirname, "../cli.mjs");
function workspace(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "forkenstein-test-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const run = (...args) =>
    spawnSync(process.execPath, [cli, ...args], {
      cwd,
      env: { ...process.env, FORKENSTEIN_HOME: path.join(cwd, ".forkenstein") },
      encoding: "utf8",
      windowsHide: true,
    });
  const read = (p) => fs.readFileSync(path.join(cwd, p), "utf8");
  const latest = () =>
    ".forkenstein/runs/" + JSON.parse(read(".forkenstein/latest.json")).id;
  const data = () => JSON.parse(read(latest() + "/run.json"));
  return { cwd, run, read, latest, data };
}
test("demo compares real modules and exports the passing assembly with both licenses", (t) => {
  const { run, data, read, latest, cwd } = workspace(t);
  assert.equal(run("demo").status, 0);
  const [a, b, c] = data().rows;
  assert.deepEqual([a.score, b.score, c.score], [100, 66.67, 33.33]);
  assert.equal(c.state, "rejected");
  assert.equal(a.notices.length, 2);
  assert.equal(run("verify").status, 0);
  assert.equal(
    JSON.parse(run("trace", "combined", "leaf.mjs").stdout)[0][1].file,
    "index.mjs",
  );
  assert.match(read(latest() + "/decision.md"), /suffix/);
  assert.equal(run("stage", "simple", "bad").status, 1);
  assert.equal(run("stage", "combined", "out").status, 0);
  assert.equal(JSON.parse(read("out/FORKENSTEIN.json")).parts.length, 3);
  assert.equal(run("stage", "combined", "out").status, 1);
  fs.appendFileSync(
    path.join(cwd, latest(), "sources/combined/index.mjs"),
    " ",
  );
  assert.match(run("stage", "combined", "next").stderr, /Snapshot changed/);
  assert.equal(run("verify").status, 1);
});
test("challenge retains frozen assembly evidence even when new source is unavailable", (t) => {
  const { run, data, cwd } = workspace(t);
  run("demo");
  const prior = data();

  const result = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `globalThis.fetch=async()=>{throw Error("offline")};process.argv=["node","cli","challenge","owner/other"];await import(${JSON.stringify(new URL("../cli.mjs", import.meta.url).href)})`,
    ],
    {
      cwd,
      encoding: "utf8",
      env: { ...process.env, FORKENSTEIN_HOME: path.join(cwd, ".forkenstein") },
    },
  );
  assert.equal(result.status, 1);
  assert.equal(data().previousRun, prior.id);
  assert.deepEqual(
    data().rows.map((r) => r.digest),
    prior.rows.map((r) => r.digest),
  );
  assert(data().rows.every((r) => r.state === "baseline"));
});
test("constraints reject missing mandatory criteria and traversal", () => {
  assert.throws(() =>
    validate({
      feature: "x",
      requirements: [{ id: "x", label: "y", required: false }],
    }),
  );
  for (const p of [
    "../a",
    "C:/file",
    "foo/.git/config",
    "a\\b",
    "CON",
    "a/./c",
  ])
    assert.throws(() => safe(".", p));
});
test("README claims and code hits alone never verify behavior", () => {
  const config = {
    requirements: [
      { id: "A", terms: ["docs"] },
      { id: "B", terms: ["code"] },
    ],
    licenses: ["MIT"],
  };
  const r = evaluate(
    config,
    { id: "x" },
    {
      files: { "README.md": "docs", "file.js": "code", LICENSE: "license" },
      license: "MIT",
      warnings: [],
    },
  );
  assert.deepEqual(
    r.coverage.map((x) => x.status),
    ["claimed", "inspected"],
  );
  assert.equal(r.state, "provisional");
  assert.equal(r.score, 0);
});
test("query modes deduplicate results and preserve partial failures", async () => {
  const data = await search(
    {
      queries: [
        { q: "a" },
        { q: "b", mode: "code" },
        { q: "c", mode: "issues" },
      ],
    },
    async (route) => {
      if (route.startsWith("/search/code")) throw Error("token needed");
      return { items: [{ full_name: "owner/name" }] };
    },
  );
  assert.equal(data.found.length, 1);
  assert.equal(data.found[0].hits.length, 2);
  assert.equal(data.warnings.length, 1);
});
test("fetch pins raw URLs and ignores symlinks", async () => {
  const sha = "a".repeat(40);
  const src = await fetchSource(
    { repo: "a/b" },
    { feature: "index" },
    async (url, raw) => {
      if (raw) {
        assert.ok(url.includes(sha));
        return "abc";
      }
      if (url.includes("/commits/")) return { sha };
      if (url.includes("/trees/"))
        return {
          tree: ["index.js", "other.js"].map((path, i) => ({
            type: "blob",
            path,
            size: 3,
            mode: i ? "120000" : "100644",
          })),
        };
      return { default_branch: "main" };
    },
  );
  assert.deepEqual(Object.keys(src.files), ["index.js"]);
});
test("deep review launches three concurrent calls with role-specific evidence", async () => {
  let active = 0,
    peak = 0;
  const p = new Set();
  const output = await review(
    {
      config: {
        level: "deep",
        requirements: [{ id: "core", cases: [{ args: [1], expected: 2 }] }],
      },
      rows: [],
      discovery: { queries: ["sample"] },
    },
    async (role, input) => {
      peak = Math.max(peak, ++active);
      p.add(input);
      await new Promise((r) => setTimeout(r, 10));
      active--;
      return role;
    },
  );
  assert.equal(peak, 3);
  assert.equal(p.size, 3);
  assert.deepEqual(output, ["Scout", "Integrator", "Verifier"]);
});
test("HTML treats hostile labels as text, init refuses overwrite", (t) => {
  const { run, read, cwd, latest } = workspace(t);
  assert.equal(run("init", "x").status, 0);
  assert.equal(run("init", "x").status, 1);
  const cfg = JSON.parse(read("forkenstein.json"));
  cfg.queries = [];
  cfg.localOnly = true;
  cfg.feature = "<script>alert(1)</script>";
  fs.writeFileSync(path.join(cwd, "forkenstein.json"), JSON.stringify(cfg));
  assert.equal(run("run").status, 1);
  assert.ok(!read(latest() + "/report.html").includes(cfg.feature));
});
test("ranking priority cannot promote failed candidates", () => {
  const rows = [
    { state: "rejected", bytes: 1 },
    { state: "eligible", bytes: 200 },
    { state: "eligible", bytes: 20 },
  ];
  assert.equal(rank(rows, "size")[0].bytes, 20);
});

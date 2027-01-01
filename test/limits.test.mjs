import test from "node:test";
import assert from "node:assert/strict";
import { search, fetchSource } from "../lib/github.mjs";
import { references, expansions } from "../lib/matching.mjs";
import { analyze, walkGraph } from "../lib/graph.mjs";
import { runLab } from "../lib/lab.mjs";
import { sliceSymbol } from "../lib/slice.mjs";
import { angularDraft } from "../lib/port.mjs";
import { decision } from "../lib/decision.mjs";
import { licenseIssues, evaluate } from "../lib/engine.mjs";
import { spawnSync } from "node:child_process";
test("exact definitions outrank adapters and calls", () => {
  const hits = references(
    {
      files: {
        "src/Bridge.php": "return new Slugify();",
        "src/Slugify.php":
          "class Slugify {\npublic function slugify($value) {}\n}",
      },
    },
    ["slugify"],
  );
  assert.equal(hits[0].file, "src/Slugify.php");
  assert.equal(hits[0].line, 2);
  assert(hits[0].definition);
});
const sha = "a".repeat(40);
test("pagination keeps global rank and records partial failure", async () => {
  const result = await search(
    { queries: [{ q: "sortable" }], limit: 1, pages: 3 },
    async (route) => {
      const page = new URL(route, "https://example.com").searchParams.get(
        "page",
      );
      if (page === "3") throw Error("rate limit");
      return { total_count: 4, items: [{ full_name: "a/r" + page }] };
    },
  );
  assert.equal(result.found[1].hits[0].rank, 2);
  assert.deepEqual(result.warnings, ["rate limit"]);
  assert(expansions("سحب وإفلات").includes("sortable"));
});
test("license evidence comes from pinned text and nested terms request review", async () => {
  const get = (route, raw) => {
    if (raw) return "MIT";
    if (route.includes("/trees/"))
      return { tree: [{ path: "LICENSE", size: 3, type: "blob" }] };
    if (route.endsWith("license?ref=" + sha))
      return {
        path: "LICENSE",
        encoding: "base64",
        content: "TUlU",
        license: { spdx_id: "MIT" },
      };
    return { license: { spdx_id: "ISC" } };
  };
  const spec = { repo: "a/b", ref: sha };
  assert.equal((await fetchSource(spec, {}, get)).license, "MIT");
  assert.equal(
    (await fetchSource(spec, {}, (r, raw) => (raw ? "bad" : get(r)))).license,
    "UNKNOWN",
  );
  assert.equal(
    licenseIssues(
      { "a/LICENSE": "MIT", "x.py": "# SPDX-License-Identifier: ISC" },
      "MIT",
    ).length,
    2,
  );
});
test("Python, Go and Rust resolve sampled file references", () => {
  const graph = analyze({
    "main.py": "from helper import add",
    "helper.py": "def add(): pass",
    "go.mod": "module example.com/m",
    "main.go": 'package main\nimport "example.com/m/foo"\nfunc main() {}',
    "foo/add.go": "package foo\nfunc Add() {}",
    "src/lib.rs": "mod helper;",
    "src/helper.rs": "pub fn sum() {}",
  });
  for (const [name, to] of [
    ["main.py", "helper.py"],
    ["main.go", "foo/add.go"],
    ["src/lib.rs", "src/helper.rs"],
  ])
    assert(walkGraph(graph, name).files.includes(to), JSON.stringify(graph));
  for (const name of ["add", "Add", "sum"])
    assert(graph.symbols.some((x) => x.symbol === name));
});
const cases = [
  { id: "normal", cases: [{ export: "twice", args: [2], expected: 4 }] },
  {
    id: "error",
    cases: [{ export: "twice", args: [-1], throws: "TypeError" }],
  },
];
const ts =
  "// Copyright holder\nfunction helper(x:number){return x+x}\nexport function twice(x:number){if(x<0)throw new TypeError();return helper(x)}\nexport function unused(){}";
test("slice retains helpers and notices, runs TS and checks actual exceptions", () => {
  const { code, transform } = sliceSymbol("a.mts", ts, "twice");
  assert.match(code, /Copyright holder/);
  assert.doesNotMatch(code, /unused/);
  assert.deepEqual(transform.retained, ["twice", "helper"]);
  const lab = runLab({ "a.mts": code }, "a.mts", cases, "trusted");
  assert.equal(lab.results.filter((t) => t.pass).length, 2, lab.error);
  assert.throws(() =>
    sliceSymbol("x.js", "doIt();\nfunction main(){}", "main"),
  );
  assert.equal(
    runLab(
      { "a.mjs": "export function other(){}" },
      "a.mjs",
      [cases[1]],
      "trusted",
    ).results.length,
    0,
  );
});
const python =
  process.env.FORKENSTEIN_PYTHON ||
  (process.platform === "win32" ? "python" : "python3");
test(
  "Python worker handles values and exceptions",
  { skip: spawnSync(python, ["--version"]).status !== 0 },
  () => {
    const { code } = sliceSymbol(
      "main.py",
      "def twice(x):\n    if x<0: raise TypeError()\n    return 2*x\ndef unused(): pass",
      "twice",
    );
    assert.doesNotMatch(code, /unused/);
    const lab = runLab({ "main.py": code }, "main.py", cases, "trusted");
    assert.equal(lab.results.filter((t) => t.pass).length, 2, lab.error);
  },
);
test("port accepts simple text and refuses directives, logic and expressions", () => {
  const source =
    "@Component({template:'<h1 class=\"title\">Hello {{name}}</h1>'}) export class Greeting { @Input() name!: string; }";
  assert.match(angularDraft(source), /className="title">Hello \{name\}/);
  for (const invalid of [
    source.replace("class=", "*ngIf="),
    source.replace("{{name}}", "{{name | uppercase}}"),
    source.replace("@Input()", "method(){} @Input()"),
  ])
    assert.throws(() => angularDraft(invalid));
});
test("only matching pinned test results support a GitHub verdict", () => {
  const config = {
    githubOnly: true,
    licenses: ["MIT"],
    requirements: [cases[0]],
  };
  const row = evaluate(
    config,
    { id: "candidate", repo: "a/b" },
    {
      sha,
      url: "https://github.com/a/b/blob/" + sha + "/",
      files: {
        LICENSE: "MIT",
        "index.mjs": "export function twice(x){return 2*x}",
      },
      licensePath: "LICENSE",
      license: "MIT",
      warnings: [],
    },
    "trusted",
  );
  const data = { config, rows: [row], discovery: { warnings: [] }, errors: [] };
  assert.equal(decision(data).winner, null);
  row.lab.mode = "docker"; // Simulated recorded mode, no external execution.
  assert.equal(decision(data).winner, "candidate");
  assert.equal(
    decision({ ...data, rows: [row, { ...row, id: "other" }] }).status,
    "tie",
  );
  const challenger = {
    ...row,
    id: "rival",
    repo: "other/source",
    sha: "b".repeat(40),
    state: "rejected",
    missing: ["normal"],
  };
  assert.equal(decision({ ...data, rows: [row, challenger] }).compared, true);
  assert.equal(
    decision({ ...data, rows: [row, { ...challenger, origin: row.repo }] })
      .compared,
    false,
  );
  row.lab.results[0].value = 3;
  assert.equal(decision(data).winner, null);
  config.requirements.push({ id: "visual", label: "Review layout" });
  assert.equal(decision(data).manual[0].id, "visual");
});

import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { spawnSync, execFileSync } from "node:child_process";
import { analyze, walkGraph, selectFeature } from "../lib/graph.mjs";
import { rank, evaluate } from "../lib/engine.mjs";
import { runLab } from "../lib/lab.mjs";
import { screen, assessSample } from "../lib/selection.mjs";
import { inventory, scan } from "../lib/supply.mjs";
import { connection } from "../lib/connect.mjs";
import { fetchSource } from "../lib/github.mjs";
test("host templates resolve the actual Node, server and project paths", () => {
  for (const client of [
    "claude",
    "cursor",
    "opencode",
    "copilot",
    "gemini",
    "windsurf",
  ]) {
    const settings = connection(client, root);
    const server = (settings.mcpServers || settings.servers || settings.mcp)
      .forkenstein;
    const args = Array.isArray(server.command)
      ? server.command
      : [server.command, ...server.args];
    assert.deepEqual(args, [
      process.execPath,
      path.join(root, "mcp.mjs"),
      root,
    ]);
  }
});
test("GitHub sampling follows an import ahead of unrelated modules", async () => {
  const files = {
    "main.js": "import './support.js'",
    "other.js": "x",
    "support.js": "export default 2",
  };
  const source = await fetchSource(
    { repo: "example/project", entry: "main.js", ref: "a".repeat(40) },
    { feature: "other", maxFiles: 2 },
    async (url, raw) =>
      raw
        ? files[url.split("/").at(-1)]
        : url.includes("/trees/")
          ? {
              tree: Object.entries(files).map(([path, code]) => ({
                path,
                type: "blob",
                size: code.length,
              })),
            }
          : {},
  );
  assert.deepEqual(Object.keys(source.files), ["main.js", "support.js"]);
});
const root = path.resolve(import.meta.dirname, "..");
function fixture(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "forkenstein-qa-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const run = (...args) =>
    execFileSync(process.execPath, [path.join(root, "cli.mjs"), ...args], {
      cwd,
      encoding: "utf8",
      stdio: "pipe",
      windowsHide: true,
    });
  const read = (...args) => JSON.parse(run(...args));
  const write = (k, x) =>
    fs.writeFileSync(
      path.join(cwd, k),
      typeof x === "string" ? x : JSON.stringify(x),
    );
  return { cwd, run, read, write };
}
test("NaN, infinite numbers and dropped fields cannot pass JSON tests", () => {
  const cases = [null, null, {}].map((expected, i) => ({
    args: [i],
    expected,
  }));
  const lab = runLab(
    { "a.mjs": "export default i=>[NaN,Infinity,{omitted:undefined}][i]" },
    "a.mjs",
    [{ id: "a", cases }],
    "trusted",
  );
  assert.equal(lab.results.length, 3);
  assert(lab.results.every((t) => !t.pass));
});
test("ranking uses unrounded weights and separates notice bytes", () => {
  const cfg = {
    licenses: ["MIT"],
    requirements: [
      { id: "first", weight: 99999, cases: [{ args: [1], expected: 1 }] },
      {
        id: "last",
        weight: 1,
        required: false,
        cases: [{ args: [2], expected: 2 }],
      },
    ],
  };
  const rows = ["a", "z"].map((id, i) =>
    evaluate(
      cfg,
      { id },
      {
        files: {
          LICENSE: "x".repeat(i ? 500 : 1),
          "index.mjs": i ? "export default x=>x" : "export default x=>1",
        },
        license: "MIT",
        warnings: [],
      },
      "trusted",
    ),
  );
  assert.equal(rows[0].codeBytes, rows[1].codeBytes);
  assert(rows[0].score < 100);
  assert.equal(rank(rows)[0].id, "z");
});
test("AST handles JS, TS, JSX, cycles, packages, re-exports and reverse impact", () => {
  const graph = analyze({
    "start.tsx": "import {Pane} from './panel'; export const App=()=> <Pane/>",
    "panel.ts": "export {Panel as Pane} from './widget';",
    "widget.jsx":
      "import './panel'; import '@scope/lib/feature';export function Panel(){return <div/>}",
    "unused.cjs": "require('node:path'); require('dep');require(variable)",
  });
  assert.deepEqual(selectFeature(graph, "App").files, [
    "start.tsx",
    "panel.ts",
    "widget.jsx",
  ]);
  assert.deepEqual(walkGraph(graph, "Panel", true).files, [
    "widget.jsx",
    "panel.ts",
    "start.tsx",
  ]);
  assert.deepEqual(graph.packages, ["@scope/lib", "dep"]);
  assert.equal(graph.issues[0].reason, "dynamic module path");
});
test("metadata round considers later hits, static round records matched requirements", () => {
  const found = Array.from({ length: 60 }, (_, i) => ({
    repo: "x/p" + i,
    hits: [],
    description: i === 59 ? "drag keyboard" : "",
  }));
  const cfg = {
    feature: "drag",
    requirements: [{ terms: ["keyboard"], id: "kbd" }],
    licenses: ["MIT"],
  };
  const [a] = screen(found, cfg, new Set());
  assert.equal(a.item.repo, "x/p59");
  assessSample(a, { files: { "f.js": "keyboard()" }, license: "MIT" }, cfg);
  assert.deepEqual(a.requirements, ["kbd"]);
});
test("supply audit distinguishes unlocked packages and incomplete OSV responses", async () => {
  const items = inventory(
    {
      "package.json": JSON.stringify({
        scripts: { prepare: "test" },
        dependencies: { foo: "1.2.3", bar: "^2" },
      }),
    },
    { packages: ["hidden"] },
  );
  assert.equal(items.sbom.components.length, 3);
  assert.deepEqual(items.scripts, ["prepare"]);
  const result = await scan(items, async (url, opt) => {
    assert.equal(JSON.parse(opt.body).queries.length, 1);
    return {
      ok: true,
      json: async () => ({ results: [{ vulns: [{ id: "OSV-test" }] }] }),
    };
  });
  assert.equal(result.findings[0].ids[0], "OSV-test");
  assert.equal(
    (await scan(items, async () => ({ ok: false, status: 503 }))).status,
    "incomplete",
  );
});
test("cache, native baseline, confidence, genome, extraction and rollback", (t) => {
  const { cwd, run, read, write } = fixture(t);
  run("demo", "--alternatives");
  run("demo", "--alternatives");
  assert.equal(read("tournament").scope.cacheHits, 4);
  assert.equal(read("genome", "combined").shares.length, 2);
  assert.equal(read("confidence")[0].evidencePercent, 100);
  assert.equal(
    read("alternatives").find((r) => r.strategy === "native").bestEligible,
    "native-basename",
  );
  run("optimize", "size");
  assert.equal(read("confidence")[0].candidate, "native-basename");
  run("extract", "combined", "--out", "result", "--trusted-local");
  assert.equal(fs.existsSync(path.join(cwd, "result", "leaf.mjs")), true);
  assert(fs.existsSync(read("undo", "result").movedTo));
  run("stage", "combined", "result");
  write("result/changes.txt", "my change");
  assert.throws(() => run("undo", "result"), /Export changed/);
  assert(fs.existsSync(path.join(cwd, "result", "changes.txt")));
});
test("court can reverse measured ordering without overwriting original run", (t) => {
  const { run, read, write } = fixture(t);
  run("demo", "--alternatives");
  const first = run("report");
  write("cases.json", {
    requirements: [
      {
        id: "drive",
        label: "Windows drive root",
        cases: [{ args: ["C:\\"], expected: "" }],
      },
    ],
  });
  const next = read("court", "--cases", "cases.json", "--trusted-local");
  assert.equal(next.before, null); // Combined and native tied on the original contract.
  assert.equal(next.after, "native-basename");
  assert.notEqual(run("report"), first);
  assert(fs.existsSync(first.trim()));
});
test("preview uses detached HEAD, runs target tests and cleans up", (t) => {
  const { cwd, run, read, write } = fixture(t);
  const git = (...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  git("init", "-q");
  write(
    "feature.test.mjs",
    "import leaf from './vendor/forkenstein-feature/index.mjs';import assert from 'node:assert';assert.equal(leaf('a/b'),'b')",
  );
  write("package.json", {
    scripts: { build: "node --check vendor/forkenstein-feature/index.mjs" },
  });
  git("add", "feature.test.mjs", "package.json");
  git(
    "-c",
    "user.email=qa@example.invalid",
    "-c",
    "user.name=QA",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-qm",
    "fixture",
  );
  run("demo");
  const result = read(
    "transplant",
    "combined",
    "--preview",
    "--trusted-local",
    "--project-tests",
    "--build",
  );
  assert.equal(result.build.exit, 0);
  assert.equal(result.workspace, "detached HEAD");
  assert.equal(result.projectTests.exit, 0);
  assert.equal(
    git("worktree", "list", "--porcelain").match(/^worktree /gm).length,
    1,
  );
  assert(!fs.existsSync(path.join(cwd, "vendor")));
});
test("stdio MCP handshake and saved evidence are read-only", (t) => {
  const { cwd, run } = fixture(t);
  run("demo");
  const input =
    [
      "initialize",
      "notifications/initialized",
      "tools/list",
      "tools/call",
      "tools/call",
    ]
      .map((method, i) =>
        JSON.stringify({
          jsonrpc: "2.0",
          method,
          id: i === 1 ? undefined : i,
          params: { name: i === 3 ? "summary" : "stage" },
        }),
      )
      .join("\n") + "\n";
  const p = spawnSync(process.execPath, [path.join(root, "mcp.mjs"), cwd], {
    cwd,
    input,
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(p.status, 0, p.stderr);
  const res = p.stdout
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l).result);
  assert.equal(res.length, 4);
  assert.equal(res[1].tools.length, 8);
  assert.equal(JSON.parse(res[2].content[0].text).rows[0].id, "combined");
  assert(res[3].isError);
});

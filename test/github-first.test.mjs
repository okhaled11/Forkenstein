import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { find } from "../lib/discovery.mjs";
import { evaluate, rank } from "../lib/engine.mjs";
const root = path.resolve(import.meta.dirname, "..");
const sha = "a".repeat(40);
function fake(route, raw) {
  if (raw)
    return 'export function slugify(s){\nreturn s.normalize().replace(/ /g,"-")\n}';
  if (route.startsWith("/search/"))
    return {
      items: [{ full_name: "x/slugify", description: "JS slugify" }],
      total_count: 1,
    };
  if (route.includes("/commits/")) return { sha };
  if (route.includes("/trees/"))
    return {
      tree: [{ path: "index.js", size: fake("", true).length, type: "blob" }],
    };
  return { default_branch: "main", license: { spdx_id: "MIT" } };
}
test("find uses multiple searches and preserves distinct evidence lines from one file", async () => {
  const r = await find("slugify", {
    terms: ["normalize", "slugify"],
    get: fake,
  });
  assert(r.queries.length > 1);
  assert.equal(r.found, 1);
  assert.deepEqual(r.matches[0].matched, ["normalize", "slugify"]);
  assert.deepEqual(r.matches[0].evidence.map((h) => h.line).sort(), [1, 2]);
  assert(
    r.matches[0].evidence.every((h) =>
      h.url.includes("/blob/" + sha + "/index.js#L"),
    ),
  );
});
test("mirrors with the same pinned revision count once", async () => {
  const r = await find("slugify", {
    get: (route, raw) =>
      route.startsWith("/search/")
        ? { items: [{ full_name: "x/slugify" }, { full_name: "copy/slugify" }] }
        : fake(route, raw),
  });
  assert.equal(r.inspected, 2);
  assert.equal(r.matches.length, 1);
  assert.match(r.excluded[0].reason, /Duplicate/);
});
test("API errors do not produce invented results", async () => {
  const r = await find("slugify", {
    get: async () => {
      throw Error("offline");
    },
  });
  assert.equal(r.matches.length, 0);
  assert(r.warnings.includes("offline"));
});
test("local, runtime and assembled code cannot outrank a GitHub donor even after passing", () => {
  const cfg = {
    githubOnly: true,
    licenses: ["MIT"],
    requirements: [{ id: "x", cases: [{ args: [1], expected: 1 }] }],
  };
  const sample = {
    files: { LICENSE: "MIT", "index.mjs": "export default x=>x" },
    warnings: [],
    license: "MIT",
  };
  const row = evaluate(
    cfg,
    { id: "remote", repo: "org/name" },
    { ...sample, sha, url: "https://github.com/org/name/blob/" + sha + "/" },
  );
  for (const data of [
    { local: "mine" },
    { native: true },
    { parts: [{ from: "something" }] },
  ]) {
    const c = evaluate(cfg, { id: "mine" }, { ...sample, ...data }, "trusted");
    assert.equal(c.score, 100);
    assert.equal(c.state, "baseline");
    for (const priority of ["size", "coverage", "simplicity"])
      assert.equal(rank([c, row], priority)[0].id, "remote");
  }
});
test("one-time skill installer and stdin evaluation keep the project clean", (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "forkenstein-clean-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const cwd = path.join(tmp, "user-project");
  fs.mkdirSync(cwd);
  const env = {
    ...process.env,
    CODEX_HOME: path.join(tmp, "codex"),
    FORKENSTEIN_HOME: path.join(tmp, "storage"),
  };
  const cli = path.join(root, "cli.mjs");
  const invoke = (args, input) =>
    spawnSync(process.execPath, args, {
      cwd,
      env,
      input,
      encoding: "utf8",
      windowsHide: true,
    });
  assert.equal(invoke([cli, "install-skill"]).status, 0);
  assert.match(invoke([cli, "install-skill"]).stdout, /Already installed/);
  const installed = path.join(
    env.CODEX_HOME,
    "skills",
    "forkenstein",
    "cli.mjs",
  );
  assert.equal(invoke([installed, "demo"]).status, 0);
  const cfg = JSON.stringify({
    feature: "file name",
    licenses: ["MIT"],
    requirements: [{ id: "x", label: "x" }],
    alternatives: true,
  });
  const result = invoke([installed, "run", "--config", "-"], cfg);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Provide GitHub/);
  assert.deepEqual(fs.readdirSync(cwd), []);
});

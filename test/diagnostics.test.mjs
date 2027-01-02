import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { page } from "../lib/brief.mjs";
import { doctor } from "../lib/diagnostics.mjs";

test("doctor recognizes an npm root without running project code", () => {
  assert(doctor().targets.includes("JavaScript"));
  assert.equal(doctor().ready, undefined);
});

test("only visual reports permit embedded screenshots", () => {
  assert.match(page("a", "b", "c", "", true), /img-src data:/);
  assert.doesNotMatch(page("a", "b", "c", ""), /img-src data:/);
});

test("browser runner requires explicit local trust", () => {
  const cli = path.resolve(import.meta.dirname, "../cli.mjs");
  const result = spawnSync(process.execPath, [cli, "browser", "index.html"], {
    encoding: "utf8",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /trusted-local/);
});

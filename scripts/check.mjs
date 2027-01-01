import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
const root = path.resolve(import.meta.dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const pkg = JSON.parse(read("package.json"));
for (const [file, digest] of Object.entries(
  JSON.parse(read("vendor/manifest.json")).files,
)) {
  assert.equal(
    createHash("sha256")
      .update(fs.readFileSync(path.join(root, "vendor", file)))
      .digest("hex"),
    digest,
    file,
  );
}
for (const client of [
  "claude",
  "copilot",
  "opencode",
  "cursor",
  "gemini",
  "windsurf",
])
  JSON.parse(read("integrations/" + client + ".json"));
assert.equal(pkg.license, "MIT");
assert(read("LICENSE").includes(pkg.author));
assert(read("NOTICE").includes(pkg.author));
assert(read("CHANGELOG.md").includes(pkg.version));
for (const name of [
  "README.md",
  "CONTRIBUTING.md",
  "ARCHITECTURE.md",
  "SECURITY.md",
  "RELEASING.md",
]) {
  for (const match of read(name).matchAll(/\]\(([^)]+)\)/g)) {
    const href = match[1].split("#")[0];
    if (href && !href.includes("://"))
      assert(fs.existsSync(path.resolve(root, path.dirname(name), href)), href);
  }
}
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "forkenstein-release-"));
try {
  const run = (...args) =>
    execFileSync(process.execPath, [path.join(root, "cli.mjs"), ...args], {
      cwd,
      encoding: "utf8",
    });
  run("demo");
  assert.equal(JSON.parse(run("verdict")).winner, "combined");
  assert.throws(() => run("verdict", "--claim", "combined"));
  assert.throws(() => run("verdict", "--require-comparison"));
  assert.equal(JSON.parse(run("verify")).length, 3);
  assert.equal(
    JSON.parse(run("trace", "combined", "leaf.mjs"))[0][1].candidate,
    "simple",
  );
  run("stage", "combined", "output");
  assert.equal(JSON.parse(run("genome", "combined")).shares.length, 2);
  assert.equal(
    JSON.parse(
      fs.readFileSync(path.join(cwd, "output/FORKENSTEIN.json"), "utf8"),
    ).provenance.length,
    3,
  );
  console.log(
    "Release metadata, documentation links and offline smoke test passed.",
  );
} finally {
  fs.rmSync(cwd, { recursive: true, force: true });
}

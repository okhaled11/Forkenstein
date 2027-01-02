import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { project } from "./io.mjs";
import { runLab } from "./lab.mjs";

export const browserModule = path.join(
  process.env.LOCALAPPDATA || process.env.HOME || ".",
  "Forkenstein",
  "Browser",
  "node_modules",
  "playwright-core",
  "index.mjs",
);

export function doctor(test = false) {
  const { runtime, os, markers, engines } = project();
  const files = fs
    .readdirSync(".", { withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => f.name);
  const targets = Object.entries({
    JavaScript: /\.(cjs|js|mjs)$|^package\.json$/i,
    TypeScript: /\.(ts|mts|cts)$|^tsconfig\.json$/i,
    Python: /\.py$|^(pyproject\.toml|requirements\.txt)$/i,
    HTML: /\.html?$/i,
    Go: /^go\.mod$|\.go$/i,
    Rust: /^Cargo\.toml$|\.rs$/i,
  })
    .filter(([, re]) => files.some((f) => re.test(f)))
    .map(([name]) => name);
  const info = {
    runtime,
    os,
    markers,
    engines,
    targets,
    playwright: fs.existsSync(browserModule),
    supportedLabs: ["JavaScript", "TypeScript", "Python"],
  };
  if (!test) return info;
  const inspect = (...args) =>
    spawnSync("docker", args, {
      encoding: "utf8",
      windowsHide: true,
      timeout: 12000,
    });
  const engine = inspect("info", "--format", "{{.OSType}}");
  if (engine.status !== 0 || engine.stdout.trim() !== "linux")
    return {
      ...info,
      ready: false,
      action:
        engine.error?.code === "ENOENT"
          ? "Install Docker and reopen your terminal"
          : "Start Docker Desktop in Linux container mode and check WSL 2",
    };
  const missing = ["node:22-alpine", "python:3.13-alpine"].filter(
    (i) => inspect("image", "inspect", i).status !== 0,
  );
  const tests = [];
  for (const [name, body] of [
    ["smoke.mjs", "export function plus(x){return x+1}"],
    ["smoke.mts", "export function plus(x:number){return x+1}"],
    ["smoke.py", "def plus(x): return x+1"],
  ]) {
    if (
      missing.includes(
        name.endsWith(".py") ? "python:3.13-alpine" : "node:22-alpine",
      )
    )
      continue;
    const lab = runLab(
      { [name]: body },
      name,
      [{ id: "smoke", cases: [{ export: "plus", args: [41], expected: 42 }] }],
      "docker",
    );
    tests.push({ name, pass: lab.results[0]?.pass === true, error: lab.error });
  }
  return {
    ...info,
    ready: !missing.length && tests.every((t) => t.pass),
    actions: missing.map((i) => "docker pull " + i),
    tests,
  };
}

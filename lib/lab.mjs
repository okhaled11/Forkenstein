import { spawnSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { check, safe } from "./io.mjs";

// The child receives inputs only. Expected outputs stay in the host process.
function worker() {
  const fs = require("node:fs"),
    path = require("node:path");
  const data = JSON.parse(fs.readFileSync(0, "utf8"));
  for (const [name, body] of Object.entries(data.files)) {
    fs.mkdirSync(path.dirname(name), { recursive: true });
    fs.writeFileSync(name, body, { flag: "wx" });
  }
  (async () => {
    const api = await import(
      require("node:url").pathToFileURL(path.resolve(data.entry)).href
    );
    const output = [];
    for (const item of data.calls) {
      try {
        const start = performance.now();
        const value = await api[item.fn](...item.args);
        const encoded = JSON.stringify(value);
        if (
          encoded === undefined ||
          !require("node:util").isDeepStrictEqual(value, JSON.parse(encoded))
        )
          throw Error("Output cannot be represented faithfully as JSON");
        output.push({
          value: JSON.parse(encoded),
          ms: performance.now() - start,
        });
      } catch (e) {
        output.push({ error: String(e).slice(0, 300) });
      }
    }
    process.stdout.write(JSON.stringify(output));
  })().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
export function runLab(files, entry, requirements, mode) {
  const cases = requirements.flatMap((r) =>
    (r.cases || []).map((c) => ({ ...c, id: r.id })),
  );
  if (!cases.length || !mode) return { mode: "inspection", results: [] };
  if (!entry || !Object.hasOwn(files, entry))
    return { mode, results: [], error: "Set entry to an included JS module" };
  const script = "(" + worker.toString() + ")()";
  const docker = mode === "docker";
  check(docker || mode === "trusted", "Unknown lab");
  const cwd = mkdtempSync(path.join(tmpdir(), "forkenstein-"));
  const name = "forkenstein-" + crypto.randomUUID();
  const flags = [
    "run",
    "--name",
    name,
    "--rm",
    "-i",
    "--pull=never",
    "--network=none",
    "--read-only",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--memory=256m",
    "--cpus=1",
    "--pids-limit=64",
    "--user=65534:65534",
    "--tmpfs=/work:rw,noexec,nosuid,size=48m,mode=1777",
    "-w",
    "/work",
    "node:22-alpine",
    "node",
  ];
  const start = Date.now();
  try {
    for (const file of Object.keys(files)) safe(cwd, file);
    const child = spawnSync(
      docker ? "docker" : process.execPath,
      [...(docker ? flags : []), "--input-type=commonjs", "-e", script],
      {
        cwd,
        env: docker ? process.env : { SystemRoot: process.env.SystemRoot },
        input: JSON.stringify({
          files,
          entry,
          calls: cases.map((c) => ({
            fn: c.export || "default",
            args: c.args,
          })),
        }),
        encoding: "utf8",
        timeout: docker ? 25000 : 5000,
        maxBuffer: 1024 * 1024,
        windowsHide: true,
      },
    );
    if (docker && child.error)
      spawnSync("docker", ["rm", "-f", name], {
        timeout: 4000,
        windowsHide: true,
      });
    check(
      child.status === 0,
      child.error?.message || child.stderr.slice(-800) || "Lab stopped",
    );
    const observed = JSON.parse(child.stdout);
    check(
      Array.isArray(observed) && observed.length === cases.length,
      "Invalid lab output",
    );
    return {
      mode,
      elapsedMs: Date.now() - start,
      results: cases.map((c, i) => ({
        id: c.id,
        args: c.args,
        fn: c.export || "default",
        expected: c.expected,
        value: observed[i]?.value,
        error: observed[i]?.error,
        ms: observed[i]?.ms,
        pass:
          !observed[i]?.error &&
          isDeepStrictEqual(observed[i]?.value, c.expected),
      })),
    };
  } catch (e) {
    return { mode, error: e.message, results: [] };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

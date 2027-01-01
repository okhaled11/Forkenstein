import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  check,
  root,
  home,
  safe,
  save,
  hash,
  snapshot,
  legal,
  json,
} from "./io.mjs";
import { sourceFiles, trace } from "./provenance.mjs";
import { sliceSymbol } from "./slice.mjs";
import { selectFeature, analyze, walkGraph } from "./graph.mjs";
import { runLab } from "./lab.mjs";
export function hostAllowed(data, row, seen = new Set()) {
  if (!row || seen.has(row.id) || row.repo || row.url) return false;
  if (row.parts)
    return row.parts.every((p) =>
      hostAllowed(
        data,
        data.rows.find((r) => r.id === p.from),
        new Set([...seen, row.id]),
      ),
    );
  return Boolean(row.local || row.native);
}
export function plan(dir, data, row, query, symbol = false) {
  const files = sourceFiles(dir, row);
  let choice = symbol
    ? walkGraph(row.graph, query)
    : selectFeature(row.graph, query || row.entry || "");
  if (symbol) {
    const { entry } = choice;
    const { code, transform } = sliceSymbol(entry, files[entry], query);
    files[entry] = code;
    choice = { ...walkGraph(analyze(files), entry), transform };
  }
  const keep = new Set([...choice.files, ...row.notices]);
  if (files["package.json"]) keep.add("package.json");
  const subset = Object.fromEntries(
    Object.entries(files).filter(([k]) => keep.has(k)),
  );
  const provenance = choice.files.flatMap((name) =>
    trace(dir, data, row.id, name),
  );
  return {
    subset,
    info: {
      ...choice,
      notices: row.notices,
      candidate: row.id,
      run: data.id,
      license: row.license,
      provenance,
    },
  };
}
function execute(plan, row, data, mode) {
  check(
    mode === "docker" || (mode === "trusted" && hostAllowed(data, row)),
    "Select --docker, or --trusted-local for reviewed local code only",
  );
  check(
    plan.info.issues.length === 0,
    "Unresolved dependency graph: " + JSON.stringify(plan.info.issues),
  );
  const lab = runLab(
    plan.subset,
    plan.info.entry,
    data.config.requirements,
    mode,
  );
  check(!lab.error, lab.error);
  check(
    data.config.requirements
      .filter((r) => r.required !== false)
      .every((r) => {
        const results = lab.results.filter((t) => t.id === r.id);
        return results.length > 0 && results.every((t) => t.pass);
      }),
    "Extracted subset failed mandatory checks",
  );
  return lab;
}
function writePlan(destination, prepared, lab) {
  check(!fs.existsSync(destination), "Destination already exists");
  check(
    !Object.hasOwn(prepared.subset, "FORKENSTEIN.json"),
    "Metadata collision",
  );
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const tmp = fs.mkdtempSync(
    path.join(path.dirname(destination), ".forkenstein-"),
  );
  try {
    snapshot(tmp, prepared.subset);
    save(path.join(tmp, "FORKENSTEIN.json"), { ...prepared.info, lab }, true);
    fs.renameSync(tmp, destination);
  } finally {
    if (fs.existsSync(tmp)) fs.rmSync(tmp, { recursive: true, force: true });
  }
}
function fingerprint(dir) {
  const entries = fs.readdirSync(dir, { recursive: true, withFileTypes: true });
  return hash(
    JSON.stringify(
      entries
        .map((e) => {
          const p = path.join(e.parentPath, e.name);
          check(e.isFile() || e.isDirectory(), "Unsupported export entry");
          return [
            path.relative(dir, p),
            e.isFile() ? hash(fs.readFileSync(p)) : null,
          ];
        })
        .sort(),
    ),
  );
}
export function receipt(destination, run) {
  const dir = safe(root, destination);
  save(safe(home, "receipts/" + hash(dir) + ".json"), {
    run,
    destination,
    fingerprint: fingerprint(dir),
  });
}
export function undo(destination) {
  const dir = safe(root, destination);
  const record = json(safe(home, "receipts/" + hash(dir) + ".json"));
  check(
    record.destination === destination &&
      record.fingerprint === fingerprint(dir),
    "Export changed. Leave your edits in place.",
  );
  const backup = safe(home, "rollback/" + crypto.randomUUID());
  fs.mkdirSync(path.dirname(backup), { recursive: true });
  fs.renameSync(dir, backup);
  return { movedTo: backup, original: dir };
}
export function extract(dir, data, row, query, out, mode, symbol = false) {
  const prepared = plan(dir, data, row, query, symbol);
  if (!out) return prepared.info;
  check(row.state === "eligible", "Export requires an eligible candidate");
  const lab = execute(prepared, row, data, mode);
  writePlan(safe(root, out), prepared, lab);
  receipt(out, data.id);
  return { out, lab, ...prepared.info };
}
export function preview(
  dir,
  data,
  row,
  query,
  mode,
  projectTests = false,
  destination = "vendor/forkenstein-feature",
  build = false,
) {
  const prepared = plan(dir, data, row, query);
  check(
    !(projectTests || build) || (mode === "trusted" && hostAllowed(data, row)),
    "Project checks require explicitly trusted local fixtures",
  );
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "forkenstein-preview-"));
  const work = path.join(tmp, "target");
  const git = (...args) =>
    spawnSync(
      "git",
      ["-c", "core.hooksPath=" + path.join(tmp, "empty-hooks"), ...args],
      { cwd: root, encoding: "utf8", timeout: 30000, windowsHide: true },
    );
  const head = git("rev-parse", "--verify", "HEAD");
  let mounted = false;
  try {
    if (head.status === 0) {
      const result = git("worktree", "add", "--detach", work, "HEAD");
      check(result.status === 0, result.stderr || "Cannot create worktree");
      mounted = true;
    } else {
      check(
        !projectTests && !build,
        "Project checks require a committed Git checkout",
      );
      fs.mkdirSync(work);
    }
    const dest = safe(work, destination);
    const lab = execute(prepared, row, data, mode);
    writePlan(dest, prepared, lab);
    const result = {
      workspace: mounted ? "detached HEAD" : "scratch only",
      commit: head.stdout?.trim() || null,
      destination,
      files: Object.keys(prepared.subset),
      lab,
      projectTests: "not run",
      candidate: row.id,
    };
    if (build) {
      const cmd = process.platform === "win32" ? "cmd.exe" : "npm";
      const args =
        process.platform === "win32"
          ? ["/d", "/s", "/c", "npm.cmd run build"]
          : ["run", "build"];
      const output = spawnSync(cmd, args, {
        cwd: work,
        timeout: 120000,
        maxBuffer: 2e6,
        encoding: "utf8",
        windowsHide: true,
        env: {
          SystemRoot: process.env.SystemRoot,
          PATH: process.env.PATH,
          HOME: tmp,
          USERPROFILE: tmp,
          npm_config_offline: "true",
        },
      });
      result.build = {
        exit: output.status,
        log: (output.stdout + output.stderr).slice(-3000),
        error: output.error?.message,
      };
    }
    if (projectTests) {
      const output = spawnSync(process.execPath, ["--test"], {
        cwd: work,
        timeout: 60000,
        maxBuffer: 2e6,
        encoding: "utf8",
        windowsHide: true,
        env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH },
      });
      result.projectTests = {
        exit: output.status,
        log: (output.stdout + output.stderr).slice(-3000),
        error: output.error?.message,
      };
    }
    save(safe(dir, "preview-" + row.id + ".json"), result);
    return result;
  } finally {
    if (mounted) {
      const removed = git("worktree", "remove", "--force", work);
      check(removed.status === 0, "Review temporary worktree " + work);
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

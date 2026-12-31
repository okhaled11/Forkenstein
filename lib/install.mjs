import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { check, hash, json } from "./io.mjs";

const source = path.resolve(import.meta.dirname, "..");
const bundle = [
  "SKILL.md",
  "agents",
  "cli.mjs",
  "mcp.mjs",
  "package.json",
  "lib",
  "vendor",
  "examples",
  "integrations",
  "demo",
  "docs",
  "LICENSE",
  "NOTICE",
  "README.md",
  "SECURITY.md",
  "ARCHITECTURE.md",
  "CHANGELOG.md",
  "CONTRIBUTING.md",
  "RELEASING.md",
];
export function install() {
  const base = path.resolve(
    process.env.CODEX_HOME || path.join(os.homedir(), ".codex"),
  );
  const skills = path.join(base, "skills");
  const target = path.join(skills, "forkenstein");
  const version = json(path.join(source, "package.json")).version;
  fs.mkdirSync(skills, { recursive: true });
  const current = fs.lstatSync(target, { throwIfNoEntry: false });
  if (current) {
    check(
      current.isDirectory() && !current.isSymbolicLink(),
      "Refusing to replace a linked skill or file",
    );
    check(
      json(path.join(target, "package.json")).name === "forkenstein",
      "Existing directory is not Forkenstein",
    );
  }
  const files = bundle.flatMap((name) => {
    const p = path.join(source, name);
    return fs.statSync(p).isDirectory()
      ? fs
          .readdirSync(p, { recursive: true, withFileTypes: true })
          .filter((e) => e.isFile())
          .map((e) => path.relative(source, path.join(e.parentPath, e.name)))
      : [name];
  });
  for (const [name, expected] of Object.entries(
    json(path.join(source, "vendor", "manifest.json")).files,
  )) {
    check(
      hash(fs.readFileSync(path.join(source, "vendor", name))) === expected,
      "Invalid bundled parser " + name,
    );
  }
  if (
    current &&
    files.every((k) => {
      const p = path.join(target, k);
      return (
        fs.existsSync(p) &&
        fs.readFileSync(p).equals(fs.readFileSync(path.join(source, k)))
      );
    })
  )
    return "Already installed: " + target + " (" + version + ")";
  const stage = fs.mkdtempSync(path.join(base, "forkenstein-install-"));
  let backup;
  try {
    for (const k of files) {
      const dest = path.join(stage, k);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(source, k), dest, fs.constants.COPYFILE_EXCL);
    }
    if (current) {
      backup = path.join(base, "forkenstein-backups", crypto.randomUUID());
      fs.mkdirSync(path.dirname(backup), { recursive: true });
      fs.renameSync(target, backup);
    }
    try {
      fs.renameSync(stage, target);
    } catch (error) {
      if (backup && !fs.existsSync(target)) fs.renameSync(backup, target);
      throw error;
    }
    return (
      "Installed Forkenstein " +
      version +
      " at " +
      target +
      (backup ? "\nPrevious copy saved at " + backup : "") +
      "\nOpen a new Codex session and use $forkenstein."
    );
  } finally {
    if (fs.existsSync(stage))
      fs.rmSync(stage, { recursive: true, force: true });
  }
}

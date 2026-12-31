import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { isUtf8 } from "node:buffer";
import { sensitiveName } from "./privacy.mjs";
import os from "node:os";
export const root = process.cwd();
const projectPath = fs.realpathSync.native(root);
const key = createHash("sha256")
  .update(
    process.platform === "win32" ? projectPath.toLowerCase() : projectPath,
  )
  .digest("hex")
  .slice(0, 24);
export const home = process.env.FORKENSTEIN_HOME
  ? path.resolve(process.env.FORKENSTEIN_HOME)
  : path.join(os.homedir(), ".forkenstein", "projects", key);
export function check(condition, message) {
  if (!condition) throw Error(message);
}
export function safe(base, key) {
  check(
    typeof key === "string" &&
      key
        .split("/")
        .every(
          (k) =>
            /^[\w@+.-]+$/.test(k) &&
            !k.endsWith(".") &&
            !sensitiveName(k) &&
            !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(k) &&
            ![".git", ".forkenstein", ".env", "node_modules"].includes(
              k.toLowerCase(),
            ),
        ),
    "Unsafe path: " + key,
  );
  let p = base;
  for (const part of key.split("/")) {
    p = path.join(p, part);
    check(
      !fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink(),
      "Symlink blocked: " + p,
    );
  }
  return p;
}
export const read = (p) => fs.readFileSync(p, "utf8"),
  json = (p) => JSON.parse(read(p)),
  hash = (x) => createHash("sha256").update(x).digest("hex");
export function save(p, data, exclusive = false) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(
    p,
    typeof data === "string" ? data : JSON.stringify(data, null, 2) + "\n",
    { flag: exclusive ? "wx" : "w" },
  );
}
export function snapshot(dir, files) {
  for (const [name, body] of Object.entries(files))
    save(safe(dir, name), body, true);
}
export function digest(files) {
  return hash(
    JSON.stringify(
      Object.entries(files).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    ),
  );
}
export const legal = (p) =>
  /^(license|licence|copying|notice)([.-]|$)/i.test(path.basename(p));
export function local(dir) {
  const files = Object.create(null);
  function visit(d, prefix = "") {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      if (
        [".git", "node_modules", ".forkenstein"].includes(entry.name) ||
        sensitiveName(entry.name)
      )
        continue;
      const k = prefix + entry.name,
        p = safe(dir, k);
      if (entry.isDirectory()) visit(p, k + "/");
      else if (entry.isFile()) {
        check(
          fs.statSync(p).size <= 500000 && Object.keys(files).length < 200,
          "Local fixture too large: " + k,
        );
        const buf = fs.readFileSync(p);
        check(isUtf8(buf), "Only UTF-8 sources supported");
        files[k] = buf.toString();
      }
    }
  }
  visit(dir);
  return files;
}
export function project() {
  const pkg = fs.existsSync("package.json") ? json("package.json") : {};
  return {
    runtime: process.version,
    os: process.platform,
    engines: pkg.engines,
    dependencies: { ...pkg.dependencies, ...pkg.devDependencies },
    markers: [
      "tsconfig.json",
      "vite.config.ts",
      "next.config.js",
      "pyproject.toml",
      "Cargo.toml",
      "go.mod",
      "pnpm-lock.yaml",
      "package-lock.json",
    ].filter((p) => fs.existsSync(p)),
  };
}

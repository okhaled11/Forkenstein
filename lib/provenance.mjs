import { check, hash, digest, local, safe } from "./io.mjs";
export function sourceFiles(dir, row) {
  const files = local(safe(dir, "sources/" + row.id));
  check(digest(files) === row.digest, "Snapshot changed for " + row.id);
  return files;
}
export function trace(dir, data, id, file) {
  const rows = new Map(data.rows.map((r) => [r.id, r]));
  const verified = new Map();
  function get(row) {
    if (!verified.has(row.id)) verified.set(row.id, sourceFiles(dir, row));
    return verified.get(row.id);
  }
  function walk(key, name, seen) {
    const row = rows.get(key);
    check(row && !seen.has(key), "Invalid provenance at " + key);
    const files = get(row);
    check(Object.hasOwn(files, name), "Unknown file " + key + "/" + name);
    const sha256 = hash(files[name]);
    const part = row.parts?.find((p) => p.to === name);
    const step = {
      candidate: key,
      file: name,
      sha256,
      license: row.license,
      source: row.url ? row.url + name : row.local,
      reason: part?.reason,
    };
    if (!part) return [step];
    check(
      sha256 === part.fileDigest &&
        rows.get(part.from)?.digest === part.sourceDigest,
      "Donor record mismatch for " + name,
    );
    const parent = walk(part.from, part.file, new Set([...seen, key]));
    check(parent[0].sha256 === sha256, "Source content mismatch for " + name);
    return [step, ...parent];
  }
  const row = rows.get(id);
  check(row, "Unknown candidate");
  return (file ? [file] : row.parts?.map((p) => p.to) || row.included).map(
    (name) => walk(id, name, new Set()),
  );
}
export function verify(dir, data) {
  check(data.rows.length, "No snapshots");
  return data.rows.map((row) => {
    const files = sourceFiles(dir, row);
    for (const k of row.notices)
      check(Object.hasOwn(files, k), "Missing notice " + k);
    const chains = trace(dir, data, row.id);
    return {
      candidate: row.id,
      files: Object.keys(files).length,
      notices: row.notices.length,
      chains: chains.length,
      digest: digest(files),
    };
  });
}

import { check, legal } from "./io.mjs";
const exact = /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/;
export function inventory(files, graph) {
  const warnings = [],
    components = [],
    seen = new Set(),
    scripts = [];
  function parse(k) {
    try {
      return JSON.parse(files[k] || "{}") || {};
    } catch {
      warnings.push("Unreadable " + k);
      return {};
    }
  }
  const pkg = parse("package.json"),
    lock = parse("package-lock.json");
  const locked = lock.packages || {};
  function add(name, version, license) {
    const key = name + "@" + version;
    if (seen.has(key)) return;
    seen.add(key);
    const pinned = typeof version === "string" && exact.test(version);
    if (!pinned) warnings.push("No exact version for " + name);
    if (typeof license !== "string")
      warnings.push("License unknown for " + name);
    components.push({
      type: "library",
      name,
      ...(pinned ? { version } : {}),
      ...(typeof license === "string"
        ? { licenses: [{ license: { name: license } }] }
        : {}),
    });
  }
  for (const [key, d] of Object.entries(locked)) {
    if (!key.includes("node_modules/") || !d) continue;
    const name = d.name || key.split("node_modules/").at(-1);
    add(name, d.version, d.license);
    if (d.hasInstallScript) scripts.push(name);
  }
  for (const name of new Set([
    ...graph.packages,
    ...Object.keys({
      ...pkg.dependencies,
      ...pkg.peerDependencies,
      ...pkg.optionalDependencies,
    }),
  ])) {
    if (!locked["node_modules/" + name])
      add(
        name,
        pkg.dependencies?.[name] ||
          pkg.peerDependencies?.[name] ||
          pkg.optionalDependencies?.[name],
      );
  }
  for (const k of ["preinstall", "install", "postinstall", "prepare"])
    if (pkg.scripts?.[k]) scripts.push(k);
  if (scripts.length)
    warnings.push("Review installation hooks: " + scripts.join(", "));
  if (!files["package-lock.json"] && components.length)
    warnings.push("Transitive dependencies not resolved");
  return {
    scripts,
    warnings,
    sbom: {
      bomFormat: "CycloneDX",
      specVersion: "1.5",
      version: 1,
      components,
    },
    osv: "not requested",
  };
}
export async function scan(inventory, request = fetch) {
  const queries = inventory.sbom.components
    .filter((c) => c.version)
    .map((c) => ({
      package: { name: c.name, ecosystem: "npm" },
      version: c.version,
    }));
  const findings = [];
  if (!queries.length) return { status: "no exact versions", findings };
  try {
    for (let n = 0; n < queries.length; n += 100) {
      const batch = queries.slice(n, n + 100);
      const response = await request("https://api.osv.dev/v1/querybatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ queries: batch }),
        signal: AbortSignal.timeout(18000),
        redirect: "error",
      });
      check(response.ok, "OSV HTTP " + response.status);
      const { results } = await response.json();
      check(results?.length === batch.length, "Incomplete OSV response");
      results.forEach((result, i) => {
        if (result.next_page_token) throw Error("Partial OSV response");
        findings.push({
          name: batch[i].package.name,
          version: batch[i].version,
          ids: (result.vulns || []).map((v) => v.id),
        });
      });
    }
    return { status: "queried", findings };
  } catch (e) {
    return { status: "incomplete", error: e.message, findings };
  }
}
export async function registry(inventory, request = fetch) {
  const output = [];
  for (const { name, version } of inventory.sbom.components.slice(0, 20)) {
    try {
      check(
        typeof name === "string" && /^(?:@[\w.-]+\/)?[\w-][\w.-]*$/.test(name),
        "Unsupported registry name",
      );
      const r = await request(
        "https://registry.npmjs.org/" + encodeURIComponent(name),
        { redirect: "error", signal: AbortSignal.timeout(12000) },
      );
      check(r.ok, "Registry HTTP " + r.status);
      const meta = await r.json(),
        latest = meta["dist-tags"]?.latest;
      const lastRelease = meta.time?.[latest];
      const info = meta.versions?.[version || latest];
      output.push({
        name,
        version,
        latest,
        lastRelease,
        license: info?.license,
        deprecated: info?.deprecated || false,
        quietForTwoYears: lastRelease
          ? Date.now() - Date.parse(lastRelease) > 730 * 86400000
          : null,
      });
    } catch (e) {
      output.push({ name, error: e.message });
    }
  }
  return output;
}
export function genome(files, row, rows) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const parts = [];
  for (const node of row.graph.nodes) {
    const file = node.name;
    if (
      legal(file) ||
      /\.(md|txt|rst)$/i.test(file) ||
      /^(package(-lock)?\.json|yarn\.lock)$/i.test(file)
    )
      continue;
    let current = row,
      name = file,
      reason = "Included source";
    const seen = new Set();
    while (current.parts) {
      const part = current.parts.find((p) => p.to === name);
      if (!part || seen.has(current.id)) break;
      seen.add(current.id);
      reason = part.reason;
      current = byId.get(part.from);
      if (!current) break;
      name = part.file;
    }
    parts.push({
      file,
      bytes: node.bytes,
      origin: current?.id || "unknown",
      original: name,
      reason,
    });
  }
  const total = parts.reduce((sum, x) => sum + x.bytes, 0);
  const shares = [...new Set(parts.map((p) => p.origin))].map((origin) => {
    const bytes = parts
      .filter((p) => p.origin === origin)
      .reduce((sum, p) => sum + p.bytes, 0);
    return {
      origin,
      bytes,
      percent: total ? Number(((100 * bytes) / total).toFixed(2)) : 0,
    };
  });
  return { total, parts, shares };
}

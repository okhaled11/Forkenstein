import { check, legal, safe, home, hash, json, save } from "./io.mjs";
import fs from "node:fs";
import path from "node:path";
import { analyze } from "./graph.mjs";
import { sourceFile, words } from "./matching.mjs";
export function pinnedCache(refresh = false) {
  const stats = { hits: 0, misses: 0 };
  async function get(route, raw = false) {
    if (!raw && !/\/git\/trees\/[0-9a-f]{40}\?/.test(route))
      return request(route, raw);
    const p = safe(
      home,
      "cache/github/" + hash(JSON.stringify([route, raw])) + ".json",
    );
    if (!refresh && fs.existsSync(p)) {
      try {
        const { body, checksum } = json(p);
        if (hash(JSON.stringify(body)) === checksum) {
          stats.hits++;
          return body;
        }
      } catch {}
    }
    const body = await request(route, raw);
    stats.misses++;
    save(p, { body, checksum: hash(JSON.stringify(body)) });
    return body;
  }
  return { get, stats };
}
export function repo(name) {
  check(
    /^[\w.-]+\/[\w.-]+$/.test(name) &&
      !name.split("/").some((k) => /^\.+$/.test(k)),
    "Use owner/repo",
  );
  return name;
}
export async function request(route, raw = false) {
  const headers = {
    "User-Agent": "Forkenstein",
    Accept: "application/vnd.github+json",
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token && !raw) headers.Authorization = "Bearer " + token;
  const r = await fetch(
    (raw ? "https://raw.githubusercontent.com" : "https://api.github.com") +
      route,
    { headers, signal: AbortSignal.timeout(18000), redirect: "error" },
  );
  check(
    r.ok,
    "GitHub " +
      r.status +
      " " +
      route +
      " (remaining " +
      (r.headers.get("x-ratelimit-remaining") ?? "?") +
      ")",
  );
  return raw ? r.text() : r.json();
}
export async function search(cfg, get = request) {
  const pages = cfg.pages ?? 1,
    limit = cfg.limit ?? 10;
  check(
    Number.isInteger(pages) &&
      pages >= 1 &&
      pages <= 10 &&
      Number.isInteger(limit) &&
      limit >= 1 &&
      limit <= 100,
    "Choose 1–10 pages and 1–100 results per page",
  );
  const found = new Map(),
    warnings = [],
    queries = [];
  for (const query of cfg.queries || []) {
    const mode = query.mode || "repositories";
    check(
      ["repositories", "code", "issues"].includes(mode) &&
        typeof query.q === "string",
      "Invalid search",
    );
    for (let page = 1; page <= pages; page++) {
      const route =
        "/search/" +
        mode +
        "?" +
        new URLSearchParams({
          q: query.q + " is:public",
          per_page: limit,
          page,
        });
      try {
        const data = await get(route);
        queries.push({
          mode,
          page,
          q: query.q,
          total: data.total_count,
          returned: data.items.length,
          incomplete: data.incomplete_results,
        });
        for (const item of data.items) {
          if (item.private || item.repository?.private) continue;
          const name =
            item.full_name ||
            item.repository?.full_name ||
            item.repository_url?.split("/").slice(-2).join("/");
          if (!name) continue;
          const key = repo(name).toLowerCase();
          if (!found.has(key))
            found.set(key, {
              repo: name,
              description: item.description,
              topics: item.topics,
              license: item.license?.spdx_id,
              archived: item.archived,
              stars: item.stargazers_count,
              hits: [],
            });
          found.get(key).hits.push({
            mode,
            url: item.html_url,
            path: item.path,
            query: query.q,
            rank: (page - 1) * limit + data.items.indexOf(item) + 1,
          });
        }
        if (data.items.length < limit || page * limit >= data.total_count)
          break;
      } catch (e) {
        warnings.push(e.message);
        break;
      }
    }
  }
  return { found: [...found.values()], queries, warnings };
}
export async function fetchSource(spec, cfg, get = request) {
  const name = repo(spec.repo),
    base = "/repos/" + name,
    meta = await get(base);
  check(
    !meta.private && (!meta.visibility || meta.visibility === "public"),
    "Public sources only",
  );
  const ref = spec.ref || meta.default_branch;
  check(!/^\.+$/.test(ref), "Invalid ref");
  const sha = /^[a-f0-9]{40}$/.test(ref)
    ? ref
    : (await get(base + "/commits/" + encodeURIComponent(ref))).sha;
  check(/^[a-f0-9]{40}$/.test(sha), "Invalid commit");
  const tree = await get(base + "/git/trees/" + sha + "?recursive=1");
  const files = Object.create(null),
    warnings = [];
  if (tree.truncated) warnings.push("GitHub truncated tree");
  const entries = tree.tree.filter(
    (t) => t.type === "blob" && t.mode !== "120000" && t.size <= 500000,
  );
  const wanted = new Set([
    ...(spec.files || []),
    ...(spec.entry ? [spec.entry] : []),
    ...(spec.hits || []).map((h) => h.path).filter(Boolean),
  ]);
  const tokens = words(
    [
      cfg.feature,
      ...(cfg.requirements || []).flatMap((r) => r.terms || []),
    ].join(" "),
  );
  function priority(k) {
    return legal(k) && !k.includes("/")
      ? 110
      : wanted.has(k)
        ? 100
        : /^(go\.mod|package.json|package-lock.json|readme(\.md)?)$/i.test(k)
          ? 80
          : sourceFile(k)
            ? 10 +
              (tokens.includes(path.posix.parse(k).name.toLowerCase())
                ? 12
                : 0) +
              Math.min(
                45,
                tokens.filter((t) => k.toLowerCase().includes(t)).length * 6,
              ) +
              (/(^|\/)index\./.test(k) ? 3 : 0) +
              (/(^|\/)src\//.test(k) ? 4 : 0)
            : 0;
  }
  const picks = entries
    .filter((e) => priority(e.path))
    .sort((a, b) => priority(b.path) - priority(a.path))
    .slice(0, cfg.maxFiles ?? 12);
  const lookup = new Map(entries.map((entry) => [entry.path, entry]));
  const visited = new Set();
  for (let n = 0; n < picks.length && n < (cfg.maxFiles ?? 12); n++) {
    const item = picks[n];
    visited.add(item.path);
    try {
      const k = item.path;
      safe(home, k);
      const data = await get(
        "/" +
          name +
          "/" +
          sha +
          "/" +
          k.split("/").map(encodeURIComponent).join("/"),
        true,
      );
      check(
        Buffer.byteLength(data) === item.size && !data.includes("\0"),
        "Non-text or incomplete: " + k,
      );
      files[k] = data;
      // Give local imports precedence over unrelated samples while keeping notices.
      if (/\.(?:[cm]?[jt]sx?|py|rs|go)$/i.test(k)) {
        const edges = analyze({
          [k]: data,
          ...(files["go.mod"] ? { "go.mod": files["go.mod"] } : {}),
        }).edges;
        let insert = n + 1;
        while (insert < picks.length && priority(picks[insert].path) >= 80)
          insert++;
        for (const edge of edges) {
          if (!edge.language && !edge.ref.startsWith(".")) continue;
          const base = path.posix.join(path.posix.dirname(k), edge.ref);
          const match =
            edge.paths?.map((p) => lookup.get(p)).find(Boolean) ||
            (!edge.language &&
              [
                "",
                ".js",
                ".ts",
                ".mjs",
                ".jsx",
                ".tsx",
                ".cjs",
                ".json",
                "/index.js",
                "/index.ts",
                "/index.tsx",
              ]
                .map((ext) => lookup.get(base + ext))
                .find(Boolean));
          if (!match || visited.has(match.path)) continue;
          const old = picks.indexOf(match);
          if (old >= 0 && old < insert) continue;
          if (old >= 0) picks.splice(old, 1);
          picks.splice(insert++, 0, match);
        }
      }
    } catch (e) {
      warnings.push(e.message);
    }
  }
  for (const k of wanted)
    if (!Object.hasOwn(files, k)) warnings.push("Missing requested file " + k);
  check(Object.keys(files).length, "No readable sources");
  const missingNotices = tree.tree
    .filter(
      (t) =>
        legal(t.path) &&
        (!t.path.includes("/") ||
          Object.keys(files).some((f) =>
            f.startsWith(path.posix.dirname(t.path) + "/"),
          )) &&
        !Object.hasOwn(files, t.path),
    )
    .map((t) => t.path);
  if (missingNotices.length)
    warnings.push("Missing notices: " + missingNotices.join(", "));
  let license = "UNKNOWN",
    licensePath;
  if (Object.keys(files).some((k) => legal(k) && !k.includes("/"))) {
    try {
      const record = await get(base + "/license?ref=" + sha);
      check(
        record.encoding === "base64" &&
          /^(license|licence|copying)([.-]|$)/i.test(record.path) &&
          !record.path.includes("/") &&
          files[record.path]?.trim() &&
          Buffer.from(record.content, "base64").toString("utf8") ===
            files[record.path] &&
          record.license?.spdx_id,
        "License text or identifier unavailable at pinned revision",
      );
      license = record.license.spdx_id;
      licensePath = record.path;
    } catch (e) {
      warnings.push(e.message);
    }
  }
  return {
    licensePath,
    incompleteNotices: Boolean(tree.truncated || missingNotices.length),
    files,
    sha,
    origin: meta.source?.full_name || name,
    license,
    archived: meta.archived,
    stars: meta.stargazers_count,
    warnings,
    treeSize: tree.tree.length,
    url: "https://github.com/" + name + "/blob/" + sha + "/",
  };
}

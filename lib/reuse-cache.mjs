import fs from "node:fs";
import { safe, home, save, hash, json, digest } from "./io.mjs";
import { search, pinnedCache } from "./github.mjs";
import { references } from "./matching.mjs";

export function reuseCache(refresh = false, base = home, now = Date.now) {
  const pinned = pinnedCache(refresh);
  const stats = {
    search: "unused",
    analysisHits: 0,
    analysisMisses: 0,
    source: pinned.stats,
  };
  function entry(type, key) {
    return safe(
      base,
      "cache/" + type + "/" + hash(JSON.stringify([1, key])) + ".json",
    );
  }
  function load(file, ttl = Infinity) {
    if (refresh || !fs.existsSync(file)) return;
    try {
      const { body, time, checksum } = json(file);
      if (
        now() >= time &&
        now() - time < ttl &&
        hash(JSON.stringify([time, body])) === checksum
      )
        return body;
    } catch {}
  }
  function put(file, body) {
    const time = now();
    save(file, { time, body, checksum: hash(JSON.stringify([time, body])) });
  }
  return {
    stats,
    get: pinned.get,
    async discover(cfg, get = pinned.get) {
      if (!cfg.queries?.length) return search(cfg, get);
      const file = entry("search", [
        cfg.queries,
        cfg.pages ?? 1,
        cfg.limit ?? 10,
      ]);
      const hit = load(file, 1800000);
      if (hit) {
        stats.search = "hit";
        return hit;
      }
      const result = await search(cfg, get);
      stats.search = "miss";
      if (
        !result.warnings.length &&
        !result.queries.some((q) => q.incomplete) &&
        result.found.length
      )
        put(file, result);
      return result;
    },
    lines(source, terms) {
      const file = entry("lines", [
        source.url,
        source.sha,
        digest(source.files),
        terms,
      ]);
      const hit = load(file);
      if (hit) {
        stats.analysisHits++;
        return hit;
      }
      stats.analysisMisses++;
      const result = references(source, terms);
      put(file, result);
      return result;
    },
  };
}

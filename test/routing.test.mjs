import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { route, briefFind } from "../lib/routing.mjs";
import { reuseCache } from "../lib/reuse-cache.mjs";
import { find } from "../lib/discovery.mjs";
import { review, reviewPlan } from "../lib/review.mjs";
import { discoveryPage } from "../lib/brief.mjs";

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fork-route-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test("auto routing, explicit levels, complexity escalation", () => {
  for (const feature of ["حاسبة العمر", "age calculator", "simple HTML page"])
    assert.equal(route({ feature }).level, "lite");
  assert.equal(route({ feature: "HTML payment gateway" }).level, "deep");
  assert.equal(route({ feature: "API integration" }).level, "standard");
  assert.equal(route({ feature: "simple", assemblies: [{}] }).level, "deep");
  assert.equal(
    route({ feature: "simple", candidates: [{}, {}] }).level,
    "standard",
  );
  assert.equal(route({ feature: "unknown" }).level, "standard");
  assert.equal(route({ feature: "API", level: "deep" }, "lite").level, "lite");
  assert.throws(() => route({}, "constructor"));
});
test("route counts and review evidence respect role and privacy boundaries", async () => {
  const data = {
    config: {
      feature: "age calculator",
      requirements: [
        {
          id: "date",
          label: "date",
          cases: [{ args: [1], expected: "test value" }],
        },
      ],
    },
    discovery: { queries: ["search term"] },
    profile: { dependencies: { secretPackage: "x" } },
    rows: [
      {
        id: "sample",
        coverage: [{ id: "x", status: "verified" }],
        newDependencies: ["dep"],
        lab: { results: [] },
      },
    ],
  };
  for (const [level, n] of [
    ["lite", 1],
    ["standard", 2],
    ["deep", 3],
  ]) {
    data.routing = route(data.config, level);
    const calls = await review(data, async (role, prompt) => ({
      role,
      prompt,
    }));
    assert.equal(calls.length, n);
    assert(calls.every((r) => !r.prompt.includes("secretPackage")));
  }
  const [scout, integrator, verifier] = reviewPlan(data);
  assert(
    scout.prompt.includes("search term") &&
      !scout.prompt.includes("test value"),
  );
  assert(
    integrator.prompt.includes("dep") &&
      !integrator.prompt.includes("test value"),
  );
  assert(
    verifier.prompt.includes("test value") &&
      !verifier.prompt.includes("search term"),
  );
});
test("search cache respects expiration, query changes, corruption, refresh and errors", async (t) => {
  const dir = tmp(t);
  let calls = 0,
    time = 1;
  const cache = (rebuild) => reuseCache(rebuild, dir, () => time);
  const cfg = { queries: [{ q: "widget" }] };
  const fetch = async () => {
    calls++;
    return { total_count: 1, items: [{ full_name: "demo/widget" }] };
  };
  await cache().discover(cfg, fetch);
  await cache().discover(cfg, fetch);
  assert.equal(calls, 1);
  const root = path.join(dir, "cache", "search");
  fs.writeFileSync(path.join(root, fs.readdirSync(root)[0]), "broken");
  await cache().discover(cfg, fetch);
  await cache().discover({ ...cfg, limit: 6 }, fetch);
  await cache(true).discover(cfg, fetch);
  time += 1800000;
  await cache().discover(cfg, fetch);
  assert.equal(calls, 5);
  const failed = { queries: [{ q: "error" }] };
  await cache().discover(failed, async () => {
    throw Error("rate limited");
  });
  await cache().discover(failed, fetch);
  assert.equal(calls, 6);
});
test("repeat discovery reuses source analysis but rechecks the pinned revision", async (t) => {
  const dir = tmp(t);
  let sha = "a".repeat(40);
  const body = "export function slugify(s){return s.toLowerCase()}";
  const get = async (r, raw) =>
    raw
      ? body
      : r.startsWith("/search")
        ? { items: [{ full_name: "x/slugify" }], total_count: 1 }
        : r.includes("/commits/")
          ? { sha }
          : r.includes("/trees/")
            ? { tree: [{ path: "index.js", size: body.length, type: "blob" }] }
            : { default_branch: "main" };
  const run = () => find("slugify", { get, cache: reuseCache(false, dir) });
  const first = await run(),
    second = await run();
  assert.equal(first.cache.search, "miss");
  assert.equal(second.cache.search, "hit");
  assert.equal(second.cache.analysisHits, 1);
  assert.deepEqual(first.matches, second.matches);
  assert.match(discoveryPage("id", second), /SMART ROUTING/);
  assert(briefFind(second).matches[0].evidence[0].url.includes(sha));
  sha = "b".repeat(40);
  const next = await run();
  assert.equal(next.cache.analysisHits, 0);
  assert.equal(next.matches[0].commit, sha);
});

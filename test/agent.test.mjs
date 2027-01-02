import test from "node:test";
import assert from "node:assert/strict";
import { prepare, statusHtml } from "../lib/agent.mjs";
import { usage } from "../lib/usage.mjs";

test("agent checks a warm engine and pulls only missing images", () => {
  const pulls = [];
  const result = prepare(
    (file, args) => {
      if (args[0] === "info") return { ok: true, text: "linux" };
      if (args[0] === "image") return { ok: args.at(-1).startsWith("node:") };
      if (args[0] === "pull") pulls.push(args[1]);
      return { ok: true, text: "Docker" };
    },
    "linux",
    () => ({ ready: true, tests: [{ pass: true, name: "smoke" }] }),
  );
  assert.equal(result.ready, true);
  assert.deepEqual(pulls, ["python:3.13-alpine"]);
});
test("blocked agent explains prerequisites and escapes output", () => {
  const r = prepare(() => ({ ok: false, text: "<script>" }), "linux");
  assert.equal(r.ready, false);
  assert.match(statusHtml(r), /Install Docker/);
  assert(!statusHtml(r).includes("<script>"));
});
test("cache is a subset of input and incomplete logs are rejected", () => {
  const line = JSON.stringify({
    type: "turn.completed",
    usage: { input_tokens: 100, cached_input_tokens: 80, output_tokens: 25 },
  });
  const u = usage("\uFEFF" + line + "\n" + line);
  assert.equal(u.total, 250);
  assert.equal(u.uncached, 40);
  assert.throws(() => usage(line + '\n{"type":"turn.failed"}'));
});

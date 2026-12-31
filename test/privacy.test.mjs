import test from "node:test";
import assert from "node:assert/strict";
import { reviewPayload } from "../lib/privacy.mjs";
import { safe } from "../lib/io.mjs";
import { fetchSource } from "../lib/github.mjs";
import { evaluate } from "../lib/engine.mjs";
test("credential files are blocked regardless of case", () => {
  for (const key of [
    ".ENV.prod",
    "dir/.npmrc",
    "key.PEM",
    "credentials.json",
    "a/.ssh/config",
  ])
    assert.throws(() => safe(".", key));
});
test("model review redaction retains test evidence and leaves original data unchanged", () => {
  const raw = {
    token: "do-not-copy",
    sample: "ghp_" + "x".repeat(30),
    meta: { url: "https://user:password@example.org" },
    score: 98,
  };
  const masked = JSON.parse(reviewPayload(raw));
  assert.equal(masked.score, 98);
  assert.equal(raw.token, "do-not-copy");
  assert.equal(masked.token, "[redacted]");
  assert.equal(masked.sample, "[redacted]");
  assert(!masked.meta.url.includes("password"));
});
test("uncaptured remote notice blocks eligibility", async () => {
  const cfg = {
    feature: "text",
    maxFiles: 1,
    licenses: ["MIT"],
    requirements: [{ id: "a", terms: [] }],
  };
  const spec = { id: "r", repo: "demo/name", ref: "a".repeat(40) };
  const source = await fetchSource(spec, cfg, async (url, raw) =>
    raw
      ? "MIT"
      : url.includes("/trees/")
        ? {
            tree: ["LICENSE", "NOTICE"].map((path) => ({
              type: "blob",
              size: 3,
              path,
            })),
          }
        : { license: { spdx_id: "MIT" } },
  );
  assert.equal(source.incompleteNotices, true);
  assert.equal(evaluate(cfg, spec, source).licenseOK, false);
});

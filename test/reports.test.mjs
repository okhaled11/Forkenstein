import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

test("project reports and confirmed appreciation", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "forkenstein-report-"));
  const cwd = process.cwd();
  process.chdir(dir);
  process.env.FORKENSTEIN_HOME = path.join(dir, "private");
  t.after(() => {
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const { saveDiscovery, annotate } = await import("../lib/project-report.mjs");
  const { thanks } = await import("../lib/thanks.mjs");
  const commit = "a".repeat(40);
  const repo = "sample/name";
  const file = "main.js";
  const url =
    "https://github.com/" + repo + "/blob/" + commit + "/" + file + "#L2";
  const data = {
    feature: "test <script>",
    verdict: "Inspection only",
    scope: {},
    warnings: [],
    excluded: [],
    matches: [
      {
        repo,
        commit,
        matched: ["one"],
        unmatched: [],
        warnings: [],
        evidence: [{ file, url, line: 2, matches: ["one"], excerpt: "<img>" }],
      },
    ],
  };
  fs.writeFileSync(".gitignore", "existing");
  const { id, report } = saveDiscovery(data);
  assert.notEqual(report, saveDiscovery(data).report);
  assert.equal(
    fs.readFileSync(".gitignore", "utf8"),
    "existing\n/.forkenstein/reports/\n",
  );
  const note = {
    source: repo,
    file,
    status: "used",
    part: "parser",
    target: "secret-target",
    reason: "safe",
    alternative: "other",
    impact: "coverage",
  };
  assert.throws(() => annotate(id, [{ ...note, file: "invalid" }]));
  annotate(id, [note]);
  const html = fs.readFileSync(report, "utf8");
  assert(html.includes("Project decisions") && html.includes(url));
  assert(!html.includes("<img>") && !html.includes("<script>"));
  const destination = "https://github.com/sample/name/discussions/1";
  const calls = [];
  const api = async (query, vars) => {
    calls.push(vars);
    return query.startsWith("query")
      ? { repository: { discussion: { id: "1", url: destination } } }
      : {
          addDiscussionComment: { comment: { url: destination + "#comment" } },
        };
  };
  const send = (confirm) => thanks(id, 1, destination, confirm, api);
  const preview = await send();
  assert(!preview.body.includes(note.target));
  assert(preview.body.includes(url));
  await assert.rejects(send("wrong"));
  await assert.rejects(
    thanks(id, 1, destination.replace("sample", "other"), undefined, api),
  );
  assert.equal(calls.length, 0);
  await send(preview.confirm);
  assert.equal(calls[1].body, preview.body);
  await assert.rejects(send(preview.confirm));
  assert.equal(calls.length, 2);
  annotate(id, [{ ...note, status: "considered" }]);
  await assert.rejects(send());
});

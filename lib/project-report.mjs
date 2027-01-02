import fs from "node:fs";
import path from "node:path";
import { check, safe, save, root, home, json, read } from "./io.mjs";
import { comparisonPage } from "./report.mjs";
import { discoveryPage, esc, page, metrics } from "./brief.mjs";
import { redact } from "./privacy.mjs";

export function savePreview(data, preview) {
  const id =
    "preview-" +
    new Date().toISOString().replace(/[:.]/g, "-") +
    "-" +
    crypto.randomUUID().slice(0, 6);
  const dest = safe(folder(id), "report.html");
  const { routing, previousBytes, bytes, requests, reductionPercent } = preview;
  const summary = previousBytes
    ? Math.abs(reductionPercent) +
      "% " +
      (reductionPercent < 0 ? "more" : "fewer") +
      " evidence bytes"
    : "Previous input exceeded the review limit";
  const cards = requests
    .map(
      (r) =>
        `<article><h3>${esc(r.role)}</h3><p>${r.bytes} bytes</p><details><summary>Inspect the evidence</summary><pre>${esc(JSON.stringify(r.evidence, null, 2))}</pre></details></article>`,
    )
    .join("");
  save(
    dest,
    page(
      id,
      redact(data.config.feature),
      "REVIEW PREVIEW",
      `<section><div class="tag">${esc(routing.level.toUpperCase())} · OFFLINE</div><h2>${summary}</h2><p>${esc(routing.reason)}. No model requests were sent.</p></section>` +
        metrics([
          ["Previous bytes", previousBytes ?? "N/A"],
          ["Planned bytes", bytes],
          ["Planned reviewers", requests.length],
        ]) +
        "<p>The previous workflow sent the same full evidence to three reviewers. This preview compares serialized UTF-8 evidence for the same saved run. Instructions, responses, token counts and billing are excluded.</p><h2>Planned requests</h2>" +
        cards,
    ),
    true,
  );
  return dest;
}

function regular(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  check(
    !stat || (stat.isFile() && stat.nlink === 1),
    "Unsafe output file " + file,
  );
  return !!stat;
}
export function folder(id) {
  check(/^[\w.-]+$/.test(id), "Invalid report ID");
  const base = path.join(root, ".forkenstein");
  check(
    !fs.lstatSync(base, { throwIfNoEntry: false })?.isSymbolicLink(),
    "Linked report directory",
  );
  const dir = safe(base, "reports/" + id);
  const ignore = path.join(root, ".gitignore");
  const existing = regular(ignore) ? read(ignore) : "";
  check(!existing.includes("\0"), "Expected a UTF-8 .gitignore");
  const newline = existing.includes("\r\n") ? "\r\n" : "\n";
  const rules = existing.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (!rules.some((x) => /^\/?\.forkenstein(\/reports)?\/?$/.test(x)))
    fs.appendFileSync(
      ignore,
      (existing && !existing.endsWith("\n") ? newline : "") +
        "/.forkenstein/reports/" +
        newline,
    );
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
export function publishLocal(id, data, notes) {
  const notePath = safe(home, "notes/" + id + ".json");
  if (regular(notePath) && notes === undefined) notes = json(notePath);
  const html = data.matches
    ? discoveryPage(id, data, notes)
    : comparisonPage(data, notes);
  const dest = safe(folder(id), "report.html");
  regular(dest);
  if (notes !== undefined) save(notePath, notes);
  save(dest, redact(html));
  return dest;
}
export function saveDiscovery(data) {
  const id =
    "find-" +
    new Date().toISOString().replace(/[:.]/g, "-") +
    "-" +
    crypto.randomUUID().slice(0, 8);
  save(safe(home, "discovery/" + id + ".json"), data, true);
  return { id, report: publishLocal(id, data) };
}
export function annotate(id, notes) {
  check(
    typeof id === "string" && /^[\w-]+$/.test(id),
    "Supply --run with the report ID",
  );
  const data = json(
    safe(
      home,
      id.startsWith("find-")
        ? "discovery/" + id + ".json"
        : "runs/" + id + "/run.json",
    ),
  );
  return publishLocal(id, data, notes);
}

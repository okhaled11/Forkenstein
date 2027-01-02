---
name: forkenstein
description: Find pinned GitHub implementations and compare reuse options with automatic Lite, Standard or Deep routing. Use for Forkenstein, library selection, feature reuse and evidence reports.
---

# Forkenstein

Run `node "<skill-directory>/cli.mjs" ...` from the target root. Resolve the CLI beside this file. Never reinstall it in the project. Use the user's language in chat and English in reports. A delegated worker handles its own role only; never spawn nested workers.

## Route first

Use `route "short technical description"` or `route --config -` with the acceptance contract on stdin. Respect explicit `--level lite|standard|deep`. Pass the selected level through discovery, comparisons and reviews. Reassess if scope grows. Define observable acceptance cases before ranking.

- Lite uses this session alone for discovery, integration and verification.
- Standard uses two sessions. Act as Integrator, own discovery and delegate to one Verifier for independent cases and counterexamples.
- Deep uses three sessions. Act as Integrator and launch Scout and Verifier in parallel. Scout owns discovery. Share pinned sources without ranking. Read docs/WORKFLOW.md for detailed coordination.

Keep one search owner. Send each worker only its task, relevant evidence, constraints and acceptance cases. If delegation is unavailable, disclose missing roles and keep conclusions provisional. Never simulate independent checks. Do not combine native and paid CLI reviews by default. Read SECURITY.md before sharing data. Only use CLI model review with permission. Inspect `review --preview` first.

## Discover and test

Search GitHub before building. Use `find "public keywords" --brief --level LEVEL` with optional --query synonyms and --term symbols. Respect fixed candidates, offline and read-only requests. Never send private names, local paths, secrets or the full user request. Use --no-project-report for read-only discovery. Reuse matching saved evidence. Check omission counts and inspect specific pinned files and licenses before relying on excerpts. Broaden sparse results, respect rate limits and use --refresh for fresh searches. Report errors honestly.

Use `run --config -` with explicit public queries or pinned candidates. For automated isolated tests use `agent --config -` when downloads and project reports are permitted. Use --local-only for explicitly local comparisons. Never run external code on the host. Only use `browser FILE --trusted-local --config -` for reviewed standalone HTML. For troubleshooting, inspect doctor, reproduce the failure, fix authorized code and retest. See docs/WORKFLOW.md for lab, integration, challenge, attribution and rollback details.

Use `verify`, `trace` and `verdict --run ID --claim CANDIDATE --require-comparison` before naming a comparative winner. Keep ties, missing rights, blocked tests and unmet mandatory checks provisional. Use real permitted upstream code or packages when requested. If no donor fits, explain why and stop unless a custom fallback was requested. Preserve notices, stage only eligible snapshots, adapt imports and test the integrated result. Never claim adoption from inspection.

## Report

Use `annotate --run ID` with a complete UTF-8 JSON array on stdin. Each entry needs source (exact repo or local ID), inspected file, part, status (considered, learned or used), target, reason, alternative and impact. See demo/decisions.json. Skip writes for read-only tasks. Link the report, pinned lines, license evidence and alternatives. Explain actual tests, omissions, roles and what could change the decision. Only post thanks after explicit approval of the exact preview and destination. For two recorded Codex logs use `usage SCRATCH.jsonl SKILL.jsonl`. Token volume alone does not measure billed cost.

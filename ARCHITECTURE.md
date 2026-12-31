# Architecture

## Version 2 execution paths

The [field guide](docs/V2.md) describes budgets, runtime limits and evidence labels. The core pipeline below now also uses these modules.

| Module | Responsibility |
| --- | --- |
| `graph.mjs`, `selection.mjs` | Parse JS/TS modules, screen candidates, cache graphs and evaluate native strategies |
| `integration.mjs` | Dependency closure, export receipts, detached previews and rollback |
| `supply.mjs`, `dashboard.mjs` | Dependency inventories, optional external queries, source shares and badge |
| `court.mjs` | Separate a proposed case from an approved retest that creates a new run |
| `mcp.mjs`, `connect.mjs` | Read-only tool routing and client configuration |

Forkenstein separates measured results from model opinions. The CLI evaluates the contract before sending optional reviews. The Codex skill can also coordinate live research and prepare contracts.

```mermaid
flowchart LR
  Input[Contract and project profile] --> Discovery[GitHub or local fixture]
  Discovery --> Files[Text snapshot]
  Files --> Lab[Acceptance cases]
  Files --> Mix[File assembly]
  Mix --> Lab
  Lab --> Gate[Eligibility and ranking]
  Gate --> Run[Run record]
  Run --> Reports[Offline HTML and Markdown]
  Run --> Reviews[Three optional reviews]
  Reviews --> Reports
  Run --> Trace[Verify donor chain]
  Trace --> Stage[New destination]
```

| Module | Responsibility |
| --- | --- |
| `lib/github.mjs` | Search, commit resolution, bounded file selection and notice completeness |
| `lib/io.mjs` | Path policy, UTF-8 files, snapshots, digests and project profile |
| `lib/pipeline.mjs` | Deduplication, candidate evaluation, challenge reuse, assembly and staging |
| `lib/lab.mjs` | Invoke exported functions and compare JSON outputs in the parent |
| `lib/engine.mjs` | Contract validation, evidence labels, eligibility and ranking |
| `lib/privacy.mjs` | Sensitive filenames and review payload masking |
| `lib/review.mjs` | Parallel Codex processes with role-specific prompts |
| `lib/provenance.mjs` | Follow donor chains, detect cycles and compare file and snapshot hashes |
| `lib/report.mjs` | Render evidence and review results |

## Follow one decision

Run `node cli.mjs demo`, then `node cli.mjs trace combined leaf.mjs`. The first record is the destination. The second identifies `simple/index.mjs`. The same SHA-256 on both steps shows that the mapping preserved the bytes. The assembly's entry point is evaluated separately, so it can pass a case that its donor failed independently.

A challenge copies earlier samples only after checking their hashes. Optimization reorders the current run and discards old advisory reviews. Use a fresh run to recollect changed sources or rerun tests.

# ⚡ Forkenstein

**v2.2.0** · [MIT License](LICENSE) · [Architecture](ARCHITECTURE.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

**Which implementation fits your project, and what evidence would change that decision?**

Forkenstein is a Node.js CLI and a Codex skill for comparing reusable code. Give it a feature, acceptance cases, and a set of repositories or local modules. It records the exact files it examined, tests compatible JavaScript, TypeScript and Python functions, and explains why one candidate qualified and another fell short. You can also assemble files from multiple donors and test the result as a separate candidate.

[Quick start](#quick-start) · [Commands](#commands) · [Configuration](#configuration) · [Three agents](#three-agents) · [Decision rules](#decision-rules) · [Safety](#safety)

## Quick start

### Install the Codex skill once

Use Node.js 22.12+ and npm. Run this command from any directory. On Windows you can use `npx.cmd`.

```sh
npx --yes --package=https://codeload.github.com/okhaled11/Forkenstein/tar.gz/v2.2.0 forkenstein install-skill
```

Open a new Codex session in any project. Try **$forkenstein find a JavaScript slug generator that handles Unicode. Show the original GitHub files and explain the tradeoffs.** The skill lives in `$CODEX_HOME/skills/forkenstein` or `~/.codex/skills/forkenstein`. Repeating the same install keeps a matching copy. Replacing an earlier Forkenstein installation saves a backup outside the skills directory.

### Use the CLI directly

```sh
npm install -g https://codeload.github.com/okhaled11/Forkenstein/tar.gz/v2.2.0
forkenstein find "slugify" --language JavaScript --term normalize --term replace
```

Already installed the CLI? Run `forkenstein install-skill` to enable the Codex skill. For a manual download use the [versioned ZIP](https://github.com/okhaled11/Forkenstein/archive/refs/tags/v2.2.0.zip), extract it, then run `node cli.mjs install-skill` inside the extracted folder.

**What did GitHub actually provide?** `find` searches public repositories using several query variants, by default screens up to six repositories and examines up to eight files per sample. Add repeated `--query` options for synonyms and `--term` for implementation terms. Use `--json` for metadata, excluded sources, gaps and commit-pinned file links. This is text inspection. A match is a lead for review, never a passing test. Search terms go to GitHub. Use public keywords only.

### Get a decision you can check

```sh
node cli.mjs find "سحب وإفلات" --language JavaScript --query "sortable list" --term sortable --pages 2 --limit 10 --inspect 8 --files 12 --json
node cli.mjs run --config examples/github.json --docker
node cli.mjs verdict
```

These are independent examples. The saved comparison uses the contract in `examples/github.json`. For your own comparison, take repository names and commit IDs from `find`, set `repo`, `ref`, `entry` and any extra `files` in your contract, and specify observable acceptance cases. Pull the relevant Docker images first. Search alone never produces a saved winner.

- `find` expands a small Arabic and English vocabulary. `--query` adds public search phrases and `--term` narrows implementation evidence. `--pages` accepts 1–10. `--limit`, `--inspect` and `--files` accept 1–100 each. Watch the query log, `scope.partial`, `scope.uninspected` and warnings. Budgeting more requests can exhaust your GitHub quota.
- `verdict --run ID` checks stored source digests and reports `verified`, `tie` or `insufficient`. A passing sample can be the only candidate. For a competitive claim use `verdict --run ID --claim candidate-id --require-comparison`. This requires a unique passing GitHub candidate at the top and an independently sourced second commit tested on mandatory cases. A mismatch exits nonzero. Use `--require-winner` for a unique GitHub leader without naming it. Offline demos cannot satisfy these assertions.
- Inspect `verdict.json`, `why candidate-id`, `trace candidate-id file` and the HTML report for evidence and omissions. A requirement without cases appears in `manual`. Mandatory manual work blocks eligibility. Use a trusted project's own UI tests in a preview when needed. Reviewers and tools outside this CLI can bypass the checks. Run the assertion in your CI to enforce the result there.
- Rerun comparisons made with earlier releases to collect pinned license evidence. Local records assume a trusted storage directory.

**What can win?** In a standard evaluation, only a directly inspected GitHub repository passing the mandatory cases and reuse gate can win. Local code, runtime wrappers and assemblies are comparison-only baselines, even if they pass. No qualifying repository means no verified winner. Use `--local-only` or `"localOnly": true` for a deliberate offline comparison without GitHub inputs. The bundled demo illustrates offline scoring only.

**Where do files go?** `find` runs in memory. No config, clone or project output is needed. Use `run --config -` for JSON on stdin. Full comparisons store their artifacts outside the target project. `forkenstein storage` prints the location. Only explicit actions such as `init`, `stage` and `extract --out` write into the target.

### Offline demo from a checkout

![Offline comparison dashboard](docs/dashboard.png)

From the directory containing `cli.mjs`, use Node.js 22.12+ and npm. Bundled Tree-sitter grammars allow offline analysis without an install step. The demo works without Docker, a GitHub token or a model account.

```sh
node --version
node cli.mjs demo
node cli.mjs why combined
node cli.mjs trace combined leaf.mjs
node cli.mjs verify
node cli.mjs report
```

Open the printed `report.html` path in your browser. Filter candidates, click a name to inspect evidence, then expand the test results and provenance. No web server is needed.

The demo runs the bundled example modules on your machine. It compares two implementations of a file-name helper and a third assembled from both.

| Candidate | Windows path | POSIX path | Trailing slash, optional | Outcome          |
| --------- | ------------ | ---------- | ------------------------ | ---------------- |
| simple    | Fail         | Pass       | Fail                     | Rejected         |
| portable  | Pass         | Pass       | Fail                     | Eligible, 66.67% |
| combined  | Pass         | Pass       | Pass                     | Eligible, 100%   |

The combined version uses the first donor's segment selector and the second donor's normalization and adapter files. It wins on coverage. The source-size metric also favors this implementation. Compare the native API below for a smaller alternative.

```sh
node cli.mjs optimize size
node cli.mjs optimize coverage
node cli.mjs stage combined vendor/path-helper
```

`stage` writes a **new** directory with the selected snapshot, license notices and `FORKENSTEIN.json`. It refuses an existing destination. Review the output and wire it into your application before running your own integration tests.

### Use it from another project

Run `npm link` once from this directory to register the local `forkenstein` command. In a target project, use `forkenstein inspect` or `forkenstein find "feature"`. Alternatively invoke `node "/absolute/path/to/forkenstein/cli.mjs" inspect`.

For Codex, copy the complete release folder including `vendor/` and all license files into `~/.codex/skills/forkenstein/`. Omit generated runs. Start a new session and try:

```text
Use $forkenstein with three parallel agents to compare file-name helpers.
Require both Windows and POSIX paths. Include an optional trailing-slash
case. Show why the runner-up lost. Do not modify application code.
```

## Commands

### Version 2 walkthrough

The [field guide](docs/V2.md) covers the commands, trust boundaries and limitations. See [MCP integrations](docs/MCP.md) for six editor templates and the read-only server. Regenerate comparisons created before v2.

```sh
node cli.mjs demo --alternatives
node cli.mjs tournament
node cli.mjs confidence
node cli.mjs alternatives
node cli.mjs graph combined
node cli.mjs impact combined normalize.mjs
node cli.mjs genome combined
node cli.mjs audit combined
node cli.mjs transplant combined --preview --trusted-local
node cli.mjs extract combined index.mjs --trusted-local --out exports/helper
node cli.mjs undo exports/helper
node cli.mjs court --cases examples/windows-root.json --trusted-local
node cli.mjs report
```

The last check makes a Windows drive root mandatory. Compare the earlier tie to the new result. The native API passes, while the assembled code returns the drive label. The previous report remains available. Use `court` without a case file to request a proposal from three Codex sessions.

Use `node cli.mjs trace <candidate> [file]` to follow a file through every donor. Use `node cli.mjs verify` to check all saved snapshots against their recorded digests. Both support `--run <id>`. See the [provenance walkthrough](docs/PROVENANCE.md).

The examples use the checkout directly. After linking, substitute `forkenstein` for `node cli.mjs`.

| Command                                                               | Behavior                                                                                                                                                 |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node cli.mjs --help`                                                 | Show syntax.                                                                                                                                             |
| `node cli.mjs inspect`                                                | Show Node version, OS, package engines, dependencies and recognized project markers.                                                                     |
| `node cli.mjs init "normalize paths"`                                 | Create `forkenstein.json` with a search query and an initial requirement. Existing files are preserved.                                                  |
| `node cli.mjs search "slugify language:JavaScript" --limit 20`        | Preview public repository hits as JSON.                                                                                                                  |
| `node cli.mjs search "normalizePath language:JavaScript" --mode code` | Search indexed code with GitHub authentication.                                                                                                          |
| `node cli.mjs search "drag regression is:pr" --mode issues`           | Find repositories through issues or pull requests.                                                                                                       |
| `node cli.mjs run --config examples/github.json`                      | Discover and inspect a real GitHub sample without executing donor code.                                                                                  |
| `node cli.mjs run --docker --agents`                                  | Run the default contract with a container lab, then request three Codex reviews.                                                                         |
| `node cli.mjs run --config local.json --local-only --trusted-local`   | Execute your own reviewed local fixtures. For a working example, change into `demo/` and run `node ../cli.mjs run --config config.json --trusted-local`. |
| `node cli.mjs demo --docker`                                          | Run the fixture suite inside Docker.                                                                                                                     |
| `node cli.mjs review`                                                 | Run or replace three reviews for the selected report.                                                                                                    |
| `node cli.mjs why portable`                                           | Show the evidence and input/output pairs for one ID.                                                                                                     |
| `node cli.mjs report`                                                 | Print the local dashboard path.                                                                                                                          |
| `node cli.mjs challenge owner/repository --entry index.js --docker`   | Add a new GitHub candidate using the previous contract. Replace the example repository name.                                                             |
| `node cli.mjs optimize simplicity`                                    | Rerank saved evidence by new dependency count. Also accepts `size` and `coverage`.                                                                       |
| `node cli.mjs stage combined vendor/helper`                           | Export an eligible snapshot after checking its digest.                                                                                                   |
| `npm test`                                                            | Run the offline regression suite.                                                                                                                        |

Use `--run <id>` with `why`, `report`, `review`, `challenge`, `optimize` or `stage` to target a stored run. Otherwise those commands use the latest run. `challenge` creates a new run, preserves old measurements and skips previous searches. Compare like environments and rerun the full contract when your project or runtime changes. `optimize` updates the selected report in place and clears stale reviews. `--agents` works with `run`, `demo` and `challenge`.

## Configuration

Run `node cli.mjs init "your feature"` and edit the generated file **before evaluating**. Use `--config path/to/file.json` with `init` or `run` to select another contract. See the [GitHub example](examples/github.json) and the [full multi-source demo](demo/config.json).

```json
{
  "feature": "Escape text for a JavaScript regular expression",
  "licenses": ["MIT"],
  "priority": "coverage",
  "queries": [],
  "candidates": [
    {
      "id": "escape",
      "repo": "sindresorhus/escape-string-regexp",
      "entry": "index.js",
      "files": ["index.js"]
    }
  ],
  "requirements": [
    {
      "id": "literal",
      "label": "Escape a dot",
      "required": true,
      "weight": 3,
      "terms": ["replace"],
      "cases": [{ "args": ["a.b"], "expected": "a\\.b" }]
    }
  ]
}
```

- **Sources.** Provide `repo` as `owner/name` and optionally `ref` as a branch, tag or commit SHA. The default branch resolves to a commit before sampling. `entry` and `files` prioritize files for download. The CLI can also pick `index.mjs`, `index.js`, `index.cjs` or the package main field. For a local fixture use `{"id":"mine","local":"fixtures/mine","license":"MIT","entry":"index.mjs"}` and include the actual license text. Paths use forward slashes and are relative to the working directory.
- **Discovery.** Each `queries` item accepts `q` and `mode`, one of `repositories`, `issues` or `code`. For example, use `{"q":"slugify archived:true language:JavaScript"}` to include an archived-project search. Omit queries for a fixed candidate list. Set only local candidates and omit model calls for an offline job.
- **Budget.** `limit` defaults to 10 hits per query. `shortlist` defaults to 5 finalists after metadata and source screening, plus explicit candidates. Set `screenLimit` to control the number of source samples. `maxFiles` defaults to 12 sampled files per repository. Each setting accepts 1–100. Set `pages` to 1–10 per query, default 1. It does not establish exhaustive GitHub coverage. The report shows omissions, API errors and incomplete responses. Identical upstream commits may be skipped when encountered through forks.
- **Cases.** Define at least one mandatory requirement with a unique ID. A case calls a JavaScript function with JSON `args` and compares its returned JSON value with `expected` using strict deep equality. Use `"export":"parse"` for a named function. The default export is used otherwise. Async functions work. Every case for a requirement must pass. Keep inputs independent because each candidate runs its cases in one process.
- **Weights.** Use positive values. Set `required:false` for preferences. Search terms are case-insensitive text hints. Match quality depends on the supplied examples.
- **Reuse policy.** `licenses` is an explicit allowlist of SPDX identifiers. Shortlisting can use repository metadata. Eligibility checks GitHub’s license response at the pinned commit against the sampled license text. Conflicting SPDX headers, missing notices or applicable nested notices need review. Check actual terms and all applicable notices at the pinned commit before reuse. Local identifiers are supplied by the user.

### Assemble multiple donors

Use `assemblies` after declaring your donors. Every mapping needs a donor ID, an exact sampled file path, a destination and a reason. This example uses the [demo files](demo/).

```json
{
  "assemblies": [
    {
      "id": "combined",
      "entry": "index.mjs",
      "parts": [
        {
          "from": "simple",
          "file": "index.mjs",
          "to": "leaf.mjs",
          "reason": "Select the final segment"
        },
        {
          "from": "portable",
          "file": "normalize.mjs",
          "to": "normalize.mjs",
          "reason": "Normalize both separators"
        },
        {
          "from": "portable",
          "file": "adapter.mjs",
          "to": "index.mjs",
          "reason": "Trim trailing separators"
        }
      ]
    }
  ]
}
```

Forkenstein preserves source paths, file and donor digests, reasons and donor notices. It tests the assembled entry point using the same inputs. Imports must match the chosen destinations. Supply an adapter as a local donor if paths or APIs differ. The CLI copies whole files. Framework ports, symbol extraction and application-specific wiring require code changes by the developer or the Codex skill.

## Three agents

There are two ways to use the team.

| Role       | Native skill workflow                               | CLI evidence review                                     |
| ---------- | --------------------------------------------------- | ------------------------------------------------------- |
| Scout      | Find alternatives and source references             | Audit provenance, omissions and competing sources       |
| Integrator | Examine the target, imports and composition options | Assess costs, missing dependencies and fallback choices |
| Verifier   | Design edge cases and challenge claims              | Look for counterexamples and gaps in recorded checks    |

The skill asks a capable host to launch three workers in parallel. The CLI's `review` command instead starts three concurrent read-only `codex exec` sessions with the same evidence. Install a compatible Codex CLI, sign in and check `codex login status` first. Each invocation can consume model quota. It sends the feature, project profile, test cases, outputs, file excerpts and candidate metadata to Codex. Review the data first. Only CLI reviews populate the dashboard's review panel.

The roles submit independent opinions. They cannot turn a failed requirement into a passing check. For a disagreement, add the proposed counterexample to the contract and rerun. If one session fails or times out, its status stays visible.

## Decision rules

| Evidence  | Meaning                                                    |
| --------- | ---------------------------------------------------------- |
| verified  | Every supplied case for the requirement passed.            |
| failed    | A case returned the wrong value or threw an error.         |
| inspected | A term matched sampled source text. This may be a comment. |
| claimed   | A term matched documentation only.                         |
| unknown   | No usable check or matching evidence was found.            |

A failed mandatory check or excluded known license rejects a donor. Missing mandatory results or unresolved reuse evidence leave a candidate provisional. Only eligible snapshots can be staged. Local-only assemblies require each donor to pass the reuse filter. A missing module or unavailable runner is recorded as a lab error.

**Coverage** uses the unrounded share of verified requirement weight for ranking. Rounding applies only to display. Static hints and stars contribute zero verified points. Eligibility comes first. `size` compares sampled source bytes excluding notices, common manifests and text documentation. `simplicity` counts new declared and imported packages. Cost ties fall back to coverage, then static hints and ID. A display tie is not evidence of superiority. Sampled bytes do not measure production bundle size.

## Safety

```sh
docker pull node:22-alpine
node cli.mjs demo --docker
node cli.mjs run --config examples/github.json --docker
```

- **Default inspection** downloads public source samples without running them. Set `GITHUB_TOKEN` or `GH_TOKEN` in your environment for authenticated GitHub API requests. Code search may require authentication. Search strings are sent to GitHub. Keep private project details out of queries.
- **Docker** requires a running Linux container engine with the image already pulled. The runner streams files through stdin, with no host directory mounted. It uses a non-root user, a temporary workspace, a read-only root filesystem, disabled networking, dropped capabilities, 256 MB memory, one CPU, a PID limit and a 25-second process deadline. There is no automatic fallback to host execution.
- **Trusted local** runs code directly with your OS permissions. Use it only for reviewed modules you control. It does not isolate the host. Never point it at untrusted downloads. The built-in offline demo uses this mode for the bundled examples.
- The lab runs self-contained JavaScript, erasable Node TypeScript and Python functions. It does not install dependencies or launch browsers. See [the runtime examples](docs/V2.md#runtime-examples). Keep stdout clear for the result protocol. Timing is single-run diagnostic data. Review hostile or complex code in a dedicated environment.
- Treat config files, saved runs and local input directories as trusted. Keep them free of secrets. Local fixtures are capped at 200 UTF-8 files and 500,000 bytes per file. Remote sampling skips large files and symlinks. The CLI accepts conservative path names and rejects traversal.

## Reports and troubleshooting

Full comparisons use `~/.forkenstein/projects/<project-hash>/runs/<id>/`. Override the project-specific data directory with `FORKENSTEIN_HOME`. Use a separate directory for each project. Older project-local data is untouched. To inspect old reports, open their HTML directly.

| Artifact                               | Contents                                                            |
| -------------------------------------- | ------------------------------------------------------------------- |
| `report.html`                          | Offline dashboard with filters, source links and expandable results |
| `decision.md`, `rejected.md`           | Comparison, exclusions and review notes                             |
| `requirements.json`, `candidates.json` | Contract, search results and warnings                               |
| `coverage.json`, `benchmarks.json`     | Requirement states, expected and observed values, timings           |
| `attribution.md`, `sources/`           | Donor references and exact sampled text                             |
| `run.json`                             | Complete machine-readable evaluation                                |

A nonzero exit can mean invalid input, an unavailable lab, a failed review, a skipped candidate or an empty run. A successful command can still return zero eligible candidates. For CI, use `verdict --require-winner --require-comparison`. A 403 or 429 from GitHub can indicate a rate limit. Reduce query breadth and inspect the warnings. If an import is missing, include the file and check `entry`. If a case stays unknown, verify that you chose an execution mode and supplied a case.

## Development

Run `npm test` for deterministic offline tests. The [CI workflow](.github/workflows/test.yml) also exercises the demo on Windows and Linux and the Docker path on Linux. For a regression report, include the Node version, redacted contract, exact command and expected behavior. Remove private source, tokens and local paths before sharing reports.

## Copyright and redistribution

Copyright (c) 2027 Omar Khaled. Forkenstein is distributed under the [MIT License](LICENSE). Preserve its copyright and permission notice when redistributing the software or substantial portions of it. See [NOTICE](NOTICE) for the bundled examples. Each donor keeps its own license.

Run `npm run check` for the release smoke test. See the [release checklist](RELEASING.md) before distributing a build.

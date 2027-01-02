# ⚡ Forkenstein

**v2.6.0** · [MIT License](LICENSE) · [Architecture](ARCHITECTURE.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

**Which implementation fits your project, and what evidence would change that decision?**

Forkenstein is a Node.js CLI and a Codex skill for comparing reusable code. Give it a feature, acceptance cases, and a set of repositories or local modules. It records the exact files it examined, tests compatible JavaScript, TypeScript and Python functions, and explains why one candidate qualified and another fell short. You can also assemble files from multiple donors and test the result as a separate candidate.

[Benchmark](#age-calculator-benchmark) · [Quick start](#quick-start) · [Smart routing](#smart-routing) · [Docker agent](#docker-agent) · [Browser tests](#browser-tests) · [Reports](#reading-a-report) · [AI usage](#measuring-ai-usage) · [Commands](#commands) · [Configuration](#configuration) · [Safety](#safety)

## Age calculator benchmark

**All four builds passed 18 browser checks each.** In this v2.6.0 trial, building from scratch used the fewest tokens. Forkenstein automatically selected Lite, which used 456 additional tokens (+3.00%). For this small task, the extra reviewers in Standard and Deep did not improve the measured pass rate.

| Approach | Sessions | Total tokens | Change vs scratch | Elapsed | Checks |
| --- | ---: | ---: | ---: | ---: | ---: |
| From scratch | 1 | 15,221 | Baseline | 99.27 s | 18/18 |
| **Lite (automatic)** | **1** | **15,677** | **+3.00%** | **101.20 s** | **18/18** |
| Standard | 2 | 26,411 | +73.52% | 101.68 s | 18/18 |
| Deep | 3 | 38,196 | +150.94% | 114.14 s | 18/18 |

These totals include cached input and every participating session. The builds used a fixed task and saved evidence, with one run per approach. The logs did not report monetary cost. See [how we measured the builds](#how-we-measured-the-four-builds) and [historical benchmarks](#historical-benchmarks).

## Quick start

**Start with the offline demo.** From the extracted folder containing `cli.mjs`, use Node.js 22.12 or newer. The bundled demo needs no Docker, GitHub token, model account or package installation.

```sh
node --version
node cli.mjs demo --project-report
```

Open the printed HTML file. The demo compares two implementations of a file-name helper, then combines parts of both. The [worked example](#offline-demo-from-a-checkout) explains why the combined version passed the extra case.

| I want to… | Run from the checkout | What happens |
| --- | --- | --- |
| Choose a review level | `node cli.mjs route "age calculator"` | Shows the plan locally. No reviewers start. |
| Find reusable code | `node cli.mjs find "slugify" --brief` | Searches public GitHub, inspects pinned files and saves a report. |
| Compare candidates without running their code | `node cli.mjs run --config examples/github.json` | Collects evidence and marks untested behavior as unverified. |
| Prepare Docker and test candidates | `node cli.mjs agent --config examples/github.json` | Checks the lab, pulls missing images and runs eligible tests if ready. |
| See what reviewers would receive | `node cli.mjs review --preview --project-report` | Reads the latest saved comparison and writes a separate HTML preview without calling a model. |
| Compare recorded AI usage | `node cli.mjs usage scratch.jsonl skill.jsonl` | Reads two local Codex event logs and calculates the change in token volume. |

### Install the Codex skill once

```sh
node cli.mjs install-skill
```

Open a new Codex session in your target project. Try either prompt.

```text
$forkenstein Compare JavaScript file-name helpers for Windows and POSIX paths.
Test trailing slashes too. Explain which parts I could reuse and link the report.
```

```text
$forkenstein عايز حاسبة عمر في ملف HTML واحد. راجع التواريخ المستحيلة
والسنين الكبيسة، واشرح في التقرير كل جزء اتعلمناه منين وليه.
```

The skill lives in `$CODEX_HOME/skills/forkenstein` or `~/.codex/skills/forkenstein`. Reinstalling a matching version leaves it in place. Replacing an older copy creates a backup outside the skills directory. The skill can coordinate work in your session. The standalone CLI runs only the commands you invoke.

### Use it from another project

**The current directory determines the project.** To keep reports in your application folder, run the installed CLI there. In PowerShell, set the path once for the current terminal.

```powershell
$codexHome = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $HOME ".codex" }
$fk = Join-Path $codexHome "skills/forkenstein/cli.mjs"
node $fk doctor
node $fk find "slugify" --language JavaScript --term normalize --term replace --brief
```

On macOS or Linux, use `node "${CODEX_HOME:-$HOME/.codex}/skills/forkenstein/cli.mjs" doctor`. You can also run `npm link` once from the checkout to register the `forkenstein` command. In the examples below, replace `node cli.mjs` with your installed command and resolve example file paths relative to the checkout.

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

## Reading a report

Open `.forkenstein/reports/<id>/report.html` in a browser. The English dashboard works offline, preserves the original language of inputs and excerpts, and supports **Print / Save PDF**. Links to GitHub require connectivity. The sections depend on the command and available evidence.

| Question | Where to look |
| --- | --- |
| Why did the skill choose this level? | **Smart routing** shows the reason, planned roles and cache hits. The review panel counts completed CLI reviews separately. |
| Which implementation qualified? | **Decision** and **Coverage** show the ranking priority, mandatory checks and missing evidence. A discovery report shows source matches only. |
| What did we take from each project? | **Project decisions** records the source file, component, destination, alternative and impact supplied by the team. |
| How were files combined? | **Assembly map** traces donor files into a test assembly. Staging or testing alone cannot confirm adoption. |
| What can I verify myself? | **Evidence** and the technical appendix expose source references, test observations, licensing and search limits. |

`find`, `run` and `challenge` create a new project report by default. Forkenstein appends an ignore rule for `/.forkenstein/reports/` if needed. Use `--no-project-report` with those commands to avoid checkout changes. Full comparisons still save evidence outside the checkout. `demo`, `review`, `report` and `optimize` take `--project-report` to write a project copy. The agent, browser and usage commands create their own reports.

```text
your-project/
├── .gitignore
└── .forkenstein/
    └── reports/
        ├── <comparison-id>/report.html
        ├── preview-<id>/report.html
        └── browser-<id>/report.html
```

Use the ID from the original comparison or discovery folder when annotating it. A preview or browser report has its own ID. `node cli.mjs storage` prints the external data location. See the [artifact list](#reports-and-troubleshooting) for saved files.

### Project decisions and acknowledgments

The skill writes the rationale after reviewing the evidence. To supply it yourself, send a complete JSON array to `annotate`. This PowerShell example uses the ID printed by the offline demo. Replace `DEMO_ID` with the actual folder name.

```powershell
Get-Content -Raw -Encoding UTF8 demo/decisions.json | node cli.mjs annotate --run DEMO_ID
```

Each call replaces the notes for that run and refreshes its project copy. Test results stay unchanged. Use the exact repository name or local candidate ID and an inspected file. The [complete demo notes](demo/decisions.json) include entries like this one.

```json
[
  {
    "source": "portable",
    "file": "normalize.mjs",
    "status": "used",
    "part": "Windows separators",
    "target": "combined/normalize.mjs",
    "reason": "Normalize backslashes before splitting the path.",
    "alternative": "The simple selector handles forward slashes only.",
    "impact": "The combined sample passes the Windows case that simple failed."
  }
]
```

Choose `considered` for an evaluated option, `learned` for an idea you applied independently, and `used` for confirmed reuse. Label expected benefits as estimates. Keep required copyright and license notices with any reused code.

### Thank a maintainer

For a pinned GitHub source marked `used` or `learned`, copy the draft in the report or preview it locally. The demo uses local fixtures, so it cannot publish a thank-you.

```sh
node cli.mjs thanks 1 https://github.com/OWNER/REPO/discussions/123 --run RUN_ID
```

1. Replace the URL with an existing discussion in the source repository that welcomes feedback. The number selects a decision starting at 1.
2. Review the exact public message, destination and confirmation digest. The preview sends nothing.
3. To publish, set `FORKENSTEIN_THANKS_TOKEN` in your environment with permission to write to the discussion. Repeat the same command with `--confirm DIGEST` using the returned digest. Never paste the token into a report or commit it.

A confirmed reply appears publicly under your account. Notifications depend on the recipient's subscriptions. Forkenstein has no automatic outreach, email sender or private messaging feature. One pending or successful post per discussion is allowed per storage directory. If a request fails, inspect GitHub and the receipt in the storage directory's `thanks/` folder before retrying.

## Offline demo from a checkout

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
| `node cli.mjs run --docker --agents`                                  | Run the default contract with a container lab, then request routed Codex reviews.                                                                         |
| `node cli.mjs run --config local.json --local-only --trusted-local`   | Execute your own reviewed local fixtures. For a working example, change into `demo/` and run `node ../cli.mjs run --config config.json --trusted-local`. |
| `node cli.mjs demo --docker`                                          | Run the fixture suite inside Docker.                                                                                                                     |
| `node cli.mjs review`                                                 | Run or replace routed reviews for the selected report.                                                                                                    |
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
- **Budget.** A comparison defaults to 10 hits per query and one page. Standalone `find` defaults to 20 hits. The [routing table](#smart-routing) gives the default `screenLimit`, `shortlist` and sampled file budgets. Explicit candidates are separate from the shortlist and default to 12 files. If you set only `shortlist`, the screening limit becomes twice that number, capped at 100. Counts accept 1–100 and `pages` accepts 1–10. Review omissions and duplicate commits before drawing conclusions.
- **Cases.** Define at least one mandatory requirement with a unique ID. A case calls an exported function with JSON `args` and compares its returned JSON value with `expected` using strict deep equality. Use `"export":"parse"` for a named function. JavaScript and TypeScript use the default export when omitted. Name the function explicitly for Python. Async functions work. Every case for a requirement must pass. Keep inputs independent because each candidate runs its cases in one process.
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

## Smart routing

Forkenstein uses local rules to choose a search budget and the number of reviewers. You can inspect the decision without contacting GitHub or a model.

```sh
node cli.mjs route "age calculator"
node cli.mjs route "compare API libraries"
node cli.mjs route "full stack payment integration"
node cli.mjs route --config demo/config.json
```

| Level | Native sessions including coordinator | CLI review roles | Repos screened for source | Files per sample | Finalists | Evidence samples per list |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Lite | 1 | Generalist | 3 | 6 | 2 | 2 |
| Standard | 2 | Integrator, Verifier | 6 | 8 | 4 | 4 |
| Deep | 3 | Scout, Integrator, Verifier | 10 | 12 | 5 | 8 |

**Automatic selection checks Deep first.** The rules inspect the feature description, requirement labels and contract counts. A short description can produce a different plan from a complete contract.

1. **Deep** applies to assemblies, at least 6 requirements, 5 explicit candidates, 20 acceptance cases, or recognized sensitive or complex terms such as payments and authentication.
2. **Standard** applies to at least 3 requirements, 2 explicit candidates, 8 cases, or recognized integration and comparison terms.
3. **Lite** applies to recognized small tasks such as calculators, HTML widgets and single-file helpers when neither higher level matched. Unrecognized tasks default to Standard.

See [the routing rules](lib/routing.mjs) for exact English and Arabic keywords. Use `--level auto|lite|standard|deep` on `find`, `run`, `agent`, `demo`, `challenge` or `review`. A comparison contract can also set `"level": "standard"`. A CLI override takes precedence. Explicit search budgets override defaults. Every level uses the same mandatory test and license gates.

### What each reviewer sees

The native skill coordinates the selected roles in Codex. Lite uses the current session. In Standard the Integrator also owns discovery. Deep assigns discovery to a Scout. The [skill workflow](SKILL.md) explains delegation and what happens when a role is unavailable.

Standalone discovery and comparison do not start paid reviews automatically. Use `review` on a saved comparison, or add `--agents` to `run`, `demo` or `challenge`. These invoke separate read-only Codex sessions and can consume quota. The CLI review panel records only these assessments. The `court` command has a separate Advocate, Challenger and Judge workflow.

| Role | Evidence in addition to the shared requirements, candidate states and gaps |
| --- | --- |
| Scout | Search queries, pinned references, license notices and matched excerpts |
| Integrator | Target runtime, imports, new dependencies, assembly parts and integration risks |
| Verifier | Acceptance cases and failed observations to help design counterexamples |
| Generalist | A smaller sample covering all three responsibilities |

To compare budgets locally, run the following commands after a saved comparison. Use `--run ID` to select a particular one.

```sh
node cli.mjs review --preview --level lite
node cli.mjs review --preview --level deep
node cli.mjs review --preview --project-report
```

Check `requests` for the actual evidence, including omitted counts, before allowing a model call. Preview does not send data, run reviewers or change the saved verdict. For a live review, use a compatible Codex CLI, check `codex login status` and remove `--preview`. Review [security guidance](SECURITY.md) first.

### Search and analysis cache

- `find --brief` returns compact JSON with pinned links and omission counts. Use `--json` to inspect the full search result. A saved discovery report retains the full matches.
- Successful, nonempty searches without warnings or incomplete responses are cached per project for **30 minutes**. The key includes query definitions, pages and result limit. A hit can still require network access to check repository visibility and resolve the current revision.
- Forkenstein reuses pinned files, matched lines and dependency graphs when their cache keys match. New revisions and changed contents invalidate relevant analysis. The search cache never grants a passing verdict.
- Use `--refresh` to bypass cached data for a fresh search or comparison. `find --no-project-report` skips persistent discovery caches. Keep search terms public and treat local storage as private.

## Docker agent

The agent prepares the execution environment. Smart routing chooses how much evidence to inspect and who reviews it. You can use either feature independently.

| Command | Effect |
| --- | --- |
| `node cli.mjs doctor` | Detect root-level project markers, runtime and the optional browser dependency. |
| `node cli.mjs doctor --docker` | Probe the current engine, list missing images and test available runtimes without pulling images. |
| `node cli.mjs agent` | Check readiness, try to start an installed Docker Desktop when needed and write an HTML report. |
| `node cli.mjs agent --config examples/github.json` | Prepare the lab and evaluate the contract in one invocation. |
| `node cli.mjs finish-windows` | Set WSL 2 as the default, start Docker Desktop, pull both images, run smoke tests and run the bundled Docker demo. |

Use a trusted local Linux container engine. On Windows, enable hardware virtualization, install WSL 2 and Docker Desktop, then restart if Windows requests it. On macOS, install Docker Desktop. On Linux, start Docker Engine and check access to its socket. The agent leaves installation, firmware changes, license acceptance and reboots to the user.

The agent checks for `node:22-alpine` and `python:3.13-alpine`, downloads missing images and runs a small JavaScript, TypeScript and Python function. The readiness report includes setup time, passed probes and a snapshot of **whole-system memory use**. That percentage includes unrelated applications.

If setup is blocked, inspect `ready`, `steps` and `action` in the output. The command returns a nonzero status. With a valid contract, it can still produce an inspection-only comparison. It never retries untrusted code on the host. A ready lab confirms the runtimes work. Each candidate still needs its own acceptance tests.

| Symptom | Next check |
| --- | --- |
| Virtualization inactive after setup | Restart Windows. If it stays inactive, check Intel VT-x or AMD SVM in the machine's firmware. |
| Docker CLI present but no Linux engine | Open Docker Desktop, review first-run prompts, select Linux containers and retry `doctor --docker`. |
| Image download failed | Check connectivity and registry access, then rerun `agent`. |
| Functions pass but a web page fails | Test the actual interface separately. A function check cannot verify layout or clicks. |

## Browser tests

Use this runner for **reviewed, trusted, standalone HTML**. It runs a local Chromium browser, blocks network requests and loads the HTML content directly. Keep CSS and scripts inline. Adjacent assets and application servers are outside this runner's scope.

With Chrome installed, run these commands in PowerShell from the checkout. Replace the example HTML path with your own page. The repository includes the [test plan](examples/age-browser.json), not the age calculator itself.

```powershell
npm install --prefix "$env:LOCALAPPDATA\Forkenstein\Browser" --ignore-scripts --save-exact playwright-core@1.66.1
node cli.mjs browser "$HOME/Desktop/Age Calculator.html" --trusted-local --config examples/age-browser.json
```

Edit the selectors and expected values for your UI. A plan can set a fixed `date` in `YYYY-MM-DD` format, or select Edge with `"channel": "msedge"`. Each named test fills fields, optionally clicks a selector and compares trimmed text against `expect`.

The runner creates a fresh page at **390 px** and **1280 px**. Tests run sequentially within each width, so repeated submissions can expose state bugs. It also checks horizontal overflow and page errors. The HTML report includes initial and post-interaction screenshots. Set `"capture": true` on the step you want pictured. Review screenshots for private data before sharing.

## Measuring AI usage

### How we measured the four builds

We ran one trial per approach with the same Codex configuration and medium reasoning effort. Each builder received the same requirements for a standalone Arabic age calculator. We used separate ephemeral sessions with web search, tools and nested delegation excluded from the task. All four approaches started together, so elapsed times include contention.

The benchmark used the role-specific evidence from `review --preview --level lite`, `standard` and `deep` for the same [pinned reference](https://github.com/okhaled11/Age-Calculator-app/tree/9ca5da5fe2d6034017506bd2dd926d3dbdf70f6b). Its reuse rights were unresolved. Each builder wrote original code. The [routing rules](#smart-routing) selected Lite automatically. We forced the other two levels to measure the extra work.

| Approach | How the build ran |
| --- | --- |
| From scratch | One builder received the requirements alone. |
| Lite | One Generalist built the page with the saved evidence. |
| Standard | A Verifier suggested edge cases. An Integrator used that advice and the saved evidence to build the page. |
| Deep | A Scout checked provenance while a Verifier examined edge cases. An Integrator used both responses and the saved evidence. |

This was a controlled build using routed inputs. We supplied the evidence directly and counted every participating Codex session. A full interactive skill invocation can also spend tokens on discovery, reading files, coordination, debugging and preparing reports. The original search and the browser checks were outside the measured sessions.

We ran the [age calculator browser plan](examples/age-browser.json) at 390 and 1280 pixels with the date fixed to 2027-01-02. We targeted the submit button specifically and added a reset check at each width. The 18 checks cover the supplied cases and horizontal overflow. They do not score visual design, accessibility or maintainability.

### Token breakdown

We summed the completed-turn counters across all seven Codex sessions, grouped by approach. Cached input is already part of input. Elapsed time covers the whole approach, including any parallel work.

| Approach | Input | Cached portion | Output | Total | Uncached input + output |
| --- | ---: | ---: | ---: | ---: | ---: |
| From scratch | 10,509 | 7,424 | 4,712 | 15,221 | 7,797 |
| Lite | 10,876 | 7,424 | 4,801 | 15,677 | 8,253 |
| Standard | 21,856 | 14,848 | 4,555 | 26,411 | 11,563 |
| Deep | 32,832 | 22,272 | 5,364 | 38,196 | 15,924 |

Standard's Verifier accounted for 10,983 tokens. Deep's Scout and Verifier together accounted for 22,007. This explains most of the difference from Lite. Whether that review effort catches more defects on complex projects requires a separate benchmark.

## Historical Benchmarks

The following measurements used different procedures. Comparing them directly with the four builds above would mix changes in the workflow, cache usage and prompt context.

### Offline evidence preview in v2.6.0

Replaying a saved comparison for an offline age calculator selected Lite. The old review path would have sent the same evidence to three reviewers. The new plan prepared one Generalist request.

| Evidence sent to reviewers | Previous plan | Lite plan |
| --- | ---: | ---: |
| Planned requests | 3 | 1 |
| Combined UTF-8 evidence bytes | 5,337 | 1,186 |

That is **77.78% less evidence by byte count** for this saved run. The preview made no AI calls. It excludes instructions, model replies, discovery and other tool calls. It cannot establish a token or billing reduction.

### Recorded Codex comparison before smart routing

Two separate sessions built an offline Arabic age calculator with the same requirements and reasoning effort. One started from scratch. The other used a single Integrator with existing Forkenstein evidence. Both passed the same 18 browser checks, including reset at both widths.

| Metric | From scratch | With saved Forkenstein evidence |
| --- | ---: | ---: |
| Input tokens including cache | 10,495 | 44,236 |
| Cached input tokens | 0 | 35,113 |
| Output tokens | 4,473 | 5,150 |
| **Total tokens** | **14,968** | **49,386** |
| Uncached input plus output | 14,968 | 14,273 |
| Elapsed time | 93.84 s | 113.44 s |
| Browser checks passed | 18/18 | 18/18 |

The second session used **229.94% more total tokens**. Excluding all cached input yields **4.64% fewer uncached input plus output tokens**. Cached tokens can still count toward charges or quotas. The runs overlapped, and the original search and independent browser checks were outside both usage logs. This single pair predates v2.6.0 and cannot predict savings for other projects.

## Compare your own runs

Collect separate Codex JSONL event logs for the same task, model, effort, tools and acceptance criteria. Keep logs out of version control. Repeat trials and record whether caches were warm. Include separate worker and discovery usage if you want end-to-end totals.

```sh
node cli.mjs usage scratch.jsonl skill.jsonl
```

The command reads `turn.completed` usage counters locally and writes a comparison report without calling a model. It rejects failed turns and invalid usage counters. Total tokens equal input plus output. Cached input is already included in input. Percentage change is `100 × (skill total / scratch total − 1)`. A positive number means the skill run used more tokens.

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
docker pull python:3.13-alpine
node cli.mjs demo --docker
node cli.mjs run --config examples/github.json --docker
```

- **Default inspection** downloads public source samples without running them. Set `GITHUB_TOKEN` or `GH_TOKEN` in your environment for authenticated GitHub API requests. Code search may require authentication. Search strings are sent to GitHub. Keep private project details out of queries.
- **Docker** requires a running Linux container engine with the image already pulled. The runner streams files through stdin, with no host directory mounted. It uses a non-root user, a temporary workspace, a read-only root filesystem, disabled networking, dropped capabilities, 256 MB memory, one CPU, a PID limit and a 25-second process deadline. There is no automatic fallback to host execution.
- **Trusted local** runs code directly with your OS permissions. Use it only for reviewed modules you control. It does not isolate the host. Never point it at untrusted downloads. The built-in offline demo uses this mode for the bundled examples. The local Python runner respects `FORKENSTEIN_PYTHON`, then checks `%LOCALAPPDATA%\Forkenstein\Python313\python.exe` on Windows before falling back to the system interpreter.
- The container lab runs self-contained JavaScript, erasable Node TypeScript and Python functions. It does not install dependencies or launch browsers. See [the runtime examples](docs/V2.md#runtime-examples). Keep stdout clear for the result protocol. Timing is single-run diagnostic data. Review hostile or complex code in a dedicated environment.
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

Run `npm run check` for the release smoke test. See the [release checklist](RELEASING.md) before distributing a build.

## Copyright and redistribution

Copyright (c) 2027 Omar Khaled. Forkenstein is distributed under the [MIT License](LICENSE). Preserve its copyright and permission notice when redistributing the software or substantial portions of it. See [NOTICE](NOTICE) for the bundled examples. Each donor keeps its own license.

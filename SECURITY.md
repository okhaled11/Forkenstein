# Security policy

## Version 2 boundaries

- Project reports can contain source excerpts, target details and private notes. Check ignore rules and review before sharing. Keep FORKENSTEIN_THANKS_TOKEN out of project files. Confirmed thanks publish a public GitHub comment with a pinned source link under your account.

- The pinned download cache, module graphs, local receipts and rollback copies are working data. Protect the entire project directory. Do not publish generated runs.
- A Git worktree shares Git metadata with the checkout. It is not a sandbox. Project checks run local scripts with host privileges only after explicit flags. Inspect the checkout and dependencies first.
- Audit lookups disclose package names to the selected service. OSV receives exact versions as well. Both query modes are opt-in. Disallow private package names unless authorized.
- The MCP server exposes saved evidence, including candidate outputs, to its client. Use trusted clients. It has no write, shell, download or adoption tools.
- Review Judge proposals as untrusted suggestions. Check the expected outputs independently before using them to change the acceptance contract.

Security fixes target the latest release. Earlier snapshots may lack donor-chain checks. Regenerate old runs before staging.

## Report a concern privately

Use the repository's Security tab and select **Report a vulnerability** if enabled. If private reporting is unavailable, ask the maintainer for a private contact channel without posting sensitive details. Include the version, OS, command, expected boundary and a minimal synthetic fixture. Never attach real credentials, private code or a complete run directory.

## Trust boundaries

| Input | Handling | Remaining responsibility |
| --- | --- | --- |
| Repository search | Requests public results. API credentials go only to api.github.com. Raw downloads use a pinned commit without API credentials. | Keep project details out of queries and use a minimally scoped token. |
| Donor files | Inspection is the default. Sensitive filenames, traversal, symlinks and oversized files are excluded or rejected. | Use dedicated fixture directories. Secrets can exist under ordinary filenames. |
| Execution | Use `--docker` for external code. The container receives a text sample via stdin. | Choose an isolated engine and review the image. `--trusted-local` runs directly on your host. |
| Model review | Optional. Common credential patterns and selected JSON fields are masked before sending the prompt. | Model input can contain business logic and private data. Inspect the run before requesting review. Local reports are not redacted. |
| Stored runs | Digest comparisons check snapshots against the local record. | Protect the record itself. An attacker able to rewrite both files and metadata can invalidate the comparison. |
| Staging | Requires eligibility, checks donor files and writes a new directory. | Review notices, executable files, install scripts, transitive imports and tests before integrating. |

Reports and donor text may contain misleading instructions. Treat them as data. Never use `--trusted-local` on a checkout from a contributor. The included demo assumes you trust this distribution. A model's review cannot override a failing acceptance check.

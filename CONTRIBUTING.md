# Contributing

Use Node.js 22.12 or newer. Run `npm test` and `npm run check` from a clean checkout. No install step is needed. Add deterministic fixtures with explicit expected outputs. Keep network calls and paid model requests out of the default test suite.

For a ranking change, provide the old and new ordering and explain what the user would see in `decision.md`. For an execution change, test missing runners and confirm that untrusted code never falls back to host execution. For a donor mapping change, test stale content and preservation of notices.

Keep examples synthetic and include any applicable license texts. Never commit `.forkenstein/` or credentials. Update the English README and changelog for user-facing behavior. Use the pull request template and follow the [security policy](SECURITY.md) for confidential reports.

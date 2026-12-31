# Release checklist

1. Review the version in `package.json`, changes in `CHANGELOG.md`, root license, NOTICE and both demo licenses.
2. Run `npm test` and `npm run check`. Run `node cli.mjs demo --docker` on a machine with the Linux image and check `node cli.mjs verify`.
3. Review `npm pack --dry-run` and the source archive file list. Exclude generated runs, credentials, local configuration and donor downloads.
4. Extract the archive into a clean directory. Repeat the smoke test and inspect the dashboard. Calculate a SHA-256 checksum of the final ZIP and distribute it alongside the file.
5. Review CI results before tagging. Publishing requires an explicit maintainer decision. The package stays private on npm by default.

# Reading the provenance trail

Start with the included fixtures.

```sh
node cli.mjs demo
node cli.mjs trace combined leaf.mjs
node cli.mjs verify
node cli.mjs stage combined vendor/path-helper
```

Each trace is ordered from destination to original donor. A step records the candidate, file, license metadata, SHA-256 and the stated reason for the mapping. An unmodified GitHub donor points to a commit-specific source URL. For local donors the path refers to the fixture directory. Use the file field to locate the source within it.

`verify` reads all candidate snapshots and their recorded links. A mismatch exits with code 1. Regenerate the run from known sources instead of editing the saved digest. These checks depend on the integrity of the run record. They do not authenticate the publisher.

For redistribution retain the donor licenses, inspect relevant subdirectory notices and review the original source terms. Passing an SPDX allowlist is an initial filter. The root MIT license applies to Forkenstein itself.

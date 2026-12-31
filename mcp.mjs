#!/usr/bin/env node
import fs from "node:fs";
if (process.argv[2]) process.chdir(process.argv[2]);
const { home } = await import("./lib/io.mjs");
if (fs.lstatSync(home, { throwIfNoEntry: false })?.isSymbolicLink())
  throw Error("Invalid run directory");
const { serve } = await import("./lib/mcp.mjs");
await serve();

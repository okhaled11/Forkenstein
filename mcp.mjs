#!/usr/bin/env node
import fs from "node:fs";
if (process.argv[2]) process.chdir(process.argv[2]);
if (fs.lstatSync(".forkenstein", { throwIfNoEntry: false })?.isSymbolicLink())
  throw Error("Invalid run directory");
const { serve } = await import("./lib/mcp.mjs");
await serve();

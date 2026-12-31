import path from "node:path";
import { check, root } from "./io.mjs";
export function connection(client, project = root) {
  const args = [
    path.resolve(import.meta.dirname, "../mcp.mjs"),
    path.resolve(project),
  ];
  const command = process.execPath;
  if (client === "opencode")
    return {
      mcp: {
        forkenstein: {
          type: "local",
          command: [command, ...args],
          enabled: true,
        },
      },
    };
  if (client === "copilot")
    return { servers: { forkenstein: { type: "stdio", command, args } } };
  check(
    ["claude", "cursor", "gemini", "windsurf"].includes(client),
    "Choose claude, cursor, gemini, windsurf, copilot or opencode",
  );
  return { mcpServers: { forkenstein: { command, args } } };
}

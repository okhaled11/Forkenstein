# Read-only MCP server

Run a demo or comparison in the project first. Then generate a configuration using the installed CLI. The command prints JSON for review and does not edit application settings.

```sh
node cli.mjs connect claude
node cli.mjs connect cursor
node cli.mjs connect gemini
node cli.mjs connect windsurf
node cli.mjs connect copilot
node cli.mjs connect opencode
```

Pass an optional absolute project folder after the client name. Merge the generated server into the client's MCP settings, preserving other servers. The [templates](../integrations/) use placeholder paths. The Copilot template targets VS Code. The OpenCode template uses a local command array. The remaining templates use a stdio `mcpServers` object. Client releases and configuration locations vary. Test the server in the intended application before rollout.

To connect another host, launch `node /absolute/path/to/forkenstein/mcp.mjs /absolute/path/to/project`. The server uses newline-delimited JSON-RPC over stdin and stdout. From the target directory, `node /absolute/path/to/cli.mjs mcp` is equivalent.

| Tool    | Arguments       | Output                        |
| ------- | --------------- | ----------------------------- |
| summary | none            | Ranking, scope and current ID |
| why     | candidate       | Cases and coverage            |
| graph   | candidate       | Files, symbols and imports    |
| impact  | candidate, file | Reverse reachability          |
| trace   | candidate, file | Donor paths                   |
| genome  | candidate       | Byte contributions            |
| audit   | candidate       | Stored inventory and warnings |
| verify  | none            | Snapshot checks               |

All tools also accept an optional `run` string. Reads are scoped to saved runs. There is no server command for code execution, downloads, staging or editing. A connected client can still see project details and donor excerpts. Use trusted clients and keep model sharing policies in mind.

Example host prompt: “Use Forkenstein summary, explain the top two candidates, and trace the normalization module to its donor. Tell me what has not been tested.”

The release tests the stdio handshake and tool responses locally. The templates do not certify live compatibility with every editor.

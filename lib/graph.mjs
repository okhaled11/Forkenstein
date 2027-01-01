import path from "node:path";
import { isBuiltin } from "node:module";
import { fileURLToPath } from "node:url";
import { Parser, Language } from "../vendor/tree-sitter.js";
import { check, legal } from "./io.mjs";
import { analyzeModule } from "./languages.mjs";
await Parser.init();
const parsers = {};
for (const language of [
  "javascript",
  "typescript",
  "tsx",
  "python",
  "go",
  "rust",
]) {
  const parser = new Parser();
  parser.setLanguage(
    await Language.load(
      fileURLToPath(
        new URL("../vendor/tree-sitter-" + language + ".wasm", import.meta.url),
      ),
    ),
  );
  parsers[language] = parser;
}
export function languageOf(name) {
  const ext = path.extname(name).toLowerCase();
  return (
    {
      ".py": "python",
      ".go": "go",
      ".rs": "rust",
      ".tsx": "tsx",
      ".ts": "typescript",
      ".mts": "typescript",
      ".cts": "typescript",
    }[ext] || (/^\.[cm]?jsx?$/.test(ext) ? "javascript" : null)
  );
}
export function parseModule(name, body) {
  const parser = parsers[languageOf(name)];
  check(parser, "No parser for " + name);
  return parser.parse(body);
}
const extensions = [
  "",
  ".js",
  ".mjs",
  ".cjs",
  ".jsx",
  ".ts",
  ".tsx",
  ".json",
  ".css",
];
const resolve = (file, ref, files) => {
  const base = path.posix.normalize(
    path.posix.join(path.posix.dirname(file), ref),
  );
  const possible = [base, base + "/index"];
  for (const p of possible)
    for (const ext of extensions)
      if (Object.hasOwn(files, p + ext)) return p + ext;
};
export function analyze(files) {
  const edges = [],
    symbols = [],
    issues = [],
    packages = new Set();
  const nodes = Object.entries(files)
    .filter(([name]) => !legal(name))
    .map(([name, body]) => ({ name, bytes: Buffer.byteLength(body) }));
  for (const { name } of nodes) {
    const language = languageOf(name);
    if (!language) continue;
    const tree = parseModule(name, files[name]);
    try {
      const root = tree.rootNode;
      if (root.hasError) issues.push({ file: name, reason: "parse error" });
      if (["python", "rust", "go"].includes(language)) {
        analyzeModule(language, name, tree, files, edges, symbols, issues);
        continue;
      }
      const types = [
        "import_statement",
        "export_statement",
        "call_expression",
        "variable_declarator",
        "function_declaration",
        "class_declaration",
        "interface_declaration",
        "type_alias_declaration",
        "method_definition",
      ];
      for (const node of root.descendantsOfType(types)) {
        const line = node.startPosition.row + 1;
        const symbol = node.childForFieldName("name")?.text;
        if (symbol) symbols.push({ file: name, line, symbol, kind: node.type });
        let literal = node.childForFieldName("source");
        if (node.type === "call_expression") {
          const fn = node.childForFieldName("function")?.text;
          if (!["require", "import"].includes(fn)) continue;
          literal = node.childForFieldName("arguments")?.namedChild(0);
          if (literal?.type !== "string") {
            issues.push({ file: name, line, reason: "dynamic module path" });
            continue;
          }
        }
        if (!literal) continue;
        const ref = literal.text.slice(1, -1);
        const relative = ref.startsWith(".");
        const builtin = isBuiltin(ref);
        const to = relative ? resolve(name, ref, files) : undefined;
        const pkg =
          !relative && !builtin
            ? ref
                .split("/")
                .slice(0, ref.startsWith("@") ? 2 : 1)
                .join("/")
            : undefined;
        if (pkg) packages.add(pkg);
        if (relative && !to)
          issues.push({ file: name, line, reason: "missing " + ref });
        edges.push({
          from: name,
          line,
          ref,
          to,
          pkg,
          kind: relative
            ? to
              ? "file"
              : "unresolved"
            : builtin
              ? "builtin"
              : "package",
        });
      }
    } finally {
      tree.delete();
    }
  }
  return { nodes, edges, symbols, issues, packages: [...packages].sort() };
}
export function walkGraph(graph, query, reverse = false) {
  check(
    typeof query === "string" && query.trim(),
    "Supply an entry file or symbol",
  );
  const matches = graph.nodes.some((n) => n.name === query)
    ? [query]
    : [
        ...new Set(
          graph.symbols.filter((s) => s.symbol === query).map((s) => s.file),
        ),
      ];
  check(
    matches.length === 1,
    matches.length
      ? "Ambiguous symbol. Choose a file: " + matches.join(", ")
      : "No matching module or symbol: " + query,
  );
  const files = new Set(matches);
  for (const file of files)
    for (const e of graph.edges)
      if (e.to && (reverse ? e.to : e.from) === file)
        files.add(reverse ? e.from : e.to);
  return {
    entry: matches[0],
    files: [...files],
    packages: [
      ...new Set(
        graph.edges.filter((e) => files.has(e.from) && e.pkg).map((e) => e.pkg),
      ),
    ],
    issues: graph.issues.filter((i) => files.has(i.file)),
  };
}
export function selectFeature(graph, query) {
  if (
    graph.nodes.some((n) => n.name === query) ||
    graph.symbols.some((s) => s.symbol === query)
  )
    return walkGraph(graph, query);
  const tokens = query.toLowerCase().match(/[a-z0-9]+/g) || [];
  const scored = graph.nodes
    .filter((n) => languageOf(n.name))
    .map((n) => {
      const text = [
        n.name,
        ...graph.symbols.filter((s) => s.file === n.name).map((s) => s.symbol),
      ]
        .join(" ")
        .toLowerCase();
      return {
        name: n.name,
        score: tokens.filter((t) => text.includes(t)).length,
      };
    })
    .sort((a, b) => b.score - a.score);
  check(
    scored[0]?.score && scored[0].score !== scored[1]?.score,
    "No unique feature. Choose an exact symbol or filename.",
  );
  return walkGraph(graph, scored[0].name);
}

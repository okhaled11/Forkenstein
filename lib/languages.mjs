import { posix as path } from "node:path";
const types = [
  "function_definition",
  "class_definition",
  "function_declaration",
  "method_declaration",
  "type_spec",
  "function_item",
  "enum_item",
  "struct_item",
  "trait_item",
  "mod_item",
  "import_spec",
  "import_statement",
  "import_from_statement",
  "use_declaration",
];
export function analyzeModule(lang, name, tree, files, edges, symbols, issues) {
  const root = tree.rootNode;
  for (const node of root.descendantsOfType(types)) {
    const line = node.startPosition.row + 1;
    const symbol = node.childForFieldName("name")?.text;
    if (symbol && !node.type.startsWith("import"))
      symbols.push({ file: name, line, symbol, kind: node.type });
    function link(ref, paths, local = false) {
      const to = paths.find((k) => Object.hasOwn(files, k));
      const kind = to ? "file" : local ? "unresolved" : "external";
      if (kind === "unresolved")
        issues.push({ file: name, line, reason: "missing " + ref });
      edges.push({ from: name, line, ref, paths, to, kind, language: lang });
    }
    if (lang === "python") {
      const moduleName = node.childForFieldName("module_name")?.text || "";
      if (!["import_statement", "import_from_statement"].includes(node.type))
        continue;
      const refs = node
        .childrenForFieldName("name")
        .map((n) => n.childForFieldName("name")?.text || n.text);
      const targets =
        moduleName && !/^\.+$/.test(moduleName)
          ? [moduleName]
          : refs.map((r) => moduleName + r);
      for (const ref of targets) {
        const dots = ref.match(/^\.+/)?.[0].length || 0;
        const base = dots
          ? path.join(path.dirname(name), "../".repeat(dots - 1))
          : ".";
        const p = path.join(base, ref.slice(dots).replaceAll(".", "/"));
        link(ref, [p + ".py", p + "/__init__.py"], dots > 0);
      }
    } else if (lang === "go" && node.type === "import_spec") {
      const ref = node.childForFieldName("path")?.text.slice(1, -1);
      if (!ref) continue;
      const module = files["go.mod"]?.match(/^module\s+(\S+)/m)?.[1];
      if (module && ref.startsWith(module + "/")) {
        const dir = ref.slice(module.length + 1);
        const targets = Object.keys(files).filter(
          (k) =>
            path.dirname(k) === dir &&
            k.endsWith(".go") &&
            !k.endsWith("_test.go"),
        );
        if (!targets.length) link(ref, [], true);
        for (const p of targets) link(ref, [p], true);
      } else link(ref, []);
    } else if (lang === "rust") {
      if (node.type === "mod_item" && !node.childForFieldName("body")) {
        const base = path.join(path.dirname(name), symbol);
        link(symbol, [base + ".rs", base + "/mod.rs"], true);
      }
      if (node.type === "use_declaration") {
        const ref = node.childForFieldName("argument")?.text || "";
        const parts = ref.split("::");
        if (parts[0] === "crate" && parts[1])
          link(ref, [
            "src/" + parts[1] + ".rs",
            "src/" + parts[1] + "/mod.rs",
            parts[1] + ".rs",
          ]);
        else link(ref, []);
      }
    }
  }
}

import { parseModule, languageOf } from "./graph.mjs";
import { check, hash } from "./io.mjs";
export function sliceSymbol(file, body, symbol) {
  const lang = languageOf(file);
  check(
    ["python", "typescript", "javascript", "tsx"].includes(lang),
    "Unsupported slicing language",
  );
  const tree = parseModule(file, body);
  try {
    const root = tree.rootNode;
    check(!root.hasError, "Cannot slice invalid syntax");
    const functions = new Map(),
      keep = new Set();
    for (const stmt of root.namedChildren) {
      const decl =
        stmt.type === "export_statement"
          ? stmt.childForFieldName("declaration")
          : stmt;
      if (
        ["function_declaration", "function_definition"].includes(decl?.type)
      ) {
        const name = decl.childForFieldName("name")?.text;
        check(name && !functions.has(name), "Ambiguous function");
        functions.set(name, stmt);
      } else {
        check(
          [
            "comment",
            "import_statement",
            "import_from_statement",
            "hash_bang_line",
          ].includes(stmt.type) ||
            (stmt.type === "expression_statement" &&
              stmt.namedChild(0)?.type === "string"),
          "Only top-level functions, imports, comments and directives are supported",
        );
        keep.add(stmt);
      }
    }
    check(functions.has(symbol), "Expected an exact top-level function name");
    const needed = new Set([symbol]);
    for (const name of needed) {
      const stmt = functions.get(name);
      keep.add(stmt);
      for (const ref of stmt.descendantsOfType([
        "identifier",
        "type_identifier",
        "shorthand_property_identifier",
      ])) {
        if (functions.has(ref.text)) needed.add(ref.text);
      }
    }
    const removed = [],
      lines = body.split("\n");
    for (const [name, node] of functions) {
      if (keep.has(node)) continue;
      check(
        !/copyright|spdx-license|@license|@preserve/i.test(node.text),
        "Preserve embedded notice in " + name,
      );
      check(
        !lines[node.startPosition.row]
          .slice(0, node.startPosition.column)
          .trim() &&
          !lines[node.endPosition.row].slice(node.endPosition.column).trim(),
        "Place declarations on separate lines",
      );
      removed.push({
        name,
        from: node.startPosition.row + 1,
        to: node.endPosition.row + 1,
      });
      lines.fill("", node.startPosition.row, node.endPosition.row + 1);
    }
    const code = lines.join("\n");
    return {
      code,
      transform: {
        symbol,
        file,
        removed,
        retained: [...needed],
        originalDigest: hash(body),
        generatedDigest: hash(code),
      },
    };
  } finally {
    tree.delete();
  }
}

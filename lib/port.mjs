import { check, hash } from "./io.mjs";
import { parseModule } from "./graph.mjs";
import { trace, sourceFiles } from "./provenance.mjs";
export function angularDraft(body) {
  // Recognize a deliberately small grammar. Never evaluate template expressions.
  const tree = parseModule("component.ts", body);
  let header = "";
  try {
    check(!tree.rootNode.hasError, "Invalid TypeScript");
    for (const node of tree.rootNode.namedChildren) {
      if (node.type !== "comment") break;
      header += node.text + "\n";
      body = body.slice(node.text.length + body.indexOf(node.text));
    }
  } finally {
    tree.delete();
  }
  const match = body.match(
    /^\s*(?:import\s*\{\s*Component(?:\s*,\s*Input)?\s*\}\s*from\s*['"]@angular\/core['"];?\s*)?@Component\(\s*\{\s*(?:selector\s*:\s*['"][\w-]+['"]\s*,\s*)?template\s*:\s*([\x60'"])([^\x60]+?)\1\s*,?\s*\}\s*\)\s*export\s+class\s+([A-Z]\w*)\s*\{([^{}]*)\}\s*$/,
  );
  check(
    match,
    "Only a single inline Angular component with simple inputs is supported",
  );
  const [, , template, name, fields] = match;
  const inputs = [];
  const rest = fields.replace(
    /@Input\(\)\s+(?:public\s+)?([a-zA-Z_]\w*)[!?]?\s*:\s*(?:string|number)\s*;/g,
    (_, prop) => {
      inputs.push(prop);
      return "";
    },
  );
  check(
    !rest.trim() && new Set(inputs).size === inputs.length,
    "Unsupported class members",
  );
  const tag = template
    .trim()
    .match(
      /^<(h[1-6]|span|p|div|strong|label)(?: class="([\w -]+)")?>([^<>&\r\n]+)<\/\1>$/,
    );
  check(tag, "Only a single text element is supported");
  const [, element, cls, text] = tag;
  check(
    !/[{}]/.test(text.replace(/\{\{\s*\w+\s*\}\}/g, "")),
    "Unsupported interpolation",
  );
  const content = text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, prop) => {
    check(inputs.includes(prop), "Undeclared input");
    return "{" + prop + "}";
  });
  const jsx =
    header +
    "\nexport default function " +
    name +
    "({" +
    inputs.join(", ") +
    "}) {\n  return <" +
    element +
    (cls ? ' className="' + cls + '"' : "") +
    ">" +
    content +
    "</" +
    element +
    ">;\n}\n";
  const parsed = parseModule("draft.jsx", jsx);
  try {
    check(!parsed.rootNode.hasError, "Unsupported JSX");
  } finally {
    parsed.delete();
  }
  return jsx;
}
export function port(dir, data, row, file) {
  check(
    row.licenseOK && file?.endsWith(".ts"),
    "Select an approved TypeScript source",
  );
  const files = sourceFiles(dir, row);
  const provenance = trace(dir, data, row.id, file);
  const jsx = angularDraft(files[file]);
  return {
    status: "unverified draft",
    jsx,
    sha256: hash(jsx),
    provenance,
    notices: row.notices.map((name) => ({ name, text: files[name] })),
  };
}

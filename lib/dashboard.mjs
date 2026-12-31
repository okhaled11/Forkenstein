const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const colors = ["#b4fa78", "#82c8ff", "#ffc18e", "#eba4ff"];
export function badge(row) {
  const text = row ? row.score + "% verified" : "pending";
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="225" height="24" role="img" aria-label="Forkenstein ' +
    esc(text) +
    '"><rect width="225" height="24" fill="#14241f"/><rect x="103" width="122" height="24" fill="#b4fa78"/><g font-family="Verdana,sans-serif" font-size="12" text-anchor="middle"><text x="52" y="16" fill="white">Forkenstein</text><text x="164" y="16" fill="#14241f">' +
    esc(text) +
    "</text></g></svg>"
  );
}
export function genomePanel(c) {
  if (!c.genome) return "";
  const metric = c.confidence;
  const warnings = [
    ...c.supply.warnings,
    ...c.graph.issues.map((i) => i.file + ": " + i.reason),
  ];
  const links = c.graph.nodes
    .map((node) => {
      const edges = c.graph.edges.filter((e) => e.from === node.name);
      const symbols = c.graph.symbols.filter((s) => s.file === node.name);
      return (
        "<details><summary>" +
        esc(node.name) +
        " · " +
        edges.length +
        " imports</summary>" +
        edges
          .map(
            (e) =>
              "<div>Line " +
              e.line +
              " → " +
              esc(e.to || e.ref) +
              " · " +
              esc(e.kind) +
              "</div>",
          )
          .join("") +
        "<p>" +
        symbols.map((s) => esc(s.symbol) + " L" + s.line).join(" · ") +
        "</p></details>"
      );
    })
    .join("");
  return (
    '<div class="dna"><b>Feature genome</b> · ' +
    c.genome.total +
    " source bytes · " +
    esc(c.strategy) +
    '<div style="display:flex;height:10px;border-radius:6px;overflow:hidden;margin:12px 0">' +
    c.genome.shares
      .map(
        (s, i) =>
          '<span style="background:' +
          colors[i % 4] +
          ";flex:" +
          s.bytes +
          '"></span>',
      )
      .join("") +
    "</div>" +
    c.genome.shares
      .map(
        (s, i) =>
          '<details><summary style="color:' +
          colors[i % 4] +
          '">' +
          esc(s.origin) +
          " · " +
          s.percent +
          "% · " +
          s.bytes +
          " B</summary>" +
          c.genome.parts
            .filter((p) => p.origin === s.origin)
            .map(
              (p) =>
                "<p>" +
                esc(p.original) +
                " → " +
                esc(p.file) +
                " · " +
                esc(p.reason) +
                "</p>",
            )
            .join("") +
          "</details>",
      )
      .join("") +
    "<p>Evidence · " +
    metric.testedRequirements +
    "/" +
    metric.totalRequirements +
    " requirements exercised · " +
    metric.cases +
    " cases · " +
    esc(metric.confidence) +
    "</p><details><summary>Dependency graph · " +
    c.graph.nodes.length +
    " files</summary>" +
    links +
    "</details><details><summary>Supply chain · " +
    warnings.length +
    " flags · OSV " +
    esc(c.supply.osv.status || c.supply.osv) +
    "</summary><pre>" +
    esc(
      JSON.stringify(
        {
          warnings,
          osv: c.supply.osv,
          registry: c.supply.registry,
          undeclared: c.undeclared,
        },
        null,
        2,
      ),
    ) +
    "</pre></details></div>"
  );
}

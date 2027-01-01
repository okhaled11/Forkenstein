import { legal } from "./io.mjs";
export function words(s) {
  return [
    ...new Set(
      s
        .toLowerCase()
        .split(/[^\p{L}\d]+/u)
        .filter(
          (t) =>
            t.length >= 2 &&
            !/^(and|the|for|with|from|use|using|add|build|create|github|library|libraries|implementation|in|to|of|an|js|ts|javascript|typescript|react|python|node|language|repo|name|description)$/.test(
              t,
            ),
        ),
    ),
  ];
}
const concepts = [
  [
    "drag and drop",
    "drag drop",
    "sortable",
    "draggable",
    "dnd",
    "سحب وإفلات",
    "سحب وافلات",
    "سحب و افلات",
  ],
  [
    "authentication",
    "login",
    "sign in",
    "signin",
    "تسجيل الدخول",
    "تسجيل دخول",
  ],
  ["dark mode", "dark theme", "theme toggle", "الوضع الليلي", "الوضع الداكن"],
  ["slugify", "url slug", "permalink", "روابط صديقة"],
  [
    "deduplication",
    "dedupe",
    "remove duplicates",
    "إزالة التكرار",
    "حذف التكرار",
  ],
  ["fuzzy search", "approximate matching", "البحث التقريبي"],
  ["autocomplete", "typeahead", "الإكمال التلقائي"],
  ["infinite scroll", "virtual scrolling", "التمرير اللانهائي"],
  ["rate limiting", "rate limiter", "throttle"],
  ["regex escape", "escape regexp", "escape regex", "escape string regexp"],
  ["localization", "internationalization", "i18n", "تعدد اللغات"],
  ["file upload", "uploader", "رفع ملفات", "رفع الملفات"],
];
export function expansions(feature) {
  const input = feature.toLowerCase().replace(/[-_]/g, " ");
  const group = concepts.find((g) => g.some((x) => input.includes(x)));
  return group?.filter((s) => /^[a-z]/.test(s) && s !== input) || [];
}
export function queriesFor(feature, extra = [], language) {
  const tokens = words(feature.replace(/\S+:\S+/g, ""));
  const phrase = tokens.slice(0, 5).join(" ") || feature;
  const lang = language ? " language:" + language : "";
  const queries = [
    feature + lang,
    ...extra,
    ...expansions(feature)
      .slice(0, 2)
      .map((s) => s + lang),
    phrase + " in:name,description,topics" + lang,
    phrase + " in:readme" + lang,
  ];
  if (tokens.length > 1)
    queries.push(tokens.slice(0, 3).join("-") + " in:name,topics" + lang);
  return [...new Set(queries.map((s) => s.trim()).filter(Boolean))]
    .slice(0, 7)
    .map((q) => ({ q }));
}
export function sourceFile(name) {
  return (
    !legal(name) &&
    /\.(?:[cm]?[jt]sx?|py|go|rs|java|rb|vue|svelte|cs|php|cpp|kt|swift|css|scss|c|h|hpp|dart|ex|lua|sh|zig|scala|clj|sql)$/i.test(
      name,
    ) &&
    !/(?:^|\/)(?:__tests__|tests?|vendor|fixtures?|examples?|docs?|dist|benchmarks?|demos?|specs?|mocks?|stories|samples?)(?:\/|$)|\.(?:test|spec|stories|min|config|d)\.[^/]+$|(?:^|\/)(?:test_|setup\.py|test\.|vite\.config)|_test\./i.test(
      name,
    )
  );
}
export function references(source, terms) {
  const hits = [];
  const needles = [
    ...new Set(
      terms
        .map((t) => t.toLowerCase().replace(/[^\p{L}\d]/gu, ""))
        .filter((t) => t.length >= 2),
    ),
  ];
  for (const [file, body] of Object.entries(source.files)) {
    if (!sourceFile(file)) continue;
    const lines = body.split("\n");
    const best = new Map();
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (
        !line ||
        /^(?:\/\/|\/\*|\*|# |import\s|from\s|require\()/.test(line) ||
        line.length > 1500
      )
        continue;
      const lower = line.toLowerCase().replace(/[^\p{L}\d]/gu, "");
      const matches = needles.filter((t) => lower.includes(t));
      if (!matches.length) continue;
      const declaration =
        /(?:function|class|const|let|def|fn|func|export|public|interface)\s|=>|\w+\(/.test(
          line,
        );
      const named = line.match(
        /\b(?:function|class|def|fn|func|const|let|var|struct)\s+\*?([\p{L}\d_$]+)/u,
      )?.[1];
      const definition =
        !!named &&
        matches.includes(named.toLowerCase().replace(/[^\p{L}\d]/gu, ""));
      const quality =
        Number(definition) * 12 +
        matches.length * 3 +
        Number(declaration) * 2 +
        Number(matches.some((m) => file.toLowerCase().includes(m))) +
        Number(matches.some((m) => line.toLowerCase().includes(m + "("))) * 4;
      const hit = {
        file,
        line: i + 1,
        excerpt: line.slice(0, 180),
        matches,
        quality,
        definition,
        url: source.url ? source.url + file + "#L" + (i + 1) : undefined,
      };
      for (const key of matches)
        if (!best.has(key) || quality > best.get(key).quality)
          best.set(key, hit);
    }
    hits.push(...new Set(best.values()));
  }
  return hits.sort((a, b) => b.quality - a.quality);
}

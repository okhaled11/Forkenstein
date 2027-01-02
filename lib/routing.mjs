import { check } from "./io.mjs";

const plans = {
  lite: {
    roles: ["Generalist"],
    inspect: 3,
    files: 6,
    shortlist: 2,
    excerpts: 2,
  },
  standard: {
    roles: ["Integrator", "Verifier"],
    inspect: 6,
    files: 8,
    shortlist: 4,
    excerpts: 4,
  },
  deep: {
    roles: ["Scout", "Integrator", "Verifier"],
    inspect: 10,
    files: 12,
    shortlist: 5,
    excerpts: 8,
  },
};
export function route(cfg, level = cfg.level ?? "auto") {
  check(
    level === "auto" || Object.hasOwn(plans, level),
    "Choose auto, lite, standard or deep",
  );
  let reason = "Explicit selection";
  if (level === "auto") {
    const text = [cfg.feature, ...(cfg.requirements || []).map((r) => r.label)]
      .join(" ")
      .toLowerCase();
    const n = cfg.requirements?.length || 0,
      count = cfg.candidates?.length || 0;
    const cases =
      cfg.requirements?.reduce((s, r) => s + (r.cases?.length || 0), 0) || 0;
    if (
      cfg.assemblies?.length ||
      n >= 6 ||
      count >= 5 ||
      cases >= 20 ||
      /\b(auth(?:entication|orization)?|security|payments?|distributed|migration|cryptography|microservices?|multi[- ]tenant|encryption|full[- ]stack)\b|تشفير|مصادقة|مدفوعات|تسجيل الدخول|أمان|ترحيل/.test(
        text,
      )
    ) {
      level = "deep";
      reason = "Complex, sensitive or multi-source contract";
    } else if (
      n >= 3 ||
      count >= 2 ||
      cases >= 8 ||
      /\b(api|backend|database|integration|compare|plugin|library|framework)\b|مقارنة|تكامل|قاعدة بيانات|مكتبة/.test(
        text,
      )
    ) {
      level = "standard";
      reason = "Integration or comparison";
    } else if (
      /\b(html|calculator|formatter|slugify|helper|converter|widget|single[- ]file|simple|button|counter)\b|حاسبة|حساب العمر|ملف واحد|بسيط|عداد|زرار/.test(
        text,
      )
    ) {
      level = "lite";
      reason = "Small standalone task";
    } else {
      level = "standard";
      reason = "Unspecified complexity";
    }
  }
  return { level, reason, ...plans[level] };
}
export function briefFind(d) {
  const { routing: r, matches } = d;
  return {
    id: d.id,
    report: d.report,
    feature: d.feature,
    routing: r,
    cache: d.cache,
    verdict: d.verdict,
    scope: d.scope,
    found: d.found,
    inspected: d.inspected,
    warnings: d.warnings,
    excluded: d.excluded.length,
    omittedMatches: Math.max(0, matches.length - r.shortlist),
    matches: matches
      .slice(0, r.shortlist)
      .map((c) => ({
        repo: c.repo,
        commit: c.commit,
        license: c.license,
        licenseEvidence: c.licenseEvidence,
        licenseUrl: c.licenseUrl,
        archived: c.archived,
        matched: c.matched,
        unmatched: c.unmatched,
        warnings: c.warnings,
        omittedLines: Math.max(0, c.evidence.length - r.excerpts),
        evidence: c.evidence
          .slice(0, r.excerpts)
          .map(({ url, excerpt, file, line }) => ({
            url,
            excerpt,
            file,
            line,
          })),
      })),
  };
}

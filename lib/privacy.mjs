// These checks reduce accidental disclosure. They cannot classify every secret.
export function sensitiveName(name) {
  return /^(?:\.env(?:\..*)?|\.npmrc|\.pypirc|\.netrc|\.git-credentials|\.ssh|\.aws|\.gnupg|\.docker|id_(?:rsa|ecdsa|ed25519)(?:\.pub)?|credentials(?:\.json)?|.*\.(?:pem|p12|pfx|key|jks))$/i.test(
    name,
  );
}
export function redact(value) {
  return value
    .replace(
      /\b(?:gh[pousr]_[a-z0-9]{20,}|github_pat_[a-z0-9_]{20,}|sk-[a-z0-9_-]{20,}|AKIA[A-Z0-9]{16})\b/gi,
      "[redacted]",
    )
    .replace(/(https?:\/\/)[^/\s@]+@/gi, "$1[redacted]@")
    .replace(/(bearer\s+)[\w./+=-]+/gi, "$1[redacted]")
    .replace(
      /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
      "[redacted key]",
    );
}
export function reviewPayload(payload) {
  return JSON.stringify(payload, (k, v) => {
    if (
      /^(?:password|secret|token|api[_-]?key|authorization|access[_-]?token)$/i.test(
        k,
      )
    )
      return "[redacted]";
    return typeof v === "string" ? redact(v) : v;
  });
}

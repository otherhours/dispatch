// Display only. Never derive navigation or copied instructions from these labels.
export function display(value: string, limit: number) {
  if (/(?:glpat-|glrt-|github_pat_|gh[pousr]_|Bearer\s+)[a-z0-9_.-]{12}/i.test(value)) return "[redacted]";
  return value.replace(/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/gu, " ").trim()
    .slice(0, limit).replace(/[\uD800-\uDBFF]$/, "");
}

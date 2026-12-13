// A GitLab namespace path only. No hosts, URLs, options or encoded delimiters.
export function validProject(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 255 || !value.includes("/")) return false;
  return value.split("/").every(part =>
    /^[a-z0-9_][a-z0-9_.-]*$/i.test(part) && !part.includes("..") &&
    !part.endsWith(".") && !/\.(git|atom)$/i.test(part));
}

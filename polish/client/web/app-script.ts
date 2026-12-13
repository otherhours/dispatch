// Reads Paseo's own web bundle, for parts of the app the plugin API doesn't expose.
import type { WebDocument } from "./dom";

declare const document: WebDocument;
declare const location: { href: string };

const EXPO = "/_expo/static/js/web/";
const SCRIPT = /^[\w-][\w.-]{0,159}\.js$/;
const MERMAID = /^html-[0-9a-f]{32}\.js$/;
type ScriptKind = "entry" | "mermaid";

// A desktop renderer uses paseo://app. Comparing only URL.origin would treat
// unrelated custom schemes as the same opaque "null" origin in some runtimes.
function assetPath(raw: string | null, kind: ScriptKind): string | undefined {
  if (!raw || raw.length > 1024 || /[\s\\%?#@]/.test(raw) || raw.startsWith("//") || /(?:^|\/)\.\.(?:\/|$)/.test(raw)) return;
  const page = new URL(location.href);
  const web = page.protocol === "https:" || page.protocol === "http:";
  if ((!web && !(page.protocol === "paseo:" && page.host === "app")) || page.username || page.password) return;
  // Accept absolute URLs only after matching the active app. Hand fetch a
  // root-relative asset path, never a protocol, authority or page URL.
  let path: string;
  try {
    if (raw.startsWith("/")) path = raw;
    else if (raw.startsWith("./_expo/") || raw.startsWith("_expo/")) {
      path = "/" + raw.replace(/^\.\//, "");
      if (new URL(raw, page).pathname !== path) return;
    } else {
      const asset = new URL(raw);
      if (asset.protocol !== page.protocol || asset.host !== page.host || asset.username || asset.password) return;
      path = asset.pathname;
    }
  } catch {
    return;
  }

  // Reverse proxies may serve the static tree beneath the app mount.
  const split = path.indexOf(EXPO);
  if (split >= 0) {
    const mount = path.slice(0, split);
    if (mount && (!web || !/^(?:\/[\w-]+)+$/.test(mount) ||
        mount !== page.pathname.split("/h/")[0]!.replace(/\/(?:index\.html)?$/, ""))) return;
    const file = path.slice(split + EXPO.length);
    if (file.includes("..") || !(kind === "mermaid" ? MERMAID : SCRIPT).test(file)) return;
    return mount + EXPO + file;
  }
  // Local development and the web integration test can use an unversioned entry.
  if (kind === "entry" && web && ["127.0.0.1", "localhost", "[::1]"].includes(page.hostname) && path === "/bundle.js") {
    return "/bundle.js";
  }
}

/** Only allow the app's static JavaScript, including its lazy Mermaid chunk. */
export async function readAppScript(raw: string | null, kind: ScriptKind = "entry"): Promise<string | undefined> {
  const path = assetPath(raw, kind);
  if (!path) return;
  const response = await fetch(path, {
    mode: "same-origin", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
  });
  if (!response.ok || response.redirected || (response.url && response.url !== new URL(path, location.href).href)) return;
  return response.text();
}

/** The first value `pick` finds in the app's scripts (the browser has them cached), or undefined. */
export async function findInAppScripts<T>(pick: (text: string) => T | undefined, what: string): Promise<T | undefined> {
  for (const script of Array.from(document.querySelectorAll("script[src]"))) {
    try {
      const text = await readAppScript(script.getAttribute("src"));
      const found = text === undefined ? undefined : pick(text);
      if (found !== undefined) return found;
    } catch {
      console.warn(`[chat-polish] Couldn't read a script for ${what}`);
    }
  }
}

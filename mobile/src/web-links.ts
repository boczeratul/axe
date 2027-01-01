import { browserLinks, isBlobOrigin, parseAppLink, portalPath, validateWebUrl, type ParsedAppLink } from "@axe-os/client-core";

export type WebItem =
  | { kind: "portal"; url: string }
  | { kind: "web"; url: string }
  | { kind: "tunnel"; tunnelId: string; next: string };

const parse = (url: string) => new URL(url);
export const browser = browserLinks(parse);
const denied = { kind: "denied", reason: "invalid_target" } as const;

/** Only the active origin can name a native item or a signed-in page. */
export function webLink(input: string, server: string): WebItem | ParsedAppLink {
  const raw = input.trim();
  if (!raw || /[\x00-\x1f\\]/.test(raw) || raw.startsWith("//")) return denied;
  if (/^(tel|sms|mailto):/i.test(raw)) return { kind: "external", url: raw };
  const read = (target: string) => parseAppLink(target, { parseUrl: parse });
  const chat = /^axe:\/\/(?:chats?|threads?)\/(\d+)\/?(\?thread=\d+)?$/.exec(raw);
  if (chat) return read("chat:" + chat[1] + (chat[2] ?? ""));
  const ref = read(raw);
  if (ref.kind === "preset" && ref.widgetId === "axe.browser") return { kind: "tunnel", tunnelId: String(ref.bindings.tunnelId), next: "/" };
  const path = ref.kind === "portal_ref" || raw.startsWith("page:") ? portalPath(raw) : raw;
  if (!path) return denied;
  if (!/^(https?:\/\/|\/)/i.test(path)) return ref.kind === "external" ? denied : ref;
  try {
    const checked = validateWebUrl(new URL(path, server).href, parse);
    if (!checked.ok) return denied;
    let u = checked.parsed;
    const local = browser.isControlPlaneUrl(u.href, server);
    if (local && u.pathname === "/login") u = new URL(browser.extractSafeLoginNext(u.href), server);
    const route = decodeURIComponent(u.pathname).replace(/\/{2,}/g, "/");
    if (/^\/forms?(\/|$)/.test(route) || route.endsWith("/form/")) return { kind: "external", url: u.href };
    if (/^\/__axe_tunnel_auth(\/|$)/.test(route)) return denied;
    if (local || isBlobOrigin(u.href, server, parse)) {
      const blob = /^\/(?:b|api\/blobs)\/([a-f0-9]{64})(?:\/([^/]+))?\/?$/i.exec(route);
      if (blob) return read("/b/" + blob[1] + (blob[2] ? "/" + encodeURIComponent(blob[2]) : ""));
    }
    if (!local) {
      const tunnelId = browser.extractTunnelIdFromUrl(u.href, server);
      const base = new URL(server);
      if (tunnelId && u.protocol === base.protocol && u.port === base.port) return { kind: "tunnel", tunnelId, next: u.pathname + u.search + u.hash };
      return { kind: "web", url: u.href };
    }
    const tunnel = browser.parseTunnelAuthRedirect(u.href, server);
    if (tunnel) return { kind: "tunnel", ...tunnel };
    if (/^\/(api|b|tunnel\/auth)(\/|$)/.test(route)) return denied;
    const native = read(u.pathname + u.search);
    if (native.kind !== "denied") return native;
    if (/^\/(tasks\/\d+|d\/|chats\/\d+)/.test(route)) return denied;
    u.searchParams.delete("server");
    return { kind: "portal", url: u.href };
  } catch {
    return denied;
  }
}

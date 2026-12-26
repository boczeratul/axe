import { isStoreWidgetId } from "../../../desktop/src/shared/canvas/store-widgets";
import type { Overview } from "./catalog";
import {
  isActiveServerBlobOrigin,
  isControlPlaneUrl,
  parseTunnelAuthRedirect,
  validateBrowserUrl,
  extractSafeLoginNext,
} from "../../../desktop/src/shared/browser";
import { parseRef, portalPath } from "../../../desktop/src/shared/refs";
import { chatLink } from "../model";

export type Resource =
  | { kind: "overview"; name: Overview }
  | { kind: "widget"; id: string }
  | { kind: "doc"; path: string; version?: string; anchor?: string }
  | { kind: "task"; id: number }
  | { kind: "blob"; hash: string; name?: string }
  | { kind: "portal" | "web"; url: string }
  | { kind: "tunnel"; tunnel: string; next: string };
export type Link =
  | Resource
  | { kind: "chat"; id: number }
  | { kind: "bot"; name: string }
  | { kind: "external"; url: string }
  | { kind: "anchor"; hash: string }
  | { kind: "denied" };
export type Follow = (href: string, menu?: boolean, run?: number) => void;
const denied = { kind: "denied" } as const;
const hash = /^[0-9a-f]{64}$/i;
function doc(path: string, url: URL): Link {
  if (!path || path.split("/").some((part) => !part || part === "." || part === "..")) return denied;
  return {
    kind: "doc",
    path,
    version: url.searchParams.get("version") || undefined,
    anchor: url.hash.slice(1) || undefined,
  };
}

export function route(input: string, server: string): Link {
  const raw = input.trim();
  if (!raw || /[\x00-\x1f\\]/.test(raw)) return denied;
  if (raw.startsWith("#")) return { kind: "anchor", hash: raw.slice(1) };
  if (/^(mailto|tel|sms):/i.test(raw)) return { kind: "external", url: raw };
  try {
    const ref = parseRef(raw);
    if (ref?.kind === "widget") return isStoreWidgetId(ref.id) ? { kind: "widget", id: ref.id } : denied;
    if (ref?.kind === "blob") return hash.test(ref.id) ? { kind: "blob", hash: ref.id.toLowerCase() } : denied;
    if (ref?.kind === "tunnel")
      return /^[a-z0-9][a-z0-9-]*$/i.test(ref.id) ? { kind: "tunnel", tunnel: ref.id, next: "/" } : denied;
    if (ref?.kind === "doc")
      return doc(decodeURIComponent(ref.id.split(/[?#]/)[0]).replace(/^\/+/, ""), new URL(raw));
    if (ref?.kind === "chat" && !/^\d+(\?thread=\d+)?$/.test(ref.id)) return denied;
    if (raw.startsWith("axe:") || ref?.kind === "chat") {
      const id = chatLink(ref ? "chat:" + ref.id : raw, server);
      return id ? { kind: "chat", id } : denied;
    }
    const path = portalPath(raw) ?? raw;
    if (!/^(https?:\/\/|\/(?!\/))/i.test(path)) return denied;
    const checked = validateBrowserUrl(new URL(path, server).href);
    if (!checked.ok) return denied;
    const { parsed: u, url } = checked;
    const local = isControlPlaneUrl(url, server);
    if (local || isActiveServerBlobOrigin(url, server)) {
      const file = /^\/(?:b|api\/blobs)\/([a-f0-9]{64})(?:\/([^/]+))?\/?$/i.exec(u.pathname);
      if (file)
        return {
          kind: "blob",
          hash: file[1].toLowerCase(),
          name: file[2] ? decodeURIComponent(file[2]) : undefined,
        };
    }
    if (/^\/(?:form|forms)(\/|$)/.test(u.pathname) || u.pathname.endsWith("/form/"))
      return { kind: "external", url };
    if (!local) return { kind: "web", url };
    const id = chatLink(url, server);
    if (id) return { kind: "chat", id };
    const bot = /^\/bots\/([a-z0-9][a-z0-9-]{0,39})\/?$/i.exec(u.pathname);
    if (bot) return { kind: "bot", name: bot[1] };
    if (ref?.kind === "bot") return denied;
    if (u.pathname.startsWith("/d/")) return doc(decodeURIComponent(u.pathname.slice(3)), u);
    const task = /^\/tasks\/(\d+)(?:\/|$)/.exec(u.pathname);
    if (task) return Number.isSafeInteger(+task[1]) && +task[1] > 0 ? { kind: "task", id: +task[1] } : denied;
    const tunnel = parseTunnelAuthRedirect(url, server);
    if (tunnel) return { kind: "tunnel", tunnel: tunnel.tunnelId, next: tunnel.next };
    if (u.pathname === "/login") return { kind: "portal", url: new URL(extractSafeLoginNext(url), server).href };
    if (/^\/(api|__axe_tunnel_auth|tunnel\/auth)(\/|$)/.test(u.pathname)) return denied;
    u.searchParams.delete("server");
    return { kind: "portal", url: u.href };
  } catch {
    return denied;
  }
}

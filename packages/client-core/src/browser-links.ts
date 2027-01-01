import type { ParsedUrl } from "./app-link";
import { validateWebUrl } from "./web-url";

type BrowserUrl = ParsedUrl & { origin: string; searchParams: { get(name: string): string | null } };

/** The same portal and tunnel rules, with the URL parser of each client. */
export function browserLinks(parseUrl: (url: string) => BrowserUrl) {
  /**
   * Extracts a tunnel ID from a tunnel host URL (`t-<id>.<D>` or `t-<id>-<D>`),
   * when `serverHost` is known.
   */
  function extractTunnelIdFromUrl(rawUrl: string, serverHost?: string): string | null {
    if (!serverHost) return null;
    let parsed: BrowserUrl;
    try {
      parsed = parseUrl(rawUrl);
    } catch {
      return null;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    const baseHost = serverHost
      .replace(/^https?:\/\//i, "")
      .replace(/\/.*$/, "")
      .replace(/:\d+$/, "")
      .toLowerCase();
    if (!baseHost) return null;

    // LAN style: t-<id>.<baseHost>
    if (host.endsWith(`.${baseHost}`)) {
      const prefix = host.slice(0, host.length - baseHost.length - 1);
      const m = /^t-([a-z0-9][a-z0-9-]*)$/.exec(prefix);
      if (m) return m[1]!;
    }
    // Cloud style: t-<id>-<baseHost>
    if (host.endsWith(`-${baseHost}`)) {
      const prefix = host.slice(0, host.length - baseHost.length - 1);
      const m = /^t-([a-z0-9][a-z0-9-]*)$/.exec(prefix);
      if (m) return m[1]!;
    }
    return null;
  }

  /**
   * Checks whether a navigation/redirect URL is the active axe server's tunnel
   * auth handoff route (`/tunnel/auth?tunnel=<id>&next=<path>`).
   */
  function parseTunnelAuthRedirect(rawUrl: string, serverUrl: string): { tunnelId: string; next: string } | null {
    if (!serverUrl) return null;
    let target: BrowserUrl;
    let server: BrowserUrl;
    try {
      target = parseUrl(rawUrl);
      server = parseUrl(serverUrl);
    } catch {
      return null;
    }
    if (target.origin !== server.origin) return null;
    if (target.pathname !== "/tunnel/auth") return null;
    const tunnelId = target.searchParams.get("tunnel")?.trim() ?? "";
    if (!tunnelId || !/^[a-z0-9][a-z0-9-]*$/i.test(tunnelId)) return null;
    const next = target.searchParams.get("next") || "/";
    return { tunnelId, next: next.startsWith("/") && !next.startsWith("//") ? next : "/" };
  }

  /**
   * Validates the `Location` returned by `GET /tunnel/auth?tunnel=<id>&next=<path>`.
   * Accepts either the reserved `/__axe_tunnel_auth` handoff path (private tunnel)
   * or a direct `t-<id>` host URL (public tunnel), always `http:`/`https:` without credentials.
   */
  function validateTunnelHandoffLocation(location: string, expectedTunnelId: string): { ok: true; url: string } | { ok: false; reason: string } {
    const checked = validateWebUrl(location, parseUrl);
    if (!checked.ok) return checked;
    const { parsed } = checked;
    const host = parsed.hostname.toLowerCase();
    const idLower = expectedTunnelId.toLowerCase();
    const hostMatches = host.startsWith(`t-${idLower}.`) || host.startsWith(`t-${idLower}-`);
    if (!hostMatches && parsed.pathname !== "/__axe_tunnel_auth") {
      return { ok: false, reason: "Tunnel auth handoff redirected to unexpected host" };
    }
    return { ok: true, url: checked.url };
  }

  /**
   * Returns the canonical `scheme://host[:port]` origin for an `http:` or `https:`
   * URL with no embedded credentials, or `null` otherwise.
   */
  function canonicalOrigin(rawUrl: string | null | undefined): string | null {
    if (!rawUrl) return null;
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;
    let parsed: BrowserUrl;
    try {
      parsed = parseUrl(trimmed);
    } catch {
      return null;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.origin;
  }

  /**
   * Returns `true` iff `rawUrl` matches the exact canonical origin (scheme + host + port)
   * of the active profile's Control Plane `serverUrl`.
   */
  function isControlPlaneUrl(rawUrl: string | null | undefined, serverUrl: string | null | undefined): boolean {
    const target = canonicalOrigin(rawUrl);
    const server = canonicalOrigin(serverUrl);
    return !!target && !!server && target === server;
  }

  /**
   * Extracts a safe relative `next` path from a Control Plane `/login?next=...` URL.
   * Rejects cross-origin, protocol-relative, backslash, or control-character targets.
   */
  function extractSafeLoginNext(rawUrl: string): string {
    try {
      const parsed = parseUrl(rawUrl);
      const next = parsed.searchParams.get("next");
      if (
        next &&
        next.startsWith("/") &&
        !next.startsWith("//") &&
        !next.startsWith("/\\") &&
        next.length <= 2048 &&
        !/[\x00-\x1f\x7f]/.test(next)
      ) {
        return next;
      }
    } catch {
      // Fallback to root.
    }
    return "/";
  }

  return { extractTunnelIdFromUrl, parseTunnelAuthRedirect, validateTunnelHandoffLocation, canonicalOrigin, isControlPlaneUrl, extractSafeLoginNext };
}

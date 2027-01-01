/**
 * Shared types and pure security/routing helpers for the bundled `axe.browser`
 * canvas preset (Phase 2 — Main-managed isolated `WebContentsView`).
 */
import { browserLinks, isBlobOrigin, typedWebUrl, validateWebUrl } from "@axe-os/client-core";

export type BrowserBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * Corner radius (DIP) of a canvas pane's native `WebContentsView` (web pages
 * and generated widgets). Native views draw over the DOM, so the pane's CSS
 * rim cannot clip them: Main rounds the view itself and the renderer insets its
 * slot inside the rim. Must equal `--canvas-native-radius` in desktop-tokens.css.
 */
export const CANVAS_NATIVE_VIEW_RADIUS = 4;

/**
 * DIP bounds for a native view laid over a DOM slot rect. Snaps each edge to
 * a whole DIP rather than the origin and size separately, so a slot at a
 * half-pixel offset (a split's second pane) never pushes the view's far edge a
 * DIP past the slot into the rim inset.
 */
export function nativeSlotBounds(r: { left: number; top: number; right: number; bottom: number }): BrowserBounds {
  const x = Math.max(0, Math.round(r.left));
  const y = Math.max(0, Math.round(r.top));
  return {
    x,
    y,
    width: Math.max(0, Math.round(r.right) - x),
    height: Math.max(0, Math.round(r.bottom) - y),
  };
}

/** Corner radius (DIP) of the preview modal's browser view. */
export const OVERLAY_NATIVE_VIEW_RADIUS = 10;

export { LINK_HAS_LOGIN, LINK_TOO_LONG, MAX_WEB_URL } from "@axe-os/client-core";

/** `focus`: give keyboard focus back to the page (Escape or Enter in the address field). */
export type BrowserNavAction = "back" | "forward" | "reload" | "stop" | "authenticate" | "focus";

export type ControlPlaneAuthState = {
  status: "authenticated" | "signed_out" | "error";
  error?: string;
};

export type ControlPlaneSessionCookie = {
  name: "axe_read" | "__Host-axe_read";
  value: string;
  origin: string;
  path: "/";
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  maxAge?: number;
};

export type BrowserErrorInfo = {
  code: number;
  description: string;
  url: string;
};

export type BrowserBlockedNotice = {
  kind: "scheme" | "popup" | "external" | "picture";
  url: string;
  reason: string;
  at: number;
};

export type BrowserPaneState = {
  paneId: string;
  url: string;
  title: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  zoomFactor: number;
  partition: string;
  visible: boolean;
  attached: boolean;
  error: BrowserErrorInfo | null;
  blocked: BrowserBlockedNotice | null;
  controlPlaneAuth?: ControlPlaneAuthState | null;
};

export type BrowserZoomAction = "in" | "out" | "reset";

export type BrowserEvent =
  | { type: "state"; state: BrowserPaneState }
  /** A link the page sends to a new window; `disposition` is Electron's (`background-tab` for ⌘-click). */
  | { type: "new_window"; paneId: string; url: string; disposition?: string }
  | { type: "focus"; paneId: string }
  | { type: "escape"; paneId: string }
  /** `Cmd+L` / `Ctrl+L` in the page: focus and select the pane's address field. */
  | { type: "focus_address"; paneId: string }
  | { type: "zoom_shortcut"; action: BrowserZoomAction }
  /** `evicted`: Main dropped the view itself (`destroyAll` on a client
   * reconnect); the pane, if still mounted, mounts a new one. */
  | { type: "destroyed"; paneId: string; evicted?: boolean };

export type BrowserMountOptions = {
  url?: string;
  tunnelId?: string;
  zoomFactor?: number;
  bounds?: BrowserBounds;
  visible?: boolean;
  /** When true, mounts as a Preview Modal overlay view that paints above canvas panes and is not occluded by canvas-level occlusion. */
  overlay?: boolean;
};

export type BrowserNavigateTarget = {
  url?: string;
  tunnelId?: string;
};

export const BROWSER_MIN_ZOOM = 0.5;
export const BROWSER_MAX_ZOOM = 2.0;
export const BROWSER_ZOOM_STEP = 0.1;

export function clampBrowserZoom(z: number): number {
  if (!Number.isFinite(z)) return 1;
  return Math.round(Math.min(BROWSER_MAX_ZOOM, Math.max(BROWSER_MIN_ZOOM, z)) * 100) / 100;
}

export function stepBrowserZoom(current: number, action: BrowserZoomAction): number {
  if (action === "reset") return 1;
  const base = clampBrowserZoom(current);
  return clampBrowserZoom(base + (action === "in" ? BROWSER_ZOOM_STEP : -BROWSER_ZOOM_STEP));
}

export type BrowserZoomKeyInput = {
  type?: string;
  key: string;
  code?: string;
  meta: boolean;
  control: boolean;
  shift: boolean;
  alt: boolean;
};

/**
 * Matches browser zoom shortcuts (`Cmd/Ctrl +`, `Cmd/Ctrl =`, `Cmd/Ctrl -`,
 * `Cmd/Ctrl 0`) without intercepting ordinary text editing or unrelated chords.
 */
export function matchBrowserZoomShortcut(input: BrowserZoomKeyInput, isMac: boolean): BrowserZoomAction | null {
  if (input.type !== undefined && input.type !== "keyDown") return null;
  if (input.alt) return null;
  const primary = isMac ? input.meta && !input.control : input.control && !input.meta;
  if (!primary) return null;
  if (input.key === "+" || input.key === "=" || input.code === "Equal" || input.code === "NumpadAdd") {
    return "in";
  }
  if (!input.shift && (input.key === "-" || input.code === "Minus" || input.code === "NumpadSubtract")) {
    return "out";
  }
  if (!input.shift && (input.key === "0" || input.code === "Digit0" || input.code === "Numpad0")) {
    return "reset";
  }
  return null;
}

export type QuietBrowserUrl = {
  scheme: "https" | "http" | "other";
  host: string;
  path: string;
  /** Safe full URL for editing/copying (strips credentials and auth handoff query tokens). */
  displayUrl: string;
};

/**
 * Splits a browser URL into scheme, clear origin host, and dimmer path for
 * quiet unfocused display. Never exposes embedded credentials or reserved
 * auth handoff query parameters.
 */
export function formatQuietBrowserUrl(rawUrl: string): QuietBrowserUrl {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { scheme: "other", host: "", path: "", displayUrl: "" };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { scheme: "other", host: trimmed, path: "", displayUrl: trimmed };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { scheme: "other", host: trimmed, path: "", displayUrl: trimmed };
  }
  const scheme = parsed.protocol === "https:" ? "https" : "http";
  const host = parsed.host;
  if (parsed.pathname.startsWith("/__axe_") || parsed.pathname === "/tunnel/auth") {
    const cleanUrl = `${parsed.protocol}//${host}${parsed.pathname}`;
    return { scheme, host, path: parsed.pathname, displayUrl: cleanUrl };
  }
  const rawPath = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  const path = rawPath === "/" ? "" : rawPath;
  const displayUrl = `${parsed.protocol}//${host}${rawPath}`;
  return { scheme, host, path, displayUrl };
}

/**
 * Plain Chrome user agent for browser panes: Electron's default UA minus the
 * app (`Axe/<ver>`, `Axe Edge/<ver>`) and `Electron/<ver>` tokens, so sites
 * that sniff the UA see the bundled Chromium. Everything between
 * `(KHTML, like Gecko)` and `Chrome/` (or `Safari/` when there is no
 * `Chrome/`) is the embedder's and is dropped; `chromeVersion`
 * (`process.versions.chrome`) fills in a missing `Chrome/<ver>`.
 */
export function plainChromeUserAgent(electronUa: string, chromeVersion?: string): string {
  let ua = electronUa.replace(/\s+Electron\/\S+/g, "");
  const gecko = "(KHTML, like Gecko)";
  const at = ua.indexOf(gecko);
  if (at >= 0) {
    const head = ua.slice(0, at + gecko.length);
    const rest = ua.slice(at + gecko.length);
    const m = /\sChrome\//.exec(rest) ?? /\sSafari\//.exec(rest);
    let tail = m ? rest.slice(m.index) : rest;
    if (!/\sChrome\//.test(tail) && chromeVersion) tail = ` Chrome/${chromeVersion}${tail}`;
    ua = head + tail;
  }
  return ua.replace(/\s{2,}/g, " ").trim();
}

/**
 * Derives the per-profile persistent Electron session partition name (`D2`).
 * External websites and hosted POCs share cookies/storage within a profile
 * and stay strictly isolated across profiles and from Desktop's defaultSession.
 */
export function browserPartitionForProfile(profileId: string | null | undefined): string {
  const raw = (profileId ?? "default").trim();
  const safe = raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) || "default";
  return `persist:axe-browser-${safe}`;
}

const parseUrl = (url: string) => new URL(url);
export const { extractTunnelIdFromUrl, parseTunnelAuthRedirect, validateTunnelHandoffLocation, canonicalOrigin, isControlPlaneUrl, extractSafeLoginNext } = browserLinks(parseUrl);
/** client-core's rules for a web address, with this platform's parser. */
export const validateBrowserUrl = (raw: string) => validateWebUrl(raw, parseUrl);
export const normalizeCmdkBrowserUrl = (raw: string) => typedWebUrl(raw, parseUrl);

/**
 * Derives the tunnel URL (`t-<id>.<D>` or `t-<id>-<D>`) from the active server URL.
 */
export function deriveTunnelUrl(tunnelId: string, serverUrl: string): string | null {
  if (!tunnelId || !serverUrl) return null;
  let server: URL;
  try {
    server = new URL(serverUrl);
  } catch {
    return null;
  }
  if (server.protocol !== "http:" && server.protocol !== "https:") return null;
  const host = server.hostname.toLowerCase();
  // Cloud flattened host model uses `-` separator under *.axe-os.app; LAN uses `.`.
  const sep = host.endsWith(".axe-os.app") ? "-" : ".";
  const port = server.port ? `:${server.port}` : "";
  return `${server.protocol}//t-${tunnelId}${sep}${host}${port}/`;
}

const CONTROL_PLANE_COOKIE_NAMES = new Set(["axe_read", "__Host-axe_read"]);

/** Whether `rawUrl` is on the active server's host for files (client-core's app-link.ts). */
export const isActiveServerBlobOrigin = (rawUrl: string | null | undefined, serverUrl: string | null | undefined): boolean =>
  !!rawUrl && !!serverUrl && isBlobOrigin(rawUrl, serverUrl, (url) => new URL(url));

/**
 * Returns `true` iff `rawUrl` is the Control Plane's `/login` route on the exact
 * canonical server origin.
 */
export function isControlPlaneLoginUrl(rawUrl: string | null | undefined, serverUrl: string | null | undefined): boolean {
  if (!isControlPlaneUrl(rawUrl, serverUrl) || !rawUrl) return false;
  try {
    return new URL(rawUrl).pathname === "/login";
  } catch {
    return false;
  }
}

/**
 * Parses and validates the server's `Set-Cookie` header(s) from `POST /api/session`
 * against the exact canonical `serverUrl` origin and scheme.
 * Enforces `HttpOnly`, `SameSite=Lax`, host-only (no `Domain`), `Path=/`, and
 * `Secure` / `__Host-axe_read` rules per scheme.
 */
export function parseControlPlaneSetCookie(
  setCookieHeaders: readonly string[],
  serverUrl: string,
): { ok: true; cookie: ControlPlaneSessionCookie } | { ok: false; reason: string } {
  const origin = canonicalOrigin(serverUrl);
  if (!origin) return { ok: false, reason: "Invalid Control Plane server URL" };
  const isHttps = origin.startsWith("https://");

  for (const header of setCookieHeaders) {
    const parts = header.split(";").map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) continue;
    const eq = parts[0].indexOf("=");
    if (eq <= 0) continue;
    const name = parts[0].slice(0, eq).trim();
    const value = parts[0].slice(eq + 1).trim();
    if (name !== "axe_read" && name !== "__Host-axe_read") continue;
    if (!value) return { ok: false, reason: "Empty Control Plane session cookie" };

    if (name === "__Host-axe_read" && !isHttps) {
      return { ok: false, reason: "__Host-axe_read cookie requires HTTPS" };
    }

    let hasDomain = false;
    let hasSecure = false;
    let maxAge: number | undefined;
    for (const attr of parts.slice(1)) {
      const aEq = attr.indexOf("=");
      const k = (aEq >= 0 ? attr.slice(0, aEq) : attr).trim().toLowerCase();
      const v = aEq >= 0 ? attr.slice(aEq + 1).trim() : "";
      if (k === "domain") hasDomain = true;
      else if (k === "secure") hasSecure = true;
      else if (k === "max-age") {
        const n = Number.parseInt(v, 10);
        if (Number.isFinite(n) && n > 0) maxAge = n;
      }
    }

    if (hasDomain) {
      return { ok: false, reason: "Control Plane session cookie must be host-only" };
    }
    if (name === "__Host-axe_read" && !hasSecure) {
      return { ok: false, reason: "__Host-axe_read cookie must set Secure" };
    }

    return {
      ok: true,
      cookie: {
        name,
        value,
        origin,
        path: "/",
        httpOnly: true,
        secure: isHttps,
        sameSite: "lax",
        ...(maxAge !== undefined ? { maxAge } : {}),
      },
    };
  }

  return { ok: false, reason: "Server did not return a Control Plane session cookie" };
}

/**
 * Decides whether a browser partition request may carry `axe_read` / `__Host-axe_read`.
 * Enforces exact canonical origin (scheme + host + port) on every request and
 * requires the top-level document origin to match for all non-main-frame requests
 * (blocking cross-site subframes, subresources, wrong-port, and third-party leaks).
 */
export function shouldSendControlPlaneCookie(
  requestUrl: string,
  allowedOrigin: string | null | undefined,
  resourceType: string,
  topLevelUrl?: string | null,
): boolean {
  const allowed = canonicalOrigin(allowedOrigin);
  if (!allowed) return false;
  const reqOrigin = canonicalOrigin(requestUrl);
  if (!reqOrigin || reqOrigin !== allowed) return false;
  if (resourceType === "mainFrame") return true;
  const topOrigin = canonicalOrigin(topLevelUrl);
  return !!topOrigin && topOrigin === allowed;
}

/**
 * Removes `axe_read` and `__Host-axe_read` from an outbound `Cookie` header while
 * preserving any unrelated cookies. Returns `null` when no cookies remain.
 */
export function stripControlPlaneCookiesFromHeader(cookieHeader: string): string | null {
  const kept = cookieHeader
    .split(";")
    .map((p) => p.trim())
    .filter((pair) => {
      if (!pair) return false;
      const eq = pair.indexOf("=");
      const name = (eq >= 0 ? pair.slice(0, eq) : pair).trim();
      return !CONTROL_PLANE_COOKIE_NAMES.has(name);
    });
  return kept.length > 0 ? kept.join("; ") : null;
}

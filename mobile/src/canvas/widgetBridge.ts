import { boundPaneUiState, type WidgetManifest } from "../../../desktop/src/shared/canvas/contract";
import {
  authorizeTier2Capabilities,
  isTouchScopeAuthorized,
  validateOpenResourceRef,
  validateTier2ViewSpec,
} from "../../../desktop/src/shared/widget-sandbox";
import { route } from "./links";

export function grants(manifest: WidgetManifest) {
  return new Set(authorizeTier2Capabilities(manifest).map((c) => c.view));
}

// Only internal canvas references. A browser URL would turn the host into
// an outbound channel even when WebKit blocks every network request.
function resource(raw: unknown, server: string) {
  const ref = validateOpenResourceRef(raw);
  if (!ref) return;
  const { kind, resource: r } = ref;
  const id = kind === "task" ? r.taskId : r.chatId;
  let href: string;
  if ((kind === "task" || kind === "chat") && typeof id === "number" && Number.isSafeInteger(id) && id > 0)
    href = kind + ":" + id;
  else if (kind === "doc" && typeof r.path === "string" && r.path.length <= 1024)
    href = "doc:" + encodeURIComponent(r.path);
  else if (kind === "blob" && typeof r.hash === "string") href = "blob:" + r.hash;
  else return;
  return route(href, server).kind === kind ? href : undefined;
}

export function decode(text: string, allowed: ReadonlySet<string>, server: string) {
  if (typeof text !== "string" || text.length > 65536) return;
  try {
    const m = JSON.parse(text);
    if (!m || typeof m !== "object" || Array.isArray(m)) return;
    const subId = typeof m.subId === "string" && /^s_\d{1,10}$/.test(m.subId) ? (m.subId as string) : undefined;
    switch (m.type) {
      case "ready_port":
        return { type: "ready_port" } as const;
      case "hub_subscribe": {
        if (!subId) return;
        const result = validateTier2ViewSpec(m.spec, allowed);
        return result.ok
          ? ({ type: "subscribe", subId, spec: result.spec } as const)
          : ({ type: "denied", subId } as const);
      }
      case "hub_unsubscribe":
        return subId ? ({ type: "unsubscribe", subId } as const) : undefined;
      case "hub_touch":
        if (isTouchScopeAuthorized(m.scope, allowed) && (m.force === undefined || typeof m.force === "boolean"))
          return { type: "touch", scope: m.scope, force: m.force === true } as const;
        return;
      case "open_resource": {
        const href = resource(m.ref, server);
        return href ? ({ type: "open", href } as const) : undefined;
      }
      case "set_state": {
        const state = boundPaneUiState(m.next);
        return state ? ({ type: "state", state } as const) : undefined;
      }
      case "set_title":
        if (typeof m.title !== "string" || !m.title.trim()) return;
        return {
          type: "title",
          title: String(m.title).trim().slice(0, 140),
          badge: typeof m.badge?.text === "string" ? String(m.badge.text).slice(0, 64) : undefined,
        } as const;
      case "set_readiness":
        if (!["loading", "stale", "error", "ready"].includes(m.state)) return;
        return { type: "readiness", state: String(m.state) } as const;
      case "runtime_error":
        return typeof m.message === "string" ? ({ type: "error" } as const) : undefined;
    }
  } catch {
    return;
  }
}

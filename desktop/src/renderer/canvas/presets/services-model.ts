import type { NodeSummary, ServiceSummary } from "@axe-os/api-types";
import { serviceFailing, serviceState } from "@axe-os/data-hub";
import { nodeTitle } from "./fleet-model";
import type { Tone } from "./overview-tone";

/** A service's tone: running ok, failing, waiting (starting, backoff, pending) warn, else idle. */
export function serviceTone(s: ServiceSummary): Tone {
  if (serviceFailing(s)) return "failed";
  const state = serviceState(s);
  if (state === "running") return "ok";
  if (state === "starting" || state === "stopping" || state === "pending") return "warn";
  return "idle";
}

const STATE_WORD: Record<string, string> = {
  running: "Running",
  starting: "Starting",
  stopping: "Stopping",
  stopped: "Stopped",
  exited: "Exited",
  backoff: "Restarting",
  scheduled: "Scheduled",
  pending: "Pending",
  "crash-looping": "Crash looping",
};

/** A state as a word: `crash-looping` -> `Crash looping`. */
export function stateWord(s: ServiceSummary): string {
  const state = serviceState(s);
  if (!s.enabled && state !== "running") return "Off";
  return STATE_WORD[state] ?? state.charAt(0).toUpperCase() + state.slice(1);
}

const epochMs = (at?: string) => {
  const t = at ? Date.parse(at) : NaN;
  return Number.isFinite(t) ? t : null;
};

/** `45s`, `12m`, `3h 5m`, `2d 4h`. */
export function span(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) {
    const m = Math.floor((s % 3600) / 60);
    return `${Math.floor(s / 3600)}h${m ? ` ${m}m` : ""}`;
  }
  const h = Math.floor((s % 86400) / 3600);
  return `${Math.floor(s / 86400)}d${h ? ` ${h}h` : ""}`;
}

/** The time column: uptime while running, the next restart in backoff, a scheduled service's next run. */
export function serviceTime(s: ServiceSummary, now: number): string {
  const state = serviceState(s);
  const started = epochMs(s.status.started_at);
  if (state === "running" && started !== null) return s.kind === "cron" ? `running ${span(now - started)}` : `up ${span(now - started)}`;
  if (s.kind === "cron") {
    const next = epochMs(s.status.next_run_at);
    return s.enabled && next !== null ? `next in ${span(next - now)}` : "";
  }
  const next = epochMs(s.status.next_start_at);
  if ((state === "backoff" || state === "crash-looping") && next !== null) return `restart in ${span(next - now)}`;
  return "";
}

/** The quiet second line: why it fails, else its schedule, else how its last process ended. */
export function serviceDetail(s: ServiceSummary): string {
  if (s.status.error) return s.status.error;
  const parts: string[] = [];
  if (s.schedule) parts.push(s.schedule);
  if (s.status.last_exit && (s.kind === "cron" || serviceState(s) !== "running")) parts.push(`last ${s.status.last_exit}`);
  if (s.status.restarts > 0) parts.push(`${s.status.restarts} restart${s.status.restarts === 1 ? "" : "s"}`);
  return parts.join(" · ");
}

/** Counts for the summary strip. */
export function serviceCounts(services: readonly ServiceSummary[]) {
  const c = { running: 0, scheduled: 0, failing: 0, stopped: 0 };
  for (const s of services) {
    if (serviceFailing(s)) c.failing++;
    else if (s.kind === "cron" && s.enabled) c.scheduled++;
    else if (serviceState(s) === "running") c.running++;
    else if (!s.enabled || serviceState(s) === "stopped" || serviceState(s) === "exited") c.stopped++;
  }
  return c;
}

/**
 * A service's node (`node:<id>`) as a person reads it: the node's host name
 * when known. Once the list was read (`ready`), a node it lacks was removed.
 */
export function serviceNodeLabel(node: string, nodes: readonly NodeSummary[], ready: boolean): string {
  const id = node.startsWith("node:") ? node.slice(5) : node;
  const known = nodes.find((n) => n.name === id);
  if (known) return nodeTitle(known);
  if (ready) return NO_NODE;
  return /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id) ? id.slice(0, 8) : id;
}

export const NO_NODE = "No node";

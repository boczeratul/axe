import type { NodeSample, NodeSummary, RuntimeReport } from "@axe-os/api-types";
import type { Tone } from "./overview-tone";

/** A node as the fleet reads it: online, draining or offline. */
export function nodeStatus(n: NodeSummary): { word: "Online" | "Draining" | "Offline"; tone: Tone } {
  if (!n.connected) return { word: "Offline", tone: "failed" };
  if (n.state === "draining") return { word: "Draining", tone: "warn" };
  return { word: "Online", tone: "ok" };
}

/** A generated node id (a UUID) reads as its host name when it has one. */
const isGeneratedName = (name: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(name);
export const nodeTitle = (n: NodeSummary) => (isGeneratedName(n.name) && n.host ? n.host : n.name);

/** A runtime's state in a few words and its tone. */
export function runtimeStatus(r: RuntimeReport): { word: string; tone: Tone } {
  if (r.pending) return { word: "Checking", tone: "warn" };
  switch (r.state) {
    case "ok":
      return r.healthy === false ? { word: "Failing", tone: "failed" } : { word: "Ready", tone: "ok" };
    case "needs_login":
      return { word: r.never_logged_in ? "Not logged in" : "Needs login", tone: "failed" };
    case "limited":
      return { word: "Rate limited", tone: "warn" };
    case "degraded":
      return { word: "Failing", tone: "failed" };
    case "disabled":
      return { word: "Turned off", tone: "idle" };
    case "not_installed":
      return { word: "CLI not installed", tone: "idle" };
    case "installing":
      return { word: "Installing", tone: "warn" };
    default:
      return { word: r.state || "Unknown", tone: "idle" };
  }
}

const GIB = 2 ** 30;
const gibNum = (b: number) => (b / GIB).toFixed(b < 10 * GIB ? 1 : 0);
/** `21 of 32 GiB`: short enough for a third of a narrow card. */
const ofGib = (used: number, totalBytes: number) => `${gibNum(used)} of ${gibNum(totalBytes)} GiB`;

/** Sums a run-count map (`{ "bot:cedar": 2 }`). */
const total = (m: Record<string, number> | undefined) => Object.values(m ?? {}).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);

/** Runs on a node now, from its latest sample. */
export function nodeRuns(s: NodeSample | null | undefined) {
  return { task: total(s?.runs?.task), bot: total(s?.runs?.bot), service: total(s?.runs?.service) + total(s?.runs?.scheduled) };
}

/** CPU, memory and disk now as percents with their detail (`2.1 of 8 cores`). */
export function nodeLoad(s: NodeSample) {
  const out: { label: string; pct: number | null; detail: string }[] = [];
  const cores = s.cpu_cores ?? null;
  const used = s.cpu_used_cores ?? (s.cpu_percent !== null && cores ? (s.cpu_percent / 100) * cores : null);
  out.push({
    label: "CPU",
    pct: s.cpu_percent,
    detail: cores && used !== null ? `${used.toFixed(1)} of ${Math.round(cores * 10) / 10} cores` : "",
  });
  const memPct = s.mem_used_bytes !== null && s.mem_total_bytes ? (100 * s.mem_used_bytes) / s.mem_total_bytes : null;
  out.push({ label: "Memory", pct: memPct, detail: s.mem_used_bytes !== null && s.mem_total_bytes ? ofGib(s.mem_used_bytes, s.mem_total_bytes) : "" });
  const diskUsed = s.disk_total_bytes && s.disk_free_bytes !== null ? s.disk_total_bytes - s.disk_free_bytes : null;
  out.push({
    label: "Disk",
    pct: diskUsed !== null && s.disk_total_bytes ? (100 * diskUsed) / s.disk_total_bytes : null,
    detail: diskUsed !== null && s.disk_total_bytes ? ofGib(diskUsed, s.disk_total_bytes) : "",
  });
  return out;
}

export const pctText = (n: number | null) => (n === null ? "–" : `${n.toFixed(n < 10 ? 1 : 0)}%`);

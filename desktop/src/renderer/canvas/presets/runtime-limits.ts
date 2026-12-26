import type { RuntimeReport } from "@axe-os/api-types";

/** `3d 4h`, `2h 5m`, `12m`. */
export function span(seconds: number): string {
  if (!(seconds > 0)) return "now";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${Math.max(1, m)}m`;
}

export const clock = (at: number) => (at > 0 ? new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

/** Report model windows separately from the login's quota. Both times are Unix seconds. */
export function modelLimits(r: RuntimeReport, now: number) {
  return (r.model_limits ?? []).map(({ model, utilization, resets_at: reset, held }) => {
    const when = reset && held && reset > now
      ? `out until ${clock(reset * 1000)}`
      : reset ? `resets in ${span(reset - now)}` : "";
    return { model, pct: utilization == null ? null : utilization * 100, detail: when ? `${model} · ${when}` : model };
  });
}

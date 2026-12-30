/** Rows shown before the rest fold into "Other". */
const TOP_ROWS = 6;

type Totals = { cost: number; runs: number; known_runs?: number; unknown_runs?: number };
type CostRow = Totals & { key: string };
export type Bucket = Totals & { start: number; end: number };

/** The parts of `/api/stats/cost` this view reads, decoded defensively. */
export type CostView = {
  total: Totals;
  finished: { tasks: number; cost: number; cost_per_task: number | null } | null;
  breakdowns: Record<string, CostRow[]>;
  buckets: Bucket[];
  unknownRuns: number;
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function decodeCost(data: Record<string, unknown> | null): CostView | null {
  if (!data || typeof data.total !== "object" || data.total === null) return null;
  const t = data.total as Record<string, unknown>;
  const rows = (v: unknown): CostRow[] =>
    Array.isArray(v)
      ? v
          .filter((r): r is Record<string, unknown> => typeof r === "object" && r !== null && typeof r.key === "string")
          .map((r) => ({ key: String(r.key), cost: num(r.cost), runs: num(r.runs) }))
      : [];
  const breakdowns: Record<string, CostRow[]> = {};
  if (typeof data.breakdowns === "object" && data.breakdowns !== null) {
    for (const [k, v] of Object.entries(data.breakdowns)) breakdowns[k] = rows(v);
  }
  const f = data.finished as Record<string, unknown> | undefined;
  const series = data.series as { buckets?: unknown } | undefined;
  const buckets: Bucket[] = Array.isArray(series?.buckets)
    ? (series.buckets as Record<string, unknown>[]).map((b) => ({
        start: num(b.start),
        end: num(b.end),
        cost: num(b.cost),
        runs: num(b.runs),
      }))
    : [];
  return {
    total: { cost: num(t.cost), runs: num(t.runs), known_runs: num(t.known_runs), unknown_runs: num(t.unknown_runs) },
    finished:
      f && typeof f === "object"
        ? { tasks: num(f.tasks), cost: num(f.cost), cost_per_task: typeof f.cost_per_task === "number" ? f.cost_per_task : null }
        : null,
    breakdowns,
    buckets,
    unknownRuns: num(t.unknown_runs),
  };
}

/** The top rows by cost, the rest summed into "Other". */
export function topRows(rows: readonly CostRow[], n = TOP_ROWS): CostRow[] {
  const sorted = [...rows].filter((r) => r.cost > 0 || r.runs > 0).sort((a, b) => b.cost - a.cost || b.runs - a.runs);
  if (sorted.length <= n) return sorted;
  const rest = sorted.slice(n - 1);
  return [
    ...sorted.slice(0, n - 1),
    { key: `Other (${rest.length})`, cost: rest.reduce((s, r) => s + r.cost, 0), runs: rest.reduce((s, r) => s + r.runs, 0) },
  ];
}

export const usd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n >= 1000 ? 0 : 2, minimumFractionDigits: n >= 1000 ? 0 : 2 });
export const count = (n: number) => n.toLocaleString("en-US");
export const day = (epochSec: number) => new Date(epochSec * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** A share as a whole percent; a small but non-zero share reads "<1%", not "0%". */
export const sharePct = (share: number) => (share > 0 && share < 0.005 ? "<1%" : `${Math.round(share * 100)}%`);

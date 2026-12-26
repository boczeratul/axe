import { runFailed, serviceFailing, type RunsListItem, type ViewSpec } from "@axe-os/data-hub";
import type { ServiceSummary } from "@axe-os/api-types";
import type { Selection } from "../state";
export function taskSpec({
  filter = "Active",
  owner,
  label,
  q,
  sort = "updated",
}: Selection): Extract<ViewSpec, { kind: "tasks.list" }> {
  return {
    kind: "tasks.list",
    state: filter === "All" ? undefined : filter.toLowerCase(),
    owner: owner || undefined,
    label: label || undefined,
    q: q?.trim() || undefined,
    sort,
    limit: 200,
  };
}
export function matchesRun(r: RunsListItem, { source, filter }: Selection) {
  return (
    (!source || source === r.source) && (filter === "Running" ? r.live : filter === "Failed" ? runFailed(r) : true)
  );
}
export function matchesService(s: ServiceSummary, { node, filter }: Selection) {
  return (
    (!node || s.node === node) &&
    (filter === "Failing"
      ? serviceFailing(s)
      : filter === "Scheduled"
        ? s.kind === "cron"
        : filter === "Long-running"
          ? s.kind === "daemon"
          : true)
  );
}

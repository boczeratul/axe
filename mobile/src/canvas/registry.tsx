import { Tasks, Cost, Runs, Attention } from "./overview/Work";
import { Goals, Fleet, Services } from "./overview/Operations";
import { Pulse } from "./overview/Pulse";
import type { ComponentType } from "react";
import type { Resource, Follow } from "./links";
import type { Pane, Selection } from "./state";
import type { Viewer } from "./common";
import { DocPane } from "./DocPane";
import { FilePane } from "./FilePane";
import { TaskPane } from "./TaskPane";
import { overviews } from "./catalog";
import { WidgetPane } from "./Picker";
import { validateBrowserUrl } from "../../../desktop/src/shared/browser";
import { WebPane } from "./WebPane";

type Registry = {
  [K in Resource["kind"]]: {
    title: (resource: Viewer<K>["resource"]) => string;
    component: ComponentType<Viewer<K>>;
  };
};
export const registry: Registry = {
  widget: { title: (r) => "widget:" + r.id, component: WidgetPane },
  overview: { title: (r) => overviews[r.name], component: OverviewPane },
  doc: { title: (r) => r.path.split("/").pop() || r.path, component: DocPane },
  task: { title: (r) => "Task #" + r.id, component: TaskPane },
  blob: { title: (r) => r.name || "File · " + r.hash.slice(0, 8), component: FilePane },
  portal: { title: () => "Control Plane", component: WebPane },
  web: { title: (r) => new URL(r.url).host, component: WebPane },
  tunnel: { title: (r) => "Tunnel · " + r.tunnel, component: WebPane },
};
// Each lookup uses the discriminant of the very same resource passed to the component.
function entry(resource: Resource) {
  return registry[resource.kind] as {
    title: (r: Resource) => string;
    component: ComponentType<Viewer<Resource["kind"]>>;
  };
}
export function paneTitle({ resource, view }: Pane) {
  if (resource.kind === "web" && view.url) {
    const current = validateBrowserUrl(view.url);
    if (current.ok) return current.parsed.host;
  }
  if (resource.kind === "tunnel" && view.host) return view.host;
  return entry(resource).title(resource);
}
export function ViewerPane({
  focused = true,
  pane,
  change,
  follow,
}: {
  focused?: boolean;
  pane: Pane;
  change: (patch: Selection) => void;
  follow: Follow;
}) {
  const { resource, view } = pane;
  const Component = entry(resource).component;
  return (
    <Component
      focused={focused}
      paneId={pane.id}
      key={pane.id}
      resource={resource}
      view={view}
      change={change}
      follow={follow}
    />
  );
}
const pages = {
  tasks: Tasks,
  cost: Cost,
  runs: Runs,
  attention: Attention,
  services: Services,
  goals: Goals,
  fleet: Fleet,
  pulse: Pulse,
};
function OverviewPane(props: Viewer<"overview">) {
  const Page = pages[props.resource.name];
  return <Page {...props} />;
}

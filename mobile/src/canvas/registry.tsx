import type { ComponentType } from "react";
import type { Resource, Follow } from "./links";
import type { Pane, Selection } from "./state";
import type { Viewer } from "./common";
import { DocPane } from "./DocPane";
import { FilePane } from "./FilePane";
import { TaskPane } from "./TaskPane";
import { WebPane } from "./WebPane";

type Registry = {
  [K in Resource["kind"]]: {
    title: (resource: Viewer<K>["resource"]) => string;
    component: ComponentType<Viewer<K>>;
  };
};
export const registry: Registry = {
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
export const paneTitle = ({ resource }: Pane) => entry(resource).title(resource);
export function ViewerPane({
  pane,
  change,
  follow,
}: {
  pane: Pane;
  change: (patch: Selection) => void;
  follow: Follow;
}) {
  const { resource, view } = pane;
  const Component = entry(resource).component;
  return <Component key={pane.id} resource={resource} view={view} change={change} follow={follow} />;
}

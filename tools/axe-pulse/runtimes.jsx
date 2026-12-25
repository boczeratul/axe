import { useEffect, useMemo, useState } from "react";
import { useNodeRuntimes as useGroups } from "upstream/canvas/presets/node-runtimes";
export { GROUP_NOTE } from "upstream/canvas/presets/node-runtimes";

// 0.17.2 drops spec.node. Never let an unverified snapshot enter the
// hook's named cache. Ask the same hook for its single default group.
export function useNodeRuntimes(host, nodes, list) {
  const [legacy, setLegacy] = useState(false);
  const checked = useMemo(() => ({
    hub: {
      subscribe(spec, receive) {
        return host.hub.subscribe(spec, snap => {
          if (spec.node && !snap.node) setLegacy(true);
          else if (spec.node && snap.node !== spec.node)
            receive({ ...snap, status: "error", view: null, error: "Wrong node" });
          else receive(snap);
        });
      },
    },
  }), [host]);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-default-only", legacy);
    return () => document.documentElement.removeAttribute("data-default-only");
  }, [legacy]);
  return useGroups(checked, nodes, legacy ? [] : list);
}

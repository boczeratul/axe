import { createContext, useCallback, useContext, useState } from "react";
import { session } from "../session";
import type { Filters, Pane } from "./state";

export const Viewing = createContext<Pane | undefined>(undefined);

/** Ordinary sheets and tiles keep local state. A Canvas pane also remembers it across unmounts. */
export function useFilter<K extends keyof Filters>(key: K, initial: Required<Filters>[K]) {
  const pane = useContext(Viewing);
  const id = pane?.id;
  const [value, set] = useState<Required<Filters>[K]>(() => {
    const saved = pane?.filters[key];
    return saved === undefined ? initial : saved as Required<Filters>[K];
  });
  const change = useCallback((next: Required<Filters>[K]) => {
    set(next);
    if (id) session.canvas.filters(id, { [key]: next });
  }, [id, key]);
  return [value, change] as const;
}

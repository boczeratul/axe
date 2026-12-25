import { createContext, useContext } from "react";

// overview-parts can configure through the host. A sandbox has no sibling panes.
export const Links = createContext(null);
export const useLinkDispatch = () => useContext(Links);
export const useWorkspaceStore = () => null;
export const useWorkspace = select => select({ panes: {} });
export const linkOptions = () => ({});

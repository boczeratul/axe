import { createRoot } from "react-dom/client";
import "quiet/styles/app-tokens.css";
import "upstream/styles/desktop-tokens.css";
import "./fallback.css";
import { PulsePreset } from "upstream/canvas/presets/pulse-preset";
import { Links } from "./workspace";

export default function mount(root, sandbox) {
  const style = document.createElement("style");
  style.textContent = pulseStyles;
  document.head.append(style);
  const react = createRoot(root);
  const links = {
    async openLink(target) {
      const match = /^task:(\d+)$/.exec(target);
      if (match) sandbox.openResource({ kind: "task", resource: { taskId: Number(match[1]) } });
      return { ok: !!match };
    },
  };
  // Keep the sandbox's live visibility and motion getters.
  const host = Object.create(sandbox);
  host.configurePane = ({ config }) => {
    sandbox.setState({ ...sandbox.getState(), ...config });
    render();
  };
  function render() {
    const pane = { paneId: sandbox.paneId, config: sandbox.getState() ?? {} };
    react.render(<Links.Provider value={links}><PulsePreset host={host} pane={pane} /></Links.Provider>);
  }
  render();
  return () => { react.unmount(); style.remove(); };
}

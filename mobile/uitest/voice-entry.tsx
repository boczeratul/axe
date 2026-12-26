// Separate Metro entry for UI automation on simulators without speech assets.
// Only the device boundary is simulated. No microphone or audio file is used.
import "react-native-url-polyfill/auto";
import { Alert, Linking } from "react-native";
import { registerRootComponent } from "expo";
import App from "../src/App";
import { VoiceContext } from "../src/VoiceControls";
import { VoiceInput } from "../src/voice";

// Keep synthetic links on the simulator, including when Safari is available.
Linking.openURL = async (url) => {
  Alert.alert("Open URL", url);
};

const input = new VoiceInput({
  language: () => "en",
  async begin(id) {
    input.receive({ id, type: "recording" });
    for (let i = 0; i < 120; i++) {
      input.receive({ id, type: "meter", ms: 80 * i, level: Math.abs(Math.sin(i * 2.4) * Math.cos(i / 7)) });
    }
  },
  async cancel() {},
  async stop(id) {
    input.receive({ id, type: "stopped", ms: 9600, peak: 0.85 });
  },
  async transcribe(id) {
    setTimeout(() => input.receive({ id, type: "result", text: "Trail forecast" }), 4200);
  },
});

function VoiceTest() {
  return (
    <VoiceContext.Provider value={input}>
      <App />
    </VoiceContext.Provider>
  );
}
registerRootComponent(VoiceTest);

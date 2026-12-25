import {
  AUTO_STOP_MS,
  MIN_VOICE_MS,
  VOICE_LANGUAGES,
  type VoiceLanguage,
} from "../../desktop/src/shared/voice";
import type { Draft } from "./model";

export type Language = Exclude<VoiceLanguage, "auto">;
export const maxBars = 120;
export const languages = VOICE_LANGUAGES.filter((l) => l.id !== "auto");
type Action = "record" | "options" | "download" | "release";
type Model = "installed" | "available" | "downloading" | "unsupported";
export type VoiceEvent = { id: number } & (
  | { type: "model"; status: Model; removable?: boolean }
  | { type: "progress"; progress: number }
  | { type: "denied"; permission: string }
  | { type: "recording" | "failed" | "interrupted" }
  | { type: "meter"; ms: number; level: number }
  | { type: "stopped"; ms: number; peak: number }
  | { type: "result"; text: string }
);
export interface Device {
  language(): Language;
  begin(id: number, language: Language, action: Action): Promise<void>;
  cancel(id: number): Promise<void>;
  stop(id: number): Promise<void>;
  transcribe(id: number): Promise<void>;
}
type DraftStore = { get(id: string): Draft; set(id: string, draft: Draft): void };
type State =
  | { phase: "starting" | "stopping" | "transcribing" }
  | { phase: "recording"; ms: number; levels: number[] }
  | {
      phase: "options";
      language: Language;
      status: Model | "checking" | "installing";
      progress?: number;
      removable?: boolean;
    }
  | { phase: "notice"; message: string; settings?: boolean };

const tooShort = "Too short to transcribe: hold for at least a second";
const noSound =
  "No sound from the microphone: check it in the voice options or in System Settings > Privacy & Security > Microphone";
const noSpeech = "No speech heard: nothing was added";

// A single microphone across the workspace. Each operation gets a fresh id,
// including a language change while the previous model lookup is pending.
export class VoiceInput {
  private id = 0;
  private owner?: { key: string; drafts: DraftStore };
  private state?: State;
  private listeners = new Set<() => void>();
  private timeout?: ReturnType<typeof setTimeout>;
  constructor(private device: Device) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot = (key: string) => (this.owner?.key === key ? this.state : undefined);
  activeKey = () => (this.state?.phase === "notice" ? undefined : this.owner?.key);

  private show(state?: State) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
  private end(message?: string, settings = false) {
    clearTimeout(this.timeout);
    void this.device.cancel(this.id++).catch(() => {});
    if (!message) this.owner = undefined;
    this.show(message ? { phase: "notice", message, settings } : undefined);
  }
  cancel = (key?: string) => {
    if (this.owner && (!key || this.owner.key === key)) this.end();
  };
  private run(promise: Promise<void>) {
    const id = this.id;
    promise.catch(() => this.receive({ id, type: "failed" }));
  }
  begin(key: string, drafts: DraftStore, action: Action, language = this.device.language()) {
    this.cancel();
    this.owner = { key, drafts };
    const id = ++this.id;
    this.show(
      action === "record"
        ? { phase: "starting" }
        : {
            phase: "options",
            language,
            status: action === "download" ? "installing" : "checking",
          },
    );
    if (action !== "download") {
      this.timeout = setTimeout(() => this.receive({ id, type: "failed" }), 45000);
    }
    this.run(this.device.begin(id, language, action));
  }
  done = () => {
    if (this.state?.phase !== "recording") return;
    this.show({ phase: "stopping" });
    this.run(this.device.stop(this.id));
  };
  receive = (event: VoiceEvent) => {
    const state = this.state;
    if (event.id !== this.id || !this.owner || !state) return;
    switch (event.type) {
      case "denied":
        return this.end("Allow " + event.permission + " in Settings to use voice input.", true);
      case "interrupted":
        return this.end("Voice input interrupted. Nothing was added.");
      case "failed":
        return this.end(
          state.phase === "transcribing"
            ? "Transcription failed"
            : state.phase === "options"
              ? "Could not load the speech model. Check device storage and try again."
              : "Could not start voice input. Check the microphone and speech model.",
        );
      case "progress":
        if (state.phase === "options" && state.status === "installing")
          this.show({ ...state, progress: event.progress });
        return;
      case "model":
        clearTimeout(this.timeout);
        return this.show({
          phase: "options",
          language: state.phase === "options" ? state.language : this.device.language(),
          status: event.status,
          removable: event.removable,
        });
      case "recording":
        clearTimeout(this.timeout);
        return this.show({ phase: "recording", ms: 0, levels: [] });
      case "meter":
        if (state.phase !== "recording") return;
        if (event.ms >= AUTO_STOP_MS) return this.done();
        return this.show({
          phase: "recording",
          ms: event.ms,
          levels: [...state.levels.slice(1 - maxBars), event.level],
        });
      case "stopped":
        if (state.phase !== "stopping") return;
        if (event.ms < MIN_VOICE_MS) return this.end(tooShort);
        if (event.peak < 0.02) return this.end(noSound, true);
        this.show({ phase: "transcribing" });
        return this.run(this.device.transcribe(this.id));
      case "result": {
        if (state.phase !== "transcribing") return;
        const text = event.text.trim();
        if (!text) return this.end(noSpeech);
        const { drafts, key } = this.owner;
        const draft = drafts.get(key);
        const space = draft.text && !/\s$/.test(draft.text) ? " " : "";
        drafts.set(key, { ...draft, text: draft.text + space + text, key: undefined, error: undefined });
        return this.end();
      }
    }
  };
}

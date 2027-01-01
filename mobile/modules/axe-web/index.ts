import { requireNativeView, requireOptionalNativeModule } from "expo";
import type { Ref } from "react";
import { Platform, type ViewProps } from "react-native";

export const nativeWeb = Platform.OS === "ios" ? requireOptionalNativeModule<{
  activate(server: string, key: string): Promise<string>;
  disconnect(): Promise<void>;
  tunnel(id: string, tunnel: string, next: string): Promise<string>;
}>("AxeWeb") : null;

export type Page = { command(action: "back" | "forward" | "reload" | "retry" | "signIn" | "signOut"): Promise<void> };
export type Status = { url?: string; back?: boolean; forward?: boolean; signIn?: boolean; error?: boolean };

export const BrowserView = nativeWeb && requireNativeView<ViewProps & {
  ref: Ref<Page>;
  inCanvas: boolean;
  onLeaveCanvas(): void;
  source: { url: string; profile?: string };
  onChange(e: { nativeEvent: Status }): void;
  onLink(e: { nativeEvent: { url: string } }): void;
}>("AxeWeb");

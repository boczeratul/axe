import type { ExpoConfig } from "expo/config";
import { version } from "./package.json";

/**
 * Two apps from one source, side by side on a phone: Axe Edge (from `main`)
 * and Axe (releases, `AXE_MOBILE_VARIANT=stable`).
 */
const stable = process.env.AXE_MOBILE_VARIANT === "stable";
const id = process.env.AXE_MOBILE_ID || (stable ? "io.axeos.mobile" : "io.axeos.mobile.edge");
const icon = stable ? "./assets/icon.png" : "./assets/icon-edge.png";

/**
 * CI sets the build: `AXE_MOBILE_VERSION`, as `0.18.0` or for Edge
 * `0.18.0-edge.<run>.<sha>`, and `AXE_MOBILE_BUILD`, a number that only grows.
 * Apple takes three numbers only, so iOS drops what follows them.
 */
const appVersion = process.env.AXE_MOBILE_VERSION || version;
const build = Number(process.env.AXE_MOBILE_BUILD || 1);

const config: ExpoConfig = {
  name: stable ? "Axe" : "Axe Edge",
  slug: "axe-mobile",
  version: appVersion,
  scheme: [id, stable ? "axe-desktop" : "axe-desktop-edge"],
  orientation: "default",
  userInterfaceStyle: "automatic",
  icon,
  ios: {
    version: appVersion.split("-")[0],
    buildNumber: String(build),
    bundleIdentifier: id,
    supportsTablet: true,
    infoPlist: {
      // The browser can visit HTTP pages. Native requests still require
      // HTTPS outside local networks (src/address.ts checks this too).
      NSAppTransportSecurity: { NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: true, NSAllowsArbitraryLoadsInWebContent: true },
      NSLocalNetworkUsageDescription: "Axe connects to the server whose address you enter, which can be on your own network.",
      LSApplicationQueriesSchemes: ["tg"],
      NSPhotoLibraryAddUsageDescription: "Axe adds a picture to your photos when you choose Save Image.",
      NSCameraUsageDescription: "Axe uses the camera only while you take a picture for a message.",
      // Never asked: the system's own picker hands over only the photos you choose. Apple wants the words all the same.
      NSPhotoLibraryUsageDescription: "Axe sends only the photos you choose.",
      NSMicrophoneUsageDescription: "Axe listens while you dictate a message. No recording is kept or sent.",
      NSSpeechRecognitionUsageDescription: "Axe writes down what you dictate. Your iPhone turns the speech into text itself: it is not sent to Apple or anyone else.",
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    versionCode: build,
    package: id,
    allowBackup: false,
    // The picker's package brings it, for its old way of picking.
    blockedPermissions: ["android.permission.READ_EXTERNAL_STORAGE"],
    adaptiveIcon: { foregroundImage: "./assets/icon-foreground.png", monochromeImage: "./assets/icon-foreground.png", backgroundColor: "#0b0c0d" },
  },
  plugins: [
    "expo-router",
    "expo-status-bar",
    ["expo-secure-store", { faceIDPermission: false }],
    [
      "expo-build-properties",
      {
        ios: { deploymentTarget: "16.4" },
        // Android has no rule for local addresses only: src/address.ts is the rule.
        android: { minSdkVersion: 24, usesCleartextTraffic: true },
      },
    ],
  ],
};

export default config;

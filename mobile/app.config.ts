import type { ExpoConfig } from "expo/config";
const config: ExpoConfig = {
  name: "Coniugo",
  slug: "italoverse-verb",
  version: "0.1.0",
  scheme: "italoverse-verb",
  ...(process.env.EXPO_OWNER ? { owner: process.env.EXPO_OWNER } : {}),
  orientation: "default",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "com.viviennezhangx.italoverse.verb",
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
    },
  },
  android: { package: "com.viviennezhangx.italoverse.verb" },
  plugins: ["expo-asset", "expo-sqlite", "expo-status-bar"],
};
export default config;

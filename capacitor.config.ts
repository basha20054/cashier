import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.cashier.app",
  appName: "كاشير",
  webDir: "capacitor-web",
  android: {
    allowMixedContent: false,
    backgroundColor: "#f2fbf8",
  },
};

export default config;

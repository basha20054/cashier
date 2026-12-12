import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.cashier.app",
  appName: "Cashier",
  webDir: "capacitor-web",
  server: {
    url: "https://cashier-pied.vercel.app",
    cleartext: false,
    androidScheme: "https",
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#f5f6fb",
  },
};

export default config;

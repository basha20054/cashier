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
    backgroundColor: "#f2fbf8",
  },
};

export default config;

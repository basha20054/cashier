import type { Metadata, Viewport } from "next";
import { Cairo } from "next/font/google";
import { getLang } from "@/lib/i18n-server";
import { tDict } from "@/lib/i18n";
import AnimatedSplash from "@/components/AnimatedSplash";
import HourlyMotivation from "@/components/HourlyMotivation";
import "./globals.css";
import "../styles/cashier-theme.css";
import "../styles/app-shared.css";

const cairo = Cairo({ subsets: ["arabic", "latin"], weight: ["400", "600", "700", "800"] });

export const metadata: Metadata = {
  title: "Cashier · دفتر الحسابات",
  description: "نظام كاشير ودفتر حسابات شامل للمحلات والكافيهات والمطاعم",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "كاشير",
  },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/logo.png?v=4", media: "(prefers-color-scheme: light)" },
      { url: "/logo-dark.png?v=4", media: "(prefers-color-scheme: dark)" },
    ],
    apple: "/logo.png?v=4",
  },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0b888f" },
    { media: "(prefers-color-scheme: dark)", color: "#061c21" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  const dir = tDict(lang).dir;
  return (
    <html lang={lang} dir={dir}>
      <body className={`${cairo.className} cashier-app antialiased`}>
        <AnimatedSplash />
        <HourlyMotivation />
        {children}
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import { Cairo } from "next/font/google";
import { getLang } from "@/lib/i18n-server";
import { tDict } from "@/lib/i18n";
import "./globals.css";
import "../styles/cashier-theme.css";

const cairo = Cairo({ subsets: ["arabic", "latin"], weight: ["400", "600", "700", "800"] });

export const metadata: Metadata = {
  title: "Cashier · دفتر الحسابات",
  description: "نظام كاشير ودفتر حسابات شامل للمحلات والكافيهات والمطاعم",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/logo.png", apple: "/logo.png" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#4d56a7",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  const dir = tDict(lang).dir;
  return (
    <html lang={lang} dir={dir}>
      <body className={`${cairo.className} cashier-app antialiased`}>{children}</body>
    </html>
  );
}

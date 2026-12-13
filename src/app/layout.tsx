import type { Metadata, Viewport } from "next";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Virtual HQ",
  description: "A 3D operating system for running AI-powered businesses.",
  applicationName: "Virtual HQ",
  appleWebApp: { capable: true, title: "Virtual HQ", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#07070a" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

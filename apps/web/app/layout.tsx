import "@fontsource/barlow-condensed/latin-800.css";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";
import "./style.css";
import "./onboarding.css";
import "./chat.css";
import { appName } from "@/lib/brand";
import type { Metadata, Viewport } from "next";
export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};
export const metadata: Metadata = {
  title: appName,
  description:
    "Your social wallet on Solana. See live rupiah prices, send to friends and save together.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./studio.css";

export const metadata: Metadata = {
  title: "Sendwise: make content that pays",
  description: "Sendwise reads what is actually going viral in your niche, tells you what to film and when to post, and tracks every result.",
  applicationName: "Sendwise",
  appleWebApp: { capable: true, title: "Sendwise", statusBarStyle: "black-translucent" },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#154d3f" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}

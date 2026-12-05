import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./studio.css";

export const metadata: Metadata = {
  title: "Sendwise: make content that pays",
  description: "The growth engine for creators: what is working in your niche right now, exactly what to film and caption, when to post, and proof of what worked.",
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
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bodoni+Moda:ital,opsz,wght@0,6..96,500;0,6..96,700;0,6..96,800;1,6..96,500;1,6..96,700&family=Hanken+Grotesk:wght@400;500;600;700;800&family=Tektur:wght@500;700;800&family=IBM+Plex+Mono:wght@500;600&display=swap" />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}

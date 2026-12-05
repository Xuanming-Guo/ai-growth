import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./studio.css";

export const metadata: Metadata = {
  title: "ABG | Automated Brand Growth",
  description: "Turn your real content results into a pitch to a relevant local business. ABG helps creators find potential partners, prepare outreach, and track deals.",
  applicationName: "ABG",
  // The card people see when the link is pasted into WhatsApp, iMessage, Instagram or LinkedIn.
  metadataBase: new URL("https://abg.brawnyflour32.chatgpt.site"),
  openGraph: { type: "website", siteName: "ABG", title: "ABG: see which of your posts actually worked", description: "Free. No login. Paste your handle and ABG reads your public posts, finds your breakouts and what to post next.", images: [{ url: "/og.png", width: 1200, height: 630, alt: "ABG shows a 16k-view post beating a creator's usual views 13.3 times" }] },
  twitter: { card: "summary_large_image", title: "ABG: see which of your posts actually worked", description: "Free. No login. Reads your public posts only.", images: ["/og.png"] },
  appleWebApp: { capable: true, title: "ABG", statusBarStyle: "black-translucent" },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#07060a" };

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
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bodoni+Moda:ital,opsz,wght@0,6..96,500;0,6..96,700;0,6..96,800;1,6..96,500;1,6..96,700&family=Hanken+Grotesk:wght@400;500;600;700;800&family=Tektur:wght@500;700;800&family=IBM+Plex+Mono:wght@500;600&family=Bagel+Fat+One&display=swap" />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}

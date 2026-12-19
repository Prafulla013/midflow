import type { Metadata, Viewport } from "next";
import Script from "next/script";
import SiteFooter from "@/components/SiteFooter";
import ConsoleSignature from "@/components/ConsoleSignature";
import SiteHeader from "@/components/SiteHeader";
import { navCategories, searchEntries } from "@/lib/nav-data";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./globals.css";

const adsenseClientId = process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID;

export const metadata: Metadata = {
  title: { default: "midflow. PDF, image and media tools", template: "%s | midflow" },
  applicationName: "midflow",
  authors: [{ name: "Prafulla Shrestha" }],
  creator: "Prafulla Shrestha",
  generator: "midflow",
  description: "Edit, merge, convert and compress PDFs. Transcribe audio, translate documents, make QR codes. Most tools run in your browser.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000")
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F4F2EC"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {adsenseClientId ? (
          <Script
            id="adsense-loader"
            async
            strategy="afterInteractive"
            crossOrigin="anonymous"
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${adsenseClientId}`}
          />
        ) : null}
      </head>
      <body className="min-h-screen font-sans antialiased">
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        <SiteHeader categories={navCategories} entries={searchEntries} />
        <main id="main" tabIndex={-1} className="outline-none">
          {children}
        </main>
        <SiteFooter />
        <ConsoleSignature />
      </body>
    </html>
  );
}

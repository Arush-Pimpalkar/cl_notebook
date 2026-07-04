import type { Metadata, Viewport } from "next";
import "./globals.css";
import RegisterSW from "./register-sw";

export const metadata: Metadata = {
  title: "cl-notebook",
  description:
    "A calm reading tool that helps you understand a document in depth, with Claude.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "cl-notebook", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#c2410c",
  viewportFit: "cover", // iPad safe-area insets in standalone mode
};

// IBM Plex (the reader design's typefaces). Loaded via <link> so it works
// without a build-time font download; React 19 hoists these into <head>.
const FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400&family=IBM+Plex+Serif:ital,wght@0,400;0,500;1,400&family=IBM+Plex+Mono:wght@400;500&display=swap";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link rel="stylesheet" href={FONTS_HREF} precedence="default" />
        {children}
        <RegisterSW />
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import { GoogleAnalytics } from "@next/third-parties/google";
import { Bebas_Neue, Fraunces, Manrope } from "next/font/google";
import { SiteFooter } from "@/components/site-footer";
import { SITE_DESCRIPTION, SITE_URL } from "@/lib/site";
import "./globals.css";

const display = Bebas_Neue({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-display",
});

const body = Manrope({
  subsets: ["latin"],
  variable: "--font-body",
});

const cozy = Fraunces({
  subsets: ["latin"],
  style: ["italic"],
  axes: ["SOFT", "WONK"],
  variable: "--font-cozy",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "SwishIt — Four Free Basketball Minigames",
  applicationName: "SwishIt",
  description: SITE_DESCRIPTION,
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [
      { url: "/favicon-192x192.png", type: "image/png", sizes: "192x192" },
      { url: "/favicon-96x96.png", type: "image/png", sizes: "96x96" },
      { url: "/favicon-48x48.png", type: "image/png", sizes: "48x48" },
      { url: "/favicon.ico", sizes: "48x48" },
    ],
    apple: [{ url: "/favicon-192x192.png", sizes: "192x192", type: "image/png" }],
    shortcut: ["/favicon.ico"],
  },
  openGraph: {
    title: "SwishIt — Four Free Basketball Minigames",
    description: SITE_DESCRIPTION,
    url: "/",
    siteName: "SwishIt",
    type: "website",
    images: [
      {
        url: "/logo.png",
        width: 512,
        height: 512,
        alt: "SwishIt logo",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "SwishIt — Four Free Basketball Minigames",
    description: SITE_DESCRIPTION,
    images: ["/logo.png"],
  },
  verification: {
    google: "VINL0ey_H5eW7kcCfmRzVscaNmCQ9fgCdd13aQzC57w",
  },
  other: {
    "google-adsense-account": "ca-pub-6602128015512763",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0c0a09",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

  return (
    <html
      lang="en"
      className={`${display.variable} ${body.variable} ${cozy.variable} h-full`}
    >
      <body className="flex min-h-full flex-col antialiased">
        {children}
        <SiteFooter />
        {gaId ? <GoogleAnalytics gaId={gaId} /> : null}
      </body>
    </html>
  );
}

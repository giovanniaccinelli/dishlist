import "./globals.css";
import "./claude-ui.css";
import Script from "next/script";
import { AuthProvider } from "./lib/auth";
import DebugBanner from "../components/DebugBanner";
import ClientCrashRecovery from "../components/ClientCrashRecovery";
import ServiceWorkerRegister from "../components/ServiceWorkerRegister";
import GoogleAnalytics from "../components/GoogleAnalytics";
import NotificationsManager from "../components/NotificationsManager";
import PendingActionRunner from "../components/PendingActionRunner";
import FoodProfileSync from "../components/FoodProfileSync";
import { LanguageProvider } from "../components/LanguageProvider";
import { ClaudeUIClassSync } from "./lib/claudeUI";
import { AppBackgroundPreloader } from "./lib/backgroundPreload";
import VideoThumbFallback from "../components/VideoThumbFallback";

// This layout is a Server Component so pages can export per-page link previews
// (generateMetadata in app/dish/[id], app/leaderboard/[id], app/profile/[id]).
// Everything interactive below is still a Client Component.

// Same logic as CLAUDE_UI_BOOT_SCRIPT in app/lib/claudeUI.js. It is repeated here
// because a Server Component can't import a value from a "use client" module.
// Keep the key ("dishlist:claude-ui") and class ("claude-ui") in sync with that file.
const CLAUDE_UI_BOOT_SCRIPT = `try{if(localStorage.getItem("dishlist:claude-ui")!=="0")document.documentElement.classList.add("claude-ui")}catch(e){document.documentElement.classList.add("claude-ui")}`;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://dishlist7.vercel.app";
const DESCRIPTION = "Save, share and discover the dishes you love, from restaurants and home kitchens.";

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: "DishList",
  description: DESCRIPTION,
  openGraph: {
    siteName: "DishList",
    title: "DishList",
    description: DESCRIPTION,
    images: ["/logo-real.png"],
    type: "website",
  },
  twitter: {
    card: "summary",
  },
};

// IMPORTANT: keep this exactly as is. Before this layout became a Server Component the page
// sent TWO viewport tags: the full one written in <head> below, then Next's plain default
// ("width=device-width, initial-scale=1"). iOS obeys the last one, so the app has always run
// WITHOUT viewport-fit=cover, and every nav/safe-area position is tuned for that. Sending only
// the cover tag moved the top and bottom navs toward the centre on iPhone.
export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#111111",
};

export default function RootLayout({ children }) {
  return (
    <html lang="it" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: CLAUDE_UI_BOOT_SCRIPT }} />
        <Script
          src="https://www.googletagmanager.com/gtag/js?id=G-RK0GKK67BN"
          strategy="afterInteractive"
        />
        <Script id="gtag-init" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            window.gtag = gtag;
            gtag('js', new Date());
            gtag('config', 'G-RK0GKK67BN');
          `}
        </Script>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="DishList" />
        <link rel="apple-touch-icon" href="/icons/icon-192.png" />
      </head>
      <body>
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        >
          <div className="app-background-surface absolute inset-0 bg-[#050505]" />
        </div>
        <div className="app-shell relative z-10 min-h-[100dvh]">
          <ClientCrashRecovery />
          <ClaudeUIClassSync />
          <AuthProvider>
            <LanguageProvider>
              <GoogleAnalytics />
              <ServiceWorkerRegister />
              <NotificationsManager />
              <PendingActionRunner />
              <FoodProfileSync />
              <DebugBanner />
              <AppBackgroundPreloader />
              <VideoThumbFallback />
              {children}
            </LanguageProvider>
          </AuthProvider>
        </div>
      </body>
    </html>
  );
}

"use client";

import "./globals.css";
import "./claude-ui.css";
import Script from "next/script";
import { AuthProvider } from "./lib/auth";
import DebugBanner from "../components/DebugBanner";
import ClientCrashRecovery from "../components/ClientCrashRecovery";
import ServiceWorkerRegister from "../components/ServiceWorkerRegister";
import GoogleAnalytics from "../components/GoogleAnalytics";
import NotificationsManager from "../components/NotificationsManager";
import { LanguageProvider } from "../components/LanguageProvider";
import { CLAUDE_UI_BOOT_SCRIPT, ClaudeUIClassSync } from "./lib/claudeUI";

export default function RootLayout({ children }) {
  return (
    <html lang="it" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: CLAUDE_UI_BOOT_SCRIPT }} />
        <title>DishList</title>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,600;12..96,700;12..96,800&display=swap" />
        <meta name="description" content="Save, share and discover the dishes you love, from restaurants and home kitchens." />
        <meta property="og:site_name" content="DishList" />
        <meta property="og:title" content="DishList" />
        <meta property="og:description" content="Save, share and discover the dishes you love, from restaurants and home kitchens." />
        <meta property="og:image" content="/logo-real.png" />
        <meta name="twitter:card" content="summary" />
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
        <meta name="theme-color" content="#111111" />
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
              <DebugBanner />
              {children}
            </LanguageProvider>
          </AuthProvider>
        </div>
      </body>
    </html>
  );
}

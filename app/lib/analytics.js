"use client";

import { track as vercelTrack } from "@vercel/analytics";

const SHARE_REF_KEY = "dishlist:share-ref";

function cleanProps(props = {}) {
  const clean = {};
  Object.entries(props || {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") return;
    clean[key] = typeof value === "number" || typeof value === "boolean" ? value : String(value).slice(0, 200);
  });
  return clean;
}

// Sends a product event to Google Analytics (already loaded in the root layout)
// and to Vercel Analytics. Never throws: analytics must not break the app.
export function trackEvent(name, props = {}) {
  if (typeof window === "undefined" || !name) return;
  const clean = cleanProps(props);
  try {
    if (typeof window.gtag === "function") window.gtag("event", name, clean);
  } catch {}
  try {
    vercelTrack(name, clean);
  } catch {}
}

// Remembers that this visit started from a shared link (?ref=share), so a later
// sign-up can be attributed to sharing.
export function rememberShareReferral(contentType, contentId) {
  if (typeof window === "undefined") return false;
  try {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref");
    if (ref !== "share") return false;
    window.sessionStorage.setItem(
      SHARE_REF_KEY,
      JSON.stringify({ contentType, contentId, at: Date.now() })
    );
    return true;
  } catch {
    return false;
  }
}

export function getShareReferral() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(SHARE_REF_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearShareReferral() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(SHARE_REF_KEY);
  } catch {}
}

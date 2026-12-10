"use client";

import { Capacitor } from "@capacitor/core";
import { trackEvent } from "./analytics";

// Public site the links point to. Inside the iOS/Android app the WebView already
// loads this origin (capacitor.config.ts server.url), so links work everywhere.
const PUBLIC_ORIGIN = process.env.NEXT_PUBLIC_SITE_URL || "https://dishlist7.vercel.app";

function getPublicOrigin() {
  if (typeof window === "undefined") return PUBLIC_ORIGIN;
  const origin = window.location?.origin || "";
  if (!/^https:\/\//.test(origin)) return PUBLIC_ORIGIN; // localhost, capacitor://, file://
  return origin;
}

export function buildShareUrl(kind, id) {
  const safeId = encodeURIComponent(String(id || ""));
  const origin = getPublicOrigin();
  if (kind === "dish") return `${origin}/dish/${safeId}?source=public&mode=single&ref=share`;
  if (kind === "leaderboard") return `${origin}/leaderboard/${safeId}?ref=share`;
  if (kind === "profile") return `${origin}/profile/${safeId}?ref=share`;
  return `${origin}/?ref=share`;
}

export function buildShareText(kind, data = {}, language = "it") {
  const it = language !== "en";
  if (kind === "dish") {
    const name = String(data?.name || "").trim();
    const restaurantName = String(data?.restaurant?.name || "").trim();
    if (name && restaurantName) return it ? `${name} da ${restaurantName}, guarda su DishList` : `${name} at ${restaurantName}, on DishList`;
    if (name) return it ? `${name}, guarda su DishList` : `${name}, on DishList`;
    return it ? "Guarda questo piatto su DishList" : "Check out this dish on DishList";
  }
  if (kind === "leaderboard") {
    const title = String(data?.title || "").trim();
    return title
      ? it ? `${title} · Vota su DishList` : `${title} · Vote on DishList`
      : it ? "Vota questa classifica su DishList" : "Vote on this leaderboard on DishList";
  }
  if (kind === "profile") {
    const name = String(data?.displayName || data?.name || "").trim();
    return name ? (it ? `I piatti di ${name} su DishList` : `${name}'s dishes on DishList`) : "DishList";
  }
  return "DishList";
}

async function copyText(text) {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function getNativeSharePlugin() {
  try {
    if (!Capacitor.isNativePlatform()) return null;
    if (!Capacitor.isPluginAvailable("Share")) return null;
    return Capacitor.Plugins?.Share || null;
  } catch {
    return null;
  }
}

export function canUseSystemShare() {
  if (typeof window === "undefined") return false;
  return Boolean(getNativeSharePlugin() || typeof navigator.share === "function");
}

// channel: "system" (OS share sheet), "whatsapp" or "copy".
// Returns { ok, method } where method is what actually happened.
export async function shareExternally({ kind, id, data, language = "it", channel = "system" }) {
  if (typeof window === "undefined" || !id) return { ok: false, method: "none" };
  const url = buildShareUrl(kind, id);
  const text = buildShareText(kind, data, language);
  const title = "DishList";
  trackEvent("external_share_initiated", { content_type: kind, content_id: id, channel });

  const done = (method) => {
    trackEvent("external_share_completed", { content_type: kind, content_id: id, channel: method });
    return { ok: true, method, url };
  };

  if (channel === "whatsapp") {
    const waUrl = `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`;
    // Capacitor opens window.open targets outside the app; in a browser it is a new tab.
    const opened = window.open(waUrl, "_blank", "noopener,noreferrer");
    if (!opened) window.location.href = waUrl;
    return done("whatsapp");
  }

  if (channel === "system") {
    const nativeShare = getNativeSharePlugin();
    if (nativeShare) {
      try {
        await nativeShare.share({ title, text, url, dialogTitle: title });
        return done("native");
      } catch {
        return { ok: false, method: "cancelled", url };
      }
    }
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text, url });
        return done("web_share");
      } catch (error) {
        if (error?.name === "AbortError") return { ok: false, method: "cancelled", url };
        // Fall through to copying the link.
      }
    }
  }

  const copied = await copyText(url);
  return copied ? done("copy") : { ok: false, method: "copy_failed", url };
}

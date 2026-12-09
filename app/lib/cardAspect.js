"use client";

// Shape (width / height) of the published dish card in the feed, measured on this
// device. Upload/edit framing uses it so you frame against the real card shape.
const KEY = "dishlist:card-aspect:v1";

export function saveCardAspect(width, height) {
  if (typeof window === "undefined" || !width || !height) return;
  const ratio = width / height;
  if (!Number.isFinite(ratio) || ratio < 0.4 || ratio > 1.2) return;
  try {
    window.localStorage.setItem(KEY, ratio.toFixed(4));
  } catch {}
}

export function getCardAspect() {
  if (typeof window === "undefined") return 0.62;
  try {
    const stored = Number(window.localStorage.getItem(KEY));
    if (Number.isFinite(stored) && stored >= 0.4 && stored <= 1.2) return stored;
  } catch {}
  // Not measured yet: estimate the feed card (screen minus top bar and bottom dock).
  const width = Math.min(window.innerWidth, 480) - 24;
  const height = window.innerHeight - 190;
  return Math.min(0.9, Math.max(0.5, width / Math.max(1, height)));
}

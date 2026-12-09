"use client";

import { useEffect } from "react";

// Older video dishes saved the video file itself as their thumbnail, so every grid <img>
// pointing at it fails. This swaps such an <img> for the video paused on its first frame
// (muted, never playing) so grids show a real still instead of a broken/default image.
const VIDEO_URL_RE = /\.(mp4|webm|mov|m4v|ogg)(\?|#|$)/i;

export default function VideoThumbFallback() {
  useEffect(() => {
    const handleError = (event) => {
      const img = event.target;
      if (!(img instanceof HTMLImageElement)) return;
      if (img.dataset.videoThumbDone === "true") return;
      const src = img.currentSrc || img.getAttribute("src") || "";
      if (!VIDEO_URL_RE.test(decodeURIComponent(src))) return;
      img.dataset.videoThumbDone = "true";

      const video = document.createElement("video");
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.setAttribute("playsinline", "true");
      video.setAttribute("webkit-playsinline", "true");
      video.setAttribute("aria-hidden", "true");
      video.preload = "metadata";
      video.disablePictureInPicture = true;
      video.className = img.className;
      video.style.cssText = img.style.cssText;
      video.style.objectFit = video.style.objectFit || "cover";
      video.style.pointerEvents = "none";
      video.src = `${src.split("#")[0]}#t=0.1`;
      // Never let it play.
      video.addEventListener("play", () => video.pause());

      img.style.display = "none";
      img.parentNode?.insertBefore(video, img);
      // If the same <img> is later reused for a real photo, restore it.
      const handleLoad = () => {
        const nextSrc = img.currentSrc || img.getAttribute("src") || "";
        if (/\/Default\.png(\?|#|$)/.test(nextSrc) || VIDEO_URL_RE.test(decodeURIComponent(nextSrc))) return;
        video.remove();
        img.style.display = "";
        delete img.dataset.videoThumbDone;
        img.removeEventListener("load", handleLoad);
      };
      img.addEventListener("load", handleLoad);
      // If React later removes/replaces the <img>, remove the stand-in too.
      const observer = new MutationObserver(() => {
        if (!img.isConnected) {
          video.remove();
          observer.disconnect();
        }
      });
      if (img.parentNode) observer.observe(img.parentNode, { childList: true });
    };
    // Capture phase: runs before the <img>'s own onError swaps in the default image.
    document.addEventListener("error", handleError, true);
    return () => document.removeEventListener("error", handleError, true);
  }, []);
  return null;
}

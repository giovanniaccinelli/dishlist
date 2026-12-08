"use client";

import { useEffect } from "react";
import { TAG_DECOR } from "../../app/lib/tagDecor";
import { DEFAULT_DISH_IMAGE, getDishImageUrl } from "../../app/lib/dishImage";
import { hasDishMedia } from "../../app/lib/dishContent";

// Claude version dishlist tile: photo mosaic on top, name / count / icon below.
export const CV_SYSTEM_DISHLIST_RGB = {
  saved: "242,212,109",
  all_dishes: "43,211,107",
  uploaded: "242,162,58",
  to_try: "56,189,248",
};

export function claudeDishlistTileStyle({ dishlist, isTagDishlist, neonDishlistStyle, darkMode }) {
  const rgb = CV_SYSTEM_DISHLIST_RGB[dishlist.id];
  return {
    borderRadius: 24,
    padding: 10,
    ...(isTagDishlist
      ? {}
      : rgb && neonDishlistStyle
        ? { ...neonDishlistStyle, border: `1px solid rgba(${rgb},0.34)` }
        : { background: darkMode ? "#151518" : "#fff", border: `1px solid ${darkMode ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)"}` }),
  };
}

// Same pre-fetch + pre-decode the original dishlist preview grid does, so tiles paint instantly.
const mosaicImageCache = new Map();
function warmMosaicImages(urls = []) {
  if (typeof window === "undefined") return;
  urls.filter(Boolean).forEach((url) => {
    if (url === DEFAULT_DISH_IMAGE || mosaicImageCache.has(url)) return;
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    mosaicImageCache.set(url, image);
    if (typeof image.decode === "function") image.decode().catch(() => {});
  });
}

export function ClaudeDishlistMosaic({ dishlist, preview = [], darkMode = true, t = (value) => value }) {
  const cover = dishlist?.coverThumbURL || dishlist?.coverCardURL || dishlist?.coverURL || "";
  const warmUrls = [cover, ...preview.slice(0, 3).filter((dish) => dish && hasDishMedia(dish)).map((dish) => getDishImageUrl(dish, "thumb"))].filter(Boolean);
  const warmKey = warmUrls.join("|");
  useEffect(() => {
    warmMosaicImages(warmKey.split("|"));
  }, [warmKey]);
  const emptyBg = darkMode ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)";
  const cell = (dish, key, style) => {
    if (!dish) return <div key={key} style={{ borderRadius: 10, background: emptyBg, ...style }} />;
    const isRestaurant = String(dish?.dishMode || "").toLowerCase() === "restaurant";
    const accent = isRestaurant ? "#E64646" : "#E4B43F";
    if (!hasDishMedia(dish)) {
      return (
        <div key={key} style={{ borderRadius: 10, background: "#000", border: `1.5px solid ${accent}`, display: "flex", alignItems: "flex-end", padding: 6, overflow: "hidden", ...style }}>
          <span style={{ fontSize: 10, fontWeight: 750, color: "#fff", lineHeight: 1.15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{dish.name || t("Untitled dish")}</span>
        </div>
      );
    }
    return (
      <img
        key={key}
        src={getDishImageUrl(dish, "thumb")}
        alt={dish.name || dishlist.name}
        loading="eager"
        fetchPriority="high"
        decoding="async"
        className="no-accent-border"
        style={{ width: "100%", height: "100%", minHeight: 0, objectFit: "cover", borderRadius: 10, display: "block", ...style }}
        onError={(event) => {
          event.currentTarget.src = DEFAULT_DISH_IMAGE;
        }}
      />
    );
  };
  if (cover) {
    return (
      <div style={{ height: 124, borderRadius: 15, overflow: "hidden" }}>
        <img src={cover} alt={dishlist.name || t("Dishlist cover")} loading="eager" fetchPriority="high" decoding="async" className="no-accent-border" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
      </div>
    );
  }
  const items = [preview[0] || null, preview[1] || null, preview[2] || null];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gridTemplateRows: "1fr 1fr", gap: 4, height: 124 }}>
      {cell(items[0], "a", { gridRow: "1 / 3", borderRadius: 15 })}
      {cell(items[1], "b")}
      {cell(items[2], "c")}
    </div>
  );
}

export function ClaudeDishlistTileBody({ dishlist, preview, darkMode, t = (v) => v, name, isMap, isTagDishlist, icon, mapIcon, badgeCount = 0, countReady = true }) {
  const rgb = CV_SYSTEM_DISHLIST_RGB[dishlist.id];
  const decor = isTagDishlist ? TAG_DECOR[String(dishlist?.tag || "").toLowerCase()] || {} : null;
  const TagIcon = decor?.icon;
  const textColor = darkMode || rgb ? "#fff" : "#141210";
  const subColor = rgb ? `rgba(${rgb},0.85)` : darkMode ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.5)";
  return (
    <div style={{ position: "relative", zIndex: 2 }}>
      {isTagDishlist ? (
        <div style={{ height: 124, display: "grid", placeItems: "center" }}>
          {TagIcon ? <TagIcon className={`h-[4.4rem] w-[4.4rem] ${decor.iconClass || ""}`} strokeWidth={2.05} /> : null}
        </div>
      ) : isMap ? (
        <div style={{ position: "relative", height: 124, borderRadius: 15, overflow: "hidden", background: darkMode ? "#0C1711" : "#EAF6E9", display: "grid", placeItems: "center" }}>
          <div style={{ position: "absolute", inset: 0, opacity: 0.7, backgroundImage: "linear-gradient(90deg, rgba(255,255,255,.08) 1px, transparent 1px), linear-gradient(rgba(255,255,255,.08) 1px, transparent 1px)", backgroundSize: "24px 24px" }} />
          <span style={{ position: "relative" }}>{mapIcon}</span>
        </div>
      ) : (
        <ClaudeDishlistMosaic dishlist={dishlist} preview={preview} darkMode={darkMode} t={t} />
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 9, padding: "0 2px" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 750, letterSpacing: "-0.02em", color: textColor, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</div>
          {countReady ? (
            <div style={{ fontSize: 12, color: subColor, marginTop: 1 }}>{Number(dishlist.count || 0)} {t("dishes")}</div>
          ) : (
            <div style={{ height: 10, width: 48, marginTop: 4, borderRadius: 99, background: "rgba(255,255,255,0.12)" }} />
          )}
        </div>
        {!isTagDishlist && !isMap ? (
          <span style={{ position: "relative", width: 30, height: 30, borderRadius: 999, flex: "none", display: "grid", placeItems: "center", background: rgb ? `rgba(${rgb},0.22)` : darkMode ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)" }}>
            {icon}
            {badgeCount > 0 ? (
              <span style={{ position: "absolute", top: -5, right: -5, minWidth: 17, height: 17, padding: "0 4px", borderRadius: 999, background: "#E64646", color: "#fff", fontSize: 10, fontWeight: 800, display: "grid", placeItems: "center", lineHeight: 1 }}>
                {badgeCount > 99 ? "99+" : badgeCount}
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
    </div>
  );
}


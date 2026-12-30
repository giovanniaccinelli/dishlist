"use client";

import { useEffect, useState } from "react";

import { ChevronDown, ChevronRight, ListChecks, MapPin, NotebookText, Plus, Trophy, Upload } from "lucide-react";
import { getDishImageUrl, isDishVideo } from "../app/lib/dishImage";
import { hasDishMedia } from "../app/lib/dishContent";
import { TAG_DECOR } from "../app/lib/tagDecor";
import { getTagForDishlistId } from "../app/lib/tagDishlists";
import MapPreview from "./MapPreview";

// "Profilo v3" (Settings): the classic profile, same lists, same order, same actions
// (tap opens a list, long press enters "manage dishlists", pending badge on Tutti, map,
// create, load more). Only the look changes: an editorial header, a real map card, and
// every list shown through its own food photos instead of boxed mosaics and big icons.

const SYSTEM = {
  saved: { color: "#F2D46D", Icon: Trophy },
  all_dishes: { color: "#2BD36B", Icon: ListChecks },
  uploaded: { color: "#F2A23A", Icon: Upload },
  to_try: { color: "#38BDF8", Icon: NotebookText },
};
const CORE_IDS = ["saved", "all_dishes", "uploaded", "to_try"];

function hexFromClass(cls = "") {
  const match = String(cls).match(/#([0-9a-fA-F]{6})/);
  return match ? `#${match[1]}` : "";
}

function listDecor(dishlist) {
  if (SYSTEM[dishlist?.id]) return { color: SYSTEM[dishlist.id].color, Icon: SYSTEM[dishlist.id].Icon, custom: false };
  if (dishlist?.type === "tag_system" || String(dishlist?.id || "").startsWith("tag:")) {
    const tag = String(dishlist?.tag || getTagForDishlistId(dishlist?.id) || "").toLowerCase();
    const decor = TAG_DECOR[tag] || {};
    return { color: hexFromClass(decor.iconClass) || "#2BD36B", Icon: decor.icon || null, iconClass: decor.iconClass || "", custom: true };
  }
  return { color: "#a78bfa", Icon: null, custom: false };
}

// Sharp image -> small thumbnail of the same dish. Tiles show the thumbnail at once (the
// profile pre-loads every thumbnail) and swap to the sharp one when it has loaded.
const THUMB_FOR = new Map();
// Sharp images already loaded in this session: shown straight away when tiles remount.
const LOADED_SHARP = new Set();

function dishPhoto(dish) {
  if (!dish || !hasDishMedia(dish)) return "";
  const url = getDishImageUrl(dish, isDishVideo(dish) ? "thumb" : "card");
  if (!url || /\.(mp4|mov|webm)(\?|$)/i.test(url) || /default/i.test(url)) return "";
  const thumb = getDishImageUrl(dish, "thumb");
  if (thumb && thumb !== url && !/\.(mp4|mov|webm)(\?|$)/i.test(thumb) && !/default/i.test(thumb)) THUMB_FOR.set(url, thumb);
  return url;
}

// Photos for one tile. Lists overlap a lot (the same dish is in Tutti, Fit, Facile...), so
// photos already shown by an earlier tile are skipped when the list has others to offer.
export function pickPhotos(dishlist, preview, max, used) {
  const cover = dishlist?.coverCardURL || dishlist?.coverURL || dishlist?.coverThumbURL || "";
  const candidates = [];
  if (cover) candidates.push(cover);
  [...(preview || []), ...(Array.isArray(dishlist?.dishes) ? dishlist.dishes.slice(0, 40) : [])].forEach((dish) => {
    const url = dishPhoto(dish);
    if (url && !candidates.includes(url)) candidates.push(url);
  });
  const fresh = candidates.filter((url) => !used.has(url));
  const picked = [...fresh, ...candidates.filter((url) => used.has(url))].slice(0, max);
  picked.forEach((url) => used.add(url));
  return picked;
}

function Img({ src, style }) {
  const thumb = THUMB_FOR.get(src) || "";
  const [sharpReady, setSharpReady] = useState(() => !thumb || LOADED_SHARP.has(src));
  useEffect(() => {
    if (!thumb || LOADED_SHARP.has(src)) {
      setSharpReady(true);
      return undefined;
    }
    setSharpReady(false);
    let cancelled = false;
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      LOADED_SHARP.add(src);
      if (!cancelled) setSharpReady(true);
    };
    image.src = src;
    return () => {
      cancelled = true;
    };
  }, [src, thumb]);
  const imgStyle = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", ...style };
  return (
    <>
      {thumb && !sharpReady ? <img src={thumb} alt="" decoding="async" draggable={false} style={imgStyle} /> : null}
      {sharpReady ? <img src={src} alt="" decoding="async" draggable={false} style={imgStyle} /> : null}
    </>
  );
}

function IconBadge({ decor, size = 32 }) {
  const { Icon, color } = decor;
  if (!Icon) return null;
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: 999,
        display: "grid",
        placeItems: "center",
        background: "rgba(10,10,12,0.66)",
        border: `1.5px solid ${color}aa`,
        boxShadow: `0 4px 12px rgba(0,0,0,0.35), 0 0 12px ${color}33`,
        backdropFilter: "blur(10px)",
        WebkitBackdropFilter: "blur(10px)",
        color,
        flex: "none",
      }}
    >
      <Icon className={`h-[17px] w-[17px] ${decor.iconClass || ""}`} strokeWidth={2.4} style={{ color }} />
    </span>
  );
}

export function ListTile({ dishlist, urls, name, countLabel, countReady, badgeCount, variant, pressHandlers, onOpen, aspect }) {
  const decor = listDecor(dishlist);
  const isMap = dishlist?.type === "map";
  const tall = variant === "core";
  const { onPointerDown, onPointerUp, onPointerCancel, onPointerLeave, shouldSkipClick } = pressHandlers;
  return (
    <button
      type="button"
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerLeave={onPointerLeave}
      onClick={() => {
        if (shouldSkipClick()) return;
        onOpen();
      }}
      onContextMenu={(event) => event.preventDefault()}
      className="no-accent-border"
      style={{
        position: "relative",
        display: "block",
        width: "100%",
        aspectRatio: aspect || (tall ? "4 / 5" : "1 / 1"),
        borderRadius: 22,
        overflow: "hidden",
        padding: 0,
        border: 0,
        textAlign: "left",
        color: "#fff",
        background: urls.length
          ? "#111114"
          : `radial-gradient(120% 90% at 85% 10%, ${decor.color}40 0%, ${decor.color}14 45%, transparent 75%), #141417`,
        boxShadow: `inset 0 0 0 1px rgba(255,255,255,0.07), 0 14px 30px rgba(0,0,0,0.35)`,
        WebkitTouchCallout: "none",
        userSelect: "none",
      }}
    >
      {isMap ? (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "radial-gradient(circle at 50% 40%, rgba(230,70,70,0.25), transparent 65%), #121214" }}>
          <MapPin size={44} strokeWidth={2} color="#e64646" />
        </div>
      ) : urls.length >= 3 ? (
        <div style={{ position: "absolute", inset: 0, display: "grid", gridTemplateColumns: "1.55fr 1fr", gridTemplateRows: "1fr 1fr", gap: 2 }}>
          <div style={{ position: "relative", gridRow: "1 / span 2" }}><Img src={urls[0]} /></div>
          <div style={{ position: "relative" }}><Img src={urls[1]} /></div>
          <div style={{ position: "relative" }}><Img src={urls[2]} /></div>
        </div>
      ) : urls.length === 2 ? (
        <div style={{ position: "absolute", inset: 0, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
          <div style={{ position: "relative" }}><Img src={urls[0]} /></div>
          <div style={{ position: "relative" }}><Img src={urls[1]} /></div>
        </div>
      ) : urls.length ? (
        <Img src={urls[0]} />
      ) : decor.Icon ? (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", paddingBottom: 26 }}>
          <decor.Icon className={`h-14 w-14 ${decor.iconClass || ""}`} strokeWidth={2} style={{ color: decor.color }} />
        </div>
      ) : null}

      {urls.length ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(to top, rgba(0,0,0,0.86) 0%, rgba(0,0,0,0.38) 34%, rgba(0,0,0,0) 58%)",
          }}
        />
      ) : null}

      {urls.length || !decor.Icon ? (
        <div style={{ position: "absolute", top: 10, left: 10 }}>
          <IconBadge decor={decor} />
        </div>
      ) : null}

      <div style={{ position: "absolute", left: 12, right: 12, bottom: 11 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
          <div
            style={{
              minWidth: 0,
              fontSize: 17,
              fontWeight: 800,
              letterSpacing: "-0.02em",
              lineHeight: 1.15,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              textShadow: "0 1px 8px rgba(0,0,0,0.45)",
            }}
          >
            {name}
          </div>
          {/* Dishes still to sort (Tutti): a count right next to the list name. */}
          {badgeCount > 0 ? (
            <span
              style={{
                flex: "none",
                minWidth: 21,
                height: 21,
                padding: "0 6px",
                borderRadius: 999,
                display: "grid",
                placeItems: "center",
                background: "#e64646",
                color: "#fff",
                fontSize: 11.5,
                fontWeight: 850,
                boxShadow: "0 4px 12px rgba(230,70,70,0.55)",
              }}
            >
              {badgeCount > 99 ? "99+" : badgeCount}
            </span>
          ) : null}
        </div>
        {countReady ? (
          <div style={{ marginTop: 3, display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 650, color: "rgba(255,255,255,0.72)" }}>
            <span style={{ width: 6, height: 6, borderRadius: 999, background: decor.color, flex: "none" }} />
            {countLabel}
          </div>
        ) : (
          <div style={{ marginTop: 6, width: 52, height: 10, borderRadius: 999, background: "rgba(255,255,255,0.14)" }} />
        )}
      </div>
    </button>
  );
}

function SectionTitle({ children, right }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", margin: "26px 4px 12px" }}>
      <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: "-0.03em", color: "#f5f5f7" }}>{children}</div>
      {right ? <div style={{ fontSize: 13, fontWeight: 650, color: "rgba(245,245,247,0.45)" }}>{right}</div> : null}
    </div>
  );
}

export default function ProfileV3({
  t,
  language,
  displayName,
  photoURL,
  avatarTone,
  bio,
  hasStories,
  counts,
  dishlists,
  getPreview,
  getDisplayName,
  countReady,
  pendingCount,
  restaurantGroups,
  hasMore,
  onLoadMore,
  onOpenStories,
  onAddStory,
  onOpenConnections,
  onSelectDishlist,
  onOpenPending,
  onOpenMap,
  onCreateDishlist,
  onLongPressStart,
  onLongPressClear,
  longPressTriggeredRef,
}) {
  const it = language === "it";
  const core = dishlists.filter((dishlist) => CORE_IDS.includes(dishlist.id));
  const rest = dishlists.filter((dishlist) => !CORE_IDS.includes(dishlist.id));
  const places = Array.isArray(restaurantGroups) ? restaurantGroups.length : 0;

  const pressHandlers = {
    onPointerDown: () => onLongPressStart?.(),
    onPointerUp: () => onLongPressClear?.(),
    onPointerCancel: () => onLongPressClear?.(),
    onPointerLeave: () => onLongPressClear?.(),
    shouldSkipClick: () => {
      if (longPressTriggeredRef?.current) {
        longPressTriggeredRef.current = false;
        return true;
      }
      return false;
    },
  };

  const open = (dishlist) => {
    if (dishlist.id === "all_dishes" && pendingCount > 0) {
      onOpenPending?.();
      return;
    }
    if (dishlist.type === "map") {
      onOpenMap?.();
      return;
    }
    onSelectDishlist?.(dishlist.id);
  };

  const usedPhotos = new Set();
  const renderTile = (dishlist, variant) => (
    <ListTile
      key={dishlist.id}
      dishlist={dishlist}
      urls={dishlist.type === "map" ? [] : pickPhotos(dishlist, getPreview(dishlist), 3, usedPhotos)}
      name={getDisplayName(dishlist)}
      countLabel={`${Number(dishlist.count || 0)} ${t("dishes")}`}
      countReady={countReady || Number(dishlist.count || 0) > 0}
      badgeCount={dishlist.id === "all_dishes" ? pendingCount : 0}
      variant={variant}
      pressHandlers={pressHandlers}
      onOpen={() => open(dishlist)}
    />
  );

  const stats = [
    { key: "uploaded", value: counts?.uploaded, label: t("Uploaded"), onClick: () => onSelectDishlist?.("uploaded") },
    { key: "followers", value: counts?.followers, label: t("Followers"), onClick: () => onOpenConnections?.("followers") },
    { key: "following", value: counts?.following, label: t("Following"), onClick: () => onOpenConnections?.("following") },
  ];

  return (
    <div className="mx-auto w-full max-w-3xl" style={{ padding: "4px 14px 28px", color: "#f5f5f7" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "6px 2px 0" }}>
        <div style={{ position: "relative", flex: "none" }}>
          <button
            type="button"
            onClick={() => (hasStories ? onOpenStories?.() : onAddStory?.())}
            className="no-accent-border"
            aria-label="Open your stories"
            style={{
              width: 88,
              height: 88,
              borderRadius: 999,
              padding: 3,
              border: 0,
              background: hasStories ? "conic-gradient(from 200deg, #2bd36b, #b6f36b, #2bd36b, #19a7a0, #2bd36b)" : "rgba(255,255,255,0.14)",
            }}
          >
            <span style={{ display: "block", width: "100%", height: "100%", borderRadius: 999, padding: 3, background: "#0a0a0b" }}>
              <span
                style={{
                  position: "relative",
                  display: "grid",
                  placeItems: "center",
                  width: "100%",
                  height: "100%",
                  borderRadius: 999,
                  overflow: "hidden",
                  background: avatarTone?.bg || "#222",
                  color: avatarTone?.text || "#fff",
                  fontSize: 30,
                  fontWeight: 800,
                }}
              >
                {photoURL ? (
                  <img src={photoURL} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "center" }} />
                ) : (
                  (displayName?.[0] || "U").toUpperCase()
                )}
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={onAddStory}
            className="no-accent-border"
            aria-label="Add story"
            style={{
              position: "absolute",
              right: 1,
              bottom: 1,
              width: 24,
              height: 24,
              borderRadius: 999,
              display: "grid",
              placeItems: "center",
              background: "#2bd36b",
              color: "#06210f",
              border: "2.5px solid #0a0a0b",
              padding: 0,
            }}
          >
            <Plus size={13} strokeWidth={3.4} />
          </button>
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800, letterSpacing: "-0.035em", lineHeight: 1.05, overflowWrap: "anywhere" }}>{displayName}</h1>
          {bio ? (
            <p style={{ margin: "7px 0 0", fontSize: 14, lineHeight: 1.4, color: "rgba(245,245,247,0.62)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", whiteSpace: "pre-wrap" }}>
              {bio}
            </p>
          ) : null}
        </div>
      </div>

      <div
        style={{
          marginTop: 18,
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          borderRadius: 18,
          background: "#141417",
          boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.07)",
          overflow: "hidden",
        }}
      >
        {stats.map((stat, index) => (
          <button
            key={stat.key}
            type="button"
            onClick={stat.onClick}
            className="no-accent-border"
            style={{
              padding: "13px 6px 12px",
              background: "transparent",
              border: 0,
              borderLeft: index ? "1px solid rgba(255,255,255,0.07)" : 0,
              color: "#f5f5f7",
              textAlign: "center",
            }}
          >
            <div data-no-translate="true" style={{ fontSize: 20, fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1 }}>{Math.max(0, Number(stat.value) || 0)}</div>
            <div style={{ marginTop: 5, fontSize: 12, fontWeight: 600, color: "rgba(245,245,247,0.5)" }}>{stat.label}</div>
          </button>
        ))}
      </div>

      {/* Map */}
      <button
        type="button"
        onClick={onOpenMap}
        className="no-accent-border"
        aria-label="Open map"
        style={{
          position: "relative",
          display: "block",
          width: "100%",
          height: 132,
          marginTop: 14,
          borderRadius: 22,
          overflow: "hidden",
          padding: 0,
          border: 0,
          textAlign: "left",
          background: "#121214",
          boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.07), 0 14px 30px rgba(0,0,0,0.35)",
        }}
      >
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
          <MapPreview groups={restaurantGroups} />
        </div>
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.25) 50%, rgba(0,0,0,0) 75%)", pointerEvents: "none" }} />
        <div style={{ position: "absolute", left: 12, right: 12, bottom: 11, display: "flex", alignItems: "center", gap: 10, color: "#fff" }}>
          <span style={{ width: 32, height: 32, borderRadius: 999, display: "grid", placeItems: "center", background: "#e64646", boxShadow: "0 4px 14px rgba(230,70,70,0.5)", flex: "none" }}>
            <MapPin size={16} strokeWidth={2.6} color="#fff" />
          </span>
          <div style={{ minWidth: 0, flex: 1, display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ fontSize: 15.5, fontWeight: 800, letterSpacing: "-0.02em" }}>{t("Restaurant map")}</div>
            <span data-no-translate="true" style={{ minWidth: 24, height: 22, padding: "0 7px", borderRadius: 999, display: "grid", placeItems: "center", background: "rgba(255,255,255,0.16)", fontSize: 12.5, fontWeight: 800 }}>{places}</span>
          </div>
          <ChevronRight size={19} strokeWidth={2.6} color="rgba(255,255,255,0.7)" />
        </div>
      </button>

      {/* Core lists */}
      <SectionTitle>{it ? "Le tue liste" : "Your lists"}</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
        {core.map((dishlist) => renderTile(dishlist, "core"))}
      </div>

      {rest.length ? (
        <>
          <SectionTitle right={`${rest.length}`}>{it ? "Per categoria" : "By category"}</SectionTitle>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
            {rest.map((dishlist) => renderTile(dishlist, "rest"))}
          </div>
        </>
      ) : null}

      <button
        type="button"
        onClick={onCreateDishlist}
        className="no-accent-border"
        style={{
          marginTop: 12,
          width: "100%",
          height: 54,
          borderRadius: 18,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 9,
          background: "rgba(43,211,107,0.07)",
          border: "1.5px dashed rgba(43,211,107,0.45)",
          color: "#5fe08f",
          fontSize: 14.5,
          fontWeight: 750,
        }}
      >
        <span style={{ width: 26, height: 26, borderRadius: 999, display: "grid", placeItems: "center", background: "#2bd36b", color: "#06210f" }}>
          <Plus size={16} strokeWidth={3} />
        </span>
        {t("Create dishlist")}
      </button>

      {hasMore ? (
        <div style={{ marginTop: 16, display: "flex", justifyContent: "center" }}>
          <button
            type="button"
            onClick={onLoadMore}
            className="no-accent-border"
            style={{
              height: 42,
              padding: "0 18px",
              borderRadius: 999,
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              background: "#141417",
              border: "1px solid rgba(255,255,255,0.1)",
              color: "rgba(245,245,247,0.8)",
              fontSize: 13.5,
              fontWeight: 700,
            }}
          >
            <ChevronDown size={15} strokeWidth={2.4} />
            {t("Load more")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

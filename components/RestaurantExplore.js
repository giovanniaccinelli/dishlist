"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, MapPin, Navigation, Search as SearchIcon, Users, X } from "lucide-react";
import { getFollowingForUser } from "../app/lib/firebaseHelpers";
import { DEFAULT_DISH_IMAGE, getDishImageUrl } from "../app/lib/dishImage";
import { hasDishMedia } from "../app/lib/dishContent";
import { getRestaurantDishGroups, getRestaurantDistanceMeters } from "../app/lib/restaurants";
import { TAG_OPTIONS } from "../app/lib/tags";
import { getRestaurantCategory, normalizeRestaurantCategoryId } from "../app/lib/restaurantCategories";
import { trackEvent } from "../app/lib/analytics";
import { CircleButton, Divider, GroupedList, SectionHeader, modeAccent } from "./claude/kit";
import { getProfileTagWeights, scoreDishForProfile } from "../app/lib/foodProfile";

/* ---------------------------------------------------------------------------
   Explore in Restaurant mode. Same visual language as the normal Explore
   (SectionHeader rows with the tag icons, square tiles, medal list, "Vedi
   tutti" grid), but the unit is the RESTAURANT:

     place chips (Vicino a te · Ovunque · cities · Altre città)
     leaderboards for that place
     Ci sono stati i tuoi amici          (friends' dishes only)
     Ristoranti con i piatti più salvati (ranked by the single most-saved dish)
     one row per dish tag (>= 3 restaurants in the current place), biggest first
     Tutti i ristoranti                  (so nothing is unreachable)

   One layout for every place. Tiles open the restaurant page.
   --------------------------------------------------------------------------- */

const PLACE_SESSION_KEY = "dishlist:explore-place"; // kept for the session only; Ovunque on every new visit
const NEAR_RADIUS_TIERS_M = [10000, 25000, 50000, 100000];
const NEAR_TARGET = 8;
const NEAR_FALLBACK_COUNT = 8;
const NEAR_RANGE_OPTIONS_KM = [5, 10, 25, 50, 100, 250];
const NEAR_RANGE_STORAGE_KEY = "dishlist:explore-near-range"; // "auto" or km
const MIN_RESTAURANTS_PER_RESTAURANT_CATEGORY = 2;
const CITY_MERGE_RADIUS_M = 20000; // Milano Marittima -> Cervia, Santa Monica -> Los Angeles
const MIN_RESTAURANTS_PER_CATEGORY = 3;
const TOP_CITY_CHIPS = 8;
const ROW_LIMIT = 10; // "Vedi tutti" shows the rest
// Height a rail takes (header + tile + two text lines + faces + gap), used for the placeholder
// shown until the rail comes near the screen.
const RAIL_HEIGHT = 290; // measured on a mounted rail
const TILE = 168;

// Same city under different names (Google returns the local or the English one).
const CITY_ALIASES = {
  milan: "milano",
  venice: "venezia",
  rome: "roma",
  naples: "napoli",
  turin: "torino",
  florence: "firenze",
  genoa: "genova",
  lisbon: "lisboa",
  lisbona: "lisboa",
  barcellona: "barcelona",
  parigi: "paris",
  londra: "london",
  "new york city": "new york",
  nyc: "new york",
};

export function cityKey(value = "") {
  const base = String(value || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return CITY_ALIASES[base] || base;
}

const STREET_WORDS = /\b(st|street|rd|road|blvd|boulevard|ave|avenue|dr|drive|ln|lane|pkwy|parkway|hwy|highway|suite|ste|via|viale|piazza|corso|calle|rua|avenida|carrer|rue)\b\.?/i;

function cleanCityCandidate(value = "") {
  const text = String(value || "")
    .replace(/\b\d{4,6}(?:-\d{3})?\b/g, "")
    .replace(/\s+[A-Z]{2}$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!text || /\d/.test(text) || STREET_WORDS.test(text)) return "";
  if (text.length < 2 || text.length > 40) return "";
  return text;
}

// "Via dei Giubbonari, 21, 00186 Roma RM, Italia" -> Roma
// "401 Santa Monica Pier, Santa Monica, CA 90401, Stati Uniti" -> Santa Monica
export function parseCity(restaurant = {}) {
  const explicit = cleanCityCandidate(restaurant.city);
  if (explicit) return explicit;
  const parts = String(restaurant.address || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 2) return "";
  const body = parts.slice(0, -1);
  for (let index = body.length - 1; index >= 0; index -= 1) {
    const segment = body[index];
    const postcodeFirst = segment.match(/^\d{4,6}(?:-\d{3})?\s+(.+)$/);
    if (postcodeFirst) {
      const city = cleanCityCandidate(postcodeFirst[1]);
      if (city) return city;
    }
    if (/^[A-Z]{2}\s+\d{5}/.test(segment) && index > 0) {
      const city = cleanCityCandidate(body[index - 1]);
      if (city) return city;
    }
  }
  for (let index = body.length - 1; index >= 1; index -= 1) {
    const city = cleanCityCandidate(body[index]);
    if (city) return city;
  }
  return "";
}

function dishTime(dish) {
  const value = dish?.createdAt;
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.seconds === "number") return value.seconds * 1000;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function dishRating(dish) {
  const rating = Number(dish?.rating || 0);
  return Number.isFinite(rating) && rating > 0 ? Math.min(5, rating) : 0;
}

function dishOwnerId(dish) {
  return String(dish?.owner || dish?.ownerId || dish?.userId || dish?.uploadedBy || dish?.createdBy || "").trim();
}

function dishTags(dish) {
  return (Array.isArray(dish?.tags) ? dish.tags : []).map((tag) => String(tag || "").trim().toLowerCase()).filter(Boolean);
}

// Best dish to represent a restaurant: has a photo, then rating, saves, recency.
function pickDish(dishes = []) {
  const withMedia = dishes.filter((dish) => hasDishMedia(dish));
  const pool = withMedia.length ? withMedia : dishes;
  return (
    pool
      .slice()
      .sort((a, b) => dishRating(b) - dishRating(a) || Number(b?.saves || 0) - Number(a?.saves || 0) || dishTime(b) - dishTime(a))[0] || null
  );
}

// A restaurant's own category (chosen at upload): the most common one among its
// dishes, ties to the most recent. Never inferred from dish tags.
function restaurantCategoryOf(dishes = []) {
  const counts = new Map();
  dishes.forEach((dish) => {
    const id = normalizeRestaurantCategoryId(dish?.restaurantPrimaryCategory || dish?.restaurantCategory || "");
    if (!id) return;
    const entry = counts.get(id) || { id, count: 0, latest: 0 };
    entry.count += 1;
    entry.latest = Math.max(entry.latest, dishTime(dish));
    counts.set(id, entry);
  });
  const best = Array.from(counts.values()).sort((a, b) => b.count - a.count || b.latest - a.latest)[0];
  return best?.id || "";
}

function formatDistance(meters) {
  if (!Number.isFinite(meters)) return "";
  if (meters < 1000) return `${Math.max(50, Math.round(meters / 50) * 50)} m`;
  if (meters < 100000) return `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km`;
  return `${Math.round(meters / 1000).toLocaleString("it-IT")} km`;
}

function buildRestaurants(dishes = []) {
  const groups = getRestaurantDishGroups(dishes);
  const items = groups.map((group) => ({
    placeId: group.placeId,
    name: group.name,
    lat: group.lat,
    lng: group.lng,
    parsedCity: parseCity(group),
    country: group.country || "",
    dishes: group.dishes || [],
    users: group.users || [],
    latestAt: Math.max(0, ...(group.dishes || []).map(dishTime)),
    category: restaurantCategoryOf(group.dishes || []),
  }));

  // Group spellings of the same city, then merge cities that are next to each other.
  const byKey = new Map();
  items.forEach((item) => {
    if (!item.parsedCity) return;
    const key = cityKey(item.parsedCity);
    const entry = byKey.get(key) || { key, names: new Map(), items: [] };
    entry.items.push(item);
    entry.names.set(item.parsedCity, (entry.names.get(item.parsedCity) || 0) + 1);
    byKey.set(key, entry);
  });
  const cities = Array.from(byKey.values())
    .map((entry) => ({
      key: entry.key,
      name: Array.from(entry.names.entries()).sort((a, b) => b[1] - a[1])[0][0],
      items: entry.items,
      lat: entry.items.reduce((sum, item) => sum + item.lat, 0) / entry.items.length,
      lng: entry.items.reduce((sum, item) => sum + item.lng, 0) / entry.items.length,
    }))
    .sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name));

  const canonical = new Map();
  const kept = [];
  cities.forEach((city) => {
    const host = kept.find((candidate) => getRestaurantDistanceMeters(candidate, city) <= CITY_MERGE_RADIUS_M);
    if (host) canonical.set(city.key, host.name);
    else {
      kept.push(city);
      canonical.set(city.key, city.name);
    }
  });

  items.forEach((item) => {
    if (item.parsedCity) {
      item.city = canonical.get(cityKey(item.parsedCity)) || item.parsedCity;
      return;
    }
    let best = null;
    kept.forEach((city) => {
      const distance = getRestaurantDistanceMeters(city, item);
      if (distance <= CITY_MERGE_RADIUS_M && (!best || distance < best.distance)) best = { name: city.name, distance };
    });
    item.city = best?.name || item.country || "";
  });
  return items;
}

/* ----------------------------------- UI ---------------------------------- */

function Faces({ people = [], tk, max = 3 }) {
  if (!people.length) return null;
  const shown = people.slice(0, max);
  const first = String(people[0]?.name || "").trim().split(" ")[0];
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
      <span style={{ display: "inline-flex", flex: "none" }}>
        {shown.map((person, index) => (
          <span
            key={person.id || index}
            style={{ width: 16, height: 16, flex: "none", borderRadius: 999, marginLeft: index ? -5 : 0, boxShadow: `0 0 0 1.5px ${tk.bg || "#0a0a0b"}`, background: "#2a2a2f", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", lineHeight: 1, fontSize: 8.5, fontWeight: 800, color: "#f5f5f7" }}
          >
            {person.photoURL ? (
              <img src={person.photoURL} alt="" style={{ display: "block", width: 16, height: 16, borderRadius: 999, objectFit: "cover" }} />
            ) : (
              String(person.name || "?").charAt(0).toUpperCase()
            )}
          </span>
        ))}
      </span>
      <span style={{ fontSize: 12.5, color: tk.text3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        {first}
        {people.length > 1 ? ` +${people.length - 1}` : ""}
      </span>
    </span>
  );
}

function placeLabel(item, showDistance, hideCity = false) {
  const city = hideCity ? "" : item.restaurant.city || "";
  const distance = showDistance && Number.isFinite(item.restaurant.distance) ? formatDistance(item.restaurant.distance) : "";
  return [city, distance].filter(Boolean).join(" · ");
}

// The city is on every restaurant, as a pill on the photo.
function CityPill({ label, size = "md" }) {
  if (!label) return null;
  const small = size === "sm";
  return (
    <span
      style={{
        position: "absolute",
        left: small ? 6 : 8,
        bottom: small ? 6 : 8,
        maxWidth: "calc(100% - 16px)",
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: small ? "3px 7px" : "4px 9px",
        borderRadius: 999,
        background: "rgba(10,10,11,0.78)",
        color: "#fff",
        fontSize: small ? 11 : 12,
        fontWeight: 750,
        letterSpacing: "-0.01em",
        pointerEvents: "none",
      }}
    >
      <MapPin size={small ? 10 : 11} strokeWidth={2.6} color="#ff6b6b" style={{ flex: "none" }} />
      <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
    </span>
  );
}

// Same shape as Explore's dish tile: square photo, red border, stars, text under it.
const RestaurantTile = memo(function RestaurantTile({ item, tk, showDistance, hideCity, onOpen }) {
  const dish = item.dish;
  const hasMedia = dish && hasDishMedia(dish);
  const imageUrl = hasMedia ? getDishImageUrl(dish, "thumb") : "";
  const accent = modeAccent({ dishMode: "restaurant" });
  return (
    <div style={{ width: TILE, flex: "none", display: "flex", flexDirection: "column", gap: 8 }}>
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="no-accent-border"
        style={{ position: "relative", height: TILE, width: TILE, padding: 0, borderRadius: 22, overflow: "hidden", border: `1.5px solid ${accent.color}`, background: tk.surface2 }}
      >
        {dish ? <Stars dish={dish} /> : null}
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={dish?.name || item.restaurant.name}
            loading="lazy"
            decoding="async"
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            onError={(event) => {
              event.currentTarget.src = DEFAULT_DISH_IMAGE;
            }}
          />
        ) : (
          <span style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: `radial-gradient(circle at 50% 40%, ${accent.tint}, transparent 70%)`, color: accent.soft }}>
            <MapPin size={24} />
          </span>
        )}
        <CityPill label={placeLabel(item, showDistance, hideCity)} />
      </button>
      <div style={{ minWidth: 0, padding: "0 2px" }}>
        <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: "-0.01em", color: tk.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.restaurant.name}</div>
        <div style={{ marginTop: 2, fontSize: 12.5, color: tk.text3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.dish?.name || ""}</div>
        <div style={{ marginTop: 4 }}>
          <Faces people={item.people} tk={tk} />
        </div>
      </div>
    </div>
  );
});

// Stars on the photo. Same values as DishRatingBadge but with a text shadow instead of a CSS
// filter: a filter per tile is expensive to scroll on iPhone.
function Stars({ dish }) {
  const mediaRatings = (Array.isArray(dish?.mediaItems) ? dish.mediaItems : [])
    .map((entry) => Number(entry?.rating))
    .filter((value) => Number.isFinite(value) && value > 0);
  const raw = mediaRatings.length ? mediaRatings.reduce((sum, value) => sum + value, 0) / mediaRatings.length : Number(dish?.rating) || 0;
  const rating = Math.max(0, Math.min(5, Math.round(raw * 2) / 2));
  if (rating <= 0) return null;
  return (
    <span aria-label={`${rating} star rating`} style={{ position: "absolute", left: 10, top: 9, zIndex: 2, display: "flex", gap: 1, fontSize: 11, fontWeight: 700, lineHeight: 1, textShadow: "0 1px 3px rgba(0,0,0,0.9)", pointerEvents: "none" }}>
      {Array.from({ length: 5 }).map((_, index) => {
        const fill = Math.max(0, Math.min(1, rating - index));
        return (
          <span key={index} aria-hidden="true" style={{ position: "relative", display: "inline-block", color: "rgba(255,255,255,0.35)" }}>
            ★
            {fill > 0 ? <span style={{ position: "absolute", inset: 0, overflow: "hidden", width: `${fill * 100}%`, color: "#FFD166" }}>★</span> : null}
          </span>
        );
      })}
    </span>
  );
}

// Renders its rail only once it gets within ~1.5 screens of the viewport (then keeps it).
// With ~35 rails the page otherwise mounts 500+ images and 7k+ nodes up front.
function useNearViewport() {
  const ref = useRef(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near) return undefined;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return undefined;
    }
    // Explore scrolls inside its own container, not the window. With the window as root, rails
    // below the container's edge count as clipped, so observe against the container itself.
    let root = node.parentElement;
    while (root && root !== document.body) {
      const overflowY = window.getComputedStyle(root).overflowY;
      if (overflowY === "auto" || overflowY === "scroll") break;
      root = root.parentElement;
    }
    if (root === document.body) root = null;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { root, rootMargin: "1200px 0px 1200px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [near]);
  return [ref, near];
}

const RestaurantRail = memo(function RestaurantRail({ row, tk, showDistance, hideCity, onOpen, onExpand }) {
  const [ref, near] = useNearViewport();
  if (!near) return <section ref={ref} style={{ height: RAIL_HEIGHT, marginBottom: 28 }} aria-hidden="true" />;
  return (
    <section ref={ref} style={{ marginBottom: 28 }}>
      <SectionHeader tk={tk} title={row.title} icon={row.icon} action={row.items.length > 3 ? row.seeAllLabel : null} onAction={() => onExpand(row)} />
      <div
        className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ display: "flex", alignItems: "flex-start", gap: 12, overflowX: "auto", overflowY: "hidden", overscrollBehaviorX: "contain", WebkitOverflowScrolling: "touch", margin: "0 -16px", padding: "0 16px 6px 16px", scrollPaddingLeft: 16 }}
      >
        {row.items.slice(0, ROW_LIMIT).map((item) => (
          <RestaurantTile key={`${row.key}-${item.restaurant.placeId}`} item={item} tk={tk} showDistance={showDistance} hideCity={hideCity} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
});

// Same as Explore's "Più salvati" medal list.
function RestaurantRankedList({ row, tk, showDistance, hideCity, onOpen, onExpand }) {
  const medal = ["#ffcc4d", "#cfd5dd", "#d99566"];
  return (
    <section style={{ marginBottom: 28 }}>
      <SectionHeader tk={tk} title={row.title} icon={row.icon} action={row.items.length > 3 ? row.seeAllLabel : null} onAction={() => onExpand(row)} />
      <GroupedList tk={tk}>
        {row.items.slice(0, 3).map((item, index) => {
          const imageUrl = item.dish && hasDishMedia(item.dish) ? getDishImageUrl(item.dish, "thumb") : "";
          return (
            <div key={item.restaurant.placeId}>
              {index > 0 ? <Divider tk={tk} inset={98} /> : null}
              <button
                type="button"
                onClick={() => onOpen(item)}
                className="no-accent-border"
                style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", border: 0, background: "transparent", textAlign: "left", color: tk.text }}
              >
                <span style={{ width: 22, fontSize: 18, fontWeight: 800, color: medal[index], textAlign: "center", flex: "none" }}>{index + 1}</span>
                <span style={{ width: 52, height: 52, borderRadius: 14, overflow: "hidden", border: "1.5px solid #e64646", flex: "none", background: tk.surface2, position: "relative" }}>
                  {imageUrl ? <img src={imageUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : null}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 15, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.restaurant.name}</span>
                  {placeLabel(item, showDistance, hideCity) ? (
                    <span style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 2, fontSize: 12.5, fontWeight: 700, color: tk.text2, minWidth: 0 }}>
                      <MapPin size={11} strokeWidth={2.6} color="#ff6b6b" style={{ flex: "none" }} />
                      <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{placeLabel(item, showDistance, hideCity)}</span>
                    </span>
                  ) : null}
                  <span style={{ display: "block", fontSize: 12, color: tk.text3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.dish?.name || ""}</span>
                </span>
                <span style={{ fontSize: 13, fontWeight: 700, color: tk.text2, flex: "none", display: "flex", alignItems: "center", gap: 4 }}>
                  <Users size={13} strokeWidth={2.3} />
                  {Number(item.dish?.saves || 0)}
                </span>
              </button>
            </div>
          );
        })}
      </GroupedList>
    </section>
  );
}

// Same as Explore's expanded category: full-screen photo grid, first tile featured.
function ExpandedRestaurantRow({ row, tk, showDistance, hideCity, onOpen, onClose, lang }) {
  if (!row) return null;
  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto" style={{ background: tk.bg || "#0a0a0b" }}>
      <div className="min-h-screen px-4 pt-1 pb-24" style={{ color: tk.text }}>
        <div className="app-top-nav -mx-4 px-4" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              {row.icon}
              <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800, letterSpacing: "-0.04em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{row.title}</h1>
            </div>
            <div style={{ marginTop: 2, fontSize: 13, fontWeight: 650, color: tk.text3 }}>
              {row.items.length} {row.items.length === 1 ? (lang === "it" ? "ristorante" : "restaurant") : lang === "it" ? "ristoranti" : "restaurants"}
            </div>
          </div>
          <CircleButton tk={tk} label="Close" onClick={onClose}>
            <X size={18} />
          </CircleButton>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          {row.items.map((item, index) => {
            const featured = index === 0;
            const dish = item.dish;
            const imageUrl = dish && hasDishMedia(dish) ? getDishImageUrl(dish, "thumb") : "";
            return (
              <button
                key={`${row.key}-grid-${item.restaurant.placeId}`}
                type="button"
                onClick={() => onOpen(item)}
                className="no-accent-border"
                style={{
                  position: "relative",
                  gridColumn: featured ? "span 2" : undefined,
                  aspectRatio: featured ? "16 / 11" : "4 / 5",
                  borderRadius: featured ? 22 : 18,
                  overflow: "hidden",
                  border: "1px solid rgba(255,255,255,0.08)",
                  background: "#111114",
                  padding: 0,
                  textAlign: "left",
                }}
              >
                {dish ? <Stars dish={dish} /> : null}
                {imageUrl ? (
                  <img src={imageUrl} alt="" decoding="async" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                ) : (
                  <span style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "rgba(255,255,255,0.3)" }}>
                    <MapPin size={26} />
                  </span>
                )}
                <span aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "55%", pointerEvents: "none", background: "linear-gradient(to top, rgba(0,0,0,0.8) 0%, rgba(0,0,0,0.38) 50%, rgba(0,0,0,0) 100%)" }} />
                <span style={{ position: "absolute", left: featured ? 14 : 11, right: featured ? 14 : 11, bottom: featured ? 13 : 10, color: "#fff", display: "block" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: featured ? 21 : 15, fontWeight: 750, letterSpacing: featured ? "-0.025em" : "-0.015em", lineHeight: 1.15, textShadow: "0 1px 8px rgba(0,0,0,0.5)", minWidth: 0 }}>
                    <span style={{ flex: "none", width: 7, height: 7, borderRadius: 999, background: "#e64646", boxShadow: "0 0 8px #e64646" }} />
                    <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.restaurant.name}</span>
                  </span>
                  <span style={{ display: "block", marginTop: 4, fontSize: 11.5, fontWeight: 700, color: "rgba(255,255,255,0.8)", textShadow: "0 1px 6px rgba(0,0,0,0.5)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {[placeLabel(item, showDistance, hideCity), item.dish?.name].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// Places are tabs (text + red underline), so they read as a level below the Mix /
// Ristoranti / Ricette switch instead of another row of the same pills.
function PlaceChip({ tk, active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="no-accent-border"
      style={{
        position: "relative",
        height: 44,
        padding: "0 2px",
        flex: "none",
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: 16,
        fontWeight: active ? 800 : 650,
        letterSpacing: "-0.01em",
        whiteSpace: "nowrap",
        background: "transparent",
        border: 0,
        borderRadius: 0,
        color: active ? tk.text : tk.text3,
      }}
    >
      {children}
      <span style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, borderRadius: 3, background: active ? "#e64646" : "transparent" }} />
    </button>
  );
}

// Slim marker where the rows switch from restaurant categories to dish tags.
function DishTagsDivider({ tk, label }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "4px 0 18px" }}>
      <span style={{ flex: 1, height: 1, background: tk.hairline }} />
      <span style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: tk.text3 }}>{label}</span>
      <span style={{ flex: 1, height: 1, background: tk.hairline }} />
    </div>
  );
}

function CitySheet({ open, cities, tk, lang, onPick, onClose }) {
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);
  if (!open) return null;
  const term = cityKey(query);
  const visible = term ? cities.filter((city) => cityKey(city.name).includes(term)) : cities;
  return (
    <div className="fixed inset-0 z-[130] flex items-end justify-center" style={{ background: "rgba(0,0,0,0.6)", padding: "0 8px calc(env(safe-area-inset-bottom,0px) + 8px)" }} onClick={onClose}>
      <div
        className="no-accent-border w-full max-w-md"
        style={{ borderRadius: 26, background: tk.surface, border: `1px solid ${tk.hairlineStrong}`, color: tk.text, padding: "12px 14px 14px", maxHeight: "72dvh", display: "flex", flexDirection: "column" }}
        onClick={(event) => event.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <span style={{ fontSize: 20, fontWeight: 800, letterSpacing: "-0.02em" }}>{lang === "it" ? "Città" : "Cities"}</span>
          <CircleButton tk={tk} label="Close" onClick={onClose} size={36}>
            <X size={16} />
          </CircleButton>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, height: 44, padding: "0 12px", borderRadius: 14, background: tk.surface2, border: `1px solid ${tk.hairline}`, marginBottom: 6 }}>
          <SearchIcon size={16} color={tk.text3} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={lang === "it" ? "Cerca una città" : "Search a city"} style={{ flex: 1, minWidth: 0, background: "transparent", border: 0, outline: "none", color: tk.text, fontSize: 16 }} />
        </label>
        <div style={{ overflowY: "auto", minHeight: 0 }}>
          {visible.map((city) => (
            <button
              key={city.name}
              type="button"
              onClick={() => onPick(city.name)}
              className="no-accent-border"
              style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "13px 4px", border: 0, borderBottom: `1px solid ${tk.hairline}`, background: "transparent", color: tk.text, fontSize: 15.5, fontWeight: 650, textAlign: "left" }}
            >
              <span>{city.name}</span>
              <span style={{ fontSize: 12.5, color: tk.text3 }}>{city.count}</span>
            </button>
          ))}
          {!visible.length ? <div style={{ padding: "18px 4px", fontSize: 14, color: tk.text3 }}>{lang === "it" ? "Nessuna città trovata" : "No city found"}</div> : null}
        </div>
      </div>
    </div>
  );
}

/* --------------------------------- page ---------------------------------- */

export default function RestaurantExplore({
  dishes = [],
  leaderboardQuestions = [],
  appliedTags = [],
  user,
  location,
  tk: tkProp,
  language = "it",
  t = (value) => value,
  getRowIcon,
  renderLeaderboards,
  foodProfile = null,
}) {
  const router = useRouter();
  // The parent builds a new tokens object on every render; keep one stable copy so
  // memoized tiles don't re-render while scrolling.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tk = useMemo(() => tkProp, [tkProp?.bg, tkProp?.text, tkProp?.surface]);
  const lang = language === "en" ? "en" : "it";
  const seeAll = t("See all");
  const [followingIds, setFollowingIds] = useState(() => new Set());
  const [followingReady, setFollowingReady] = useState(false);
  const [place, setPlace] = useState("");
  const [nearRange, setNearRange] = useState("auto"); // "auto" or a number of km
  const [rangeOpen, setRangeOpen] = useState(false);
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(NEAR_RANGE_STORAGE_KEY);
      if (stored && stored !== "auto" && NEAR_RANGE_OPTIONS_KM.includes(Number(stored))) setNearRange(Number(stored));
    } catch {}
  }, []);
  const chooseNearRange = (value) => {
    setNearRange(value);
    setRangeOpen(false);
    try {
      window.localStorage.setItem(NEAR_RANGE_STORAGE_KEY, String(value));
    } catch {}
    trackEvent("explore_near_range", { range: String(value) });
  };
  const [citySheetOpen, setCitySheetOpen] = useState(false);
  const [expandedRow, setExpandedRow] = useState(null);
  const hasLocation = Number.isFinite(location?.lat) && Number.isFinite(location?.lng);

  useEffect(() => {
    if (!user?.uid) {
      setFollowingIds(new Set());
      setFollowingReady(true);
      return undefined;
    }
    let active = true;
    getFollowingForUser(user.uid)
      .then((ids) => {
        if (active) setFollowingIds(new Set((Array.isArray(ids) ? ids : []).map(String)));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setFollowingReady(true);
      });
    return () => {
      active = false;
    };
  }, [user?.uid]);

  // The header's tag filter: keep only dishes that have ALL selected tags.
  const filteredDishes = useMemo(() => {
    const required = (appliedTags || []).map((tag) => String(tag || "").trim().toLowerCase()).filter(Boolean);
    if (!required.length) return dishes;
    return dishes.filter((dish) => {
      const tags = dishTags(dish);
      return required.every((tag) => tags.includes(tag));
    });
  }, [dishes, appliedTags]);

  const restaurants = useMemo(() => buildRestaurants(filteredDishes), [filteredDishes]);
  const withDistance = useMemo(
    () =>
      restaurants.map((restaurant) => ({
        ...restaurant,
        distance: hasLocation ? getRestaurantDistanceMeters(location, restaurant) : Number.POSITIVE_INFINITY,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [restaurants, hasLocation, location?.lat, location?.lng]
  );

  const cities = useMemo(() => {
    const counts = new Map();
    withDistance.forEach((restaurant) => {
      if (restaurant.city) counts.set(restaurant.city, (counts.get(restaurant.city) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [withDistance]);

  // Ovunque by default on every new visit. The choice is kept for this session, so
  // coming back from a restaurant page lands on the same place.
  useEffect(() => {
    if (place) return;
    let stored = "";
    try {
      stored = window.sessionStorage.getItem(PLACE_SESSION_KEY) || "";
    } catch {}
    if (stored === "near" || (stored && stored !== "all" && cities.some((city) => city.name === stored))) setPlace(stored);
    else setPlace("all");
  }, [place, cities]);

  const effectivePlace = place === "near" ? (hasLocation ? "near" : "all") : place || "all";
  const showDistance = effectivePlace === "near";
  // On a city page the city is already chosen: don't repeat it on every restaurant.
  const hideCity = effectivePlace !== "near" && effectivePlace !== "all";

  const choosePlace = (value) => {
    setPlace(value);
    setCitySheetOpen(false);
    try {
      window.sessionStorage.setItem(PLACE_SESSION_KEY, value);
    } catch {}
    trackEvent("explore_restaurant_place", { place: value === "near" || value === "all" ? value : "city" });
  };

  // Vicino a te: the smallest radius (10/25/50/100 km) with at least 8 restaurants,
  // else whatever is within 100 km, else the 8 closest anywhere ("I più vicini a te").
  const nearArea = useMemo(() => {
    if (!hasLocation) return { items: [], radius: 0, fallback: false };
    const sorted = withDistance.slice().sort((a, b) => a.distance - b.distance);
    // A range picked by the user: exactly that radius (may be empty; the picker stays visible).
    if (nearRange !== "auto") {
      const radius = Number(nearRange) * 1000;
      return { items: sorted.filter((restaurant) => restaurant.distance <= radius), radius, fallback: false, manual: true };
    }
    for (const radius of NEAR_RADIUS_TIERS_M) {
      const items = sorted.filter((restaurant) => restaurant.distance <= radius);
      if (items.length >= NEAR_TARGET) return { items, radius, fallback: false };
    }
    const within = sorted.filter((restaurant) => restaurant.distance <= NEAR_RADIUS_TIERS_M[NEAR_RADIUS_TIERS_M.length - 1]);
    if (within.length) return { items: within, radius: NEAR_RADIUS_TIERS_M[NEAR_RADIUS_TIERS_M.length - 1], fallback: false };
    return { items: sorted.slice(0, NEAR_FALLBACK_COUNT), radius: 0, fallback: true };
  }, [withDistance, hasLocation, nearRange]);

  const inPlace = useMemo(() => {
    if (effectivePlace === "near") return nearArea.items;
    if (effectivePlace === "all") return withDistance;
    return withDistance.filter((restaurant) => restaurant.city === effectivePlace);
  }, [withDistance, effectivePlace, nearArea]);

  const isFriend = (personId) => personId && personId !== user?.uid && followingIds.has(String(personId));

  const rows = useMemo(() => {
    const byDistance = (a, b) => a.restaurant.distance - b.restaurant.distance;
    const output = [];

    // Per te: restaurants whose best dish fits the person's food profile (app/lib/foodProfile.js).
    if (foodProfile) {
      const weights = getProfileTagWeights(foodProfile);
      const items = inPlace
        .map((restaurant) => {
          const scored = restaurant.dishes
            .filter((dish) => dishOwnerId(dish) !== user?.uid)
            .map((dish) => ({ dish, score: scoreDishForProfile(dish, foodProfile, weights) }))
            .filter((entry) => Number.isFinite(entry.score) && entry.score > 0)
            .sort((a, b) => b.score - a.score)[0];
          return scored ? { restaurant, dish: scored.dish, people: restaurant.users, score: scored.score } : null;
        })
        .filter(Boolean)
        .sort((a, b) => b.score - a.score)
        .slice(0, 20);
      if (items.length >= 3) {
        output.push({
          key: "for-you",
          kind: "rail",
          title: lang === "it" ? "Per te" : "For you",
          icon: getRowIcon ? getRowIcon({ key: "for-you" }) : null,
          items,
        });
      }
    }

    // Ci sono stati i tuoi amici: only friends' dishes and faces.
    if (followingIds.size) {
      const items = inPlace
        .map((restaurant) => {
          const friendDishes = restaurant.dishes.filter((dish) => isFriend(dishOwnerId(dish)));
          if (!friendDishes.length) return null;
          const people = restaurant.users.filter((person) => isFriend(person.id));
          return { restaurant, dish: pickDish(friendDishes), people, sortTime: Math.max(0, ...friendDishes.map(dishTime)) };
        })
        .filter(Boolean)
        .sort((a, b) => (showDistance ? byDistance(a, b) : b.people.length - a.people.length || b.sortTime - a.sortTime));
      if (items.length) {
        output.push({
          key: "friends",
          kind: "rail",
          title: lang === "it" ? "Ci sono stati i tuoi amici" : "Your friends went here",
          icon: <Users size={20} strokeWidth={2.2} className="shrink-0 text-[#3fb5ff]" />,
          items,
        });
      }
    }

    // Ristoranti con i piatti più salvati: each restaurant ranked by its single most-saved dish.
    const savedItems = inPlace
      .map((restaurant) => {
        const top = restaurant.dishes
          .filter((dish) => Number(dish?.saves || 0) > 0)
          .sort((a, b) => Number(b.saves || 0) - Number(a.saves || 0) || dishTime(b) - dishTime(a))[0];
        return top ? { restaurant, dish: top, people: restaurant.users } : null;
      })
      .filter(Boolean)
      .sort((a, b) => Number(b.dish.saves || 0) - Number(a.dish.saves || 0) || (showDistance ? byDistance(a, b) : b.restaurant.latestAt - a.restaurant.latestAt));
    if (savedItems.length) {
      output.push({
        key: "most-saved",
        kind: "ranked",
        title: lang === "it" ? "Più salvati" : "Most saved",
        icon: getRowIcon ? getRowIcon({ key: "most-saved" }) : null,
        items: savedItems,
      });
    }

    // Ovunque: friends first, then the ranking. Every other page: ranking first.
    if (effectivePlace !== "all") {
      const friendsIndex = output.findIndex((row) => row.key === "friends");
      const rankedIndex = output.findIndex((row) => row.key === "most-saved");
      if (friendsIndex > -1 && rankedIndex > -1 && friendsIndex < rankedIndex) {
        const [friendsRow] = output.splice(friendsIndex, 1);
        output.splice(rankedIndex, 0, friendsRow);
      }
    }

    const listOrder = (a, b) =>
      showDistance ? byDistance(a, b) : (b.friendCount > 0) - (a.friendCount > 0) || b.sortTime - a.sortTime;

    // Tipi di locale: the restaurant's own category (>= 2 restaurants), biggest first.
    const categoryGroups = new Map();
    inPlace.forEach((restaurant) => {
      if (!restaurant.category) return;
      const list = categoryGroups.get(restaurant.category) || [];
      list.push(restaurant);
      categoryGroups.set(restaurant.category, list);
    });
    const categoryRows = Array.from(categoryGroups.entries())
      .filter(([, list]) => list.length >= MIN_RESTAURANTS_PER_RESTAURANT_CATEGORY)
      .map(([id, list]) => {
        const category = getRestaurantCategory(id);
        const Icon = category?.icon;
        return {
          key: `place-category-${id}`,
          kind: "rail",
          group: "locale",
          title: category?.label || id,
          icon: Icon ? (
            <span style={{ display: "inline-flex", color: category.fill }}>
              <Icon className="h-[1.35rem] w-[1.35rem]" />
            </span>
          ) : null,
          items: list
            .map((restaurant) => ({
              restaurant,
              dish: pickDish(restaurant.dishes),
              people: restaurant.users,
              friendCount: restaurant.dishes.filter((dish) => isFriend(dishOwnerId(dish))).length,
              sortTime: restaurant.latestAt,
            }))
            .sort(listOrder),
        };
      })
      .sort((a, b) => b.items.length - a.items.length || a.title.localeCompare(b.title));
    output.push(...categoryRows);

    // Tipi di piatto: one row per dish tag with >= 3 restaurants in this place, biggest first.
    const tagRows = TAG_OPTIONS.map((tag) => {
      const tagKey = String(tag).toLowerCase();
      const items = inPlace
        .map((restaurant) => {
          const tagged = restaurant.dishes.filter((dish) => dishTags(dish).includes(tagKey));
          if (!tagged.length) return null;
          const friendTagged = tagged.filter((dish) => isFriend(dishOwnerId(dish)));
          return {
            restaurant,
            dish: pickDish(tagged),
            people: restaurant.users,
            friendCount: friendTagged.length,
            sortTime: Math.max(0, ...tagged.map(dishTime)),
          };
        })
        .filter(Boolean)
        .sort((a, b) => (showDistance ? byDistance(a, b) : (b.friendCount > 0) - (a.friendCount > 0) || b.sortTime - a.sortTime));
      return {
        key: `tag-${tag}`,
        rawTag: tag,
        kind: "rail",
        title: String(tag)
          .split(" ")
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
          .join(" "),
        items,
      };
    })
      .filter((row) => row.items.length >= MIN_RESTAURANTS_PER_CATEGORY)
      .sort((a, b) => b.items.length - a.items.length)
      .map((row) => ({
        ...row,
        group: "piatto",
        title: (() => {
          const translated = t(row.rawTag);
          return String(translated || row.rawTag)
            .split(" ")
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join(" ");
        })(),
        icon: getRowIcon ? getRowIcon({ key: row.key, rawTag: row.rawTag }) : null,
      }));
    output.push(...tagRows);

    // Tutti i ristoranti: nothing unreachable.
    const allItems = inPlace
      .map((restaurant) => ({ restaurant, dish: pickDish(restaurant.dishes), people: restaurant.users }))
      .sort((a, b) => (showDistance ? byDistance(a, b) : b.restaurant.latestAt - a.restaurant.latestAt));
    if (allItems.length) {
      output.push({
        key: "all-restaurants",
        kind: "rail",
        title: lang === "it" ? "Tutti i ristoranti" : "All restaurants",
        icon: <MapPin size={20} strokeWidth={2.2} className="shrink-0 text-[#e64646]" />,
        items: allItems,
      });
    }
    return output.map((row) => ({ ...row, seeAllLabel: seeAll }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inPlace, followingIds, user?.uid, showDistance, effectivePlace, lang, getRowIcon, seeAll, foodProfile]);

  const placeLeaderboards = useMemo(() => {
    if (effectivePlace === "all" || effectivePlace === "near") return leaderboardQuestions;
    const key = cityKey(effectivePlace);
    return leaderboardQuestions.filter((question) => cityKey(`${question?.label || ""} ${question?.title || ""}`).split(" ").join(" ").includes(key));
  }, [leaderboardQuestions, effectivePlace]);

  const openRestaurant = useCallback(
    (item) => {
      trackEvent("explore_restaurant_opened", { place_id: item.restaurant.placeId });
      router.push(`/restaurant/${encodeURIComponent(item.restaurant.placeId)}`);
    },
    [router]
  );

  const topCities = cities.slice(0, TOP_CITY_CHIPS);
  const selectedCityOutsideTop = effectivePlace !== "all" && effectivePlace !== "near" && !topCities.some((city) => city.name === effectivePlace);

  return (
    <div>
      <div
        className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ display: "flex", gap: 22, overflowX: "auto", margin: "-6px -16px 20px", padding: "0 16px", borderBottom: `1px solid ${tk.hairline}` }}
      >
        <PlaceChip tk={tk} active={effectivePlace === "all"} onClick={() => choosePlace("all")}>
          {lang === "it" ? "Ovunque" : "Everywhere"}
        </PlaceChip>
        {hasLocation ? (
          <PlaceChip
            tk={tk}
            active={effectivePlace === "near"}
            onClick={() => {
              // First tap selects the page; tapping it again opens the range picker.
              if (effectivePlace === "near") setRangeOpen((open) => !open);
              else choosePlace("near");
            }}
          >
            <Navigation size={14} color={effectivePlace === "near" ? "#ff6b6b" : undefined} />
            {lang === "it" ? "Vicino a te" : "Near you"}
            {effectivePlace === "near" && nearArea.radius ? (
              <span style={{ fontSize: 12.5, fontWeight: 750, color: "#ff8a8a" }}>{Math.round(nearArea.radius / 1000)} km</span>
            ) : null}
            {effectivePlace === "near" ? (
              <ChevronRight size={14} style={{ transform: rangeOpen ? "rotate(-90deg)" : "rotate(90deg)", transition: "transform 160ms ease", opacity: 0.85 }} />
            ) : null}
          </PlaceChip>
        ) : null}
        {selectedCityOutsideTop ? (
          <PlaceChip tk={tk} active onClick={() => setCitySheetOpen(true)}>
            {effectivePlace}
          </PlaceChip>
        ) : null}
        {topCities.map((city) => (
          <PlaceChip key={city.name} tk={tk} active={effectivePlace === city.name} onClick={() => choosePlace(city.name)}>
            {city.name}
            <span style={{ fontSize: 12.5, fontWeight: 700, color: tk.text3, opacity: 0.8 }}>{city.count}</span>
          </PlaceChip>
        ))}
        {cities.length > topCities.length ? (
          <PlaceChip tk={tk} active={false} onClick={() => setCitySheetOpen(true)}>
            {lang === "it" ? "Altre città" : "More cities"}
            <ChevronRight size={14} />
          </PlaceChip>
        ) : null}
      </div>

      {effectivePlace === "near" && rangeOpen ? (
        <div style={{ margin: "-4px 0 18px", padding: 6, borderRadius: 18, background: tk.surface, border: `1px solid ${tk.hairlineStrong}`, display: "flex", gap: 4, overflowX: "auto" }} className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {["auto", ...NEAR_RANGE_OPTIONS_KM].map((value) => {
            const selected = nearRange === value;
            return (
              <button
                key={String(value)}
                type="button"
                onClick={() => chooseNearRange(value)}
                className="no-accent-border"
                style={{ flex: "none", height: 34, padding: "0 13px", borderRadius: 12, border: 0, fontSize: 13.5, fontWeight: selected ? 800 : 650, background: selected ? "#e64646" : "transparent", color: selected ? "#fff" : tk.text }}
              >
                {value === "auto" ? "Auto" : `${value} km`}
              </button>
            );
          })}
        </div>
      ) : null}

      {!followingReady ? (
        <div style={{ display: "flex", gap: 12, overflow: "hidden", margin: "0 -16px 28px", padding: "0 16px" }}>
          {[0, 1, 2].map((index) => (
            <span key={index} className="animate-pulse" style={{ width: TILE, height: TILE, flex: "none", borderRadius: 22, background: tk.surface2 }} />
          ))}
        </div>
      ) : inPlace.length ? (
        <>
          {placeLeaderboards.length && renderLeaderboards ? renderLeaderboards(placeLeaderboards) : null}
          {rows.map((row, index) => {
            const previousGroup = index > 0 ? rows[index - 1].group : "";
            const startsDishTags = row.group === "piatto" && previousGroup !== "piatto";
            return (
              <div key={row.key}>
                {startsDishTags ? <DishTagsDivider tk={tk} label={lang === "it" ? "Per piatto" : "By dish"} /> : null}
                {row.kind === "ranked" ? (
                  <RestaurantRankedList row={row} tk={tk} showDistance={showDistance} hideCity={hideCity} onOpen={openRestaurant} onExpand={setExpandedRow} />
                ) : (
                  <RestaurantRail row={row} tk={tk} showDistance={showDistance} hideCity={hideCity} onOpen={openRestaurant} onExpand={setExpandedRow} />
                )}
              </div>
            );
          })}
        </>
      ) : (
        <div style={{ padding: "8px 2px 28px", fontSize: 14.5, color: tk.text3 }}>
          {effectivePlace === "near" && nearArea.manual
            ? lang === "it"
              ? `Nessun ristorante entro ${nearRange} km. Tocca "Vicino a te" per allargare.`
              : `No restaurants within ${nearRange} km. Tap "Near you" to widen.`
            : lang === "it" ? "Nessun ristorante qui ancora" : "No restaurants here yet"}
        </div>
      )}

      <ExpandedRestaurantRow row={expandedRow} tk={tk} showDistance={showDistance} hideCity={hideCity} onOpen={openRestaurant} onClose={() => setExpandedRow(null)} lang={lang} />
      <CitySheet open={citySheetOpen} cities={cities} tk={tk} lang={lang} onPick={choosePlace} onClose={() => setCitySheetOpen(false)} />
    </div>
  );
}

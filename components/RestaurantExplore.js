"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, MapPin, Navigation, Search as SearchIcon, Users, X } from "lucide-react";
import { getFollowingForUser } from "../app/lib/firebaseHelpers";
import { DEFAULT_DISH_IMAGE, getDishImageUrl } from "../app/lib/dishImage";
import { hasDishMedia } from "../app/lib/dishContent";
import { getRestaurantDishGroups, getRestaurantDistanceMeters } from "../app/lib/restaurants";
import { TAG_OPTIONS } from "../app/lib/tags";
import { trackEvent } from "../app/lib/analytics";
import DishRatingBadge from "./DishRatingBadge";
import { CircleButton, Divider, GroupedList, SectionHeader, modeAccent } from "./claude/kit";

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

const PLACE_STORAGE_KEY = "dishlist:explore-place";
const CITY_MERGE_RADIUS_M = 20000; // Milano Marittima -> Cervia, Santa Monica -> Los Angeles
const MIN_RESTAURANTS_PER_CATEGORY = 3;
const TOP_CITY_CHIPS = 8;
const ROW_LIMIT = 20;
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
function parseCity(restaurant = {}) {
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
            style={{ width: 16, height: 16, borderRadius: 999, marginLeft: index ? -5 : 0, boxShadow: `0 0 0 1.5px ${tk.bg || "#0a0a0b"}`, background: "#2a2a2f", overflow: "hidden", display: "grid", placeItems: "center", fontSize: 8.5, fontWeight: 800, color: "#f5f5f7" }}
          >
            {person.photoURL ? (
              <img src={person.photoURL} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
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

function placeLine(item, showDistance) {
  const where = showDistance && Number.isFinite(item.restaurant.distance) ? formatDistance(item.restaurant.distance) : item.restaurant.city;
  return [item.dish?.name, where].filter(Boolean).join(" · ");
}

// Same shape as Explore's dish tile: square photo, red border, stars, text under it.
function RestaurantTile({ item, tk, showDistance, onOpen }) {
  const dish = item.dish;
  const hasMedia = dish && hasDishMedia(dish);
  const imageUrl = hasMedia ? getDishImageUrl(dish, "thumb") : "";
  const accent = modeAccent({ dishMode: "restaurant" });
  return (
    <div style={{ width: TILE, flex: "none", display: "flex", flexDirection: "column", gap: 8, scrollSnapAlign: "start" }}>
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="pressable-card no-accent-border"
        style={{ position: "relative", height: TILE, width: TILE, padding: 0, borderRadius: 22, overflow: "hidden", border: `1.5px solid ${accent.color}`, background: tk.surface2 }}
      >
        {dish ? <DishRatingBadge dish={{ ...dish, dishMode: "restaurant" }} className="left-2.5 top-2.5" /> : null}
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={dish?.name || item.restaurant.name}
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
      </button>
      <div style={{ minWidth: 0, padding: "0 2px" }}>
        <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: "-0.01em", color: tk.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.restaurant.name}</div>
        <div style={{ marginTop: 2, fontSize: 12.5, color: tk.text3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{placeLine(item, showDistance)}</div>
        <div style={{ marginTop: 4 }}>
          <Faces people={item.people} tk={tk} />
        </div>
      </div>
    </div>
  );
}

function RestaurantRail({ row, tk, showDistance, onOpen, onExpand }) {
  return (
    <section style={{ marginBottom: 28 }}>
      <SectionHeader tk={tk} title={row.title} icon={row.icon} action={row.items.length > 3 ? row.seeAllLabel : null} onAction={() => onExpand(row)} />
      <div
        className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ display: "flex", alignItems: "flex-start", gap: 12, overflowX: "auto", margin: "0 -16px", padding: "0 16px 6px 16px", scrollSnapType: "x mandatory", scrollPaddingLeft: 16 }}
      >
        {row.items.slice(0, ROW_LIMIT).map((item) => (
          <RestaurantTile key={`${row.key}-${item.restaurant.placeId}`} item={item} tk={tk} showDistance={showDistance} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
}

// Same as Explore's "Più salvati" medal list.
function RestaurantRankedList({ row, tk, showDistance, onOpen, onExpand }) {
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
                <span style={{ width: 52, height: 52, borderRadius: 14, overflow: "hidden", border: "1.5px solid #e64646", flex: "none", background: tk.surface2 }}>
                  {imageUrl ? <img src={imageUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : null}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 15, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.restaurant.name}</span>
                  <span style={{ display: "block", fontSize: 12.5, color: tk.text3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{placeLine(item, showDistance)}</span>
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
function ExpandedRestaurantRow({ row, tk, showDistance, onOpen, onClose, lang }) {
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
                className="pressable-card no-accent-border"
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
                {dish ? <DishRatingBadge dish={{ ...dish, dishMode: "restaurant" }} className="left-2.5 top-2.5" /> : null}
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
                    {placeLine(item, showDistance)}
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

function PlaceChip({ tk, active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="no-accent-border"
      style={{
        height: 36,
        padding: "0 14px",
        borderRadius: 999,
        flex: "none",
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: 13.5,
        fontWeight: active ? 700 : 650,
        whiteSpace: "nowrap",
        background: active ? tk.invertBg : "transparent",
        color: active ? tk.invertText : tk.text,
        border: active ? 0 : `1px solid ${tk.hairlineStrong}`,
      }}
    >
      {children}
    </button>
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
  tk,
  language = "it",
  t = (value) => value,
  getRowIcon,
  renderLeaderboards,
}) {
  const router = useRouter();
  const lang = language === "en" ? "en" : "it";
  const seeAll = t("See all");
  const [followingIds, setFollowingIds] = useState(() => new Set());
  const [place, setPlace] = useState("");
  const [citySheetOpen, setCitySheetOpen] = useState(false);
  const [expandedRow, setExpandedRow] = useState(null);
  const hasLocation = Number.isFinite(location?.lat) && Number.isFinite(location?.lng);

  useEffect(() => {
    if (!user?.uid) {
      setFollowingIds(new Set());
      return undefined;
    }
    let active = true;
    getFollowingForUser(user.uid)
      .then((ids) => {
        if (active) setFollowingIds(new Set((Array.isArray(ids) ? ids : []).map(String)));
      })
      .catch(() => {});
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

  // Default: remembered choice; else "Vicino a te" when location is already available; else Ovunque.
  useEffect(() => {
    if (place) return;
    let stored = "";
    try {
      stored = window.localStorage.getItem(PLACE_STORAGE_KEY) || "";
    } catch {}
    if (stored === "near" || stored === "all") setPlace(stored);
    else if (stored && cities.some((city) => city.name === stored)) setPlace(stored);
    else if (hasLocation) setPlace("near");
  }, [place, hasLocation, cities]);

  const effectivePlace = place === "near" ? (hasLocation ? "near" : "all") : place || (hasLocation ? "near" : "all");
  const showDistance = effectivePlace === "near";

  const choosePlace = (value) => {
    setPlace(value);
    setCitySheetOpen(false);
    try {
      window.localStorage.setItem(PLACE_STORAGE_KEY, value);
    } catch {}
    trackEvent("explore_restaurant_place", { place: value === "near" || value === "all" ? value : "city" });
  };

  const inPlace = useMemo(() => {
    if (effectivePlace === "near" || effectivePlace === "all") return withDistance;
    return withDistance.filter((restaurant) => restaurant.city === effectivePlace);
  }, [withDistance, effectivePlace]);

  const isFriend = (personId) => personId && personId !== user?.uid && followingIds.has(String(personId));

  const rows = useMemo(() => {
    const byDistance = (a, b) => a.restaurant.distance - b.restaurant.distance;
    const output = [];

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
        title: lang === "it" ? "Ristoranti con i piatti più salvati" : "Restaurants with the most saved dishes",
        icon: getRowIcon ? getRowIcon({ key: "most-saved" }) : null,
        items: savedItems,
      });
    }

    // One row per tag with >= 3 restaurants in this place, biggest first.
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
  }, [inPlace, followingIds, user?.uid, showDistance, lang, getRowIcon, t, seeAll]);

  const placeLeaderboards = useMemo(() => {
    if (effectivePlace === "all" || effectivePlace === "near") return leaderboardQuestions;
    const key = cityKey(effectivePlace);
    return leaderboardQuestions.filter((question) => cityKey(`${question?.label || ""} ${question?.title || ""}`).split(" ").join(" ").includes(key));
  }, [leaderboardQuestions, effectivePlace]);

  const openRestaurant = (item) => {
    trackEvent("explore_restaurant_opened", { place_id: item.restaurant.placeId });
    router.push(`/restaurant/${encodeURIComponent(item.restaurant.placeId)}`);
  };

  const topCities = cities.slice(0, TOP_CITY_CHIPS);
  const selectedCityOutsideTop = effectivePlace !== "all" && effectivePlace !== "near" && !topCities.some((city) => city.name === effectivePlace);

  return (
    <div>
      <div
        className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ display: "flex", gap: 8, overflowX: "auto", margin: "0 -16px 20px", padding: "0 16px 2px" }}
      >
        {hasLocation ? (
          <PlaceChip tk={tk} active={effectivePlace === "near"} onClick={() => choosePlace("near")}>
            <Navigation size={13} />
            {lang === "it" ? "Vicino a te" : "Near you"}
          </PlaceChip>
        ) : null}
        <PlaceChip tk={tk} active={effectivePlace === "all"} onClick={() => choosePlace("all")}>
          {lang === "it" ? "Ovunque" : "Everywhere"}
        </PlaceChip>
        {selectedCityOutsideTop ? (
          <PlaceChip tk={tk} active onClick={() => setCitySheetOpen(true)}>
            {effectivePlace}
          </PlaceChip>
        ) : null}
        {topCities.map((city) => (
          <PlaceChip key={city.name} tk={tk} active={effectivePlace === city.name} onClick={() => choosePlace(city.name)}>
            {city.name}
            <span style={{ opacity: 0.55, fontWeight: 600 }}>{city.count}</span>
          </PlaceChip>
        ))}
        {cities.length > topCities.length ? (
          <PlaceChip tk={tk} active={false} onClick={() => setCitySheetOpen(true)}>
            {lang === "it" ? "Altre città" : "More cities"}
            <ChevronRight size={14} />
          </PlaceChip>
        ) : null}
      </div>

      {inPlace.length ? (
        <>
          {placeLeaderboards.length && renderLeaderboards ? renderLeaderboards(placeLeaderboards) : null}
          {rows.map((row) =>
            row.kind === "ranked" ? (
              <RestaurantRankedList key={row.key} row={row} tk={tk} showDistance={showDistance} onOpen={openRestaurant} onExpand={setExpandedRow} />
            ) : (
              <RestaurantRail key={row.key} row={row} tk={tk} showDistance={showDistance} onOpen={openRestaurant} onExpand={setExpandedRow} />
            )
          )}
        </>
      ) : (
        <div style={{ padding: "8px 2px 28px", fontSize: 14.5, color: tk.text3 }}>{lang === "it" ? "Nessun ristorante qui ancora" : "No restaurants here yet"}</div>
      )}

      <ExpandedRestaurantRow row={expandedRow} tk={tk} showDistance={showDistance} onOpen={openRestaurant} onClose={() => setExpandedRow(null)} lang={lang} />
      <CitySheet open={citySheetOpen} cities={cities} tk={tk} lang={lang} onPick={choosePlace} onClose={() => setCitySheetOpen(false)} />
    </div>
  );
}

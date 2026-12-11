"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, MapPin, Navigation, Search as SearchIcon, Star, X } from "lucide-react";
import { getFollowingForUser } from "../app/lib/firebaseHelpers";
import { getDishImageUrl } from "../app/lib/dishImage";
import { hasDishMedia } from "../app/lib/dishContent";
import { getRestaurantDishGroups, getRestaurantDistanceMeters } from "../app/lib/restaurants";
import { trackEvent } from "../app/lib/analytics";

// Explore in Restaurant mode: the unit is the RESTAURANT, not the dish.
//   place row (Vicino a te · Ovunque · cities)  ->  leaderboards for that place
//   -> "Dove sono stati quelli che segui"  ->  "Ristoranti" (everything else)
// Every card opens the existing restaurant page (/restaurant/<placeId>).
// No rankings by saves or average rating: two people post most restaurants, so
// those would just reward volume. Cards show who went and their actual ratings.

const PLACE_STORAGE_KEY = "dishlist:explore-place";
const NEARBY_RADIUS_M = 30000; // "Vicino a te"
const CITY_MERGE_RADIUS_M = 20000; // Milano Marittima -> Cervia, Santa Monica -> Los Angeles
const TOP_CITY_CHIPS = 8;
const GRID_PAGE = 20;

const STREET_WORDS = /\b(st|street|rd|road|blvd|boulevard|ave|avenue|dr|drive|ln|lane|pkwy|parkway|hwy|highway|suite|ste|via|viale|piazza|corso|calle|rua|avenida|carrer|rue)\b\.?/i;

function cleanCityCandidate(value = "") {
  const text = String(value || "")
    .replace(/\b\d{4,6}(?:-\d{3})?\b/g, "") // postcodes
    .replace(/\s+[A-Z]{2}$/g, "") // trailing province/state code (MI, CA)
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!text || /\d/.test(text) || STREET_WORDS.test(text)) return "";
  if (text.length < 2 || text.length > 40) return "";
  return text;
}

// City from the stored field, else parsed from the Google address:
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
  const body = parts.slice(0, -1); // drop the country
  for (let index = body.length - 1; index >= 0; index -= 1) {
    const segment = body[index];
    const postcodeFirst = segment.match(/^\d{4,6}(?:-\d{3})?\s+(.+)$/); // "00186 Roma RM", "08003 Barcelona"
    if (postcodeFirst) {
      const city = cleanCityCandidate(postcodeFirst[1]);
      if (city) return city;
    }
    const stateZip = segment.match(/^[A-Z]{2}\s+\d{5}/); // "CA 90401" -> city is the segment before
    if (stateZip && index > 0) {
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

function pickCoverDish(dishes = []) {
  const withMedia = dishes.filter((dish) => hasDishMedia(dish));
  const pool = withMedia.length ? withMedia : dishes;
  return pool
    .slice()
    .sort((a, b) => dishRating(b) - dishRating(a) || Number(b?.saves || 0) - Number(a?.saves || 0) || dishTime(b) - dishTime(a))[0] || null;
}

function formatDistance(meters) {
  if (!Number.isFinite(meters)) return "";
  if (meters < 1000) return `${Math.max(50, Math.round(meters / 50) * 50)} m`;
  return `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km`;
}

// Restaurants + a clean city for each, with nearby duplicates of a city merged
// into the bigger one (and restaurants without a parseable city attached to the
// closest city within 20 km).
function buildRestaurants(dishes = []) {
  const groups = getRestaurantDishGroups(dishes);
  const items = groups.map((group) => {
    const groupDishes = group.dishes || [];
    const ratings = groupDishes.map(dishRating).filter((value) => value > 0);
    return {
      placeId: group.placeId,
      name: group.name,
      lat: group.lat,
      lng: group.lng,
      parsedCity: parseCity(group),
      country: group.country || "",
      dishes: groupDishes,
      users: group.users || [],
      cover: pickCoverDish(groupDishes),
      latestAt: Math.max(0, ...groupDishes.map(dishTime)),
      rating: ratings.length ? ratings.reduce((sum, value) => sum + value, 0) / ratings.length : 0,
      ratingCount: ratings.length,
    };
  });

  const byCity = new Map();
  items.forEach((item) => {
    if (!item.parsedCity) return;
    const entry = byCity.get(item.parsedCity) || { name: item.parsedCity, items: [] };
    entry.items.push(item);
    byCity.set(item.parsedCity, entry);
  });
  const cities = Array.from(byCity.values())
    .map((entry) => ({
      ...entry,
      lat: entry.items.reduce((sum, item) => sum + item.lat, 0) / entry.items.length,
      lng: entry.items.reduce((sum, item) => sum + item.lng, 0) / entry.items.length,
    }))
    .sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name));

  const canonical = new Map(); // parsed city name -> canonical city name
  const kept = [];
  cities.forEach((city) => {
    const host = kept.find((candidate) => getRestaurantDistanceMeters(candidate, city) <= CITY_MERGE_RADIUS_M);
    if (host) {
      canonical.set(city.name, host.name);
    } else {
      kept.push(city);
      canonical.set(city.name, city.name);
    }
  });

  items.forEach((item) => {
    if (item.parsedCity) {
      item.city = canonical.get(item.parsedCity) || item.parsedCity;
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

function Avatars({ users = [], max = 3, size = 22, ring = "#151518" }) {
  const shown = users.slice(0, max);
  const extra = users.length - shown.length;
  return (
    <span style={{ display: "inline-flex", alignItems: "center" }}>
      {shown.map((user, index) => (
        <span
          key={user.id || index}
          title={user.name}
          style={{
            width: size,
            height: size,
            borderRadius: 999,
            marginLeft: index ? -7 : 0,
            border: `2px solid ${ring}`,
            background: "#2a2a2f",
            overflow: "hidden",
            display: "grid",
            placeItems: "center",
            fontSize: size * 0.45,
            fontWeight: 800,
            color: "#f5f5f7",
            flex: "none",
          }}
        >
          {user.photoURL ? (
            <img src={user.photoURL} alt="" className="no-accent-border" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            String(user.name || "?").trim().charAt(0).toUpperCase()
          )}
        </span>
      ))}
      {extra > 0 ? (
        <span style={{ marginLeft: 5, fontSize: 11.5, fontWeight: 700, color: "rgba(245,245,247,0.6)" }}>+{extra}</span>
      ) : null}
    </span>
  );
}

function RatingLine({ restaurant, lang }) {
  if (!restaurant.ratingCount) return null;
  const value = restaurant.rating.toFixed(restaurant.rating % 1 === 0 ? 0 : 1);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 12, fontWeight: 700, color: "#ffc85a" }}>
      <Star size={11} fill="currentColor" strokeWidth={0} />
      {value}
      {restaurant.ratingCount > 1 ? (
        <span style={{ color: "rgba(245,245,247,0.5)", fontWeight: 600 }}>
          {" "}· {restaurant.ratingCount} {lang === "it" ? "voti" : "ratings"}
        </span>
      ) : null}
    </span>
  );
}

function RestaurantCard({ restaurant, tk, lang, onOpen, width, highlightUsers }) {
  const imageUrl = restaurant.cover && hasDishMedia(restaurant.cover) ? getDishImageUrl(restaurant.cover, "thumb") : "";
  const people = highlightUsers?.length ? highlightUsers : restaurant.users;
  // Distance only when it helps decide (not "5407 km" to New York).
  const showDistance = Number.isFinite(restaurant.distance) && restaurant.distance <= 100000;
  const subtitle = [restaurant.city, showDistance ? formatDistance(restaurant.distance) : ""].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      onClick={() => onOpen(restaurant)}
      className="no-accent-border"
      style={{
        width: width || "100%",
        flex: width ? "none" : undefined,
        scrollSnapAlign: "start",
        textAlign: "left",
        padding: 0,
        border: `1px solid ${tk.hairline}`,
        borderRadius: 22,
        background: tk.surface,
        overflow: "hidden",
        color: tk.text,
        display: "flex",
        flexDirection: "column",
        alignSelf: "flex-start",
      }}
    >
      <span style={{ position: "relative", display: "block", width: "100%", height: 0, paddingBottom: "75%", overflow: "hidden", background: "#1e1e22" }}>
        {imageUrl ? (
          <img src={imageUrl} alt="" loading="lazy" className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
        ) : (
          <span style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "rgba(255,255,255,0.3)" }}>
            <MapPin size={26} />
          </span>
        )}
        <span style={{ position: "absolute", left: 8, bottom: 8 }}>
          <Avatars users={people} ring="rgba(10,10,11,0.85)" />
        </span>
        {restaurant.dishes.length > 1 ? (
          <span style={{ position: "absolute", right: 8, top: 8, padding: "3px 8px", borderRadius: 999, background: "rgba(10,10,11,0.7)", fontSize: 11, fontWeight: 750, color: "#f5f5f7" }}>
            {restaurant.dishes.length} {lang === "it" ? "piatti" : "dishes"}
          </span>
        ) : null}
      </span>
      <span style={{ display: "flex", flexDirection: "column", gap: 3, padding: "10px 12px 12px" }}>
        <span style={{ fontSize: 15, fontWeight: 750, lineHeight: 1.2, letterSpacing: "-0.01em", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
          {restaurant.name}
        </span>
        {subtitle ? <span style={{ fontSize: 12, color: tk.text3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{subtitle}</span> : null}
        <RatingLine restaurant={restaurant} lang={lang} />
      </span>
    </button>
  );
}

function PlaceChip({ tk, active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="no-accent-border"
      style={{
        height: 34,
        padding: "0 13px",
        borderRadius: 999,
        flex: "none",
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: 13,
        fontWeight: active ? 750 : 650,
        whiteSpace: "nowrap",
        background: active ? "#e64646" : "transparent",
        color: active ? "#fff" : tk.text,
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
  const term = query.trim().toLowerCase();
  const visible = term ? cities.filter((city) => city.name.toLowerCase().includes(term)) : cities;
  return (
    <div
      className="fixed inset-0 z-[130] flex items-end justify-center"
      style={{ background: "rgba(0,0,0,0.6)", padding: "0 8px calc(env(safe-area-inset-bottom,0px) + 8px)" }}
      onClick={onClose}
    >
      <div
        className="no-accent-border w-full max-w-md"
        style={{ borderRadius: 26, background: "#0d0d10", border: `1px solid ${tk.hairlineStrong}`, color: tk.text, padding: "12px 14px 14px", maxHeight: "72dvh", display: "flex", flexDirection: "column" }}
        onClick={(event) => event.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <span style={{ fontSize: 18, fontWeight: 800 }}>{lang === "it" ? "Città" : "Cities"}</span>
          <button type="button" onClick={onClose} aria-label="Close" className="no-accent-border" style={{ width: 34, height: 34, borderRadius: 999, border: 0, background: "rgba(255,255,255,0.08)", color: tk.text, display: "grid", placeItems: "center" }}>
            <X size={16} />
          </button>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, height: 42, padding: "0 12px", borderRadius: 14, background: "rgba(255,255,255,0.06)", border: `1px solid ${tk.hairline}`, marginBottom: 8 }}>
          <SearchIcon size={16} color={tk.text3} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={lang === "it" ? "Cerca una città" : "Search a city"}
            style={{ flex: 1, minWidth: 0, background: "transparent", border: 0, outline: "none", color: tk.text, fontSize: 16 }}
          />
        </label>
        <div style={{ overflowY: "auto", minHeight: 0 }}>
          {visible.map((city) => (
            <button
              key={city.name}
              type="button"
              onClick={() => onPick(city.name)}
              className="no-accent-border"
              style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 4px", border: 0, borderBottom: `1px solid ${tk.hairline}`, background: "transparent", color: tk.text, fontSize: 15, fontWeight: 650, textAlign: "left" }}
            >
              <span>{city.name}</span>
              <span style={{ fontSize: 12.5, color: tk.text3 }}>
                {city.count} {city.count === 1 ? (lang === "it" ? "ristorante" : "restaurant") : lang === "it" ? "ristoranti" : "restaurants"}
              </span>
            </button>
          ))}
          {!visible.length ? (
            <div style={{ padding: "18px 4px", fontSize: 14, color: tk.text3 }}>{lang === "it" ? "Nessuna città trovata" : "No city found"}</div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SectionTitle({ tk, children, hint }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <h2 style={{ margin: 0, fontSize: 20, fontWeight: 750, letterSpacing: "-0.02em", color: tk.text }}>{children}</h2>
      {hint ? <div style={{ marginTop: 3, fontSize: 12.5, color: tk.text3 }}>{hint}</div> : null}
    </div>
  );
}

export default function RestaurantExplore({ dishes = [], leaderboardQuestions = [], user, location, tk, language = "it", renderLeaderboards }) {
  const router = useRouter();
  const lang = language === "en" ? "en" : "it";
  const [followingIds, setFollowingIds] = useState(() => new Set());
  const [place, setPlace] = useState("");
  const [placeTouched, setPlaceTouched] = useState(false);
  const [citySheetOpen, setCitySheetOpen] = useState(false);
  const [gridLimit, setGridLimit] = useState(GRID_PAGE);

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

  const restaurants = useMemo(() => buildRestaurants(dishes), [dishes]);

  const withDistance = useMemo(
    () =>
      restaurants.map((restaurant) => ({
        ...restaurant,
        distance: hasLocation ? getRestaurantDistanceMeters(location, restaurant) : Number.POSITIVE_INFINITY,
      })),
    [restaurants, hasLocation, location?.lat, location?.lng] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const cities = useMemo(() => {
    const counts = new Map();
    withDistance.forEach((restaurant) => {
      if (!restaurant.city) return;
      counts.set(restaurant.city, (counts.get(restaurant.city) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [withDistance]);

  const nearbyCount = withDistance.filter((restaurant) => restaurant.distance <= NEARBY_RADIUS_M).length;

  // Default place: remembered choice, else "near you" when there is something near, else everywhere.
  useEffect(() => {
    if (placeTouched) return;
    let stored = "";
    try {
      stored = window.localStorage.getItem(PLACE_STORAGE_KEY) || "";
    } catch {}
    if (stored === "near" && hasLocation) setPlace("near");
    else if (stored && stored !== "near" && stored !== "all" && cities.some((city) => city.name === stored)) setPlace(stored);
    else if (stored === "all") setPlace("all");
    else setPlace(hasLocation && nearbyCount > 0 ? "near" : "all");
  }, [placeTouched, hasLocation, nearbyCount, cities]);

  const choosePlace = (value) => {
    setPlace(value);
    setPlaceTouched(true);
    setGridLimit(GRID_PAGE);
    setCitySheetOpen(false);
    try {
      window.localStorage.setItem(PLACE_STORAGE_KEY, value);
    } catch {}
    trackEvent("explore_restaurant_place", { place: value === "near" || value === "all" ? value : "city" });
  };

  const effectivePlace = place === "near" && !hasLocation ? "all" : place || "all";

  const inPlace = useMemo(() => {
    if (effectivePlace === "near") {
      return withDistance.filter((restaurant) => restaurant.distance <= NEARBY_RADIUS_M);
    }
    if (effectivePlace === "all") return withDistance;
    return withDistance.filter((restaurant) => restaurant.city === effectivePlace);
  }, [withDistance, effectivePlace]);

  const sortForPlace = (list) =>
    list.slice().sort((a, b) =>
      effectivePlace === "near"
        ? a.distance - b.distance
        : b.latestAt - a.latestAt || a.name.localeCompare(b.name)
    );

  // Restaurants where people you follow posted: most distinct friends first, then most recent.
  const friendsSection = useMemo(() => {
    if (!followingIds.size) return [];
    return inPlace
      .map((restaurant) => {
        const friends = restaurant.users.filter((person) => person.id !== user?.uid && followingIds.has(String(person.id)));
        const friendDishes = restaurant.dishes.filter((dish) => followingIds.has(String(dish?.owner || dish?.ownerId || dish?.userId || "")));
        return { ...restaurant, friends, friendLatestAt: Math.max(0, ...friendDishes.map(dishTime)) };
      })
      .filter((restaurant) => restaurant.friends.length > 0)
      .sort(
        (a, b) =>
          b.friends.length - a.friends.length ||
          (effectivePlace === "near" ? a.distance - b.distance : 0) ||
          b.friendLatestAt - a.friendLatestAt
      );
  }, [inPlace, followingIds, user?.uid, effectivePlace]);

  const friendIds = new Set(friendsSection.map((restaurant) => restaurant.placeId));
  const others = sortForPlace(inPlace.filter((restaurant) => !friendIds.has(restaurant.placeId)));

  const placeLeaderboards = useMemo(() => {
    if (effectivePlace === "all" || effectivePlace === "near") return leaderboardQuestions;
    const name = effectivePlace.toLowerCase();
    return leaderboardQuestions.filter((question) =>
      `${question?.label || ""} ${question?.title || ""}`.toLowerCase().includes(name)
    );
  }, [leaderboardQuestions, effectivePlace]);

  const openRestaurant = (restaurant) => {
    trackEvent("explore_restaurant_opened", { place_id: restaurant.placeId });
    router.push(`/restaurant/${encodeURIComponent(restaurant.placeId)}`);
  };

  const topCities = cities.slice(0, TOP_CITY_CHIPS);
  const selectedCityOutsideTop = effectivePlace !== "all" && effectivePlace !== "near" && !topCities.some((city) => city.name === effectivePlace);
  const placeLabel = effectivePlace === "near" ? (lang === "it" ? "vicino a te" : "near you") : effectivePlace === "all" ? "" : effectivePlace;

  return (
    <div>
      <div
        className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ display: "flex", gap: 8, overflowX: "auto", margin: "0 -16px 22px", padding: "0 16px 2px" }}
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
            <span style={{ opacity: 0.6, fontWeight: 600 }}>{city.count}</span>
          </PlaceChip>
        ))}
        {cities.length > topCities.length ? (
          <PlaceChip tk={tk} active={false} onClick={() => setCitySheetOpen(true)}>
            {lang === "it" ? `Altre città (${cities.length - topCities.length})` : `More cities (${cities.length - topCities.length})`}
            <ChevronRight size={14} />
          </PlaceChip>
        ) : null}
      </div>

      {placeLeaderboards.length && renderLeaderboards ? renderLeaderboards(placeLeaderboards) : null}

      {friendsSection.length ? (
        <section style={{ marginBottom: 28 }}>
          <SectionTitle
            tk={tk}
            hint={lang === "it" ? "Dove hanno mangiato le persone che segui" : "Where people you follow have eaten"}
          >
            {lang === "it" ? "Ci sono stati i tuoi amici" : "Your friends went here"}
            {placeLabel ? <span style={{ color: tk.text3, fontWeight: 650 }}> · {placeLabel}</span> : null}
          </SectionTitle>
          <div
            className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            style={{ display: "flex", alignItems: "flex-start", gap: 10, overflowX: "auto", margin: "0 -16px", padding: "0 16px 4px", scrollSnapType: "x mandatory", scrollPaddingLeft: 16 }}
          >
            {friendsSection.map((restaurant) => (
              <RestaurantCard
                key={restaurant.placeId}
                restaurant={restaurant}
                tk={tk}
                lang={lang}
                onOpen={openRestaurant}
                width={196}
                highlightUsers={restaurant.friends}
              />
            ))}
          </div>
        </section>
      ) : null}

      <section style={{ marginBottom: 28 }}>
        <SectionTitle
          tk={tk}
          hint={
            effectivePlace === "near"
              ? lang === "it" ? "Dal più vicino" : "Closest first"
              : lang === "it" ? "I più recenti prima" : "Most recent first"
          }
        >
          {friendsSection.length ? (lang === "it" ? "Altri ristoranti" : "More restaurants") : lang === "it" ? "Ristoranti" : "Restaurants"}
          {!friendsSection.length && placeLabel ? <span style={{ color: tk.text3, fontWeight: 650 }}> · {placeLabel}</span> : null}
        </SectionTitle>
        {others.length ? (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10, alignItems: "start" }}>
              {others.slice(0, gridLimit).map((restaurant) => (
                <RestaurantCard key={restaurant.placeId} restaurant={restaurant} tk={tk} lang={lang} onOpen={openRestaurant} />
              ))}
            </div>
            {others.length > gridLimit ? (
              <button
                type="button"
                onClick={() => setGridLimit((value) => value + GRID_PAGE)}
                className="no-accent-border"
                style={{ marginTop: 12, width: "100%", height: 44, borderRadius: 14, border: `1px solid ${tk.hairlineStrong}`, background: "transparent", color: tk.text, fontSize: 14, fontWeight: 700 }}
              >
                {lang === "it" ? `Mostra altri (${others.length - gridLimit})` : `Show more (${others.length - gridLimit})`}
              </button>
            ) : null}
          </>
        ) : (
          <div style={{ padding: "22px 16px", borderRadius: 18, border: `1px solid ${tk.hairline}`, background: tk.surface, color: tk.text2, fontSize: 14, textAlign: "center" }}>
            {friendsSection.length
              ? lang === "it" ? "Nient'altro qui per ora." : "Nothing else here yet."
              : effectivePlace === "near"
                ? lang === "it" ? "Nessun ristorante vicino a te per ora." : "No restaurants near you yet."
                : lang === "it" ? "Nessun ristorante qui per ora." : "No restaurants here yet."}
          </div>
        )}
      </section>

      <CitySheet open={citySheetOpen} cities={cities} tk={tk} lang={lang} onPick={choosePlace} onClose={() => setCitySheetOpen(false)} />
    </div>
  );
}

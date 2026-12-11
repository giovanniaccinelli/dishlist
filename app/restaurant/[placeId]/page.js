"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, CalendarCheck, Clock, Globe, MapPin, Navigation, Phone, ShoppingBag, Star, Users } from "lucide-react";
import BottomNav from "../../../components/BottomNav";
import MapPreview from "../../../components/MapPreview";
import { useLanguage } from "../../../components/LanguageProvider";
import { loadGoogleMaps } from "../../lib/googleMapsClient";
import { getAllDishesFromFirestore, getLeaderboardRestaurantAnswers } from "../../lib/firebaseHelpers";
import { getRestaurantDishGroups } from "../../lib/restaurants";
import { getSessionPageCache, setSessionPageCache } from "../../lib/sessionPageCache";
import { DEFAULT_DISH_IMAGE, getDishImageUrl } from "../../lib/dishImage";
import { hasDishMedia } from "../../lib/dishContent";

const MAP_CACHE_KEY = "map:restaurants";
const RED = "#e64646";

const DETAIL_FIELDS = [
  "name",
  "formatted_address",
  "formatted_phone_number",
  "international_phone_number",
  "website",
  "url",
  "rating",
  "user_ratings_total",
  "price_level",
  "opening_hours",
  "utc_offset_minutes",
  "photos",
  "reviews",
  "types",
  "business_status",
  "geometry",
];

function priceLabel(level) {
  const n = Number(level);
  if (!Number.isFinite(n) || n <= 0) return "";
  return "€".repeat(Math.min(4, n));
}

function prettyType(types = []) {
  const skip = new Set(["restaurant", "food", "point_of_interest", "establishment", "store"]);
  const first = (types || []).find((type) => !skip.has(type));
  if (!first) return "";
  return first.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function avg(values = []) {
  const list = values.map(Number).filter((v) => Number.isFinite(v) && v > 0);
  if (!list.length) return 0;
  return Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10;
}

function Stars({ value = 0, size = 13 }) {
  return (
    <span style={{ display: "inline-flex", gap: 1 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} strokeWidth={0} fill={value >= i - 0.25 ? "#ffcc4d" : "rgba(255,255,255,0.18)"} />
      ))}
    </span>
  );
}

export default function RestaurantPage() {
  const params = useParams();
  const router = useRouter();
  const placeId = decodeURIComponent(String(params?.placeId || ""));
  const { t, language } = useLanguage();
  const it = language === "it";
  const cachedGroup = getSessionPageCache(`restaurant:${placeId}`)?.value || null;
  const [group, setGroup] = useState(cachedGroup);
  const [loadingGroup, setLoadingGroup] = useState(!cachedGroup);
  const [details, setDetails] = useState(null);
  const [detailsState, setDetailsState] = useState("loading");
  const [photoIndex, setPhotoIndex] = useState(0);
  const [hoursOpen, setHoursOpen] = useState(false);

  // DishList data: every public dish (and leaderboard answer) pinned to this place.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let source = getSessionPageCache(MAP_CACHE_KEY)?.value;
        if (!source) {
          const [allDishes, answers] = await Promise.all([getAllDishesFromFirestore(), getLeaderboardRestaurantAnswers()]);
          source = { dishes: allDishes.filter((dish) => dish?.isPublic !== false), leaderboardRestaurantAnswers: answers };
          setSessionPageCache(MAP_CACHE_KEY, source);
        }
        const found = getRestaurantDishGroups(source.dishes || [], source.leaderboardRestaurantAnswers || []).find((item) => item.placeId === placeId) || null;
        if (!cancelled) {
          if (found) {
            setGroup(found);
            setSessionPageCache(`restaurant:${placeId}`, found);
          }
        }
      } catch (error) {
        console.error("Failed to load restaurant dishes:", error);
      } finally {
        if (!cancelled) setLoadingGroup(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [placeId]);

  // Google Places details.
  useEffect(() => {
    if (!placeId) return undefined;
    let cancelled = false;
    setDetailsState("loading");
    loadGoogleMaps()
      .then((google) => {
        if (cancelled) return;
        const service = new google.maps.places.PlacesService(document.createElement("div"));
        const OK = google.maps.places.PlacesServiceStatus.OK;
        const attempts = [
          { placeId, fields: DETAIL_FIELDS, language: it ? "it" : "en" },
          { placeId, fields: DETAIL_FIELDS },
          { placeId, fields: ["name", "formatted_address", "formatted_phone_number", "website", "url", "rating", "user_ratings_total", "price_level", "opening_hours", "photos", "reviews"] },
        ];
        const tryAt = (index) => {
          if (cancelled) return;
          if (index >= attempts.length) {
            setDetailsState("error");
            return;
          }
          try {
            service.getDetails(attempts[index], (place, status) => {
              if (cancelled) return;
              if (status === OK && place) {
                setDetails(place);
                setDetailsState("ready");
              } else {
                console.warn("Place details attempt failed:", index, status);
                tryAt(index + 1);
              }
            });
          } catch (error) {
            console.warn("Place details request threw:", error);
            tryAt(index + 1);
          }
        };
        tryAt(0);
      })
      .catch(() => {
        if (!cancelled) setDetailsState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [placeId, it]);

  const name = details?.name || group?.name || (loadingGroup ? "" : it ? "Ristorante" : "Restaurant");
  const photos = useMemo(() => {
    const google = (details?.photos || []).slice(0, 8).map((photo) => {
      try {
        return photo.getUrl({ maxWidth: 1200, maxHeight: 900 });
      } catch {
        return "";
      }
    }).filter(Boolean);
    if (google.length) return google;
    const dishPhotos = (group?.dishes || []).filter((dish) => hasDishMedia(dish)).slice(0, 6).map((dish) => getDishImageUrl(dish, "card") || getDishImageUrl(dish));
    return dishPhotos.filter(Boolean);
  }, [details, group]);

  const people = useMemo(() => (group?.users || []).filter((user) => (user.dishes || []).some((dish) => dish?.id)), [group]);
  // Tapping a dish opens all of this restaurant's dishes as a deck (swipe or vertical, as
  // the dish page does for lists): one person's dishes, then the next person's, in the same
  // order as below, starting from the tapped one. Back returns here.
  const deckParam = useMemo(
    () => encodeURIComponent(people.flatMap((person) => (person.dishes || []).map((dish) => dish?.id).filter(Boolean)).join(",")),
    [people]
  );
  const returnParam = encodeURIComponent(`/restaurant/${encodeURIComponent(placeId)}`);
  const allDishes = useMemo(() => group?.dishes || [], [group]);
  const appRating = avg(allDishes.map((dish) => dish?.rating));
  const openNow = (() => {
    try {
      return typeof details?.opening_hours?.isOpen === "function" ? details.opening_hours.isOpen() : details?.opening_hours?.open_now;
    } catch {
      return undefined;
    }
  })();
  const weekdayText = details?.opening_hours?.weekday_text || [];
  const todayIndex = (new Date().getDay() + 6) % 7; // weekday_text starts on Monday
  const mapsUrl = details?.url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name || "Restaurant")}&query_place_id=${encodeURIComponent(placeId)}`;
  const phone = details?.international_phone_number || details?.formatted_phone_number || "";
  const website = details?.website || "";
  const reservationUrl = String(group?.reservationUrl || group?.reserveUrl || group?.bookingUrl || "").trim();
  const orderUrl = String(group?.orderUrl || group?.deliveryUrl || "").trim();
  const address = details?.formatted_address || group?.address || "";
  const typeLabel = prettyType(details?.types);
  const price = priceLabel(details?.price_level);
  const reviews = (details?.reviews || []).slice(0, 5);
  const leaderboardAnswers = group?.leaderboardAnswers || [];
  const closedForGood = details?.business_status === "CLOSED_PERMANENTLY";

  const actions = [
    { key: "dir", href: mapsUrl, icon: Navigation, label: it ? "Indicazioni" : "Directions", primary: true },
    phone ? { key: "call", href: `tel:${phone.replace(/\s+/g, "")}`, icon: Phone, label: it ? "Chiama" : "Call" } : null,
    website ? { key: "web", href: website, icon: Globe, label: it ? "Sito" : "Website" } : null,
    reservationUrl ? { key: "book", href: reservationUrl, icon: CalendarCheck, label: it ? "Prenota" : "Book" } : null,
    orderUrl ? { key: "order", href: orderUrl, icon: ShoppingBag, label: it ? "Ordina" : "Order" } : null,
  ].filter(Boolean);

  const card = { borderRadius: 22, background: "#141417", border: "1px solid rgba(255,255,255,0.07)" };
  const sectionTitle = { margin: "0 0 12px", fontSize: 21, fontWeight: 800, letterSpacing: "-0.03em" };

  return (
    <div className="bottom-nav-spacer" style={{ minHeight: "100dvh", height: "100dvh", overflowY: "auto", background: "#0a0a0b", color: "#f5f5f7" }}>
      {/* Hero */}
      <div style={{ position: "relative", height: "min(58vh, 430px)", background: "radial-gradient(120% 90% at 20% 0%, #5a1717 0%, #140909 70%)" }}>
        {photos.length ? (
          <div
            className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            style={{ position: "absolute", inset: 0, display: "flex", overflowX: "auto", scrollSnapType: "x mandatory" }}
            onScroll={(event) => {
              const el = event.currentTarget;
              setPhotoIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
            }}
          >
            {photos.map((src, index) => (
              <img key={`${src}-${index}`} src={src} alt="" className="no-accent-border" style={{ flex: "none", width: "100%", height: "100%", objectFit: "cover", scrollSnapAlign: "start" }} onError={(event) => { event.currentTarget.src = DEFAULT_DISH_IMAGE; }} />
            ))}
          </div>
        ) : null}
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 28%, rgba(0,0,0,0) 50%, rgba(10,10,11,0.85) 82%, #0a0a0b 100%)" }} />
        <div style={{ position: "absolute", top: "var(--app-top-nav-offset)", left: 16, right: 16, display: "flex", justifyContent: "space-between" }}>
          <button type="button" onClick={() => router.back()} aria-label={t("Back")} className="no-accent-border" style={{ width: 44, height: 44, borderRadius: 999, display: "grid", placeItems: "center", background: "rgba(0,0,0,0.45)", border: "1px solid rgba(255,255,255,0.22)", color: "#fff", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" }}>
            <ArrowLeft size={19} />
          </button>
          <a href={mapsUrl} target="_blank" rel="noreferrer" aria-label="Google Maps" className="no-accent-border" style={{ height: 44, padding: "0 14px", borderRadius: 999, display: "inline-flex", alignItems: "center", gap: 7, background: "rgba(0,0,0,0.45)", border: "1px solid rgba(255,255,255,0.22)", color: "#fff", fontSize: 13.5, fontWeight: 700, backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" }}>
            <MapPin size={15} /> Maps
          </a>
        </div>
        {photos.length > 1 ? (
          <div style={{ position: "absolute", right: 16, bottom: 118, height: 24, padding: "0 9px", borderRadius: 999, background: "rgba(0,0,0,0.55)", fontSize: 12, fontWeight: 700, display: "inline-flex", alignItems: "center" }}>
            {Math.min(photoIndex + 1, photos.length)} / {photos.length}
          </div>
        ) : null}
        <div style={{ position: "absolute", left: 18, right: 18, bottom: 14 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
            <span style={{ height: 26, padding: "0 10px", borderRadius: 999, background: RED, fontSize: 12.5, fontWeight: 750, display: "inline-flex", alignItems: "center", gap: 5 }}>
              <MapPin size={12} strokeWidth={2.6} /> {typeLabel || (it ? "Ristorante" : "Restaurant")}
            </span>
            {price ? <span style={{ height: 26, padding: "0 10px", borderRadius: 999, background: "rgba(255,255,255,0.14)", fontSize: 12.5, fontWeight: 750, display: "inline-flex", alignItems: "center" }}>{price}</span> : null}
            {closedForGood ? (
              <span style={{ height: 26, padding: "0 10px", borderRadius: 999, background: "rgba(230,70,70,0.25)", color: "#ff9a9a", fontSize: 12.5, fontWeight: 750, display: "inline-flex", alignItems: "center" }}>{it ? "Chiuso definitivamente" : "Permanently closed"}</span>
            ) : openNow === true || openNow === false ? (
              <span style={{ height: 26, padding: "0 10px", borderRadius: 999, background: openNow ? "rgba(43,211,107,0.18)" : "rgba(230,70,70,0.2)", color: openNow ? "#7ff0a8" : "#ff9a9a", fontSize: 12.5, fontWeight: 750, display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 7, height: 7, borderRadius: 999, background: openNow ? "#2bd36b" : RED }} />
                {openNow ? (it ? "Aperto ora" : "Open now") : (it ? "Chiuso ora" : "Closed now")}
              </span>
            ) : null}
          </div>
          <h1 style={{ margin: 0, fontSize: 34, lineHeight: 1.02, fontWeight: 800, letterSpacing: "-0.045em" }}>{name}</h1>
          {details?.rating ? (
            <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: "rgba(245,245,247,0.75)" }}>
              <span style={{ fontWeight: 800, color: "#ffcc4d" }}>{Number(details.rating).toFixed(1)}</span>
              <Stars value={details.rating} />
              <span>({Number(details.user_ratings_total || 0).toLocaleString(it ? "it-IT" : "en-US")} Google)</span>
            </div>
          ) : null}
        </div>
      </div>

      <div style={{ padding: "6px 16px 28px", display: "flex", flexDirection: "column", gap: 26 }}>
        {/* Actions */}
        <div className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ display: "flex", gap: 8, overflowX: "auto", margin: "0 -16px", padding: "4px 16px" }}>
          {actions.map(({ key, href, icon: Icon, label, primary }) => (
            <a
              key={key}
              href={href}
              target={key === "call" ? undefined : "_blank"}
              rel="noreferrer"
              className="no-accent-border"
              style={{ flex: "none", minWidth: 84, height: 64, padding: "0 14px", borderRadius: 18, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 5, background: primary ? RED : "#16161a", border: primary ? "0" : "1px solid rgba(255,255,255,0.08)", color: "#fff", fontSize: 12.5, fontWeight: 700, boxShadow: primary ? "0 10px 26px rgba(230,70,70,0.35)" : "none" }}
            >
              <Icon size={19} strokeWidth={2.3} />
              {label}
            </a>
          ))}
        </div>

        {/* DishList summary */}
        <section>
          <h2 style={sectionTitle}>{it ? "Su DishList" : "On DishList"}</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 8 }}>
            {[
              { value: allDishes.length, label: it ? "piatti" : "dishes", color: RED },
              { value: people.length, label: it ? "persone" : "people", color: "#3fb5ff" },
              { value: appRating ? appRating.toFixed(1) : "–", label: it ? "voto medio" : "avg rating", color: "#ffcc4d" },
            ].map((stat) => (
              <div key={stat.label} style={{ ...card, padding: "14px 12px" }}>
                <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: "-0.03em", color: stat.color }}>{loadingGroup ? "·" : stat.value}</div>
                <div style={{ marginTop: 2, fontSize: 12.5, color: "rgba(245,245,247,0.55)" }}>{stat.label}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Posts by person */}
        {people.length ? (
          <section style={{ display: "flex", flexDirection: "column", gap: 22 }}>
            <h2 style={{ ...sectionTitle, marginBottom: -6 }}>{it ? "Chi ci è stato" : "Who's been here"}</h2>
            {people.map((person) => {
              const dishes = (person.dishes || []).filter((dish) => dish?.id);
              const personRating = avg(dishes.map((dish) => dish?.rating));
              return (
                <div key={person.id}>
                  <Link href={`/profile/${encodeURIComponent(person.id)}`} className="no-accent-border" style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, color: "#f5f5f7" }}>
                    <span style={{ position: "relative", width: 38, height: 38, borderRadius: 999, overflow: "hidden", flex: "none", display: "grid", placeItems: "center", background: "#2a2a2f", fontWeight: 800 }}>
                      {person.photoURL ? <img src={person.photoURL} alt="" className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} /> : (person.name || "U").slice(0, 1).toUpperCase()}
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 15.5, fontWeight: 750, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{person.name || "User"}</span>
                      <span style={{ display: "block", fontSize: 12.5, color: "rgba(245,245,247,0.55)" }}>
                        {dishes.length} {dishes.length === 1 ? (it ? "piatto" : "dish") : (it ? "piatti" : "dishes")}
                        {personRating ? ` · ★ ${personRating.toFixed(1)}` : ""}
                      </span>
                    </span>
                  </Link>
                  <div className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ display: "flex", gap: 10, overflowX: "auto", overscrollBehaviorX: "contain", margin: "0 -16px", padding: "0 16px" }}>
                    {dishes.map((dish) => (
                      <Link
                        key={dish.id}
                        href={`/dish/${dish.id}?source=public&mode=single&returnTo=${returnParam}&deckIds=${deckParam}`}
                        className="no-accent-border"
                        style={{ position: "relative", flex: "none", width: 150, height: 190, borderRadius: 20, overflow: "hidden", scrollSnapAlign: "start", background: hasDishMedia(dish) ? "#000" : "linear-gradient(160deg,#3a1414 0%,#140909 100%)", border: "1.5px solid rgba(230,70,70,0.7)", boxShadow: "0 0 18px rgba(230,70,70,0.18)" }}
                      >
                        {hasDishMedia(dish) ? (
                          <img src={getDishImageUrl(dish, "thumb")} alt={dish.name || ""} loading="lazy" className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} onError={(event) => { event.currentTarget.src = DEFAULT_DISH_IMAGE; }} />
                        ) : null}
                        <span style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0) 45%, rgba(0,0,0,0.85) 100%)" }} />
                        {Number(dish.rating) > 0 ? (
                          <span style={{ position: "absolute", top: 8, right: 8, height: 22, padding: "0 7px", borderRadius: 999, background: "rgba(0,0,0,0.55)", color: "#ffcc4d", fontSize: 11.5, fontWeight: 800, display: "inline-flex", alignItems: "center" }}>★ {Number(dish.rating).toFixed(1)}</span>
                        ) : null}
                        <span style={{ position: "absolute", left: 10, right: 10, bottom: 9, color: "#fff", fontSize: 13.5, fontWeight: 750, lineHeight: 1.15, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{dish.name || ""}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              );
            })}
          </section>
        ) : !loadingGroup ? (
          <div style={{ ...card, padding: "22px 16px", textAlign: "center", color: "rgba(245,245,247,0.55)", fontSize: 14 }}>{it ? "Nessun piatto ancora qui." : "No dishes here yet."}</div>
        ) : null}

        {/* Leaderboard mentions */}
        {leaderboardAnswers.length ? (
          <section>
            <h2 style={sectionTitle}>{it ? "Nelle classifiche" : "In leaderboards"}</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {leaderboardAnswers.map((answer) => (
                <Link key={`${answer.questionId}-${answer.id}`} href={`/leaderboard/${answer.questionId}`} className="no-accent-border" style={{ ...card, display: "flex", alignItems: "center", gap: 12, padding: "13px 14px", color: "#f5f5f7", background: "radial-gradient(120% 140% at 0% 0%, rgba(230,70,70,0.22), #141417 70%)", border: "1px solid rgba(230,70,70,0.35)" }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 14.5, fontWeight: 750, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{answer.questionTitle || "Leaderboard"}</span>
                    <span style={{ display: "block", marginTop: 2, fontSize: 12.5, color: "rgba(245,245,247,0.55)" }}>{answer.anonymous ? (it ? "Anonimo" : "Anonymous") : answer.userName || ""}</span>
                  </span>
                  <span style={{ flex: "none", height: 28, padding: "0 10px", borderRadius: 999, background: "rgba(230,70,70,0.2)", color: "#ffb4b4", fontSize: 12.5, fontWeight: 800, display: "inline-flex", alignItems: "center" }}>
                    {Math.max(0, Number(answer.voteCount || 0))} {it ? "voti" : "votes"}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {/* Info */}
        <section>
          <h2 style={sectionTitle}>Info</h2>
          <div style={{ ...card, overflow: "hidden" }}>
            {weekdayText.length ? (
              <button type="button" onClick={() => setHoursOpen((value) => !value)} className="no-accent-border" style={{ width: "100%", display: "flex", alignItems: "flex-start", gap: 12, padding: "14px", background: "transparent", border: 0, color: "#f5f5f7", textAlign: "left" }}>
                <Clock size={18} style={{ flex: "none", marginTop: 1, color: openNow ? "#2bd36b" : "rgba(245,245,247,0.6)" }} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 14.5, fontWeight: 650 }}>{weekdayText[todayIndex] || weekdayText[0]}</span>
                  {hoursOpen ? (
                    <span style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 8 }}>
                      {weekdayText.map((line, index) => (
                        <span key={line} style={{ fontSize: 13.5, color: index === todayIndex ? "#f5f5f7" : "rgba(245,245,247,0.55)", fontWeight: index === todayIndex ? 700 : 500 }}>{line}</span>
                      ))}
                    </span>
                  ) : (
                    <span style={{ display: "block", marginTop: 2, fontSize: 12.5, color: "rgba(245,245,247,0.5)" }}>{it ? "Tocca per tutti gli orari" : "Tap for all hours"}</span>
                  )}
                </span>
              </button>
            ) : null}
            {address ? (
              <a href={mapsUrl} target="_blank" rel="noreferrer" className="no-accent-border" style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "14px", borderTop: weekdayText.length ? "1px solid rgba(255,255,255,0.06)" : "0", color: "#f5f5f7" }}>
                <MapPin size={18} style={{ flex: "none", marginTop: 1, color: RED }} />
                <span style={{ fontSize: 14.5, fontWeight: 550, lineHeight: 1.35 }}>{address}</span>
              </a>
            ) : null}
            {phone ? (
              <a href={`tel:${phone.replace(/\s+/g, "")}`} className="no-accent-border" style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px", borderTop: "1px solid rgba(255,255,255,0.06)", color: "#f5f5f7" }}>
                <Phone size={18} style={{ flex: "none", color: "#2bd36b" }} />
                <span style={{ fontSize: 14.5, fontWeight: 550 }}>{phone}</span>
              </a>
            ) : null}
            {website ? (
              <a href={website} target="_blank" rel="noreferrer" className="no-accent-border" style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px", borderTop: "1px solid rgba(255,255,255,0.06)", color: "#f5f5f7" }}>
                <Globe size={18} style={{ flex: "none", color: "#3fb5ff" }} />
                <span style={{ fontSize: 14.5, fontWeight: 550, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</span>
              </a>
            ) : null}
            {detailsState === "loading" && !address ? (
              <div style={{ padding: 16, fontSize: 13.5, color: "rgba(245,245,247,0.5)" }}>{it ? "Carico le info da Google…" : "Loading info from Google…"}</div>
            ) : null}
          </div>
          {group && Number.isFinite(group.lat) && Number.isFinite(group.lng) ? (
            <a href={mapsUrl} target="_blank" rel="noreferrer" className="no-accent-border" style={{ display: "block", marginTop: 10, height: 150, borderRadius: 22, overflow: "hidden", border: "1px solid rgba(230,70,70,0.35)", position: "relative" }}>
              <MapPreview groups={[group]} focusSingleGroup singleGroupZoom={15} showAvatars={false} />
            </a>
          ) : null}
        </section>

        {/* Google reviews */}
        {reviews.length ? (
          <section>
            <h2 style={sectionTitle}>{it ? "Recensioni Google" : "Google reviews"}</h2>
            <div className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ display: "flex", gap: 10, overflowX: "auto", margin: "0 -16px", padding: "0 16px", scrollSnapType: "x mandatory", scrollPaddingLeft: 16 }}>
              {reviews.map((review, index) => (
                <div key={`${review.author_name}-${index}`} style={{ ...card, flex: "none", width: 280, padding: 14, scrollSnapAlign: "start" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ position: "relative", width: 34, height: 34, borderRadius: 999, overflow: "hidden", flex: "none", display: "grid", placeItems: "center", background: "#2a2a2f", fontSize: 13, fontWeight: 800 }}>
                      {review.profile_photo_url ? <img src={review.profile_photo_url} alt="" className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} /> : (review.author_name || "?").slice(0, 1)}
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 14, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{review.author_name}</span>
                      <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "rgba(245,245,247,0.5)" }}>
                        <Stars value={review.rating} size={11} /> {review.relative_time_description}
                      </span>
                    </span>
                  </div>
                  <p style={{ margin: "10px 0 0", fontSize: 13.5, lineHeight: 1.45, color: "rgba(245,245,247,0.82)", display: "-webkit-box", WebkitLineClamp: 6, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{review.text}</p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {people.length ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 12, color: "rgba(245,245,247,0.35)" }}>
            <Users size={13} /> {it ? "Dati da DishList e Google Maps" : "Data from DishList and Google Maps"}
          </div>
        ) : null}
      </div>
      <BottomNav />
    </div>
  );
}

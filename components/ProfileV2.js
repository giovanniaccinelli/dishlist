"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, ChefHat, Map as MapIcon, MapPin, Plus, UtensilsCrossed } from "lucide-react";
import { getDishImageUrl } from "../app/lib/dishImage";
import { hasDishMedia } from "../app/lib/dishContent";

// "Profilo nuovo" (Settings): the own profile rethought around one idea, a profile is
// someone's TASTE. Top to bottom:
//   1. who you are (avatar, name, bio, numbers in one line)
//   2. your taste at a glance: out vs at home, the tags you eat most, the cities you eat in
//   3. your classics as big photos
//   4. your lists as one clean list (photo stack + name + count), map first
//   5. what you posted lately, as a photo grid
// Neutral surfaces like Explore; colour only where it means something (red = restaurant,
// amber = recipe, green = stories). The old profile stays untouched when this is off.

const RED = "#e64646";
const AMBER = "#ffb020";
const GREEN = "#2bd36b";

function dishTime(dish) {
  const value = dish?.createdAt;
  if (!value) return 0;
  if (typeof value?.seconds === "number") return value.seconds * 1000;
  if (typeof value?.toMillis === "function") return value.toMillis();
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function isRestaurantDish(dish) {
  return String(dish?.dishMode || "").toLowerCase() === "restaurant";
}

function cityOf(dish) {
  const direct = dish?.restaurantCity || dish?.city || "";
  if (direct) return String(direct).trim();
  const address = String(dish?.restaurantAddress || dish?.address || dish?.placeAddress || "");
  const parts = address.split(",").map((part) => part.replace(/\d+/g, "").replace(/\b[A-Z]{2}\b/g, "").trim()).filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 2] : "";
}

function thumb(dish) {
  return dish && hasDishMedia(dish) ? getDishImageUrl(dish, "thumb") : "";
}

function dishHref(dish) {
  return `/dish/${dish.id}?source=public&mode=single`;
}

function Photo({ dish, tk, radius = 14, style }) {
  const src = thumb(dish);
  return (
    <span style={{ position: "relative", display: "block", overflow: "hidden", borderRadius: radius, background: tk.surface2, ...style }}>
      {src ? (
        <img src={src} alt="" loading="lazy" decoding="async" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
      ) : (
        <span style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: tk.text3 }}>
          <ChefHat size={18} />
        </span>
      )}
    </span>
  );
}

function SectionTitle({ tk, children, action, onAction }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", margin: "0 0 12px" }}>
      <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, letterSpacing: "-0.02em", color: tk.text }}>{children}</h2>
      {action ? (
        <button type="button" onClick={onAction} className="no-accent-border" style={{ border: 0, background: "transparent", padding: 0, fontSize: 14, fontWeight: 650, color: tk.text3 }}>
          {action}
        </button>
      ) : null}
    </div>
  );
}

export default function ProfileV2({
  tk,
  t,
  language = "it",
  displayName,
  photoURL,
  bio,
  hasStories,
  counts,
  dishlists = [],
  allDishes = [],
  uploadedDishes = [],
  restaurantGroupsCount = 0,
  onOpenStories,
  onAddStory,
  onOpenConnections,
  onSelectDishlist,
  onOpenMap,
  onCreateDishlist,
}) {
  const it = language !== "en";
  const [allListsOpen, setAllListsOpen] = useState(false);
  const LIST_PREVIEW = 8;

  const taste = useMemo(() => {
    const dishes = allDishes.filter(Boolean);
    const out = dishes.filter(isRestaurantDish).length;
    const home = dishes.length - out;
    const tagCounts = new Map();
    dishes.forEach((dish) => {
      (Array.isArray(dish.tags) ? dish.tags : []).forEach((tag) => {
        const key = String(tag || "").toLowerCase().trim();
        if (key) tagCounts.set(key, (tagCounts.get(key) || 0) + 1);
      });
    });
    const tags = Array.from(tagCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const cityCounts = new Map();
    dishes.filter(isRestaurantDish).forEach((dish) => {
      const city = cityOf(dish);
      if (city) cityCounts.set(city, (cityCounts.get(city) || 0) + 1);
    });
    const cities = Array.from(cityCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);
    return { total: dishes.length, out, home, tags, cities };
  }, [allDishes]);

  const classics = useMemo(() => (dishlists.find((list) => list.id === "saved")?.dishes || []).filter((dish) => hasDishMedia(dish)).slice(0, 10), [dishlists]);
  const recent = useMemo(() => [...uploadedDishes].filter((dish) => hasDishMedia(dish)).sort((a, b) => dishTime(b) - dishTime(a)).slice(0, 12), [uploadedDishes]);
  const lists = useMemo(() => dishlists.filter((list) => list.type !== "map" && list.id !== "saved" && Number(list.count || 0) > 0), [dishlists]);
  const tagListFor = (tag) => dishlists.find((list) => list.type === "tag_system" && String(list.name || "").toLowerCase() === tag);

  const outShare = taste.total ? Math.round((taste.out / taste.total) * 100) : 0;
  const stat = (value, label, onClick) => (
    <button type="button" onClick={onClick} className="no-accent-border" style={{ border: 0, background: "transparent", padding: 0, color: tk.text2, fontSize: 14 }}>
      <b style={{ color: tk.text, fontWeight: 800 }}>{Math.max(0, Number(value) || 0)}</b> {label}
    </button>
  );

  return (
    <div style={{ paddingBottom: 24 }}>
      {/* 1. Who */}
      <section style={{ display: "flex", alignItems: "center", gap: 16, margin: "6px 0 18px" }}>
        <div style={{ position: "relative", flex: "none" }}>
          <button
            type="button"
            onClick={() => hasStories && onOpenStories?.()}
            aria-label={it ? "Le tue storie" : "Your stories"}
            className="no-accent-border"
            style={{ width: 84, height: 84, borderRadius: 999, padding: 3, border: 0, background: hasStories ? GREEN : tk.hairlineStrong }}
          >
            <span style={{ display: "block", width: "100%", height: "100%", borderRadius: 999, padding: 3, background: tk.bg }}>
              <span style={{ position: "relative", display: "grid", placeItems: "center", width: "100%", height: "100%", borderRadius: 999, overflow: "hidden", background: tk.surface2, color: tk.text, fontSize: 28, fontWeight: 800 }}>
                {photoURL ? <img src={photoURL} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "center", display: "block" }} /> : (displayName || "U").charAt(0).toUpperCase()}
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={onAddStory}
            aria-label={it ? "Aggiungi storia" : "Add story"}
            className="no-accent-border"
            style={{ position: "absolute", right: -2, bottom: -2, width: 28, height: 28, borderRadius: 999, border: `3px solid ${tk.bg}`, background: tk.text, color: tk.bg, display: "grid", placeItems: "center", padding: 0 }}
          >
            <Plus size={15} strokeWidth={3} />
          </button>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: 25, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.1, color: tk.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{displayName}</h1>
          {bio ? <p style={{ margin: "5px 0 0", fontSize: 13.5, lineHeight: 1.35, color: tk.text2, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", whiteSpace: "pre-wrap" }}>{bio}</p> : null}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", marginTop: 9 }}>
            {stat(counts?.uploaded, it ? "piatti" : "dishes", () => onSelectDishlist?.("uploaded"))}
            {stat(counts?.followers, "follower", () => onOpenConnections?.("followers"))}
            {stat(counts?.following, it ? "seguiti" : "following", () => onOpenConnections?.("following"))}
          </div>
        </div>
      </section>

      {/* 2. Taste at a glance */}
      {taste.total ? (
        <section style={{ marginBottom: 28, padding: 16, borderRadius: 22, background: tk.surface, border: `1px solid ${tk.hairline}` }}>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.09em", textTransform: "uppercase", color: tk.text3 }}>{it ? "Il tuo gusto" : "Your taste"}</div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontSize: 14, fontWeight: 750 }}>
            <span style={{ color: "#ff7a7a" }}>{it ? "Fuori" : "Out"} {outShare}%</span>
            <span style={{ color: "#ffc85a" }}>{it ? "A casa" : "At home"} {100 - outShare}%</span>
          </div>
          <div style={{ display: "flex", height: 8, borderRadius: 999, overflow: "hidden", marginTop: 7, background: tk.surface2 }}>
            <span style={{ width: `${outShare}%`, background: RED }} />
            <span style={{ flex: 1, background: AMBER }} />
          </div>
          {taste.tags.length ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginTop: 14 }}>
              {taste.tags.map(([tag, count]) => {
                const list = tagListFor(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => list && onSelectDishlist?.(list.id)}
                    className="no-accent-border"
                    style={{ height: 32, padding: "0 12px", borderRadius: 999, border: `1px solid ${tk.hairlineStrong}`, background: tk.surface2, color: tk.text, fontSize: 13.5, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6, textTransform: "capitalize" }}
                  >
                    {t ? t(tag) : tag}
                    <span style={{ fontSize: 12, fontWeight: 700, color: tk.text3 }}>{count}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
          {taste.cities.length ? (
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px 14px", marginTop: 14, fontSize: 13.5, color: tk.text2 }}>
              <MapPin size={14} color="#ff6b6b" />
              {taste.cities.map(([city, count]) => (
                <span key={city}>
                  <b style={{ color: tk.text, fontWeight: 750 }}>{city}</b> {count}
                </span>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* 3. Classics */}
      {classics.length ? (
        <section style={{ marginBottom: 28 }}>
          <SectionTitle tk={tk} action={it ? "Vedi tutti" : "See all"} onAction={() => onSelectDishlist?.("saved")}>
            {it ? "I tuoi classici" : "Your classics"}
          </SectionTitle>
          <div className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ display: "flex", gap: 10, overflowX: "auto", overscrollBehaviorX: "contain", margin: "0 -16px", padding: "0 16px" }}>
            {classics.map((dish) => (
              <Link key={dish.id} href={dishHref(dish)} className="no-accent-border" style={{ width: 138, flex: "none", textDecoration: "none", color: tk.text }}>
                <Photo dish={dish} tk={tk} radius={18} style={{ width: "100%", aspectRatio: "4 / 5", border: `1.5px solid ${isRestaurantDish(dish) ? RED : AMBER}` }} />
                <div style={{ marginTop: 7, fontSize: 14, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{dish.name}</div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* 4. Lists */}
      <section style={{ marginBottom: 28 }}>
        <SectionTitle tk={tk}>{it ? "Le tue liste" : "Your lists"}</SectionTitle>
        <div style={{ borderRadius: 22, background: tk.surface, border: `1px solid ${tk.hairline}`, overflow: "hidden" }}>
          {[
            { key: "__map", map: true },
            ...(allListsOpen ? lists : lists.slice(0, LIST_PREVIEW)).map((list) => ({ key: list.id, list })),
            ...(lists.length > LIST_PREVIEW ? [{ key: "__more", more: true }] : []),
            { key: "__new", create: true },
          ].map((row, index) => {
            const border = index ? `1px solid ${tk.hairline}` : "none";
            if (row.map) {
              return (
                <button key={row.key} type="button" onClick={onOpenMap} className="no-accent-border" style={{ width: "100%", display: "flex", alignItems: "center", gap: 14, padding: "12px 14px", border: 0, borderTop: border, background: "transparent", color: tk.text, textAlign: "left" }}>
                  <span style={{ width: 52, height: 52, flex: "none", borderRadius: 13, display: "grid", placeItems: "center", background: "rgba(230,70,70,0.14)", color: "#ff6b6b" }}>
                    <MapIcon size={20} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 15.5, fontWeight: 750 }}>{it ? "Mappa" : "Map"}</span>
                    <span style={{ display: "block", marginTop: 2, fontSize: 12.5, color: tk.text3 }}>{restaurantGroupsCount} {it ? "ristoranti" : "restaurants"}</span>
                  </span>
                  <ChevronRight size={18} color={tk.text3} />
                </button>
              );
            }
            if (row.more) {
              return (
                <button key={row.key} type="button" onClick={() => setAllListsOpen((open) => !open)} className="no-accent-border" style={{ width: "100%", padding: "13px 14px", border: 0, borderTop: border, background: "transparent", color: tk.text2, fontSize: 14.5, fontWeight: 700, textAlign: "center" }}>
                  {allListsOpen ? (it ? "Mostra meno" : "Show less") : it ? `Mostra tutte (${lists.length})` : `Show all (${lists.length})`}
                </button>
              );
            }
            if (row.create) {
              return (
                <button key={row.key} type="button" onClick={onCreateDishlist} className="no-accent-border" style={{ width: "100%", display: "flex", alignItems: "center", gap: 14, padding: "12px 14px", border: 0, borderTop: border, background: "transparent", color: tk.text2, textAlign: "left" }}>
                  <span style={{ width: 52, height: 52, flex: "none", borderRadius: 13, display: "grid", placeItems: "center", border: `1.5px dashed ${tk.hairlineStrong}` }}>
                    <Plus size={18} />
                  </span>
                  <span style={{ fontSize: 15, fontWeight: 700 }}>{it ? "Nuova lista" : "New list"}</span>
                </button>
              );
            }
            const { list } = row;
            const previews = (list.dishes || []).filter((dish) => hasDishMedia(dish)).slice(0, 1);
            return (
              <button key={row.key} type="button" onClick={() => onSelectDishlist?.(list.id)} className="no-accent-border" style={{ width: "100%", display: "flex", alignItems: "center", gap: 14, padding: "12px 14px", border: 0, borderTop: border, background: "transparent", color: tk.text, textAlign: "left" }}>
                <span style={{ position: "relative", width: 52, height: 52, flex: "none" }}>
                  {previews.length ? (
                    <Photo dish={previews[0]} tk={tk} radius={13} style={{ position: "absolute", inset: 0 }} />
                  ) : (
                    <span style={{ position: "absolute", inset: 0, borderRadius: 12, display: "grid", placeItems: "center", background: tk.surface2, color: tk.text3 }}>
                      <UtensilsCrossed size={18} />
                    </span>
                  )}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 15.5, fontWeight: 750, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textTransform: list.type === "tag_system" ? "capitalize" : "none" }}>{t ? t(list.name || "") : list.name}</span>
                  <span style={{ display: "block", marginTop: 2, fontSize: 12.5, color: tk.text3 }}>{Number(list.count || 0)} {it ? "piatti" : "dishes"}</span>
                </span>
                <ChevronRight size={18} color={tk.text3} />
              </button>
            );
          })}
        </div>
      </section>

      {/* 5. Lately */}
      {recent.length ? (
        <section>
          <SectionTitle tk={tk} action={it ? "Vedi tutti" : "See all"} onAction={() => onSelectDishlist?.("uploaded")}>
            {it ? "Ultimi piatti" : "Latest dishes"}
          </SectionTitle>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 4, borderRadius: 18, overflow: "hidden" }}>
            {recent.map((dish) => (
              <Link key={dish.id} href={dishHref(dish)} className="no-accent-border" style={{ display: "block", position: "relative" }}>
                <Photo dish={dish} tk={tk} radius={0} style={{ width: "100%", aspectRatio: "1 / 1" }} />
                <span style={{ position: "absolute", left: 7, bottom: 7, width: 8, height: 8, borderRadius: 999, background: isRestaurantDish(dish) ? RED : AMBER, boxShadow: "0 0 0 2px rgba(0,0,0,0.35)" }} />
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

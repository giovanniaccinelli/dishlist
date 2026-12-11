"use client";

import { memo, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { arrayRemove, arrayUnion, doc, getDoc, updateDoc } from "firebase/firestore";
import { Check, MapPin, Plus } from "lucide-react";
import { db } from "../app/lib/firebase";
import { deleteFollowActivity, getFollowingForUser, recordFollowActivity } from "../app/lib/firebaseHelpers";
import { getDishImageUrl } from "../app/lib/dishImage";
import { hasDishMedia } from "../app/lib/dishContent";
import { trackEvent } from "../app/lib/analytics";
import { SectionHeader } from "./claude/kit";

// Explore > Mix: "Persone da seguire". Mix is the "everything" mode, and the people who eat
// are part of everything; Ristoranti / Ricette stay food only. Each card leads with the
// person's best dish photo, big, so their food is the reason to tap; then name, what they
// eat and where, and Follow right there. Built from the dishes Explore already loaded.

const CARD_WIDTH = 248;
const DAY = 24 * 60 * 60 * 1000;

function ownerId(dish) {
  return String(dish?.owner || dish?.ownerId || dish?.userId || dish?.uploadedBy || dish?.createdBy || "").trim();
}
function ownerName(dish) {
  return String(dish?.ownerName || dish?.userName || dish?.uploadedByName || dish?.createdByName || "").trim();
}
function ownerPhoto(dish) {
  return String(dish?.ownerPhotoURL || dish?.userPhotoURL || dish?.uploadedByPhotoURL || dish?.createdByPhotoURL || "").trim();
}
function dishTime(dish) {
  const value = dish?.createdAt;
  if (!value) return 0;
  if (typeof value?.seconds === "number") return value.seconds * 1000;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}
function isRestaurant(dish) {
  return String(dish?.dishMode || "").toLowerCase() === "restaurant";
}
function cityOf(dish) {
  const direct = dish?.restaurantCity || dish?.city || "";
  if (direct) return String(direct).trim();
  const address = String(dish?.restaurant?.address || dish?.restaurantAddress || dish?.address || "");
  const parts = address.split(",").map((part) => part.replace(/\d+/g, "").replace(/\b[A-Z]{2}\b/g, "").trim()).filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 2] : "";
}
function top(map) {
  let best = "";
  let bestCount = 0;
  map.forEach((count, key) => {
    if (count > bestCount) {
      best = key;
      bestCount = count;
    }
  });
  return best;
}

export function buildPeople(dishes = [], excludeIds = new Set()) {
  const byOwner = new Map();
  dishes.forEach((dish) => {
    const id = ownerId(dish);
    if (!id || excludeIds.has(id) || !hasDishMedia(dish)) return;
    if (!byOwner.has(id)) byOwner.set(id, []);
    byOwner.get(id).push(dish);
  });
  const now = Date.now();
  const people = [];
  byOwner.forEach((list, id) => {
    if (list.length < 3) return;
    const named = list.find((dish) => ownerName(dish)) || list[0];
    const name = ownerName(named);
    if (!name || name === "Unknown") return;
    const sorted = [...list].sort((a, b) => Number(b.saves || 0) - Number(a.saves || 0) || dishTime(b) - dishTime(a));
    const cities = new Map();
    const tags = new Map();
    let out = 0;
    let recent = 0;
    let saves = 0;
    list.forEach((dish) => {
      if (isRestaurant(dish)) {
        out += 1;
        const city = cityOf(dish);
        if (city) cities.set(city, (cities.get(city) || 0) + 1);
      }
      (Array.isArray(dish.tags) ? dish.tags : []).forEach((tag) => {
        const key = String(tag || "").toLowerCase().trim();
        if (key) tags.set(key, (tags.get(key) || 0) + 1);
      });
      if (now - dishTime(dish) < 30 * DAY) recent += 1;
      saves += Number(dish.saves || 0);
    });
    people.push({
      id,
      name,
      photo: ownerPhoto(list.find((dish) => ownerPhoto(dish)) || named),
      cover: sorted[0],
      count: list.length,
      out,
      home: list.length - out,
      city: top(cities),
      tags: Array.from(tags.entries()).sort((x, y) => y[1] - x[1]).map(([tag]) => tag),
      score: list.length + recent * 3 + saves / 4,
    });
  });
  return people.sort((a, b) => b.score - a.score).slice(0, 10);
}

// Vibe tags say little about someone's taste; prefer food tags (pasta, pesce, italiano...).
const VIBE_TAGS = new Set(["easy", "quick", "fancy", "cheat", "budget", "premium", "delivery", "light", "fit", "comfort", "summer", "winter", "fresh", "gourmet", "carb heavy", "low carb", "high protein"]);

// Person card: boxed (reads as a person, not a dish tile). Best dish as the cover with their
// face and name; under it two food chips with their icons, the city in red, and a compact
// green Follow pill.
const PersonCard = memo(function PersonCard({ person, photo, tk, t, lang, following, onFollow, getTagIcon }) {
  const cover = getDishImageUrl(person.cover, "thumb");
  const foodTags = person.tags.filter((tag) => !VIBE_TAGS.has(tag));
  const chips = (foodTags.length ? foodTags : person.tags).slice(0, 2);
  return (
    <div style={{ width: CARD_WIDTH, flex: "none", display: "flex", flexDirection: "column", borderRadius: 24, overflow: "hidden", background: tk.surface, border: `1px solid ${tk.hairline}` }}>
      <Link href={`/profile/${encodeURIComponent(person.id)}`} onClick={() => trackEvent("explore_people_open", { person: person.id })} className="no-accent-border" style={{ display: "block", position: "relative", height: 190, textDecoration: "none" }}>
        <img src={cover} alt={person.cover?.name || ""} loading="lazy" decoding="async" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
        <span style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0) 40%, rgba(0,0,0,0.82) 100%)" }} />
        <span style={{ position: "absolute", left: 12, right: 12, bottom: 12, display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ width: 46, height: 46, flex: "none", borderRadius: 999, overflow: "hidden", border: "2px solid #fff", background: "#2a2a2f", display: "grid", placeItems: "center", color: "#fff", fontWeight: 800, fontSize: 18 }}>
            {photo || person.photo ? <img src={photo || person.photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : person.name.charAt(0).toUpperCase()}
          </span>
          <span style={{ minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 16.5, fontWeight: 800, color: "#fff", letterSpacing: "-0.01em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{person.name}</span>
            <span style={{ display: "block", fontSize: 12.5, color: "rgba(255,255,255,0.78)" }}>
              {person.count} {lang === "it" ? "piatti" : "dishes"}
            </span>
          </span>
        </span>
      </Link>
      <div style={{ padding: "12px 12px 12px", display: "flex", flexDirection: "column", gap: 11 }}>
        <div style={{ display: "flex", gap: 6, minHeight: 28, overflow: "hidden" }}>
          {chips.map((tag) => (
            <span key={tag} style={{ display: "inline-flex", alignItems: "center", gap: 5, height: 28, padding: "0 10px", borderRadius: 999, background: tk.surface2, border: `1px solid ${tk.hairline}`, color: tk.text, fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap", textTransform: "capitalize" }}>
              {getTagIcon ? (
                <span className="pr-chip-icon" style={{ width: 16, height: 16, flex: "none", display: "inline-grid", placeItems: "center", overflow: "hidden" }}>{getTagIcon(tag)}</span>
              ) : null}
              {t ? t(tag) : tag}
            </span>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          {person.city ? (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, minWidth: 0, fontSize: 13, fontWeight: 700, color: "#ff7a7a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              <MapPin size={14} strokeWidth={2.4} style={{ flex: "none" }} />
              {person.city}
            </span>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={() => onFollow(person)}
            aria-pressed={following}
            className="no-accent-border"
            style={{
              flex: "none", height: 32, padding: "0 13px", borderRadius: 999, display: "inline-flex", alignItems: "center", gap: 5, fontSize: 13.5, fontWeight: 800,
              border: following ? `1px solid ${tk.hairlineStrong}` : "1px solid rgba(43,211,107,0.55)",
              background: following ? "transparent" : "rgba(43,211,107,0.14)",
              color: following ? tk.text2 : "#3ee07c",
            }}
          >
            {following ? <Check size={14} strokeWidth={3} /> : <Plus size={14} strokeWidth={3} />}
            {following ? (lang === "it" ? "Segui già" : "Following") : lang === "it" ? "Segui" : "Follow"}
          </button>
        </div>
      </div>
    </div>
  );
});

export default function PeopleRail({ dishes = [], user, tk, t, language = "it", onRequireAuth, getTagIcon }) {
  const lang = language === "en" ? "en" : "it";
  const [followingIds, setFollowingIds] = useState(null);
  const [justFollowed, setJustFollowed] = useState(() => new Set());

  useEffect(() => {
    let active = true;
    if (!user?.uid) {
      setFollowingIds(new Set());
      return undefined;
    }
    getFollowingForUser(user.uid)
      .then((list) => {
        if (!active) return;
        const ids = (Array.isArray(list) ? list : []).map((entry) => (typeof entry === "string" ? entry : entry?.id || entry?.uid)).filter(Boolean);
        setFollowingIds(new Set(ids));
      })
      .catch(() => active && setFollowingIds(new Set()));
    return () => {
      active = false;
    };
  }, [user?.uid]);

  // People already followed when the page opened are left out; ones followed here stay
  // visible (with "Segui già") so the row doesn't jump.
  const people = useMemo(() => {
    if (!followingIds) return [];
    const exclude = new Set(followingIds);
    if (user?.uid) exclude.add(user.uid);
    return buildPeople(dishes, exclude);
  }, [dishes, followingIds, user?.uid]);

  // Dishes rarely carry the owner's photo: read it from each person's profile (max 10 reads).
  const [photos, setPhotos] = useState({});
  useEffect(() => {
    let active = true;
    const missing = people.filter((person) => !person.photo && photos[person.id] === undefined);
    if (!missing.length) return undefined;
    Promise.all(
      missing.map((person) =>
        getDoc(doc(db, "users", person.id))
          .then((snap) => [person.id, String(snap.data()?.photoURL || snap.data()?.profilePhotoURL || "")])
          .catch(() => [person.id, ""])
      )
    ).then((entries) => {
      if (active) setPhotos((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
    });
    return () => {
      active = false;
    };
  }, [people]); // eslint-disable-line react-hooks/exhaustive-deps

  const follow = async (person) => {
    if (!user?.uid) {
      onRequireAuth?.();
      return;
    }
    const already = justFollowed.has(person.id);
    setJustFollowed((prev) => {
      const next = new Set(prev);
      if (already) next.delete(person.id);
      else next.add(person.id);
      return next;
    });
    try {
      await updateDoc(doc(db, "users", person.id), {
        followers: already ? arrayRemove(user.uid) : arrayUnion(user.uid),
        [`followersSince.${user.uid}`]: already ? null : Date.now(),
      });
      await updateDoc(doc(db, "users", user.uid), {
        following: already ? arrayRemove(person.id) : arrayUnion(person.id),
        [`followingSince.${person.id}`]: already ? null : Date.now(),
      });
      if (already) await deleteFollowActivity(user.uid, person.id);
      else await recordFollowActivity(user.uid, person.id);
      getFollowingForUser(user.uid, { force: true }).catch(() => {});
      trackEvent(already ? "explore_people_unfollow" : "explore_people_follow", { person: person.id });
    } catch {
      setJustFollowed((prev) => {
        const next = new Set(prev);
        if (already) next.add(person.id);
        else next.delete(person.id);
        return next;
      });
    }
  };

  if (!people.length) return null;
  return (
    <section style={{ marginBottom: 28 }}>
      {/* Tag icons come in different sizes (some are images): pin them to 16px in the chips. */}
      <style>{`.pr-chip-icon > *, .pr-chip-icon svg, .pr-chip-icon img { width: 16px !important; height: 16px !important; min-width: 0 !important; font-size: 14px !important; line-height: 1 !important; }`}</style>
      <SectionHeader tk={tk} title={lang === "it" ? "Persone da seguire" : "People to follow"} action={lang === "it" ? "Vedi tutti" : "See all"} onAction={() => { window.location.href = "/dishlists?search=1"; }} />
      <div className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ display: "flex", alignItems: "flex-start", gap: 12, overflowX: "auto", overflowY: "hidden", overscrollBehaviorX: "contain", WebkitOverflowScrolling: "touch", margin: "0 -16px", padding: "0 16px 6px" }}>
        {people.map((person) => (
          <PersonCard key={person.id} person={person} photo={photos[person.id]} getTagIcon={getTagIcon} tk={tk} t={t} lang={lang} following={justFollowed.has(person.id)} onFollow={follow} />
        ))}
      </div>
    </section>
  );
}

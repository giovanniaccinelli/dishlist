"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Check, Heart, Pencil, RotateCcw, UserPlus, X } from "lucide-react";
import { useAuth } from "../app/lib/auth";
import { useLanguage } from "./LanguageProvider";
import { loadExploreData } from "../app/lib/backgroundPreload";
import { getUsersByIds, normalizeProfilePhotoURL, saveDishToUserList } from "../app/lib/firebaseHelpers";
import { DEFAULT_DISH_IMAGE, getDishImageUrl } from "../app/lib/dishImage";
import { hasDishMedia } from "../app/lib/dishContent";
import { hapticImpact, hapticSelection, hapticSuccess } from "../app/lib/haptics";
import { OptionGlyph } from "./FoodIcons";
import { parseCity } from "./RestaurantExplore";
import {
  cleanFoodProfileAnswers,
  describeFoodProfile,
  followUserFromFoodProfile,
  getAllLoveOptions,
  getCravingPhotoRule,
  getProfileChips,
  getVisibleQuestions,
  pickDishesForProfile,
  rankOwnersForProfile,
  saveFoodProfile,
  setPendingFoodProfileActions,
} from "../app/lib/foodProfile";

const TILE_COLORS = ["#FF4D5E", "#FFB020", "#2BD36B", "#3FB5FF", "#8E7CFF", "#FF7A1A"];
const GREEN = "#2BD36B";
const RED = "#FF3B4E";
const SPRING = { type: "spring", stiffness: 380, damping: 30 };

const roundButton = { width: 40, height: 40, borderRadius: 999, flex: "none", display: "grid", placeItems: "center", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7", backdropFilter: "blur(12px)" };

// Two big blurred colour fields behind everything; they change colour with each screen.
// Soft colour light in two corners. Plain radial gradients (no blur filter: on iPhone a
// blurred shape gets clipped at its layer edge and shows hard, cut-off borders).
const hexAlpha = (hex, alpha) => `${hex}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`;
function Glows({ color, second }) {
  const other = second || color;
  return (
    <div aria-hidden style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
      <AnimatePresence initial={false}>
        <motion.div
          key={`${color}-${other}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.6, ease: "easeOut" }}
          style={{
            position: "absolute",
            inset: 0,
            background: [
              `radial-gradient(90% 55% at 0% 0%, ${hexAlpha(color, 0.34)} 0%, ${hexAlpha(color, 0.14)} 40%, ${hexAlpha(color, 0)} 75%)`,
              `radial-gradient(85% 50% at 100% 100%, ${hexAlpha(other, 0.22)} 0%, ${hexAlpha(other, 0.08)} 42%, ${hexAlpha(other, 0)} 75%)`,
            ].join(", "),
          }}
        />
      </AnimatePresence>
    </div>
  );
}

function Progress({ total, index, color }) {
  return (
    <div style={{ display: "flex", gap: 4 }}>
      {Array.from({ length: total }).map((_, i) => (
        <span key={i} style={{ position: "relative", flex: 1, height: 5, borderRadius: 999, background: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
          <motion.span
            initial={false}
            animate={{ scaleX: i <= index ? 1 : 0 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            style={{ position: "absolute", inset: 0, transformOrigin: "left", background: color, boxShadow: `0 0 10px ${color}` }}
          />
        </span>
      ))}
    </div>
  );
}

// The profile building up while you answer: one chip per answer.
function ProfileStrip({ chips, it }) {
  const scrollRef = useRef(null);
  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTo({ left: node.scrollWidth, behavior: "smooth" });
  }, [chips.length]);
  return (
    <div style={{ marginTop: 14, minHeight: 34 }}>
      {chips.length ? (
        <div ref={scrollRef} className="scrollbar-hide" style={{ display: "flex", gap: 6, overflowX: "auto", margin: "0 -18px", padding: "0 18px", maskImage: "linear-gradient(to right, transparent, #000 18px, #000 calc(100% - 18px), transparent)", WebkitMaskImage: "linear-gradient(to right, transparent, #000 18px, #000 calc(100% - 18px), transparent)" }}>
          <AnimatePresence initial={false}>
            {chips.map((chip) => (
              <motion.span
                key={chip.key}
                layout
                initial={{ opacity: 0, scale: 0.6, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.6 }}
                transition={{ type: "spring", stiffness: 500, damping: 28 }}
                style={{
                  flex: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  height: 30,
                  padding: "0 11px 0 8px",
                  borderRadius: 999,
                  background: chip.negative ? `${RED}26` : "rgba(255,255,255,0.1)",
                  border: `1px solid ${chip.negative ? `${RED}88` : "rgba(255,255,255,0.14)"}`,
                  color: chip.negative ? "#ffc2c8" : "#f5f5f7",
                  fontSize: 12.5,
                  fontWeight: 750,
                  whiteSpace: "nowrap",
                }}
              >
                <span style={{ display: "inline-grid", placeItems: "center" }}><OptionGlyph option={chip} size={14} /></span>
                {chip.label}
              </motion.span>
            ))}
          </AnimatePresence>
        </div>
      ) : (
        <div style={{ height: 30, display: "flex", alignItems: "center", fontSize: 12.5, fontWeight: 700, color: "rgba(245,245,247,0.4)" }}>
          {it ? "Il tuo profilo si costruisce qui, risposta dopo risposta." : "Your profile builds up here, answer by answer."}
        </div>
      )}
    </div>
  );
}

// Full-width answer: emoji block, label, optional second line.
function RowOption({ option, lang, selected, index, onClick, multi = false, accent = GREEN }) {
  const color = option.color || accent;
  return (
    <motion.button
      type="button"
      onClick={onClick}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0, scale: selected ? 1.015 : 1 }}
      transition={{ ...SPRING, delay: 0.05 + index * 0.045 }}
      whileTap={{ scale: 0.97 }}
      className="no-accent-border"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        width: "100%",
        minHeight: 70,
        padding: "11px 14px 11px 11px",
        borderRadius: 22,
        textAlign: "left",
        background: selected ? `${color}2e` : "rgba(255,255,255,0.055)",
        border: `1.5px solid ${selected ? color : "rgba(255,255,255,0.09)"}`,
        boxShadow: selected ? `0 14px 36px ${color}40, inset 0 0 0 1px ${color}55` : "none",
        color: "#f5f5f7",
        transition: "background 160ms ease, border-color 160ms ease, box-shadow 200ms ease",
      }}
    >
      <span style={{ width: 48, height: 48, borderRadius: 16, flex: "none", display: "grid", placeItems: "center", background: `${color}30`, border: `1px solid ${color}66`, lineHeight: 1 }}><OptionGlyph option={option} size={26} color={color} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 16.5, fontWeight: 800, letterSpacing: "-0.015em", lineHeight: 1.2 }}>{option[lang]}</span>
        {option.sub ? <span style={{ display: "block", marginTop: 3, fontSize: 13.5, fontWeight: 600, color: "rgba(245,245,247,0.55)", lineHeight: 1.25 }}>{option.sub[lang]}</span> : null}
      </span>
      <AnimatePresence>
        {selected ? (
          <motion.span
            key="check"
            initial={{ scale: 0, rotate: -40 }}
            animate={{ scale: 1, rotate: 0 }}
            exit={{ scale: 0 }}
            transition={{ type: "spring", stiffness: 600, damping: 22 }}
            style={{ width: 26, height: 26, borderRadius: 999, flex: "none", display: "grid", placeItems: "center", background: color, color: "#0b0b0c" }}
          >
            <Check size={16} strokeWidth={3.2} />
          </motion.span>
        ) : multi ? (
          <span style={{ width: 26, height: 26, borderRadius: 999, flex: "none", border: "1.5px solid rgba(255,255,255,0.22)" }} />
        ) : null}
      </AnimatePresence>
    </motion.button>
  );
}

// Two-column card with a big emoji (multi choice).
function GridOption({ option, lang, selected, index, accent, onClick, dimmed, compact }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: dimmed ? 0.5 : 1, y: 0, scale: selected ? 0.97 : 1 }}
      transition={{ ...SPRING, delay: 0.04 + index * 0.035 }}
      whileTap={{ scale: 0.94 }}
      className="no-accent-border"
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: compact ? 7 : 10,
        minHeight: compact ? 84 : 96,
        padding: compact ? "11px 10px 10px" : "13px 13px 12px",
        borderRadius: compact ? 18 : 22,
        textAlign: "left",
        background: selected ? `${accent}2e` : "rgba(255,255,255,0.055)",
        border: `1.5px solid ${selected ? accent : "rgba(255,255,255,0.09)"}`,
        boxShadow: selected ? `0 12px 30px ${accent}40` : "none",
        color: "#f5f5f7",
        transition: "background 160ms ease, border-color 160ms ease",
      }}
    >
      <OptionGlyph option={option} size={compact ? 25 : 30} color={accent} />
      <span style={{ fontSize: compact ? 13 : 15, fontWeight: 800, letterSpacing: "-0.015em", lineHeight: 1.18 }}>{option[lang]}</span>
      <AnimatePresence>
        {selected ? (
          <motion.span
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0 }}
            transition={{ type: "spring", stiffness: 600, damping: 20 }}
            style={{ position: "absolute", top: compact ? 8 : 10, right: compact ? 8 : 10, width: compact ? 20 : 24, height: compact ? 20 : 24, borderRadius: 999, display: "grid", placeItems: "center", background: accent, color: "#0b0b0c" }}
          >
            <Check size={compact ? 13 : 15} strokeWidth={3.2} />
          </motion.span>
        ) : null}
      </AnimatePresence>
    </motion.button>
  );
}

const TILE_STYLE_KEY = "dishlist:food-profile:tile-style";

// Dish photo tile for "what could you eat forever". In the icon version (iconMode) the
// drawn icon takes the photo's place: big, centred, on a coloured glow.
function PhotoTile({ option, lang, photo, selected, index, accent, onClick, iconMode = false }) {
  const fallback = TILE_COLORS[index % TILE_COLORS.length];
  if (iconMode) photo = null;
  return (
    <motion.button
      type="button"
      onClick={onClick}
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: selected ? 0.95 : 1 }}
      transition={{ ...SPRING, delay: 0.04 + index * 0.03 }}
      whileTap={{ scale: 0.9 }}
      className="no-accent-border"
      style={{
        position: "relative",
        aspectRatio: "0.85",
        borderRadius: 20,
        overflow: "hidden",
        padding: 0,
        border: 0,
        background: photo
          ? "#111"
          : iconMode
            ? `radial-gradient(75% 60% at 50% 40%, ${fallback}55, ${fallback}14 62%, #141416 100%)`
            : `linear-gradient(150deg, ${fallback}66, #17171a)`,
        boxShadow: selected ? `0 0 0 3px ${accent}, 0 12px 30px ${accent}77` : "0 0 0 1px rgba(255,255,255,0.08)",
        transition: "box-shadow 180ms ease",
      }}
    >
      {photo ? (
        <motion.img
          src={photo}
          alt=""
          animate={{ scale: selected ? 1.1 : 1 }}
          transition={{ duration: 0.35 }}
          className="no-accent-border"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      ) : (
        <motion.span
          animate={{ scale: selected ? 1.12 : 1 }}
          transition={SPRING}
          style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", paddingBottom: iconMode ? 22 : 18, filter: iconMode ? "drop-shadow(0 8px 14px rgba(0,0,0,0.45))" : undefined }}
        >
          <OptionGlyph option={option} size={iconMode ? 54 : 40} />
        </motion.span>
      )}
      <span style={{ position: "absolute", inset: 0, background: selected ? `linear-gradient(to top, ${accent}ee, ${accent}22 ${iconMode ? 45 : 60}%)` : iconMode ? "linear-gradient(to top, rgba(0,0,0,0.55), rgba(0,0,0,0) 40%)" : "linear-gradient(to top, rgba(0,0,0,0.85), rgba(0,0,0,0) 58%)", transition: "background 200ms ease" }} />
      <span style={{ position: "absolute", left: 9, right: 9, bottom: 8, textAlign: "left", color: "#fff", fontSize: 13.5, fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.1, textShadow: "0 1px 8px rgba(0,0,0,0.5)" }}>
        {photo ? <span style={{ display: "block", marginBottom: 3 }}><OptionGlyph option={option} size={13} /></span> : null}
        <span style={{ display: "block", fontSize: photo ? 13 : undefined, letterSpacing: photo ? "-0.03em" : undefined }}>{option[lang]}</span>
      </span>
      <AnimatePresence>
        {selected ? (
          <motion.span
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0 }}
            transition={{ type: "spring", stiffness: 600, damping: 20 }}
            style={{ position: "absolute", top: 8, right: 8, width: 26, height: 26, borderRadius: 999, display: "grid", placeItems: "center", background: "#fff", color: accent, boxShadow: "0 4px 12px rgba(0,0,0,0.35)" }}
          >
            <Check size={16} strokeWidth={3.4} />
          </motion.span>
        ) : null}
      </AnimatePresence>
    </motion.button>
  );
}

// "Don't like" tile: picking it crosses it out.
function VetoTile({ option, lang, selected, index, onClick }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      initial={{ opacity: 0, y: 12 }}
      animate={selected ? { opacity: 1, y: 0, x: [0, -4, 4, -2, 2, 0] } : { opacity: 1, y: 0, x: 0 }}
      transition={selected ? { x: { duration: 0.3 }, default: { ...SPRING, delay: 0.04 + index * 0.03 } } : { ...SPRING, delay: 0.04 + index * 0.03 }}
      whileTap={{ scale: 0.93 }}
      className="no-accent-border"
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 7,
        height: 92,
        padding: "8px 6px",
        borderRadius: 20,
        background: selected ? `${RED}30` : "rgba(255,255,255,0.055)",
        border: `1.5px solid ${selected ? RED : "rgba(255,255,255,0.09)"}`,
        boxShadow: selected ? `0 10px 26px ${RED}44` : "none",
        color: "#f5f5f7",
        transition: "background 160ms ease, border-color 160ms ease",
      }}
    >
      <span style={{ position: "relative", fontSize: 30, lineHeight: 1, filter: selected ? "grayscale(0.6)" : "none" }}>
        <OptionGlyph option={option} size={30} />
        <motion.span
          initial={false}
          animate={{ scaleX: selected ? 1 : 0 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          style={{ position: "absolute", left: -6, right: -6, top: "48%", height: 3, borderRadius: 3, background: RED, transform: "rotate(-35deg)", transformOrigin: "left", boxShadow: "0 0 0 1.5px #1a0a0c" }}
        />
      </span>
      <span style={{ fontSize: 13, fontWeight: 800, textAlign: "center", lineHeight: 1.15, color: selected ? "#ffb3bb" : "#f5f5f7", textDecoration: selected ? "line-through" : "none", textDecorationThickness: 2 }}>{option[lang]}</span>
    </motion.button>
  );
}

// Finds a real photo for each "loves" option among public dishes.
function buildCravingPhotos(dishes, options) {
  const withPhoto = dishes.filter((dish) => hasDishMedia(dish));
  const used = new Set();
  const map = {};
  options.forEach((option) => {
    const { words, not = [] } = getCravingPhotoRule(option.value);
    const rank = (dish) => {
      const name = String(dish?.name || "").toLowerCase();
      if (not.some((word) => name.includes(word))) return -1;
      return words.findIndex((word) => name.includes(word));
    };
    const match = withPhoto
      .filter((dish) => !used.has(dish.id) && rank(dish) >= 0)
      .sort((a, b) => rank(a) - rank(b) || Number(b.saves || 0) - Number(a.saves || 0))[0];
    if (match) {
      used.add(match.id);
      map[option.value] = getDishImageUrl(match, "thumb");
    }
  });
  return map;
}

// Cities with the most restaurant dishes, for one-tap choice.
function topCities(dishes) {
  const counts = new Map();
  dishes.forEach((dish) => {
    if (String(dish?.dishMode || "").toLowerCase() !== "restaurant" || !dish?.restaurant) return;
    const city = parseCity(dish.restaurant);
    if (city) counts.set(city, (counts.get(city) || 0) + 1);
  });
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([city]) => city);
}

export default function FoodProfileFlow({ initialProfile = null, onDone, onSkip, context = "settings" }) {
  const { user } = useAuth();
  const { language } = useLanguage();
  const it = language === "it";
  const lang = it ? "it" : "en";

  const [phase, setPhase] = useState(initialProfile?.completedAt ? "result" : "intro");
  const [answers, setAnswers] = useState(() => initialProfile || {});
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const visible = useMemo(() => getVisibleQuestions(answers), [answers]);
  const question = visible[Math.min(index, visible.length - 1)];
  // Taps during the slide to the next question are ignored (a quick second tap would
  // otherwise change the previous answer).
  const advancingRef = useRef(false);

  const [pool, setPool] = useState([]);
  const [profile, setProfile] = useState(initialProfile?.completedAt ? initialProfile : null);
  const [people, setPeople] = useState({ loading: true, list: [] });
  const [savedDishIds, setSavedDishIds] = useState([]);
  const [followed, setFollowed] = useState([]);

  useEffect(() => {
    let cancelled = false;
    loadExploreData()
      .then((data) => {
        if (!cancelled) setPool((data?.allDishes || []).filter((dish) => dish?.isPublic !== false && dish?.owner !== user?.uid));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  const cravingPhotos = useMemo(() => buildCravingPhotos(pool, getAllLoveOptions()), [pool]);
  // Which version of the "eat forever" tiles: dish photos or drawn icons. Remembered on this device.
  const [tileStyle, setTileStyleState] = useState("photo");
  useEffect(() => {
    try {
      if (window.localStorage.getItem(TILE_STYLE_KEY) === "icon") setTileStyleState("icon");
    } catch {}
  }, []);
  const setTileStyle = (value) => {
    setTileStyleState(value);
    try {
      window.localStorage.setItem(TILE_STYLE_KEY, value);
    } catch {}
  };
  const cities = useMemo(() => topCities(pool), [pool]);
  const introPhotos = useMemo(
    () =>
      pool
        .filter((dish) => hasDishMedia(dish))
        .sort((a, b) => Number(b.saves || 0) - Number(a.saves || 0))
        .slice(0, 3)
        .map((dish) => getDishImageUrl(dish, "thumb")),
    [pool]
  );
  // Chips only for questions already passed, so the strip grows as you go.
  const chips = useMemo(() => {
    if (phase !== "questions") return [];
    const passed = new Set(visible.slice(0, index + 1).map((item) => item.id));
    const partial = Object.fromEntries(Object.entries(answers).filter(([key]) => passed.has(key)));
    return getProfileChips(partial, language);
  }, [phase, visible, index, answers, language]);

  const finish = async (finalAnswers) => {
    const cleaned = cleanFoodProfileAnswers(finalAnswers);
    const saved = await saveFoodProfile({ ...cleaned, completedAt: Date.now() }, user?.uid || "");
    hapticSuccess();
    setProfile(saved);
    setAnswers(saved);
    setSavedDishIds([]);
    setFollowed([]);
    setPhase("result");
  };

  const goNext = (nextAnswers = answers) => {
    const nextVisible = getVisibleQuestions(nextAnswers);
    const current = nextVisible.findIndex((item) => item.id === question?.id);
    if (current >= nextVisible.length - 1) {
      advancingRef.current = false;
      finish(nextAnswers);
      return;
    }
    advancingRef.current = true;
    window.setTimeout(() => {
      advancingRef.current = false;
    }, 450);
    setDirection(1);
    setIndex(current + 1);
  };

  const goBack = () => {
    if (index === 0) {
      setPhase(profile ? "result" : "intro");
      return;
    }
    setDirection(-1);
    setIndex((value) => Math.max(0, value - 1));
  };

  const startQuestions = (fromAnswers = answers) => {
    advancingRef.current = false;
    setAnswers(fromAnswers);
    setDirection(fromAnswers && Object.keys(fromAnswers).length ? 1 : -1);
    setIndex(0);
    setPhase("questions");
  };

  // Wipes every answer and starts over from the first question.
  const restart = () => {
    hapticImpact("medium");
    startQuestions({});
  };

  const toggle = (questionId, value, max) => {
    if (advancingRef.current) return;
    hapticSelection();
    setAnswers((prev) => {
      const list = Array.isArray(prev[questionId]) ? prev[questionId] : [];
      if (list.includes(value)) return { ...prev, [questionId]: list.filter((item) => item !== value) };
      if (max && list.length >= max) return { ...prev, [questionId]: [...list.slice(1), value] };
      return { ...prev, [questionId]: [...list, value] };
    });
  };

  const choose = (questionId, value) => {
    if (advancingRef.current) return;
    advancingRef.current = true;
    hapticImpact("light");
    const next = { ...answers, [questionId]: value };
    setAnswers(next);
    window.setTimeout(() => goNext(next), 260);
  };

  // People to follow, once the profile exists.
  useEffect(() => {
    if (phase !== "result" || !profile || !pool.length) return undefined;
    let cancelled = false;
    setPeople({ loading: true, list: [] });
    (async () => {
      try {
        const owners = rankOwnersForProfile(pool, profile, user?.uid || "").slice(0, 6);
        const users = owners.length ? await getUsersByIds(owners.map((owner) => owner.ownerId)) : [];
        const byId = new Map(users.map((person) => [person.id, person]));
        if (!cancelled) setPeople({ loading: false, list: owners.map((owner) => ({ ...owner, user: byId.get(owner.ownerId) })).filter((owner) => owner.user) });
      } catch {
        if (!cancelled) setPeople({ loading: false, list: [] });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [phase, profile, pool, user?.uid]);

  const dishes = useMemo(() => (profile && pool.length ? pickDishesForProfile(pool, profile, 8) : []), [profile, pool]);

  const saveDish = async (dish) => {
    if (!dish || savedDishIds.includes(dish.id)) return;
    hapticImpact("medium");
    setSavedDishIds((prev) => [...prev, dish.id]);
    if (user?.uid) {
      const ok = await saveDishToUserList(user.uid, dish.id, dish).catch(() => false);
      if (!ok) setSavedDishIds((prev) => prev.filter((id) => id !== dish.id));
    } else {
      setPendingFoodProfileActions({ saveDish: { id: dish.id, name: dish.name, owner: dish.owner || "", dishMode: dish.dishMode || "" } });
    }
  };

  const follow = async (ids) => {
    const next = ids.filter((id) => !followed.includes(id));
    if (!next.length) return;
    hapticImpact("light");
    setFollowed((prev) => [...prev, ...next]);
    if (user?.uid) {
      for (const id of next) await followUserFromFoodProfile(user.uid, id);
    } else {
      setPendingFoodProfileActions({ follows: Array.from(new Set([...followed, ...next])) });
    }
  };

  const accent = phase === "questions" ? question?.accent || GREEN : phase === "intro" ? "#FF4D5E" : GREEN;
  const secondGlow = phase === "questions" ? visible[(index + 1) % visible.length]?.accent : "#FFB020";

  const shell = (children) => (
    <div data-no-translate="true" style={{ position: "relative", height: "100dvh", background: "#09090b", color: "#f5f5f7", overflow: "hidden" }}>
      <Glows color={accent} second={secondGlow} />
      {/* Same top line as every page's top nav (globals.css --app-top-nav-offset): in the iOS
          app env(safe-area-inset-*) reads 0, so it alone would put this under the notch. */}
      <div style={{ position: "relative", height: "100%", display: "flex", flexDirection: "column", maxWidth: 480, margin: "0 auto", padding: "var(--app-top-nav-offset) 18px calc(max(env(safe-area-inset-bottom, 0px), 1.5rem) + 8px)" }}>
        {children}
      </div>
    </div>
  );

  const mainButton = (label, onClick, { enabled = true, color = GREEN } = {}) => (
    <motion.button
      type="button"
      whileTap={enabled ? { scale: 0.96 } : undefined}
      disabled={!enabled}
      onClick={onClick}
      className="no-accent-border"
      style={{
        flex: "none",
        height: 58,
        marginTop: 12,
        borderRadius: 20,
        border: enabled ? 0 : "1.5px dashed rgba(255,255,255,0.22)",
        background: enabled ? color : "rgba(255,255,255,0.04)",
        color: enabled ? "#0b0b0c" : "rgba(245,245,247,0.35)",
        fontSize: 17,
        fontWeight: 850,
        letterSpacing: "-0.01em",
        boxShadow: enabled ? `0 14px 36px ${color}66` : "none",
        transition: "background 200ms ease, box-shadow 200ms ease, color 200ms ease",
      }}
    >
      {label}
    </motion.button>
  );

  /* ------------------------------------------------------------------ intro */
  if (phase === "intro") {
    const fan = [
      { rotate: -13, x: -92, y: 22, color: "#FFB020" },
      { rotate: 12, x: 92, y: 22, color: "#FF4D5E" },
      { rotate: 0, x: 0, y: 0, color: GREEN },
    ];
    return shell(
      <>
        <div style={{ display: "flex", justifyContent: "flex-end", minHeight: 40 }}>
          {onSkip ? (
            <button type="button" onClick={onSkip} className="no-accent-border" style={{ ...roundButton, width: "auto", padding: "0 15px", fontSize: 14, fontWeight: 750 }}>
              {it ? "Salta" : "Skip"}
            </button>
          ) : null}
        </div>
        <div style={{ position: "relative", flex: 1, minHeight: 0, display: "grid", placeItems: "center" }}>
          {fan.map((card, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 60, rotate: 0, x: 0 }}
              animate={{ opacity: 1, y: card.y, rotate: card.rotate, x: card.x }}
              transition={{ type: "spring", stiffness: 160, damping: 18, delay: 0.1 + i * 0.12 }}
              style={{ position: "absolute", width: 150, height: 200, borderRadius: 26, overflow: "hidden", border: `2px solid ${card.color}`, boxShadow: `0 20px 60px ${card.color}55`, background: `linear-gradient(160deg, ${card.color}55, #151518)` }}
            >
              {introPhotos[i] ? <img src={introPhotos[i]} alt="" className="no-accent-border" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : null}
            </motion.div>
          ))}
        </div>
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING, delay: 0.35 }}>
          <div style={{ fontSize: 12.5, fontWeight: 850, letterSpacing: "0.14em", textTransform: "uppercase", color: GREEN }}>{it ? "I tuoi gusti" : "Your taste"}</div>
          <h1 style={{ margin: "8px 0 0", fontSize: 38, fontWeight: 850, letterSpacing: "-0.05em", lineHeight: 1.02 }}>
            {it ? "Come mangi, davvero?" : "How do you really eat?"}
          </h1>
          <p style={{ margin: "12px 0 0", fontSize: 16, lineHeight: 1.4, color: "rgba(245,245,247,0.65)" }}>
            {it
              ? "Qualche domanda sulle tue abitudini. Ogni risposta cambia le domande dopo, e alla fine il feed mostra i piatti adatti a te."
              : "A few questions about your habits. Each answer changes the next questions, and in the end your feed shows dishes that fit you."}
          </p>
        </motion.div>
        {mainButton(it ? "Iniziamo" : "Let's go", () => startQuestions(answers))}
      </>
    );
  }

  /* ------------------------------------------------------------------ question */
  if (phase === "questions" && question) {
    const copy = question[lang] || {};
    const value = answers[question.id];
    const list = Array.isArray(value) ? value : [];
    const isList = ["photos", "veto", "grid", "multi"].includes(question.type);
    const enough = list.length >= (question.min || 0);
    let label = it ? "Avanti" : "Continue";
    let enabled = true;
    let color = question.accent;
    if (isList) {
      enabled = enough;
      if (list.length === 0 && question.noneLabel) {
        label = question.noneLabel[lang];
        color = "#f5f5f7";
      } else if (!enough) label = it ? `Ancora ${question.min - list.length}` : `${question.min - list.length} more`;
    }
    if (question.type === "city" && !String(value || "").trim()) {
      label = it ? "Salta" : "Skip";
      color = "#f5f5f7";
    }
    return shell(
      <>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button type="button" onClick={goBack} aria-label="Back" className="no-accent-border" style={roundButton}>
            <ArrowLeft size={18} />
          </button>
          <div style={{ flex: 1 }}>
            <Progress total={visible.length} index={index} color={question.accent} />
          </div>
          {index > 0 ? (
            <motion.button type="button" whileTap={{ scale: 0.92 }} onClick={restart} aria-label={it ? "Ricomincia" : "Start over"} className="no-accent-border" style={{ ...roundButton, width: "auto", padding: "0 12px", gap: 6, display: "flex", fontSize: 13, fontWeight: 800 }}>
              <RotateCcw size={15} strokeWidth={2.5} />
              {it ? "Da capo" : "Restart"}
            </motion.button>
          ) : null}
          {onSkip ? (
            <button type="button" onClick={onSkip} aria-label={it ? "Chiudi" : "Close"} className="no-accent-border" style={roundButton}>
              <X size={17} />
            </button>
          ) : null}
        </div>
        <ProfileStrip chips={chips} it={it} />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={question.id}
            initial={{ x: direction * 60, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: direction * -60, opacity: 0, transition: { duration: 0.15 } }}
            transition={SPRING}
            style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}
          >
            <h2 style={{ margin: "18px 0 0", fontSize: 29, fontWeight: 850, letterSpacing: "-0.045em", lineHeight: 1.07 }}>{copy.title}</h2>
            {copy.hint ? <p style={{ margin: "8px 0 0", fontSize: 14.5, fontWeight: 650, color: question.accent }}>{copy.hint}</p> : null}
            {question.type === "photos" ? (
              // Two versions of this screen: dish photos or drawn icons.
              <div style={{ marginTop: 12, display: "inline-flex", alignSelf: "flex-start", padding: 3, borderRadius: 999, background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)" }}>
                {[
                  { key: "photo", label: it ? "Foto" : "Photos" },
                  { key: "icon", label: it ? "Icone" : "Icons" },
                ].map((item) => {
                  const active = tileStyle === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setTileStyle(item.key)}
                      className="no-accent-border"
                      style={{ height: 28, padding: "0 14px", borderRadius: 999, border: 0, background: active ? question.accent : "transparent", color: active ? "#0b0b0c" : "rgba(255,255,255,0.7)", fontSize: 13, fontWeight: 800, transition: "background 160ms ease, color 160ms ease" }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <div className="scrollbar-hide" style={{ flex: 1, minHeight: 0, overflowY: "auto", margin: "16px -6px 0", padding: "4px 6px 14px" }}>
              {question.type === "photos" ? (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 9 }}>
                  {question.options.map((option, i) => (
                    <PhotoTile key={option.value} option={option} lang={lang} photo={cravingPhotos[option.value]} iconMode={tileStyle === "icon"} selected={list.includes(option.value)} index={i} accent={question.accent} onClick={() => toggle(question.id, option.value)} />
                  ))}
                </div>
              ) : question.type === "veto" ? (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                  {question.options.map((option, i) => (
                    <VetoTile key={option.value} option={option} lang={lang} selected={list.includes(option.value)} index={i} onClick={() => toggle(question.id, option.value)} />
                  ))}
                </div>
              ) : question.type === "grid" ? (
                <div style={{ display: "grid", gridTemplateColumns: `repeat(${question.columns || 2}, minmax(0, 1fr))`, gap: question.columns === 3 ? 8 : 9 }}>
                  {question.options.map((option, i) => (
                    <GridOption
                      key={option.value}
                      compact={question.columns === 3}
                      option={option}
                      lang={lang}
                      index={i}
                      accent={question.accent}
                      selected={list.includes(option.value)}
                      dimmed={Boolean(question.max && list.length >= question.max && !list.includes(option.value))}
                      onClick={() => toggle(question.id, option.value, question.max)}
                    />
                  ))}
                </div>
              ) : question.type === "city" ? (
                <div>
                  {cities.length ? (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {cities.map((city, i) => {
                        const selected = String(value || "").toLowerCase() === city.toLowerCase();
                        return (
                          <motion.button
                            key={city}
                            type="button"
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ ...SPRING, delay: 0.04 + i * 0.04 }}
                            whileTap={{ scale: 0.94 }}
                            onClick={() => {
                              hapticSelection();
                              setAnswers((prev) => ({ ...prev, city: selected ? "" : city }));
                            }}
                            className="no-accent-border"
                            style={{ height: 46, padding: "0 16px", borderRadius: 999, display: "inline-flex", alignItems: "center", gap: 7, background: selected ? question.accent : "rgba(255,255,255,0.06)", border: `1.5px solid ${selected ? question.accent : "rgba(255,255,255,0.1)"}`, color: selected ? "#0b0b0c" : "#f5f5f7", fontSize: 15.5, fontWeight: 800, boxShadow: selected ? `0 10px 26px ${question.accent}55` : "none" }}
                          >
                            <OptionGlyph option={{ icon: "pin" }} size={15} />
                            {city}
                          </motion.button>
                        );
                      })}
                    </div>
                  ) : null}
                  <input
                    type="text"
                    value={cities.some((city) => city.toLowerCase() === String(value || "").toLowerCase()) ? "" : value || ""}
                    onChange={(event) => setAnswers((prev) => ({ ...prev, city: event.target.value }))}
                    placeholder={copy.placeholder}
                    className="no-accent-border"
                    style={{ marginTop: 14, width: "100%", height: 56, padding: "0 18px", borderRadius: 18, background: "rgba(255,255,255,0.06)", border: "1.5px solid rgba(255,255,255,0.12)", color: "#f5f5f7", fontSize: 17, fontWeight: 700, outline: "none" }}
                  />
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {question.options.map((option, i) => (
                    <RowOption
                      key={option.value}
                      option={option}
                      lang={lang}
                      index={i}
                      multi={isList}
                      accent={question.accent}
                      selected={isList ? list.includes(option.value) : value === option.value}
                      onClick={() => (isList ? toggle(question.id, option.value, question.max) : choose(question.id, option.value))}
                    />
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
        {question.type !== "single" ? mainButton(label, () => goNext(), { enabled, color }) : null}
      </>
    );
  }

  /* ------------------------------------------------------------------ result */
  const summary = describeFoodProfile(profile || {}, language);
  const sectionTitle = (text, extra = null) => (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, margin: "26px 0 11px" }}>
      <div style={{ fontSize: 21, fontWeight: 850, letterSpacing: "-0.035em" }}>{text}</div>
      {extra}
    </div>
  );
  const eyebrow = (text, color) => <div style={{ fontSize: 11.5, fontWeight: 850, letterSpacing: "0.12em", textTransform: "uppercase", color }}>{text}</div>;
  const chipRow = (items, tone = "neutral") => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 9 }}>
      {items.map((item, i) => (
        <span
          key={`${item.value}-${i}`}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            height: 32,
            padding: "0 12px 0 9px",
            borderRadius: 999,
            background: tone === "no" ? `${RED}26` : "rgba(255,255,255,0.09)",
            border: `1px solid ${tone === "no" ? `${RED}88` : "rgba(255,255,255,0.14)"}`,
            color: tone === "no" ? "#ffc2c8" : "#f5f5f7",
            fontSize: 13.5,
            fontWeight: 750,
            textDecoration: tone === "no" ? "line-through" : "none",
          }}
        >
          <span style={{ display: "inline-grid", placeItems: "center", textDecoration: "none" }}><OptionGlyph option={item} size={15} /></span>
          {item.short || item.label}
        </span>
      ))}
    </div>
  );
  const groups = [
    { key: "style", title: it ? "Come ti piace" : "How you like it", items: summary.followUps },
    { key: "cooking", title: it ? "In cucina" : "In the kitchen", items: summary.cooking },
    { key: "out", title: it ? "Quando esci o ordini" : "Going out or ordering", items: summary.out },
    { key: "goals", title: it ? "In questo periodo" : "Right now", items: summary.goals },
  ].filter((group) => group.items.length);
  return shell(
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        {eyebrow(it ? "I tuoi gusti" : "Your taste", GREEN)}
        {onSkip && context === "settings" ? (
          <button type="button" onClick={onSkip} aria-label={it ? "Chiudi" : "Close"} className="no-accent-border" style={roundButton}>
            <X size={17} />
          </button>
        ) : null}
      </div>
      <div className="scrollbar-hide" style={{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", margin: "10px -18px 0", padding: "4px 18px 14px" }}>
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={SPRING} style={{ fontSize: 27, fontWeight: 850, letterSpacing: "-0.04em", lineHeight: 1.12 }}>
          {summary.headline}
        </motion.div>

        {/* Profile card */}
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ ...SPRING, delay: 0.08 }}
          style={{ marginTop: 16, position: "relative", borderRadius: 28, padding: 18, overflow: "hidden", background: "linear-gradient(160deg, rgba(43,211,107,0.15), rgba(255,176,32,0.08) 55%, rgba(255,77,94,0.12))", border: "1px solid rgba(255,255,255,0.12)", boxShadow: "0 24px 60px rgba(0,0,0,0.4)" }}
        >
          {summary.loves.length ? (
            <>
              {eyebrow(it ? "Mangeresti sempre" : "Could eat forever", "#FF8A95")}
              <div className="scrollbar-hide" style={{ display: "flex", gap: 12, overflowX: "auto", margin: "11px -18px 0", padding: "2px 18px 4px" }}>
                {summary.loves.map((item, i) => {
                  const color = TILE_COLORS[i % TILE_COLORS.length];
                  return (
                    <motion.div key={item.value} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...SPRING, delay: 0.15 + i * 0.05 }} style={{ flex: "none", width: 68, textAlign: "center" }}>
                      <div style={{ width: 62, height: 62, margin: "0 auto", borderRadius: 999, overflow: "hidden", border: `2.5px solid ${color}`, boxShadow: `0 6px 18px ${color}55`, background: `${color}33`, display: "grid", placeItems: "center", fontSize: 28 }}>
                        {cravingPhotos[item.value] ? <img src={cravingPhotos[item.value]} alt="" className="no-accent-border" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <OptionGlyph option={item} size={28} />}
                      </div>
                      <div style={{ marginTop: 6, fontSize: 12, fontWeight: 750, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.label}</div>
                    </motion.div>
                  );
                })}
              </div>
            </>
          ) : null}

          <div style={{ marginTop: 16 }}>{eyebrow(it ? "Non ti va" : "Not for you", "#FF8A95")}</div>
          {summary.dislikes.length ? chipRow(summary.dislikes, "no") : chipRow([{ value: "all", emoji: "👌", icon: "ok", label: it ? "Ti va bene tutto" : "Fine with everything" }])}

          {groups.map((group) => (
            <div key={group.key} style={{ marginTop: 16 }}>
              {eyebrow(group.title, "#FFC85A")}
              {chipRow(group.items)}
            </div>
          ))}

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 18 }}>
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => startQuestions(profile || {})}
              className="no-accent-border"
              style={{ height: 38, padding: "0 14px", borderRadius: 999, display: "inline-flex", alignItems: "center", gap: 7, background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.18)", color: "#f5f5f7", fontSize: 14, fontWeight: 800 }}
            >
              <Pencil size={14} /> {it ? "Cambia risposte" : "Change answers"}
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={restart}
              className="no-accent-border"
              style={{ height: 38, padding: "0 14px", borderRadius: 999, display: "inline-flex", alignItems: "center", gap: 7, background: "transparent", border: "1px solid rgba(255,255,255,0.18)", color: "rgba(245,245,247,0.8)", fontSize: 14, fontWeight: 800 }}
            >
              <RotateCcw size={14} /> {it ? "Ricomincia da zero" : "Start from scratch"}
            </motion.button>
          </div>
        </motion.div>

        {/* Dishes */}
        {sectionTitle(it ? "Inizia da questi" : "Start with these")}
        {!pool.length ? (
          <div style={{ display: "flex", gap: 10 }}>
            {[0, 1].map((i) => <div key={i} className="animate-pulse" style={{ flex: "0 0 64%", height: 250, borderRadius: 24, background: "rgba(255,255,255,0.06)" }} />)}
          </div>
        ) : dishes.length ? (
          <div className="scrollbar-hide" style={{ display: "flex", gap: 10, overflowX: "auto", scrollSnapType: "x mandatory", margin: "0 -18px", padding: "0 18px 6px", scrollPaddingLeft: 18 }}>
            {dishes.map((dish) => {
              const isRestaurant = String(dish?.dishMode || "").toLowerCase() === "restaurant";
              const color = isRestaurant ? "#FF4D5E" : "#FFB020";
              const saved = savedDishIds.includes(dish.id);
              return (
                <div key={dish.id} style={{ position: "relative", flex: "0 0 64%", height: 260, borderRadius: 24, overflow: "hidden", scrollSnapAlign: "start", border: `2px solid ${color}`, boxShadow: `0 14px 34px ${color}40`, background: "#000" }}>
                  <img src={getDishImageUrl(dish)} alt={dish.name} className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} onError={(event) => { event.currentTarget.src = DEFAULT_DISH_IMAGE; }} />
                  <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(0,0,0,0.9), rgba(0,0,0,0.1) 55%, rgba(0,0,0,0) 70%)" }} />
                  <div style={{ position: "absolute", left: 13, right: 13, bottom: 13 }}>
                    <div style={{ fontSize: 12, fontWeight: 850, color, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {isRestaurant ? dish?.restaurant?.name || (it ? "Ristorante" : "Restaurant") : it ? "Ricetta" : "Recipe"}
                    </div>
                    <div style={{ marginTop: 2, fontSize: 19, fontWeight: 850, letterSpacing: "-0.03em", lineHeight: 1.08, color: "#fff", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{dish.name}</div>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.92 }}
                      onClick={() => saveDish(dish)}
                      className="no-accent-border"
                      style={{ marginTop: 10, height: 36, padding: "0 14px", borderRadius: 999, display: "inline-flex", alignItems: "center", gap: 6, border: 0, background: saved ? "rgba(255,255,255,0.2)" : GREEN, color: saved ? "#fff" : "#0b0b0c", fontSize: 13.5, fontWeight: 850, boxShadow: saved ? "none" : `0 8px 20px ${GREEN}66` }}
                    >
                      {saved ? <Check size={15} strokeWidth={3} /> : <Heart size={15} strokeWidth={2.6} />}
                      {saved ? (it ? "Salvato" : "Saved") : it ? "Salva" : "Save"}
                    </motion.button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ borderRadius: 22, padding: "20px 16px", textAlign: "center", background: "rgba(255,255,255,0.05)", color: "rgba(245,245,247,0.6)", fontSize: 14 }}>
            {it ? "Li troverai nel feed." : "You'll find them in your feed."}
          </div>
        )}

        {/* People */}
        {sectionTitle(
          it ? "Mangiano come te" : "They eat like you",
          people.list.length > 1 ? (
            <motion.button type="button" whileTap={{ scale: 0.94 }} onClick={() => follow(people.list.map((person) => person.ownerId))} className="no-accent-border" style={{ height: 34, padding: "0 13px", borderRadius: 999, background: `${GREEN}22`, border: `1px solid ${GREEN}99`, color: GREEN, fontSize: 13.5, fontWeight: 850 }}>
              {it ? "Segui tutti" : "Follow all"}
            </motion.button>
          ) : null
        )}
        {people.loading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {[0, 1, 2].map((i) => <div key={i} className="animate-pulse" style={{ height: 72, borderRadius: 20, background: "rgba(255,255,255,0.06)" }} />)}
          </div>
        ) : people.list.length ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {people.list.map((person) => {
              const isFollowed = followed.includes(person.ownerId);
              const photo = normalizeProfilePhotoURL(person.user?.photoURL || person.user?.photoUrl || "");
              const name = person.user?.displayName || person.user?.name || "User";
              return (
                <div key={person.ownerId} style={{ display: "flex", alignItems: "center", gap: 12, padding: 10, borderRadius: 20, background: "rgba(255,255,255,0.055)", border: "1px solid rgba(255,255,255,0.08)" }}>
                  <div style={{ width: 46, height: 46, borderRadius: 999, flex: "none", overflow: "hidden", background: "#232327", display: "grid", placeItems: "center", fontWeight: 850 }}>
                    {photo ? <img src={photo} alt="" className="no-accent-border" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : name.slice(0, 1).toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 15.5, fontWeight: 850, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</div>
                    <div style={{ marginTop: 2, fontSize: 12.5, color: "rgba(245,245,247,0.55)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{person.dishes.slice(0, 3).map((item) => item.name).join(" · ")}</div>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    onClick={() => follow([person.ownerId])}
                    className="no-accent-border"
                    style={{ height: 36, padding: "0 13px", borderRadius: 999, flex: "none", display: "flex", alignItems: "center", gap: 6, border: isFollowed ? "1px solid rgba(255,255,255,0.2)" : 0, background: isFollowed ? "transparent" : GREEN, color: isFollowed ? "#f5f5f7" : "#0b0b0c", fontSize: 13.5, fontWeight: 850 }}
                  >
                    {isFollowed ? <Check size={15} strokeWidth={3} /> : <UserPlus size={15} strokeWidth={2.5} />}
                    {isFollowed ? (it ? "Seguito" : "Following") : it ? "Segui" : "Follow"}
                  </motion.button>
                </div>
              );
            })}
            {!user && followed.length ? (
              <div style={{ fontSize: 12.5, color: "rgba(245,245,247,0.55)", padding: "2px 4px" }}>{it ? "Li seguirai appena crei l'account." : "You'll follow them once you create your account."}</div>
            ) : null}
          </div>
        ) : (
          <div style={{ borderRadius: 22, padding: "20px 16px", textAlign: "center", background: "rgba(255,255,255,0.05)", color: "rgba(245,245,247,0.6)", fontSize: 14 }}>{it ? "Nessun suggerimento per ora." : "No suggestions yet."}</div>
        )}
      </div>
      {mainButton(context === "onboarding" ? (it ? "Andiamo al feed" : "Go to my feed") : it ? "Fatto" : "Done", () => onDone?.(profile))}
    </>
  );
}

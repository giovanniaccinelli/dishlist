"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Ban,
  Beef,
  Bike,
  CakeSlice,
  Check,
  ChefHat,
  Clock,
  Compass,
  Croissant,
  Crown,
  Dumbbell,
  Fish,
  Flame,
  Gem,
  Globe,
  Ham,
  Heart,
  House,
  Leaf,
  Milk,
  Pencil,
  PiggyBank,
  Pizza,
  Rocket,
  Salad,
  Sandwich,
  Siren,
  Sofa,
  Soup,
  Sparkles,
  Store,
  Timer,
  UserPlus,
  Utensils,
  Wheat,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "../app/lib/auth";
import { useLanguage } from "./LanguageProvider";
import { loadExploreData } from "../app/lib/backgroundPreload";
import { getUsersByIds, normalizeProfilePhotoURL, saveDishToUserList } from "../app/lib/firebaseHelpers";
import { DEFAULT_DISH_IMAGE, getDishImageUrl } from "../app/lib/dishImage";
import { hasDishMedia } from "../app/lib/dishContent";
import { hapticImpact, hapticSelection, hapticSuccess } from "../app/lib/haptics";
import {
  describeFoodProfile,
  followUserFromFoodProfile,
  getCravingWords,
  getVisibleQuestions,
  pickDishesForProfile,
  rankOwnersForProfile,
  saveFoodProfile,
  setPendingFoodProfileActions,
} from "../app/lib/foodProfile";

const ICONS = { Ban, Beef, Bike, CakeSlice, ChefHat, Clock, Compass, Croissant, Crown, Dumbbell, Fish, Flame, Gem, Globe, Ham, Heart, House, Leaf, Milk, PiggyBank, Pizza, Rocket, Salad, Sandwich, Siren, Sofa, Soup, Sparkles, Store, Timer, Utensils, Wheat, Zap };
const TILE_COLORS = ["#FF4D5E", "#FFB020", "#2BD36B", "#3FB5FF", "#8E7CFF", "#FF7A1A"];
const GREEN = "#2BD36B";
const RED = "#FF3B4E";
const SPRING = { type: "spring", stiffness: 380, damping: 30 };

function Icon({ name, size = 22, color = "currentColor", strokeWidth = 2.3 }) {
  const Component = ICONS[name] || Utensils;
  return <Component size={size} color={color} strokeWidth={strokeWidth} />;
}

const roundButton = { width: 40, height: 40, borderRadius: 999, flex: "none", display: "grid", placeItems: "center", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7", backdropFilter: "blur(12px)" };

// Two big blurred colour fields behind everything; they change colour with each screen.
function Glows({ color, second }) {
  return (
    <div aria-hidden style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
      <div style={{ position: "absolute", width: 420, height: 420, left: -160, top: -170, borderRadius: 999, background: color, opacity: 0.32, filter: "blur(90px)", transition: "background 600ms ease" }} />
      <div style={{ position: "absolute", width: 360, height: 360, right: -170, bottom: -120, borderRadius: 999, background: second || color, opacity: 0.2, filter: "blur(100px)", transition: "background 600ms ease" }} />
    </div>
  );
}

function Progress({ total, index, color }) {
  return (
    <div style={{ display: "flex", gap: 5 }}>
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

// Big card with a coloured icon block, for situation answers.
function SceneOption({ option, label, selected, index, onClick, multi = false }) {
  const color = option.color || GREEN;
  return (
    <motion.button
      type="button"
      onClick={onClick}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0, scale: selected ? 1.015 : 1 }}
      transition={{ ...SPRING, delay: 0.06 + index * 0.045 }}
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
      <span style={{ width: 46, height: 46, borderRadius: 15, flex: "none", display: "grid", placeItems: "center", background: color, color: "#0b0b0c", boxShadow: `0 6px 20px ${color}66` }}>
        <Icon name={option.icon} size={23} strokeWidth={2.4} />
      </span>
      <span style={{ flex: 1, minWidth: 0, fontSize: 16.5, fontWeight: 750, letterSpacing: "-0.015em", lineHeight: 1.22 }}>{label}</span>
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

// Dish photo tile for "what you love".
function PhotoTile({ option, label, photo, selected, index, accent, onClick }) {
  const fallback = TILE_COLORS[index % TILE_COLORS.length];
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
        aspectRatio: "0.82",
        borderRadius: 20,
        overflow: "hidden",
        padding: 0,
        border: 0,
        background: photo ? "#111" : `linear-gradient(150deg, ${fallback}, ${fallback}88)`,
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
        <span style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#0b0b0c", opacity: 0.85 }}>
          <Icon name={option.icon} size={38} strokeWidth={2.2} />
        </span>
      )}
      <span style={{ position: "absolute", inset: 0, background: selected ? `linear-gradient(to top, ${accent}ee, ${accent}22 60%)` : "linear-gradient(to top, rgba(0,0,0,0.82), rgba(0,0,0,0) 58%)", transition: "background 200ms ease" }} />
      <span style={{ position: "absolute", left: 9, right: 9, bottom: 8, textAlign: "left", color: "#fff", fontSize: 14, fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.1, textShadow: "0 1px 8px rgba(0,0,0,0.5)" }}>{label}</span>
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

// "Never on my plate" tile: picking it crosses it out.
function VetoTile({ option, label, selected, index, onClick }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      initial={{ opacity: 0, y: 14 }}
      animate={selected ? { opacity: 1, y: 0, x: [0, -5, 5, -3, 3, 0] } : { opacity: 1, y: 0, x: 0 }}
      transition={selected ? { x: { duration: 0.32 }, default: { ...SPRING, delay: 0.05 + index * 0.04 } } : { ...SPRING, delay: 0.05 + index * 0.04 }}
      whileTap={{ scale: 0.95 }}
      className="no-accent-border"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 14,
        height: 104,
        padding: 14,
        borderRadius: 22,
        textAlign: "left",
        background: selected ? `${RED}30` : "rgba(255,255,255,0.055)",
        border: `1.5px solid ${selected ? RED : "rgba(255,255,255,0.09)"}`,
        boxShadow: selected ? `0 12px 32px ${RED}44` : "none",
        color: "#f5f5f7",
        transition: "background 160ms ease, border-color 160ms ease",
      }}
    >
      <span style={{ width: 40, height: 40, borderRadius: 13, display: "grid", placeItems: "center", background: selected ? RED : "rgba(255,255,255,0.1)", color: selected ? "#fff" : "#f5f5f7", transition: "background 160ms ease" }}>
        {selected ? <Ban size={21} strokeWidth={2.6} /> : <Icon name={option.icon} size={21} />}
      </span>
      <span style={{ position: "relative", fontSize: 17, fontWeight: 800, letterSpacing: "-0.02em", color: selected ? "#ffb3bb" : "#f5f5f7" }}>
        {label}
        <motion.span
          initial={false}
          animate={{ scaleX: selected ? 1 : 0 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          style={{ position: "absolute", left: -2, right: -2, top: "54%", height: 2.5, borderRadius: 2, background: RED, transformOrigin: "left" }}
        />
      </span>
    </motion.button>
  );
}

// Finds a real photo for each "loves" option among public dishes.
function buildCravingPhotos(dishes, options) {
  const withPhoto = dishes.filter((dish) => hasDishMedia(dish));
  const used = new Set();
  const map = {};
  options.forEach((option) => {
    const words = getCravingWords(option.value);
    const match = withPhoto
      .filter((dish) => !used.has(dish.id) && words.some((word) => String(dish?.name || "").toLowerCase().includes(word)))
      .sort((a, b) => Number(b.saves || 0) - Number(a.saves || 0))[0];
    if (match) {
      used.add(match.id);
      map[option.value] = getDishImageUrl(match, "thumb");
    }
  });
  return map;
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

  const lovesOptions = useMemo(() => getVisibleQuestions({}).find((item) => item.id === "loves")?.options || [], []);
  const cravingPhotos = useMemo(() => buildCravingPhotos(pool, lovesOptions), [pool, lovesOptions]);
  const introPhotos = useMemo(
    () =>
      pool
        .filter((dish) => hasDishMedia(dish))
        .sort((a, b) => Number(b.saves || 0) - Number(a.saves || 0))
        .slice(0, 3)
        .map((dish) => getDishImageUrl(dish, "thumb")),
    [pool]
  );

  const finish = async (finalAnswers) => {
    const asked = new Set(getVisibleQuestions(finalAnswers).map((item) => item.id));
    const cleaned = Object.fromEntries(Object.entries(finalAnswers).filter(([key]) => asked.has(key)));
    const saved = await saveFoodProfile({ ...cleaned, completedAt: Date.now() }, user?.uid || "");
    hapticSuccess();
    setProfile(saved);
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

  const startQuestions = (fromAnswers = answers) => {
    advancingRef.current = false;
    setAnswers(fromAnswers);
    setDirection(1);
    setIndex(0);
    setPhase("questions");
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
          <h1 style={{ margin: 0, fontSize: 40, fontWeight: 850, letterSpacing: "-0.05em", lineHeight: 1.0 }}>
            {it ? "Prima, dicci come mangi." : "First, tell us how you eat."}
          </h1>
          <p style={{ margin: "12px 0 0", fontSize: 16.5, lineHeight: 1.4, color: "rgba(245,245,247,0.65)" }}>
            {it ? "Sei situazioni, un minuto. Poi il feed è costruito su di te." : "Six situations, one minute. Then your feed is built around you."}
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
    const isList = question.type !== "single";
    const enough = list.length >= (question.min || 0);
    let label = it ? "Avanti" : "Continue";
    if (isList && list.length === 0 && question.noneLabel) label = question.noneLabel[lang];
    else if (question.type === "photos") label = enough ? `${it ? "Avanti" : "Continue"} · ${list.length}` : it ? `Ancora ${question.min - list.length}` : `${question.min - list.length} more`;
    const buttonColor = isList && list.length === 0 && question.noneLabel ? "#f5f5f7" : question.accent;
    return shell(
      <>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button type="button" onClick={goBack} aria-label="Back" className="no-accent-border" style={roundButton}>
            <ArrowLeft size={18} />
          </button>
          <div style={{ flex: 1 }}>
            <Progress total={visible.length} index={index} color={question.accent} />
          </div>
          {onSkip ? (
            <button type="button" onClick={onSkip} aria-label={it ? "Chiudi" : "Close"} className="no-accent-border" style={roundButton}>
              <X size={17} />
            </button>
          ) : null}
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={question.id}
            initial={{ x: direction * 60, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: direction * -60, opacity: 0, transition: { duration: 0.15 } }}
            transition={SPRING}
            style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}
          >
            <h2 style={{ margin: "26px 0 0", fontSize: 31, fontWeight: 850, letterSpacing: "-0.045em", lineHeight: 1.06 }}>{copy.title}</h2>
            {copy.hint ? <p style={{ margin: "9px 0 0", fontSize: 15, fontWeight: 650, color: question.accent }}>{copy.hint}</p> : null}
            <div className="scrollbar-hide" style={{ flex: 1, minHeight: 0, overflowY: "auto", margin: "20px -6px 0", padding: "4px 6px 14px" }}>
              {question.type === "photos" ? (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 9 }}>
                  {question.options.map((option, i) => (
                    <PhotoTile key={option.value} option={option} label={option[lang]} photo={cravingPhotos[option.value]} selected={list.includes(option.value)} index={i} accent={question.accent} onClick={() => toggle(question.id, option.value)} />
                  ))}
                </div>
              ) : question.type === "veto" ? (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  {question.options.map((option, i) => (
                    <VetoTile key={option.value} option={option} label={option[lang]} selected={list.includes(option.value)} index={i} onClick={() => toggle(question.id, option.value)} />
                  ))}
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {question.options.map((option, i) => (
                    <SceneOption
                      key={option.value}
                      option={option}
                      label={option[lang]}
                      index={i}
                      multi={isList}
                      selected={isList ? list.includes(option.value) : value === option.value}
                      onClick={() => (isList ? toggle(question.id, option.value, question.max) : choose(question.id, option.value))}
                    />
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
        {isList ? mainButton(label, () => goNext(), { enabled: enough, color: buttonColor }) : null}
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
  const eyebrow = (text, color) => <div style={{ fontSize: 12, fontWeight: 850, letterSpacing: "0.12em", textTransform: "uppercase", color }}>{text}</div>;
  const styleItems = [summary.goal, ...summary.moments, ...summary.sunday].filter(Boolean);
  return shell(
    <>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
        <div>
          {eyebrow(it ? "Il tuo profilo food" : "Your food profile", GREEN)}
          <div style={{ marginTop: 6, fontSize: 31, fontWeight: 850, letterSpacing: "-0.045em", lineHeight: 1.04 }}>{it ? "Ora ti conosciamo." : "Now we know you."}</div>
        </div>
        {onSkip && context === "settings" ? (
          <button type="button" onClick={onSkip} aria-label={it ? "Chiudi" : "Close"} className="no-accent-border" style={roundButton}>
            <X size={17} />
          </button>
        ) : null}
      </div>
      <div className="scrollbar-hide" style={{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", margin: "14px -18px 0", padding: "4px 18px 14px" }}>
        {/* Profile card */}
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={SPRING}
          style={{ position: "relative", borderRadius: 28, padding: 18, overflow: "hidden", background: "linear-gradient(160deg, rgba(43,211,107,0.16), rgba(255,176,32,0.08) 55%, rgba(255,77,94,0.12))", border: "1px solid rgba(255,255,255,0.12)", boxShadow: "0 24px 60px rgba(0,0,0,0.4)" }}
        >
          {summary.loves.length ? (
            <>
              {eyebrow(it ? "Ti fanno impazzire" : "Crazy about", "#FF8A95")}
              <div className="scrollbar-hide" style={{ display: "flex", gap: 12, overflowX: "auto", margin: "12px -18px 0", padding: "2px 18px 4px" }}>
                {summary.loves.map((item, i) => {
                  const color = TILE_COLORS[i % TILE_COLORS.length];
                  return (
                    <motion.div key={item.value} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...SPRING, delay: 0.15 + i * 0.05 }} style={{ flex: "none", width: 66, textAlign: "center" }}>
                      <div style={{ width: 62, height: 62, margin: "0 auto", borderRadius: 999, overflow: "hidden", border: `2.5px solid ${color}`, boxShadow: `0 6px 18px ${color}55`, background: color, display: "grid", placeItems: "center", color: "#0b0b0c" }}>
                        {cravingPhotos[item.value] ? <img src={cravingPhotos[item.value]} alt="" className="no-accent-border" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Icon name={item.icon} size={26} />}
                      </div>
                      <div style={{ marginTop: 6, fontSize: 12.5, fontWeight: 750, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.label}</div>
                    </motion.div>
                  );
                })}
              </div>
            </>
          ) : null}

          <div style={{ marginTop: 18 }}>{eyebrow(it ? "Mai nel piatto" : "Never on the plate", "#FF8A95")}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginTop: 10 }}>
            {summary.veto.length ? (
              summary.veto.map((item) => (
                <span key={item.value} style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 34, padding: "0 12px 0 10px", borderRadius: 999, background: `${RED}2a`, border: `1px solid ${RED}99`, color: "#ffc2c8", fontSize: 14, fontWeight: 800, textDecoration: "line-through", textDecorationThickness: 2 }}>
                  <Ban size={15} strokeWidth={2.6} color={RED} /> {item.label}
                </span>
              ))
            ) : (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 34, padding: "0 13px", borderRadius: 999, background: `${GREEN}26`, border: `1px solid ${GREEN}88`, color: "#a6f3c4", fontSize: 14, fontWeight: 800 }}>
                <Check size={15} strokeWidth={3} /> {it ? "Mangi di tutto" : "You eat everything"}
              </span>
            )}
          </div>

          {styleItems.length ? <div style={{ marginTop: 18 }}>{eyebrow(it ? "Il tuo stile" : "Your style", "#FFC85A")}</div> : null}
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
            {styleItems.map((item, i) => (
              <motion.div key={`${item.value}-${i}`} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ ...SPRING, delay: 0.25 + i * 0.05 }} style={{ display: "flex", alignItems: "center", gap: 11 }}>
                <span style={{ width: 34, height: 34, borderRadius: 11, flex: "none", display: "grid", placeItems: "center", background: item.color || GREEN, color: "#0b0b0c", boxShadow: `0 4px 14px ${item.color || GREEN}55` }}>
                  <Icon name={item.icon} size={18} strokeWidth={2.5} />
                </span>
                <span style={{ fontSize: 15, fontWeight: 750, lineHeight: 1.25 }}>{item.label}</span>
              </motion.div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => startQuestions(profile || {})}
            className="no-accent-border"
            style={{ marginTop: 16, height: 38, padding: "0 14px", borderRadius: 999, display: "inline-flex", alignItems: "center", gap: 7, background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.16)", color: "#f5f5f7", fontSize: 14, fontWeight: 800 }}
          >
            <Pencil size={14} /> {it ? "Cambia risposte" : "Change answers"}
          </button>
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

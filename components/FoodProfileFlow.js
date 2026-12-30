"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Check, Sparkles, UserPlus, X } from "lucide-react";
import { useAuth } from "../app/lib/auth";
import { useLanguage } from "./LanguageProvider";
import { loadExploreData } from "../app/lib/backgroundPreload";
import { getUsersByIds, normalizeProfilePhotoURL, saveDishToUserList } from "../app/lib/firebaseHelpers";
import { DEFAULT_DISH_IMAGE, getDishImageUrl } from "../app/lib/dishImage";
import {
  describeFoodProfile,
  followUserFromFoodProfile,
  getVisibleQuestions,
  pickDishesForProfile,
  rankOwnersForProfile,
  saveFoodProfile,
  setPendingFoodProfileActions,
} from "../app/lib/foodProfile";

const GREEN = "#2bd36b";
const SCREEN_TRANSITION = { type: "spring", stiffness: 340, damping: 32 };

function ProgressBar({ total, index }) {
  return (
    <div style={{ display: "flex", gap: 4 }}>
      {Array.from({ length: total }).map((_, i) => (
        <span key={i} style={{ flex: 1, height: 4, borderRadius: 999, background: i <= index ? GREEN : "rgba(255,255,255,0.12)", boxShadow: i === index ? "0 0 10px rgba(43,211,107,0.6)" : "none", transition: "background 220ms ease" }} />
      ))}
    </div>
  );
}

function OptionCard({ option, label, selected, onClick, wide, multi }) {
  const accent = option.color || GREEN;
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileTap={{ scale: 0.96 }}
      className="no-accent-border"
      style={{
        position: "relative",
        display: "flex",
        flexDirection: wide ? "row" : "column",
        alignItems: wide ? "center" : "flex-start",
        justifyContent: wide ? "flex-start" : "space-between",
        gap: wide ? 14 : 10,
        minHeight: wide ? 72 : 104,
        padding: wide ? "14px 18px" : "14px 14px 13px",
        borderRadius: 22,
        textAlign: "left",
        background: selected ? `linear-gradient(160deg, ${accent}33, ${accent}14)` : "#141417",
        border: `1.5px solid ${selected ? accent : "rgba(255,255,255,0.08)"}`,
        boxShadow: selected ? `0 0 26px ${accent}40` : "none",
        color: "#f5f5f7",
        transition: "background 160ms ease, border-color 160ms ease, box-shadow 160ms ease",
      }}
    >
      <span style={{ fontSize: wide ? 28 : 30, lineHeight: 1, fontWeight: 800, letterSpacing: "-0.02em" }}>{option.emoji}</span>
      <span style={{ flex: wide ? 1 : "none", fontSize: wide ? 17 : 15, fontWeight: 750, lineHeight: 1.2, letterSpacing: "-0.015em" }}>{label}</span>
      {multi || selected ? (
        <span
          style={{
            position: wide ? "static" : "absolute",
            top: 11,
            right: 11,
            width: 24,
            height: 24,
            flex: "none",
            borderRadius: 999,
            display: "grid",
            placeItems: "center",
            background: selected ? accent : "transparent",
            border: selected ? 0 : "1.5px solid rgba(255,255,255,0.22)",
            color: "#04140a",
          }}
        >
          {selected ? <Check size={15} strokeWidth={3} /> : null}
        </span>
      ) : null}
    </motion.button>
  );
}

export default function FoodProfileFlow({ initialProfile = null, onDone, onSkip, context = "settings" }) {
  const { user } = useAuth();
  const { language } = useLanguage();
  const it = language === "it";
  const L = (q) => q?.[it ? "it" : "en"] || {};

  const [phase, setPhase] = useState(initialProfile?.completedAt ? "result" : "intro");
  const [answers, setAnswers] = useState(() => initialProfile || {});
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const visible = useMemo(() => getVisibleQuestions(answers), [answers]);
  const question = visible[Math.min(index, visible.length - 1)];

  const [profile, setProfile] = useState(initialProfile?.completedAt ? initialProfile : null);
  const [suggestions, setSuggestions] = useState({ loading: false, dish: null, alternatives: [], people: [] });
  const [dishSaved, setDishSaved] = useState(false);
  const [followed, setFollowed] = useState([]);

  const goNext = (nextAnswers = answers) => {
    const nextVisible = getVisibleQuestions(nextAnswers);
    const current = nextVisible.findIndex((item) => item.id === question?.id);
    if (current >= nextVisible.length - 1) {
      finish(nextAnswers);
      return;
    }
    setDirection(1);
    setIndex(current + 1);
  };

  const goBack = () => {
    if (index === 0) {
      setPhase("intro");
      return;
    }
    setDirection(-1);
    setIndex((value) => Math.max(0, value - 1));
  };

  const finish = async (finalAnswers) => {
    // Keep only answers to questions this person was actually asked.
    const asked = new Set(getVisibleQuestions(finalAnswers).map((item) => item.id));
    const cleaned = Object.fromEntries(Object.entries(finalAnswers).filter(([key]) => asked.has(key)));
    const saved = await saveFoodProfile({ ...cleaned, completedAt: Date.now() }, user?.uid || "");
    setProfile(saved);
    setDishSaved(false);
    setFollowed([]);
    setPhase("result");
  };

  // Suggestions for the result screen.
  useEffect(() => {
    if (phase !== "result" || !profile) return undefined;
    let cancelled = false;
    setSuggestions((prev) => ({ ...prev, loading: true }));
    (async () => {
      try {
        const data = await loadExploreData();
        const dishes = (data?.allDishes || []).filter((dish) => dish?.isPublic !== false);
        const [dish, ...alternatives] = pickDishesForProfile(dishes, profile, 4);
        const owners = rankOwnersForProfile(dishes, profile, user?.uid || "").slice(0, 6);
        const people = owners.length ? await getUsersByIds(owners.map((owner) => owner.ownerId)) : [];
        const peopleById = new Map(people.map((person) => [person.id, person]));
        if (cancelled) return;
        setSuggestions({
          loading: false,
          dish: dish || null,
          alternatives,
          people: owners
            .map((owner) => ({ ...owner, user: peopleById.get(owner.ownerId) }))
            .filter((owner) => owner.user),
        });
      } catch {
        if (!cancelled) setSuggestions({ loading: false, dish: null, alternatives: [], people: [] });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [phase, profile, user?.uid]);

  const saveFirstDish = async () => {
    const dish = suggestions.dish;
    if (!dish || dishSaved) return;
    setDishSaved(true);
    if (user?.uid) {
      const ok = await saveDishToUserList(user.uid, dish.id, dish).catch(() => false);
      if (!ok) setDishSaved(false);
    } else {
      setPendingFoodProfileActions({ saveDish: { id: dish.id, name: dish.name, owner: dish.owner || "", dishMode: dish.dishMode || "" } });
    }
  };

  const follow = async (ids) => {
    const next = ids.filter((id) => !followed.includes(id));
    if (!next.length) return;
    setFollowed((prev) => [...prev, ...next]);
    if (user?.uid) {
      for (const id of next) await followUserFromFoodProfile(user.uid, id);
    } else {
      setPendingFoodProfileActions({ follows: Array.from(new Set([...followed, ...next])) });
    }
  };

  /* ------------------------------------------------------------------ render */
  const shell = (children) => (
    <div data-no-translate="true" style={{ position: "relative", height: "100dvh", background: "#0a0a0b", color: "#f5f5f7", overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "radial-gradient(60% 30% at 15% 0%, rgba(43,211,107,0.18), transparent 70%), radial-gradient(50% 30% at 90% 8%, rgba(255,176,32,0.14), transparent 70%)" }} />
      <div style={{ position: "relative", height: "100%", display: "flex", flexDirection: "column", maxWidth: 480, margin: "0 auto", padding: "calc(env(safe-area-inset-top) + 18px) 20px calc(env(safe-area-inset-bottom) + 22px)" }}>
        {children}
      </div>
    </div>
  );

  if (phase === "intro") {
    return shell(
      <>
        <div style={{ display: "flex", justifyContent: "flex-end", minHeight: 40 }}>
          {onSkip ? (
            <button type="button" onClick={onSkip} className="no-accent-border" style={{ height: 36, padding: "0 14px", borderRadius: 999, background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "rgba(245,245,247,0.75)", fontSize: 14, fontWeight: 700 }}>
              {it ? "Salta" : "Skip"}
            </button>
          ) : null}
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <motion.div initial={{ scale: 0.6, rotate: -12, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 16 }} style={{ display: "flex", gap: 10, fontSize: 46, marginBottom: 22 }}>
            <span>🍝</span><span>🍣</span><span>🥗</span><span>🍔</span>
          </motion.div>
          <div style={{ fontSize: 12.5, fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase", color: GREEN }}>{it ? "Il tuo profilo food" : "Your food profile"}</div>
          <h1 style={{ margin: "8px 0 0", fontSize: 38, fontWeight: 800, letterSpacing: "-0.045em", lineHeight: 1.02 }}>
            {it ? "Dimmi come mangi, e ti dico cosa mangiare." : "Tell us how you eat. We'll tell you what to eat."}
          </h1>
          <p style={{ margin: "14px 0 0", fontSize: 16, lineHeight: 1.45, color: "rgba(245,245,247,0.62)" }}>
            {it ? "Qualche domanda veloce su cosa ti piace e come cucini. Poi ti diamo il primo piatto e le persone giuste da seguire." : "A few quick questions about what you like and how you cook. Then we give you your first dish and the right people to follow."}
          </p>
        </div>
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={() => {
            setDirection(1);
            setIndex(0);
            setPhase("questions");
          }}
          className="no-accent-border"
          style={{ height: 58, borderRadius: 20, border: 0, background: GREEN, color: "#04140a", fontSize: 17, fontWeight: 800, boxShadow: "0 14px 34px rgba(43,211,107,0.38)" }}
        >
          {it ? "Iniziamo" : "Let's go"}
        </motion.button>
      </>
    );
  }

  if (phase === "questions" && question) {
    const copy = L(question);
    const value = answers[question.id];
    const selectedList = Array.isArray(value) ? value : [];
    const multiOk = selectedList.length >= (question.min || 0);
    const wide = question.type === "single" && question.options.length <= 4;
    return shell(
      <>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
          <button type="button" onClick={goBack} aria-label="Back" className="no-accent-border" style={{ width: 40, height: 40, borderRadius: 999, flex: "none", display: "grid", placeItems: "center", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7" }}>
            <ArrowLeft size={18} />
          </button>
          <div style={{ flex: 1 }}>
            <ProgressBar total={visible.length} index={index} />
          </div>
          {onSkip ? (
            <button type="button" onClick={onSkip} aria-label={it ? "Chiudi" : "Close"} className="no-accent-border" style={{ width: 40, height: 40, borderRadius: 999, flex: "none", display: "grid", placeItems: "center", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7" }}>
              <X size={17} />
            </button>
          ) : null}
        </div>
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <motion.div
            key={question.id}
            custom={direction}
            initial={{ x: direction * 60, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: direction * -60, opacity: 0, transition: { duration: 0.15 } }}
            transition={SCREEN_TRANSITION}
            style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}
          >
            <h2 style={{ margin: "10px 0 0", fontSize: 31, fontWeight: 800, letterSpacing: "-0.04em", lineHeight: 1.06 }}>{copy.title}</h2>
            {copy.hint ? <p style={{ margin: "8px 0 0", fontSize: 14.5, color: "rgba(245,245,247,0.5)" }}>{copy.hint}</p> : null}
            <div style={{ flex: 1, minHeight: 0, overflowY: "auto", margin: "18px -4px 0", padding: "4px 4px 12px" }}>
              {question.type === "text" ? (
                <input
                  type="text"
                  value={value || ""}
                  onChange={(event) => setAnswers((prev) => ({ ...prev, [question.id]: event.target.value }))}
                  placeholder={copy.placeholder}
                  className="no-accent-border"
                  style={{ width: "100%", height: 60, padding: "0 18px", borderRadius: 20, background: "#141417", border: "1.5px solid rgba(255,255,255,0.1)", color: "#f5f5f7", fontSize: 20, fontWeight: 700, outline: "none" }}
                />
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: wide ? "1fr" : "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                  {question.options.map((option) => {
                    const selected = question.type === "multi" ? selectedList.includes(option.value) : value === option.value;
                    return (
                      <OptionCard
                        key={option.value}
                        option={option}
                        label={option[it ? "it" : "en"]}
                        selected={selected}
                        wide={wide}
                        multi={question.type === "multi"}
                        onClick={() => {
                          if (question.type === "multi") {
                            setAnswers((prev) => {
                              const list = Array.isArray(prev[question.id]) ? prev[question.id] : [];
                              return { ...prev, [question.id]: list.includes(option.value) ? list.filter((item) => item !== option.value) : [...list, option.value] };
                            });
                            return;
                          }
                          const next = { ...answers, [question.id]: option.value };
                          setAnswers(next);
                          window.setTimeout(() => goNext(next), 230);
                        }}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
        {question.type !== "single" ? (
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            disabled={question.type === "multi" && !multiOk}
            onClick={() => goNext()}
            className="no-accent-border"
            style={{
              height: 56,
              borderRadius: 20,
              border: multiOk ? 0 : "1.5px dashed rgba(255,255,255,0.2)",
              background: multiOk ? GREEN : "rgba(255,255,255,0.05)",
              color: multiOk ? "#04140a" : "rgba(245,245,247,0.35)",
              fontSize: 16.5,
              fontWeight: 800,
              boxShadow: multiOk ? "0 12px 30px rgba(43,211,107,0.34)" : "none",
              transition: "background 160ms ease, color 160ms ease",
            }}
          >
            {question.type === "multi" && selectedList.length === 0 && (question.min || 0) === 0
              ? it ? "Nessuna, avanti" : "None, continue"
              : question.type === "text" && !String(value || "").trim()
                ? it ? "Salta" : "Skip"
                : it ? "Avanti" : "Continue"}
          </motion.button>
        ) : null}
      </>
    );
  }

  // ---- result
  const summary = describeFoodProfile(profile || {}, language);
  const { dish, people, loading } = suggestions;
  const isRestaurantDish = String(dish?.dishMode || "").toLowerCase() === "restaurant";
  const dishAccent = isRestaurantDish ? "#ff4d5e" : "#ffb020";
  return shell(
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <div style={{ fontSize: 12.5, fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase", color: GREEN }}>{it ? "Il tuo profilo food" : "Your food profile"}</div>
        <button
          type="button"
          onClick={() => {
            setAnswers(profile || {});
            setDirection(1);
            setIndex(0);
            setPhase("questions");
          }}
          className="no-accent-border"
          style={{ height: 34, padding: "0 13px", borderRadius: 999, background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7", fontSize: 13, fontWeight: 700 }}
        >
          {it ? "Rifai" : "Redo"}
        </button>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", margin: "0 -20px", padding: "0 20px 16px" }}>
        {/* Persona card */}
        <motion.div
          initial={{ y: 20, opacity: 0, scale: 0.97 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          transition={SCREEN_TRANSITION}
          style={{ borderRadius: 26, padding: "20px 18px", background: "linear-gradient(150deg, rgba(43,211,107,0.22), rgba(43,211,107,0.04) 60%), #121215", border: "1.5px solid rgba(43,211,107,0.5)", boxShadow: "0 0 34px rgba(43,211,107,0.18)" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: GREEN, fontSize: 13, fontWeight: 800 }}>
            <Sparkles size={16} /> {it ? "Sei un…" : "You're a…"}
          </div>
          <div style={{ marginTop: 6, fontSize: 30, fontWeight: 800, letterSpacing: "-0.04em", lineHeight: 1.05 }}>{summary.persona}</div>
          <div style={{ marginTop: 12, display: "flex", flexWrap: "wrap", gap: 7 }}>
            {summary.lines.map((line) => (
              <span key={line} style={{ padding: "6px 11px", borderRadius: 999, fontSize: 13, fontWeight: 700, background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)" }}>{line}</span>
            ))}
          </div>
        </motion.div>

        {/* First dish */}
        <div style={{ margin: "24px 0 10px", fontSize: 19, fontWeight: 800, letterSpacing: "-0.025em" }}>{it ? "Il tuo primo piatto" : "Your first dish"}</div>
        {loading ? (
          <div className="animate-pulse" style={{ height: 230, borderRadius: 24, background: "#151518" }} />
        ) : dish ? (
          <motion.div initial={{ rotateY: 90, opacity: 0 }} animate={{ rotateY: 0, opacity: 1 }} transition={{ duration: 0.55, ease: [0.2, 0.9, 0.3, 1.1], delay: 0.15 }} style={{ position: "relative", height: 250, borderRadius: 24, overflow: "hidden", border: `2px solid ${dishAccent}`, boxShadow: `0 0 30px ${dishAccent}55`, background: "#000" }}>
            <img src={getDishImageUrl(dish)} alt={dish.name} className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} onError={(event) => { event.currentTarget.src = DEFAULT_DISH_IMAGE; }} />
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(0,0,0,0.88), rgba(0,0,0,0.2) 50%, rgba(0,0,0,0) 70%)" }} />
            <div style={{ position: "absolute", left: 16, right: 16, bottom: 14, display: "flex", alignItems: "flex-end", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: dishAccent, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {isRestaurantDish ? dish?.restaurant?.name || (it ? "Ristorante" : "Restaurant") : it ? "Ricetta" : "Recipe"}
                </div>
                <div style={{ marginTop: 3, fontSize: 25, fontWeight: 800, letterSpacing: "-0.04em", lineHeight: 1.05, color: "#fff" }}>{dish.name}</div>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={saveFirstDish}
                className="no-accent-border"
                style={{ height: 44, padding: "0 16px", borderRadius: 999, flex: "none", display: "flex", alignItems: "center", gap: 6, border: 0, background: dishSaved ? "rgba(255,255,255,0.16)" : GREEN, color: dishSaved ? "#fff" : "#04140a", fontSize: 14.5, fontWeight: 800, boxShadow: dishSaved ? "none" : "0 10px 24px rgba(43,211,107,0.4)" }}
              >
                {dishSaved ? <Check size={16} strokeWidth={3} /> : null}
                {dishSaved ? (it ? "Salvato" : "Saved") : it ? "Salva" : "Save"}
              </motion.button>
            </div>
          </motion.div>
        ) : (
          <div style={{ borderRadius: 22, padding: "24px 16px", textAlign: "center", background: "#151518", color: "rgba(245,245,247,0.55)", fontSize: 14 }}>
            {it ? "Ancora nessun piatto perfetto per te: arriveranno nel feed." : "No perfect dish yet: they'll show up in your feed."}
          </div>
        )}

        {/* People */}
        <div style={{ margin: "26px 0 10px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: "-0.025em" }}>{it ? "Persone come te" : "People like you"}</div>
          {people.length > 1 ? (
            <button type="button" onClick={() => follow(people.map((person) => person.ownerId))} className="no-accent-border" style={{ height: 32, padding: "0 12px", borderRadius: 999, background: "rgba(43,211,107,0.14)", border: "1px solid rgba(43,211,107,0.55)", color: GREEN, fontSize: 13, fontWeight: 800 }}>
              {it ? "Segui tutti" : "Follow all"}
            </button>
          ) : null}
        </div>
        {loading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {[0, 1, 2].map((i) => <div key={i} className="animate-pulse" style={{ height: 74, borderRadius: 20, background: "#151518" }} />)}
          </div>
        ) : people.length ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {people.map((person, i) => {
              const isFollowed = followed.includes(person.ownerId);
              const photo = normalizeProfilePhotoURL(person.user?.photoURL || person.user?.photoUrl || "");
              const name = person.user?.displayName || person.user?.name || "User";
              return (
                <motion.div key={person.ownerId} initial={{ x: 30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ ...SCREEN_TRANSITION, delay: 0.25 + i * 0.06 }} style={{ display: "flex", alignItems: "center", gap: 12, padding: 10, borderRadius: 20, background: "#141417", border: "1px solid rgba(255,255,255,0.07)" }}>
                  <div style={{ width: 46, height: 46, borderRadius: 999, flex: "none", overflow: "hidden", background: "#232327", display: "grid", placeItems: "center", fontWeight: 800 }}>
                    {photo ? <img src={photo} alt="" className="no-accent-border" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : name.slice(0, 1).toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</div>
                    <div style={{ marginTop: 5, display: "flex", gap: 4 }}>
                      {person.dishes.slice(0, 3).map((item) => (
                        <img key={item.id} src={getDishImageUrl(item, "thumb")} alt="" className="no-accent-border" style={{ width: 30, height: 30, borderRadius: 8, objectFit: "cover", background: "#222" }} onError={(event) => { event.currentTarget.style.visibility = "hidden"; }} />
                      ))}
                    </div>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    onClick={() => follow([person.ownerId])}
                    className="no-accent-border"
                    style={{ height: 38, padding: "0 14px", borderRadius: 999, flex: "none", display: "flex", alignItems: "center", gap: 6, border: isFollowed ? "1px solid rgba(255,255,255,0.18)" : 0, background: isFollowed ? "transparent" : GREEN, color: isFollowed ? "#f5f5f7" : "#04140a", fontSize: 13.5, fontWeight: 800 }}
                  >
                    {isFollowed ? <Check size={15} strokeWidth={3} /> : <UserPlus size={15} strokeWidth={2.5} />}
                    {isFollowed ? (it ? "Segui già" : "Following") : it ? "Segui" : "Follow"}
                  </motion.button>
                </motion.div>
              );
            })}
            {!user && followed.length ? (
              <div style={{ fontSize: 12.5, color: "rgba(245,245,247,0.5)", padding: "2px 4px" }}>
                {it ? "Li seguirai appena crei l'account." : "You'll follow them as soon as you create your account."}
              </div>
            ) : null}
          </div>
        ) : (
          <div style={{ borderRadius: 22, padding: "20px 16px", textAlign: "center", background: "#151518", color: "rgba(245,245,247,0.55)", fontSize: 14 }}>
            {it ? "Nessun suggerimento per ora." : "No suggestions yet."}
          </div>
        )}
      </div>
      <motion.button
        type="button"
        whileTap={{ scale: 0.97 }}
        onClick={() => onDone?.(profile)}
        className="no-accent-border"
        style={{ height: 58, marginTop: 10, borderRadius: 20, border: 0, background: GREEN, color: "#04140a", fontSize: 17, fontWeight: 800, boxShadow: "0 14px 34px rgba(43,211,107,0.38)" }}
      >
        {context === "onboarding" ? (it ? "Continua" : "Continue") : it ? "Fatto" : "Done"}
      </motion.button>
    </>
  );
}

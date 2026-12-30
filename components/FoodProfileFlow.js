"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Check, Pencil, UserPlus, X } from "lucide-react";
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
const iconButton = { width: 40, height: 40, borderRadius: 999, flex: "none", display: "grid", placeItems: "center", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7" };

function ProgressBar({ total, index }) {
  return (
    <div style={{ display: "flex", gap: 4 }}>
      {Array.from({ length: total }).map((_, i) => (
        <span key={i} style={{ flex: 1, height: 4, borderRadius: 999, background: i <= index ? GREEN : "rgba(255,255,255,0.12)", transition: "background 220ms ease" }} />
      ))}
    </div>
  );
}

// Single choice: full-width rows.
function RowOption({ label, selected, onClick }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileTap={{ scale: 0.98 }}
      className="no-accent-border"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        width: "100%",
        minHeight: 62,
        padding: "0 18px",
        borderRadius: 18,
        textAlign: "left",
        background: selected ? "rgba(43,211,107,0.14)" : "#141417",
        border: `1.5px solid ${selected ? GREEN : "rgba(255,255,255,0.08)"}`,
        color: "#f5f5f7",
        fontSize: 17,
        fontWeight: 700,
        letterSpacing: "-0.015em",
        transition: "background 140ms ease, border-color 140ms ease",
      }}
    >
      {label}
      <span style={{ width: 22, height: 22, borderRadius: 999, flex: "none", display: "grid", placeItems: "center", background: selected ? GREEN : "transparent", border: selected ? 0 : "1.5px solid rgba(255,255,255,0.2)", color: "#04140a" }}>
        {selected ? <Check size={14} strokeWidth={3} /> : null}
      </span>
    </motion.button>
  );
}

// Multiple choice: pills that wrap.
function PillOption({ label, selected, disabled, onClick }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileTap={{ scale: 0.95 }}
      className="no-accent-border"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 7,
        height: 48,
        padding: selected ? "0 16px 0 12px" : "0 18px",
        borderRadius: 999,
        background: selected ? GREEN : "#141417",
        border: `1.5px solid ${selected ? GREEN : "rgba(255,255,255,0.1)"}`,
        color: selected ? "#04140a" : disabled ? "rgba(245,245,247,0.3)" : "#f5f5f7",
        fontSize: 15.5,
        fontWeight: 750,
        transition: "background 140ms ease, border-color 140ms ease, color 140ms ease",
      }}
    >
      {selected ? <Check size={16} strokeWidth={3} /> : null}
      {label}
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
  // Taps during the slide to the next question are ignored (a quick second tap would
  // otherwise change the previous answer).
  const advancingRef = useRef(false);

  const [profile, setProfile] = useState(initialProfile?.completedAt ? initialProfile : null);
  const [suggestions, setSuggestions] = useState({ loading: false, dishes: [], people: [] });
  const [savedDishIds, setSavedDishIds] = useState([]);
  const [followed, setFollowed] = useState([]);

  const finish = async (finalAnswers) => {
    const asked = new Set(getVisibleQuestions(finalAnswers).map((item) => item.id));
    const cleaned = Object.fromEntries(Object.entries(finalAnswers).filter(([key]) => asked.has(key)));
    const saved = await saveFoodProfile({ ...cleaned, completedAt: Date.now() }, user?.uid || "");
    setProfile(saved);
    setSavedDishIds([]);
    setFollowed([]);
    setPhase("result");
  };

  const goNext = (nextAnswers = answers) => {
    const nextVisible = getVisibleQuestions(nextAnswers);
    const current = nextVisible.findIndex((item) => item.id === question?.id);
    if (current >= nextVisible.length - 1) {
      finish(nextAnswers);
      return;
    }
    setDirection(1);
    setIndex(current + 1);
    advancingRef.current = true;
    window.setTimeout(() => {
      advancingRef.current = false;
    }, 450);
  };

  const goBack = () => {
    if (index === 0) {
      if (profile) setPhase("result");
      else setPhase("intro");
      return;
    }
    setDirection(-1);
    setIndex((value) => Math.max(0, value - 1));
  };

  useEffect(() => {
    if (phase !== "result" || !profile) return undefined;
    let cancelled = false;
    setSuggestions((prev) => ({ ...prev, loading: true }));
    (async () => {
      try {
        const data = await loadExploreData();
        const dishes = (data?.allDishes || []).filter((dish) => dish?.isPublic !== false && dish?.owner !== user?.uid);
        const picks = pickDishesForProfile(dishes, profile, 6);
        const owners = rankOwnersForProfile(dishes, profile, user?.uid || "").slice(0, 6);
        const people = owners.length ? await getUsersByIds(owners.map((owner) => owner.ownerId)) : [];
        const peopleById = new Map(people.map((person) => [person.id, person]));
        if (cancelled) return;
        setSuggestions({
          loading: false,
          dishes: picks,
          people: owners.map((owner) => ({ ...owner, user: peopleById.get(owner.ownerId) })).filter((owner) => owner.user),
        });
      } catch {
        if (!cancelled) setSuggestions({ loading: false, dishes: [], people: [] });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [phase, profile, user?.uid]);

  const saveDish = async (dish) => {
    if (!dish || savedDishIds.includes(dish.id)) return;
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
    setFollowed((prev) => [...prev, ...next]);
    if (user?.uid) {
      for (const id of next) await followUserFromFoodProfile(user.uid, id);
    } else {
      setPendingFoodProfileActions({ follows: Array.from(new Set([...followed, ...next])) });
    }
  };

  const startQuestions = (fromAnswers = answers) => {
    setAnswers(fromAnswers);
    setDirection(1);
    setIndex(0);
    setPhase("questions");
  };

  const shell = (children) => (
    <div data-no-translate="true" style={{ position: "relative", height: "100dvh", background: "#0a0a0b", color: "#f5f5f7", overflow: "hidden" }}>
      {/* Same top line as every page's top nav (globals.css --app-top-nav-offset): in the iOS
          app env(safe-area-inset-*) reads 0, so it alone would put this under the notch. */}
      <div style={{ position: "relative", height: "100%", display: "flex", flexDirection: "column", maxWidth: 480, margin: "0 auto", padding: "var(--app-top-nav-offset) 20px calc(max(env(safe-area-inset-bottom, 0px), 1.5rem) + 8px)" }}>
        {children}
      </div>
    </div>
  );

  const primaryButton = (label, onClick, enabled = true) => (
    <motion.button
      type="button"
      whileTap={enabled ? { scale: 0.97 } : undefined}
      disabled={!enabled}
      onClick={onClick}
      className="no-accent-border"
      style={{
        flex: "none",
        height: 56,
        marginTop: 12,
        borderRadius: 18,
        border: enabled ? 0 : "1.5px dashed rgba(255,255,255,0.2)",
        background: enabled ? GREEN : "rgba(255,255,255,0.05)",
        color: enabled ? "#04140a" : "rgba(245,245,247,0.35)",
        fontSize: 16.5,
        fontWeight: 800,
        boxShadow: enabled ? "0 12px 30px rgba(43,211,107,0.3)" : "none",
        transition: "background 160ms ease, color 160ms ease",
      }}
    >
      {label}
    </motion.button>
  );

  /* ------------------------------------------------------------------ intro */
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
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end", paddingBottom: 28 }}>
          <div style={{ fontSize: 12.5, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: GREEN }}>{it ? "Profilo food" : "Food profile"}</div>
          <h1 style={{ margin: "10px 0 0", fontSize: 36, fontWeight: 800, letterSpacing: "-0.045em", lineHeight: 1.04 }}>
            {it ? "Come mangi, e come cucini?" : "How do you eat, and how do you cook?"}
          </h1>
          <p style={{ margin: "14px 0 0", fontSize: 16, lineHeight: 1.45, color: "rgba(245,245,247,0.6)" }}>
            {it
              ? "Una decina di domande veloci. Servono a scegliere i piatti che vedi nel feed e le persone da seguire. Puoi cambiare le risposte quando vuoi dalle impostazioni."
              : "About ten quick questions. They decide which dishes you see in your feed and who to follow. You can change your answers any time in Settings."}
          </p>
        </div>
        {primaryButton(it ? "Inizia" : "Start", () => startQuestions(answers))}
      </>
    );
  }

  /* ------------------------------------------------------------------ question */
  if (phase === "questions" && question) {
    const copy = L(question);
    const value = answers[question.id];
    const selectedList = Array.isArray(value) ? value : [];
    const multiOk = selectedList.length >= (question.min || 0);
    const atMax = question.max && selectedList.length >= question.max;
    let buttonLabel = it ? "Avanti" : "Continue";
    if (question.type === "multi" && selectedList.length === 0 && (question.min || 0) === 0) buttonLabel = question.noneLabel?.[it ? "it" : "en"] || (it ? "Nessuno, avanti" : "None, continue");
    if (question.type === "text" && !String(value || "").trim()) buttonLabel = it ? "Salta" : "Skip";
    return shell(
      <>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
          <button type="button" onClick={goBack} aria-label="Back" className="no-accent-border" style={iconButton}>
            <ArrowLeft size={18} />
          </button>
          <div style={{ flex: 1 }}>
            <ProgressBar total={visible.length} index={index} />
          </div>
          {onSkip ? (
            <button type="button" onClick={onSkip} aria-label={it ? "Chiudi" : "Close"} className="no-accent-border" style={iconButton}>
              <X size={17} />
            </button>
          ) : null}
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={question.id}
            initial={{ x: direction * 50, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: direction * -50, opacity: 0, transition: { duration: 0.14 } }}
            transition={SCREEN_TRANSITION}
            style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}
          >
            <h2 style={{ margin: "26px 0 0", fontSize: 29, fontWeight: 800, letterSpacing: "-0.04em", lineHeight: 1.08 }}>{copy.title}</h2>
            {copy.hint ? <p style={{ margin: "8px 0 0", fontSize: 15, color: "rgba(245,245,247,0.5)" }}>{copy.hint}</p> : null}
            <div style={{ flex: 1, minHeight: 0, overflowY: "auto", margin: "22px -4px 0", padding: "2px 4px 12px" }}>
              {question.type === "text" ? (
                <input
                  type="text"
                  value={value || ""}
                  onChange={(event) => setAnswers((prev) => ({ ...prev, [question.id]: event.target.value }))}
                  placeholder={copy.placeholder}
                  className="no-accent-border"
                  style={{ width: "100%", height: 58, padding: "0 18px", borderRadius: 18, background: "#141417", border: "1.5px solid rgba(255,255,255,0.1)", color: "#f5f5f7", fontSize: 19, fontWeight: 700, outline: "none" }}
                />
              ) : question.type === "single" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {question.options.map((option) => (
                    <RowOption
                      key={option.value}
                      label={option[it ? "it" : "en"]}
                      selected={value === option.value}
                      onClick={() => {
                        if (advancingRef.current) return;
                        advancingRef.current = true;
                        const next = { ...answers, [question.id]: option.value };
                        setAnswers(next);
                        window.setTimeout(() => goNext(next), 200);
                      }}
                    />
                  ))}
                </div>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 9 }}>
                  {question.options.map((option) => {
                    const selected = selectedList.includes(option.value);
                    return (
                      <PillOption
                        key={option.value}
                        label={option[it ? "it" : "en"]}
                        selected={selected}
                        disabled={!selected && atMax}
                        onClick={() =>
                          !advancingRef.current &&
                          setAnswers((prev) => {
                            const list = Array.isArray(prev[question.id]) ? prev[question.id] : [];
                            if (list.includes(option.value)) return { ...prev, [question.id]: list.filter((item) => item !== option.value) };
                            if (question.max && list.length >= question.max) return { ...prev, [question.id]: [...list.slice(1), option.value] };
                            return { ...prev, [question.id]: [...list, option.value] };
                          })
                        }
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
        {question.type !== "single" ? primaryButton(buttonLabel, () => goNext(), question.type !== "multi" || multiOk) : null}
      </>
    );
  }

  /* ------------------------------------------------------------------ result */
  const { rows } = describeFoodProfile(profile || {}, language);
  const { dishes, people, loading } = suggestions;
  return shell(
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: GREEN }}>{it ? "Profilo food" : "Food profile"}</div>
          <div style={{ marginTop: 4, fontSize: 23, fontWeight: 800, letterSpacing: "-0.035em" }}>{it ? "Ecco cosa abbiamo capito" : "Here's what we got"}</div>
        </div>
        {onSkip && context === "settings" ? (
          <button type="button" onClick={onSkip} aria-label={it ? "Chiudi" : "Close"} className="no-accent-border" style={iconButton}>
            <X size={17} />
          </button>
        ) : null}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", margin: "0 -20px", padding: "0 20px 12px" }}>
        {/* What we understood */}
        <div style={{ borderRadius: 22, background: "#131316", border: "1px solid rgba(255,255,255,0.08)", overflow: "hidden" }}>
          {rows.map((row, i) => (
            <div key={row.label} style={{ display: "flex", gap: 12, padding: "12px 16px", borderTop: i ? "1px solid rgba(255,255,255,0.06)" : 0 }}>
              <div style={{ width: 112, flex: "none", fontSize: 13.5, fontWeight: 650, color: "rgba(245,245,247,0.45)" }}>{row.label}</div>
              <div style={{ flex: 1, minWidth: 0, fontSize: 14.5, fontWeight: 700, lineHeight: 1.35 }}>{row.value}</div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => startQuestions(profile || {})}
            className="no-accent-border"
            style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 7, height: 46, borderTop: "1px solid rgba(255,255,255,0.06)", background: "transparent", color: GREEN, fontSize: 14.5, fontWeight: 800 }}
          >
            <Pencil size={15} /> {it ? "Cambia risposte" : "Change answers"}
          </button>
        </div>

        {/* Dishes */}
        <div style={{ margin: "24px 0 10px", fontSize: 19, fontWeight: 800, letterSpacing: "-0.025em" }}>{it ? "Piatti per te" : "Dishes for you"}</div>
        {loading ? (
          <div style={{ display: "flex", gap: 10 }}>
            {[0, 1].map((i) => <div key={i} className="animate-pulse" style={{ flex: "0 0 62%", height: 230, borderRadius: 22, background: "#151518" }} />)}
          </div>
        ) : dishes.length ? (
          <div className="scrollbar-hide" style={{ display: "flex", gap: 10, overflowX: "auto", scrollSnapType: "x mandatory", margin: "0 -20px", padding: "0 20px 4px", scrollPaddingLeft: 20 }}>
            {dishes.map((dish) => {
              const isRestaurant = String(dish?.dishMode || "").toLowerCase() === "restaurant";
              const accent = isRestaurant ? "#ff4d5e" : "#ffb020";
              const saved = savedDishIds.includes(dish.id);
              return (
                <div key={dish.id} style={{ position: "relative", flex: "0 0 62%", height: 240, borderRadius: 22, overflow: "hidden", scrollSnapAlign: "start", border: `1.5px solid ${accent}`, background: "#000" }}>
                  <img src={getDishImageUrl(dish)} alt={dish.name} className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} onError={(event) => { event.currentTarget.src = DEFAULT_DISH_IMAGE; }} />
                  <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(0,0,0,0.88), rgba(0,0,0,0.15) 55%, rgba(0,0,0,0) 70%)" }} />
                  <div style={{ position: "absolute", left: 12, right: 12, bottom: 12 }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: accent, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {isRestaurant ? dish?.restaurant?.name || (it ? "Ristorante" : "Restaurant") : it ? "Ricetta" : "Recipe"}
                    </div>
                    <div style={{ marginTop: 2, fontSize: 18, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.1, color: "#fff", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{dish.name}</div>
                    <button
                      type="button"
                      onClick={() => saveDish(dish)}
                      className="no-accent-border"
                      style={{ marginTop: 9, height: 34, padding: "0 13px", borderRadius: 999, display: "inline-flex", alignItems: "center", gap: 5, border: 0, background: saved ? "rgba(255,255,255,0.18)" : GREEN, color: saved ? "#fff" : "#04140a", fontSize: 13, fontWeight: 800 }}
                    >
                      {saved ? <Check size={14} strokeWidth={3} /> : null}
                      {saved ? (it ? "Salvato" : "Saved") : it ? "Salva" : "Save"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ borderRadius: 20, padding: "20px 16px", textAlign: "center", background: "#151518", color: "rgba(245,245,247,0.55)", fontSize: 14 }}>
            {it ? "Ancora niente di adatto: li troverai nel feed." : "Nothing matching yet: you'll find them in your feed."}
          </div>
        )}

        {/* People */}
        <div style={{ margin: "24px 0 10px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: "-0.025em" }}>{it ? "Da seguire" : "Worth following"}</div>
          {people.length > 1 ? (
            <button type="button" onClick={() => follow(people.map((person) => person.ownerId))} className="no-accent-border" style={{ height: 32, padding: "0 12px", borderRadius: 999, background: "transparent", border: "1px solid rgba(43,211,107,0.55)", color: GREEN, fontSize: 13, fontWeight: 800 }}>
              {it ? "Segui tutti" : "Follow all"}
            </button>
          ) : null}
        </div>
        {loading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {[0, 1, 2].map((i) => <div key={i} className="animate-pulse" style={{ height: 70, borderRadius: 18, background: "#151518" }} />)}
          </div>
        ) : people.length ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {people.map((person) => {
              const isFollowed = followed.includes(person.ownerId);
              const photo = normalizeProfilePhotoURL(person.user?.photoURL || person.user?.photoUrl || "");
              const name = person.user?.displayName || person.user?.name || "User";
              return (
                <div key={person.ownerId} style={{ display: "flex", alignItems: "center", gap: 12, padding: 10, borderRadius: 18, background: "#141417", border: "1px solid rgba(255,255,255,0.07)" }}>
                  <div style={{ width: 44, height: 44, borderRadius: 999, flex: "none", overflow: "hidden", background: "#232327", display: "grid", placeItems: "center", fontWeight: 800 }}>
                    {photo ? <img src={photo} alt="" className="no-accent-border" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : name.slice(0, 1).toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</div>
                    <div style={{ marginTop: 2, fontSize: 12.5, color: "rgba(245,245,247,0.5)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {person.dishes.slice(0, 3).map((item) => item.name).join(" · ")}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => follow([person.ownerId])}
                    className="no-accent-border"
                    style={{ height: 36, padding: "0 13px", borderRadius: 999, flex: "none", display: "flex", alignItems: "center", gap: 6, border: isFollowed ? "1px solid rgba(255,255,255,0.18)" : 0, background: isFollowed ? "transparent" : GREEN, color: isFollowed ? "#f5f5f7" : "#04140a", fontSize: 13.5, fontWeight: 800 }}
                  >
                    {isFollowed ? <Check size={15} strokeWidth={3} /> : <UserPlus size={15} strokeWidth={2.5} />}
                    {isFollowed ? (it ? "Seguito" : "Following") : it ? "Segui" : "Follow"}
                  </button>
                </div>
              );
            })}
            {!user && followed.length ? (
              <div style={{ fontSize: 12.5, color: "rgba(245,245,247,0.5)", padding: "2px 4px" }}>
                {it ? "Li seguirai appena crei l'account." : "You'll follow them once you create your account."}
              </div>
            ) : null}
          </div>
        ) : (
          <div style={{ borderRadius: 20, padding: "20px 16px", textAlign: "center", background: "#151518", color: "rgba(245,245,247,0.55)", fontSize: 14 }}>
            {it ? "Nessun suggerimento per ora." : "No suggestions yet."}
          </div>
        )}
      </div>
      {primaryButton(context === "onboarding" ? (it ? "Continua" : "Continue") : it ? "Fatto" : "Done", () => onDone?.(profile))}
    </>
  );
}

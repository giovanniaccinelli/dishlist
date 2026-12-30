"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, PenLine, Hand, House, Utensils, Shuffle } from "lucide-react";
import { useClaudeUIEnabled } from "../lib/claudeUI";
import FoodProfileFlow from "../../components/FoodProfileFlow";
import { hasCompletedFoodProfile } from "../lib/foodProfile";

const FOOD_PROFILE_SEEN_KEY = "dishlist:food-profile:onboarding-seen";
import { motion } from "framer-motion";
import { collection, getDocs, limit, query } from "firebase/firestore";
import { useAuth } from "../lib/auth";
import { db } from "../lib/firebase";
import { getDishImageUrl } from "../lib/dishImage";
import { LANGUAGE_EN, LANGUAGE_IT, useLanguage } from "../../components/LanguageProvider";

const DONE_KEY = "onboarding:done";
const MODE_KEY = "onboarding:mode";
const NAMES_KEY = "onboarding:dishNames";
const SAVED_KEY = "onboarding:guestSavedDishIds";
const SELECTED_DISHES_KEY = "onboarding:selectedDishIds";
const LANGUAGE_CHOICE_KEY = "onboarding:language-choice-done";
const LANGUAGE_EXPLICIT_STORAGE_KEY = "dishlist-language-explicit";
const ONBOARDING_STEP_PREVIEW = [
  { label: "Dish 1", color: "#E64646" },
  { label: "Dish 2", color: "#F59E0B" },
  { label: "Dish 3", color: "#23C268" },
];

function UkFlag() {
  return (
    <svg
      viewBox="0 0 60 40"
      aria-hidden="true"
      className="block h-[4.9rem] w-[7.35rem] shrink-0 overflow-hidden rounded-[1.05rem] shadow-[0_14px_30px_rgba(0,0,0,0.34)]"
    >
      <rect width="60" height="40" fill="#123B86" />
      <path d="M0 0 60 40M60 0 0 40" stroke="#FFFFFF" strokeWidth="8" />
      <path d="M0 0 60 40M60 0 0 40" stroke="#D71F2A" strokeWidth="4" />
      <path d="M30 0v40M0 20h60" stroke="#FFFFFF" strokeWidth="13" />
      <path d="M30 0v40M0 20h60" stroke="#D71F2A" strokeWidth="7" />
    </svg>
  );
}

function ItalyFlag() {
  return (
    <svg
      viewBox="0 0 60 40"
      aria-hidden="true"
      className="block h-[4.9rem] w-[7.35rem] shrink-0 overflow-hidden rounded-[1.05rem] shadow-[0_14px_30px_rgba(0,0,0,0.34)]"
    >
      <rect width="20" height="40" x="0" fill="#159447" />
      <rect width="20" height="40" x="20" fill="#FFFFFF" />
      <rect width="20" height="40" x="40" fill="#E34245" />
    </svg>
  );
}

export default function Onboarding() {
  const router = useRouter();
  const { user } = useAuth();
  const { setLanguage, t } = useLanguage();
  const [step, setStep] = useState(0);
  const claudeUI = useClaudeUIEnabled();
  const [languageGateReady, setLanguageGateReady] = useState(false);
  const [languageGateDone, setLanguageGateDone] = useState(false);
  const [names, setNames] = useState(["", "", ""]);
  const [selectedDishIds, setSelectedDishIds] = useState([null, null, null]);
  const [error, setError] = useState("");
  const [ideaDishes, setIdeaDishes] = useState([]);
  const [ideasLoading, setIdeasLoading] = useState(false);
  // Food profile questionnaire sits on top of the existing onboarding: shown once after the
  // language screen (done or skipped), then the usual onboarding continues unchanged.
  const [foodProfileDone, setFoodProfileDone] = useState(true);
  useEffect(() => {
    try {
      setFoodProfileDone(hasCompletedFoodProfile() || window.localStorage.getItem(FOOD_PROFILE_SEEN_KEY) === "1");
    } catch {}
  }, []);
  const closeFoodProfile = () => {
    try {
      window.localStorage.setItem(FOOD_PROFILE_SEEN_KEY, "1");
    } catch {}
    setFoodProfileDone(true);
  };

  useEffect(() => {
    if (user) router.replace("/");
  }, [user, router]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const alreadyChoseLanguage =
      window.localStorage.getItem(LANGUAGE_CHOICE_KEY) === "1" ||
      window.localStorage.getItem(LANGUAGE_EXPLICIT_STORAGE_KEY) === "1";
    setLanguageGateDone(alreadyChoseLanguage);
    setLanguageGateReady(true);
  }, []);

  const chooseLanguage = async (nextLanguage) => {
    await setLanguage(nextLanguage);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(LANGUAGE_CHOICE_KEY, "1");
    }
    setLanguageGateDone(true);
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const existing = sessionStorage.getItem(NAMES_KEY);
    if (!existing) return;
    try {
      const parsed = JSON.parse(existing);
      if (Array.isArray(parsed) && parsed.length) {
        setNames([parsed[0] || "", parsed[1] || "", parsed[2] || ""]);
      }
    } catch {}
    const selected = sessionStorage.getItem(SELECTED_DISHES_KEY);
    if (!selected) return;
    try {
      const parsedSelected = JSON.parse(selected);
      if (Array.isArray(parsedSelected) && parsedSelected.length) {
        setSelectedDishIds([
          parsedSelected[0] || null,
          parsedSelected[1] || null,
          parsedSelected[2] || null,
        ]);
      }
    } catch {}
  }, []);

  const loadIdeas = useCallback(async () => {
    setIdeasLoading(true);
    try {
      const snapshot = await getDocs(query(collection(db, "dishes"), limit(60)));
      const dishes = snapshot.docs
        .map((doc) => ({ id: doc.id, ...doc.data() }))
        .filter((dish) => dish?.name);
      const shuffled = [...dishes].sort(() => Math.random() - 0.5).slice(0, 6);
      setIdeaDishes(shuffled);
    } catch {
      setIdeaDishes([]);
    } finally {
      setIdeasLoading(false);
    }
  }, []);

  useEffect(() => {
    if (step === 0) return;
    loadIdeas();
  }, [step, loadIdeas]);

  const currentInputStep = step - 1;
  const currentName = names[currentInputStep] || "";
  const trimmedNames = useMemo(() => names.map((n) => n.trim()).filter(Boolean), [names]);

  const persistNamesAndEnter = () => {
    const cleaned = names.map((name) => name.trim());
    if (cleaned.some((name) => !name)) {
      setError(t("Enter all 3 dishes."));
      return;
    }
    if (typeof window !== "undefined") {
      localStorage.setItem(DONE_KEY, "1");
      sessionStorage.setItem(MODE_KEY, "names");
      sessionStorage.setItem(NAMES_KEY, JSON.stringify(cleaned));
      sessionStorage.setItem(SELECTED_DISHES_KEY, JSON.stringify(selectedDishIds));
      sessionStorage.setItem(SAVED_KEY, JSON.stringify([]));
    }
    router.replace("/?onboarding=1");
  };

  const handleContinueName = () => {
    if (!currentName.trim()) {
      setError(t("Enter a dish name."));
      return;
    }
    setError("");
    if (step < 3) {
      setStep((prev) => prev + 1);
      return;
    }
    persistNamesAndEnter();
  };

  const handleBrowseFeed = () => {
    if (typeof window !== "undefined") {
      localStorage.setItem(DONE_KEY, "1");
      sessionStorage.setItem(MODE_KEY, "feed");
      sessionStorage.setItem(SAVED_KEY, JSON.stringify([]));
      sessionStorage.removeItem(NAMES_KEY);
      sessionStorage.removeItem(SELECTED_DISHES_KEY);
    }
    router.replace("/?onboarding=feed");
  };

  const handleSkip = () => {
    handleBrowseFeed();
  };

  if (!languageGateReady) {
    return <div className="h-[100dvh] bg-[#050505]" />;
  }

  if (!languageGateDone && claudeUI) {
    const heroCards = [
      { key: "recipe", color: "#ffb020", glow: "rgba(255,176,32,0.28)", bg: "radial-gradient(circle at 45% 35%, #3a2a0a, #140e05 70%)", Icon: House, style: { left: 10, top: 40, transform: "rotate(-9deg)" } },
      { key: "restaurant", color: "#e64646", glow: "rgba(230,70,70,0.3)", bg: "radial-gradient(circle at 45% 35%, #3a1210, #150707 70%)", Icon: Utensils, style: { right: 10, top: 30, transform: "rotate(8deg)" } },
      { key: "mix", color: "#2bd36b", glow: "rgba(43,211,107,0.28)", bg: "radial-gradient(circle at 45% 35%, #0e3320, #06140c 70%)", Icon: Shuffle, style: { left: 80, top: 0, height: 190, zIndex: 2 } },
    ];
    return (
      <div data-no-translate="true" style={{ position: "relative", height: "100dvh", overflow: "hidden", background: "#0a0a0b", color: "#f5f5f7" }}>
        <div style={{ position: "absolute", inset: 0, background: "radial-gradient(55% 35% at 20% 18%, rgba(230,70,70,0.35), transparent 70%), radial-gradient(55% 35% at 85% 30%, rgba(255,176,32,0.30), transparent 70%), radial-gradient(60% 35% at 50% 55%, rgba(43,211,107,0.20), transparent 70%)" }} />
        <div style={{ position: "relative", height: "100%", display: "flex", flexDirection: "column", padding: "calc(env(safe-area-inset-top) + 5.5rem) 24px calc(env(safe-area-inset-bottom) + 32px)" }}>
          <div style={{ display: "flex", justifyContent: "center" }}>
            <div style={{ position: "relative", width: 300, height: 250 }}>
              {heroCards.map(({ key, color, glow, bg, Icon, style }) => (
                <div
                  key={key}
                  className="no-accent-border"
                  style={{ position: "absolute", width: 140, height: 180, borderRadius: 26, background: bg, border: `1.5px solid ${color}`, boxShadow: `0 0 30px ${glow}, 0 20px 50px rgba(0,0,0,0.5)`, display: "grid", placeItems: "center", color, ...style }}
                >
                  <Icon size={42} strokeWidth={2} />
                </div>
              ))}
            </div>
          </div>
          <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }} aria-hidden="true">
              <div style={{ width: 40, height: 8, borderRadius: 4, background: "#ff4d4d" }} />
              <div style={{ width: 40, height: 8, borderRadius: 4, background: "#ffb020" }} />
              <div style={{ width: 40, height: 8, borderRadius: 4, background: "#2bd36b" }} />
            </div>
            <h1 style={{ margin: 0, fontSize: 40, lineHeight: 1, fontWeight: 800, letterSpacing: "-0.045em" }}>DishList</h1>
            <p style={{ margin: 0, fontSize: 16, lineHeight: 1.4, color: "rgba(245,245,247,0.65)" }}>Choose your language · Scegli la lingua</p>
          </div>
          <div style={{ marginTop: 28, display: "flex", flexDirection: "column", gap: 12 }}>
            <button
              type="button"
              onClick={() => chooseLanguage(LANGUAGE_IT)}
              className="no-accent-border"
              style={{ height: 56, borderRadius: 18, border: 0, background: "#f5f5f7", color: "#0a0a0b", fontSize: 16, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}
            >
              <span aria-hidden="true">🇮🇹</span> Italiano
            </button>
            <button
              type="button"
              onClick={() => chooseLanguage(LANGUAGE_EN)}
              className="no-accent-border"
              style={{ height: 56, borderRadius: 18, border: "1px solid rgba(255,255,255,0.16)", background: "transparent", color: "#f5f5f7", fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}
            >
              <span aria-hidden="true">🇬🇧</span> English
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!languageGateDone) {
    return (
      <div data-no-translate="true" className="h-[100dvh] bg-[#050505] px-4 pb-5 pt-[calc(env(safe-area-inset-top)+1.35rem)] text-white">
        <div className="mx-auto flex h-full max-w-xl flex-col">
          <div className="flex items-center gap-3">
            <img src="/logo-real.png" alt="DishList logo" className="h-10 w-10 rounded-full object-cover" />
            <div>
              <div className="text-[1.55rem] font-black leading-none tracking-[-0.04em]">DishList</div>
              <div className="mt-1 text-[0.78rem] font-bold uppercase tracking-[0.18em] text-white/38">Language</div>
            </div>
          </div>
          <div className="flex flex-1 items-center">
            <div className="w-full space-y-3.5">
              <button
                type="button"
                onClick={() => chooseLanguage(LANGUAGE_EN)}
                className="flex min-h-[7.45rem] w-full items-center gap-4 overflow-hidden rounded-[1.55rem] border border-[#3B82F6]/45 bg-[#121212] p-4 text-left text-white shadow-[0_18px_44px_rgba(0,0,0,0.30),0_0_22px_rgba(59,130,246,0.10),inset_0_1px_0_rgba(255,255,255,0.08)] active:scale-[0.99]"
              >
                <UkFlag />
                <span className="min-w-0 flex-1">
                  <span className="block text-[1.65rem] font-extrabold uppercase leading-none">ENGLISH</span>
                  <span className="mt-2 inline-flex rounded-full border border-white/14 px-3 py-1 text-[0.72rem] font-bold uppercase tracking-[0.12em] text-white/52">
                    Continue
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => chooseLanguage(LANGUAGE_IT)}
                className="flex min-h-[7.45rem] w-full items-center gap-4 overflow-hidden rounded-[1.55rem] border border-[#23C268]/45 bg-[#121212] p-4 text-left text-white shadow-[0_18px_44px_rgba(0,0,0,0.30),0_0_22px_rgba(35,194,104,0.10),inset_0_1px_0_rgba(255,255,255,0.08)] active:scale-[0.99]"
              >
                <ItalyFlag />
                <span className="min-w-0 flex-1">
                  <span className="block text-[1.65rem] font-extrabold uppercase leading-none">ITALIANO</span>
                  <span className="mt-2 inline-flex rounded-full border border-white/14 px-3 py-1 text-[0.72rem] font-bold uppercase tracking-[0.12em] text-white/52">
                    Continua
                  </span>
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!foodProfileDone) {
    return <FoodProfileFlow context="onboarding" onDone={closeFoodProfile} onSkip={closeFoodProfile} />;
  }

  return (
    <div className={`${claudeUI ? "cv-onboarding " : ""}h-[100dvh] overflow-y-auto bg-[#050505] px-4 pb-4 pt-[calc(env(safe-area-inset-top)+2.65rem)] text-white`}>
      <div className="mx-auto flex min-h-full max-w-xl flex-col justify-start">
        <div className="mb-4 flex items-center gap-3">
          <img src="/logo-real.png" alt="DishList logo" className="w-9 h-9 rounded-full object-cover" />
          <h1 className="text-[1.8rem] font-bold leading-none text-white">DishList</h1>
        </div>

        <motion.div
          className="cv-onb-panel flex max-h-[calc(100dvh-env(safe-area-inset-top)-2rem)] flex-col overflow-y-auto rounded-[1.75rem] border border-white/10 bg-[#101010] p-4 shadow-[0_22px_70px_rgba(0,0,0,0.48)]"
          initial={{ scale: 0.97, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
        >
          {step === 0 ? (
            <>
              <div className="mb-3">
                <h2 className="text-[1.7rem] leading-[0.96] font-semibold text-white">
                  {t("Save your first 3 dishes")}
                </h2>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="preserve-blue-border w-full rounded-[1.4rem] border-[2px] border-[#E64646] bg-[#1A1111] px-4 py-3.5 text-left text-white shadow-[0_16px_34px_rgba(230,70,70,0.16)]"
                >
                  <div className="flex h-full flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-[1.35rem] font-semibold leading-[0.96]">{t("Got a few in mind?")}</p>
                        <div className="h-10 w-10 rounded-[0.95rem] bg-[#E64646] text-white flex items-center justify-center shadow-[0_10px_24px_rgba(230,70,70,0.24)] shrink-0">
                          <PenLine size={18} />
                        </div>
                      </div>
                      <p className="mt-2 text-[0.88rem] leading-5 text-white/68 max-w-[17rem]">
                        {t("Start by adding three dishes you already know you want in your DishList.")}
                      </p>
                    </div>
                    <div>
                      <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
                        {t("Steps")}
                      </div>
                      <div className="grid grid-cols-3 gap-2.5">
                        {ONBOARDING_STEP_PREVIEW.map((step) => (
                          <div key={step.label}>
                            <div className="mb-1.5 h-1.5 rounded-full" style={{ backgroundColor: step.color }} />
                            <div className="text-[0.72rem] font-medium text-white/62">{t(step.label)}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleBrowseFeed}
                  className="preserve-green-border w-full rounded-[1.4rem] border-[2px] border-[#F0A623] bg-[#1D1708] px-4 py-3.5 text-left text-white shadow-[0_16px_34px_rgba(240,166,35,0.16)]"
                >
                  <div className="flex h-full flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-[1.35rem] font-semibold leading-none">{t("Swipe on the feed")}</p>
                        <div className="h-10 w-10 rounded-[0.95rem] bg-[#F0A623] text-white flex items-center justify-center shadow-[0_10px_24px_rgba(240,166,35,0.24)] shrink-0">
                          <Hand size={18} />
                        </div>
                      </div>
                      <p className="mt-2 text-[0.88rem] leading-5 text-white/62 max-w-[17rem]">
                        {t("Start swiping right away. After your third save, we ask you to create the profile.")}
                      </p>
                    </div>
                    <div>
                      <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
                        {t("Tags you can explore")}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {["fit", "high protein", "veg", "easy", "comfort", "spicy", "quick", "budget"].map((tag) => (
                          <span
                            key={tag}
                            className={`px-3 py-1 rounded-full text-[11px] border ${tag === "high protein" ? "bg-[#102817] text-[#D9FFE3] border-[#2BD36B]" : tag === "spicy" ? "bg-[#2A1212] text-[#FFD5D5] border-[#E64646]" : tag === "comfort" ? "bg-[#241A09] text-[#FFE2A0] border-[#F0A623]" : "bg-white/8 text-white/68 border-white/12"}`}
                          >
                            {t(tag)}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </button>
              </div>

              <button
                onClick={handleSkip}
                className="mt-3 w-full rounded-[1.15rem] border border-white/10 bg-white/8 px-5 py-3 text-[0.95rem] font-semibold text-white/72 shadow-sm"
              >
                {t("Skip for now")}
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between mb-3">
                <div className="flex gap-2">
                  {[0, 1, 2].map((bar) => (
                    <span
                      key={bar}
                      className={`h-1.5 rounded-full transition-all ${
                        bar < step ? (bar == 0 ? "w-10 bg-[#E85D75]" : bar == 1 ? "w-10 bg-[#F59E0B]" : "w-10 bg-[#2BD36B]") : "w-7 bg-white/14"
                      }`}
                    />
                  ))}
                </div>
                <div className="text-[11px] font-semibold tracking-[0.18em] uppercase text-white/38">
                  {t("Dish")} {step} {t("of")} 3
                </div>
              </div>

              <div className="mb-3">
                <h2 className="text-[1.42rem] leading-none font-semibold mt-1 text-white">
                  {t("Name a dish")}
                </h2>
                <p className="mt-1.5 text-[13px] text-white/55">{t("You can add an image later.")}</p>
              </div>

              <input
                type="text"
                value={currentName}
                onChange={(e) => {
                  setError("");
                  setNames((prev) => {
                    const next = [...prev];
                    next[currentInputStep] = e.target.value;
                    return next;
                  });
                  setSelectedDishIds((prev) => {
                    const next = [...prev];
                    next[currentInputStep] = null;
                    return next;
                  });
                }}
                placeholder={`${t("Dish")} ${step}`}
                className="w-full rounded-full border border-white/12 bg-[#181818] px-3.5 py-3 text-white placeholder:text-white/35 focus:outline-none focus:ring-2 focus:ring-[#E85D75]/25"
              />

              <div className="mt-3">
                <p className="mb-2 text-[13px] font-semibold text-white/68">{t("Some ideas")}</p>
                <div className="grid grid-cols-3 gap-2">
                  {ideaDishes.map((dish) => (
                    <button
                      key={dish.id}
                      type="button"
                      onClick={() => {
                        setError("");
                        setNames((prev) => {
                          const next = [...prev];
                          next[currentInputStep] = dish.name || "";
                          return next;
                        });
                        setSelectedDishIds((prev) => {
                          const next = [...prev];
                          next[currentInputStep] = dish.id || null;
                          return next;
                        });
                      }}
                      className="relative overflow-hidden rounded-[0.95rem] border border-white/10 bg-[#181818] text-left shadow-sm"
                    >
                      <div className="aspect-square overflow-hidden">
                        <img
                          src={getDishImageUrl(dish, "thumb")}
                          alt={dish.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="absolute inset-x-0 bottom-0 bg-[linear-gradient(180deg,transparent_0%,rgba(0,0,0,0.76)_100%)] px-1.5 py-1.5">
                        <div className="line-clamp-2 text-[10px] font-semibold leading-tight text-white">
                          {dish.name}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
                {!ideasLoading && !ideaDishes.length ? (
                  <p className="mt-3 text-sm text-white/45">{t("No ideas yet.")}</p>
                ) : null}
              </div>

              {error ? <p className="mt-3 text-sm text-red-500">{error}</p> : null}

              <div className="mt-4 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setStep((prev) => (prev > 1 ? prev - 1 : 0));
                  }}
                  className="w-12 h-12 rounded-full border border-white/10 flex items-center justify-center bg-white/8 text-white shadow-sm"
                    aria-label={t("Previous step")}
                >
                  <ArrowLeft size={20} />
                </button>

                {step < 3 ? (
                  <button
                    type="button"
                    onClick={handleContinueName}
                    disabled={!currentName.trim()}
                    className="flex h-14 w-14 items-center justify-center rounded-full border border-[#45C47A]/45 bg-[#1FA463] text-white shadow-[0_12px_26px_rgba(31,164,99,0.22)] disabled:opacity-40"
                    aria-label={t("Continue")}
                  >
                    <ArrowRight size={22} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={persistNamesAndEnter}
                    disabled={trimmedNames.length !== 3}
                    className="rounded-full border border-[#45C47A]/45 bg-[#1FA463] px-6 py-3 font-semibold text-white shadow-[0_12px_26px_rgba(31,164,99,0.22)] disabled:opacity-40"
                  >
                    {t("Enter DishList")}
                  </button>
                )}
              </div>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}

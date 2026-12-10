"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Lock, Plus, ShoppingCart, Star, Trash2, X } from "lucide-react";
import { useClaudeUIEnabled } from "../app/lib/claudeUI";
import { useLanguage } from "./LanguageProvider";
import { DEFAULT_DISH_IMAGE, getDishImageUrl } from "../app/lib/dishImage";
import { hasDishMedia } from "../app/lib/dishContent";
import { getDishIngredientItems, getIngredientPillStyle } from "../app/lib/ingredients";
import { TAG_DECOR } from "../app/lib/tagDecor";
import { getTagForDishlistId, isTagDishlistId } from "../app/lib/tagDishlists";
import { getDarkTagChipClass, getTagChipClass } from "../app/lib/tags";

const PICKER_ORDER = ["all_dishes", "saved", "uploaded", "to_try"];

function NoPhotoDishPreview({ dish, compact = false }) {
  const isRestaurant = String(dish?.dishMode || "").toLowerCase() === "restaurant";
  const restaurantName = String(dish?.restaurant?.name || dish?.restaurantName || dish?.placeName || "").trim();
  const ingredients = isRestaurant ? [] : getDishIngredientItems(dish).slice(0, compact ? 3 : 6);
  return (
    <div className={`relative flex h-full w-full items-start justify-center overflow-hidden bg-black px-1.5 text-white ${compact ? "pt-3" : "pt-7"}`} style={{ boxShadow: `inset 0 0 0 2px ${isRestaurant ? "#E64646" : "#E4B43F"}, inset 0 0 28px ${isRestaurant ? "rgba(230,70,70,0.18)" : "rgba(228,180,63,0.16)"}` }}>
      {isRestaurant ? (
        <span className={`max-w-[88%] truncate rounded-full border border-[#E64646]/38 bg-[#2A1010]/88 px-2 py-1 font-black leading-none text-[#FFD4D0] ${compact ? "text-[7px]" : "text-[11px]"}`}>
          {restaurantName || "Ristorante"}
        </span>
      ) : (
        <div className={`flex w-full flex-wrap justify-center gap-1 overflow-hidden ${compact ? "max-h-8" : "max-h-[3.5rem]"}`}>
          {ingredients.map((item) => (
            <span key={item.key} className={`inline-flex max-w-[92%] items-center rounded-full border font-bold leading-none ${compact ? "min-h-4 px-1 py-0.5 text-[7px]" : "min-h-5 px-2 py-0.5 text-[10px]"}`} style={getIngredientPillStyle(item.color, true)}>
              <span className="truncate">{item.name}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function StoryStatIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 24" fill="none" aria-hidden="true" className="shrink-0">
      <circle cx="12" cy="12" r="4.05" stroke="#2BD36B" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="6.8" stroke="#2BD36B" strokeWidth="1.8" opacity="0.88" />
      <path d="M1.35 3.55V8.7" stroke="#2BD36B" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M0.2 3.55V6.2" stroke="#2BD36B" strokeWidth="1.25" strokeLinecap="round" />
      <path d="M2.5 3.55V6.2" stroke="#2BD36B" strokeWidth="1.25" strokeLinecap="round" />
      <path d="M1.35 8.7V19" stroke="#2BD36B" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M23.6 3.55C20.95 4.92 19.65 7.02 19.65 9.68V12.08" stroke="#2BD36B" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M23.6 3.55V19" stroke="#2BD36B" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function orderPickerLists(lists = [], pinAllDishesFirst = false) {
  const systemRank = new Map(PICKER_ORDER.map((id, index) => [id, index]));
  return [...lists].sort((a, b) => {
    if (pinAllDishesFirst) {
      if (a.id === "all_dishes") return -1;
      if (b.id === "all_dishes") return 1;
    }
    const aRank = systemRank.has(a.id) ? systemRank.get(a.id) : 50;
    const bRank = systemRank.has(b.id) ? systemRank.get(b.id) : 50;
    return aRank - bRank;
  });
}

function getSortingTagCardClass(dishlist, darkMode = false) {
  const tag = isTagDishlistId(dishlist?.id) ? getTagForDishlistId(dishlist.id) : dishlist?.tag;
  if (!tag) return "";
  const active = Number(dishlist?.count || 0) > 0;
  return darkMode ? getDarkTagChipClass(tag, active) : getTagChipClass(tag, active);
}

function getDishlistDisplayName(dishlist, t = (value) => value) {
  const tag = isTagDishlistId(dishlist?.id) ? getTagForDishlistId(dishlist.id) : dishlist?.tag;
  if (tag) {
    const translated = t(tag);
    return translated ? translated.charAt(0).toUpperCase() + translated.slice(1) : translated;
  }
  return t(dishlist?.name || "");
}

function DishlistPickerLoadingState({ label = "Carica", darkMode = false, overlay = false }) {
  const content = (
    <div className="no-accent-border flex h-32 w-32 flex-col items-center justify-center rounded-full bg-black/82 text-[#2BD36B] shadow-[0_22px_58px_rgba(0,0,0,0.42)]">
      <span className="dishlist-action-spinner text-[2.35rem]" />
      <span className="mt-2 text-[12px] font-black uppercase tracking-[0.16em] text-white/88">{label}</span>
    </div>
  );

  if (overlay) {
    return (
      <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/45 backdrop-blur-[3px]">
        {content}
      </div>
    );
  }

  return (
    <div className={`flex min-h-0 flex-1 items-center justify-center rounded-[1.4rem] px-4 py-10 ${darkMode ? "bg-white/8" : "bg-[#F2EFE8]"}`}>
      {content}
    </div>
  );
}

export default function DishlistPickerModal({
  open,
  onClose,
  lists = [],
  dishName = "dish",
  loading = false,
  saving = false,
  title = "Salva in",
  eyebrow = "",
  mode = "multiple",
  selectedIds = [],
  lockedIds = [],
  onToggle,
  onSelect,
  onConfirm,
  confirmLabel = "Save",
  variant = "sheet",
  dishPreview = null,
  dishData = null,
  storyOption = false,
  storySelected = false,
  onToggleStory,
  publicDish = true,
  onTogglePublicDish,
  onDiscard,
  onShoppingListAdd,
  queueCount = 0,
  upcomingDishes = [],
}) {
  const { darkMode, t, language } = useLanguage();
  const claudeUI = useClaudeUIEnabled();
  const [sortingSearch, setSortingSearch] = useState("");
  const [shoppingListSaving, setShoppingListSaving] = useState(false);
  const [shoppingListAdded, setShoppingListAdded] = useState(false);
  const selectedSet = new Set(selectedIds);
  const lockedSet = new Set(lockedIds);
  const resolvedDishData = dishData || dishPreview;
  const showShoppingListOption = resolvedDishData
    ? String(resolvedDishData?.dishMode || "").toLowerCase() !== "restaurant"
    : typeof onShoppingListAdd === "function";
  const isSwipeCard = variant === "swipe";
  const isSortingCard = variant === "sorting";
  const orderedLists = isSortingCard ? lists : orderPickerLists(lists, isSwipeCard);
  useEffect(() => {
    if (!open) {
      setSortingSearch("");
      setShoppingListSaving(false);
      setShoppingListAdded(false);
    }
  }, [open]);
  useEffect(() => {
    setShoppingListSaving(false);
    setShoppingListAdded(false);
  }, [resolvedDishData?.id, resolvedDishData?.name]);
  const displayedLists = useMemo(() => {
    if (!isSortingCard) return orderedLists;
    const query = sortingSearch.trim().toLowerCase();
    if (!query) return orderedLists;
    return orderedLists.filter((dishlist) => getDishlistDisplayName(dishlist, t).toLowerCase().includes(query));
  }, [isSortingCard, orderedLists, sortingSearch, t]);
  const hasUnlockedSelection = selectedIds.some((id) => !lockedSet.has(id));
  const resolvedConfirmLabel = isSortingCard ? (hasUnlockedSelection ? "Aggiungi" : "Salta") : confirmLabel;
  const sortingSearchPlaceholder = t(language === "it" ? "Cerca dishlist" : "Search dishlist");
  const accentPalette = [
    { border: "#2BD36B", bg: "#ECFFF1", darkBg: "#12351F", soft: "rgba(43,211,107,0.16)" },
    { border: "#D7B443", bg: "#FFF8D9", darkBg: "#332B10", soft: "rgba(215,180,67,0.18)" },
    { border: "#E94B35", bg: "#FFF0EC", darkBg: "#371813", soft: "rgba(233,75,53,0.16)" },
  ];
  const getAccent = (dishlist, index) => {
    if (dishlist.id === "all_dishes") return { border: "#2BD36B", bg: "#ECFFF1", darkBg: "#12351F", soft: "rgba(43,211,107,0.16)" };
    if (dishlist.id === "saved") return { border: "#2BD36B", bg: "#ECFFF1", darkBg: "#12351F", soft: "rgba(43,211,107,0.16)" };
    if (dishlist.id === "to_try") return { border: "#2BD36B", bg: "#ECFFF1", darkBg: "#12351F", soft: "rgba(43,211,107,0.16)" };
    if (dishlist.id === "uploaded") return { border: "#2BD36B", bg: "#ECFFF1", darkBg: "#12351F", soft: "rgba(43,211,107,0.16)" };
    return { border: "#2BD36B", bg: "#ECFFF1", darkBg: "#12351F", soft: "rgba(43,211,107,0.16)" };
  };
  const handleShoppingListPress = async () => {
    if (shoppingListSaving) return;
    if (typeof onShoppingListAdd === "function") {
      setShoppingListSaving(true);
      const ok = await Promise.resolve(onShoppingListAdd(resolvedDishData)).catch(() => false);
      setShoppingListSaving(false);
      if (ok !== false) {
        setShoppingListAdded(true);
        window.setTimeout(() => setShoppingListAdded(false), 1200);
      }
      return;
    }
    onToggle?.({ id: "shopping_list", name: t("Shopping list"), type: "special" });
  };

  if (claudeUI && isSortingCard) {
    const dish = dishPreview || resolvedDishData;
    const isRestaurantDish = String(dish?.dishMode || "").toLowerCase() === "restaurant";
    const accent = isRestaurantDish ? "#ff4d5e" : "#ffb020";
    const accentSoft = isRestaurantDish ? "rgba(255,77,94,0.32)" : "rgba(255,176,32,0.3)";
    const restaurantName = String(dish?.restaurant?.name || dish?.restaurantName || "").trim();
    const selectedCount = selectedIds.filter((id) => !lockedSet.has(id)).length;
    const it = language === "it";
    const remaining = Math.max(1, Number(queueCount) || 1);
    const listCover = (dishlist) => {
      if (dishlist.coverThumbURL || dishlist.coverCardURL || dishlist.coverURL) return dishlist.coverThumbURL || dishlist.coverCardURL || dishlist.coverURL;
      const first = (Array.isArray(dishlist.dishes) ? dishlist.dishes : []).find((item) => item && hasDishMedia(item));
      return first ? getDishImageUrl(first, "thumb") : "";
    };
    const peek = (Array.isArray(upcomingDishes) ? upcomingDishes : []).slice(0, 2);
    return (
      <AnimatePresence>
        {open ? (
          <motion.div
            className="fixed inset-0 z-[120] flex items-end justify-center"
            style={{ background: "rgba(0,0,0,0.72)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)", padding: "0 8px 8px" }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          >
            <motion.div
              className="no-accent-border relative flex w-full max-w-md flex-col overflow-hidden"
              style={{ height: "min(92dvh, 52rem)", borderRadius: 32, background: "#0b0b0d", border: "1px solid rgba(255,255,255,0.1)", boxShadow: "0 40px 90px rgba(0,0,0,0.75)", color: "#f5f5f7" }}
              initial={{ y: 50, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              onClick={(event) => event.stopPropagation()}
            >
              {/* Header: queue counter + close */}
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 16px 12px" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase", color: "#2bd36b" }}>
                    {it ? "Da smistare" : "To sort"}
                  </div>
                  <div style={{ marginTop: 2, fontSize: 20, fontWeight: 800, letterSpacing: "-0.03em" }}>
                    {it ? `${remaining} ${remaining === 1 ? "piatto" : "piatti"} in Tutti` : `${remaining} ${remaining === 1 ? "dish" : "dishes"} in All`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t("Close")}
                  className="no-accent-border"
                  style={{ width: 38, height: 38, borderRadius: 999, flex: "none", display: "grid", placeItems: "center", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7" }}
                >
                  <X size={17} />
                </button>
              </div>

              {/* Hero: the dish, with the next ones peeking behind */}
              <div style={{ position: "relative", flex: "none", height: "min(34dvh, 17rem)", margin: "0 16px", marginTop: peek.length ? 10 : 0 }}>
                {peek.map((item, index) => (
                  <div
                    key={item.id || index}
                    style={{
                      position: "absolute",
                      inset: 0,
                      borderRadius: 26,
                      overflow: "hidden",
                      transform: `translateY(${-(index + 1) * 9}px) scale(${1 - (index + 1) * 0.055})`,
                      opacity: index === 0 ? 0.55 : 0.3,
                      background: "#1a1a1e",
                      border: "1px solid rgba(255,255,255,0.08)",
                      zIndex: 2 - index,
                    }}
                  >
                    {hasDishMedia(item) ? (
                      <img src={getDishImageUrl(item, "thumb")} alt="" className="no-accent-border" style={{ width: "100%", height: "100%", objectFit: "cover", filter: "brightness(0.6)" }} />
                    ) : null}
                  </div>
                ))}
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.div
                    key={dish?.id || "dish"}
                    style={{
                      position: "absolute",
                      inset: 0,
                      zIndex: 5,
                      borderRadius: 26,
                      overflow: "hidden",
                      background: "#000",
                      border: `2px solid ${accent}`,
                      boxShadow: `0 0 34px ${accentSoft}, 0 18px 40px rgba(0,0,0,0.5)`,
                    }}
                    initial={{ x: 60, opacity: 0, scale: 0.94 }}
                    animate={{ x: 0, opacity: 1, scale: 1 }}
                    exit={{ x: -80, opacity: 0, scale: 0.94, transition: { duration: 0.22 } }}
                    transition={{ type: "spring", stiffness: 320, damping: 30 }}
                  >
                    {dish && hasDishMedia(dish) ? (
                      <img
                        src={getDishImageUrl(dish)}
                        alt={dish?.name || dishName}
                        className="no-accent-border"
                        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
                        onError={(event) => {
                          event.currentTarget.src = DEFAULT_DISH_IMAGE;
                        }}
                      />
                    ) : (
                      <NoPhotoDishPreview dish={dish} />
                    )}
                    <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(0,0,0,0.86) 0%, rgba(0,0,0,0.35) 38%, rgba(0,0,0,0) 62%)" }} />
                    <div style={{ position: "absolute", left: 16, right: 16, bottom: 14 }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          maxWidth: "100%",
                          padding: "4px 10px",
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 800,
                          background: isRestaurantDish ? "rgba(255,77,94,0.2)" : "rgba(255,176,32,0.2)",
                          border: `1px solid ${accent}`,
                          color: isRestaurantDish ? "#ffd2d6" : "#ffe2a8",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {isRestaurantDish ? restaurantName || (it ? "Ristorante" : "Restaurant") : it ? "Ricetta" : "Recipe"}
                      </span>
                      <div style={{ marginTop: 7, fontSize: 26, fontWeight: 800, letterSpacing: "-0.04em", lineHeight: 1.05, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textShadow: "0 2px 10px rgba(0,0,0,0.5)" }}>
                        {dish?.name || dishName}
                      </div>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Where does it go? */}
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "18px 16px 10px" }}>
                <div style={{ flex: "none", fontSize: 17, fontWeight: 800, letterSpacing: "-0.02em" }}>{it ? "Dove lo metti?" : "Where does it go?"}</div>
                <input
                  type="text"
                  value={sortingSearch}
                  onChange={(event) => setSortingSearch(event.target.value)}
                  placeholder={sortingSearchPlaceholder}
                  className="no-accent-border"
                  style={{ flex: 1, minWidth: 0, height: 36, padding: "0 13px", borderRadius: 999, background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)", color: "#f5f5f7", fontSize: 16, fontWeight: 600, outline: "none" }}
                />
              </div>

              {saving ? <DishlistPickerLoadingState label={t("Saving...")} overlay /> : null}
              <div style={{ position: "relative", flex: 1, minHeight: 0, overflowY: "auto", padding: "2px 16px 16px", WebkitOverflowScrolling: "touch" }}>
                {showShoppingListOption ? (
                  <button
                    type="button"
                    onClick={handleShoppingListPress}
                    disabled={shoppingListSaving}
                    className="no-accent-border"
                    style={{ width: "100%", display: "flex", alignItems: "center", gap: 11, padding: "10px 12px", marginBottom: 10, borderRadius: 18, textAlign: "left", background: shoppingListAdded ? "rgba(43,211,107,0.16)" : "#151518", border: `1.5px solid ${shoppingListAdded ? "#2bd36b" : "rgba(43,211,107,0.26)"}`, color: "#f5f5f7", opacity: shoppingListSaving ? 0.7 : 1 }}
                  >
                    <span style={{ width: 34, height: 34, borderRadius: 11, flex: "none", display: "grid", placeItems: "center", background: shoppingListAdded ? "#2bd36b" : "rgba(43,211,107,0.14)", color: shoppingListAdded ? "#04140a" : "#2bd36b" }}>
                      {shoppingListSaving ? <span className="dishlist-action-spinner h-3.5 w-3.5" /> : shoppingListAdded ? <Check size={17} strokeWidth={2.8} /> : <ShoppingCart size={17} strokeWidth={2.3} />}
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 700 }}>{t("Shopping list")}</span>
                  </button>
                ) : null}
                {loading ? (
                  <DishlistPickerLoadingState label={t("Loading")} darkMode />
                ) : displayedLists.length === 0 ? (
                  <div style={{ borderRadius: 20, padding: "28px 16px", textAlign: "center", fontSize: 14, background: "#151518", color: "rgba(245,245,247,0.6)" }}>
                    {sortingSearch.trim() ? t("No results") : t("No dishlists yet.")}
                  </div>
                ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
                    {displayedLists.map((dishlist) => {
                      const selected = selectedSet.has(dishlist.id);
                      const locked = lockedSet.has(dishlist.id);
                      const tag = isTagDishlistId(dishlist.id) ? getTagForDishlistId(dishlist.id) : "";
                      const TagIcon = tag ? TAG_DECOR[tag]?.icon : null;
                      const cover = TagIcon ? "" : listCover(dishlist);
                      const name = getDishlistDisplayName(dishlist, t);
                      return (
                        <motion.button
                          key={dishlist.id}
                          type="button"
                          whileTap={{ scale: 0.95 }}
                          onClick={() => {
                            if (locked) return;
                            onToggle?.(dishlist);
                          }}
                          className="no-accent-border"
                          style={{ position: "relative", display: "flex", flexDirection: "column", gap: 6, padding: 0, background: "transparent", border: 0, textAlign: "left", minWidth: 0, color: "#f5f5f7", opacity: locked && !selected ? 0.55 : 1 }}
                        >
                          <span
                            style={{
                              position: "relative",
                              width: "100%",
                              aspectRatio: "1 / 1",
                              borderRadius: 18,
                              overflow: "hidden",
                              display: "grid",
                              placeItems: "center",
                              background: "#1a1a1e",
                              boxShadow: selected ? "0 0 0 2.5px #2bd36b, 0 8px 22px rgba(43,211,107,0.32)" : "0 0 0 1px rgba(255,255,255,0.08)",
                              transition: "box-shadow 160ms ease",
                            }}
                          >
                            {TagIcon ? (
                              <TagIcon className={`h-8 w-8 ${TAG_DECOR[tag]?.iconClass || ""}`} strokeWidth={2.1} />
                            ) : cover ? (
                              <img src={cover} alt="" className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                            ) : dishlist.id === "saved" ? (
                              <Star size={26} className="text-[#D9B550] fill-[#F3D88C]" />
                            ) : (
                              <span style={{ fontSize: 26, fontWeight: 800, color: "rgba(245,245,247,0.55)" }}>{name.slice(0, 1).toUpperCase()}</span>
                            )}
                            {selected ? <span style={{ position: "absolute", inset: 0, background: "rgba(43,211,107,0.22)" }} /> : null}
                            <span
                              style={{
                                position: "absolute",
                                top: 7,
                                right: 7,
                                width: 24,
                                height: 24,
                                borderRadius: 999,
                                display: "grid",
                                placeItems: "center",
                                background: selected ? "#2bd36b" : "rgba(0,0,0,0.45)",
                                border: selected ? "0" : "1.5px solid rgba(255,255,255,0.6)",
                                color: "#04140a",
                                boxShadow: "0 2px 6px rgba(0,0,0,0.35)",
                              }}
                            >
                              {locked ? <Lock size={12} color={selected ? "#04140a" : "#f5f5f7"} /> : selected ? <Check size={15} strokeWidth={3} /> : null}
                            </span>
                          </span>
                          <span style={{ display: "block", padding: "0 2px" }}>
                            <span style={{ display: "block", fontSize: 13, fontWeight: 750, lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: selected ? "#7cf2ae" : "#f5f5f7" }}>{name}</span>
                            <span style={{ display: "block", marginTop: 1, fontSize: 11.5, color: "rgba(245,245,247,0.45)" }}>{Number(dishlist.count || 0)} {t("dishes")}</span>
                          </span>
                        </motion.button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Actions */}
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px calc(env(safe-area-inset-bottom, 0px) + 14px)", borderTop: "1px solid rgba(255,255,255,0.08)", background: "#0b0b0d" }}>
                {onDiscard ? (
                  <button
                    type="button"
                    onClick={onDiscard}
                    disabled={saving}
                    aria-label={t("Remove saved dish")}
                    className="no-accent-border"
                    style={{ height: 52, padding: "0 16px", borderRadius: 18, flex: "none", display: "flex", alignItems: "center", gap: 7, background: "rgba(255,77,94,0.1)", border: "1px solid rgba(255,77,94,0.35)", color: "#ff6b78", fontSize: 14, fontWeight: 750 }}
                  >
                    <Trash2 size={17} strokeWidth={2.2} />
                    {it ? "Rimuovi" : "Remove"}
                  </button>
                ) : null}
                <motion.button
                  type="button"
                  onClick={onConfirm}
                  disabled={saving}
                  whileTap={{ scale: 0.97 }}
                  className="no-accent-border"
                  style={{
                    flex: 1,
                    height: 52,
                    borderRadius: 18,
                    border: selectedCount > 0 ? 0 : "1px solid rgba(255,255,255,0.14)",
                    background: selectedCount > 0 ? "#2bd36b" : "rgba(255,255,255,0.08)",
                    color: selectedCount > 0 ? "#04140a" : "#f5f5f7",
                    fontSize: 16,
                    fontWeight: 800,
                    boxShadow: selectedCount > 0 ? "0 12px 30px rgba(43,211,107,0.32)" : "none",
                    opacity: saving ? 0.6 : 1,
                    transition: "background 160ms ease, color 160ms ease, box-shadow 160ms ease",
                  }}
                >
                  {saving
                    ? t("Saving...")
                    : selectedCount > 0
                      ? it
                        ? `Aggiungi a ${selectedCount} ${selectedCount === 1 ? "dishlist" : "dishlist"}`
                        : `Add to ${selectedCount} ${selectedCount === 1 ? "dishlist" : "dishlists"}`
                      : it
                        ? "Salta, lascialo in Tutti"
                        : "Skip, keep it in All"}
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    );
  }

  if (claudeUI && !isSortingCard) {
    const previewDish = dishPreview || resolvedDishData;
    const isRestaurantDish = String(previewDish?.dishMode || "").toLowerCase() === "restaurant";
    const dishAccent = isRestaurantDish ? "#e64646" : "#ffb020";
    const selectedCount = selectedIds.filter((id) => !lockedSet.has(id)).length;
    const listCover = (dishlist) => {
      if (dishlist.coverThumbURL || dishlist.coverCardURL || dishlist.coverURL) return dishlist.coverThumbURL || dishlist.coverCardURL || dishlist.coverURL;
      const first = (Array.isArray(dishlist.dishes) ? dishlist.dishes : []).find((dish) => dish && hasDishMedia(dish));
      return first ? getDishImageUrl(first, "thumb") : "";
    };
    const quickTile = ({ key, active, busy, onClick, icon, label }) => (
      <button
        key={key}
        type="button"
        onClick={onClick}
        disabled={busy}
        className="no-accent-border"
        style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, padding: "12px 12px", borderRadius: 18, textAlign: "left", background: active ? "rgba(43,211,107,0.16)" : "#16161a", border: `1.5px solid ${active ? "#2bd36b" : "rgba(43,211,107,0.28)"}`, color: "#f5f5f7", opacity: busy ? 0.7 : 1 }}
      >
        <span style={{ width: 34, height: 34, borderRadius: 11, flex: "none", display: "grid", placeItems: "center", background: active ? "#2bd36b" : "rgba(43,211,107,0.14)", color: active ? "#04140a" : "#2bd36b" }}>
          {busy ? <span className="dishlist-action-spinner h-3.5 w-3.5" /> : active ? <Check size={17} strokeWidth={2.8} /> : icon}
        </span>
        <span style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.15, overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
      </button>
    );
    return (
      <AnimatePresence>
        {open ? (
          <motion.div
            className="fixed inset-0 z-[120] flex items-end justify-center"
            style={{ background: "rgba(0,0,0,0.66)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", padding: "0 8px 8px" }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          >
            <motion.div
              className="no-accent-border relative flex w-full max-w-md flex-col overflow-hidden"
              style={{ maxHeight: "min(86dvh, 46rem)", borderRadius: 30, background: "#0d0d10", border: "1px solid rgba(255,255,255,0.12)", boxShadow: "0 40px 90px rgba(0,0,0,0.7)", color: "#f5f5f7" }}
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 30, opacity: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div style={{ position: "absolute", inset: "0 0 auto 0", height: 160, background: `radial-gradient(90% 100% at 15% 0%, ${isRestaurantDish ? "rgba(230,70,70,0.28)" : "rgba(255,176,32,0.26)"}, transparent 70%)`, pointerEvents: "none" }} />
              <div style={{ position: "relative", padding: "10px 16px 0" }}>
                <div style={{ width: 40, height: 5, borderRadius: 999, background: "rgba(255,255,255,0.2)", margin: "0 auto 14px" }} />
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  {previewDish ? (
                    <div style={{ width: 68, height: 68, borderRadius: 20, flex: "none", overflow: "hidden", position: "relative", border: `2px solid ${dishAccent}`, boxShadow: `0 0 26px ${isRestaurantDish ? "rgba(230,70,70,0.35)" : "rgba(255,176,32,0.32)"}`, background: "#000" }}>
                      {hasDishMedia(previewDish) ? (
                        <img src={getDishImageUrl(previewDish, "thumb")} alt="" className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} onError={(event) => { event.currentTarget.src = DEFAULT_DISH_IMAGE; }} />
                      ) : (
                        <NoPhotoDishPreview dish={previewDish} compact />
                      )}
                    </div>
                  ) : null}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: "#2bd36b" }}>{eyebrow || title}</div>
                    <div style={{ marginTop: 3, fontSize: 22, fontWeight: 800, letterSpacing: "-0.035em", lineHeight: 1.1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {previewDish?.name || dishName}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label={t("Close")}
                    className="no-accent-border"
                    style={{ width: 38, height: 38, borderRadius: 999, flex: "none", display: "grid", placeItems: "center", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7", alignSelf: "flex-start" }}
                  >
                    <X size={17} />
                  </button>
                </div>
                {storyOption || showShoppingListOption ? (
                  <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
                    {storyOption ? quickTile({ key: "story", active: storySelected, onClick: onToggleStory, icon: <StoryStatIcon size={17} />, label: t("Lo sto mangiando") }) : null}
                    {showShoppingListOption ? quickTile({ key: "shop", active: shoppingListAdded, busy: shoppingListSaving, onClick: handleShoppingListPress, icon: <ShoppingCart size={17} strokeWidth={2.3} />, label: t("Shopping list") }) : null}
                  </div>
                ) : null}
                <div style={{ marginTop: 18, marginBottom: 10, fontSize: 17, fontWeight: 800, letterSpacing: "-0.02em" }}>{title}</div>
              </div>
              {saving ? <DishlistPickerLoadingState label={t("Saving...")} overlay /> : null}
              <div style={{ position: "relative", flex: 1, minHeight: 0, overflowY: "auto", padding: "0 16px 16px", WebkitOverflowScrolling: "touch" }}>
                {loading ? (
                  <DishlistPickerLoadingState label={t("Loading")} darkMode />
                ) : displayedLists.length === 0 ? (
                  <div style={{ borderRadius: 20, padding: "28px 16px", textAlign: "center", fontSize: 14, background: "#16161a", color: "rgba(245,245,247,0.6)" }}>{t("No dishlists yet.")}</div>
                ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                    {displayedLists.map((dishlist) => {
                      const selected = selectedSet.has(dishlist.id);
                      const locked = lockedSet.has(dishlist.id);
                      const tag = isTagDishlistId(dishlist.id) ? getTagForDishlistId(dishlist.id) : "";
                      const TagIcon = tag ? TAG_DECOR[tag]?.icon : null;
                      const cover = TagIcon ? "" : listCover(dishlist);
                      return (
                        <button
                          key={dishlist.id}
                          type="button"
                          onClick={() => {
                            if (mode === "single") {
                              onSelect?.(dishlist);
                              return;
                            }
                            if (locked) return;
                            onToggle?.(dishlist);
                          }}
                          className="no-accent-border"
                          style={{ position: "relative", display: "flex", alignItems: "center", gap: 10, padding: 8, borderRadius: 18, textAlign: "left", minWidth: 0, background: selected ? "rgba(43,211,107,0.14)" : "#16161a", border: `1.5px solid ${selected ? "#2bd36b" : "rgba(255,255,255,0.07)"}`, boxShadow: selected ? "0 0 22px rgba(43,211,107,0.18)" : "none", color: "#f5f5f7", opacity: locked && !selected ? 0.6 : 1 }}
                        >
                          <span style={{ width: 46, height: 46, borderRadius: 13, flex: "none", overflow: "hidden", position: "relative", display: "grid", placeItems: "center", background: "#222227" }}>
                            {TagIcon ? (
                              <TagIcon className={`h-6 w-6 ${TAG_DECOR[tag]?.iconClass || ""}`} strokeWidth={2.1} />
                            ) : cover ? (
                              <img src={cover} alt="" className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                            ) : dishlist.id === "saved" ? (
                              <Star size={20} className="text-[#D9B550] fill-[#F3D88C]" />
                            ) : (
                              <span style={{ fontSize: 17, fontWeight: 800, color: "rgba(245,245,247,0.7)" }}>{getDishlistDisplayName(dishlist, t).slice(0, 1).toUpperCase()}</span>
                            )}
                          </span>
                          <span style={{ flex: 1, minWidth: 0, paddingRight: 18 }}>
                            <span style={{ display: "block", fontSize: 14, fontWeight: 750, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{getDishlistDisplayName(dishlist, t)}</span>
                            <span style={{ display: "block", marginTop: 2, fontSize: 12, color: "rgba(245,245,247,0.5)" }}>{Number(dishlist.count || 0)} {t("dishes")}</span>
                          </span>
                          <span style={{ position: "absolute", top: 8, right: 8, width: 20, height: 20, borderRadius: 999, display: "grid", placeItems: "center", background: selected ? "#2bd36b" : "transparent", border: selected ? "0" : "1.5px solid rgba(255,255,255,0.22)", color: "#04140a" }}>
                            {locked ? <Lock size={11} color={selected ? "#04140a" : "#f5f5f7"} /> : selected ? <Check size={13} strokeWidth={3} /> : null}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              {mode === "multiple" ? (
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px calc(env(safe-area-inset-bottom, 0px) + 14px)", borderTop: "1px solid rgba(255,255,255,0.08)", background: "#0d0d10" }}>
                  {onTogglePublicDish ? (
                    <button
                      type="button"
                      onClick={onTogglePublicDish}
                      aria-pressed={publicDish}
                      className="no-accent-border"
                      style={{ display: "flex", alignItems: "center", gap: 8, padding: 0, background: "transparent", border: 0, color: "#f5f5f7", fontSize: 13.5, fontWeight: 650, flex: "none" }}
                    >
                      <span style={{ width: 42, height: 26, borderRadius: 999, padding: 2, display: "flex", justifyContent: publicDish ? "flex-end" : "flex-start", background: publicDish ? "#2bd36b" : "rgba(120,120,128,0.32)" }}>
                        <span style={{ width: 22, height: 22, borderRadius: 999, background: "#fff" }} />
                      </span>
                      {t("Public dish")}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={onConfirm}
                    disabled={saving}
                    className="no-accent-border"
                    style={{ flex: 1, height: 52, borderRadius: 18, border: 0, background: "#2bd36b", color: "#04140a", fontSize: 16, fontWeight: 800, boxShadow: "0 12px 30px rgba(43,211,107,0.3)", opacity: saving ? 0.6 : 1 }}
                  >
                    {saving ? t("Saving...") : `${t(resolvedConfirmLabel)}${selectedCount > 0 ? ` (${selectedCount})` : ""}`}
                  </button>
                </div>
              ) : null}
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    );
  }

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className={`fixed inset-0 z-[120] bg-black/45 backdrop-blur-sm flex justify-center p-4 ${isSortingCard ? "items-end" : isSwipeCard ? "items-center" : "items-end"}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
          className={`cv-sheet cv-sheet--picker no-accent-border relative flex min-h-0 w-full max-w-md flex-col overflow-hidden rounded-[2rem] border px-5 pt-4 shadow-[0_24px_60px_rgba(0,0,0,0.18)] ${isSortingCard ? "pb-0" : "pb-5"} ${
              isSortingCard ? "h-[min(92dvh,50rem)] max-h-[calc(100dvh-1rem)]" : isSwipeCard ? "h-[82vh]" : "h-[min(82vh,calc(100dvh-2rem))]"
            } ${
              darkMode
                ? `text-white ${isSwipeCard || isSortingCard ? "border-[#2BD36B]/28 bg-[#0D120E]" : "border-white/12 bg-[#101010]"}`
                : isSwipeCard || isSortingCard
                  ? "border-[#2BD36B]/30 bg-[linear-gradient(180deg,#F7FFF8_0%,#F5F4EC_100%)]"
                  : "border-black/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(248,245,238,0.98)_100%)]"
            }`}
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 18, opacity: 0 }}
            transition={{ type: "spring", stiffness: 280, damping: 26 }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className={`no-accent-border mx-auto mb-4 h-1.5 w-12 shrink-0 rounded-full ${darkMode ? "bg-white/14" : "bg-black/12"}`} />
            <div className="mb-4 flex shrink-0 items-start justify-between gap-4">
              <div>
                {eyebrow ? (
                  <p className={`text-[11px] font-semibold uppercase tracking-[0.16em] ${
                    isSwipeCard || isSortingCard
                      ? darkMode ? "text-[#76E59E]" : "text-[#179B55]"
                      : darkMode ? "text-white/42" : "text-black/40"
                  }`}>
                    {eyebrow}
                  </p>
                ) : null}
                <h3 className={`mt-1 text-[1.4rem] font-semibold leading-tight ${darkMode ? "text-white" : "text-black"}`}>
                  {title}
                </h3>
                {!isSwipeCard && !isSortingCard ? (
                  <p className={`mt-1 text-sm ${darkMode ? "text-white/62" : "text-black/55"}`}>{dishName}</p>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                {isSortingCard && onDiscard ? (
                  <button
                    type="button"
                    onClick={onDiscard}
                    className={`flex h-11 w-11 items-center justify-center rounded-full border transition ${
                      darkMode
                        ? "border-[#F25555]/28 bg-[#2A1111] text-[#FF6A6A]"
                        : "border-[#F25555]/18 bg-[#FFF1F1] text-[#E34C4C]"
                    }`}
                    aria-label={t("Remove saved dish")}
                  >
                    <Trash2 size={17} strokeWidth={2.15} />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={onClose}
                  className={`rounded-full px-3 py-1 text-sm ${darkMode ? "text-white/70" : "text-black/55"}`}
                >
                  {t("Close")}
                </button>
              </div>
            </div>
            {isSortingCard ? (
              <div className="mb-3 shrink-0">
                <input
                  type="text"
                  value={sortingSearch}
                  onChange={(event) => setSortingSearch(event.target.value)}
                  placeholder={sortingSearchPlaceholder}
                  className={`w-full rounded-[1rem] border px-4 py-3 text-[16px] font-medium outline-none ${
                    darkMode ? "border-white/12 bg-[#171717] text-white placeholder:text-white/32" : "border-black/8 bg-white text-black placeholder:text-black/32"
                  }`}
                  style={{ fontSize: 16 }}
                />
              </div>
            ) : null}
            {dishPreview && (isSwipeCard || isSortingCard) ? (
              <div className={`mb-4 shrink-0 overflow-hidden rounded-[1.55rem] border ${
                darkMode ? "border-white/10 bg-white/6" : "border-black/8 bg-white/85"
              }`}>
                <div className={`relative w-full overflow-hidden ${isSortingCard ? "h-40" : "h-52"}`}>
                  {hasDishMedia(dishPreview) ? (
                    <img
                      src={getDishImageUrl(dishPreview)}
                      alt={dishPreview?.name || dishName}
                      className="h-full w-full object-cover"
                      onError={(event) => {
                        event.currentTarget.src = DEFAULT_DISH_IMAGE;
                      }}
                    />
                  ) : (
                    <NoPhotoDishPreview dish={dishPreview} />
                  )}
                  <div className={`absolute inset-x-0 bottom-0 flex flex-col justify-end ${hasDishMedia(dishPreview) ? "bg-gradient-to-t from-black via-black/78 via-55% to-transparent" : "bg-[#151515]"} px-4 text-white ${isSortingCard ? "min-h-[54%] pb-3 pt-12" : "min-h-[62%] pb-4 pt-16"}`}>
                    {!isSortingCard ? (
                      <div className="text-[11px] font-black uppercase tracking-[0.16em] text-white/64">
                        {t("Salvato")}
                      </div>
                    ) : null}
                    <div className={`mt-1 truncate leading-none ${isSortingCard ? "text-[1.34rem] font-bold" : "text-[1.55rem] font-black"}`}>
                      {dishPreview?.name || dishName}
                    </div>
                  </div>
                </div>
              </div>
            ) : dishPreview ? (
              <div className={`mb-4 flex shrink-0 items-center gap-3 rounded-[1.35rem] border p-2.5 ${
                darkMode ? "border-white/10 bg-white/6" : "border-black/8 bg-white/85"
              }`}>
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-[1rem]">
                  {hasDishMedia(dishPreview) ? (
                    <img
                      src={getDishImageUrl(dishPreview, "thumb")}
                      alt={dishPreview?.name || dishName}
                      className="h-full w-full object-cover"
                      onError={(event) => {
                        event.currentTarget.src = DEFAULT_DISH_IMAGE;
                      }}
                    />
                  ) : (
                    <NoPhotoDishPreview dish={dishPreview} compact />
                  )}
                </div>
                <div className="min-w-0">
                  <div className={`text-xs font-semibold uppercase tracking-[0.14em] ${darkMode ? "text-white/42" : "text-black/40"}`}>
                    {t("Just swiped")}
                  </div>
                  <div className={`truncate text-base font-bold ${darkMode ? "text-white" : "text-black"}`}>
                    {dishPreview?.name || dishName}
                  </div>
                </div>
              </div>
            ) : null}
            {saving ? <DishlistPickerLoadingState label={t("Saving...")} overlay /> : null}
            {loading ? (
              <DishlistPickerLoadingState label={t("Loading")} darkMode={darkMode} />
            ) : displayedLists.length === 0 ? (
              <div className={`rounded-[1.4rem] px-4 py-8 text-center text-sm ${darkMode ? "bg-white/8 text-white/60" : "bg-[#F2EFE8] text-black/55"}`}>
                {isSortingCard && sortingSearch.trim() ? t("No results") : t("No dishlists yet.")}
              </div>
            ) : (
              <>
                <div className={`flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto ${isSortingCard ? "px-1 pb-24 pt-1" : "pr-1"}`}>
                  {storyOption ? (
                    <button
                      type="button"
                      onClick={onToggleStory}
                      className={`no-accent-border mb-1 flex items-center justify-between rounded-[1.15rem] border px-3.5 py-3 text-left ${
                        darkMode
                          ? storySelected
                            ? "border-[#2BD36B]/70 bg-[#172119] text-white"
                            : "border-white/12 bg-[#181818] text-white"
                          : storySelected
                            ? "border-[#2BD36B]/70 bg-[#F8FFF9]"
                            : "border-black/8 bg-white/90"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${darkMode ? "bg-white/6" : "bg-black/[0.035]"}`}>
                          <StoryStatIcon size={17} />
                        </span>
                        <div className="min-w-0">
                          <div className={`truncate text-sm font-semibold ${darkMode ? "text-white" : "text-black"}`}>
                            {t("Lo sto mangiando")}
                          </div>
                        </div>
                      </div>
                      <div
                        className={`no-accent-border ml-4 flex h-7 w-7 items-center justify-center rounded-full border ${
                          darkMode
                            ? storySelected
                              ? "border-[#2BD36B] bg-[#2BD36B] text-black"
                              : "border-white/16 bg-[#242424] text-white/65"
                            : storySelected
                              ? "border-[#2BD36B] bg-[#2BD36B] text-black"
                              : "border-black/10 bg-[#F7F5EF] text-black/65"
                        }`}
                      >
                        {storySelected ? <Check size={14} /> : <Plus size={14} />}
                      </div>
                    </button>
                  ) : null}
                  {showShoppingListOption ? (
                    <button
                      type="button"
                      onClick={handleShoppingListPress}
                      disabled={shoppingListSaving}
                      className={`no-accent-border mb-1 flex items-center justify-between rounded-[1.15rem] border px-3.5 py-3 text-left ${
                        darkMode
                          ? shoppingListAdded
                            ? "border-[#2BD36B]/80 bg-[#102817] text-white"
                            : "border-[#2BD36B]/32 bg-[#101B13] text-white"
                          : shoppingListAdded
                            ? "border-[#1FA463]/80 bg-[#F2FFF6]"
                            : "border-[#2BD36B]/35 bg-[#F7FFF8]"
                      } disabled:opacity-70`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <motion.span
                          animate={shoppingListAdded ? { scale: [1, 1.18, 1], rotate: [0, -8, 0] } : { scale: 1, rotate: 0 }}
                          transition={{ duration: 0.34 }}
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${darkMode ? "bg-[#2BD36B]/12" : "bg-[#2BD36B]/10"}`}
                        >
                          <ShoppingCart size={17} className="text-[#2BD36B]" strokeWidth={2.25} />
                        </motion.span>
                        <div className="min-w-0">
                          <div className={`truncate text-sm font-semibold ${darkMode ? "text-white" : "text-black"}`}>
                            {t("Shopping list")}
                          </div>
                        </div>
                      </div>
                      <div
                        className={`no-accent-border ml-4 flex h-7 w-7 items-center justify-center rounded-full border ${
                          shoppingListAdded
                            ? "border-[#2BD36B] bg-[#2BD36B] text-black"
                            : darkMode
                              ? "border-[#2BD36B]/30 bg-[#152318] text-[#2BD36B]"
                              : "border-[#2BD36B]/35 bg-white text-[#2BD36B]"
                        }`}
                      >
                        {shoppingListSaving ? <span className="dishlist-action-spinner h-3.5 w-3.5" /> : shoppingListAdded ? <Check size={14} /> : <Plus size={14} />}
                      </div>
                    </button>
                  ) : null}
                  {isSortingCard ? (
                    <div className="grid grid-cols-2 gap-3 pb-1">
                      {displayedLists.map((dishlist) => {
                        const selected = selectedSet.has(dishlist.id);
                        const locked = lockedSet.has(dishlist.id);
                        const preview = Array.isArray(dishlist.dishes) ? dishlist.dishes.slice(0, 4) : [];
                        const tag = isTagDishlistId(dishlist.id) ? getTagForDishlistId(dishlist.id) : "";
                        const TagIcon = tag ? TAG_DECOR[tag]?.icon : null;
                        const tagCardClass = TagIcon ? getSortingTagCardClass(dishlist, darkMode) : "";
                        return (
                          <button
                            key={dishlist.id}
                            type="button"
                            onClick={() => {
                              if (locked) return;
                              onToggle?.(dishlist);
                            }}
                            className={`relative rounded-[1.35rem] border p-3 text-left shadow-[0_10px_26px_rgba(0,0,0,0.08)] ${
                              selected
                                ? darkMode
                                  ? "border-[#2BD36B] bg-[#102817] ring-2 ring-[#2BD36B]/90 ring-offset-2 ring-offset-[#0D120E]"
                                  : "border-[#1FA463] bg-[#F2FFF6] ring-2 ring-[#1FA463]/85 ring-offset-2 ring-offset-white"
                                : TagIcon
                                  ? `border-2 ${tagCardClass}`
                                : darkMode
                                  ? "border-white/12 bg-[#181818]"
                                  : "border-black/10 bg-white"
                            }`}
                            style={selected ? { boxShadow: "0 0 0 1px rgba(43,211,107,0.95), 0 14px 28px rgba(0,0,0,0.18)" } : undefined}
                          >
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <div className={`min-w-0 truncate text-sm font-black ${darkMode ? "text-white" : "text-black"}`}>{getDishlistDisplayName(dishlist, t)}</div>
                            </div>
                            {TagIcon ? (
                              <div className="grid aspect-square place-items-center">
                                <TagIcon className={`h-16 w-16 ${TAG_DECOR[tag]?.iconClass || ""}`} strokeWidth={2.05} />
                              </div>
                            ) : (
                              <div className="grid grid-cols-2 gap-1.5">
                                {Array.from({ length: 4 }).map((_, slot) => {
                                  const dish = preview[slot];
                                  return dish ? (
                                    <div key={`${dishlist.id}-${dish.id || slot}`} className="aspect-square overflow-hidden rounded-[0.75rem]">
                                      {hasDishMedia(dish) ? (
                                        <img
                                          src={getDishImageUrl(dish, "thumb")}
                                          alt={dish.name || ""}
                                          className="h-full w-full object-cover"
                                          onError={(event) => {
                                            event.currentTarget.src = DEFAULT_DISH_IMAGE;
                                          }}
                                        />
                                      ) : (
                                        <NoPhotoDishPreview dish={dish} compact />
                                      )}
                                    </div>
                                  ) : (
                                    <div key={`${dishlist.id}-empty-${slot}`} className={`aspect-square rounded-[0.75rem] ${darkMode ? "bg-white/8" : "bg-black/6"}`} />
                                  );
                                })}
                              </div>
                            )}
                            {selected ? (
                              <div className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-[#2BD36B] text-black shadow-[0_8px_18px_rgba(43,211,107,0.32)]">
                                <Check size={15} strokeWidth={2.5} />
                              </div>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  ) : displayedLists.map((dishlist, index) => {
                    const selected = selectedSet.has(dishlist.id);
                    const locked = lockedSet.has(dishlist.id);
                    const accent = getAccent(dishlist, index);
                    const tag = isTagDishlistId(dishlist.id) ? getTagForDishlistId(dishlist.id) : "";
                    const TagIcon = tag ? TAG_DECOR[tag]?.icon : null;
                    return (
                      <button
                        key={dishlist.id}
                        type="button"
                        onClick={() => {
                          if (mode === "single") {
                            onSelect?.(dishlist);
                            return;
                          }
                          if (locked) return;
                          onToggle?.(dishlist);
                        }}
                        className={`no-accent-border flex items-center justify-between rounded-[1.25rem] border px-4 py-3 text-left shadow-[0_8px_24px_rgba(0,0,0,0.05)] ${
                          darkMode
                            ? selected
                              ? "text-white"
                              : "border-white/12 bg-[#181818] text-white"
                            : selected
                              ? ""
                              : "border-black/8 bg-white/90"
                        }`}
                        style={
                          selected
                            ? { borderColor: accent.border, background: darkMode ? accent.darkBg : accent.bg }
                            : isSwipeCard
                              ? { borderColor: accent.soft }
                              : undefined
                        }
                      >
                        <div className="min-w-0">
                          <div className={`truncate text-sm font-semibold ${darkMode ? "text-white" : "text-black"}`}>
                            <span className="inline-flex items-center gap-1.5">
                              {dishlist.id === "saved" ? <Star size={14} className="text-[#D9B550] fill-[#F3D88C]" /> : null}
                              {TagIcon ? <TagIcon className={`h-4 w-4 shrink-0 ${TAG_DECOR[tag]?.iconClass || ""}`} strokeWidth={2.1} /> : null}
                              <span>{getDishlistDisplayName(dishlist, t)}</span>
                            </span>
                          </div>
                          {!isSwipeCard ? <div className={`mt-0.5 text-xs ${darkMode ? "text-white/55" : "text-black/48"}`}>
                            {Number(dishlist.count || 0)} {t("dishes")}
                          </div> : null}
                        </div>
                        <div
                          className={`no-accent-border ml-4 flex h-9 w-9 items-center justify-center rounded-full border ${
                            darkMode
                              ? selected
                                ? "text-white"
                                : "border-white/14 bg-[#242424] text-white/70"
                              : selected
                                ? "text-white"
                                : "border-black/10 bg-[#F7F5EF] text-black/65"
                          }`}
                          style={selected ? { borderColor: accent.border, background: accent.border } : undefined}
                        >
                          {locked ? <Lock size={15} /> : selected ? <Check size={16} /> : <Plus size={16} />}
                        </div>
                      </button>
                    );
                  })}
                </div>
                {mode === "multiple" ? (
                  <div className={`${isSortingCard ? "absolute bottom-0 left-5 right-5 z-10 flex h-[5.75rem] items-end justify-end gap-3 border-t pb-5 pt-2" : "sticky bottom-0 mt-4 flex shrink-0 items-center justify-between gap-3 border-t pt-4"} ${
                    darkMode ? "border-white/10 bg-[#101010]" : "border-black/8 bg-[#FAF7F0]"
                  }`}>
                    {isSwipeCard || isSortingCard ? (
                      isSortingCard ? null : <div className="h-2 w-2 rounded-full bg-[#2BD36B]" />
                    ) : (
                      onTogglePublicDish ? (
                        <button
                          type="button"
                          onClick={onTogglePublicDish}
                          className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-[12px] font-semibold transition ${
                            darkMode
                              ? publicDish
                                ? "border-[#2BD36B]/65 bg-[#12351F] text-[#A7F3BE]"
                                : "border-white/10 bg-[#121212] text-white/66"
                              : publicDish
                                ? "border-[#1FA463]/55 bg-[#F3FFF7] text-[#176A37]"
                                : "border-black/8 bg-[#F2EFE8] text-black/48"
                          }`}
                          aria-pressed={publicDish}
                        >
                          <span
                            className={`flex h-5 w-9 items-center rounded-full border p-[2px] transition ${
                              darkMode
                                ? publicDish
                                  ? "border-[#2BD36B]/45 bg-[#2BD36B] justify-end"
                                  : "border-white/10 bg-white/6 justify-start"
                                : publicDish
                                  ? "border-[#1FA463]/45 bg-[#2BD36B] justify-end"
                                  : "border-black/8 bg-black/[0.04] justify-start"
                            }`}
                          >
                            <span className={`h-4 w-4 rounded-full ${publicDish ? "bg-white" : darkMode ? "bg-white" : "bg-black/80"}`} />
                          </span>
                          <span>{t("Public dish")}</span>
                        </button>
                      ) : (
                        <div className={`text-xs ${darkMode ? "text-white/55" : "text-black/50"}`}>
                          {selectedIds.length} {t(selectedIds.length === 1 ? "selected singular" : "selected plural")}
                        </div>
                      )
                    )}
                    <button
                      type="button"
                      onClick={onConfirm}
                      disabled={saving}
                      className="dish-modal-primary-btn min-h-[3.15rem] rounded-full px-6 text-sm font-bold transition disabled:opacity-60"
                    >
                      {saving ? (
                        <span className="inline-flex items-center justify-center gap-2">
                          <span className="dishlist-action-spinner" />
                          <span>{t("Saving...")}</span>
                        </span>
                      ) : t(resolvedConfirmLabel)}
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

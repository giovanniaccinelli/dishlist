"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Check, Search, X } from "lucide-react";
import { TAG_DECOR } from "../../app/lib/tagDecor";
import { getTagForDishlistId, isTagDishlistId } from "../../app/lib/tagDishlists";
import { DEFAULT_DISH_IMAGE, getDishImageUrl } from "../../app/lib/dishImage";
import { hasDishMedia } from "../../app/lib/dishContent";

// Claude version: one sheet for every "pick dishes" flow (send in a chat,
// add dishes to a dishlist, create a dishlist). Pure presentation: all data
// and actions come from the screen that opens it.

function sourceCover(dishlist) {
  const explicit = dishlist?.coverThumbURL || dishlist?.coverCardURL || dishlist?.coverURL;
  if (explicit) return explicit;
  const first = (Array.isArray(dishlist?.dishes) ? dishlist.dishes : []).find((dish) => dish && hasDishMedia(dish));
  return first ? getDishImageUrl(first, "thumb") : "";
}

function isRestaurant(dish) {
  return String(dish?.dishMode || "").toLowerCase() === "restaurant";
}

export default function DishPickerSheet({
  open,
  onClose,
  onBack = null,
  eyebrow = "",
  eyebrowColor = "#2bd36b",
  title = "",
  sources = [],
  activeSourceId = "",
  onSourceChange,
  getSourceName = (dishlist) => dishlist?.name || "",
  search = "",
  onSearch,
  searchPlaceholder = "",
  searching = false,
  resultsLabel = "",
  dishes = [],
  selectedIds = [],
  selectedDishes = [],
  onToggleDish,
  multi = true,
  emptyText = "",
  primaryLabel = "",
  onPrimary,
  primaryDisabled = false,
  primaryColor = "#2bd36b",
  primaryTextColor = "#04140a",
  busy = false,
  zIndex = 95,
}) {
  const selectedSet = new Set(selectedIds.filter(Boolean));
  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 flex items-end justify-center"
          style={{ zIndex, background: "rgba(0,0,0,0.7)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", padding: "calc(env(safe-area-inset-top,0px) + 24px) 8px calc(env(safe-area-inset-bottom,0px) + 8px)" }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => {
            if (!busy) onClose?.();
          }}
        >
          <motion.div
            className="no-accent-border relative flex w-full max-w-md flex-col overflow-hidden"
            style={{ height: "100%", maxHeight: "48rem", borderRadius: 30, background: "#0d0d10", border: "1px solid rgba(255,255,255,0.12)", boxShadow: "0 40px 90px rgba(0,0,0,0.7)", color: "#f5f5f7" }}
            initial={{ y: 50, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 32 }}
            onClick={(event) => event.stopPropagation()}
          >
            <div style={{ position: "absolute", inset: "0 0 auto 0", height: 180, pointerEvents: "none", background: `radial-gradient(90% 100% at 12% 0%, ${eyebrowColor}33, transparent 70%)` }} />

            <div style={{ position: "relative", padding: "10px 16px 0", flex: "none" }}>
              <div style={{ width: 40, height: 5, borderRadius: 999, background: "rgba(255,255,255,0.2)", margin: "0 auto 14px" }} />
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {onBack ? (
                  <button type="button" onClick={onBack} disabled={busy} aria-label="Back" className="no-accent-border" style={{ width: 40, height: 40, borderRadius: 999, flex: "none", display: "grid", placeItems: "center", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7" }}>
                    <ArrowLeft size={18} />
                  </button>
                ) : null}
                <div style={{ flex: 1, minWidth: 0 }}>
                  {eyebrow ? <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: eyebrowColor }}>{eyebrow}</div> : null}
                  <div style={{ marginTop: 2, fontSize: 26, fontWeight: 800, letterSpacing: "-0.045em", lineHeight: 1.05, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</div>
                </div>
                <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="no-accent-border" style={{ width: 40, height: 40, borderRadius: 999, flex: "none", display: "grid", placeItems: "center", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7" }}>
                  <X size={18} />
                </button>
              </div>

              <label style={{ marginTop: 16, height: 48, borderRadius: 16, background: "#16161a", border: "1px solid rgba(255,255,255,0.1)", display: "flex", alignItems: "center", gap: 10, padding: "0 14px" }}>
                <Search size={17} color="rgba(245,245,247,0.45)" />
                <input
                  type="text"
                  value={search}
                  onChange={(event) => onSearch?.(event.target.value)}
                  placeholder={searchPlaceholder}
                  className="profile-search-input"
                  style={{ flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent", color: "#f5f5f7", fontSize: 16 }}
                />
                {search ? (
                  <button type="button" onClick={() => onSearch?.("")} aria-label="Clear search" className="no-accent-border" style={{ width: 24, height: 24, borderRadius: 999, display: "grid", placeItems: "center", background: "rgba(255,255,255,0.12)", border: 0, color: "#f5f5f7" }}>
                    <X size={13} />
                  </button>
                ) : null}
              </label>

              {searching ? (
                <div style={{ margin: "14px 2px 10px", fontSize: 15, fontWeight: 750 }}>{resultsLabel}</div>
              ) : (
                <div
                  className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  style={{ display: "flex", gap: 8, overflowX: "auto", margin: "12px -16px 10px", padding: "2px 16px" }}
                >
                  {sources.map((dishlist) => {
                    const active = dishlist.id === activeSourceId;
                    const tag = isTagDishlistId(dishlist.id) ? getTagForDishlistId(dishlist.id) : "";
                    const TagIcon = tag ? TAG_DECOR[tag]?.icon : null;
                    const cover = TagIcon ? "" : sourceCover(dishlist);
                    return (
                      <button
                        key={dishlist.id}
                        type="button"
                        onClick={() => onSourceChange?.(dishlist.id)}
                        className="no-accent-border"
                        style={{ flex: "none", display: "flex", alignItems: "center", gap: 8, height: 44, padding: "0 14px 0 5px", borderRadius: 999, background: active ? "#f5f5f7" : "#16161a", color: active ? "#0a0a0b" : "#f5f5f7", border: active ? "0" : "1px solid rgba(255,255,255,0.1)", fontSize: 14, fontWeight: active ? 800 : 650 }}
                      >
                        <span style={{ position: "relative", width: 34, height: 34, borderRadius: 999, overflow: "hidden", display: "grid", placeItems: "center", background: active ? "rgba(0,0,0,0.08)" : "#26262b" }}>
                          {TagIcon ? (
                            <TagIcon className={`h-[18px] w-[18px] ${TAG_DECOR[tag]?.iconClass || ""}`} strokeWidth={2.2} />
                          ) : cover ? (
                            <img src={cover} alt="" className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                          ) : (
                            <span style={{ fontSize: 13, fontWeight: 800 }}>{String(getSourceName(dishlist) || "?").slice(0, 1).toUpperCase()}</span>
                          )}
                        </span>
                        <span style={{ whiteSpace: "nowrap" }}>{getSourceName(dishlist)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div style={{ position: "relative", flex: 1, minHeight: 0, overflowY: "auto", padding: "4px 16px 16px", WebkitOverflowScrolling: "touch" }}>
              {dishes.length === 0 ? (
                <div style={{ marginTop: 8, padding: "32px 16px", textAlign: "center", borderRadius: 20, background: "#16161a", color: "rgba(245,245,247,0.55)", fontSize: 14 }}>{emptyText}</div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "14px 10px" }}>
                  {dishes.map((dish) => {
                    const selected = selectedSet.has(dish.id);
                    const accent = isRestaurant(dish) ? "#e64646" : "#ffb020";
                    return (
                      <button
                        key={dish.id}
                        type="button"
                        onClick={() => onToggleDish?.(dish)}
                        disabled={busy}
                        className="no-accent-border"
                        style={{ display: "flex", flexDirection: "column", gap: 6, padding: 0, border: 0, background: "transparent", textAlign: "left", color: "#f5f5f7", minWidth: 0 }}
                      >
                        <span
                          style={{
                            position: "relative",
                            display: "block",
                            width: "100%",
                            aspectRatio: "1 / 1",
                            borderRadius: 18,
                            overflow: "hidden",
                            background: "#000",
                            border: `1.5px solid ${selected ? "#2bd36b" : accent}`,
                            boxShadow: selected ? "0 0 0 3px rgba(43,211,107,0.45), 0 0 24px rgba(43,211,107,0.35)" : `0 0 14px ${isRestaurant(dish) ? "rgba(230,70,70,0.14)" : "rgba(255,176,32,0.12)"}`,
                            transform: selected ? "scale(0.96)" : "none",
                            transition: "transform 160ms ease, box-shadow 160ms ease",
                          }}
                        >
                          {hasDishMedia(dish) ? (
                            <img
                              src={getDishImageUrl(dish, "thumb")}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              className="no-accent-border"
                              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
                              onError={(event) => {
                                event.currentTarget.src = DEFAULT_DISH_IMAGE;
                              }}
                            />
                          ) : (
                            <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "flex-end", padding: 8, background: `radial-gradient(120% 100% at 0% 0%, ${accent}33, #0b0b0d 70%)`, fontSize: 11, fontWeight: 750, lineHeight: 1.15 }}>
                              {dish.name}
                            </span>
                          )}
                          {selected ? <span style={{ position: "absolute", inset: 0, background: "rgba(43,211,107,0.18)" }} /> : null}
                          <span style={{ position: "absolute", top: 6, right: 6, width: 24, height: 24, borderRadius: 999, display: "grid", placeItems: "center", background: selected ? "#2bd36b" : "rgba(0,0,0,0.45)", border: selected ? "0" : "1.5px solid rgba(255,255,255,0.7)", color: "#04140a" }}>
                            {selected ? <Check size={14} strokeWidth={3.2} /> : null}
                          </span>
                        </span>
                        <span style={{ fontSize: 12.5, fontWeight: 700, lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: selected ? "#7ff0a8" : "#f5f5f7" }}>{dish.name || ""}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div style={{ flex: "none", borderTop: "1px solid rgba(255,255,255,0.08)", background: "#0d0d10", padding: "10px 16px 14px" }}>
              {multi && selectedDishes.length ? (
                <div className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ display: "flex", gap: 6, overflowX: "auto", marginBottom: 10 }}>
                  {selectedDishes.map((dish) => (
                    <button
                      key={`tray-${dish.id}`}
                      type="button"
                      onClick={() => onToggleDish?.(dish)}
                      className="no-accent-border"
                      aria-label={`Remove ${dish.name || "dish"}`}
                      style={{ position: "relative", flex: "none", width: 40, height: 40, borderRadius: 12, overflow: "hidden", padding: 0, border: "1.5px solid #2bd36b", background: "#16161a" }}
                    >
                      {hasDishMedia(dish) ? (
                        <img src={getDishImageUrl(dish, "thumb")} alt="" className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                      ) : (
                        <span style={{ fontSize: 13, fontWeight: 800, color: "#f5f5f7" }}>{String(dish.name || "?").slice(0, 1).toUpperCase()}</span>
                      )}
                    </button>
                  ))}
                </div>
              ) : null}
              <button
                type="button"
                onClick={onPrimary}
                disabled={primaryDisabled || busy}
                className="no-accent-border"
                style={{ width: "100%", height: 54, borderRadius: 18, border: 0, background: primaryColor, color: primaryTextColor, fontSize: 16, fontWeight: 800, boxShadow: `0 12px 30px ${primaryColor}55`, opacity: primaryDisabled || busy ? 0.45 : 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", padding: "0 18px" }}
              >
                {busy ? <span className="dishlist-action-spinner" /> : primaryLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

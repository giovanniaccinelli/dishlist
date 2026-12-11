"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { collection, doc, onSnapshot, updateDoc, writeBatch } from "firebase/firestore";
import { Check, Map as MapIcon, Plus, Search, Trash2, X } from "lucide-react";
import AuthPromptModal from "../../components/AuthPromptModal";
import BottomNav from "../../components/BottomNav";
import { FullScreenLoading } from "../../components/AppLoadingState";
import { useLanguage } from "../../components/LanguageProvider";
import { useClaudeUIEnabled } from "../lib/claudeUI";
import { CV_AMBER, CV_GREEN, CircleButton, Divider, GroupedList, SectionHeader, cvTokens } from "../../components/claude/kit";
import { useAuth } from "../lib/auth";
import { db } from "../lib/firebase";
import {
  addDishIngredientsToShoppingList,
  addShoppingListIngredient,
  clearShoppingList,
  getAllDishlistsForUser,
  removeShoppingListIngredient,
} from "../lib/firebaseHelpers";
import { hasDishMedia } from "../lib/dishContent";
import { DEFAULT_DISH_IMAGE, getDishImageUrl } from "../lib/dishImage";
import {
  getDishIngredientItems,
  getIngredientPillStyle,
  inferIngredientColorId,
  normalizeIngredientKey,
  normalizeIngredientName,
} from "../lib/ingredients";
import { basesNeedingAlias, foldBase, groupShoppingItems, loadAliases, saveAliases } from "../lib/shoppingGroups";

function normalizeShoppingListDocs(docs = []) {
  return docs
    .map((docSnap) => {
      const data = docSnap.data() || {};
      const name = normalizeIngredientName(data.name);
      const key = normalizeIngredientKey(data.key || name || docSnap.id);
      if (!name || !key) return null;
      return {
        id: key,
        key,
        docId: docSnap.id,
        name,
        color: data.color || inferIngredientColorId(name),
        count: Math.max(1, Number(data.count || 1)),
        dishIds: Array.isArray(data.dishIds) ? data.dishIds.map((id) => String(id || "")).filter(Boolean) : [],
        // Manual merge / split from the list (app/lib/shoppingGroups.js).
        groupKey: typeof data.groupKey === "string" && data.groupKey ? data.groupKey : "",
        groupLocked: Boolean(data.groupLocked),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function stableHash(value = "") {
  return String(value || "").split("").reduce((hash, char) => {
    const next = (hash << 5) - hash + char.charCodeAt(0);
    return next | 0;
  }, 0);
}

function sortShoppingItems(items = []) {
  return [...items].sort((a, b) => String(a?.name || "").localeCompare(String(b?.name || "")));
}

function NoPhotoRecipePreview({ dish, darkMode, compact = false }) {
  const ingredients = getDishIngredientItems(dish).slice(0, compact ? 4 : 8);
  return (
    <div className={`relative flex ${compact ? "h-full w-full rounded-[0.95rem]" : "aspect-square w-full"} items-start justify-center overflow-hidden border-2 bg-[#111111] px-2 text-white shadow-[inset_0_0_0_2px_rgba(228,180,63,0.72),inset_0_0_30px_rgba(228,180,63,0.16)] ${compact ? "py-2" : "pt-8"}`} style={{ borderColor: "#E4B43F" }}>
      <div className={`flex w-full flex-wrap justify-center gap-1 overflow-hidden ${compact ? "max-h-[2.55rem]" : "max-h-[4.2rem]"}`}>
        {ingredients.length ? (
          ingredients.map((item) => (
            <span
              key={item.key}
              className={`inline-flex items-center rounded-full border font-bold leading-none ${compact ? "min-h-4 max-w-full px-1.5 py-0.5 text-[8px]" : "min-h-6 max-w-[92%] px-2 py-1 text-[11px]"}`}
              style={getIngredientPillStyle(item.color, darkMode)}
            >
              <span className="truncate">{item.name}</span>
            </span>
          ))
        ) : (
          <span className="rounded-full border border-[#E4B43F]/34 bg-[#2A220C]/84 px-2 py-1 text-[10px] font-black text-[#FFE4A3]">Ricetta</span>
        )}
      </div>
    </div>
  );
}

export default function ShoppingListPage() {
  const claudeUI = useClaudeUIEnabled();
  const { user, loading } = useAuth();
  const { t, darkMode, language } = useLanguage();
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [items, setItems] = useState([]);
  const [dishPool, setDishPool] = useState([]);
  const [draft, setDraft] = useState("");
  const [dishSearch, setDishSearch] = useState("");
  const [loadingDishes, setLoadingDishes] = useState(true);
  const [savingKey, setSavingKey] = useState("");
  const [suggestionSeed, setSuggestionSeed] = useState(() => Date.now());
  const [selectedDish, setSelectedDish] = useState(null);

  useEffect(() => {
    if (loading) return;
    if (!user) setShowAuthPrompt(true);
  }, [loading, user]);

  useEffect(() => {
    if (!user?.uid) {
      setItems([]);
      return undefined;
    }
    return onSnapshot(collection(db, "users", user.uid, "shoppingListItems"), (snapshot) => {
      setItems(normalizeShoppingListDocs(snapshot.docs));
    });
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) {
      setDishPool([]);
      setLoadingDishes(false);
      return undefined;
    }
    let active = true;
    (async () => {
      setLoadingDishes(true);
      try {
        const lists = await getAllDishlistsForUser(user.uid);
        if (!active) return;
        const allDishes = lists.find((dishlist) => dishlist.id === "all_dishes")?.dishes || [];
        const recipeDishes = allDishes
          .filter((dish) => String(dish?.dishMode || "").toLowerCase() !== "restaurant")
          .filter((dish) => getDishIngredientItems(dish).length > 0);
        setSuggestionSeed(Date.now());
        setDishPool(recipeDishes);
      } finally {
        if (active) setLoadingDishes(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [user?.uid]);

  const ingredientKeys = useMemo(() => new Set(items.map((item) => item.key)), [items]);

  // One row per ingredient: "uova" + "2 uova" + "one egg" -> Uova · 3 pz; amounts summed when
  // they can be (app/lib/shoppingGroups.js). Names the rules can't place get an AI name once.
  const [aliases, setAliases] = useState({});
  const aliasRequestRef = useRef(new Set());
  useEffect(() => {
    setAliases(loadAliases());
  }, []);
  useEffect(() => {
    if (!items.length) return;
    const pending = basesNeedingAlias(items, aliases).filter((name) => !aliasRequestRef.current.has(foldBase(name)));
    if (!pending.length) return;
    pending.forEach((name) => aliasRequestRef.current.add(foldBase(name)));
    fetch("/api/ingredients/canonical", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ names: pending }) })
      .then((response) => response.json())
      .then((data) => {
        const map = data?.map || {};
        setAliases((prev) => {
          const next = { ...prev };
          // Cache misses too ("" = keep the rules' grouping) so we don't ask again.
          pending.forEach((name) => {
            const value = map[name];
            next[foldBase(name)] = value && foldBase(value) !== foldBase(name) ? value : "";
          });
          saveAliases(next);
          return next;
        });
      })
      .catch(() => {});
  }, [items, aliases]);
  const groups = useMemo(() => {
    const active = Object.fromEntries(Object.entries(aliases).filter(([, value]) => value));
    return groupShoppingItems(items, active, language === "en" ? "en" : "it");
  }, [items, aliases, language]);
  const [groupSheet, setGroupSheet] = useState(null);
  const pressTimerRef = useRef(null);
  const startGroupPress = (group) => {
    window.clearTimeout(pressTimerRef.current);
    pressTimerRef.current = window.setTimeout(() => setGroupSheet(group), 480);
  };
  const cancelGroupPress = () => window.clearTimeout(pressTimerRef.current);
  const setItemsGrouping = async (targetItems, patch) => {
    if (!user?.uid || !targetItems.length) return;
    const batch = writeBatch(db);
    targetItems.forEach((item) => {
      batch.update(doc(db, "users", user.uid, "shoppingListItems", item.docId || item.key), patch);
    });
    await batch.commit().catch(() => {});
  };
  const mergeGroupInto = async (source, target) => {
    setGroupSheet(null);
    await setItemsGrouping(source.items, { groupKey: target.key, groupLocked: false });
  };
  const splitGroup = async (group) => {
    setGroupSheet(null);
    await setItemsGrouping(group.items, { groupKey: "", groupLocked: true });
  };
  const resetGroup = async (group) => {
    setGroupSheet(null);
    await setItemsGrouping(group.items, { groupKey: "", groupLocked: false });
  };
  const removeGroup = async (group) => {
    if (!user?.uid) return;
    setSavingKey(`remove:${group.key}`);
    for (const item of group.items) {
      await removeShoppingListIngredient(user.uid, item.key || item.id || item.name);
    }
    setSavingKey("");
  };
  const dishesById = useMemo(() => {
    const entries = [];
    dishPool.forEach((dish) => {
      const id = String(dish?.id || "");
      if (!id) return;
      entries.push([id, dish], [normalizeIngredientKey(id), dish]);
    });
    return new Map(entries);
  }, [dishPool]);
  const sourceDishes = useMemo(() => {
    const ids = Array.from(new Set(items.flatMap((item) => item.dishIds || [])));
    return ids.map((id) => dishesById.get(id)).filter(Boolean);
  }, [dishesById, items]);
  const visibleDishes = useMemo(() => {
    const query = dishSearch.trim().toLowerCase();
    const ranked = dishPool
      .map((dish, index) => {
        const ingredients = getDishIngredientItems(dish);
        const addedCount = ingredients.filter((ingredient) => ingredientKeys.has(ingredient.key)).length;
        const missingCount = ingredients.length - addedCount;
        const randomRank = Math.abs(stableHash(`${suggestionSeed}:${dish?.id || dish?.name || index}`));
        const usefulnessScore =
          (missingCount > 0 ? 100 : 0) +
          Math.min(addedCount, 4) * 12 +
          Math.min(missingCount, 8);
        return { dish, ingredients, addedCount, missingCount, usefulnessScore, randomRank, index };
      })
      .filter((dish) => {
        if (!query) return true;
        const name = String(dish.dish?.name || "").toLowerCase();
        const ingredients = dish.ingredients.map((item) => item.name.toLowerCase()).join(" ");
        return name.includes(query) || ingredients.includes(query);
      })
      .sort((a, b) => {
        if (a.missingCount === 0 && b.missingCount > 0) return 1;
        if (b.missingCount === 0 && a.missingCount > 0) return -1;
        if (b.usefulnessScore !== a.usefulnessScore) return b.usefulnessScore - a.usefulnessScore;
        if (a.randomRank !== b.randomRank) return a.randomRank - b.randomRank;
        return a.index - b.index;
      })
      .map(({ dish }) => dish);
    return ranked
      .slice(0, 24);
  }, [dishPool, dishSearch, ingredientKeys, suggestionSeed]);

  const addTypedIngredient = async () => {
    const name = normalizeIngredientName(draft);
    if (!user?.uid || !name) return;
    setSavingKey(`ingredient:${name}`);
    const ok = await addShoppingListIngredient(user.uid, { name, color: inferIngredientColorId(name) });
    if (ok) setDraft("");
    setSavingKey("");
  };

  const addDish = async (dish) => {
    if (!user?.uid || !dish?.id) return;
    setSavingKey(`dish:${dish.id}`);
    await addDishIngredientsToShoppingList(user.uid, dish);
    setSavingKey("");
    setSelectedDish(null);
  };

  const addDishIngredient = async (dish, ingredient) => {
    if (!user?.uid || !dish?.id || !ingredient?.key) return;
    const sourceDishId = normalizeIngredientKey(dish.id);
    const key = normalizeIngredientKey(ingredient.key || ingredient.name);
    const name = normalizeIngredientName(ingredient.name);
    if (!key || !name) return;
    setSavingKey(`dish:${dish.id}:ingredient:${ingredient.key}`);
    setItems((currentItems) => {
      const existing = currentItems.find((item) => item.key === key);
      if (existing) {
        return sortShoppingItems(currentItems.map((item) => {
          if (item.key !== key) return item;
          const dishIds = Array.from(new Set([...(item.dishIds || []), sourceDishId].filter(Boolean)));
          return {
            ...item,
            dishIds,
            count: dishIds.length > (item.dishIds || []).length ? Math.max(1, Number(item.count || 1)) + 1 : Math.max(1, Number(item.count || 1)),
          };
        }));
      }
      return sortShoppingItems([
        ...currentItems,
        {
          id: key,
          key,
          name,
          color: ingredient.color || inferIngredientColorId(name),
          count: 1,
          dishIds: sourceDishId ? [sourceDishId] : [],
        },
      ]);
    });
    try {
      await addShoppingListIngredient(user.uid, { ...ingredient, key, name }, { sourceDishId: dish.id });
    } finally {
      setSavingKey("");
    }
  };

  const removeIngredient = async (item) => {
    if (!user?.uid) return;
    setSavingKey(`remove:${item.key}`);
    await removeShoppingListIngredient(user.uid, item.key || item.id || item.name);
    setSavingKey("");
  };

  const clearAll = async () => {
    if (!user?.uid || !items.length) return;
    setSavingKey("clear");
    await clearShoppingList(user.uid);
    setSavingKey("");
  };

  if (loading) return <FullScreenLoading title="Loading" />;

  return (
    <div className="bottom-nav-spacer h-[100dvh] overflow-y-auto bg-transparent px-4 pt-1 text-black">
      {claudeUI ? (() => {
        const tk = cvTokens(darkMode);
        const totalCount = groups.length;
        const it = language === "it";
        const thumb = (dish, size, radius) => (
          <span style={{ position: "relative", width: size, height: size, borderRadius: radius, overflow: "hidden", flex: "none", display: "block", background: tk.surface2, border: "1px solid rgba(255,255,255,0.1)" }}>
            {hasDishMedia(dish) ? <img src={getDishImageUrl(dish, "thumb")} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} onError={(event) => { event.currentTarget.src = DEFAULT_DISH_IMAGE; }} /> : null}
          </span>
        );
        return (
          <div style={{ color: tk.text }}>
            <div className="app-top-nav -mx-4 px-4" style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginBottom: 16 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.14em", color: CV_GREEN }}>{it ? "SPESA" : "SHOPPING"}</div>
                <h1 style={{ margin: "4px 0 0 0", fontSize: 30, fontWeight: 800, letterSpacing: "-0.04em" }}>{t("Shopping list")}</h1>
              </div>
              <CircleButton tk={tk} label={t("Restaurant map")} href="/map" as={Link}>
                <MapIcon size={19} />
              </CircleButton>
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <span style={{ fontSize: 14, fontWeight: 650, color: tk.text2 }}>{totalCount} {it ? "ingredienti" : "ingredients"}</span>
              {items.length ? (
                <button type="button" onClick={clearAll} disabled={Boolean(savingKey)} className="no-accent-border" style={{ height: 32, padding: "0 12px", borderRadius: 999, border: 0, background: "rgba(230,70,70,0.14)", color: "#ff7a7a", fontSize: 12.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 6, opacity: savingKey ? 0.5 : 1 }}>
                  <Trash2 size={13} />
                  {t("Svuota")}
                </button>
              ) : null}
            </div>

            <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
              <div style={{ flex: 1, height: 48, borderRadius: 16, background: tk.surface, border: `1px solid ${tk.hairlineStrong}`, display: "flex", alignItems: "center", padding: "0 14px" }}>
                <input
                  type="text"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    addTypedIngredient();
                  }}
                  placeholder={t("Aggiungi ingrediente")}
                  disabled={Boolean(savingKey)}
                  className="profile-search-input"
                  style={{ flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent", color: tk.text, fontSize: 16 }}
                />
              </div>
              <button type="button" onClick={addTypedIngredient} disabled={Boolean(savingKey) || !draft.trim()} aria-label="Add ingredient" className="no-accent-border" style={{ width: 48, height: 48, borderRadius: 16, border: 0, background: CV_GREEN, color: "#04140a", display: "grid", placeItems: "center", opacity: savingKey || !draft.trim() ? 0.5 : 1 }}>
                <Plus size={22} strokeWidth={2.6} />
              </button>
            </div>

            {items.length ? (
              <GroupedList tk={tk}>
                {groups.map((group, index) => {
                  const pill = getIngredientPillStyle(group.color || inferIngredientColorId(group.name), true);
                  const merged = group.items.length > 1;
                  return (
                    <div key={group.key}>
                      {index > 0 ? <Divider tk={tk} inset={40} /> : null}
                      <div
                        onPointerDown={() => startGroupPress(group)}
                        onPointerUp={cancelGroupPress}
                        onPointerLeave={cancelGroupPress}
                        onPointerCancel={cancelGroupPress}
                        onContextMenu={(event) => {
                          event.preventDefault();
                          setGroupSheet(group);
                        }}
                        style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 10px 11px 16px", WebkitUserSelect: "none", userSelect: "none", WebkitTouchCallout: "none" }}
                      >
                        <span style={{ width: 12, height: 12, borderRadius: 999, background: pill.borderColor || pill.backgroundColor, flex: "none" }} />
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span style={{ display: "block", fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{group.name}</span>
                          {group.summary || merged ? (
                            <span style={{ display: "block", marginTop: 2, fontSize: 12.5, color: tk.text3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {[group.summary, merged ? (it ? `${group.items.length} voci unite` : `${group.items.length} lines merged`) : ""].filter(Boolean).join(" · ")}
                            </span>
                          ) : null}
                        </span>
                        {group.times > 1 ? <span style={{ fontSize: 13, fontWeight: 700, color: tk.text3 }}>x{group.times}</span> : null}
                        <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => removeGroup(group)} disabled={Boolean(savingKey)} aria-label={`Remove ${group.name}`} className="no-accent-border" style={{ width: 30, height: 30, borderRadius: 999, border: 0, background: "transparent", color: tk.text3, display: "grid", placeItems: "center" }}>
                          <X size={16} strokeWidth={2.2} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </GroupedList>
            ) : (
              <div style={{ padding: "28px 16px", borderRadius: 22, border: `1.5px dashed ${tk.hairlineStrong}`, textAlign: "center", fontSize: 14, color: tk.text2 }}>
                {it ? "Aggiungi ingredienti a mano o scegli una ricetta." : "Add ingredients manually or choose a recipe."}
              </div>
            )}

            {items.length ? (
              <div style={{ margin: "8px 4px 0", fontSize: 12, color: tk.text3 }}>
                {it ? "Tieni premuto un ingrediente per unirlo a un altro o separarlo." : "Press and hold an ingredient to merge it with another or split it."}
              </div>
            ) : null}

            {groupSheet ? (
              <div onClick={() => setGroupSheet(null)} style={{ position: "fixed", inset: 0, zIndex: 110, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
                <div onClick={(event) => event.stopPropagation()} style={{ width: "100%", maxWidth: 520, maxHeight: "72dvh", display: "flex", flexDirection: "column", borderRadius: "26px 26px 0 0", background: tk.bg || "#0a0a0b", border: `1px solid ${tk.hairlineStrong}`, padding: "18px 16px calc(env(safe-area-inset-bottom, 0px) + 18px)" }}>
                  <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: "-0.02em" }}>{groupSheet.name}</div>
                  <div style={{ marginTop: 4, fontSize: 13, color: tk.text3 }}>
                    {groupSheet.items.map((item) => item.name).join(" · ")}
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                    {groupSheet.items.length > 1 ? (
                      <button type="button" onClick={() => splitGroup(groupSheet)} className="no-accent-border" style={{ flex: 1, height: 42, borderRadius: 14, border: `1px solid ${tk.hairlineStrong}`, background: tk.surface, color: tk.text, fontSize: 14, fontWeight: 700 }}>
                        {it ? "Separa le voci" : "Split lines"}
                      </button>
                    ) : null}
                    {groupSheet.items.some((item) => item.groupKey || item.groupLocked) ? (
                      <button type="button" onClick={() => resetGroup(groupSheet)} className="no-accent-border" style={{ flex: 1, height: 42, borderRadius: 14, border: `1px solid ${tk.hairlineStrong}`, background: tk.surface, color: tk.text, fontSize: 14, fontWeight: 700 }}>
                        {it ? "Raggruppa in automatico" : "Group automatically"}
                      </button>
                    ) : null}
                  </div>
                  <div style={{ margin: "18px 2px 8px", fontSize: 12, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: tk.text3 }}>{it ? "Unisci con" : "Merge with"}</div>
                  <div style={{ overflowY: "auto", minHeight: 0, borderRadius: 18, border: `1px solid ${tk.hairline}`, background: tk.surface }}>
                    {groups.filter((group) => group.key !== groupSheet.key).map((group, index) => (
                      <button key={group.key} type="button" onClick={() => mergeGroupInto(groupSheet, group)} className="no-accent-border" style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "12px 14px", border: 0, borderTop: index ? `1px solid ${tk.hairline}` : "none", background: "transparent", color: tk.text, textAlign: "left" }}>
                        <span style={{ fontSize: 15, fontWeight: 650 }}>{group.name}</span>
                        <span style={{ fontSize: 12.5, color: tk.text3 }}>{group.summary}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            {sourceDishes.length ? (
              <div style={{ marginTop: 22 }}>
                <SectionHeader tk={tk} title={it ? "Dalle ricette" : "From recipes"} />
                <GroupedList tk={tk}>
                  {sourceDishes.map((dish, index) => {
                    const ingredients = getDishIngredientItems(dish);
                    const addedCount = ingredients.filter((ingredient) => ingredientKeys.has(ingredient.key)).length;
                    return (
                      <div key={dish.id}>
                        {index > 0 ? <Divider tk={tk} inset={78} /> : null}
                        <Link href={`/dish/${dish.id}?source=all_dishes`} className="no-accent-border" style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", color: tk.text, textDecoration: "none" }}>
                          {thumb(dish, 50, 14)}
                          <span style={{ flex: 1, minWidth: 0 }}>
                            <span style={{ display: "block", fontSize: 15, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{dish.name || "Dish"}</span>
                            <span style={{ display: "block", fontSize: 12.5, color: tk.text3 }}>{addedCount}/{ingredients.length} {it ? "in lista" : "in list"}</span>
                          </span>
                        </Link>
                      </div>
                    );
                  })}
                </GroupedList>
              </div>
            ) : null}

            <div style={{ marginTop: 26, paddingBottom: 20 }}>
              <SectionHeader tk={tk} title={it ? "Aggiungi da ricette" : "Add from recipes"} />
              <label style={{ height: 46, borderRadius: 14, background: tk.surface, border: `1px solid ${tk.hairline}`, display: "flex", alignItems: "center", gap: 10, padding: "0 14px", marginBottom: 14 }}>
                <Search size={17} color={tk.text3} />
                <input
                  type="text"
                  value={dishSearch}
                  onChange={(event) => setDishSearch(event.target.value)}
                  placeholder={it ? "Cerca piatti o ingredienti" : "Search dishes or ingredients"}
                  className="profile-search-input"
                  style={{ flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent", color: tk.text, fontSize: 16 }}
                />
              </label>
              {loadingDishes ? (
                <div style={{ padding: "30px 0", textAlign: "center", fontSize: 14, color: tk.text3 }}>{t("Loading...")}</div>
              ) : visibleDishes.length ? (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                  {visibleDishes.map((dish) => {
                    const ingredients = getDishIngredientItems(dish);
                    const addedCount = ingredients.filter((ingredient) => ingredientKeys.has(ingredient.key)).length;
                    const total = ingredients.length;
                    const allIn = total > 0 && addedCount >= total;
                    const progress = total ? Math.min(1, addedCount / total) : 0;
                    const noMedia = !hasDishMedia(dish);
                    return (
                      <button
                        key={dish.id}
                        type="button"
                        onClick={() => setSelectedDish(dish)}
                        disabled={Boolean(savingKey)}
                        className="no-accent-border pressable-card"
                        style={{ position: "relative", aspectRatio: "4 / 5", border: `1px solid ${allIn ? "rgba(43,211,107,0.55)" : "rgba(255,255,255,0.08)"}`, borderRadius: 18, padding: 0, overflow: "hidden", background: tk.surface2, textAlign: "left", color: "#fff" }}
                      >
                        {!noMedia ? (
                          <img src={getDishImageUrl(dish, "thumb")} alt={dish.name || ""} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }} onError={(event) => { event.currentTarget.src = DEFAULT_DISH_IMAGE; }} />
                        ) : (
                          <span style={{ position: "absolute", inset: 0 }}><NoPhotoRecipePreview dish={dish} darkMode={darkMode} /></span>
                        )}
                        <span aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "52%", background: "linear-gradient(to top, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.38) 52%, rgba(0,0,0,0) 100%)" }} />
                        {allIn ? (
                          <span style={{ position: "absolute", top: 9, right: 9, height: 24, padding: "0 9px", borderRadius: 999, background: CV_GREEN, color: "#04140a", fontSize: 11, fontWeight: 900, display: "flex", alignItems: "center", gap: 4 }}>
                            <Check size={12} strokeWidth={3} />
                            {it ? "In lista" : "Added"}
                          </span>
                        ) : null}
                        <span style={{ position: "absolute", left: 11, right: 11, bottom: 10 }}>
                          <span style={{ display: "block", fontSize: 15, fontWeight: 750, letterSpacing: "-0.015em", lineHeight: 1.15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textShadow: "0 1px 8px rgba(0,0,0,0.5)" }}>{dish.name || "Dish"}</span>
                          <span style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 7 }}>
                            <span style={{ flex: 1, height: 4, borderRadius: 999, background: "rgba(255,255,255,0.22)", overflow: "hidden" }}>
                              <span style={{ display: "block", width: `${Math.round(progress * 100)}%`, height: "100%", borderRadius: 999, background: CV_GREEN }} />
                            </span>
                            <span style={{ fontSize: 11.5, fontWeight: 800, color: "rgba(255,255,255,0.85)" }}>{addedCount}/{total}</span>
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div style={{ padding: "30px 0", textAlign: "center", fontSize: 14, color: tk.text3 }}>{it ? "Nessuna ricetta trovata." : "No recipes found."}</div>
              )}
            </div>
          </div>
        );
      })() : (
        <>
      <div className="app-top-nav -mx-4 mb-2 flex items-center justify-between px-4 pb-1.5">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[#2BD36B]">Shopping</p>
          <h1 className="text-2xl font-bold">{t("Shopping list")}</h1>
        </div>
        <Link href="/map" className="top-action-btn" aria-label={t("Restaurant map")}>
          <MapIcon size={19} />
        </Link>
      </div>

      <section className={`rounded-[1.6rem] border p-4 ${darkMode ? "border-[#2BD36B]/24 bg-[#0D120E] text-white" : "border-[#2BD36B]/28 bg-[#F7FFF8]"}`}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="text-sm font-semibold opacity-70">
            {items.reduce((sum, item) => sum + Math.max(1, Number(item.count || 1)), 0)} {language === "it" ? "ingredienti" : "ingredients"}
          </div>
          {items.length ? (
            <button
              type="button"
              onClick={clearAll}
              disabled={Boolean(savingKey)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#2BD36B]/35 bg-white/90 px-3 py-2 text-xs font-bold text-[#168A4A] disabled:opacity-50"
            >
              <Trash2 size={14} />
              {t("Svuota")}
            </button>
          ) : null}
        </div>

        <div className="mb-4 flex gap-2">
          <input
            type="text"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              addTypedIngredient();
            }}
            placeholder={t("Aggiungi ingrediente")}
            className={`min-w-0 flex-1 rounded-full border px-4 py-3 text-[16px] outline-none ${darkMode ? "border-white/12 bg-[#171717] text-white placeholder:text-white/32" : "border-black/8 bg-white text-black placeholder:text-black/35"}`}
            style={{ fontSize: 16 }}
            disabled={Boolean(savingKey)}
          />
          <button
            type="button"
            onClick={addTypedIngredient}
            disabled={Boolean(savingKey) || !draft.trim()}
            className="no-accent-border flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#2BD36B] text-black disabled:opacity-50"
            aria-label="Add ingredient"
          >
            <Plus size={19} strokeWidth={2.4} />
          </button>
        </div>

        {items.length ? (
          <div className="flex flex-wrap gap-2">
            {items.map((item) => {
              const count = Math.max(1, Number(item.count || 1));
              return (
                <span
                  key={item.key}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-semibold leading-none"
                  style={getIngredientPillStyle(item.color || inferIngredientColorId(item.name), darkMode)}
                >
                  {item.name}
                  {count > 1 ? <span className="font-black">x{count}</span> : null}
                  <button
                    type="button"
                    onClick={() => removeIngredient(item)}
                    disabled={Boolean(savingKey)}
                    className="no-accent-border -mr-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/8"
                    aria-label={`Remove ${item.name}`}
                  >
                    <X size={12} strokeWidth={2.4} />
                  </button>
                </span>
              );
            })}
          </div>
        ) : (
          <div className={`rounded-[1.25rem] px-4 py-8 text-center text-sm ${darkMode ? "bg-white/8 text-white/58" : "bg-white/72 text-black/55"}`}>
            {language === "it" ? "Aggiungi ingredienti a mano o scegli una ricetta." : "Add ingredients manually or choose a recipe."}
          </div>
        )}

        {sourceDishes.length ? (
          <div className={`mt-4 space-y-2 border-t pt-4 ${darkMode ? "border-white/10" : "border-[#2BD36B]/18"}`}>
            {sourceDishes.map((dish) => {
              const ingredients = getDishIngredientItems(dish);
              const addedCount = ingredients.filter((ingredient) => ingredientKeys.has(ingredient.key)).length;
              return (
                <Link
                  key={dish.id}
                  href={`/dish/${dish.id}?source=all_dishes`}
                  className={`flex items-center gap-3 rounded-[1.2rem] border p-2.5 shadow-[0_10px_24px_rgba(0,0,0,0.05)] ${darkMode ? "border-white/10 bg-[#151515] text-white" : "border-black/8 bg-white"}`}
                >
                  <div className="h-16 w-16 shrink-0">
                    {hasDishMedia(dish) ? (
                      <img
                        src={getDishImageUrl(dish, "thumb")}
                        alt={dish.name || ""}
                        className="h-16 w-16 rounded-[0.95rem] object-cover"
                        onError={(event) => {
                          event.currentTarget.src = DEFAULT_DISH_IMAGE;
                        }}
                      />
                    ) : (
                      <NoPhotoRecipePreview dish={dish} darkMode={darkMode} compact />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-base font-bold">{dish.name || "Dish"}</div>
                    <div className={`mt-1 text-xs font-semibold ${darkMode ? "text-white/48" : "text-black/45"}`}>
                      {addedCount}/{ingredients.length} {language === "it" ? "in lista" : "in list"}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : null}
      </section>

      <section className="mt-5">
        <h2 className="mb-3 text-lg font-bold">{language === "it" ? "Aggiungi da ricette" : "Add from recipes"}</h2>
        <div className={`mb-3 flex items-center gap-2 rounded-full border px-3 py-2 ${darkMode ? "border-white/12 bg-[#151515] text-white" : "border-black/8 bg-white/85"}`}>
          <Search size={18} className={darkMode ? "text-white/45" : "text-black/38"} />
          <input
            type="text"
            value={dishSearch}
            onChange={(event) => setDishSearch(event.target.value)}
            placeholder={language === "it" ? "Cerca piatti o ingredienti" : "Search dishes or ingredients"}
            className={`min-w-0 flex-1 bg-transparent py-1 text-[16px] outline-none ${darkMode ? "placeholder:text-white/32" : "placeholder:text-black/35"}`}
            style={{ fontSize: 16 }}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          {loadingDishes ? (
            <div className="col-span-2 py-8 text-center text-sm text-black/45">{t("Loading...")}</div>
          ) : visibleDishes.length ? (
            visibleDishes.map((dish) => {
              const ingredients = getDishIngredientItems(dish);
              const addedCount = ingredients.filter((ingredient) => ingredientKeys.has(ingredient.key)).length;
              const noMedia = !hasDishMedia(dish);
              return (
                <button
                  key={dish.id}
                  type="button"
                  onClick={() => setSelectedDish(dish)}
                  disabled={Boolean(savingKey)}
                  className={`overflow-hidden rounded-[1.2rem] border text-left shadow-[0_12px_28px_rgba(0,0,0,0.08)] ${noMedia ? "border-white/10 bg-[#151515] text-white" : darkMode ? "border-white/10 bg-[#151515] text-white" : "border-black/8 bg-white text-black"}`}
                >
                  {!noMedia ? (
                    <img
                      src={getDishImageUrl(dish, "thumb")}
                      alt={dish.name || ""}
                      className="aspect-square w-full object-cover"
                      onError={(event) => {
                        event.currentTarget.src = DEFAULT_DISH_IMAGE;
                      }}
                    />
                  ) : (
                    <NoPhotoRecipePreview dish={dish} darkMode={darkMode} />
                  )}
                  <div className={`${noMedia ? "border-t border-white/8 bg-[#151515] text-white" : ""} p-3`}>
                    <div className={`truncate text-sm font-black ${noMedia ? "text-white" : ""}`}>{dish.name || "Dish"}</div>
                    <div className={`mt-1 text-xs font-semibold ${darkMode || noMedia ? "text-white/48" : "text-black/45"}`}>
                      {addedCount}/{ingredients.length} {language === "it" ? "in lista" : "in list"}
                    </div>
                  </div>
                </button>
              );
            })
          ) : (
            <div className="col-span-2 rounded-[1.2rem] bg-white/72 px-4 py-8 text-center text-sm text-black/55">
              {language === "it" ? "Nessuna ricetta trovata." : "No recipes found."}
            </div>
          )}
        </div>
      </section>

        </>
      )}

      {selectedDish && claudeUI ? (() => {
        const items = getDishIngredientItems(selectedDish);
        const inCount = items.filter((ingredient) => ingredientKeys.has(ingredient.key)).length;
        const media = hasDishMedia(selectedDish);
        return (
          <div
            className="fixed inset-0 z-[130] flex items-end justify-center"
            style={{ background: "rgba(0,0,0,0.66)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", padding: "0 8px calc(env(safe-area-inset-bottom,0px) + 8px)" }}
            onClick={() => setSelectedDish(null)}
          >
            <div
              className="no-accent-border flex w-full max-w-md flex-col overflow-hidden"
              style={{ maxHeight: "86dvh", borderRadius: 30, background: "#0d0d10", border: "1px solid rgba(255,176,32,0.35)", boxShadow: "0 0 40px rgba(255,176,32,0.14), 0 40px 90px rgba(0,0,0,0.7)", color: "#f5f5f7" }}
              onClick={(event) => event.stopPropagation()}
            >
              <div style={{ position: "relative", height: media ? 220 : 120, flex: "none", background: media ? "#000" : "radial-gradient(120% 120% at 15% 0%, rgba(255,176,32,0.35), #120d05 70%)" }}>
                {media ? (
                  <img src={getDishImageUrl(selectedDish)} alt="" className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} onError={(event) => { event.currentTarget.src = DEFAULT_DISH_IMAGE; }} />
                ) : null}
                <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0.3) 0%, rgba(0,0,0,0) 35%, rgba(13,13,16,0.75) 78%, #0d0d10 100%)" }} />
                <Link
                  href={`/dish/${selectedDish.id}?source=all_dishes`}
                  className="no-accent-border"
                  style={{ position: "absolute", top: 12, left: 12, height: 34, padding: "0 14px", borderRadius: 999, display: "inline-flex", alignItems: "center", background: "rgba(0,0,0,0.45)", border: "1px solid rgba(255,255,255,0.22)", color: "#fff", fontSize: 13, fontWeight: 700, backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" }}
                >
                  {language === "it" ? "Apri piatto" : "Open dish"}
                </Link>
                <button
                  type="button"
                  onClick={() => setSelectedDish(null)}
                  aria-label="Close dish ingredients"
                  className="no-accent-border"
                  style={{ position: "absolute", top: 12, right: 12, width: 34, height: 34, borderRadius: 999, display: "grid", placeItems: "center", background: "rgba(0,0,0,0.45)", border: "1px solid rgba(255,255,255,0.22)", color: "#fff", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" }}
                >
                  <X size={16} />
                </button>
                <div style={{ position: "absolute", left: 18, right: 18, bottom: 10 }}>
                  <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-0.04em", lineHeight: 1.05 }}>{selectedDish.name || "Dish"}</div>
                </div>
              </div>
              <div style={{ padding: "10px 18px 0", flex: "none" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 13.5, fontWeight: 650 }}>
                  <span style={{ color: "#ffc85a" }}>{language === "it" ? "Ingredienti" : "Ingredients"}</span>
                  <span style={{ color: "rgba(245,245,247,0.6)" }}>{inCount}/{items.length} {language === "it" ? "già in lista" : "already in list"}</span>
                </div>
                <div style={{ marginTop: 8, height: 5, borderRadius: 999, background: "rgba(255,255,255,0.08)", overflow: "hidden" }}>
                  <div style={{ width: `${items.length ? Math.round((inCount / items.length) * 100) : 0}%`, height: "100%", borderRadius: 999, background: "#2bd36b", transition: "width 240ms ease" }} />
                </div>
              </div>
              <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "12px 18px 4px" }}>
                <div style={{ borderRadius: 20, background: "#16161a", border: "1px solid rgba(255,255,255,0.07)", overflow: "hidden" }}>
                  {items.map((ingredient, index) => {
                    const inList = ingredientKeys.has(ingredient.key);
                    const ingredientSavingKey = `dish:${selectedDish.id}:ingredient:${ingredient.key}`;
                    const pill = getIngredientPillStyle(ingredient.color || inferIngredientColorId(ingredient.name), true);
                    return (
                      <div key={ingredient.key} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderTop: index ? "1px solid rgba(255,255,255,0.06)" : "0" }}>
                        <span style={{ width: 10, height: 10, borderRadius: 999, flex: "none", background: pill.borderColor || pill.color || "#ffb020" }} />
                        <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, color: inList ? "rgba(245,245,247,0.55)" : "#f5f5f7" }}>{ingredient.name}</span>
                        {inList ? (
                          <span style={{ width: 28, height: 28, borderRadius: 999, display: "grid", placeItems: "center", background: "#2bd36b", color: "#04140a" }}><Check size={15} strokeWidth={3} /></span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addDishIngredient(selectedDish, ingredient)}
                            disabled={Boolean(savingKey)}
                            aria-label={`Add ${ingredient.name}`}
                            className="no-accent-border"
                            style={{ width: 28, height: 28, borderRadius: 999, display: "grid", placeItems: "center", background: "transparent", border: "1.5px solid rgba(43,211,107,0.6)", color: "#2bd36b", opacity: savingKey ? 0.5 : 1 }}
                          >
                            {savingKey === ingredientSavingKey ? <span className="dishlist-action-spinner h-3 w-3" /> : <Plus size={15} strokeWidth={2.6} />}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
              <div style={{ padding: "12px 18px 16px", flex: "none" }}>
                <button
                  type="button"
                  onClick={() => addDish(selectedDish)}
                  disabled={Boolean(savingKey) || (items.length > 0 && inCount === items.length)}
                  className="no-accent-border"
                  style={{ width: "100%", height: 54, borderRadius: 18, border: 0, background: "#2bd36b", color: "#04140a", fontSize: 16, fontWeight: 800, boxShadow: "0 12px 30px rgba(43,211,107,0.3)", opacity: savingKey || (items.length > 0 && inCount === items.length) ? 0.5 : 1 }}
                >
                  {savingKey === `dish:${selectedDish.id}` ? (language === "it" ? "Aggiungo..." : "Adding...") : items.length > 0 && inCount === items.length ? (language === "it" ? "Tutto in lista" : "All in list") : (language === "it" ? "Aggiungi tutti gli ingredienti" : "Add all ingredients")}
                </button>
              </div>
            </div>
          </div>
        );
      })() : null}
      {selectedDish && !claudeUI ? (
        <div
          className="fixed inset-0 z-[130] flex items-end justify-center bg-black/58 px-4 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-[3px]"
          onClick={() => setSelectedDish(null)}
        >
          <div
            className={`max-h-[82dvh] w-full max-w-md overflow-hidden rounded-[1.75rem] border shadow-[0_24px_70px_rgba(0,0,0,0.34)] ${darkMode ? "border-white/12 bg-[#101010] text-white" : "border-black/10 bg-white text-black"}`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className={hasDishMedia(selectedDish) ? "relative h-48 overflow-hidden" : "relative px-4 pb-3 pt-5"}>
              {hasDishMedia(selectedDish) ? (
                <>
                  <img
                    src={getDishImageUrl(selectedDish)}
                    alt={selectedDish.name || ""}
                    className="h-full w-full object-cover"
                    onError={(event) => {
                      event.currentTarget.src = DEFAULT_DISH_IMAGE;
                    }}
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/88 via-black/45 to-transparent px-4 pb-4 pt-14 text-white">
                    <div className="text-[1.55rem] font-black leading-none">{selectedDish.name || "Dish"}</div>
                  </div>
                </>
              ) : (
                <div className="pr-12 text-[1.55rem] font-black leading-none">{selectedDish.name || "Dish"}</div>
              )}
              <button
                type="button"
                onClick={() => setSelectedDish(null)}
                className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-black/62 text-white backdrop-blur-md"
                aria-label="Close dish ingredients"
              >
                <X size={18} />
              </button>
            </div>
            <div className="max-h-[calc(82dvh-12rem)] overflow-y-auto p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[#2BD36B]">Ingredienti</p>
                  <div className={`mt-1 text-sm ${darkMode ? "text-white/52" : "text-black/50"}`}>
                    {getDishIngredientItems(selectedDish).filter((ingredient) => ingredientKeys.has(ingredient.key)).length}/{getDishIngredientItems(selectedDish).length} {language === "it" ? "gia in lista" : "already in list"}
                  </div>
                </div>
                <Link
                  href={`/dish/${selectedDish.id}?source=all_dishes`}
                  className={`rounded-full px-3 py-2 text-xs font-bold ${darkMode ? "bg-white/10 text-white" : "bg-black/7 text-black"}`}
                >
                  {language === "it" ? "Apri" : "Open"}
                </Link>
              </div>
              <div className="mb-5 flex flex-wrap gap-2">
                {getDishIngredientItems(selectedDish).map((ingredient) => {
                  const inList = ingredientKeys.has(ingredient.key);
                  const ingredientSavingKey = `dish:${selectedDish.id}:ingredient:${ingredient.key}`;
                  return (
                    <span
                      key={ingredient.key}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-semibold leading-none ${inList ? "" : "opacity-82"}`}
                      style={getIngredientPillStyle(ingredient.color || inferIngredientColorId(ingredient.name), darkMode)}
                    >
                      {ingredient.name}
                      {inList ? (
                        <span className="font-black">✓</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => addDishIngredient(selectedDish, ingredient)}
                          disabled={Boolean(savingKey)}
                          className="no-accent-border -mr-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/8 disabled:opacity-50"
                          aria-label={`Add ${ingredient.name}`}
                        >
                          {savingKey === ingredientSavingKey ? <span className="dishlist-action-spinner h-3 w-3" /> : <Plus size={12} strokeWidth={2.6} />}
                        </button>
                      )}
                    </span>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => addDish(selectedDish)}
                disabled={Boolean(savingKey)}
                className="dish-modal-primary-btn flex min-h-[3.15rem] w-full items-center justify-center rounded-full px-5 text-sm font-bold disabled:opacity-60"
              >
                {savingKey === `dish:${selectedDish.id}` ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="dishlist-action-spinner" />
                    <span>{language === "it" ? "Aggiungo..." : "Adding..."}</span>
                  </span>
                ) : (
                  language === "it" ? "Aggiungi ingredienti" : "Add ingredients"
                )}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <AuthPromptModal open={showAuthPrompt} onClose={() => setShowAuthPrompt(false)} />
      <BottomNav />
    </div>
  );
}

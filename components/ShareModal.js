"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../app/lib/firebase";
import { getFollowingForUser, getOrCreateConversation, sendMessage } from "../app/lib/firebaseHelpers";
import { useLanguage } from "./LanguageProvider";
import { useClaudeUIEnabled } from "../app/lib/claudeUI";
import { Search, Send, X } from "lucide-react";
import { getDishImageUrl } from "../app/lib/dishImage";
import { hasDishMedia } from "../app/lib/dishContent";
import ExternalShareRow from "./ExternalShareRow";

export default function ShareModal({ open, onClose, dish, currentUser, suggestFollowing = false }) {
  const { t, darkMode, language } = useLanguage();
  const claudeUI = useClaudeUIEnabled();
  const [sendingTo, setSendingTo] = useState("");
  const [allUsers, setAllUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [sending, setSending] = useState(false);
  const [followingIds, setFollowingIds] = useState(null);

  // TikTok layout: suggest the people you follow first.
  useEffect(() => {
    if (!open || !suggestFollowing || !currentUser?.uid) return undefined;
    let active = true;
    getFollowingForUser(currentUser.uid)
      .then((ids) => {
        if (active) setFollowingIds(new Set((Array.isArray(ids) ? ids : []).map((id) => String(id))));
      })
      .catch(() => {
        if (active) setFollowingIds(new Set());
      });
    return () => {
      active = false;
    };
  }, [open, suggestFollowing, currentUser?.uid]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    (async () => {
      setLoading(true);
      const snap = await getDocs(collection(db, "users"));
      const usersList = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((u) => u.id !== currentUser?.uid);
      if (active) {
        setAllUsers(usersList);
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [open, currentUser?.uid]);

  const showingFollowing = Boolean(suggestFollowing && !search.trim() && followingIds && followingIds.size > 0);
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) {
      if (suggestFollowing && followingIds && followingIds.size > 0) return allUsers.filter((u) => followingIds.has(String(u.id)));
      return allUsers;
    }
    return allUsers.filter((u) => (u.displayName || "").toLowerCase().includes(term));
  }, [allUsers, search, suggestFollowing, followingIds]);

  const handleShare = async (target) => {
    if (!currentUser?.uid || !dish?.id) return;
    setSending(true);
    setSendingTo(target?.id || "");
    try {
      const convoId = await getOrCreateConversation(currentUser, target);
      if (!convoId) return;
      await sendMessage(convoId, {
        senderId: currentUser.uid,
        type: "dish",
        dishId: dish.id,
        text: dish.name || "Shared a dish",
      });
      onClose();
    } finally {
      setSending(false);
      setSendingTo("");
    }
  };

  if (claudeUI) {
    const isRestaurant = String(dish?.dishMode || "").toLowerCase() === "restaurant";
    const accent = isRestaurant ? "#e64646" : "#ffb020";
    return (
      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-50 flex items-end justify-center"
            style={{ background: "rgba(0,0,0,0.66)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", padding: "0 8px calc(env(safe-area-inset-bottom,0px) + 8px)" }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          >
            <motion.div
              className="no-accent-border flex w-full max-w-md flex-col overflow-hidden"
              style={{ maxHeight: "86dvh", borderRadius: 30, background: "#0d0d10", border: "1px solid rgba(255,255,255,0.12)", boxShadow: "0 40px 90px rgba(0,0,0,0.7)", color: "#f5f5f7" }}
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 30, opacity: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div style={{ position: "relative", padding: "10px 16px 0", background: `radial-gradient(100% 120% at 10% 0%, ${isRestaurant ? "rgba(230,70,70,0.24)" : "rgba(255,176,32,0.22)"}, transparent 70%)` }}>
                <div style={{ width: 40, height: 5, borderRadius: 999, background: "rgba(255,255,255,0.2)", margin: "0 auto 14px" }} />
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div style={{ width: 60, height: 60, borderRadius: 18, flex: "none", overflow: "hidden", position: "relative", border: `2px solid ${accent}`, background: "#000", boxShadow: `0 0 22px ${isRestaurant ? "rgba(230,70,70,0.3)" : "rgba(255,176,32,0.28)"}` }}>
                    {dish && hasDishMedia(dish) ? (
                      <img src={getDishImageUrl(dish, "thumb")} alt="" className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                    ) : null}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: "#ff6b6b" }}>{t("Share Dish")}</div>
                    <div style={{ marginTop: 3, fontSize: 21, fontWeight: 800, letterSpacing: "-0.035em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{dish?.name || ""}</div>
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
                {dish?.id && dish.isPublic !== false ? (
                  <div style={{ marginTop: 16 }}>
                    <ExternalShareRow kind="dish" id={dish.id} data={dish} language={language} accent={accent} />
                  </div>
                ) : null}
                <label style={{ marginTop: 16, marginBottom: 12, height: 48, borderRadius: 16, background: "#16161a", border: "1px solid rgba(255,255,255,0.1)", display: "flex", alignItems: "center", gap: 10, padding: "0 14px" }}>
                  <Search size={17} color="rgba(245,245,247,0.45)" />
                  <input
                    type="text"
                    placeholder={t("Search people...")}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="profile-search-input"
                    style={{ flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent", color: "#f5f5f7", fontSize: 16 }}
                  />
                </label>
              </div>
              <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "0 16px 16px" }}>
                {loading ? (
                  <div style={{ padding: "24px 0", textAlign: "center", color: "rgba(245,245,247,0.55)", fontSize: 14 }}>{t("Loading...")}</div>
                ) : filtered.length === 0 ? (
                  <div style={{ padding: "28px 16px", textAlign: "center", borderRadius: 20, background: "#16161a", color: "rgba(245,245,247,0.55)", fontSize: 14 }}>{t("No users found.")}</div>
                ) : (
                  <>
                  {suggestFollowing ? (
                    <div style={{ margin: "2px 4px 8px", fontSize: 12, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(245,245,247,0.45)" }}>
                      {search.trim() ? (language === "it" ? "Risultati" : "Results") : showingFollowing ? (language === "it" ? "Persone che segui" : "People you follow") : (language === "it" ? "Persone" : "People")}
                    </div>
                  ) : null}
                  <div style={{ borderRadius: 22, background: "#16161a", border: "1px solid rgba(255,255,255,0.07)", overflow: "hidden" }}>
                    {filtered.map((u, index) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => handleShare(u)}
                        disabled={sending}
                        className="no-accent-border"
                        style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "11px 14px", textAlign: "left", background: "transparent", border: 0, borderTop: index ? "1px solid rgba(255,255,255,0.06)" : "0", color: "#f5f5f7", opacity: sending && sendingTo !== u.id ? 0.5 : 1 }}
                      >
                        <span style={{ position: "relative", width: 44, height: 44, borderRadius: 999, flex: "none", overflow: "hidden", display: "grid", placeItems: "center", background: "#2a2a2f", fontSize: 17, fontWeight: 800 }}>
                          {u.photoURL ? (
                            <img src={u.photoURL} alt="" className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                          ) : (
                            (u.displayName?.[0] || "U").toUpperCase()
                          )}
                        </span>
                        <span style={{ flex: 1, minWidth: 0, fontSize: 15.5, fontWeight: 650, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.displayName || "User"}</span>
                        <span style={{ flex: "none", height: 34, padding: "0 14px", borderRadius: 999, display: "inline-flex", alignItems: "center", gap: 6, background: "#e64646", color: "#fff", fontSize: 13.5, fontWeight: 750, boxShadow: "0 6px 16px rgba(230,70,70,0.3)" }}>
                          {sendingTo === u.id ? <span className="dishlist-action-spinner h-3.5 w-3.5" /> : <Send size={14} strokeWidth={2.4} />}
                          {language === "it" ? "Invia" : "Send"}
                        </span>
                      </button>
                    ))}
                  </div>
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    );
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 bg-black/45 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className={`cv-sheet w-full max-w-md max-h-[85vh] overflow-y-auto rounded-3xl border p-5 ${
              darkMode ? "border-white/12 bg-[#111111] text-white" : "border-black/8 bg-white text-black"
            }`}
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className={`text-xl font-semibold ${darkMode ? "text-white" : "text-black"}`}>{t("Share Dish")}</h3>
              <button onClick={onClose} className={`text-sm ${darkMode ? "text-white/62" : "text-black/60"}`}>
                {t("Close")}
              </button>
            </div>
            {dish?.id && dish.isPublic !== false ? (
              <div className="mb-3">
                <ExternalShareRow kind="dish" id={dish.id} data={dish} language={language} />
              </div>
            ) : null}
            <input
              type="text"
              placeholder={t("Search people...")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`mb-3 w-full rounded-xl border p-3 focus:outline-none focus:ring-2 ${
                darkMode ? "border-white/12 bg-[#1B1B1B] text-white placeholder:text-white/35 focus:ring-white/10" : "border-black/10 bg-[#F6F6F2] text-black focus:ring-black/20"
              }`}
            />
            {loading ? (
              <div className={darkMode ? "text-white/60" : "text-black/60"}>{t("Loading...")}</div>
            ) : filtered.length === 0 ? (
              <div className={`flex h-24 items-center justify-center rounded-xl ${darkMode ? "bg-white/8 text-white/58" : "bg-[#f0f0ea] text-gray-500"}`}>
                {t("No users found.")}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {filtered.map((u) => (
                  <button
                    key={u.id}
                    onClick={() => handleShare(u)}
                    disabled={sending}
                    className={`flex items-center gap-3 rounded-2xl border p-4 text-left shadow-md ${
                      darkMode ? "border-white/10 bg-[#1A1A1A] text-white" : "border-black/5 bg-white text-black"
                    }`}
                  >
                    <div className={`flex h-11 w-11 items-center justify-center rounded-full text-lg font-bold ${darkMode ? "bg-white/12 text-white" : "bg-black/10 text-black"}`}>
                      {u.photoURL ? (
                        <img src={u.photoURL} alt="Profile" className="w-11 h-11 rounded-full object-cover" />
                      ) : (
                        u.displayName?.[0] || "U"
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className={`truncate text-base font-semibold ${darkMode ? "text-white" : "text-black"}`}>{u.displayName || "User"}</div>
                      <div className={`text-xs ${darkMode ? "text-white/55" : "text-black/60"}`}>{t("Send dish")}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

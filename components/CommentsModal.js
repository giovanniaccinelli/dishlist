"use client";

import { AnimatePresence, motion } from "framer-motion";
import { MessageCircle, Send, X } from "lucide-react";
import { useClaudeUIEnabled } from "../app/lib/claudeUI";
import { useEffect } from "react";
import {
  commentNeedsTranslation,
  getCommentTranslation,
  isCommentTranslationPending,
  isCommentTranslationShown,
  prefetchCommentTranslations,
  toggleCommentTranslation,
  useDishTranslationVersion,
} from "../app/lib/dishTranslation";
import { useLanguage } from "./LanguageProvider";

export default function CommentsModal({
  open,
  onClose,
  title = "Comments",
  comments,
  loading,
  onSubmit,
  onDelete,
  newComment,
  setNewComment,
  disabled,
  currentUser,
  replyTo,
  setReplyTo,
}) {
  const { t, darkMode, language } = useLanguage();
  const claudeUI = useClaudeUIEnabled();
  useDishTranslationVersion();
  const target = language === "it" ? "it" : "en";
  useEffect(() => {
    if (open && Array.isArray(comments) && comments.length) prefetchCommentTranslations(comments, target);
  }, [open, comments, target]);
  // Instagram-style: per comment, "See translation" when it's written in the other language.
  const commentView = (c) => {
    const needs = commentNeedsTranslation(c, target);
    const shown = needs && isCommentTranslationShown(c, target);
    const translated = shown ? getCommentTranslation(c, target) : "";
    const pending = shown && !translated && isCommentTranslationPending(c, target);
    return {
      needs,
      shown,
      text: shown && translated ? translated : c.text,
      label: !needs ? "" : !shown ? (target === "it" ? "Vedi traduzione" : "See translation") : pending || !translated ? (target === "it" ? "Traduzione…" : "Translating…") : (target === "it" ? "Mostra originale" : "Show original"),
      translatedNote: shown && translated ? (target === "it" ? "Tradotto" : "Translated") : "",
    };
  };
  const replyName = replyTo?.userName || "User";
  const orderedComments = (() => {
    const safe = Array.isArray(comments) ? comments : [];
    const byId = new Map(safe.map((c) => [c.id, c]));
    const parents = safe.filter((c) => !c.parentId);
    const repliesByParent = safe.reduce((acc, c) => {
      if (!c.parentId) return acc;
      if (!acc[c.parentId]) acc[c.parentId] = [];
      acc[c.parentId].push(c);
      return acc;
    }, {});
    const sortByTime = (a, b) => {
      const aTime = a?.createdAt?.seconds || 0;
      const bTime = b?.createdAt?.seconds || 0;
      return aTime - bTime;
    };
    parents.sort(sortByTime);
    Object.values(repliesByParent).forEach((list) => list.sort(sortByTime));
    const result = [];
    parents.forEach((p) => {
      result.push(p);
      const replies = repliesByParent[p.id] || [];
      replies.forEach((r) => {
        if (byId.has(r.id)) result.push(r);
      });
    });
    return result;
  })();

  const hasText = Boolean(newComment.trim());
  const compact = orderedComments.length <= 2;

  const timeAgo = (createdAt) => {
    const seconds = Number(createdAt?.seconds || 0);
    if (!seconds) return "";
    const diff = Math.max(0, Date.now() / 1000 - seconds);
    const it = language === "it";
    if (diff < 60) return it ? "ora" : "now";
    if (diff < 3600) return `${Math.floor(diff / 60)} min`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} ${it ? "h" : "h"}`;
    if (diff < 604800) return `${Math.floor(diff / 86400)} ${it ? "g" : "d"}`;
    return new Date(seconds * 1000).toLocaleDateString(it ? "it-IT" : "en-US", { day: "numeric", month: "short" });
  };

  if (claudeUI) {
    return (
      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-[140] flex items-end justify-center"
            style={{ background: "rgba(0,0,0,0.62)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", padding: "calc(env(safe-area-inset-top,0px) + 48px) 8px calc(env(safe-area-inset-bottom,0px) + 8px)" }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          >
            <motion.div
              className="no-accent-border flex w-full max-w-md min-h-0 flex-col overflow-hidden"
              style={{ height: compact ? "auto" : "78dvh", maxHeight: "100%", minHeight: compact ? 340 : undefined, borderRadius: 30, background: "#0d0d10", border: "1px solid rgba(255,255,255,0.12)", boxShadow: "0 40px 90px rgba(0,0,0,0.7)", color: "#f5f5f7" }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 180 }}
              dragElastic={{ top: 0.02, bottom: 0.28 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 90 || info.velocity.y > 650) onClose();
              }}
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 30, opacity: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ flex: "none", padding: "10px 16px 12px" }}>
                <div style={{ width: 40, height: 5, borderRadius: 999, background: "rgba(255,255,255,0.2)", margin: "0 auto 12px" }} />
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontSize: 24, fontWeight: 800, letterSpacing: "-0.04em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t(title)}</span>
                    {orderedComments.length ? (
                      <span style={{ flex: "none", height: 26, minWidth: 26, padding: "0 9px", borderRadius: 999, background: "rgba(255,255,255,0.1)", fontSize: 13, fontWeight: 800, display: "inline-grid", placeItems: "center" }}>{orderedComments.length}</span>
                    ) : null}
                  </div>
                  <button type="button" onClick={onClose} aria-label="Close comments" className="no-accent-border" style={{ width: 38, height: 38, borderRadius: 999, flex: "none", display: "grid", placeItems: "center", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7" }}>
                    <X size={17} />
                  </button>
                </div>
              </div>

              <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "4px 16px 14px", WebkitOverflowScrolling: "touch" }}>
                {loading ? (
                  <div style={{ padding: "30px 0", textAlign: "center", fontSize: 14, color: "rgba(245,245,247,0.5)" }}>{t("Loading comments...")}</div>
                ) : comments.length === 0 ? (
                  <div style={{ height: "100%", minHeight: 170, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, textAlign: "center" }}>
                    <span style={{ width: 58, height: 58, borderRadius: 999, display: "grid", placeItems: "center", background: "rgba(230,70,70,0.14)", color: "#ff6b6b" }}>
                      <MessageCircle size={26} />
                    </span>
                    <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: "-0.02em" }}>{t("No comments yet")}</div>
                    <div style={{ fontSize: 14, color: "rgba(245,245,247,0.55)" }}>{t("Start the conversation.")}</div>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    {orderedComments.map((c) => {
                      const reply = Boolean(c.parentId);
                      const size = reply ? 30 : 38;
                      return (
                        <div key={c.id} style={{ display: "flex", alignItems: "flex-start", gap: 10, marginLeft: reply ? 26 : 0, paddingLeft: reply ? 14 : 0, borderLeft: reply ? "2px solid rgba(255,255,255,0.1)" : "0" }}>
                          <span style={{ position: "relative", width: size, height: size, borderRadius: 999, overflow: "hidden", flex: "none", display: "grid", placeItems: "center", background: "#2a2a2f", fontSize: 13, fontWeight: 800 }}>
                            {c.userPhotoURL ? (
                              <img src={c.userPhotoURL} alt="" loading="lazy" decoding="async" className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                            ) : (
                              (c.userName?.[0] || "U").toUpperCase()
                            )}
                          </span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: "inline-block", maxWidth: "100%", padding: "9px 13px", borderRadius: "4px 18px 18px 18px", background: "#18181c", border: "1px solid rgba(255,255,255,0.06)" }}>
                              <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                                <span style={{ fontSize: 14, fontWeight: 800 }}>{c.userName || "User"}</span>
                                <span style={{ fontSize: 12, color: "rgba(245,245,247,0.4)" }}>{timeAgo(c.createdAt)}</span>
                              </div>
                              <div style={{ marginTop: 3, fontSize: 15, lineHeight: 1.4, color: "rgba(245,245,247,0.9)", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{commentView(c).text}</div>
                              {commentView(c).translatedNote ? <div style={{ marginTop: 4, fontSize: 11.5, color: "rgba(63,181,255,0.85)", fontWeight: 650 }}>{commentView(c).translatedNote}</div> : null}
                            </div>
                            <div style={{ display: "flex", gap: 14, marginTop: 5, paddingLeft: 4 }}>
                              {commentView(c).needs ? (
                                <button type="button" onClick={() => toggleCommentTranslation(c, target)} className="no-accent-border" style={{ padding: 0, border: 0, background: "transparent", fontSize: 12.5, fontWeight: 750, color: "#6cc6ff" }}>
                                  {commentView(c).label}
                                </button>
                              ) : null}
                              {!reply ? (
                                <button type="button" onClick={() => setReplyTo(c)} className="no-accent-border" style={{ padding: 0, border: 0, background: "transparent", fontSize: 12.5, fontWeight: 750, color: "rgba(245,245,247,0.5)" }}>
                                  {t("Reply")}
                                </button>
                              ) : null}
                              {currentUser?.uid === c.userId ? (
                                <button type="button" onClick={() => onDelete(c)} className="no-accent-border" style={{ padding: 0, border: 0, background: "transparent", fontSize: 12.5, fontWeight: 750, color: "#ff8a8a" }}>
                                  {t("Delete")}
                                </button>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div style={{ flex: "none", padding: "10px 12px 12px", borderTop: "1px solid rgba(255,255,255,0.08)", background: "#0d0d10" }}>
                {replyTo ? (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8, height: 34, padding: "0 6px 0 12px", borderRadius: 999, background: "rgba(63,181,255,0.12)", fontSize: 13, color: "rgba(245,245,247,0.8)" }}>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t("Replying to")} <b>{replyName}</b></span>
                    <button type="button" onClick={() => setReplyTo(null)} aria-label={t("Cancel")} className="no-accent-border" style={{ width: 24, height: 24, borderRadius: 999, display: "grid", placeItems: "center", background: "rgba(255,255,255,0.12)", border: 0, color: "#fff" }}>
                      <X size={13} />
                    </button>
                  </div>
                ) : null}
                <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
                  <textarea
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder={replyTo ? t("Write a reply...") : t("Write a comment...")}
                    rows={1}
                    disabled={disabled}
                    className="cv-plain-field no-accent-border"
                    style={{ flex: 1, minWidth: 0, minHeight: 46, maxHeight: 110, padding: "12px 16px", borderRadius: 23, background: "#16161a", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7", fontSize: 16, lineHeight: 1.35, resize: "none", outline: "none", boxSizing: "border-box" }}
                  />
                  <button
                    type="button"
                    onClick={onSubmit}
                    disabled={disabled || !hasText}
                    aria-label={t("Send")}
                    className="no-accent-border"
                    style={{ width: 46, height: 46, borderRadius: 999, flex: "none", display: "grid", placeItems: "center", border: 0, background: hasText && !disabled ? "#e64646" : "rgba(255,255,255,0.08)", color: hasText && !disabled ? "#fff" : "rgba(255,255,255,0.35)", boxShadow: hasText && !disabled ? "0 8px 20px rgba(230,70,70,0.35)" : "none" }}
                  >
                    <Send size={18} />
                  </button>
                </div>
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
          className="fixed inset-0 z-[140] flex items-end justify-center bg-black/58 px-0 pt-16 sm:items-center sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className={`cv-comments flex ${compact ? "max-h-[62dvh] min-h-[18rem]" : "h-[78dvh]"} w-full max-w-md min-h-0 flex-col overflow-hidden rounded-t-[1.7rem] border shadow-[0_28px_80px_rgba(0,0,0,0.24)] sm:rounded-[1.7rem] ${
              darkMode
                ? "border-white/12 bg-[#171717] text-white"
                : "border-black/8 bg-white text-black"
            }`}
            drag="y"
            dragConstraints={{ top: 0, bottom: 180 }}
            dragElastic={{ top: 0.02, bottom: 0.28 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 90 || info.velocity.y > 650) onClose();
            }}
            initial={{ y: 24, scale: 0.98, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: 24, scale: 0.98, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`flex shrink-0 items-center justify-between border-b px-5 py-3.5 ${darkMode ? "border-white/10" : "border-black/8"}`}>
              <div>
                <h3 className={`text-[1.05rem] font-bold leading-none ${darkMode ? "text-white" : "text-black"}`}>{t(title)}</h3>
                <div className={`mt-1 text-xs ${darkMode ? "text-white/42" : "text-black/42"}`}>{orderedComments.length} {t("comments")}</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className={`flex h-9 w-9 items-center justify-center rounded-full ${darkMode ? "bg-white/10 text-white/70" : "bg-black/6 text-black/65"}`}
                  aria-label="Close comments"
                >
                  <X size={17} />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
              {loading ? (
                <div className={`rounded-[1.4rem] p-5 text-center text-sm ${darkMode ? "bg-white/8 text-white/60" : "bg-black/5 text-black/55"}`}>
                  {t("Loading comments...")}
                </div>
              ) : comments.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                  <div className={`text-lg font-semibold ${darkMode ? "text-white" : "text-black"}`}>{t("No comments yet")}</div>
                  <div className={`mt-1 text-sm ${darkMode ? "text-white/55" : "text-black/55"}`}>{t("Start the conversation.")}</div>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  {orderedComments.map((c) => (
                    <div
                      key={c.id}
                      className={`flex items-start gap-3 ${c.parentId ? "ml-10" : ""}`}
                    >
                          <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-[11px] font-bold ${darkMode ? "bg-white/12 text-white/70" : "bg-black/10 text-black/70"}`}>
                            {c.userPhotoURL ? (
                              <img
                                src={c.userPhotoURL}
                                alt="Profile"
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              c.userName?.[0] || "U"
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className={`whitespace-pre-wrap break-words text-sm leading-5 ${darkMode ? "text-white/82" : "text-black/78"}`}>
                              <span className={`font-semibold ${darkMode ? "text-white" : "text-black"}`}>{c.userName || "User"}</span>{" "}
                              {commentView(c).text}
                            </div>
                            <div className="mt-1 flex items-center gap-3">
                              {commentView(c).needs ? (
                                <button type="button" onClick={() => toggleCommentTranslation(c, target)} className="text-xs font-semibold text-[#3FA9F5]">
                                  {commentView(c).label}
                                </button>
                              ) : null}
                              {!c.parentId ? (
                                <button
                                  type="button"
                                  onClick={() => setReplyTo(c)}
                                  className={`text-xs font-semibold ${darkMode ? "text-white/45" : "text-black/45"}`}
                                >
                                  {t("Reply")}
                                </button>
                              ) : null}
                              {currentUser?.uid === c.userId && (
                                <button
                                  type="button"
                                  onClick={() => onDelete(c)}
                                  className={`text-xs font-semibold ${darkMode ? "text-[#FF8A8A]" : "text-[#B34747]"}`}
                                >
                                  {t("Delete")}
                                </button>
                              )}
                            </div>
                          </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className={`shrink-0 border-t px-4 py-3 ${darkMode ? "border-white/10 bg-[#141414]" : "border-black/8 bg-white/52"}`}>
              {replyTo && (
                <div className={`mb-2 flex items-center justify-between rounded-full px-3 py-2 text-xs font-medium ${darkMode ? "bg-white/8 text-white/68" : "bg-[#EAF3FF] text-black/68"}`}>
                  <span>{t("Replying to")} {replyName}</span>
                  <button type="button" onClick={() => setReplyTo(null)} className="font-semibold text-[#2B74B8]">
                    {t("Cancel")}
                  </button>
                </div>
              )}
              <div className="flex items-end gap-2">
                <textarea
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder={replyTo ? t("Write a reply...") : t("Write a comment...")}
                  className={`min-h-11 max-h-24 flex-1 resize-none rounded-full border px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-[#2B74B8]/20 ${
                    darkMode ? "border-white/12 bg-[#1A1A1A] text-white placeholder:text-white/35" : "border-black/10 bg-[#F5F5F5] text-black"
                  }`}
                  rows={1}
                  disabled={disabled}
                />
                <button
                  type="button"
                  onClick={onSubmit}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-base font-semibold ${
                    disabled || !hasText
                      ? darkMode
                        ? "bg-white/10 text-white/35 shadow-none"
                        : "bg-black/10 text-black/35 shadow-none"
                      : "bg-[#2B74B8] text-white"
                  }`}
                  disabled={disabled || !hasText}
                >
                  <Send size={17} />
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

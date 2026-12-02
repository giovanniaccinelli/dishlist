"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { collection, doc, onSnapshot, orderBy, query } from "firebase/firestore";
import { ArrowLeft, MessageCircle, SendHorizonal } from "lucide-react";
import { useRouter } from "next/navigation";
import { db } from "../lib/firebase";
import { useAuth } from "../lib/auth";
import { useUnreadDirects } from "../lib/useUnreadDirects";
import BottomNav from "../../components/BottomNav";
import { ListLoading } from "../../components/AppLoadingState";
import AuthPromptModal from "../../components/AuthPromptModal";
import AppBackButton from "../../components/AppBackButton";
import { useLanguage } from "../../components/LanguageProvider";
import { useClaudeUIEnabled } from "../lib/claudeUI";
import { CV_GREEN, CV_RED, CircleButton, cvTokens } from "../../components/claude/kit";

const toDate = (value) => {
  if (!value) return null;
  if (typeof value?.toDate === "function") return value.toDate();
  if (value instanceof Date) return value;
  return null;
};

const formatConversationTime = (value) => {
  const date = toDate(value);
  if (!date) return "";
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (isToday) {
    return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date);
  }
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
};

const getLastActiveMs = (user) => {
  const date = toDate(user?.lastActiveAt);
  return date?.getTime?.() || 0;
};

const getUserDisplayName = (user, fallback = "User") =>
  String(
    user?.displayName ||
      user?.name ||
      user?.username ||
      user?.handle ||
      user?.fullName ||
      user?.email?.split?.("@")?.[0] ||
      fallback
  ).trim() || fallback;

const isUserOnline = (user) => {
  const lastActiveMs = getLastActiveMs(user);
  return lastActiveMs > 0 && Date.now() - lastActiveMs < 2 * 60 * 1000;
};

const formatActiveStatus = (user, t, language) => {
  const lastActiveMs = getLastActiveMs(user);
  if (!lastActiveMs) return "";
  if (Date.now() - lastActiveMs < 2 * 60 * 1000) return t("Online");
  const diffMinutes = Math.max(1, Math.round((Date.now() - lastActiveMs) / 60000));
  if (diffMinutes < 60) return `${t("Active")} ${diffMinutes}m`;
  const diffHours = Math.round(diffMinutes / 60);
  if (diffHours < 24) return `${t("Active")} ${diffHours}h`;
  const diffDays = Math.round(diffHours / 24);
  if (diffDays < 7) return `${t("Active")} ${diffDays}${language === "it" ? "g" : "d"}`;
  // Older than a week: show nothing rather than a misleading "active recently".
  return "";
};

export default function Directs() {
  const claudeUI = useClaudeUIEnabled();
  const router = useRouter();
  const { user } = useAuth();
  const { darkMode, t, language } = useLanguage();
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [usersMap, setUsersMap] = useState({});
  const { unreadConversationIds } = useUnreadDirects(user?.uid);
  const isInitialLoading = !!user?.uid && conversations.length === 0 && Object.keys(usersMap).length === 0;

  useEffect(() => {
    if (!user?.uid) return;
    const q = query(collection(db, "conversations"), orderBy("updatedAt", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((c) => Array.isArray(c.participants) && c.participants.includes(user.uid));
      setConversations(items);
    });
    return () => unsub();
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) return;
    const otherIds = Array.from(
      new Set(
        conversations
          .flatMap((c) => c.participants || [])
          .filter((id) => id && id !== user.uid)
      )
    );
    if (otherIds.length === 0) return;
    const unsubs = otherIds.map((id) =>
      onSnapshot(doc(db, "users", id), (snap) => {
        setUsersMap((prev) => ({ ...prev, [id]: snap.exists() ? snap.data() : null }));
      })
    );
    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [conversations, user?.uid]);

  const displayConvos = useMemo(() => {
    return conversations.map((c) => {
      const otherId = (c.participants || []).find((p) => p !== user?.uid);
      const otherUser = usersMap[otherId] || {};
      const otherName = getUserDisplayName(otherUser);
      return {
        ...c,
        otherId,
        otherUser,
        otherName,
        otherOnline: isUserOnline(otherUser),
        activeLabel: formatActiveStatus(otherUser, t, language),
        preview:
          c.lastMessage?.type === "dish"
            ? t("Shared a dish")
            : c.lastMessage?.text || t("Start the conversation."),
        updatedLabel: formatConversationTime(c.updatedAt || c.lastMessage?.createdAt),
      };
    });
  }, [conversations, usersMap, user?.uid, t, language]);

  if (!user) {
    return (
      <div className={`min-h-screen bg-transparent flex items-center justify-center ${darkMode ? "text-white" : "text-black"}`}>
        <button
          onClick={() => setShowAuthPrompt(true)}
          className={`${darkMode ? "bg-white text-black" : "bg-black text-white"} px-6 py-3 rounded-full font-semibold`}
        >
          {t("Sign in to view directs")}
        </button>
        <AuthPromptModal open={showAuthPrompt} onClose={() => setShowAuthPrompt(false)} />
      </div>
    );
  }

  if (claudeUI) {
    const tk = cvTokens(darkMode);
    const online = displayConvos.filter((c) => c.otherOnline);
    const avatar = (c, size) => (
      <span style={{ position: "relative", width: size, height: size, borderRadius: 999, overflow: "hidden", display: "grid", placeItems: "center", background: tk.surface3, color: tk.text, fontSize: size * 0.37, fontWeight: 800, flex: "none" }}>
        {c.otherUser?.photoURL ? <img src={c.otherUser.photoURL} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} /> : (c.otherName?.[0] || "U").toUpperCase()}
      </span>
    );
    return (
      <div className="bottom-nav-spacer h-[100dvh] overflow-y-auto overscroll-none bg-transparent px-4 pt-1 relative" style={{ color: tk.text }}>
        <div className="app-top-nav -mx-4 px-4" style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
          <CircleButton tk={tk} label="Back" onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}>
            <ArrowLeft size={19} />
          </CircleButton>
          <h1 style={{ margin: 0, flex: 1, fontSize: 28, fontWeight: 800, letterSpacing: "-0.04em" }}>{t("Directs")}</h1>
        </div>
        {online.length ? (
          <div className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ display: "flex", gap: 16, overflowX: "auto", margin: "0 -16px 14px -16px", padding: "0 16px" }}>
            {online.map((c) => (
              <Link key={`online-${c.id}`} href={`/directs/${c.id}`} className="no-accent-border" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, color: tk.text, textDecoration: "none", width: 60, flex: "none", position: "relative" }}>
                {avatar(c, 56)}
                <span style={{ position: "absolute", top: 40, left: 42, width: 14, height: 14, borderRadius: 999, background: CV_GREEN, border: `3px solid ${tk.bg}` }} />
                <span style={{ fontSize: 11.5, fontWeight: 600, maxWidth: 60, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{String(c.otherName || "").split(" ")[0]}</span>
              </Link>
            ))}
          </div>
        ) : null}
        <main style={{ paddingBottom: 16 }}>
          {isInitialLoading ? (
            <ListLoading />
          ) : displayConvos.length === 0 ? (
            <div style={{ padding: "60px 20px", textAlign: "center" }}>
              <div style={{ fontSize: 17, fontWeight: 700 }}>{t("No conversations yet.")}</div>
              <div style={{ marginTop: 4, fontSize: 14, color: tk.text2 }}>{t("Start the conversation.")}</div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", margin: "0 -4px" }}>
              {displayConvos.map((c) => {
                const unread = unreadConversationIds.includes(c.id);
                return (
                  <Link
                    key={c.id}
                    href={`/directs/${c.id}`}
                    className="no-accent-border"
                    style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 8px", borderRadius: 18, color: tk.text, textDecoration: "none", background: unread ? "linear-gradient(90deg, rgba(230,70,70,0.14), transparent 80%)" : "transparent" }}
                  >
                    <span style={{ borderRadius: 999, boxShadow: unread ? `0 0 0 2px ${tk.bg}, 0 0 0 4px ${CV_RED}` : "none", position: "relative", flex: "none" }}>
                      {avatar(c, 54)}
                      {c.otherOnline && !unread ? <span style={{ position: "absolute", right: 0, bottom: 0, width: 13, height: 13, borderRadius: 999, background: CV_GREEN, border: `2.5px solid ${tk.bg}` }} /> : null}
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <span style={{ fontSize: 15.5, fontWeight: unread ? 800 : 650, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.otherName}</span>
                        {c.updatedLabel ? <span style={{ fontSize: 12, fontWeight: unread ? 700 : 500, color: unread ? "#ff6b6b" : tk.text3, flex: "none" }}>{c.updatedLabel}</span> : null}
                      </span>
                      <span style={{ display: "block", fontSize: 14, fontWeight: unread ? 600 : 400, color: unread ? tk.text : tk.text2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.preview}</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </main>
        <BottomNav />
      </div>
    );
  }

  return (
    <div className={`bottom-nav-spacer h-[100dvh] overflow-y-auto overscroll-none bg-transparent px-4 pt-1 relative ${darkMode ? "text-white" : "text-black"}`}>
      <div className="app-top-nav -mx-4 mb-3 flex items-center justify-between gap-3 px-4 pb-2">
        <AppBackButton fallback="/" />
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
          <h1 className="truncate text-[1.55rem] font-black leading-none">{t("Directs")}</h1>
        </div>
        <div className="w-[44px]" />
      </div>
      <main className="mx-auto w-full max-w-3xl pb-4">
        {isInitialLoading ? (
          <ListLoading />
        ) : displayConvos.length === 0 ? (
          <div className={`flex min-h-[13rem] flex-col items-center justify-center rounded-[1.6rem] border px-6 text-center shadow-[0_16px_38px_rgba(0,0,0,0.08)] ${
            darkMode ? "border-white/10 bg-white/6" : "border-black/8 bg-white"
          }`}>
            <div className={`mb-4 flex h-14 w-14 items-center justify-center rounded-full ${
              darkMode ? "bg-white/10 text-white/70" : "bg-black/6 text-black/55"
            }`}>
              <MessageCircle size={24} />
            </div>
            <div className={`text-lg font-bold ${darkMode ? "text-white" : "text-black"}`}>{t("No conversations yet.")}</div>
            <div className={`mt-1 max-w-[15rem] text-sm leading-5 ${darkMode ? "text-white/55" : "text-black/55"}`}>{t("Start the conversation.")}</div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5">
            {displayConvos.map((c) => {
              const unread = unreadConversationIds.includes(c.id);
              return (
                <Link
                  key={c.id}
                  href={`/directs/${c.id}`}
                  className={`cv-direct-row ${unread ? "cv-direct-row--unread" : ""} group flex items-center gap-3 rounded-[1.35rem] border p-3.5 transition active:scale-[0.99] ${
                    darkMode
                      ? unread
                        ? "border-[#E64646]/35 bg-[linear-gradient(145deg,rgba(230,70,70,0.16),rgba(255,255,255,0.06))] shadow-[0_14px_34px_rgba(0,0,0,0.22)]"
                        : "border-white/10 bg-white/6 shadow-[0_12px_28px_rgba(0,0,0,0.16)]"
                      : unread
                        ? "border-[#E64646]/25 bg-[linear-gradient(145deg,#FFF8F4_0%,#FFFFFF_100%)] shadow-[0_14px_30px_rgba(0,0,0,0.08)]"
                        : "border-black/8 bg-white shadow-[0_12px_26px_rgba(0,0,0,0.07)]"
                  }`}
                >
                  <div className={`relative flex h-[3.25rem] w-[3.25rem] shrink-0 items-center justify-center rounded-full text-lg font-black ${
                    darkMode ? "bg-white/10 text-white/72" : "bg-black/7 text-black/62"
                  }`}>
                    <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full">
                      {c.otherUser?.photoURL ? (
                        <img
                          src={c.otherUser.photoURL}
                          alt={c.otherName || "Profile"}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        c.otherName?.[0] || "U"
                      )}
                    </div>
                    {unread ? <span className={`no-accent-border absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 ${darkMode ? "border-[#151515]" : "border-white"} bg-[#E64646]`} /> : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-baseline gap-2">
                      <div className={`truncate text-[1.02rem] font-bold leading-tight ${darkMode ? "text-white" : "text-black"}`}>{c.otherName}</div>
                      {c.otherOnline ? <span className="h-2 w-2 shrink-0 rounded-full bg-[#2BD36B] shadow-[0_0_0_2px_rgba(43,211,107,0.16)]" /> : null}
                      {c.updatedLabel ? (
                        <div className={`ml-auto shrink-0 text-[11px] font-semibold ${darkMode ? "text-white/40" : "text-black/38"}`}>{c.updatedLabel}</div>
                      ) : null}
                    </div>
                    {c.activeLabel ? (
                      <div className={`mt-0.5 text-[11px] font-semibold leading-none ${c.otherOnline ? "text-[#2BD36B]" : darkMode ? "text-white/56" : "text-black/50"}`}>
                        {c.activeLabel}
                      </div>
                    ) : null}
                    <div className={`mt-1 flex min-w-0 items-center gap-1.5 text-sm ${unread ? "font-semibold" : "font-medium"} ${darkMode ? "text-white/58" : "text-black/55"}`}>
                      {c.lastMessage?.type === "dish" ? <SendHorizonal size={13} className="shrink-0" /> : null}
                      <span className="truncate">{c.preview}</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>
      <BottomNav />
    </div>
  );
}

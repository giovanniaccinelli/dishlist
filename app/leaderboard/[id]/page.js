"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { motion, animate, useMotionValue, useTransform } from "framer-motion";
import { ArrowLeft, Flame, Lock, LockOpen, MapPin, Share2, Users, X } from "lucide-react";
import { useAuth } from "../../lib/auth";
import {
  addLeaderboardAnswer,
  getLeaderboardAnswers,
  getLeaderboardQuestion,
  getLeaderboardQuestions,
  getFollowingForUser,
  getUsersByIds,
  voteLeaderboardAnswer,
} from "../../lib/firebaseHelpers";
import AuthPromptModal from "../../../components/AuthPromptModal";
import ExternalShareSheet from "../../../components/ExternalShareSheet";
import { dispatchPushEvent } from "../../lib/pushClient";
import { getShareReferral, rememberShareReferral, trackEvent } from "../../lib/analytics";
import { clearPendingAction, PENDING_ACTION_APPLIED_EVENT, savePendingAction } from "../../lib/pendingActions";
import { useLanguage } from "../../../components/LanguageProvider";
import { useClaudeUIEnabled } from "../../lib/claudeUI";
import RestaurantPlacePicker from "../../../components/RestaurantPlacePicker";
import { clearSessionPageCache } from "../../lib/sessionPageCache";

function getQuestionTone(question) {
  return question?.dishMode === "home"
    ? { main: "#E4B43F", soft: "rgba(228,180,63,0.16)", glow: "rgba(228,180,63,0.24)" }
    : { main: "#E64646", soft: "rgba(230,70,70,0.16)", glow: "rgba(230,70,70,0.25)" };
}

// The card fills the space between the header and the bottom bar, never more, so the
// answer box at its bottom is always fully visible and the answers list scrolls inside.
const LEADERBOARD_CARD_HEIGHT =
  "calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 2.35rem - 4.5rem - 3.5rem)";

function voteCount(answer) {
  return Array.isArray(answer?.votes) ? answer.votes.length : 0;
}

// Three ways to read a leaderboard, so a restaurant can't buy the ranking with
// mass sign-ups:
// - following:   votes from people you follow (anonymous votes are not counted, to
//                keep them anonymous), plus your own vote,
// - experienced: votes from people who posted a dish from that restaurant,
// - everyone:    every signed-in vote.
const RANK_MODES = ["following", "experienced", "everyone"];
const RANK_MODE_LABELS = {
  it: { following: "Chi segui", experienced: "Ci sono stati", everyone: "Tutti" },
  en: { following: "Following", experienced: "Been there", everyone: "Everyone" },
};
const RANK_MODE_HINTS = {
  it: {
    following: "Voti delle persone che segui",
    experienced: "Voti di chi ha pubblicato un piatto da quel ristorante",
    everyone: "Tutti i voti",
  },
  en: {
    following: "Votes from people you follow",
    experienced: "Votes from people who posted a dish from that restaurant",
    everyone: "All votes",
  },
};
const MIN_EXPERIENCED_VOTES_FOR_DEFAULT = 3;

function PodiumIcon({ className = "h-6 w-6" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path d="M4 11.25H8.35V20H4V11.25Z" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round" />
      <path d="M9.85 4H14.15V20H9.85V4Z" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round" />
      <path d="M15.65 8.25H20V20H15.65V8.25Z" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round" />
      <path d="M3 20H21" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
}

export default function LeaderboardQuestionPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const lang = language === "en" ? "en" : "it";
  const claudeUI = useClaudeUIEnabled();
  const questionId = params?.id;
  const [questions, setQuestions] = useState([]);
  const [activeQuestionId, setActiveQuestionId] = useState(questionId || "");
  const [answers, setAnswers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [answersLoading, setAnswersLoading] = useState(false);
  const [answerText, setAnswerText] = useState("");
  const [answerRestaurant, setAnswerRestaurant] = useState(null);
  const [anonymous, setAnonymous] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isEjecting, setIsEjecting] = useState(false);
  const [votingAnswerId, setVotingAnswerId] = useState("");
  const [voterModal, setVoterModal] = useState(null);
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [pendingVoteAnswerId, setPendingVoteAnswerId] = useState("");
  const [rankMode, setRankMode] = useState("everyone");
  const [rankModeTouched, setRankModeTouched] = useState(false);
  const [followingIds, setFollowingIds] = useState(() => new Set());
  const [experience, setExperience] = useState({ questionId: "", counts: {}, eligibleAnswers: 0 });
  const dragX = useMotionValue(0);
  const cardRotate = useTransform(dragX, [-240, 0, 240], [-14, 0, 14]);

  const question = useMemo(
    () => questions.find((item) => item.id === activeQuestionId) || null,
    [activeQuestionId, questions]
  );
  const accent = getQuestionTone(question);
  const isHomeQuestion = question?.dishMode === "home";
  const experienceCounts = experience.questionId === activeQuestionId ? experience.counts : {};
  const availableRankModes = useMemo(
    () => RANK_MODES.filter((mode) => (mode === "following" ? Boolean(user?.uid) : mode === "experienced" ? !isHomeQuestion : true)),
    [isHomeQuestion, user?.uid]
  );
  const effectiveRankMode = availableRankModes.includes(rankMode) ? rankMode : "everyone";
  const viewVoteCount = (answer) => {
    const votes = Array.isArray(answer?.votes) ? answer.votes : [];
    if (effectiveRankMode === "following") {
      return votes.filter((voterId) =>
        voterId === user?.uid || (followingIds.has(String(voterId)) && !answer?.voteAnonymous?.[voterId])
      ).length;
    }
    if (effectiveRankMode === "experienced") return Number(experienceCounts[answer?.id] || 0);
    return votes.length;
  };
  const rankedAnswers = useMemo(
    () =>
      answers
        .map((answer) => ({ ...answer, viewVotes: viewVoteCount(answer) }))
        .sort(
          (a, b) =>
            b.viewVotes - a.viewVotes ||
            voteCount(b) - voteCount(a) ||
            (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0)
        ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [answers, effectiveRankMode, followingIds, experienceCounts, user?.uid]
  );
  const totalVotes = answers.reduce((sum, answer) => sum + voteCount(answer), 0);
  const viewTotalVotes = rankedAnswers.reduce((sum, answer) => sum + answer.viewVotes, 0);
  const hot = Number(question?.recentVotes || 0) > 0;

  const loadQuestions = async () => {
    if (!questionId) return;
    setLoading(true);
    const [allQuestions, nextQuestion] = await Promise.all([
      getLeaderboardQuestions(40),
      getLeaderboardQuestion(questionId),
    ]);
    const mergedQuestions = nextQuestion && !allQuestions.some((item) => item.id === nextQuestion.id)
      ? [nextQuestion, ...allQuestions]
      : allQuestions;
    setQuestions(mergedQuestions);
    setActiveQuestionId((current) => current || questionId);
    setLoading(false);
  };

  const loadAnswers = async (targetQuestionId = activeQuestionId) => {
    if (!targetQuestionId) return;
    setAnswersLoading(true);
    let nextAnswers = await getLeaderboardAnswers(targetQuestionId);
    if (user?.uid) {
      const votedAnswers = nextAnswers.filter((answer) => Array.isArray(answer.votes) && answer.votes.includes(user.uid));
      if (votedAnswers.length > 1) {
        const timestampToMs = (value) => {
          if (!value) return 0;
          if (typeof value.toMillis === "function") return value.toMillis();
          if (typeof value.seconds === "number") return value.seconds * 1000;
          const parsed = Date.parse(value);
          return Number.isFinite(parsed) ? parsed : 0;
        };
        const keeper = votedAnswers
          .slice()
          .sort((a, b) => timestampToMs(b.voteTimestamps?.[user.uid]) - timestampToMs(a.voteTimestamps?.[user.uid]))[0];
        if (keeper?.id) {
          await voteLeaderboardAnswer(targetQuestionId, keeper.id, user.uid, { anonymous: Boolean(keeper.voteAnonymous?.[user.uid]) });
          nextAnswers = await getLeaderboardAnswers(targetQuestionId);
        }
      }
    }
    setAnswers(nextAnswers);
    setAnswersLoading(false);
  };

  useEffect(() => {
    loadQuestions();
  }, [questionId]);

  useEffect(() => {
    loadAnswers(activeQuestionId);
  }, [activeQuestionId, user?.uid]);

  // Arrivals from a shared link or a notification.
  useEffect(() => {
    if (!questionId || typeof window === "undefined") return;
    if (rememberShareReferral("leaderboard", questionId)) {
      trackEvent("public_page_viewed", { content_type: "leaderboard", content_id: questionId });
    }
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref === "push") trackEvent("leaderboard_notification_opened", { content_id: questionId });
  }, [questionId]);

  // People you follow, for the "Following" ranking.
  useEffect(() => {
    if (!user?.uid) {
      setFollowingIds(new Set());
      return undefined;
    }
    let active = true;
    getFollowingForUser(user.uid)
      .then((ids) => {
        if (active) setFollowingIds(new Set((Array.isArray(ids) ? ids : []).map((id) => String(id))));
      })
      .catch(() => {
        if (active) setFollowingIds(new Set());
      });
    return () => {
      active = false;
    };
  }, [user?.uid]);

  // Votes from people who posted a dish from each restaurant (computed server-side).
  const answersVoteSignature = answers.map((answer) => `${answer.id}:${voteCount(answer)}`).join("|");
  useEffect(() => {
    if (!activeQuestionId || isHomeQuestion || !answers.length) return undefined;
    let active = true;
    fetch(`/api/leaderboard/experience?questionId=${encodeURIComponent(activeQuestionId)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setExperience({ questionId: activeQuestionId, counts: data.counts || {}, eligibleAnswers: Number(data.eligibleAnswers || 0) });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeQuestionId, isHomeQuestion, answersVoteSignature]);

  // Default view per question, until the user picks one: your network first, then
  // people who have been there, then everyone.
  useEffect(() => {
    setRankModeTouched(false);
  }, [activeQuestionId]);
  useEffect(() => {
    if (rankModeTouched || !answers.length) return;
    const followingVotes = user?.uid
      ? answers.reduce(
          (sum, answer) =>
            sum +
            (Array.isArray(answer.votes) ? answer.votes : []).filter(
              (voterId) => followingIds.has(String(voterId)) && !answer?.voteAnonymous?.[voterId]
            ).length,
          0
        )
      : 0;
    const experiencedVotes = Object.values(experienceCounts).reduce((sum, count) => sum + Number(count || 0), 0);
    if (followingVotes > 0) setRankMode("following");
    else if (!isHomeQuestion && experiencedVotes >= MIN_EXPERIENCED_VOTES_FOR_DEFAULT) setRankMode("experienced");
    else setRankMode("everyone");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, followingIds, experience, rankModeTouched, user?.uid, isHomeQuestion]);

  // Signed in from the prompt on this page: close it. The pending vote/answer is
  // applied by <PendingActionRunner/> in the root layout, which then notifies us.
  useEffect(() => {
    if (user?.uid) setShowAuthPrompt(false);
  }, [user?.uid]);
  useEffect(() => {
    const onApplied = (event) => {
      setPendingVoteAnswerId("");
      if (event?.detail?.type === "leaderboard_answer") {
        setAnswerText("");
        setAnswerRestaurant(null);
      }
      const targetQuestionId = event?.detail?.questionId;
      if (targetQuestionId) {
        if (targetQuestionId !== activeQuestionId) setActiveQuestionId(targetQuestionId);
        else loadAnswers(targetQuestionId);
      }
    };
    window.addEventListener(PENDING_ACTION_APPLIED_EVENT, onApplied);
    return () => window.removeEventListener(PENDING_ACTION_APPLIED_EVENT, onApplied);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeQuestionId]);

  const goToQuestion = (direction) => {
    if (!questions.length) return;
    const index = questions.findIndex((item) => item.id === questionId);
    const activeIndex = questions.findIndex((item) => item.id === activeQuestionId);
    const safeIndex = activeIndex >= 0 ? activeIndex : index >= 0 ? index : 0;
    const nextIndex = (safeIndex + direction + questions.length) % questions.length;
    const nextQuestion = questions[nextIndex];
    if (nextQuestion?.id && nextQuestion.id !== activeQuestionId) {
      setActiveQuestionId(nextQuestion.id);
    }
  };

  const askToSignIn = () => {
    const referral = getShareReferral();
    trackEvent("auth_started_from_leaderboard", {
      content_id: activeQuestionId,
      from_share: Boolean(referral),
    });
    if (referral) trackEvent("auth_started_from_share", { content_type: referral.contentType, content_id: referral.contentId });
    setShowAuthPrompt(true);
  };

  const submitAnswer = async () => {
    const finalText = answerRestaurant?.name || answerText.trim();
    if (!user?.uid) {
      if (!finalText) return;
      // Kept until sign-in, then added for them (see app/lib/pendingActions.js).
      savePendingAction({
        type: "leaderboard_answer",
        questionId: activeQuestionId,
        text: finalText,
        anonymous,
        restaurant: question?.dishMode === "home" ? null : answerRestaurant,
      });
      askToSignIn();
      return;
    }
    if (!finalText || submitting) return;
    setSubmitting(true);
    const ok = await addLeaderboardAnswer(activeQuestionId, user, { text: finalText, anonymous, restaurant: question?.dishMode === "home" ? null : answerRestaurant });
    if (ok) {
      dispatchPushEvent("leaderboard_answer", { questionId: activeQuestionId, answerId: ok }).catch(() => {});
      setAnswerText("");
      setAnswerRestaurant(null);
      clearSessionPageCache("explore:");
      clearSessionPageCache("profile:");
      await loadAnswers(activeQuestionId);
    }
    setSubmitting(false);
  };

  const vote = async (answer) => {
    if (!user?.uid) {
      if (!answer?.id) return;
      // Show the choice right away, then ask to sign in. The vote is only written
      // after sign-in, from the same account (see app/lib/pendingActions.js).
      setPendingVoteAnswerId(answer.id);
      savePendingAction({ type: "leaderboard_vote", questionId: activeQuestionId, answerId: answer.id, anonymous });
      trackEvent("leaderboard_vote_intent", { content_id: activeQuestionId });
      askToSignIn();
      return;
    }
    if (!answer?.id || votingAnswerId) return;
    const alreadyVoted = Array.isArray(answer.votes) && answer.votes.includes(user.uid);
    setVotingAnswerId(answer.id);
    setAnswers((prev) =>
      prev.map((item) => {
        const votes = Array.isArray(item.votes) ? item.votes.filter((id) => id !== user.uid) : [];
        return item.id === answer.id && !alreadyVoted ? { ...item, votes: [...votes, user.uid] } : { ...item, votes };
      })
    );
    const ok = await voteLeaderboardAnswer(activeQuestionId, answer.id, user.uid, { anonymous, toggle: true });
    if (ok && !alreadyVoted) {
      dispatchPushEvent("leaderboard_vote", { questionId: activeQuestionId, answerId: answer.id }).catch(() => {});
    }
    if (ok) {
      await loadAnswers(activeQuestionId);
    } else {
      await loadAnswers(activeQuestionId);
    }
    setVotingAnswerId("");
  };

  const openVoters = async (answer) => {
    const voteIds = Array.isArray(answer?.votes) ? answer.votes.filter(Boolean) : [];
    if (!voteIds.length) {
      setVoterModal({ title: answer?.text || "", author: answer?.anonymous ? "Anonimo" : answer?.userName || "User", voters: [] });
      return;
    }
    const users = await getUsersByIds(voteIds);
    const usersById = new Map(users.map((item) => [item.id, item]));
    setVoterModal({
      title: answer?.text || "",
      author: answer?.anonymous ? "Anonimo" : answer?.userName || "User",
      voters: voteIds.map((id) => {
        const isAnonymous = Boolean(answer?.voteAnonymous?.[id]);
        const voter = usersById.get(id);
        return {
          id,
          name: isAnonymous ? "Anonimo" : voter?.displayName || voter?.name || "User",
          anonymous: isAnonymous,
        };
      }),
    });
  };

  const stopCardDrag = (event) => {
    event.stopPropagation();
  };

  const handleQuestionDragEnd = async (_event, info) => {
    if (isEjecting) return;
    const offsetX = info?.offset?.x || 0;
    if (Math.abs(offsetX) < 70) {
      animate(dragX, 0, {
        type: "spring",
        stiffness: 420,
        damping: 34,
        mass: 0.55,
      });
      return;
    }
    const direction = offsetX > 0 ? -1 : 1;
    const targetX = (offsetX > 0 ? 1 : -1) * (typeof window !== "undefined" ? window.innerWidth * 1.2 : 700);
    setIsEjecting(true);
    try {
      await animate(dragX, targetX, {
        type: "spring",
        stiffness: 280,
        damping: 28,
        mass: 0.6,
      }).finished;
    } catch {}
    dragX.set(0);
    setIsEjecting(false);
    goToQuestion(direction);
  };

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[#050505] px-5 pt-[max(env(safe-area-inset-top),1rem)] text-white">
        <div className="pt-20 text-center text-white/50">Loading leaderboard...</div>
      </div>
    );
  }

  if (!question) {
    return (
      <div className="min-h-[100dvh] bg-[#050505] px-5 pt-[max(env(safe-area-inset-top),1rem)] text-white">
        <button type="button" onClick={() => router.back()} className="mt-8 flex h-12 w-12 items-center justify-center rounded-[1rem] bg-white/8">
          <ArrowLeft />
        </button>
        <div className="pt-20 text-center text-white/60">Leaderboard not found.</div>
      </div>
    );
  }

  const sparseView = effectiveRankMode !== "everyone" && viewTotalVotes > 0 && viewTotalVotes < MIN_EXPERIENCED_VOTES_FOR_DEFAULT;
  const rankModeSwitcher = availableRankModes.length > 1 ? (
    <div
      data-no-question-swipe="true"
      onPointerDownCapture={stopCardDrag}
      onTouchStartCapture={stopCardDrag}
      style={{ marginTop: 14, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}
    >
      <div style={{ display: "inline-flex", gap: 4, padding: 4, borderRadius: 999, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)" }}>
        {availableRankModes.map((mode) => {
          const selected = mode === effectiveRankMode;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => {
                setRankMode(mode);
                setRankModeTouched(true);
                trackEvent("leaderboard_view_changed", { content_id: question.id, view: mode });
              }}
              className="no-accent-border"
              style={{
                height: 30,
                padding: "0 12px",
                borderRadius: 999,
                border: 0,
                fontSize: 12.5,
                fontWeight: 750,
                background: selected ? accent.main : "transparent",
                color: selected ? "#050505" : "rgba(245,245,247,0.7)",
              }}
            >
              {RANK_MODE_LABELS[lang][mode]}
            </button>
          );
        })}
      </div>
      <div style={{ fontSize: 11.5, color: "rgba(245,245,247,0.45)", textAlign: "center" }}>
        {RANK_MODE_HINTS[lang][effectiveRankMode]}
        {effectiveRankMode !== "everyone" && viewTotalVotes === 0
          ? lang === "it" ? " · ancora nessuno" : " · none yet"
          : sparseView
            ? lang === "it" ? ` · solo ${viewTotalVotes} ${viewTotalVotes === 1 ? "voto" : "voti"}` : ` · only ${viewTotalVotes} ${viewTotalVotes === 1 ? "vote" : "votes"}`
            : ""}
      </div>
    </div>
  ) : null;

  return (
    <div className="min-h-[100dvh] bg-[#050505] text-white">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-none flex-col px-3 pb-8 pt-[calc(env(safe-area-inset-top)+2.35rem)]">
        <div className="flex items-center justify-between py-3">
          <button type="button" onClick={() => router.back()} aria-label="Back" className={claudeUI ? "no-accent-border flex items-center justify-center" : "flex h-12 w-12 items-center justify-center rounded-[1rem] bg-white/8"} style={claudeUI ? { width: 44, height: 44, borderRadius: 999, border: "1px solid rgba(255,255,255,0.12)", background: "rgba(10,10,11,0.5)", color: "#f5f5f7" } : undefined}>
            <ArrowLeft size={claudeUI ? 19 : 24} />
          </button>
          {claudeUI ? (
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.14em", color: accent.main, textTransform: "uppercase" }}>Leaderboard</div>
          ) : (
            <div className="flex items-center gap-2 text-lg font-black">
              Leaderboard
              <PodiumIcon className="h-6 w-6 text-[#D7B443]" />
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setShareOpen(true);
              trackEvent("share_sheet_opened", { content_type: "leaderboard", content_id: question.id });
            }}
            aria-label={lang === "it" ? "Condividi" : "Share"}
            className={claudeUI ? "no-accent-border flex items-center justify-center" : "flex h-12 w-12 items-center justify-center rounded-[1rem] bg-white/8"}
            style={claudeUI ? { width: 44, height: 44, borderRadius: 999, border: "1px solid rgba(255,255,255,0.12)", background: "rgba(10,10,11,0.5)", color: "#f5f5f7" } : undefined}
          >
            <Share2 size={claudeUI ? 18 : 22} />
          </button>
        </div>

        <div className="relative mt-0 flex flex-1 flex-col items-center touch-pan-y select-none">
          <motion.div
            key={question.id}
            drag={questions.length > 1 && !isEjecting ? "x" : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.9}
            onDragEnd={handleQuestionDragEnd}
            initial={{ opacity: 1, scale: 1 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: "spring", stiffness: 360, damping: 32 }}
            className={claudeUI ? "no-accent-border flex w-full max-w-[calc(100vw-1.5rem)] cursor-grab flex-col p-4 active:cursor-grabbing" : "flex w-full max-w-[calc(100vw-1.5rem)] cursor-grab flex-col rounded-[1.7rem] border-2 bg-[#101010] p-4 active:cursor-grabbing"}
            style={claudeUI
              ? { x: dragX, rotate: cardRotate, height: LEADERBOARD_CARD_HEIGHT, borderRadius: 30, background: `radial-gradient(90% 45% at 50% 0%, ${accent.glow}, transparent 70%), #0e0e10`, border: "1px solid rgba(255,255,255,0.08)" }
              : { x: dragX, rotate: cardRotate, height: LEADERBOARD_CARD_HEIGHT, borderColor: accent.main, boxShadow: `0 16px 42px rgba(0,0,0,0.36), 0 0 18px ${accent.glow}` }}
          >
            <div className="-mx-1 mb-3 min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y px-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {claudeUI ? (
              <div style={{ textAlign: "center", marginBottom: 16, padding: "6px 4px 0 4px" }}>
                <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: accent.main }}>
                  {hot ? <Flame size={14} fill="currentColor" /> : null}
                  {question.label || "IN TREND"}
                </div>
                <h1 style={{ margin: "8px 0 0 0", fontSize: 28, lineHeight: 1.05, fontWeight: 800, letterSpacing: "-0.04em" }}>{question.title}</h1>
                <div style={{ marginTop: 8, fontSize: 14, color: "rgba(245,245,247,0.6)" }}>{Math.max(0, totalVotes)} voti · {rankedAnswers.length} risposte</div>
                {rankModeSwitcher}
                {rankedAnswers.length ? (
                  <div style={{ marginTop: 18, display: "flex", alignItems: "flex-end", justifyContent: "center", gap: 8 }}>
                    {[1, 0, 2].map((rank) => {
                      const answer = rankedAnswers[rank];
                      if (!answer) return <div key={`podium-${rank}`} style={{ width: 96 }} />;
                      const tone = [
                        { h: 104, from: "#5a4313", to: "#241b08", line: "rgba(255,204,77,0.45)", num: "#ffcc4d", glow: "0 0 36px rgba(255,204,77,0.22)" },
                        { h: 74, from: "#3a3d44", to: "#1c1d21", line: "rgba(220,225,232,0.25)", num: "#dde2ea", glow: "none" },
                        { h: 58, from: "#4a2c1b", to: "#1f140d", line: "rgba(217,149,102,0.35)", num: "#e0a37a", glow: "none" },
                      ][rank];
                      return (
                        <div key={`podium-${rank}`} style={{ width: rank === 0 ? 112 : 96, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                          <span style={{ fontSize: rank === 0 ? 14 : 12.5, fontWeight: rank === 0 ? 800 : 700, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{answer.text}</span>
                          <div style={{ width: "100%", height: tone.h, borderRadius: "18px 18px 8px 8px", background: `linear-gradient(180deg, ${tone.from}, ${tone.to})`, border: `1px solid ${tone.line}`, boxShadow: tone.glow, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                            <span style={{ fontSize: rank === 0 ? 30 : 22, fontWeight: 800, color: tone.num }}>{rank + 1}</span>
                            <span style={{ fontSize: 11.5, color: "rgba(255,255,255,0.6)" }}>{answer.viewVotes} voti</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            ) : (
            <div className="mb-3">
              <div className="mb-2 inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.08em]" style={{ color: accent.main }}>
                {hot ? <Flame size={18} fill="currentColor" /> : null}
                {question.label || "IN TREND"}
              </div>
              <h1 className="max-w-[94%] text-[1.95rem] font-black leading-[1.06] tracking-[-0.04em]">{question.title}</h1>
              <div className="mt-3 text-sm font-semibold text-white/42">
                {Math.max(0, totalVotes)} voti · {rankedAnswers.length} risposte
              </div>
              {rankModeSwitcher}
            </div>
            )}

            <div className={`space-y-2 pb-1 transition-opacity ${answersLoading ? "opacity-55" : "opacity-100"}`}>
              {rankedAnswers.map((answer, index) => {
                const alreadyVoted = (user?.uid && Array.isArray(answer.votes) && answer.votes.includes(user.uid)) || (!user?.uid && pendingVoteAnswerId === answer.id);
                return (
                  <div
                    key={answer.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openVoters(answer)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") openVoters(answer);
                    }}
                    data-no-question-swipe="true"
                    onPointerDownCapture={stopCardDrag}
                    onTouchStartCapture={stopCardDrag}
                    className={`cv-lb-row ${index < 3 ? `cv-lb-row--top cv-lb-row--${index + 1}` : ""} flex w-full items-center gap-3 rounded-[1.1rem] border p-3 text-left shadow-[0_10px_24px_rgba(0,0,0,0.16)] transition active:scale-[0.99] ${
                      alreadyVoted ? "bg-[#241515]" : "bg-[#171717]"
                    }`}
                    style={{
                      borderColor: alreadyVoted ? accent.main : "rgba(255,255,255,0.08)",
                      boxShadow: alreadyVoted ? `inset 0 0 0 1px ${accent.main}, 0 10px 24px rgba(0,0,0,0.16)` : "0 10px 24px rgba(0,0,0,0.16)",
                    }}
                  >
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        vote(answer);
                      }}
                      disabled={Boolean(votingAnswerId)}
                      className="cv-lb-vote shrink-0 rounded-full px-3 py-2 text-xs font-black transition active:scale-[0.97]"
                      style={{
                        background: alreadyVoted ? accent.main : accent.soft,
                        color: alreadyVoted ? "#050505" : accent.main,
                      }}
                    >
                      {alreadyVoted ? t("Voted") : t("Vote")}
                    </button>
                    <div className="cv-lb-rank w-7 shrink-0 text-center text-[1.2rem] font-black" style={{ color: index < 3 ? accent.main : "rgba(255,255,255,0.55)" }}>
                      {index + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      {answer.restaurant?.placeId ? (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            router.push(`/map?placeId=${encodeURIComponent(answer.restaurant.placeId)}`);
                          }}
                          className="inline-flex max-w-full items-center gap-1 truncate text-left text-[0.95rem] font-black underline-offset-2 hover:underline"
                        >
                          <MapPin size={14} className="shrink-0" style={{ color: accent.main }} />
                          <span className="truncate">{answer.text}</span>
                        </button>
                      ) : (
                        <div className="truncate text-[0.95rem] font-black">{answer.text}</div>
                      )}
                      <div className="mt-1 truncate text-xs text-white/45">
                        {answer.anonymous ? "Anonimo" : answer.userName || "User"}
                      </div>
                    </div>
                    <div className="flex items-center justify-center text-white/45">
                      <Users size={17} />
                    </div>
                    <div className="flex items-center gap-1 text-sm font-black" style={{ color: accent.main }}>
                      <Flame size={16} />
                      {answer.viewVotes}
                    </div>
                    {alreadyVoted ? <span className="sr-only">Voted</span> : null}
                  </div>
                );
              })}
            </div>

            </div>

            <div
              className="shrink-0 rounded-[1.25rem] border border-white/10 bg-[#0B0B0B] p-3"
              onPointerDownCapture={stopCardDrag}
              onTouchStartCapture={stopCardDrag}
            >
              <div className="mb-2 text-base font-black">Aggiungi la tua risposta</div>
              {question?.dishMode === "home" ? (
                <input
                  data-no-question-swipe="true"
                  value={answerText}
                  onChange={(event) => setAnswerText(event.target.value)}
                  placeholder="Scrivi la tua risposta"
                  className="mb-2 w-full rounded-[1rem] border border-white/12 bg-[#050505] px-4 py-3 text-[16px] text-white placeholder:text-white/28 focus:outline-none focus:ring-2 focus:ring-white/10"
                />
              ) : (
                <>
                  <div className="leaderboard-restaurant-picker mb-2">
                    <RestaurantPlacePicker
                      value={answerRestaurant}
                      onChange={(restaurant) => {
                        setAnswerRestaurant(restaurant);
                        if (restaurant?.name) setAnswerText(restaurant.name);
                      }}
                      onQueryChange={(text) => {
                        setAnswerText(text);
                        if (answerRestaurant && text.trim() !== answerRestaurant.name) setAnswerRestaurant(null);
                      }}
                      label=""
                      placeholder="Cerca un ristorante o scrivi la tua risposta"
                      accent="restaurant"
                    />
                  </div>
                </>
              )}
              <button
                type="button"
                onClick={submitAnswer}
                disabled={submitting || !(answerRestaurant?.name || answerText.trim())}
                data-no-question-swipe="true"
                className="w-full rounded-[1rem] px-5 py-3 text-sm font-black text-white disabled:opacity-45"
                style={{ background: accent.main }}
              >
                {submitting ? "Invio..." : "Aggiungi e vota"}
              </button>
              <button
                type="button"
                onClick={() => setAnonymous((value) => !value)}
                data-no-question-swipe="true"
                className="mt-3 flex w-full items-center justify-center gap-2 text-sm font-bold text-white/34"
              >
                {anonymous ? <Lock size={16} /> : <LockOpen size={16} />}
                {anonymous ? "Il tuo voto è anonimo" : "Risposta visibile sul profilo"}
              </button>
            </div>
          </motion.div>
          {questions.length > 1 ? (
            <div className="mt-4 text-center text-xs font-semibold text-white/28">
              {t("Swipe between leaderboard questions")}
            </div>
          ) : null}
        </div>
      </div>
      {voterModal ? (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/55 px-4 pb-6" onClick={() => setVoterModal(null)}>
          <div className="w-full max-w-sm rounded-[1.5rem] border border-white/10 bg-[#111111] p-4 text-white shadow-[0_20px_70px_rgba(0,0,0,0.45)]" onClick={(event) => event.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-base font-black">{t("Answer")}</div>
                <div className="mt-0.5 text-xs font-semibold text-white/45">{voterModal.author}</div>
              </div>
              <button type="button" onClick={() => setVoterModal(null)} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/8">
                <X size={17} />
              </button>
            </div>
            <div className="mb-4 rounded-[1.1rem] border border-white/8 bg-white/[0.04] p-3 text-[1rem] font-black leading-snug">
              {voterModal.title}
            </div>
            <div className="mb-2 flex items-center gap-2 text-xs font-black uppercase tracking-[0.12em] text-white/45">
              <Users size={14} />
              {t("Votes")}
            </div>
            <div className="max-h-64 overflow-y-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {voterModal.voters.length ? (
                voterModal.voters.map((voter) => (
                  <div key={voter.id} className="flex items-center justify-between border-t border-white/8 py-3 text-sm font-semibold">
                    <span>{voter.name}</span>
                    {voter.anonymous ? <Lock size={14} className="text-white/35" /> : null}
                  </div>
                ))
              ) : (
                <div className="py-6 text-center text-sm text-white/45">{t("No votes yet")}</div>
              )}
            </div>
          </div>
        </div>
      ) : null}
      <AuthPromptModal
        open={showAuthPrompt}
        title={lang === "it" ? "Accedi per votare" : "Sign in to vote"}
        onClose={() => {
          setShowAuthPrompt(false);
          setPendingVoteAnswerId("");
          clearPendingAction();
        }}
      />
      <ExternalShareSheet
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        kind="leaderboard"
        id={question.id}
        data={question}
        title={question.title}
        subtitle={lang === "it" ? "Chi riceve il link vede la classifica e può votare dopo essersi iscritto." : "People who get the link see the ranking and can vote after signing up."}
        language={lang}
        accent={accent.main}
      />
    </div>
  );
}

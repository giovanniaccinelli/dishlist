"use client";

import { addLeaderboardAnswer, getLeaderboardAnswers, getLeaderboardQuestion, voteLeaderboardAnswer } from "./firebaseHelpers";
import { dispatchPushEvent } from "./pushClient";
import { clearShareReferral, getShareReferral, trackEvent } from "./analytics";
import { clearSessionPageCache } from "./sessionPageCache";

// A logged-out visitor who taps "Vote" or "Add answer" on a leaderboard is asked to
// sign in. What they wanted to do is kept here and applied once, right after sign-in.
// Voting still always requires an account: nothing is written before sign-in.

const KEY = "dishlist:pending-action";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const PENDING_ACTION_APPLIED_EVENT = "dishlist:pending-action-applied";

export function savePendingAction(action) {
  if (typeof window === "undefined" || !action?.type) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...action, savedAt: Date.now() }));
  } catch {}
}

export function readPendingAction() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const action = JSON.parse(raw);
    if (!action?.type || Date.now() - Number(action.savedAt || 0) > MAX_AGE_MS) {
      window.localStorage.removeItem(KEY);
      return null;
    }
    return action;
  } catch {
    return null;
  }
}

export function clearPendingAction() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {}
}

let applying = false;

// Returns { applied, action } . The action is removed from storage *before* it is
// written, so retries, re-renders or a second tab can never apply it twice.
export async function applyPendingAction(user) {
  if (!user?.uid || applying) return { applied: false };
  const action = readPendingAction();
  if (!action) return { applied: false };
  applying = true;
  clearPendingAction();
  try {
    const questionId = String(action.questionId || "");
    const question = questionId ? await getLeaderboardQuestion(questionId) : null;
    if (!question || question.active === false) return { applied: false, action };

    let applied = false;
    if (action.type === "leaderboard_vote") {
      const answers = await getLeaderboardAnswers(questionId);
      const target = answers.find((answer) => answer.id === action.answerId);
      if (target) {
        // No toggle: voting an answer you already voted keeps the vote (idempotent).
        applied = await voteLeaderboardAnswer(questionId, target.id, user.uid, { anonymous: Boolean(action.anonymous) });
        if (applied) {
          dispatchPushEvent("leaderboard_vote", { questionId, answerId: target.id }).catch(() => {});
          trackEvent("pending_vote_applied", { content_id: questionId });
        }
      }
    } else if (action.type === "leaderboard_answer") {
      const text = String(action.text || "").trim();
      if (text) {
        const answerId = await addLeaderboardAnswer(questionId, user, {
          text,
          anonymous: Boolean(action.anonymous),
          restaurant: question.dishMode === "home" ? null : action.restaurant || null,
        });
        applied = Boolean(answerId);
        if (answerId) {
          dispatchPushEvent("leaderboard_answer", { questionId, answerId }).catch(() => {});
          trackEvent("pending_answer_applied", { content_id: questionId });
        }
      }
    }

    if (applied) {
      clearSessionPageCache("explore:");
      clearSessionPageCache("profile:");
      const referral = getShareReferral();
      if (referral) {
        trackEvent("auth_completed_from_share", { content_type: referral.contentType, content_id: referral.contentId });
        clearShareReferral();
      }
    }
    return { applied, action };
  } catch (error) {
    console.error("Failed to apply pending action:", error);
    return { applied: false, action };
  } finally {
    applying = false;
  }
}

"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "../app/lib/auth";
import { applyPendingAction, PENDING_ACTION_APPLIED_EVENT, readPendingAction } from "../app/lib/pendingActions";

// Mounted once in the root layout. As soon as someone is signed in, it applies the
// vote/answer they tried to make while logged out, then brings them back to that
// leaderboard (sign-in with a redirect can land them elsewhere, e.g. the home page).
export default function PendingActionRunner() {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!user?.uid) return;
    if (!readPendingAction()) return;
    let cancelled = false;
    applyPendingAction(user).then((result) => {
      if (cancelled || !result?.action) return;
      const questionId = result.action.questionId;
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(PENDING_ACTION_APPLIED_EVENT, { detail: { ...result.action, applied: result.applied } }));
      }
      const target = questionId ? `/leaderboard/${encodeURIComponent(questionId)}` : "";
      if (target && result.applied && pathname !== target) router.push(target);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  return null;
}

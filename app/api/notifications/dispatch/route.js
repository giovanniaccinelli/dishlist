import { NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "../../_lib/firebaseAdmin";
import { sendApnsBadgeReset, sendApnsNotifications } from "../../_lib/apns";

async function verifyRequest(request) {
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) throw new Error("Missing auth token.");
  const decoded = await getAdminAuth().verifyIdToken(token);
  return decoded;
}

function uniqueNonEmpty(values = []) {
  return Array.from(
    new Set(
      values
        .map((value) => String(value || "").trim())
        .filter(Boolean)
    )
  );
}

function getUserIdCandidates(routeId, userDoc) {
  const data = userDoc?.data?.() || userDoc || {};
  const rawAppleSub = String(data.appleSub || "").trim();
  const routeValue = String(routeId || "").trim();
  const routeAppleSub = routeValue.startsWith("apple:") ? routeValue.slice(6) : "";
  return uniqueNonEmpty([
    userDoc?.id,
    routeValue,
    data.uid,
    data.userId,
    data.appleUserId,
    data.authUid,
    rawAppleSub,
    rawAppleSub ? `apple:${rawAppleSub}` : "",
    routeAppleSub,
  ]);
}

async function resolveUserIdsForPush(userIds = []) {
  const db = getAdminDb();
  const uniqueIds = uniqueNonEmpty(userIds);
  if (!uniqueIds.length) return [];
  const usersSnapshot = await db.collection("users").get();
  const resolvedIds = new Set();

  uniqueIds.forEach((userId) => resolvedIds.add(userId));

  usersSnapshot.docs.forEach((userDoc) => {
    const candidates = getUserIdCandidates(null, userDoc);
    if (uniqueIds.some((userId) => candidates.includes(String(userId || "").trim()))) {
      candidates.forEach((candidateId) => resolvedIds.add(candidateId));
    }
  });

  const resolved = Array.from(resolvedIds);
  console.log("Resolved push user ids", {
    requestedUserIds: uniqueIds,
    resolvedUserIds: resolved,
  });
  return resolved;
}

async function getEnabledTokensForUserIds(userIds = []) {
  const db = getAdminDb();
  const uniqueIds = await resolveUserIdsForPush(userIds);
  const records = await Promise.all(
    uniqueIds.map(async (userId) => {
      const userRef = db.collection("users").doc(userId);
      const [userSnap, tokenSnap] = await Promise.all([
        userRef.get(),
        userRef.collection("pushTokens").get(),
      ]);
      return { userId, userData: userSnap.data() || {}, tokenSnap };
    })
  );
  const tokens = records.flatMap(({ userData, tokenSnap }) => {
    const subcollectionTokens = tokenSnap.docs
      .map((doc) => doc.data() || {})
      .filter((item) => item.enabled !== false && typeof item.token === "string" && item.token.trim())
      .map((item) => item.token.trim());
    const flatTokens = Object.values(userData.pushTokensFlat || {})
      .filter((item) => item?.enabled !== false && typeof item?.token === "string" && item.token.trim())
      .map((item) => item.token.trim());
    return [...subcollectionTokens, ...flatTokens];
  });
  const uniqueTokens = Array.from(new Set(tokens));
  console.log("Push token lookup", {
    requestedUserIds: uniqueIds,
    tokenCount: uniqueTokens.length,
  });
  return uniqueTokens;
}

async function recordPushDispatchDebug(userIds = [], debug = {}) {
  const db = getAdminDb();
  const uniqueIds = await resolveUserIdsForPush(userIds);
  await Promise.all(
    uniqueIds.map((userId) =>
      db
        .collection("users")
        .doc(userId)
        .set(
          {
            pushDispatchDebug: {
              ...debug,
              checkedAt: new Date(),
            },
          },
          { merge: true }
        )
        .catch((error) => {
          console.warn("Failed to write push dispatch debug:", userId, error);
        })
    )
  );
}

async function dispatchDishPosted({ decoded, ownerId, dishId, dishName = "" }) {
  if (decoded.uid !== ownerId) throw new Error("Not allowed to dispatch this dish notification.");
  const db = getAdminDb();
  const ownerSnap = await db.collection("users").doc(ownerId).get();
  const ownerData = ownerSnap.data() || {};
  const followers = Array.isArray(ownerData.followers) ? ownerData.followers : [];
  console.log("Dispatching dish_posted", {
    ownerId,
    followerCount: followers.length,
    dishId,
  });
  const tokens = await getEnabledTokensForUserIds(followers);
  const result = await sendApnsNotifications(tokens, {
    title: `${ownerData.displayName || "Someone"} posted a dish`,
    body: dishName || "Open DishList to see it",
    url: `/dish/${dishId}?source=public&mode=single`,
  });
  await recordPushDispatchDebug(followers, { type: "dish_posted", ownerId, dishId, tokenCount: tokens.length, result });
  return result;
}

async function dispatchStoryPosted({ decoded, ownerId, storyName = "" }) {
  if (decoded.uid !== ownerId) throw new Error("Not allowed to dispatch this story notification.");
  const db = getAdminDb();
  const ownerSnap = await db.collection("users").doc(ownerId).get();
  const ownerData = ownerSnap.data() || {};
  const followers = Array.isArray(ownerData.followers) ? ownerData.followers : [];
  console.log("Dispatching story_posted", {
    ownerId,
    followerCount: followers.length,
  });
  const tokens = await getEnabledTokensForUserIds(followers);
  const result = await sendApnsNotifications(tokens, {
    title: `${ownerData.displayName || "Someone"} added a story`,
    body: storyName || "See what they posted",
    url: `/profile/${encodeURIComponent(ownerId)}`,
  });
  await recordPushDispatchDebug(followers, { type: "story_posted", ownerId, tokenCount: tokens.length, result });
  return result;
}

async function dispatchDirectMessage({ decoded, conversationId, senderId, text = "", type = "text" }) {
  if (decoded.uid !== senderId) throw new Error("Not allowed to dispatch this message notification.");
  const db = getAdminDb();
  const convoSnap = await db.collection("conversations").doc(conversationId).get();
  const convoData = convoSnap.data() || {};
  const recipients = Array.isArray(convoData.participants)
    ? convoData.participants.filter((id) => id && id !== senderId)
    : [];
  console.log("Dispatching direct_message", {
    conversationId,
    senderId,
    recipientCount: recipients.length,
    type,
  });
  if (!recipients.length) return { sent: 0, failed: 0, skipped: 0 };

  const senderSnap = await db.collection("users").doc(senderId).get();
  const senderData = senderSnap.data() || {};
  const tokens = await getEnabledTokensForUserIds(recipients);
  const result = await sendApnsNotifications(tokens, {
    title: senderData.displayName || "New message",
    body: type === "dish" ? "Shared a dish with you" : text || "Sent you a message on DishList",
    url: `/directs/${conversationId}`,
  });
  await recordPushDispatchDebug(recipients, { type: "direct_message", conversationId, senderId, tokenCount: tokens.length, result });
  return result;
}

async function dispatchCommentPosted({
  decoded,
  actorId,
  recipientIds = [],
  dishId = "",
  storyOwnerId = "",
  dishName = "",
  commentText = "",
  isStoryComment = false,
}) {
  if (decoded.uid !== actorId) throw new Error("Not allowed to dispatch this comment notification.");
  const db = getAdminDb();
  const actorSnap = await db.collection("users").doc(actorId).get();
  const actorData = actorSnap.data() || {};
  const tokens = await getEnabledTokensForUserIds(
    recipientIds.filter((id) => id && id !== actorId)
  );
  console.log("Dispatching comment_posted", {
    actorId,
    recipientCount: recipientIds.filter((id) => id && id !== actorId).length,
    tokenCount: tokens.length,
    dishId,
    isStoryComment,
  });
  if (!tokens.length) return { sent: 0, failed: 0, skipped: 0 };
  const result = await sendApnsNotifications(tokens, {
    title: `${actorData.displayName || "Someone"} commented`,
    body: commentText || (isStoryComment ? "Commented on a story" : dishName || "Commented on a dish"),
    url:
      isStoryComment && storyOwnerId
        ? `/profile/${encodeURIComponent(storyOwnerId)}`
        : `/dish/${dishId}?source=public&mode=single`,
  });
  await recordPushDispatchDebug(recipientIds, { type: "comment_posted", actorId, dishId, isStoryComment, tokenCount: tokens.length, result });
  return result;
}

async function dispatchDishReaction({ decoded, actorId, dishId = "", reaction = "save" }) {
  if (decoded.uid !== actorId) throw new Error("Not allowed to dispatch this dish reaction notification.");
  if (!dishId) throw new Error("Missing dish id.");
  const db = getAdminDb();
  const [actorSnap, dishSnap] = await Promise.all([
    db.collection("users").doc(actorId).get(),
    db.collection("dishes").doc(dishId).get(),
  ]);
  if (!dishSnap.exists) return { sent: 0, failed: 0, skipped: 0 };
  const actorData = actorSnap.data() || {};
  const dishData = dishSnap.data() || {};
  const ownerId = String(dishData.owner || dishData.ownerId || dishData.userId || dishData.uploadedBy || dishData.createdBy || "").trim();
  if (!ownerId || ownerId === actorId) return { sent: 0, failed: 0, skipped: 0 };
  const tokens = await getEnabledTokensForUserIds([ownerId]);
  console.log("Dispatching dish reaction", {
    reaction,
    actorId,
    ownerId,
    dishId,
    tokenCount: tokens.length,
  });
  if (!tokens.length) return { sent: 0, failed: 0, skipped: 0 };
  const isLike = reaction === "like";
  const result = await sendApnsNotifications(tokens, {
    title: `${actorData.displayName || "Someone"} ${isLike ? "liked" : "saved"} your dish`,
    body: dishData.name || "Open DishList to see it",
    url: `/dish/${dishId}?source=uploaded&mode=single`,
  });
  await recordPushDispatchDebug([ownerId], { type: isLike ? "dish_liked" : "dish_saved", actorId, dishId, tokenCount: tokens.length, result });
  return result;
}

const NO_PUSH = { sent: 0, failed: 0, skipped: 0 };
const VOTE_PUSH_COOLDOWN_MS = 6 * 60 * 60 * 1000; // at most one "votes on your answer" push per answer every 6h

function timestampMs(value) {
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.seconds === "number") return value.seconds * 1000;
  if (value instanceof Date) return value.getTime();
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function answerVotes(answer) {
  return Array.isArray(answer?.votes) ? answer.votes : [];
}

function rankAnswers(answers = []) {
  return answers
    .slice()
    .sort((a, b) => answerVotes(b).length - answerVotes(a).length || timestampMs(a.createdAt) - timestampMs(b.createdAt));
}

function shortText(value, max = 60) {
  const text = String(value || "").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

// Called by the voter's app after a vote is written. The server re-reads Firestore and
// only notifies if the vote really exists, so a client can't fake notifications.
// 1) "X voted your answer"  -> answer author, grouped: one push per answer per 6h.
// 2) "Your answer lost 1st place" -> author of the previous leader, only when 1st place changes hands.
async function dispatchLeaderboardVote({ decoded, questionId = "", answerId = "" }) {
  if (!questionId || !answerId) throw new Error("Missing leaderboard ids.");
  const db = getAdminDb();
  const questionRef = db.collection("leaderboardQuestions").doc(String(questionId));
  const [questionSnap, answersSnap] = await Promise.all([questionRef.get(), questionRef.collection("answers").get()]);
  if (!questionSnap.exists) return NO_PUSH;
  const question = questionSnap.data() || {};
  const answers = answersSnap.docs.map((doc) => ({ id: doc.id, ref: doc.ref, ...doc.data() }));
  const voted = answers.find((answer) => answer.id === answerId);
  if (!voted || !answerVotes(voted).includes(decoded.uid)) throw new Error("Vote not found.");

  const url = `/leaderboard/${encodeURIComponent(questionId)}?ref=push`;
  const results = [];

  const authorId = String(voted.userId || "").trim();
  if (authorId && authorId !== decoded.uid && Date.now() - timestampMs(voted.lastVotePushAt) > VOTE_PUSH_COOLDOWN_MS) {
    await voted.ref.set({ lastVotePushAt: new Date() }, { merge: true });
    const voteIsAnonymous = Boolean(voted.voteAnonymous?.[decoded.uid]);
    const actorSnap = voteIsAnonymous ? null : await db.collection("users").doc(decoded.uid).get();
    const actorName = actorSnap?.data()?.displayName || "Someone";
    const total = answerVotes(voted).length;
    const tokens = await getEnabledTokensForUserIds([authorId]);
    if (tokens.length) {
      const result = await sendApnsNotifications(tokens, {
        title: `${voteIsAnonymous ? "Someone" : actorName} voted your answer`,
        body: `${shortText(voted.text)} · ${shortText(question.title)} (${total} ${total === 1 ? "vote" : "votes"})`,
        url,
      });
      results.push(result);
      await recordPushDispatchDebug([authorId], { type: "leaderboard_vote", questionId, answerId, tokenCount: tokens.length, result });
    }
  }

  const ranked = rankAnswers(answers);
  const leader = ranked[0];
  const previousLeaderId = String(question.leaderAnswerId || "");
  if (leader && answerVotes(leader).length > 0 && leader.id !== previousLeaderId) {
    await questionRef.set({ leaderAnswerId: leader.id, leaderChangedAt: new Date() }, { merge: true });
    const previous = answers.find((answer) => answer.id === previousLeaderId);
    const previousAuthorId = String(previous?.userId || "").trim();
    if (
      previous &&
      previousAuthorId &&
      previousAuthorId !== decoded.uid &&
      previousAuthorId !== String(leader.userId || "") &&
      answerVotes(leader).length > answerVotes(previous).length
    ) {
      const tokens = await getEnabledTokensForUserIds([previousAuthorId]);
      if (tokens.length) {
        const result = await sendApnsNotifications(tokens, {
          title: "Your answer lost 1st place",
          body: `${shortText(leader.text, 40)} overtook ${shortText(previous.text, 40)} · ${shortText(question.title)}`,
          url,
        });
        results.push(result);
        await recordPushDispatchDebug([previousAuthorId], { type: "leaderboard_overtaken", questionId, answerId: leader.id, tokenCount: tokens.length, result });
      }
    }
  }

  return results.reduce(
    (sum, item) => ({
      sent: sum.sent + Number(item?.sent || 0),
      failed: sum.failed + Number(item?.failed || 0),
      skipped: sum.skipped + Number(item?.skipped || 0),
    }),
    { ...NO_PUSH }
  );
}

// "X answered your leaderboard" -> the person who created the question.
async function dispatchLeaderboardAnswer({ decoded, questionId = "", answerId = "" }) {
  if (!questionId || !answerId) throw new Error("Missing leaderboard ids.");
  const db = getAdminDb();
  const questionRef = db.collection("leaderboardQuestions").doc(String(questionId));
  const [questionSnap, answerSnap] = await Promise.all([questionRef.get(), questionRef.collection("answers").doc(String(answerId)).get()]);
  if (!questionSnap.exists || !answerSnap.exists) return NO_PUSH;
  const question = questionSnap.data() || {};
  const answer = answerSnap.data() || {};
  if (String(answer.userId || "") !== decoded.uid) throw new Error("Not allowed to dispatch this answer notification.");
  const creatorId = String(question.createdBy || "").trim();
  if (!creatorId || creatorId === decoded.uid) return NO_PUSH;
  const actorSnap = answer.anonymous ? null : await db.collection("users").doc(decoded.uid).get();
  const actorName = answer.anonymous ? "Someone" : actorSnap?.data()?.displayName || "Someone";
  const tokens = await getEnabledTokensForUserIds([creatorId]);
  if (!tokens.length) return NO_PUSH;
  const result = await sendApnsNotifications(tokens, {
    title: `${actorName} answered your leaderboard`,
    body: `${shortText(answer.text)} · ${shortText(question.title)}`,
    url: `/leaderboard/${encodeURIComponent(questionId)}?ref=push`,
  });
  await recordPushDispatchDebug([creatorId], { type: "leaderboard_answer", questionId, answerId, tokenCount: tokens.length, result });
  return result;
}

async function dispatchClearBadge({ decoded }) {
  const tokens = await getEnabledTokensForUserIds([decoded.uid]);
  if (!tokens.length) return { sent: 0, failed: 0, skipped: 0 };
  const result = await sendApnsBadgeReset(tokens);
  await recordPushDispatchDebug([decoded.uid], { type: "clear_badge", tokenCount: tokens.length, result });
  return result;
}

export async function POST(request) {
  try {
    const decoded = await verifyRequest(request);
    const body = await request.json();
    const rawType = String(body?.type || "");
    const type =
      body?.conversationId && body?.senderId && (rawType === "text" || rawType === "dish")
        ? "direct_message"
        : rawType;
    console.log("Push dispatch request received", {
      type,
      rawType,
      actor: decoded.uid,
      sandbox: process.env.APPLE_PUSH_USE_SANDBOX === "1",
      hasApnsTeam: Boolean(process.env.APPLE_TEAM_ID),
      hasApnsKey: Boolean(process.env.APPLE_KEY_ID),
      hasApnsPrivateKey: Boolean(process.env.APPLE_PUSH_PRIVATE_KEY),
      hasFirebaseAdminProject: Boolean(process.env.FIREBASE_ADMIN_PROJECT_ID),
      hasFirebaseAdminEmail: Boolean(process.env.FIREBASE_ADMIN_CLIENT_EMAIL),
      hasFirebaseAdminPrivateKey: Boolean(process.env.FIREBASE_ADMIN_PRIVATE_KEY),
    });

    let result;
    if (type === "dish_posted") {
      result = await dispatchDishPosted({ decoded, ...body });
    } else if (type === "story_posted") {
      result = await dispatchStoryPosted({ decoded, ...body });
    } else if (type === "direct_message") {
      result = await dispatchDirectMessage({ decoded, ...body });
    } else if (type === "comment_posted") {
      result = await dispatchCommentPosted({ decoded, ...body });
    } else if (type === "dish_saved") {
      result = await dispatchDishReaction({ decoded, ...body, reaction: "save" });
    } else if (type === "dish_liked") {
      result = await dispatchDishReaction({ decoded, ...body, reaction: "like" });
    } else if (type === "leaderboard_vote") {
      result = await dispatchLeaderboardVote({ decoded, ...body });
    } else if (type === "leaderboard_answer") {
      result = await dispatchLeaderboardAnswer({ decoded, ...body });
    } else if (type === "clear_badge") {
      result = await dispatchClearBadge({ decoded });
    } else {
      return NextResponse.json({ error: "Unsupported notification type." }, { status: 400 });
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Push dispatch failed:", error);
    return NextResponse.json(
      { error: error?.message || "Push dispatch failed." },
      { status: 500 }
    );
  }
}

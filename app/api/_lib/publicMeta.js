import { getAdminDb } from "./firebaseAdmin";

// Server-only helpers for link previews (Open Graph). They read Firestore with the
// Admin SDK, so they must decide themselves what is safe to show publicly:
// - private dishes (isPublic === false) get a generic preview,
// - never expose email, contacts, location or anything but name/photo/title.

const LOOKUP_TIMEOUT_MS = 2500;

function withTimeout(promise, ms = LOOKUP_TIMEOUT_MS) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

function isHttpUrl(value) {
  return typeof value === "string" && /^https:\/\//i.test(value.trim());
}

function voteCount(answer) {
  return Array.isArray(answer?.votes) ? answer.votes.length : 0;
}

function firstImageUrl(dish) {
  const items = Array.isArray(dish?.mediaItems) ? dish.mediaItems : [];
  const candidates = [];
  items.forEach((item) => {
    const isVideo = item?.mediaType === "video" || String(item?.mediaMimeType || "").startsWith("video/");
    if (isVideo) candidates.push(item?.thumbURL, item?.thumbnailURL);
    else candidates.push(item?.cardURL, item?.imageURL, item?.url, item?.thumbURL);
  });
  const dishIsVideo = dish?.mediaType === "video" || String(dish?.mediaMimeType || "").startsWith("video/");
  if (dishIsVideo) candidates.push(dish?.thumbURL, dish?.thumbnailURL);
  else candidates.push(dish?.cardURL, dish?.imageURL, dish?.imageUrl, dish?.image_url, dish?.image, dish?.thumbURL);
  return candidates.find(isHttpUrl) || "";
}

export async function getDishPreview(dishId) {
  if (!dishId) return null;
  try {
    const snap = await withTimeout(getAdminDb().collection("dishes").doc(String(dishId)).get());
    if (!snap || !snap.exists) return null;
    const dish = snap.data() || {};
    if (dish.isPublic === false) return { private: true };
    const name = String(dish.name || "").trim();
    const restaurantName = String(dish.restaurant?.name || "").trim();
    const city = String(dish.restaurant?.city || "").trim();
    const ownerName = String(dish.ownerName || "").trim();
    const rating = Number(dish.rating || 0);
    const isRestaurant = String(dish.dishMode || "").toLowerCase() === "restaurant" || Boolean(restaurantName);
    return {
      private: false,
      name,
      restaurantName,
      city,
      ownerName,
      rating: Number.isFinite(rating) && rating > 0 ? Math.min(5, Math.round(rating)) : 0,
      isRestaurant,
      image: firstImageUrl(dish),
    };
  } catch (error) {
    console.warn("Dish preview lookup failed:", error?.message || error);
    return null;
  }
}

export async function getLeaderboardPreview(questionId) {
  if (!questionId) return null;
  try {
    const ref = getAdminDb().collection("leaderboardQuestions").doc(String(questionId));
    const result = await withTimeout(Promise.all([ref.get(), ref.collection("answers").get()]));
    if (!result) return null;
    const [questionSnap, answersSnap] = result;
    if (!questionSnap.exists) return null;
    const question = questionSnap.data() || {};
    const answers = answersSnap.docs
      .map((doc) => doc.data() || {})
      .sort((a, b) => voteCount(b) - voteCount(a) || (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
    const totalVotes = answers.reduce((sum, answer) => sum + voteCount(answer), 0);
    return {
      title: String(question.title || "").trim(),
      label: String(question.label || "").trim(),
      dishMode: question.dishMode === "home" ? "home" : "restaurant",
      answerCount: answers.length,
      totalVotes,
      top: answers.slice(0, 3).map((answer) => ({
        text: String(answer.text || "").trim(),
        votes: voteCount(answer),
      })),
    };
  } catch (error) {
    console.warn("Leaderboard preview lookup failed:", error?.message || error);
    return null;
  }
}

export async function getProfilePreview(userId) {
  if (!userId) return null;
  try {
    const snap = await withTimeout(getAdminDb().collection("users").doc(String(userId)).get());
    if (!snap || !snap.exists) return null;
    const user = snap.data() || {};
    return {
      displayName: String(user.displayName || "").trim(),
      photo: isHttpUrl(user.photoURL) ? user.photoURL.trim() : "",
    };
  } catch (error) {
    console.warn("Profile preview lookup failed:", error?.message || error);
    return null;
  }
}

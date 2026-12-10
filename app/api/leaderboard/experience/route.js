import { NextResponse } from "next/server";
import { getAdminDb } from "../../_lib/firebaseAdmin";

// "Experienced" votes for a restaurant leaderboard: votes cast by people who have
// posted a dish from that same restaurant on DishList. Computed on the server (Admin
// SDK) so it also counts private dishes without exposing them: only counts are returned.
//
// GET /api/leaderboard/experience?questionId=...
// -> { counts: { [answerId]: number }, eligibleAnswers: number }

function ownerOf(dish = {}) {
  return String(dish.owner || dish.ownerId || dish.userId || dish.uploadedBy || dish.createdBy || "").trim();
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const questionId = String(searchParams.get("questionId") || "").trim();
    if (!questionId) return NextResponse.json({ error: "Missing questionId." }, { status: 400 });

    const db = getAdminDb();
    const questionRef = db.collection("leaderboardQuestions").doc(questionId);
    const [questionSnap, answersSnap] = await Promise.all([questionRef.get(), questionRef.collection("answers").get()]);
    if (!questionSnap.exists) return NextResponse.json({ error: "Not found." }, { status: 404 });
    if ((questionSnap.data()?.dishMode || "restaurant") === "home") {
      return NextResponse.json({ counts: {}, eligibleAnswers: 0 });
    }

    const answers = answersSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    const placeIds = Array.from(
      new Set(answers.map((answer) => String(answer.restaurant?.placeId || "").trim()).filter(Boolean))
    ).slice(0, 40);

    const ownersByPlace = new Map();
    await Promise.all(
      placeIds.map(async (placeId) => {
        const snap = await db.collection("dishes").where("restaurant.placeId", "==", placeId).limit(500).get();
        ownersByPlace.set(placeId, new Set(snap.docs.map((doc) => ownerOf(doc.data())).filter(Boolean)));
      })
    );

    const counts = {};
    answers.forEach((answer) => {
      const placeId = String(answer.restaurant?.placeId || "").trim();
      const owners = placeId ? ownersByPlace.get(placeId) : null;
      const votes = Array.isArray(answer.votes) ? answer.votes : [];
      counts[answer.id] = owners ? votes.filter((voterId) => owners.has(String(voterId))).length : 0;
    });

    return NextResponse.json(
      { counts, eligibleAnswers: placeIds.length },
      { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" } }
    );
  } catch (error) {
    console.error("Leaderboard experience lookup failed:", error);
    return NextResponse.json({ error: "Lookup failed." }, { status: 500 });
  }
}

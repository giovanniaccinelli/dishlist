import { getLeaderboardPreview } from "../../api/_lib/publicMeta";

// Link preview for a shared leaderboard. The image comes from ./opengraph-image.js.
export async function generateMetadata({ params }) {
  const resolved = await params;
  const questionId = Array.isArray(resolved?.id) ? resolved.id[0] : resolved?.id;
  const board = await getLeaderboardPreview(questionId);
  if (!board || !board.title) return {};

  const leader = board.top[0];
  const description = leader && leader.votes > 0
    ? `1° ${leader.text} (${leader.votes} voti) · ${board.answerCount} risposte. Dì la tua su DishList`
    : "Dì la tua su DishList";

  return {
    title: `${board.title} | DishList`,
    description,
    openGraph: {
      siteName: "DishList",
      type: "website",
      title: board.title,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title: board.title,
      description,
    },
  };
}

export default function LeaderboardLayout({ children }) {
  return children;
}

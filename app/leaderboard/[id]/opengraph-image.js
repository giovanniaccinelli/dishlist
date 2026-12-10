import { ImageResponse } from "next/og";
import { getLeaderboardPreview } from "../../api/_lib/publicMeta";

// Branded card shown when a leaderboard link is pasted in WhatsApp, iMessage, etc.
export const runtime = "nodejs";
export const alt = "DishList leaderboard";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const MEDALS = ["#ffcc4d", "#dde2ea", "#e0a37a"];

export default async function Image({ params }) {
  const resolved = await params;
  const questionId = Array.isArray(resolved?.id) ? resolved.id[0] : resolved?.id;
  const board = await getLeaderboardPreview(questionId);
  const accent = board?.dishMode === "home" ? "#E4B43F" : "#E64646";
  const title = board?.title || "Leaderboard";
  const rows = (board?.top || []).filter((row) => row.text);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: "56px 64px",
          background: `radial-gradient(90% 60% at 50% 0%, ${accent}55, #0b0b0d 70%)`,
          backgroundColor: "#0b0b0d",
          color: "#f5f5f7",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: 6, color: accent }}>LEADERBOARD</div>
          <div style={{ fontSize: 30, fontWeight: 800 }}>DishList</div>
        </div>
        <div
          style={{
            marginTop: 28,
            fontSize: title.length > 60 ? 54 : 68,
            fontWeight: 800,
            lineHeight: 1.05,
            letterSpacing: -2,
            display: "flex",
          }}
        >
          {title}
        </div>
        <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 14 }}>
          {rows.length ? (
            rows.map((row, index) => (
              <div
                key={`${index}-${row.text}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 22,
                  padding: "14px 24px",
                  borderRadius: 22,
                  background: "rgba(255,255,255,0.07)",
                  border: "1px solid rgba(255,255,255,0.12)",
                }}
              >
                <div style={{ fontSize: 36, fontWeight: 800, color: MEDALS[index] || "#f5f5f7", width: 40, display: "flex" }}>{index + 1}</div>
                <div style={{ fontSize: 34, fontWeight: 700, flex: 1, display: "flex", overflow: "hidden" }}>
                  {row.text.length > 42 ? `${row.text.slice(0, 41)}…` : row.text}
                </div>
                <div style={{ fontSize: 28, color: "rgba(245,245,247,0.6)", display: "flex" }}>
                  {row.votes} {row.votes === 1 ? "voto" : "voti"}
                </div>
              </div>
            ))
          ) : (
            <div style={{ fontSize: 34, color: "rgba(245,245,247,0.7)", display: "flex" }}>Nessuna risposta ancora. Dì la tua.</div>
          )}
        </div>
      </div>
    ),
    { ...size }
  );
}

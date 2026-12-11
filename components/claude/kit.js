"use client";

// Claude version design kit: tokens and small building blocks shared by the
// redesigned screens. Inline styles on purpose: the original app's global CSS
// gives any element with a "rounded…" class a 2px accent border, and these
// components must not inherit that.

export const CV_RED = "#e64646";
export const CV_RED_SOFT = "#ff6b6b";
export const CV_AMBER = "#ffb020";
export const CV_AMBER_SOFT = "#ffc85a";
export const CV_GREEN = "#2bd36b";
export const CV_BLUE = "#3fb5ff";
export const CV_RING = "conic-gradient(from 200deg,#ff4d4d,#ffb020,#2bd36b,#3fb5ff,#ff4d4d)";

export function cvTokens(darkMode = true) {
  return darkMode
    ? {
        bg: "#0a0a0b",
        surface: "#151518",
        surface2: "#1e1e22",
        surface3: "#2a2a2f",
        hairline: "rgba(255,255,255,0.08)",
        hairlineStrong: "rgba(255,255,255,0.14)",
        text: "#f5f5f7",
        text2: "rgba(245,245,247,0.62)",
        text3: "rgba(245,245,247,0.45)",
        invertBg: "#f5f5f7",
        invertText: "#0a0a0b",
      }
    : {
        bg: "#f7f4ee",
        surface: "#ffffff",
        surface2: "#f0ede6",
        surface3: "#e6e2da",
        hairline: "rgba(20,16,10,0.08)",
        hairlineStrong: "rgba(20,16,10,0.14)",
        text: "#141210",
        text2: "rgba(20,18,16,0.62)",
        text3: "rgba(20,18,16,0.45)",
        invertBg: "#141210",
        invertText: "#ffffff",
      };
}

export function modeAccent(dish) {
  const isRestaurant = String(dish?.dishMode || "").toLowerCase() === "restaurant";
  return isRestaurant
    ? { color: CV_RED, soft: CV_RED_SOFT, glow: "rgba(230,70,70,0.18)", tint: "rgba(230,70,70,0.14)" }
    : { color: CV_AMBER, soft: CV_AMBER_SOFT, glow: "rgba(255,176,32,0.16)", tint: "rgba(255,176,32,0.14)" };
}

export function CircleButton({ tk, label, onClick, href, children, highlighted = false, size = 44, as: As, style }) {
  const base = {
    width: size,
    height: size,
    borderRadius: 999,
    border: `1px solid ${tk.hairlineStrong}`,
    background: tk.surface,
    color: tk.text,
    display: "grid",
    placeItems: "center",
    position: "relative",
    flex: "none",
    ...style,
  };
  const dot = highlighted ? (
    <span style={{ position: "absolute", top: size * 0.2, right: size * 0.2, width: 8, height: 8, borderRadius: 999, background: CV_RED, boxShadow: `0 0 0 2px ${tk.surface}` }} />
  ) : null;
  if (href && As) {
    return (
      <As href={href} aria-label={label} className="no-accent-border cv-circle-btn" style={base}>
        {children}
        {dot}
      </As>
    );
  }
  return (
    <button type="button" aria-label={label} onClick={onClick} className="no-accent-border cv-circle-btn" style={base}>
      {children}
      {dot}
    </button>
  );
}

export function SectionHeader({ tk, title, action, onAction, icon }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
      <h2 style={{ margin: 0, fontSize: 20, fontWeight: 750, letterSpacing: "-0.02em", color: tk.text, display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</span>
        {icon}
      </h2>
      {action ? (
        <button type="button" onClick={onAction} className="no-accent-border" style={{ border: 0, background: "transparent", padding: 0, fontSize: 13.5, fontWeight: 600, color: tk.text3, flex: "none" }}>
          {action}
        </button>
      ) : null}
    </div>
  );
}

export function Chip({ tk, active = false, onClick, children, accent }) {
  const style = active
    ? { background: tk.invertBg, color: tk.invertText, border: 0 }
    : accent
      ? { background: accent.tint, color: accent.soft, border: `1px solid ${accent.color}66` }
      : { background: "transparent", color: tk.text, border: `1px solid ${tk.hairlineStrong}` };
  return (
    <button
      type="button"
      onClick={onClick}
      className="no-accent-border"
      style={{ height: 36, padding: "0 14px", borderRadius: 999, fontSize: 13.5, fontWeight: active ? 700 : 650, whiteSpace: "nowrap", flex: "none", ...style }}
    >
      {children}
    </button>
  );
}

export function GroupedList({ tk, children, style }) {
  return (
    <div style={{ borderRadius: 22, background: tk.surface, border: `1px solid ${tk.hairline}`, overflow: "hidden", ...style }}>
      {children}
    </div>
  );
}

export function Divider({ tk, inset = 0 }) {
  return <div style={{ height: 1, background: tk.hairline, marginLeft: inset }} />;
}

export function ClaudeStepTitle({ icon: Icon, color, title, subtitle, badge }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6 }}>
      <span style={{ width: 46, height: 46, borderRadius: 15, flex: "none", display: "grid", placeItems: "center", background: color, color: "#0a0a0b", boxShadow: `0 10px 28px ${color}55` }}>
        <Icon size={22} strokeWidth={2.4} />
      </span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 26, lineHeight: 1, fontWeight: 800, letterSpacing: "-0.04em", color: "#fff" }}>{title}</div>
        {subtitle ? <div style={{ marginTop: 5, fontSize: 13.5, color: "rgba(255,255,255,0.6)" }}>{subtitle}</div> : null}
      </div>
      {badge ? (
        <span style={{ flex: "none", height: 28, padding: "0 11px", borderRadius: 999, background: `${color}26`, border: `1px solid ${color}66`, color, fontSize: 13, fontWeight: 800, display: "inline-flex", alignItems: "center" }}>{badge}</span>
      ) : null}
    </div>
  );
}

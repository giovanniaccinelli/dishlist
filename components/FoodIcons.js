"use client";

// Hand-drawn food icons for the taste profile, for the things no emoji shows properly
// (thin vs Neapolitan pizza, pizza al taglio, lasagne, cotoletta, smash burger...).
// Flat shapes on a 48x48 grid, same palette everywhere.
import { CookingHomeIcon, RestaurantForkKnifeIcon, UnknownDishModeIcon } from "./DishModeControls";

const CRUST = "#E9A54B";
const CRUST_DARK = "#B9752C";
const SAUCE = "#E5483C";
const CHEESE = "#FFF3D6";
const BASIL = "#2FBF5B";
const RICE = "#F7F4EC";
const SALMON = "#FF8A5B";

const svg = (children, size) => (
  <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" style={{ display: "block" }}>
    {children}
  </svg>
);

const ICONS = {
  // Neapolitan: puffy, charred crust, tomato, mozzarella, basil.
  pizza_napoletana: (s) =>
    svg(
      <>
        <circle cx="24" cy="24" r="21" fill={CRUST} />
        <circle cx="9.5" cy="18" r="1.6" fill={CRUST_DARK} />
        <circle cx="36" cy="9.5" r="1.4" fill={CRUST_DARK} />
        <circle cx="40" cy="31" r="1.7" fill={CRUST_DARK} />
        <circle cx="17" cy="41" r="1.4" fill={CRUST_DARK} />
        <circle cx="24" cy="24" r="14.5" fill={SAUCE} />
        <ellipse cx="19" cy="20" rx="4.2" ry="3.6" fill={CHEESE} />
        <ellipse cx="29" cy="28" rx="4.4" ry="3.6" fill={CHEESE} />
        <ellipse cx="27" cy="17.5" rx="2.6" ry="2.2" fill={CHEESE} />
        <ellipse cx="19.5" cy="29.5" rx="3.2" ry="1.7" transform="rotate(-35 19.5 29.5)" fill={BASIL} />
        <ellipse cx="30.5" cy="20.5" rx="3" ry="1.6" transform="rotate(30 30.5 20.5)" fill={BASIL} />
      </>,
      s
    ),
  // Thin and crispy: almost no crust, more toppings, cut into slices.
  pizza_bassa: (s) =>
    svg(
      <>
        <circle cx="24" cy="24" r="21" fill={CRUST_DARK} />
        <circle cx="24" cy="24" r="19.2" fill="#F2B544" />
        <circle cx="24" cy="24" r="18" fill={SAUCE} opacity="0.9" />
        <circle cx="16" cy="17" r="3" fill="#A8231B" />
        <circle cx="31" cy="15" r="3" fill="#A8231B" />
        <circle cx="33" cy="29" r="3" fill="#A8231B" />
        <circle cx="18" cy="32" r="3" fill="#A8231B" />
        <circle cx="25" cy="24" r="3" fill="#A8231B" />
        <path d="M24 3v42M3 24h42M9.2 9.2l29.6 29.6M38.8 9.2 9.2 38.8" stroke="#7A3A12" strokeWidth="1.1" opacity="0.55" />
      </>,
      s
    ),
  // Al taglio: rectangular slices from the tray.
  pizza_taglio: (s) =>
    svg(
      <>
        <rect x="5" y="12" width="22" height="28" rx="3" fill={CRUST} />
        <rect x="7.5" y="14.5" width="17" height="23" rx="2" fill={SAUCE} />
        <circle cx="12" cy="20" r="2.4" fill={CHEESE} />
        <circle cx="19" cy="27" r="2.6" fill={CHEESE} />
        <circle cx="13" cy="33" r="2" fill={BASIL} />
        <rect x="23" y="7" width="20" height="26" rx="3" fill={CRUST} transform="rotate(8 33 20)" />
        <rect x="25.5" y="9.5" width="15" height="21" rx="2" fill="#F6C451" transform="rotate(8 33 20)" />
        <circle cx="31" cy="15" r="2" fill="#7A9A3A" />
        <circle cx="36" cy="22" r="2.2" fill="#A8231B" />
        <circle cx="30" cy="26" r="1.8" fill="#7A9A3A" />
      </>,
      s
    ),
  // Gourmet: a slice with burrata, greens and a drizzle.
  pizza_gourmet: (s) =>
    svg(
      <>
        <path d="M6 9c11-5 25-5 36 0L24 44Z" fill={CRUST} />
        <path d="M9.5 12.5c9-3.5 20-3.5 29 0L24 39.5Z" fill={SAUCE} />
        <circle cx="24" cy="20" r="5" fill="#FFFFFF" />
        <circle cx="24" cy="20" r="2.2" fill="#FFF1C9" />
        <path d="M14 15.5c2.5-1 4.5.5 5 2.5-2.6.6-4.3-.3-5-2.5Z" fill={BASIL} />
        <path d="M30 26c2.2-1.3 4.5-.4 5.2 1.5-2.4 1-4.4.4-5.2-1.5Z" fill={BASIL} />
        <path d="M17 28c3 1.5 6 1.5 9 0" stroke="#3B1F12" strokeWidth="1.4" fill="none" strokeLinecap="round" />
        <path d="M38 5.5l1 2.3 2.3 1-2.3 1-1 2.3-1-2.3-2.3-1 2.3-1Z" fill="#FFD23F" />
      </>,
      s
    ),
  // One proper nigiri, with chopsticks.
  nigiri: (s) =>
    svg(
      <>
        <path d="M6 34 42 18" stroke="#C99A62" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M9 38 44 23" stroke="#C99A62" strokeWidth="2.4" strokeLinecap="round" />
        <rect x="8" y="22" width="26" height="13" rx="6.5" fill={RICE} />
        <path d="M7 24c0-4 4-7 9-7h12c4 0 7 3 7 6v1Z" fill={SALMON} />
        <path d="M14 18.5l2.5 5M20 17.5l2.5 6M26 17.5l2.5 6.5" stroke="#FFD2BD" strokeWidth="1.5" strokeLinecap="round" />
      </>,
      s
    ),
  // All you can eat: a full board.
  sushi_ayce: (s) =>
    svg(
      <>
        <rect x="3" y="27" width="42" height="12" rx="3" fill="#6B4A2B" />
        <rect x="3" y="27" width="42" height="3" rx="1.5" fill="#8A6239" />
        <circle cx="11" cy="21" r="6" fill="#222" />
        <circle cx="11" cy="21" r="4.2" fill={RICE} />
        <circle cx="11" cy="21" r="2" fill={SALMON} />
        <circle cx="24" cy="21" r="6" fill="#222" />
        <circle cx="24" cy="21" r="4.2" fill={RICE} />
        <circle cx="24" cy="21" r="2" fill="#7CC36A" />
        <circle cx="37" cy="21" r="6" fill="#222" />
        <circle cx="37" cy="21" r="4.2" fill={RICE} />
        <circle cx="37" cy="21" r="2" fill="#E5483C" />
        <circle cx="17.5" cy="10" r="5" fill="#222" />
        <circle cx="17.5" cy="10" r="3.4" fill={RICE} />
        <circle cx="17.5" cy="10" r="1.6" fill={SALMON} />
        <circle cx="30.5" cy="10" r="5" fill="#222" />
        <circle cx="30.5" cy="10" r="3.4" fill={RICE} />
        <circle cx="30.5" cy="10" r="1.6" fill="#FFD23F" />
      </>,
      s
    ),
  // Lasagne: the layers.
  lasagne: (s) =>
    svg(
      <>
        <rect x="6" y="11" width="36" height="28" rx="4" fill="#C9712E" />
        <rect x="8" y="14" width="32" height="4" rx="2" fill="#F3C25A" />
        <rect x="8" y="18" width="32" height="3.5" fill={SAUCE} />
        <rect x="8" y="21.5" width="32" height="3" fill={CHEESE} />
        <rect x="8" y="24.5" width="32" height="3.5" fill="#F3C25A" />
        <rect x="8" y="28" width="32" height="3.5" fill={SAUCE} />
        <rect x="8" y="31.5" width="32" height="3" fill={CHEESE} />
        <path d="M8 14c4-2 7 1 11-1s7 1 11-1 7 1 10 0v2H8Z" fill="#8E4A1E" />
      </>,
      s
    ),
  // Ragù: a plate of pasta with meat sauce.
  ragu: (s) =>
    svg(
      <>
        <ellipse cx="24" cy="30" rx="21" ry="12" fill="#ECECEC" />
        <ellipse cx="24" cy="28" rx="15" ry="8.5" fill="#F3C25A" />
        <path d="M12 27c3-3 6 2 9-1s6 2 9-1 5 1 6 1" stroke="#E0A93E" strokeWidth="1.6" fill="none" />
        <ellipse cx="24" cy="25" rx="9.5" ry="5.2" fill="#A8361F" />
        <circle cx="21" cy="24" r="1.6" fill="#6E2213" />
        <circle cx="26.5" cy="25.5" r="1.8" fill="#6E2213" />
        <circle cx="25" cy="22.5" r="1.3" fill="#6E2213" />
        <circle cx="29" cy="23.5" r="1.1" fill="#6E2213" />
      </>,
      s
    ),
  // Cotoletta: breaded, with a lemon wedge.
  cotoletta: (s) =>
    svg(
      <>
        <ellipse cx="22" cy="26" rx="18" ry="13" fill="#D78A2E" />
        <ellipse cx="22" cy="25" rx="16" ry="11" fill="#E9A54B" />
        <g fill="#B9752C">
          <circle cx="14" cy="21" r="1" />
          <circle cx="20" cy="18" r="1" />
          <circle cx="27" cy="21" r="1" />
          <circle cx="17" cy="28" r="1" />
          <circle cx="24" cy="30" r="1" />
          <circle cx="31" cy="27" r="1" />
          <circle cx="10" cy="26" r="1" />
        </g>
        <path d="M33 34a9 9 0 0 0 12-9l-12 9Z" fill="#FFD23F" />
        <path d="M34.5 32.5a6.5 6.5 0 0 0 8.7-6.6" stroke="#FFF2A8" strokeWidth="1.4" fill="none" />
      </>,
      s
    ),
  // Smash: a thin patty with crispy edges wider than the bun.
  smash: (s) =>
    svg(
      <>
        <path d="M9 21c0-8 7-13 15-13s15 5 15 13Z" fill="#E9A54B" />
        <g fill="#FFF3D6">
          <ellipse cx="18" cy="14" rx="1.2" ry="0.7" />
          <ellipse cx="25" cy="12" rx="1.2" ry="0.7" />
          <ellipse cx="30" cy="16" rx="1.2" ry="0.7" />
        </g>
        <path d="M5 23.5h38l-2 2.5 2 2.5H5l2-2.5Z" fill="#5A2E17" />
        <path d="M10 22h28l-3 6-3-3-3 4-3-4-3 4-3-4-3 3Z" fill="#FFC531" />
        <path d="M5 29.5h38l-2 2.5 2 2.5H5l2-2.5Z" fill="#5A2E17" />
        <path d="M9 35h30c0 3-3 5-6 5H15c-3 0-6-2-6-5Z" fill="#E9A54B" />
      </>,
      s
    ),
  // Gourmet burger: tall, with greens and a skewer.
  burger_gourmet: (s) =>
    svg(
      <>
        <path d="M24 2v14" stroke="#C99A62" strokeWidth="1.6" />
        <circle cx="24" cy="3.5" r="2.3" fill="#3E7C2B" />
        <path d="M10 19c0-6 6-10 14-10s14 4 14 10Z" fill="#C9712E" />
        <path d="M9 21c3 2 5-1 8 1s5-1 7 1 5-1 7 1 5-1 8-1v2H9Z" fill={BASIL} />
        <rect x="9" y="23" width="30" height="3.5" rx="1.5" fill="#E5483C" />
        <rect x="8" y="26.5" width="32" height="6" rx="3" fill="#4A2412" />
        <path d="M10 32.5h28l-2.5 3-3-2-3 3-3-3-3 3-3-3-3 2Z" fill="#FFC531" />
        <path d="M10 36h28c0 3-2 6-6 6H16c-4 0-6-3-6-6Z" fill="#C9712E" />
      </>,
      s
    ),
  // Poke bowl seen from above.
  poke: (s) =>
    svg(
      <>
        <circle cx="24" cy="24" r="21" fill="#2B2B33" />
        <circle cx="24" cy="24" r="18" fill={RICE} />
        <path d="M24 24V6a18 18 0 0 1 15.6 9Z" fill={SALMON} />
        <path d="M24 24l15.6-9A18 18 0 0 1 39.6 33Z" fill="#8BC34A" />
        <path d="M24 24l15.6 9A18 18 0 0 1 24 42Z" fill="#FFD23F" opacity="0.85" />
        <path d="M24 24V42A18 18 0 0 1 8.4 33Z" fill="#7B4FA0" opacity="0.8" />
        <g stroke="#FFD2BD" strokeWidth="1">
          <path d="M27 11h4M28 15h4" />
        </g>
        <circle cx="24" cy="24" r="4.5" fill="#F07F9C" />
      </>,
      s
    ),
  // Fridge.
  fridge: (s) =>
    svg(
      <>
        <rect x="11" y="3" width="26" height="42" rx="5" fill="#DDE6EE" />
        <rect x="11" y="18" width="26" height="1.8" fill="#9AAAB8" />
        <rect x="14" y="8" width="2.4" height="7" rx="1.2" fill="#7E8E9C" />
        <rect x="14" y="23" width="2.4" height="11" rx="1.2" fill="#7E8E9C" />
        <rect x="9" y="44" width="5" height="2" rx="1" fill="#9AAAB8" />
        <rect x="34" y="44" width="5" height="2" rx="1" fill="#9AAAB8" />
      </>,
      s
    ),
  // Air fryer.
  airfryer: (s) =>
    svg(
      <>
        <path d="M10 14c0-7 6-11 14-11s14 4 14 11v26a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4Z" fill="#2C2C33" />
        <circle cx="24" cy="12" r="4" fill="#45454F" />
        <path d="M24 12l2-2" stroke="#FFB020" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="13" y="21" width="22" height="18" rx="4" fill="#3A3A44" />
        <rect x="16" y="24" width="16" height="7" rx="2" fill="#1B1B20" />
        <g fill="#E9A54B">
          <rect x="18" y="26" width="2" height="4" rx="1" />
          <rect x="21.5" y="25.5" width="2" height="4.5" rx="1" />
          <rect x="25" y="26" width="2" height="4" rx="1" />
          <rect x="28.5" y="25.5" width="2" height="4.5" rx="1" />
        </g>
        <rect x="20" y="34" width="8" height="2.4" rx="1.2" fill="#8B8B96" />
      </>,
      s
    ),
  // Comfort food: a steaming pot.
  comfort: (s) =>
    svg(
      <>
        <path d="M17 10c-2-2 2-4 0-6M24 10c-2-2 2-4 0-6M31 10c-2-2 2-4 0-6" stroke="#C8C8D0" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <rect x="4" y="18" width="5" height="3" rx="1.5" fill="#B5462E" />
        <rect x="39" y="18" width="5" height="3" rx="1.5" fill="#B5462E" />
        <path d="M8 16h32v16a10 10 0 0 1-10 10H18A10 10 0 0 1 8 32Z" fill="#E2573D" />
        <rect x="7" y="13" width="34" height="5" rx="2.5" fill="#C9452E" />
        <path d="M8 26h32" stroke="#F07A5E" strokeWidth="1.4" />
      </>,
      s
    ),
};

// Price level: €, €€, €€€ (one bright, the rest dim).
function Euros({ level, size, color }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "baseline", fontSize: size * 0.5, fontWeight: 900, letterSpacing: "-0.04em", lineHeight: 1 }}>
      {[1, 2, 3].map((n) => (
        <span key={n} style={{ color: n <= level ? color : "rgba(255,255,255,0.22)" }}>€</span>
      ))}
    </span>
  );
}

const MODE_ICONS = {
  mode_out: RestaurantForkKnifeIcon,
  mode_cook: CookingHomeIcon,
  mode_mix: UnknownDishModeIcon,
};

// An option's picture: its custom icon if it has one, else its emoji.
export function OptionGlyph({ option, size = 26, color = "#f5f5f7" }) {
  const icon = option?.icon;
  if (icon && ICONS[icon]) return ICONS[icon](Math.round(size * 1.32));
  if (icon && MODE_ICONS[icon]) {
    const Icon = MODE_ICONS[icon];
    return (
      <span style={{ color, display: "inline-grid", width: size, height: size }}>
        <Icon className="h-full w-full" strokeWidth={2.3} />
      </span>
    );
  }
  if (icon && icon.startsWith("euro")) return <Euros level={Number(icon.slice(4)) || 1} size={size * 1.4} color={color} />;
  return <span style={{ fontSize: size, lineHeight: 1 }}>{option?.emoji}</span>;
}

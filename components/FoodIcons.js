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

// Everyday foods, ingredients and places (same flat style).
const GREEN = "#2FBF5B";
const DARK_GREEN = "#1F8A43";
Object.assign(ICONS, {
  pasta: (s) =>
    svg(
      <>
        <ellipse cx="24" cy="31" rx="21" ry="11" fill="#ECECEC" />
        <ellipse cx="24" cy="29" rx="15" ry="8" fill="#F3C25A" />
        <path d="M11 29c4-4 7 3 11-1s7 3 11-1 4 1 4 1M13 32c4-3 7 2 11-1s7 2 10-1" stroke="#DDA43C" strokeWidth="1.5" fill="none" strokeLinecap="round" />
        <ellipse cx="24" cy="26.5" rx="7.5" ry="4.2" fill={SAUCE} />
        <ellipse cx="27" cy="24.5" rx="2.6" ry="1.4" transform="rotate(-25 27 24.5)" fill={BASIL} />
        <path d="M30 4c1 6 0 12-4 19M36 6c0 6-2 12-7 18" stroke="#B9B9C2" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </>,
      s
    ),
  tomato: (s) =>
    svg(
      <>
        <circle cx="24" cy="27" r="16" fill="#E5483C" />
        <ellipse cx="18" cy="21" rx="4" ry="2.6" transform="rotate(-30 18 21)" fill="#FF8A7A" opacity="0.7" />
        <path d="M24 13l-5-4 3 6-7 0 7 2-3 4 5-3 5 3-3-4 7-2h-7l3-6Z" fill={GREEN} />
        <path d="M24 13V7" stroke={DARK_GREEN} strokeWidth="2.2" strokeLinecap="round" />
      </>,
      s
    ),
  basil: (s) =>
    svg(
      <>
        <path d="M24 44V20" stroke={DARK_GREEN} strokeWidth="2.2" strokeLinecap="round" />
        <path d="M24 22C14 22 8 14 9 6c9 0 16 6 15 16Z" fill={GREEN} />
        <path d="M24 26c9 0 15-7 15-15-9 0-16 6-15 15Z" fill="#3ED36C" />
        <path d="M24 34c-7 0-12-5-12-11 7 0 12 5 12 11Z" fill="#28A84F" />
        <path d="M11 8l13 14M37 13 24 26" stroke={DARK_GREEN} strokeWidth="1.1" opacity="0.6" />
      </>,
      s
    ),
  herb: (s) =>
    svg(
      <>
        <path d="M24 44V14M24 30l-9-8M24 24l9-8M24 36l8-6" stroke={DARK_GREEN} strokeWidth="1.8" strokeLinecap="round" />
        {[[24, 10], [13, 20], [35, 14], [33, 28], [16, 30]].map(([x, y], i) => (
          <g key={i} fill={GREEN}>
            <circle cx={x - 3} cy={y} r="3.4" />
            <circle cx={x + 3} cy={y} r="3.4" />
            <circle cx={x} cy={y - 3.5} r="3.4" />
          </g>
        ))}
      </>,
      s
    ),
  shrimp: (s) =>
    svg(
      <>
        <path d="M34 10c-12-2-24 6-24 18 0 8 6 13 13 13 4 0 7-2 8-5-5 1-9-1-10-5 8 1 15-4 16-11 1-4-1-8-3-10Z" fill="#FF8A5B" />
        <path d="M18 18c2 2 2 6 0 9M24 15c2 3 2 7 0 11M30 14c1 3 1 6-1 9" stroke="#FFC2A6" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path d="M23 41l-5 5M25 41l1 6M21 40l-8 3" stroke="#E5683C" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="33" cy="15" r="1.6" fill="#3A1A10" />
        <path d="M36 11c4-4 8-5 10-4M36 13c5-2 9-1 11 1" stroke="#E5683C" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      </>,
      s
    ),
  steak: (s) =>
    svg(
      <>
        <path d="M8 22c0-9 9-15 20-15 9 0 15 6 14 15-1 10-9 19-21 19C12 41 8 32 8 22Z" fill="#B23A2E" />
        <path d="M11 22c0-7 7-12 17-12 8 0 12 5 11 12-1 8-7 16-18 16-7 0-10-8-10-16Z" fill="#D9574A" />
        <path d="M14 18c4 3 9 3 13 0M15 27c5 3 11 3 16-1M20 34c3 1 6 1 9-1" stroke="#F3A08F" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <circle cx="31" cy="20" r="3.4" fill="#F7E7DC" />
        <circle cx="31" cy="20" r="1.5" fill="#E9CDBD" />
      </>,
      s
    ),
  drumstick: (s) =>
    svg(
      <>
        <path d="M30 18c5 5 4 13-2 18-7 6-17 6-21 1s-1-14 6-19c6-4 12-5 17 0Z" fill="#C9712E" />
        <path d="M28 20c4 4 3 10-2 14-5 5-13 5-16 1" stroke="#E9A54B" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <path d="M29 19l9-9" stroke="#F4EEE4" strokeWidth="4.5" strokeLinecap="round" />
        <circle cx="39" cy="7.5" r="3.2" fill="#F4EEE4" />
        <circle cx="41.5" cy="10.5" r="3.2" fill="#F4EEE4" />
      </>,
      s
    ),
  ribs: (s) =>
    svg(
      <>
        <rect x="6" y="14" width="36" height="22" rx="8" fill="#A23A22" />
        <rect x="8" y="16" width="32" height="18" rx="7" fill="#C9542F" />
        {[13, 20, 27, 34].map((x) => (
          <g key={x}>
            <rect x={x - 1.5} y="9" width="3" height="32" rx="1.5" fill="#F4EEE4" />
          </g>
        ))}
        <path d="M10 22c6 2 22 2 28 0M10 28c6 2 22 2 28 0" stroke="#7E2614" strokeWidth="1.4" opacity="0.6" />
      </>,
      s
    ),
  fish: (s) =>
    svg(
      <>
        <path d="M6 24c6-9 15-12 23-10 5 1 9 5 11 10-2 5-6 9-11 10-8 2-17-1-23-10Z" fill="#5BA8E0" />
        <path d="M6 24c6 7 14 9 22 8 5-1 9-4 12-8H6Z" fill="#8FC7EE" />
        <path d="M38 24l8-8v16Z" fill="#3D86C0" />
        <circle cx="13" cy="21.5" r="2" fill="#0F2233" />
        <path d="M20 17c2 4 2 10 0 14M26 16c2 5 2 11 0 16" stroke="#3D86C0" strokeWidth="1.4" fill="none" />
      </>,
      s
    ),
  maki: (s) =>
    svg(
      <>
        {[[15, 18], [33, 18], [24, 32]].map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r="10" fill="#1E2A1E" />
            <circle cx={x} cy={y} r="7.6" fill={RICE} />
            <circle cx={x} cy={y} r="3.6" fill={i === 1 ? "#7CC36A" : SALMON} />
          </g>
        ))}
      </>,
      s
    ),
  fritto: (s) =>
    svg(
      <>
        <path d="M10 18h28L28 44h-8Z" fill="#E5E1D6" />
        <path d="M10 18h28l-2 5H12Z" fill="#CFC8B8" />
        <circle cx="16" cy="15" r="5" fill="#E9A54B" />
        <circle cx="25" cy="12" r="5.5" fill="#D78A2E" />
        <circle cx="33" cy="15.5" r="4.8" fill="#E9A54B" />
        <path d="M18 9c1-3 3-5 6-6" stroke="#F3C25A" strokeWidth="3" strokeLinecap="round" />
        <circle cx="21" cy="17" r="3.4" fill="#F2B544" />
        <path d="M30 4l3 6" stroke="#FFD23F" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M38 6l-3 6" stroke="#FFD23F" strokeWidth="2.4" strokeLinecap="round" />
      </>,
      s
    ),
  fries: (s) =>
    svg(
      <>
        {[14, 18.5, 23, 27.5, 32].map((x, i) => (
          <rect key={x} x={x} y={6 + (i % 2) * 3} width="3.6" height="22" rx="1.4" fill={i % 2 ? "#FFC531" : "#FFD860"} transform={`rotate(${(i - 2) * 6} ${x} 28)`} />
        ))}
        <path d="M10 20h28l-4 24H14Z" fill="#E5483C" />
        <path d="M10 20c4 4 8 5 14 5s10-1 14-5" fill="#C9302C" />
        <path d="M21 33h6" stroke="#FFD23F" strokeWidth="2.4" strokeLinecap="round" />
      </>,
      s
    ),
  burger: (s) =>
    svg(
      <>
        <path d="M8 20c0-8 7-13 16-13s16 5 16 13Z" fill="#E9A54B" />
        <g fill="#FFF3D6">
          <ellipse cx="17" cy="13" rx="1.3" ry="0.8" />
          <ellipse cx="24" cy="11" rx="1.3" ry="0.8" />
          <ellipse cx="31" cy="14" rx="1.3" ry="0.8" />
        </g>
        <path d="M7 22c3 2 5-1 8 1s5-1 9 1 5-1 9 1 5-1 8-1v2H7Z" fill={GREEN} />
        <rect x="7" y="24" width="34" height="3.5" rx="1.5" fill="#E5483C" />
        <rect x="6" y="27.5" width="36" height="6.5" rx="3.2" fill="#5A2E17" />
        <path d="M8 34h32l-3 3-3-2-3 3-3-3-3 3-3-3-3 3-3-3-3 2Z" fill="#FFC531" />
        <path d="M8 37h32c0 3-3 5-6 5H14c-3 0-6-2-6-5Z" fill="#E9A54B" />
      </>,
      s
    ),
  burger_veg: (s) =>
    svg(
      <>
        <path d="M8 20c0-8 7-13 16-13s16 5 16 13Z" fill="#C9A06A" />
        <path d="M7 22c3 3 5-1 8 1.5s5-1.5 9 1 5-1.5 9 1 5-1.5 8-1.5v2H7Z" fill="#3ED36C" />
        <rect x="6" y="25" width="36" height="7" rx="3.5" fill="#6C8F3A" />
        <g fill="#8DB04E">
          <circle cx="14" cy="28.5" r="1.4" />
          <circle cx="22" cy="27.5" r="1.4" />
          <circle cx="31" cy="29" r="1.4" />
        </g>
        <rect x="7" y="32" width="34" height="3" rx="1.5" fill="#E5483C" />
        <path d="M8 36h32c0 3-3 6-6 6H14c-3 0-6-3-6-6Z" fill="#C9A06A" />
        <path d="M37 4c-5 0-8 3-8 7 5 0 8-3 8-7Z" fill={GREEN} />
      </>,
      s
    ),
  broccoli: (s) =>
    svg(
      <>
        <path d="M20 26h8l2 18h-12Z" fill="#8BC34A" />
        <path d="M24 30v12M21 32l-2 6M27 32l2 6" stroke="#6E9E38" strokeWidth="1.4" />
        <circle cx="15" cy="20" r="8" fill={DARK_GREEN} />
        <circle cx="33" cy="20" r="8" fill={DARK_GREEN} />
        <circle cx="24" cy="13" r="9" fill="#239A4A" />
        <circle cx="24" cy="24" r="7" fill="#239A4A" />
        <g fill="#3ED36C" opacity="0.7">
          <circle cx="20" cy="11" r="2" />
          <circle cx="12" cy="18" r="1.8" />
          <circle cx="31" cy="17" r="1.8" />
          <circle cx="26" cy="21" r="1.6" />
        </g>
      </>,
      s
    ),
  salad: (s) =>
    svg(
      <>
        <path d="M12 16c-2-5 2-9 7-8M36 16c2-5-2-9-7-8" fill="none" stroke={GREEN} strokeWidth="4" strokeLinecap="round" />
        <circle cx="16" cy="20" r="6" fill={GREEN} />
        <circle cx="32" cy="20" r="6" fill="#3ED36C" />
        <circle cx="24" cy="16" r="6.5" fill="#28A84F" />
        <circle cx="21" cy="22" r="3" fill="#E5483C" />
        <circle cx="29" cy="23" r="2.6" fill="#FFD23F" />
        <path d="M5 24h38c0 10-8 18-19 18S5 34 5 24Z" fill="#F4F1EA" />
        <path d="M5 24h38c0 2-1 4-1.5 5H6.5C6 28 5 26 5 24Z" fill="#DCD7CC" />
      </>,
      s
    ),
  egg: (s) =>
    svg(
      <>
        <path d="M8 22c-2-9 6-15 13-13 4-5 14-5 18 2 7 3 7 13 1 17 1 8-8 13-15 10-6 4-16 1-17-6-4-2-4-8 0-10Z" fill="#FFFFFF" />
        <circle cx="24" cy="24" r="8" fill="#FFB020" />
        <ellipse cx="21.5" cy="21.5" rx="2.4" ry="1.6" fill="#FFD77A" />
      </>,
      s
    ),
  sandwich: (s) =>
    svg(
      <>
        <path d="M6 30 24 10l18 20Z" fill="#E9C38A" />
        <path d="M9 30 24 13.5 39 30Z" fill="#F7E3BC" />
        <path d="M5 30h38v3H5Z" fill={GREEN} />
        <path d="M5 33h38v3.5H5Z" fill="#E87D8B" />
        <path d="M5 36.5h38v3H5Z" fill="#FFD23F" />
        <rect x="5" y="39.5" width="38" height="4" rx="1.5" fill="#E9C38A" />
      </>,
      s
    ),
  noodles: (s) =>
    svg(
      <>
        <path d="M30 3 20 24M38 5 26 25" stroke="#C99A62" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M6 22h36c0 11-8 20-18 20S6 33 6 22Z" fill="#E5483C" />
        <path d="M6 22h36c0 2 0 3-.5 4.5h-35C6 25 6 24 6 22Z" fill="#B8322A" />
        <ellipse cx="24" cy="22" rx="18" ry="4.5" fill="#F3C25A" />
        <path d="M11 22c3-3 5 2 8-1s5 2 8-1 5 2 8-1 3 1 4 1" stroke="#DDA43C" strokeWidth="1.4" fill="none" />
        <circle cx="16" cy="21" r="2.6" fill="#FFFFFF" />
        <circle cx="16" cy="21" r="1.2" fill="#FFB020" />
        <path d="M31 19.5l5 2" stroke={GREEN} strokeWidth="2" strokeLinecap="round" />
      </>,
      s
    ),
  taco: (s) =>
    svg(
      <>
        <path d="M5 36c0-12 9-22 19-22s19 10 19 22Z" fill="#F2B544" />
        <path d="M9 34c1-9 7-16 15-16s14 7 15 16" fill="none" stroke="#3ED36C" strokeWidth="4" strokeLinecap="round" />
        <path d="M12 33c2-6 6-10 12-10s10 4 12 10" fill="none" stroke="#8E4A1E" strokeWidth="4" strokeLinecap="round" />
        <circle cx="18" cy="26" r="2" fill="#E5483C" />
        <circle cx="28" cy="24" r="2" fill="#E5483C" />
        <circle cx="23" cy="28" r="1.6" fill="#FFF3D6" />
        <path d="M5 36h38" stroke="#D99A2E" strokeWidth="2.4" strokeLinecap="round" />
      </>,
      s
    ),
  cake: (s) =>
    svg(
      <>
        <path d="M6 22 38 12v10Z" fill="#FFF3D6" />
        <path d="M6 22h32v18H6Z" fill="#F7E3BC" />
        <rect x="6" y="27" width="32" height="3" fill="#C9712E" />
        <rect x="6" y="34" width="32" height="3" fill="#C9712E" />
        <path d="M38 12l4 2v20l-4 6V12Z" fill="#E9C38A" />
        <path d="M6 22c2 3 4 3 6 0s4 3 6 0 4 3 6 0 4 3 6 0 4 3 6 0" stroke="#FFFFFF" strokeWidth="2.4" fill="none" />
        <circle cx="30" cy="11" r="4" fill="#E5483C" />
        <path d="M30 7c1-2 3-3 5-3" stroke={DARK_GREEN} strokeWidth="1.4" fill="none" />
      </>,
      s
    ),
  pancakes: (s) =>
    svg(
      <>
        <ellipse cx="24" cy="40" rx="20" ry="5" fill="#ECECEC" />
        {[34, 28, 22].map((y) => (
          <g key={y}>
            <ellipse cx="24" cy={y + 2} rx="16" ry="4.5" fill="#C9712E" />
            <ellipse cx="24" cy={y} rx="16" ry="4.5" fill="#E9A54B" />
          </g>
        ))}
        <path d="M10 22c2 6 6 4 6 9M36 22c-1 5-4 3-4 8" stroke="#A85A12" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <ellipse cx="24" cy="21" rx="12" ry="3" fill="#A85A12" opacity="0.8" />
        <rect x="20" y="15" width="8" height="5" rx="1.5" fill="#FFE08A" />
      </>,
      s
    ),
  beans: (s) =>
    svg(
      <>
        {[[16, 18, -30, "#A8361F"], [30, 16, 20, "#C9542F"], [22, 30, 10, "#E9C38A"], [34, 31, -20, "#A8361F"], [12, 32, 40, "#E9C38A"]].map(([x, y, r, c], i) => (
          <g key={i} transform={`rotate(${r} ${x} ${y})`}>
            <path d={`M${x - 7} ${y}c0-5 4-7 7-6 3 0 4 3 7 2 3 0 2 7-3 9-4 2-11 1-11-5Z`} fill={c} />
          </g>
        ))}
      </>,
      s
    ),
  soup: (s) =>
    svg(
      <>
        <path d="M18 11c-2-2 2-4 0-6M25 11c-2-2 2-4 0-6M32 11c-2-2 2-4 0-6" stroke="#C8C8D0" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path d="M5 20h38c0 12-8 21-19 21S5 32 5 20Z" fill="#F4F1EA" />
        <ellipse cx="24" cy="20" rx="19" ry="5" fill="#E9A54B" />
        <circle cx="18" cy="20" r="1.6" fill={GREEN} />
        <circle cx="27" cy="19" r="1.4" fill="#E5483C" />
        <circle cx="31" cy="21" r="1.3" fill={GREEN} />
      </>,
      s
    ),
  coffee: (s) =>
    svg(
      <>
        <path d="M19 10c-2-2 2-4 0-6M26 10c-2-2 2-4 0-6" stroke="#C8C8D0" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <ellipse cx="24" cy="40" rx="18" ry="4" fill="#ECECEC" />
        <path d="M9 16h26v12c0 7-6 12-13 12S9 35 9 28Z" fill="#FFFFFF" />
        <path d="M35 19h3a5 5 0 0 1 0 10h-3" stroke="#FFFFFF" strokeWidth="3" fill="none" />
        <ellipse cx="22" cy="16" rx="13" ry="3" fill="#6B3A1E" />
      </>,
      s
    ),
  curry: (s) =>
    svg(
      <>
        <ellipse cx="24" cy="31" rx="20" ry="10" fill="#C9852E" />
        <ellipse cx="24" cy="29" rx="16" ry="7.5" fill="#E07B1F" />
        <g fill="#F6C66B">
          <circle cx="18" cy="28" r="2.4" />
          <circle cx="27" cy="27" r="2.6" />
          <circle cx="23" cy="31" r="2.2" />
        </g>
        <path d="M30 31c2-1 3-3 3-5" stroke={GREEN} strokeWidth="2" strokeLinecap="round" />
        <path d="M4 14c8-6 18-6 22 0-5 5-17 5-22 0Z" fill="#F3D9A4" />
        <g fill="#D9B270">
          <circle cx="10" cy="13" r="1" />
          <circle cx="16" cy="12" r="1" />
          <circle cx="21" cy="14" r="1" />
        </g>
      </>,
      s
    ),
  mushroom: (s) =>
    svg(
      <>
        <path d="M18 26h12l2 14c0 3-3 4-8 4s-8-1-8-4Z" fill="#F4EEE4" />
        <path d="M5 25C5 14 14 6 24 6s19 8 19 19c0 2-2 3-4 3H9c-2 0-4-1-4-3Z" fill="#B5764A" />
        <g fill="#E6B98F">
          <circle cx="16" cy="16" r="2.6" />
          <circle cx="29" cy="13" r="2" />
          <circle cx="34" cy="21" r="2.3" />
          <circle cx="22" cy="22" r="1.6" />
        </g>
      </>,
      s
    ),
  onion: (s) =>
    svg(
      <>
        <path d="M24 6c2 5 9 9 13 15 5 9-1 21-13 21S6 30 11 21c4-6 11-10 13-15Z" fill="#C38BBE" />
        <path d="M24 10c0 6-6 10-8 16-2 7 2 13 8 14" stroke="#A56BA0" strokeWidth="1.6" fill="none" />
        <path d="M24 10c0 6 6 10 8 16 2 7-2 13-8 14" stroke="#A56BA0" strokeWidth="1.6" fill="none" />
        <path d="M24 6V2M22 2l2-1 2 1" stroke="#7E9A3A" strokeWidth="2" strokeLinecap="round" />
        <path d="M18 42l-2 4M24 42v4M30 42l2 4" stroke="#D9C4A0" strokeWidth="1.4" strokeLinecap="round" />
      </>,
      s
    ),
  chili: (s) =>
    svg(
      <>
        <path d="M33 13c5 3 5 11 0 18-6 9-17 14-26 12 9-4 15-11 17-20 2-7 5-12 9-10Z" fill="#E5483C" />
        <path d="M30 17c-1 6-4 12-10 17" stroke="#FF8A7A" strokeWidth="1.8" fill="none" strokeLinecap="round" opacity="0.8" />
        <path d="M32 13c0-4 2-7 6-8" stroke={DARK_GREEN} strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <path d="M28 14c2-3 7-3 9 0-3 2-6 2-9 0Z" fill={GREEN} />
      </>,
      s
    ),
  cheese: (s) =>
    svg(
      <>
        <path d="M5 22 34 9l9 13Z" fill="#FFE07A" />
        <path d="M5 22h38v16H5Z" fill="#FFC531" />
        <g fill="#E8A91E">
          <circle cx="13" cy="29" r="3" />
          <circle cx="26" cy="33" r="2.2" />
          <circle cx="35" cy="27" r="2.6" />
          <circle cx="20" cy="17.5" r="1.8" />
        </g>
      </>,
      s
    ),
  milk: (s) =>
    svg(
      <>
        <path d="M16 4h16v6l4 7v25a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3V17l4-7Z" fill="#F4F6FA" />
        <path d="M12 22h24v12H12Z" fill="#5BA8E0" />
        <path d="M16 4h16v4H16Z" fill="#3D86C0" />
        <path d="M20 28c1.5-3 6.5-3 8 0" stroke="#FFFFFF" strokeWidth="2" fill="none" strokeLinecap="round" />
      </>,
      s
    ),
  eggplant: (s) =>
    svg(
      <>
        <path d="M33 14c6 6 4 16-4 23-8 7-19 8-22 2-3-7 5-10 9-16 4-7 11-15 17-9Z" fill="#6B3A8E" />
        <path d="M14 34c3-1 6-4 8-8" stroke="#9A6BC0" strokeWidth="2" fill="none" strokeLinecap="round" />
        <path d="M28 12c3-3 8-3 10 0l-2 6c-3-3-6-3-8-6Z" fill={GREEN} />
        <path d="M35 9l4-5" stroke={DARK_GREEN} strokeWidth="2.6" strokeLinecap="round" />
      </>,
      s
    ),
  pepper: (s) =>
    svg(
      <>
        <path d="M24 14c-4-3-12-2-14 5-2 8 1 19 7 22 3 2 5 0 7-1 2 1 4 3 7 1 6-3 9-14 7-22-2-7-10-8-14-5Z" fill={GREEN} />
        <path d="M24 16c-1 8-1 16 0 24" stroke={DARK_GREEN} strokeWidth="1.6" />
        <path d="M17 18c-2 5-2 12 0 17" stroke="#6EE08F" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <path d="M24 14c0-4 2-7 5-8" stroke={DARK_GREEN} strokeWidth="2.6" fill="none" strokeLinecap="round" />
      </>,
      s
    ),
  olive: (s) =>
    svg(
      <>
        <path d="M12 6c8 4 14 12 18 22" stroke="#7A5A2E" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <path d="M18 10c-4-4-10-3-12 0 4 3 9 3 12 0Z" fill={GREEN} />
        <ellipse cx="18" cy="31" rx="8" ry="10" transform="rotate(-25 18 31)" fill="#5E7A2E" />
        <ellipse cx="32" cy="30" rx="8" ry="10" transform="rotate(20 32 30)" fill="#7E9A3A" />
        <ellipse cx="33" cy="29" rx="2.4" ry="3" fill="#E5483C" />
        <ellipse cx="15" cy="27" rx="2" ry="3" transform="rotate(-25 15 27)" fill="#A5C25A" opacity="0.6" />
      </>,
      s
    ),
  garlic: (s) =>
    svg(
      <>
        <path d="M24 6c1 6 12 10 15 18 3 10-5 18-15 18S6 34 9 24c3-8 14-12 15-18Z" fill="#F4EEE4" />
        <path d="M24 9c-2 8-8 13-7 22 0 6 3 10 7 11M24 9c2 8 8 13 7 22 0 6-3 10-7 11" stroke="#DCD3C2" strokeWidth="1.6" fill="none" />
        <path d="M24 6V2" stroke="#C8BFA8" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M18 42l-1 3M24 42v3M30 42l1 3" stroke="#C8BFA8" strokeWidth="1.4" strokeLinecap="round" />
      </>,
      s
    ),
  avocado: (s) =>
    svg(
      <>
        <path d="M24 4c6 0 9 7 11 13 3 8 8 12 6 19-2 6-9 9-17 9S9 42 7 36c-2-7 3-11 6-19 2-6 5-13 11-13Z" fill="#3E6B2B" />
        <path d="M24 8c5 0 7 6 9 11 2 7 7 10 5 16-1 5-7 7-14 7s-13-2-14-7c-2-6 3-9 5-16 2-5 4-11 9-11Z" fill="#C9E07A" />
        <circle cx="24" cy="31" r="7" fill="#8E5A2E" />
        <circle cx="22" cy="29" r="2" fill="#B07A48" />
      </>,
      s
    ),
  book: (s) =>
    svg(
      <>
        <path d="M24 12c-5-4-12-5-19-4v30c7-1 14 0 19 4Z" fill="#FFB020" />
        <path d="M24 12c5-4 12-5 19-4v30c-7-1-14 0-19 4Z" fill="#FFC85A" />
        <path d="M9 14c4 0 8 1 11 3M9 20c4 0 8 1 11 3M9 26c4 0 8 1 11 3M28 17c3-2 7-3 11-3M28 23c3-2 7-3 11-3M28 29c3-2 7-3 11-3" stroke="#B9752C" strokeWidth="1.4" strokeLinecap="round" opacity="0.7" />
        <path d="M24 12v30" stroke="#B9752C" strokeWidth="1.6" />
      </>,
      s
    ),
  chef_hat: (s) =>
    svg(
      <>
        <path d="M13 28c-6 0-9-5-7-10 2-4 6-5 9-4 1-5 5-8 9-8s8 3 9 8c3-1 7 0 9 4 2 5-1 10-7 10Z" fill="#FFFFFF" />
        <path d="M13 28h22v10a2 2 0 0 1-2 2H15a2 2 0 0 1-2-2Z" fill="#ECECEC" />
        <path d="M19 30v8M24 30v8M29 30v8" stroke="#D0D0D6" strokeWidth="1.6" />
      </>,
      s
    ),
  flame: (s) =>
    svg(
      <>
        <path d="M24 3c2 8 12 12 12 24 0 9-6 16-12 16S12 36 12 27c0-6 3-9 5-12 1 4 3 6 5 6-1-7 0-13 2-18Z" fill="#FF5A36" />
        <path d="M24 20c1 5 7 8 7 14 0 5-3 8-7 8s-7-3-7-8c0-3 2-5 3-7 1 2 2 3 3 3 0-4 0-7 1-10Z" fill="#FFB020" />
        <path d="M24 32c0 3 3 4 3 6s-1 3-3 3-3-1-3-3 3-3 3-6Z" fill="#FFE08A" />
      </>,
      s
    ),
  stopwatch: (s) =>
    svg(
      <>
        <rect x="20" y="3" width="8" height="4" rx="1.5" fill="#8B8B96" />
        <path d="M24 7v4M36 12l3-3" stroke="#8B8B96" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="24" cy="27" r="17" fill="#3FB5FF" />
        <circle cx="24" cy="27" r="13.5" fill="#F4F6FA" />
        <path d="M24 27V17" stroke="#1B1B20" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M24 27l6 4" stroke="#E5483C" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M24 14a13 13 0 0 1 11 6L24 27Z" fill="#3FB5FF" opacity="0.35" />
        <circle cx="24" cy="27" r="2" fill="#1B1B20" />
      </>,
      s
    ),
  basket: (s) =>
    svg(
      <>
        <path d="M14 20c0-8 4-13 10-13s10 5 10 13" stroke="#B9752C" strokeWidth="2.6" fill="none" />
        <circle cx="17" cy="19" r="5" fill="#E5483C" />
        <path d="M26 20c0-5 3-9 8-10-1 5-3 8-8 10Z" fill={GREEN} />
        <circle cx="31" cy="20" r="4.4" fill="#FFB020" />
        <path d="M5 21h38l-4 21H9Z" fill="#C9852E" />
        <path d="M7 27h34M8 33h32M9 39h30M15 21l2 21M24 21v21M33 21l-2 21" stroke="#A2651F" strokeWidth="1.4" />
      </>,
      s
    ),
  bulb: (s) =>
    svg(
      <>
        <path d="M24 4a14 14 0 0 0-8 25c2 2 3 4 3 6h10c0-2 1-4 3-6A14 14 0 0 0 24 4Z" fill="#FFD23F" />
        <path d="M19 20c0-3 2-6 5-6" stroke="#FFF2A8" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <rect x="18" y="35" width="12" height="4" rx="1.5" fill="#B5B5BE" />
        <rect x="19" y="39" width="10" height="3.5" rx="1.5" fill="#8B8B96" />
        <path d="M22 44h4" stroke="#8B8B96" strokeWidth="2" strokeLinecap="round" />
      </>,
      s
    ),
  bread: (s) =>
    svg(
      <>
        <path d="M5 30c0-10 9-17 19-17s19 7 19 17c0 6-4 10-10 10H15C9 40 5 36 5 30Z" fill="#C9712E" />
        <path d="M8 30c0-8 7-14 16-14s16 6 16 14" fill="#E9A54B" />
        <path d="M14 22l4 5M22 18l4 6M31 20l3 6" stroke="#F7D69A" strokeWidth="2.6" strokeLinecap="round" />
      </>,
      s
    ),
  globe: (s) =>
    svg(
      <>
        <circle cx="24" cy="24" r="19" fill="#3FB5FF" />
        <path d="M15 10c4 1 6 4 5 7s-5 3-6 6 2 6 0 9-6 1-7-2c-2-7 1-16 8-20ZM29 8c4 1 9 5 11 10-3 0-6-1-7 2s2 5 0 8-6 2-7 6 1 8-1 9c-2-3-2-7-4-10s-1-6 2-8 6-1 6-5-3-5 0-12Z" fill="#3ED36C" />
        <circle cx="24" cy="24" r="19" fill="none" stroke="#1F8AD0" strokeWidth="1.6" />
      </>,
      s
    ),
  wine: (s) =>
    svg(
      <>
        <rect x="8" y="14" width="10" height="28" rx="4" fill="#5E1A2A" />
        <rect x="10" y="4" width="6" height="12" rx="2" fill="#5E1A2A" />
        <rect x="9" y="24" width="8" height="9" rx="1.5" fill="#F4EEE4" />
        <path d="M26 10h16c0 9-3 15-8 15s-8-6-8-15Z" fill="#F4F6FA" opacity="0.35" />
        <path d="M27 15h14c-1 6-3 10-7 10s-6-4-7-10Z" fill="#B0233A" />
        <path d="M34 25v13M28 40h12" stroke="#C8C8D0" strokeWidth="2.4" strokeLinecap="round" />
      </>,
      s
    ),
  takeout: (s) =>
    svg(
      <>
        <path d="M16 12c0-6 3-9 8-9s8 3 8 9" stroke="#C8C8D0" strokeWidth="2" fill="none" />
        <path d="M9 14h30l-4 30H13Z" fill="#F4F1EA" />
        <path d="M9 14l7 6h16l7-6Z" fill="#DCD7CC" />
        <path d="M18 30c3-2 9-2 12 0-1 5-11 5-12 0Z" fill="#E5483C" />
        <path d="M20 26h8" stroke="#E5483C" strokeWidth="1.6" />
      </>,
      s
    ),
  wrap: (s) =>
    svg(
      <>
        <path d="M14 6c8-2 18 2 22 10l-8 28c-6 1-12-1-16-5Z" fill="#F2DDA8" />
        <ellipse cx="25" cy="11" rx="11" ry="6" transform="rotate(20 25 11)" fill="#E9C38A" />
        <ellipse cx="25" cy="11" rx="8.5" ry="4" transform="rotate(20 25 11)" fill="#8E4A1E" />
        <circle cx="21" cy="10" r="1.8" fill={GREEN} />
        <circle cx="28" cy="12" r="1.8" fill="#E5483C" />
        <circle cx="25" cy="9" r="1.4" fill="#FFF3D6" />
        <path d="M13 30c6 3 13 3 19 1l-2 9c-6 2-12 1-17-3Z" fill="#E5483C" opacity="0.85" />
      </>,
      s
    ),
  spritz: (s) =>
    svg(
      <>
        <path d="M12 10h24l-2 20c-1 5-5 8-10 8s-9-3-10-8Z" fill="#F4F6FA" opacity="0.3" />
        <path d="M13 17h22l-1 13c-1 4-5 7-10 7s-9-3-10-7Z" fill="#FF7A1A" />
        <circle cx="30" cy="15" r="6" fill="#FFB020" />
        <circle cx="30" cy="15" r="4" fill="#FFD27A" />
        <path d="M30 11v8M26 15h8" stroke="#FFB020" strokeWidth="1" />
        <path d="M24 38v6M17 45h14" stroke="#C8C8D0" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M18 4l6 18" stroke="#3ED36C" strokeWidth="2" strokeLinecap="round" />
      </>,
      s
    ),
  gelato: (s) =>
    svg(
      <>
        <path d="M15 24h18l-9 21Z" fill="#E9A54B" />
        <path d="M17 27l12 6M19 33l8 4M31 27l-12 6" stroke="#C9712E" strokeWidth="1.2" />
        <circle cx="18" cy="20" r="7" fill="#FFB6C8" />
        <circle cx="30" cy="20" r="7" fill="#C9E07A" />
        <circle cx="24" cy="11" r="7.5" fill="#8E5A2E" />
        <circle cx="22" cy="9" r="1.8" fill="#B07A48" />
      </>,
      s
    ),
  cloche: (s) =>
    svg(
      <>
        <circle cx="24" cy="9" r="3" fill="#D0D0D6" />
        <path d="M6 34c0-11 8-20 18-20s18 9 18 20Z" fill="#D0D0D6" />
        <path d="M11 30c1-7 6-12 12-13" stroke="#FFFFFF" strokeWidth="2.6" fill="none" strokeLinecap="round" opacity="0.8" />
        <rect x="3" y="34" width="42" height="4" rx="2" fill="#A8A8B2" />
        <path d="M39 6l1 2.4 2.4 1-2.4 1-1 2.4-1-2.4-2.4-1 2.4-1Z" fill="#FFD23F" />
      </>,
      s
    ),
  scooter: (s) =>
    svg(
      <>
        <rect x="26" y="10" width="14" height="12" rx="2" fill="#E5483C" />
        <path d="M30 14h6" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M8 34h22c2-6 5-10 10-10" stroke="#3A3A44" strokeWidth="4" fill="none" strokeLinecap="round" />
        <path d="M14 24h12v10H12Z" fill="#3FB5FF" />
        <path d="M10 18h6l2 6" stroke="#3A3A44" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <circle cx="12" cy="37" r="5" fill="#1B1B20" />
        <circle cx="12" cy="37" r="2" fill="#8B8B96" />
        <circle cx="38" cy="37" r="5" fill="#1B1B20" />
        <circle cx="38" cy="37" r="2" fill="#8B8B96" />
      </>,
      s
    ),
  tape: (s) =>
    svg(
      <>
        <circle cx="20" cy="22" r="15" fill="#FFB020" />
        <circle cx="20" cy="22" r="5" fill="#B9752C" />
        <path d="M20 37h24v8H20Z" fill="#FFD23F" />
        {[24, 28, 32, 36, 40].map((x, i) => (
          <path key={x} d={`M${x} 37v${i % 2 ? 3 : 5}`} stroke="#B9752C" strokeWidth="1.3" />
        ))}
      </>,
      s
    ),
  dumbbell: (s) =>
    svg(
      <>
        <rect x="14" y="22" width="20" height="4" rx="2" fill="#8B8B96" />
        <rect x="5" y="13" width="6" height="22" rx="2.5" fill="#E5483C" />
        <rect x="10" y="16" width="5" height="16" rx="2" fill="#B8322A" />
        <rect x="37" y="13" width="6" height="22" rx="2.5" fill="#E5483C" />
        <rect x="33" y="16" width="5" height="16" rx="2" fill="#B8322A" />
      </>,
      s
    ),
  coin: (s) =>
    svg(
      <>
        <circle cx="24" cy="24" r="19" fill="#E8A91E" />
        <circle cx="24" cy="24" r="15" fill="#FFC531" />
        <text x="24" y="31.5" textAnchor="middle" fontSize="21" fontWeight="900" fill="#B9752C" fontFamily="system-ui, sans-serif">€</text>
      </>,
      s
    ),
  // Eating out: a little restaurant with a striped awning.
  eat_out: (s) =>
    svg(
      <>
        <rect x="7" y="20" width="34" height="23" rx="2" fill="#F4EEE4" />
        <rect x="11" y="25" width="15" height="11" rx="1.5" fill="#2B2B33" />
        <rect x="12.5" y="26.5" width="12" height="8" rx="1" fill="#FFC85A" opacity="0.85" />
        <rect x="30" y="26" width="8" height="17" rx="1.5" fill="#8E4A1E" />
        <circle cx="36" cy="35" r="0.9" fill="#FFD23F" />
        <path d="M4 12h40v6c0 3-2.5 5-5 5s-5-2-5-5c0 3-2.5 5-5 5s-5-2-5-5c0 3-2.5 5-5 5s-5-2-5-5c0 3-2.5 5-5 5S4 21 4 18Z" fill="#E5483C" />
        <path d="M9 12h5v6.5c0 2.6-2.2 4.5-2.5 4.5S9 21 9 18.5ZM19 12h5v6.5c0 2.6-2.2 4.5-2.5 4.5S19 21 19 18.5ZM29 12h5v6.5c0 2.6-2.2 4.5-2.5 4.5S29 21 29 18.5ZM39 12h5v6c0 2-1 3.6-2.5 4.4C40 22 39 20.8 39 18.5Z" fill="#FFFFFF" />
        <rect x="4" y="8" width="40" height="5" rx="2.5" fill="#B8322A" />
      </>,
      s
    ),
  // Cooking at home: a steaming pot.
  home_cook: (s) =>
    svg(
      <>
        <path d="M17 11c-2.5-2.5 2.5-4.5 0-7M24 11c-2.5-2.5 2.5-4.5 0-7M31 11c-2.5-2.5 2.5-4.5 0-7" stroke="#C8C8D0" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <rect x="21" y="13" width="6" height="3" rx="1.5" fill="#B9752C" />
        <path d="M8 18h32a2 2 0 0 1 0 4H8a2 2 0 0 1 0-4Z" fill="#E09A1C" />
        <path d="M4 26h5M39 26h5" stroke="#B9752C" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M9 22h30v14c0 4-3 7-7 7H16c-4 0-7-3-7-7Z" fill="#FFB020" />
        <path d="M13 26v10c0 2 1 3 3 3" stroke="#FFD27A" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </>,
      s
    ),
  // A bit of both: a pan and a takeaway box.
  mix_meals: (s) =>
    svg(
      <>
        <path d="M22 18h10" stroke="#3A3A44" strokeWidth="3.2" strokeLinecap="round" />
        <ellipse cx="12" cy="19" rx="11" ry="5.5" fill="#3A3A44" />
        <ellipse cx="12" cy="17.8" rx="9" ry="3.8" fill="#FFB020" />
        <circle cx="9" cy="17.5" r="1.6" fill="#E5483C" />
        <circle cx="15" cy="17" r="1.4" fill={GREEN} />
        <path d="M27 28c0-4 2-7 6.5-7s6.5 3 6.5 7" stroke="#C8C8D0" strokeWidth="1.8" fill="none" />
        <path d="M22 28h23l-3 17H25Z" fill="#F4F1EA" />
        <path d="M22 28l5 4h13l5-4Z" fill="#DCD7CC" />
        <path d="M29 38c2.5-2 6.5-2 9 0-1 4-8 4-9 0Z" fill="#2BD36B" />
      </>,
      s
    ),
  // Burger patty on a plate, with a side.
  patty: (s) =>
    svg(
      <>
        <ellipse cx="24" cy="30" rx="21" ry="12" fill="#ECECEC" />
        <ellipse cx="18" cy="28" rx="11" ry="6.5" fill="#5A2E17" />
        <ellipse cx="18" cy="26.5" rx="10" ry="5" fill="#7A3E1F" />
        <path d="M11 25c3 1 6 1 9-1M13 28c3 1 7 1 10-1" stroke="#9A5A30" strokeWidth="1.3" fill="none" strokeLinecap="round" />
        {[29, 32, 35, 38].map((x, i) => (
          <rect key={x} x={x} y={22 + (i % 2) * 2} width="2.6" height="12" rx="1" fill={i % 2 ? "#FFC531" : "#FFD860"} transform={`rotate(${i * 8 - 12} ${x} 30)`} />
        ))}
        <circle cx="23" cy="36" r="2.4" fill={GREEN} />
        <circle cx="27" cy="37" r="2" fill="#3ED36C" />
      </>,
      s
    ),
  // Barbecue: kettle grill with sausages.
  grill: (s) =>
    svg(
      <>
        <path d="M15 8c-2-2 2-3 0-5M24 8c-2-2 2-3 0-5M33 8c-2-2 2-3 0-5" stroke="#C8C8D0" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <rect x="9" y="12" width="13" height="5" rx="2.5" fill="#C9542F" />
        <rect x="25" y="11" width="14" height="5" rx="2.5" fill="#A23A22" />
        <rect x="14" y="16" width="20" height="4" rx="2" fill="#8E4A1E" />
        <path d="M4 20h40" stroke="#8B8B96" strokeWidth="2" strokeLinecap="round" />
        <path d="M5 21h38c0 9-8 15-19 15S5 30 5 21Z" fill="#2B2B33" />
        <path d="M14 33l-5 11M34 33l5 11M24 36v8" stroke="#3A3A44" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M14 27c2 1 4 1 6 0M28 27c2 1 4 1 6 0" stroke="#E5483C" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
      </>,
      s
    ),
  // Tartare with a yolk on top.
  tartare: (s) =>
    svg(
      <>
        <ellipse cx="24" cy="31" rx="21" ry="12" fill="#ECECEC" />
        <ellipse cx="24" cy="30" rx="12" ry="6.5" fill="#A8231B" />
        <path d="M12 28v2c0 3.6 5.4 6.5 12 6.5s12-2.9 12-6.5v-2" fill="#8A1C15" />
        <ellipse cx="24" cy="27" rx="12" ry="6" fill="#C9302C" />
        <g fill="#E5574A">
          <circle cx="17" cy="27" r="1.2" />
          <circle cx="30" cy="26" r="1.2" />
          <circle cx="22" cy="30" r="1" />
          <circle cx="28" cy="29.5" r="1" />
        </g>
        <circle cx="24" cy="24.5" r="3.6" fill="#FFB020" />
        <circle cx="23" cy="23.5" r="1.1" fill="#FFD77A" />
        <path d="M35 34l4 3M37 33l3 2" stroke={GREEN} strokeWidth="1.8" strokeLinecap="round" />
      </>,
      s
    ),
  pin: (s) =>
    svg(
      <>
        <path d="M24 44c-1-6-14-14-14-26a14 14 0 0 1 28 0c0 12-13 20-14 26Z" fill="#E64646" />
        <circle cx="24" cy="18" r="5.5" fill="#FFFFFF" />
      </>,
      s
    ),
  ok: (s) =>
    svg(
      <>
        <circle cx="24" cy="24" r="19" fill="#2BD36B" />
        <path d="M15 24.5l6 6 12-13" stroke="#06210F" strokeWidth="4.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>,
      s
    ),
  compass: (s) =>
    svg(
      <>
        <circle cx="24" cy="24" r="19" fill="#2B2B33" />
        <circle cx="24" cy="24" r="16" fill="#F4F6FA" />
        <path d="M24 10l5 14h-10Z" fill="#E5483C" />
        <path d="M24 38l-5-14h10Z" fill="#8B8B96" />
        <circle cx="24" cy="24" r="2.2" fill="#2B2B33" />
      </>,
      s
    ),
});

// Follow-up dishes: fish, rice, world food, bakery, sweets.
const PLATE = "#ECECEC";
const plate = (rx = 21, ry = 11, cy = 31) => <ellipse cx="24" cy={cy} rx={rx} ry={ry} fill={PLATE} />;
const NOODLE = "#F3C25A";
Object.assign(ICONS, {
  pasta_mare: (s) =>
    svg(
      <>
        {plate()}
        <ellipse cx="24" cy="29" rx="15" ry="8" fill={NOODLE} />
        <path d="M11 29c4-4 7 3 11-1s7 3 11-1 4 1 4 1M13 32c4-3 7 2 11-1s7 2 10-1" stroke="#DDA43C" strokeWidth="1.5" fill="none" strokeLinecap="round" />
        <path d="M12 25c1-4 6-5 8-2-1 3-6 4-8 2Z" fill="#2B2B48" />
        <path d="M13 24.5c2-1 4-1 6-.5" stroke="#FF9A6B" strokeWidth="1.4" />
        <path d="M27 21c3-2 7-1 8 2-2 2-6 2-8-2Z" fill="#E8DCC8" />
        <path d="M28 21.5l5 1.5M29 20.5l3 2.5" stroke="#B9A88A" strokeWidth="0.9" />
        <path d="M18 31c2-3 6-3 7 0-2 2-5 2-7 0Z" fill="#FF8A5B" />
        <circle cx="31" cy="30" r="1.3" fill={BASIL} />
        <circle cx="22" cy="27" r="1" fill={BASIL} />
      </>,
      s
    ),
  ravioli: (s) =>
    svg(
      <>
        {plate()}
        {[[15, 27], [26, 24], [22, 34], [33, 31]].map(([x, y], i) => (
          <g key={i}>
            <rect x={x - 6} y={y - 5} width="12" height="10" rx="2" fill="#F6D77A" stroke="#E2B44A" strokeWidth="1.2" strokeDasharray="1.6 1.2" />
            <ellipse cx={x} cy={y} rx="3" ry="2.4" fill="#F9E6A8" />
          </g>
        ))}
        <circle cx="29" cy="28" r="1.4" fill={BASIL} />
      </>,
      s
    ),
  oyster: (s) =>
    svg(
      <>
        {plate(21, 11, 32)}
        <path d="M7 28c2-7 10-11 17-9 6 2 9 7 7 12-3 6-14 7-20 4-3-2-5-4-4-7Z" fill="#8E8A80" />
        <path d="M10 28c2-5 8-7 13-6 4 1 6 4 5 8-2 4-10 5-14 3-3-1-4-3-4-5Z" fill="#E9E4DA" />
        <ellipse cx="18" cy="28" rx="5" ry="3" fill="#CFC4AE" />
        <path d="M34 22c3 0 6 2 6 5s-2 4-5 4" fill="#FFE07A" />
        <path d="M33 22c4-1 8 2 7 6" stroke="#E8B91E" strokeWidth="1.4" fill="none" />
      </>,
      s
    ),
  fish_grill: (s) =>
    svg(
      <>
        {plate()}
        <path d="M7 29c5-6 12-8 19-7 4 1 7 3 9 7-2 4-5 6-9 7-7 1-14-1-19-7Z" fill="#C9852E" />
        <path d="M35 29l7-6v12Z" fill="#A86A1E" />
        <path d="M15 24l3 10M21 23l3 12M27 23l3 11" stroke="#6B3A12" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="11" cy="27.5" r="1.4" fill="#2B1A0A" />
        <path d="M33 36c3 0 6 1 7 4-3 1-6 0-7-4Z" fill="#FFE07A" />
        <circle cx="13" cy="37" r="1.6" fill={BASIL} />
      </>,
      s
    ),
  fritto_misto: (s) =>
    svg(
      <>
        <path d="M8 18h32L30 45h-12Z" fill="#E5E1D6" />
        <path d="M8 18h32l-2 5H10Z" fill="#CFC8B8" />
        <circle cx="16" cy="13" r="5.5" fill="none" stroke="#E9A54B" strokeWidth="3.6" />
        <circle cx="29" cy="11" r="5" fill="none" stroke="#D78A2E" strokeWidth="3.4" />
        <path d="M20 19c0-6 4-10 9-9 3 0 5 3 4 6" stroke="#F2B544" strokeWidth="4" fill="none" strokeLinecap="round" />
        <path d="M33 16l4-5M34 17l5-3" stroke="#FF8A5B" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M38 22c3 0 5 2 5 4" stroke="#FFE07A" strokeWidth="3" strokeLinecap="round" />
      </>,
      s
    ),
  mussels: (s) =>
    svg(
      <>
        {plate()}
        {[[15, 28, -25], [27, 25, 15], [22, 35, 70], [33, 33, -40]].map(([x, y, r], i) => (
          <g key={i} transform={`rotate(${r} ${x} ${y})`}>
            <ellipse cx={x} cy={y} rx="7.5" ry="4" fill="#24233A" />
            <ellipse cx={x + 1} cy={y} rx="5" ry="2.4" fill="#FF9A6B" />
          </g>
        ))}
        <circle cx="25" cy="30" r="1.4" fill={BASIL} />
        <circle cx="19" cy="23" r="1.1" fill={BASIL} />
      </>,
      s
    ),
  rice_bowl: (s) =>
    svg(
      <>
        <path d="M30 4 22 20M38 6 27 21" stroke="#C99A62" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M8 22c0-5 7-9 16-9s16 4 16 9Z" fill="#FFFFFF" />
        <g fill="#E6E2D8">
          {[[14, 19], [19, 16], [25, 15], [30, 18], [21, 20], [27, 20], [34, 20]].map(([x, y], i) => (
            <ellipse key={i} cx={x} cy={y} rx="1.6" ry="0.9" />
          ))}
        </g>
        <path d="M5 22h38c0 11-8 20-19 20S5 33 5 22Z" fill="#3FB5FF" />
        <path d="M5 22h38c0 2-.2 3-.6 4.5H5.6C5.2 25 5 24 5 22Z" fill="#1F8AD0" />
        <path d="M14 33c3 2 6 2 10 0s7-2 10 0" stroke="#A8DCFF" strokeWidth="2" fill="none" strokeLinecap="round" />
      </>,
      s
    ),
  salmon: (s) =>
    svg(
      <>
        <path d="M6 30c2-9 12-15 24-14 8 1 13 5 12 10-1 6-9 11-20 11-10 0-17-2-16-7Z" fill="#FF8A5B" />
        <path d="M14 22c2 4 2 10 0 14M21 19c3 5 3 12 0 17M29 18c3 5 3 12 0 18M36 20c2 4 2 9 0 13" stroke="#FFC9AE" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <path d="M6 30c1 4 7 7 16 7 11 0 19-5 20-11-6 6-24 8-36 4Z" fill="#E9683C" />
      </>,
      s
    ),
  tuna: (s) =>
    svg(
      <>
        {[12, 21, 30].map((x, i) => (
          <g key={x}>
            <rect x={x - 3} y={14 + (i % 2) * 3} width="11" height="20" rx="2.5" fill="#C9304A" />
            <rect x={x - 3} y={14 + (i % 2) * 3} width="2.6" height="20" rx="1.2" fill="#8A1C2E" />
            <path d={`M${x + 1} ${18 + (i % 2) * 3}l4 3M${x + 1} ${24 + (i % 2) * 3}l4 3`} stroke="#E8607A" strokeWidth="1.2" />
          </g>
        ))}
        <circle cx="38" cy="36" r="3" fill={GREEN} />
      </>,
      s
    ),
  caesar: (s) =>
    svg(
      <>
        <path d="M5 24h38c0 10-8 18-19 18S5 34 5 24Z" fill="#F4F1EA" />
        <path d="M9 22c0-6 5-10 10-9 1-4 8-5 11-1 5-1 9 3 9 8" fill="#7CC36A" />
        <path d="M14 20c2-3 5-4 8-3M27 17c3 0 6 2 7 5" stroke="#B4E09A" strokeWidth="2" fill="none" strokeLinecap="round" />
        <rect x="15" y="19" width="6" height="5" rx="1.2" fill="#F2C76A" />
        <rect x="27" y="20" width="5" height="4.5" rx="1.2" fill="#F2C76A" />
        <path d="M21 22c2-2 5-2 6 0-1 2-5 2-6 0Z" fill="#E0A35C" />
        <path d="M10 24c4-1 7 1 11 0s9 1 12 0 6 1 7 0" stroke="#FFF7E0" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      </>,
      s
    ),
  caprese: (s) =>
    svg(
      <>
        {plate()}
        {[[12, 30, 0], [19, 26, 1], [26, 31, 0], [33, 27, 1], [37, 33, 0]].map(([x, y, t], i) => (
          <circle key={i} cx={x} cy={y} r="5.5" fill={t ? "#E5483C" : "#FFFFFF"} stroke={t ? "#C9302C" : "#E6E2D8"} strokeWidth="1" />
        ))}
        <ellipse cx="20" cy="33" rx="3" ry="1.6" fill={BASIL} transform="rotate(-20 20 33)" />
        <ellipse cx="31" cy="24" rx="3" ry="1.6" fill={BASIL} transform="rotate(25 31 24)" />
      </>,
      s
    ),
  veg_grill: (s) =>
    svg(
      <>
        {plate()}
        <ellipse cx="17" cy="28" rx="10" ry="4.5" fill="#6B3A8E" transform="rotate(-12 17 28)" />
        <ellipse cx="17" cy="28" rx="8" ry="3" fill="#E9D7A8" transform="rotate(-12 17 28)" />
        <ellipse cx="30" cy="32" rx="10" ry="4" fill="#3E8A2E" transform="rotate(10 30 32)" />
        <ellipse cx="30" cy="32" rx="8.4" ry="2.8" fill="#D4E8A0" transform="rotate(10 30 32)" />
        <path d="M30 22c3-3 8-2 10 1-2 3-7 3-10-1Z" fill="#E5483C" />
        <path d="M12 26l2 4M17 25l2 4M22 24l2 4M26 30l2 4M31 30l2 4M36 31l2 4" stroke="#5A3A1A" strokeWidth="1.4" strokeLinecap="round" opacity="0.7" />
      </>,
      s
    ),
  parmigiana: (s) =>
    svg(
      <>
        <rect x="5" y="16" width="38" height="24" rx="4" fill="#E9E4DA" />
        <rect x="8" y="19" width="32" height="18" rx="2.5" fill="#C9302C" />
        <path d="M8 25h32M8 31h32" stroke="#6B3A8E" strokeWidth="2.4" />
        <path d="M8 22c4 2 8-1 12 1s8-1 12 1 6 0 8 0" stroke="#FFF3D6" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <ellipse cx="18" cy="21" rx="3" ry="1.6" fill={BASIL} />
        <ellipse cx="31" cy="20.5" rx="3" ry="1.6" fill={BASIL} />
      </>,
      s
    ),
  wok_veg: (s) =>
    svg(
      <>
        <path d="M37 24h9" stroke="#3A3A44" strokeWidth="4" strokeLinecap="round" />
        <path d="M3 22h36c0 10-8 17-18 17S3 32 3 22Z" fill="#2B2B33" />
        <ellipse cx="21" cy="22" rx="18" ry="5" fill="#3A3A44" />
        <circle cx="13" cy="21" r="3" fill="#239A4A" />
        <rect x="18" y="18" width="7" height="3" rx="1.5" fill="#E5483C" transform="rotate(-20 21 19)" />
        <rect x="24" y="21" width="7" height="3" rx="1.5" fill="#FFD23F" transform="rotate(15 27 22)" />
        <circle cx="31" cy="20" r="2.4" fill="#3ED36C" />
        <path d="M17 12c-2-2 2-4 0-6M25 12c-2-2 2-4 0-6" stroke="#C8C8D0" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      </>,
      s
    ),
  falafel: (s) =>
    svg(
      <>
        {plate()}
        <ellipse cx="17" cy="29" rx="9" ry="5" fill="#F2E3B8" />
        <path d="M11 29c3-2 9-2 12 0" stroke="#D9B270" strokeWidth="1.6" fill="none" />
        <circle cx="16" cy="28" r="1" fill="#E5483C" />
        {[[29, 25], [35, 30], [28, 33]].map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r="4.6" fill="#8E5A1E" />
            <circle cx={x - 1.2} cy={y - 1.2} r="1.4" fill="#B98A3E" />
            <circle cx={x + 1.6} cy={y + 1} r="0.9" fill="#5E8A2E" />
          </g>
        ))}
      </>,
      s
    ),
  ramen: (s) =>
    svg(
      <>
        <path d="M31 3 23 21M39 5 28 22" stroke="#C99A62" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M5 22h38c0 11-8 20-19 20S5 33 5 22Z" fill="#2B2B33" />
        <ellipse cx="24" cy="22" rx="19" ry="5" fill="#E9B44C" />
        <path d="M10 22c3-2 5 2 8 0s5 2 8 0" stroke={NOODLE} strokeWidth="1.8" fill="none" />
        <circle cx="30" cy="21" r="3.4" fill="#FFFFFF" />
        <circle cx="30" cy="21" r="1.7" fill="#FFB020" />
        <ellipse cx="19" cy="21.5" rx="3.4" ry="1.8" fill="#E8B4A0" />
        <rect x="35" y="17" width="4" height="7" rx="1" fill="#1E2A1E" />
        <path d="M12 26c2 0 3-1 4-1" stroke={GREEN} strokeWidth="1.6" strokeLinecap="round" />
        <path d="M8 31h32" stroke="#E5483C" strokeWidth="2" strokeDasharray="3 2" />
      </>,
      s
    ),
  frittata: (s) =>
    svg(
      <>
        {plate()}
        <path d="M24 30 8 26c1-7 8-11 16-11 9 0 16 5 16 12Z" fill="#F6C44A" />
        <path d="M24 30 8 26v4l16 4 16-3v-4Z" fill="#D99A2E" />
        <circle cx="16" cy="22" r="1.6" fill={GREEN} />
        <circle cx="28" cy="20" r="1.6" fill="#E5483C" />
        <circle cx="33" cy="25" r="1.4" fill={GREEN} />
        <circle cx="22" cy="25" r="1.2" fill="#B9752C" />
      </>,
      s
    ),
  shakshuka: (s) =>
    svg(
      <>
        <path d="M40 28h6" stroke="#3A3A44" strokeWidth="3.6" strokeLinecap="round" />
        <ellipse cx="22" cy="29" rx="19" ry="12" fill="#2B2B33" />
        <ellipse cx="22" cy="28" rx="16" ry="9.5" fill="#D9442E" />
        {[[15, 26], [27, 24], [22, 32]].map(([x, y], i) => (
          <g key={i}>
            <ellipse cx={x} cy={y} rx="5" ry="3.6" fill="#FFFFFF" />
            <circle cx={x} cy={y} r="2" fill="#FFB020" />
          </g>
        ))}
        <circle cx="31" cy="30" r="1.2" fill={GREEN} />
        <circle cx="10" cy="31" r="1.2" fill={GREEN} />
      </>,
      s
    ),
  benedict: (s) =>
    svg(
      <>
        {plate()}
        <ellipse cx="24" cy="31" rx="12" ry="5" fill="#E9A54B" />
        <ellipse cx="24" cy="28" rx="11" ry="4" fill="#E87D8B" />
        <path d="M14 26c0-5 4-8 10-8s10 3 10 8c0 2-4 3-10 3s-10-1-10-3Z" fill="#FFFFFF" />
        <path d="M14 25c3 3 6 0 9 2s7-1 11 0c-1-3-4-5-10-5s-9 1-10 3Z" fill="#FFC531" />
        <circle cx="21" cy="21" r="0.9" fill={GREEN} />
        <circle cx="27" cy="22" r="0.9" fill={GREEN} />
      </>,
      s
    ),
  piadina: (s) =>
    svg(
      <>
        <path d="M4 30c0-9 9-16 20-16s20 7 20 16Z" fill="#F2DDA8" />
        <g fill="#D9B270">
          <circle cx="13" cy="24" r="1.3" />
          <circle cx="22" cy="19" r="1.3" />
          <circle cx="32" cy="22" r="1.3" />
          <circle cx="37" cy="27" r="1.1" />
        </g>
        <path d="M4 30h40c0 3-2 5-5 5H9c-3 0-5-2-5-5Z" fill="#E9C38A" />
        <path d="M6 30c3-2 6 1 9 0s6-2 9 0 6-2 9 0 6 1 9 0" stroke="#E87D8B" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M8 31c4 1 8-1 12 0s9-1 13 0" stroke={GREEN} strokeWidth="2" fill="none" strokeLinecap="round" />
      </>,
      s
    ),
  toast: (s) =>
    svg(
      <>
        <path d="M8 18c0-6 4-10 9-10 3 0 5 1 7 3 2-2 4-3 7-3 5 0 9 4 9 10l-2 4v18H10V22Z" fill="#E9A54B" />
        <path d="M12 21c0-4 3-8 7-8 2 0 4 1 5 3 1-2 3-3 5-3 4 0 7 4 7 8v17H12Z" fill="#F7DDA4" />
        <path d="M12 27h24v3H12Z" fill="#FFC531" />
        <path d="M12 30h24v3H12Z" fill="#E87D8B" />
      </>,
      s
    ),
  focaccia: (s) =>
    svg(
      <>
        <path d="M4 22c0-4 4-7 10-7h20c6 0 10 3 10 7v4H4Z" fill="#E9A54B" />
        <g fill="#C9712E">
          {[[11, 19], [19, 18], [27, 19], [35, 18]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="1.3" />
          ))}
        </g>
        <path d="M4 26h40v3H4Z" fill={GREEN} />
        <path d="M4 29h40v3.5H4Z" fill="#E87D8B" />
        <path d="M4 32.5h40v2.5H4Z" fill="#FFF3D6" />
        <path d="M4 35h40v2c0 3-3 5-6 5H10c-3 0-6-2-6-5Z" fill="#E9A54B" />
      </>,
      s
    ),
  dumpling: (s) =>
    svg(
      <>
        <ellipse cx="24" cy="34" rx="21" ry="9" fill="#C99A62" />
        <ellipse cx="24" cy="33" rx="18" ry="7" fill="#E0BC86" />
        {[[15, 28], [27, 26], [22, 34]].map(([x, y], i) => (
          <g key={i}>
            <path d={`M${x - 8} ${y + 2}c0-6 4-9 8-9s8 3 8 9Z`} fill="#F7F1DE" />
            <path d={`M${x - 4} ${y - 4}l1 2M${x} ${y - 6}v2.4M${x + 4} ${y - 4}l-1 2`} stroke="#DCD3C2" strokeWidth="1.3" strokeLinecap="round" />
          </g>
        ))}
      </>,
      s
    ),
  bibimbap: (s) =>
    svg(
      <>
        <path d="M5 22h38c0 11-8 20-19 20S5 33 5 22Z" fill="#3A3A44" />
        <ellipse cx="24" cy="22" rx="19" ry="6" fill="#F7F1DE" />
        <path d="M24 22 9 20c2-3 6-4 10-4Z" fill="#E87D2E" />
        <path d="M24 22 19 16c4-1 8-1 11 0Z" fill={GREEN} />
        <path d="M24 22 30 16c4 1 7 2 9 4Z" fill="#8E4A1E" />
        <path d="M24 22l15-2c1 2 1 4 0 5Z" fill="#E5483C" />
        <path d="M24 22 9 24c-1-1-1-3 0-4Z" fill="#FFD23F" />
        <circle cx="24" cy="22" r="3.6" fill="#FFFFFF" />
        <circle cx="24" cy="22" r="1.8" fill="#FFB020" />
      </>,
      s
    ),
  tandoori: (s) =>
    svg(
      <>
        {plate()}
        <path d="M28 20c5 5 4 12-2 16-7 5-15 4-18-1s0-12 6-16c5-3 10-4 14 1Z" fill="#D9442E" />
        <path d="M14 24c3-1 6-1 8 1M12 30c4-1 8 0 11 2" stroke="#8A1C15" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path d="M27 21l9-8" stroke="#F4EEE4" strokeWidth="4" strokeLinecap="round" />
        <circle cx="37" cy="11" r="2.8" fill="#F4EEE4" />
        <path d="M34 34c3 0 6 1 7 3-3 2-6 1-7-3Z" fill="#C9E07A" />
        <circle cx="31" cy="38" r="1.4" fill={GREEN} />
      </>,
      s
    ),
  naan: (s) =>
    svg(
      <>
        <path d="M8 12c8-6 26-4 32 6 5 9-1 22-14 23C12 42 4 32 5 22c0-4 1-8 3-10Z" fill="#F2D49A" />
        <g fill="#C9852E">
          {[[15, 17, 4], [26, 14, 3], [33, 22, 3.6], [18, 30, 3.6], [29, 33, 2.6], [11, 24, 2.4]].map(([x, y, r], i) => (
            <ellipse key={i} cx={x} cy={y} rx={r} ry={r * 0.7} />
          ))}
        </g>
        <g fill={GREEN}>
          <circle cx="22" cy="23" r="1" />
          <circle cx="27" cy="26" r="1" />
          <circle cx="16" cy="23" r="0.9" />
        </g>
      </>,
      s
    ),
  burrito: (s) =>
    svg(
      <>
        <path d="M10 38 30 8c4-2 10 2 10 6L20 44c-4 2-11-1-10-6Z" fill="#F2DDA8" />
        <ellipse cx="35" cy="11" rx="6" ry="4.5" transform="rotate(35 35 11)" fill="#E9C38A" />
        <ellipse cx="35" cy="11" rx="4.4" ry="3" transform="rotate(35 35 11)" fill="#8E4A1E" />
        <circle cx="34" cy="10" r="1.2" fill={GREEN} />
        <circle cx="37" cy="12" r="1" fill="#E5483C" />
        <circle cx="33" cy="12.5" r="0.9" fill="#FFF3D6" />
        <path d="M14 30 28 34M18 24l13 4" stroke="#E0C48E" strokeWidth="1.4" />
        <path d="M12 34 24 42 22 45 10 38Z" fill="#E5E1D6" />
      </>,
      s
    ),
  nachos: (s) =>
    svg(
      <>
        {plate(21, 10, 33)}
        {[[13, 28, -20], [22, 24, 10], [31, 27, 40], [19, 33, 60], [30, 34, -10]].map(([x, y, r], i) => (
          <path key={i} d={`M${x} ${y - 7}l7 11h-14Z`} fill={i % 2 ? "#F2B544" : "#FFC85A"} transform={`rotate(${r} ${x} ${y})`} />
        ))}
        <path d="M14 27c3 2 6-1 9 1s6-1 10 1" stroke="#FFD23F" strokeWidth="3.4" fill="none" strokeLinecap="round" />
        <circle cx="21" cy="30" r="1.6" fill={GREEN} />
        <circle cx="28" cy="28" r="1.4" fill="#E5483C" />
      </>,
      s
    ),
  quesadilla: (s) =>
    svg(
      <>
        {plate()}
        {[[14, 28, -10], [30, 26, 25], [24, 35, 85]].map(([x, y, r], i) => (
          <g key={i} transform={`rotate(${r} ${x} ${y})`}>
            <path d={`M${x - 9} ${y + 4}h18L${x} ${y - 8}Z`} fill="#F2C76A" />
            <path d={`M${x - 7} ${y + 4}h14`} stroke="#FFD23F" strokeWidth="2.6" />
            <path d={`M${x - 3} ${y - 1}l2 2M${x + 2} ${y - 3}l1 3`} stroke="#D99A2E" strokeWidth="1.2" />
          </g>
        ))}
      </>,
      s
    ),
  kebab: (s) =>
    svg(
      <>
        <path d="M24 3v42" stroke="#8B8B96" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M15 8h18l-2 30H17Z" fill="#9A5A2E" />
        <path d="M15 8h6l-1 30h-3Z" fill="#7A3E1F" />
        <path d="M16 15h17M16 22h16M17 29h15" stroke="#C9852E" strokeWidth="2" />
        <path d="M31 12c4 2 6 6 6 10" stroke="#E9A54B" strokeWidth="2" fill="none" strokeLinecap="round" />
        <rect x="14" y="39" width="20" height="3" rx="1.5" fill="#B5B5BE" />
      </>,
      s
    ),
  gyros: (s) =>
    svg(
      <>
        <path d="M8 38c0-12 7-24 16-24s16 12 16 24Z" fill="#F2DDA8" />
        <path d="M13 34c1-8 5-15 11-15s10 7 11 15" fill="#9A5A2E" />
        <path d="M15 30c2-4 5-6 9-6s7 2 9 6" stroke="#FFFFFF" strokeWidth="3" fill="none" strokeLinecap="round" />
        <circle cx="19" cy="27" r="1.6" fill="#E5483C" />
        <circle cx="28" cy="26" r="1.6" fill="#E5483C" />
        <path d="M20 23l2-3M26 22l1-3" stroke={GREEN} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M8 38h32c0 3-2 5-5 5H13c-3 0-5-2-5-5Z" fill="#E9C38A" />
        <path d="M30 18l5-5" stroke="#FFC531" strokeWidth="2.6" strokeLinecap="round" />
      </>,
      s
    ),
  meze: (s) =>
    svg(
      <>
        <rect x="3" y="14" width="42" height="26" rx="6" fill="#C9852E" />
        <circle cx="13" cy="22" r="6" fill="#F4F1EA" />
        <circle cx="13" cy="22" r="4.2" fill="#F2E3B8" />
        <circle cx="13" cy="22" r="1.2" fill="#C9302C" />
        <circle cx="26" cy="22" r="6" fill="#F4F1EA" />
        <circle cx="26" cy="22" r="4.2" fill="#7CB83A" />
        <circle cx="37" cy="22" r="5" fill="#F4F1EA" />
        <circle cx="37" cy="22" r="3.4" fill="#5E7A2E" />
        <path d="M9 33h30" stroke="#F2DDA8" strokeWidth="5" strokeLinecap="round" />
        <path d="M14 33h4M24 33h4" stroke="#D9B270" strokeWidth="1.2" />
      </>,
      s
    ),
  arancino: (s) =>
    svg(
      <>
        {plate(18, 8, 38)}
        <path d="M24 6c6 6 13 15 13 22a13 13 0 0 1-26 0c0-7 7-16 13-22Z" fill="#E9A54B" />
        <path d="M24 6c6 6 13 15 13 22 0 3-1 6-3 8" stroke="#C9712E" strokeWidth="1.6" fill="none" />
        <g fill="#C9712E">
          {[[19, 22], [27, 18], [22, 30], [30, 28], [17, 33]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="1.1" />
          ))}
        </g>
        <path d="M21 16c-2 3-3 6-3 9" stroke="#FFD27A" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </>,
      s
    ),
  fried_chicken: (s) =>
    svg(
      <>
        <path d="M10 18h28l-4 26H14Z" fill="#E5483C" />
        <path d="M14 18v26M20 18v26M28 18v26M34 18v26" stroke="#FFFFFF" strokeWidth="2.4" />
        <path d="M11 18c-1-6 4-10 9-8 2-5 9-5 11 0 5-1 9 3 7 8Z" fill="#D78A2E" />
        <g fill="#B9661E">
          {[[16, 13], [24, 11], [31, 14], [20, 16], [28, 17]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="1.3" />
          ))}
        </g>
        <path d="M33 8l5-5" stroke="#F4EEE4" strokeWidth="3" strokeLinecap="round" />
      </>,
      s
    ),
  tempura: (s) =>
    svg(
      <>
        {plate(21, 9, 35)}
        {[[13, 28, -30], [24, 25, -10], [34, 29, 20]].map(([x, y, r], i) => (
          <g key={i} transform={`rotate(${r} ${x} ${y})`}>
            <path d={`M${x - 3} ${y + 10}c-2-8 0-17 3-19 3 2 5 11 3 19Z`} fill="#F7D488" />
            <path d={`M${x - 2} ${y + 3}l-3 1M${x + 2} ${y}l3-1M${x - 2} ${y - 3}l-3 1`} stroke="#FFE9B0" strokeWidth="1.6" strokeLinecap="round" />
            <path d={`M${x} ${y + 10}l-2 4h4Z`} fill="#FF7A4D" />
          </g>
        ))}
      </>,
      s
    ),
  board: (s) =>
    svg(
      <>
        <rect x="3" y="15" width="38" height="25" rx="5" fill="#B9752C" />
        <circle cx="43" cy="27" r="3" fill="none" stroke="#B9752C" strokeWidth="2.4" />
        {[[11, 23], [17, 21], [12, 31]].map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r="4" fill="#C9304A" />
            <circle cx={x - 1} cy={y - 1} r="0.9" fill="#F4C2C8" />
            <circle cx={x + 1.4} cy={y + 1} r="0.8" fill="#F4C2C8" />
          </g>
        ))}
        <path d="M22 28 32 21l6 9Z" fill="#FFC531" />
        <path d="M22 28h16v6H22Z" fill="#F2B544" />
        <path d="M18 34c3-2 6 0 8-1" stroke="#F4A8A8" strokeWidth="3.4" strokeLinecap="round" />
        <circle cx="35" cy="20" r="2" fill="#5E7A2E" />
      </>,
      s
    ),
  salami: (s) =>
    svg(
      <>
        <path d="M6 30c0-8 6-14 16-14h6v20h-6C12 36 6 35 6 30Z" fill="#8A1C2E" />
        <path d="M28 16 32 14v24l-4-2" fill="#8A1C2E" />
        <path d="M32 14l3-2M32 38l3 2" stroke="#C8BFA8" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="34" cy="28" r="11" fill="#C9304A" stroke="#8A1C2E" strokeWidth="1.6" />
        <g fill="#F4C2C8">
          {[[30, 24], [37, 23], [34, 29], [29, 31], [38, 32], [34, 35]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="1.2" />
          ))}
        </g>
      </>,
      s
    ),
  burrata: (s) =>
    svg(
      <>
        {plate()}
        <path d="M24 13c8 0 13 6 13 13s-6 11-13 11-13-4-13-11 5-13 13-13Z" fill="#FFFFFF" />
        <path d="M18 15c3 3 9 3 12 0" stroke="#E6E2D8" strokeWidth="1.6" fill="none" />
        <path d="M24 27c4 0 7 2 7 5-2 3-12 3-14 0 0-3 3-5 7-5Z" fill="#FFF7E6" />
        <circle cx="11" cy="33" r="3" fill="#E5483C" />
        <circle cx="37" cy="34" r="3" fill="#E5483C" />
        <ellipse cx="32" cy="18" rx="3" ry="1.6" fill={BASIL} transform="rotate(30 32 18)" />
      </>,
      s
    ),
  tiramisu: (s) =>
    svg(
      <>
        <path d="M8 16h32l-3 26H11Z" fill="#F4F6FA" opacity="0.5" />
        <path d="M9 22h30l-1 6H10Z" fill="#F7EBD3" />
        <path d="M10 28h28l-.6 5H10.6Z" fill="#8E5A2E" />
        <path d="M10.6 33h26.8l-.5 4H11.1Z" fill="#F7EBD3" />
        <path d="M11 37h26l-.4 5H11.4Z" fill="#8E5A2E" />
        <path d="M9 18h30v4H9Z" fill="#6B3A1E" />
      </>,
      s
    ),
  cannolo: (s) =>
    svg(
      <>
        <path d="M8 34 32 10c3-3 8 2 5 5L13 39c-3 3-8-2-5-5Z" fill="#C9852E" />
        <path d="M12 30l18-18M16 34l18-18" stroke="#A8631E" strokeWidth="1.2" opacity="0.7" />
        <ellipse cx="9.5" cy="37.5" rx="5" ry="4" transform="rotate(-45 9.5 37.5)" fill="#FFF7E6" />
        <ellipse cx="35.5" cy="11.5" rx="5" ry="4" transform="rotate(-45 35.5 11.5)" fill="#FFF7E6" />
        <circle cx="8" cy="36" r="1.2" fill={GREEN} />
        <circle cx="11" cy="39" r="1" fill="#8E5A2E" />
        <circle cx="37" cy="10" r="1.2" fill="#E5483C" />
        <circle cx="34" cy="13" r="1" fill={GREEN} />
      </>,
      s
    ),
  chocolate: (s) =>
    svg(
      <>
        <rect x="9" y="8" width="26" height="34" rx="3" fill="#5A2E17" transform="rotate(-12 22 25)" />
        {[0, 1, 2].map((r) =>
          [0, 1].map((c) => <rect key={`${r}${c}`} x={12 + c * 11} y={11 + r * 10} width="9" height="8" rx="1.5" fill="#7A3E1F" transform="rotate(-12 22 25)" />)
        )}
        <path d="M20 26 44 20v20c0 2-1 3-3 3H22c-2 0-3-1-3-3Z" fill="#E5483C" />
        <path d="M20 26l24-6" stroke="#B8322A" strokeWidth="1.6" />
        <rect x="26" y="31" width="13" height="4" rx="2" fill="#FFD23F" />
      </>,
      s
    ),
  croissant: (s) =>
    svg(
      <>
        <path d="M4 32c2-10 10-18 20-18s18 8 20 18c-3 3-7 2-9 0-3-4-7-6-11-6s-8 2-11 6c-2 2-6 3-9 0Z" fill="#E9A54B" />
        <path d="M16 18c2 4 3 8 2 12M24 15v13M32 18c-2 4-3 8-2 12" stroke="#C9712E" strokeWidth="2" fill="none" strokeLinecap="round" />
        <path d="M10 22c1 3 2 6 1 9M38 22c-1 3-2 6-1 9" stroke="#C9712E" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path d="M20 16c2-1 5-1 7 0" stroke="#F7D69A" strokeWidth="2" fill="none" strokeLinecap="round" />
      </>,
      s
    ),
  yogurt: (s) =>
    svg(
      <>
        <path d="M5 22h38c0 11-8 20-19 20S5 33 5 22Z" fill="#F4F6FA" />
        <ellipse cx="24" cy="22" rx="19" ry="5.5" fill="#FFFFFF" />
        <path d="M10 21c3-2 7-2 10 0" stroke="#E9C38A" strokeWidth="3" strokeLinecap="round" />
        <g fill="#C9852E">
          <circle cx="12" cy="22" r="1.2" />
          <circle cx="17" cy="21" r="1.2" />
        </g>
        <circle cx="26" cy="21" r="2.6" fill="#E5483C" />
        <circle cx="31" cy="23" r="2" fill="#5A3A9A" />
        <circle cx="35" cy="20.5" r="1.8" fill="#5A3A9A" />
        <ellipse cx="22" cy="24" rx="3" ry="1.4" fill="#FFD23F" />
      </>,
      s
    ),
  avocado_toast: (s) =>
    svg(
      <>
        <path d="M6 18c0-6 4-10 10-10 3 0 6 1 8 3 2-2 5-3 8-3 6 0 10 4 10 10l-2 4v18H8V22Z" fill="#C9852E" />
        <path d="M10 21c0-4 3-8 8-8 2 0 4 1 6 3 2-2 4-3 6-3 5 0 8 4 8 8v17H10Z" fill="#9ACD5A" />
        <path d="M13 22c3 2 6-1 9 1s6-1 9 1 4 0 5 0M13 29c3 2 6-1 9 1s6-1 9 1 4 0 5 0" stroke="#C9E07A" strokeWidth="1.6" fill="none" />
        <circle cx="19" cy="26" r="1" fill="#2B2B33" />
        <circle cx="29" cy="33" r="1" fill="#2B2B33" />
        <circle cx="25" cy="18" r="1.2" fill="#E5483C" />
        <circle cx="16" cy="33" r="1.1" fill="#E5483C" />
      </>,
      s
    ),
});

// Redrawn so each rice dish and each soup has its own shape, not just a different colour.
Object.assign(ICONS, {
  // Poke: deep bowl seen from the side, toppings piled above the rim, chopsticks.
  poke: (s) =>
    svg(
      <>
        <path d="M7 22c0-4 7-7 17-7s17 3 17 7" fill="#F7F4EC" />
        <path d="M38 4 33 18" stroke="#2B2B33" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M35.5 2.5l-1.6 4.4M38.4 3.4l-1.6 4.4M41.2 4.4l-1.6 4.4" stroke="#2B2B33" strokeWidth="1.5" strokeLinecap="round" />
        <rect x="10" y="15" width="6" height="5" rx="1.2" fill={SALMON} />
        <rect x="15" y="12.5" width="6" height="5" rx="1.2" fill="#FF9F78" />
        <rect x="11" y="10.5" width="5.5" height="4.5" rx="1.2" fill={SALMON} />
        <path d="M24 18c0-4 3-7 7-7 0 4-3 7-7 7Z" fill="#7CB342" />
        <path d="M27 19c1-4 5-6 8-5-1 4-5 6-8 5Z" fill="#9CCC65" />
        <g fill="#8BC34A">
          <circle cx="37" cy="17" r="1.8" />
          <circle cx="34" cy="18.5" r="1.8" />
        </g>
        <path d="M18 18c1 1 3 1 4 0" stroke="#2B2B33" strokeWidth="2" strokeLinecap="round" />
        <path d="M4 21h40c0 11-9 20-20 20S4 32 4 21Z" fill="#1FA6A0" />
        <path d="M4 21h40c0 2-.2 3.4-.6 4.6H4.6C4.2 24.4 4 23 4 21Z" fill="#168A85" />
        <path d="M12 31c4 3 9 4 12 4" stroke="#6FD6D0" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </>,
      s
    ),
  // Risotto: creamy saffron risotto on a flat plate with a spoon and parmesan shavings.
  risotto: (s) =>
    svg(
      <>
        <ellipse cx="24" cy="31" rx="22" ry="12" fill={PLATE} />
        <ellipse cx="24" cy="31" rx="16" ry="8" fill="#F5F5F5" />
        <path d="M11 30c0-5 6-8 13-8s13 3 13 8c0 4-6 6-13 6s-13-2-13-6Z" fill="#F4C430" />
        <g fill="#FFE27A">
          {[[15, 29], [19, 27], [24, 26], [29, 28], [33, 30], [20, 32], [27, 32]].map(([x, y], i) => (
            <ellipse key={i} cx={x} cy={y} rx="1.7" ry="1" />
          ))}
        </g>
        <path d="M21 25l5-2 1 3-5 1ZM28 27l4-1 .5 2.4-4 .6Z" fill="#FFF8E1" />
        <path d="M33 22 45 9" stroke="#B5B5BE" strokeWidth="2.6" strokeLinecap="round" />
        <ellipse cx="31.5" cy="23.5" rx="3.6" ry="2.4" transform="rotate(-45 31.5 23.5)" fill="#D0D0D6" />
      </>,
      s
    ),
  // Riso alla cantonese: a dome of rice with peas, carrot, egg, and a Chinese spoon.
  fried_rice: (s) =>
    svg(
      <>
        <ellipse cx="22" cy="37" rx="19" ry="7" fill="#F4F6FA" />
        <path d="M8 36c0-10 6-17 14-17s14 7 14 17Z" fill="#F7E7B4" />
        <g fill="#FFD23F">
          <circle cx="14" cy="31" r="2" />
          <circle cx="24" cy="25" r="2" />
          <circle cx="29" cy="33" r="1.8" />
        </g>
        <g fill={GREEN}>
          <circle cx="18" cy="27" r="1.6" />
          <circle cx="27" cy="29" r="1.6" />
          <circle cx="20" cy="34" r="1.5" />
          <circle cx="31" cy="27" r="1.4" />
        </g>
        <g fill="#FF8A3D">
          <rect x="22" y="30" width="2.6" height="2.4" rx="0.6" />
          <rect x="12" y="26" width="2.4" height="2.2" rx="0.6" />
          <rect x="30" y="31" width="2.4" height="2.2" rx="0.6" />
        </g>
        <g fill="#E87D8B">
          <rect x="16" y="31" width="3" height="2.2" rx="0.6" />
          <rect x="25" y="22" width="3" height="2.2" rx="0.6" />
        </g>
        <path d="M33 21 43 8" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="33" cy="23" rx="4.6" ry="3.2" transform="rotate(-52 33 23)" fill="#FFFFFF" />
        <ellipse cx="33" cy="23" rx="2.8" ry="1.8" transform="rotate(-52 33 23)" fill="#DDEFFA" />
        <path d="M41 10.5l1.2-1.6" stroke="#3FB5FF" strokeWidth="1.6" strokeLinecap="round" />
      </>,
      s
    ),
  // Paella: round pan seen from above, two handles, lemon and prawns.
  paella: (s) =>
    svg(
      <>
        <path d="M2 24h6M40 24h6" stroke="#2B2B33" strokeWidth="4" strokeLinecap="round" />
        <circle cx="24" cy="24" r="18" fill="#2B2B33" />
        <circle cx="24" cy="24" r="15.5" fill="#F0A22E" />
        <g fill="#FFC85A">
          {[[15, 18], [30, 15], [33, 30], [17, 32], [24, 24], [12, 26]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="1.2" />
          ))}
        </g>
        <path d="M14 17c2-4 7-4 8 0-2 3-6 3-8 0Z" fill="#FF6A3D" />
        <path d="M27 30c2-4 7-4 8 0-2 3-6 3-8 0Z" fill="#FF6A3D" />
        <ellipse cx="31" cy="18" rx="4" ry="2.4" transform="rotate(-30 31 18)" fill="#1E1C30" />
        <ellipse cx="16" cy="29" rx="4" ry="2.4" transform="rotate(30 16 29)" fill="#1E1C30" />
        <path d="M22 24a6 6 0 0 1 6 6h-6Z" fill="#FFE45C" stroke="#E8C11E" strokeWidth="1" />
        <g fill={GREEN}>
          <circle cx="20" cy="20" r="1.3" />
          <circle cx="27" cy="23" r="1.2" />
          <circle cx="22" cy="33" r="1.2" />
        </g>
      </>,
      s
    ),
  // Biryani: copper handi pot with rice heaped on top.
  biryani: (s) =>
    svg(
      <>
        <path d="M10 20c0-7 6-11 14-11s14 4 14 11Z" fill="#F7E3A4" />
        <g fill="#FFFFFF">
          {[[16, 16], [21, 13], [27, 13], [32, 16], [24, 17], [19, 18]].map(([x, y], i) => (
            <ellipse key={i} cx={x} cy={y} rx="1.8" ry="0.9" />
          ))}
        </g>
        <g fill="#F08A24">
          {[[18, 15], [25, 15], [30, 18]].map(([x, y], i) => (
            <ellipse key={i} cx={x} cy={y} rx="1.8" ry="0.9" />
          ))}
        </g>
        <circle cx="28" cy="11" r="1.4" fill={GREEN} />
        <rect x="6" y="19" width="36" height="4" rx="2" fill="#E08A4E" />
        <path d="M8 23h32c1 10-6 19-16 19S7 33 8 23Z" fill="#C86A2E" />
        <path d="M3 27h5M40 27h5" stroke="#A8541E" strokeWidth="3" strokeLinecap="round" />
        <path d="M13 29c2 6 6 9 11 9" stroke="#F0A46A" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </>,
      s
    ),
  // Insalata di riso: glass bowl from the side, colourful rice visible through it.
  rice_salad: (s) =>
    svg(
      <>
        <path d="M6 16h36l-4 22c-1 4-4 6-8 6H18c-4 0-7-2-8-6Z" fill="#CFEFFF" opacity="0.35" />
        <path d="M7.5 22h33l-2.8 15.5c-.7 3.4-3.4 5.5-7 5.5H17.3c-3.6 0-6.3-2.1-7-5.5Z" fill="#F7F1DE" />
        <g fill="#E5483C">
          <rect x="13" y="25" width="3.4" height="3.4" rx="0.7" />
          <rect x="29" y="33" width="3.4" height="3.4" rx="0.7" />
        </g>
        <g fill="#FFD23F">
          <rect x="22" y="28" width="3.4" height="3.4" rx="0.7" />
          <rect x="31" y="24" width="3.2" height="3.2" rx="0.7" />
        </g>
        <g fill={GREEN}>
          <circle cx="19" cy="34" r="1.8" />
          <circle cx="27" cy="25" r="1.6" />
          <circle cx="15" cy="31" r="1.5" />
        </g>
        <g fill="#2B2B33">
          <circle cx="24" cy="37" r="1.5" />
          <circle cx="34" cy="29" r="1.4" />
        </g>
        <path d="M6 16h36" stroke="#9AD8F5" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M10 19l2 16" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" opacity="0.8" />
      </>,
      s
    ),
  // Minestrone: big pot with a ladle and vegetables.
  veg_soup: (s) =>
    svg(
      <>
        <path d="M30 4 26 20" stroke="#B5B5BE" strokeWidth="2.6" strokeLinecap="round" />
        <ellipse cx="31" cy="4.5" rx="3" ry="2" fill="#B5B5BE" />
        <rect x="5" y="17" width="38" height="5" rx="2.5" fill="#8B8B96" />
        <ellipse cx="24" cy="18" rx="17" ry="3.4" fill="#C2662E" />
        <rect x="13" y="16" width="3.2" height="3.2" rx="0.7" fill="#FF8A3D" />
        <circle cx="20" cy="18" r="1.6" fill={GREEN} />
        <rect x="31" y="16.5" width="3" height="3" rx="0.7" fill="#FFD23F" />
        <circle cx="36" cy="18.5" r="1.4" fill={GREEN} />
        <path d="M8 22h32v15c0 3-2 5-5 5H13c-3 0-5-2-5-5Z" fill="#B5B5BE" />
        <path d="M2 26h6M40 26h6" stroke="#8B8B96" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M12 26v10c0 2 1 3 3 3" stroke="#DADAE0" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </>,
      s
    ),
  // In brodo: two-handled cup with tortellini in clear broth.
  broth: (s) =>
    svg(
      <>
        <path d="M18 9c-2-2 2-4 0-6M26 9c-2-2 2-4 0-6" stroke="#C8C8D0" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <ellipse cx="22" cy="42" rx="17" ry="3.4" fill="#ECECEC" />
        <path d="M5 23h6M33 23h6" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
        <path d="M9 16h26v13c0 7-6 11-13 11S9 36 9 29Z" fill="#FFFFFF" />
        <ellipse cx="22" cy="16" rx="13" ry="3.6" fill="#F2C14E" />
        {[[16, 15.5], [22, 17], [28, 15.5]].map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r="2.6" fill="#FBE7A8" stroke="#E2B44A" strokeWidth="0.9" />
            <circle cx={x} cy={y} r="0.9" fill="#E2B44A" />
          </g>
        ))}
        <path d="M13 22v6c0 4 3 7 7 8" stroke="#E6E6EA" strokeWidth="2" fill="none" strokeLinecap="round" />
      </>,
      s
    ),
  // Zuppa di legumi: terracotta bowl with beans and a slice of bread.
  bean_soup: (s) =>
    svg(
      <>
        <path d="M30 8 42 4l2 6-12 4Z" fill="#E9B46A" />
        <path d="M31 9.5 41.5 6l1 3.4L32 13Z" fill="#F7DDA4" />
        <path d="M4 20h40c0 12-9 21-20 21S4 32 4 20Z" fill="#B5542A" />
        <path d="M4 20h40c0 2-.2 3.4-.6 4.6H4.6C4.2 23.4 4 22 4 20Z" fill="#94401E" />
        <ellipse cx="24" cy="20" rx="20" ry="5" fill="#8A5A2E" />
        <g fill="#F2E3B8">
          <ellipse cx="14" cy="19.5" rx="2.2" ry="1.4" />
          <ellipse cx="23" cy="21" rx="2.2" ry="1.4" />
          <ellipse cx="31" cy="19" rx="2.2" ry="1.4" />
        </g>
        <g fill="#5A2E17">
          <ellipse cx="18" cy="21.5" rx="2" ry="1.3" />
          <ellipse cx="27" cy="18.5" rx="2" ry="1.3" />
          <ellipse cx="35" cy="21" rx="2" ry="1.3" />
        </g>
        <path d="M10 20c1 0 2-.5 2.5-1" stroke="#C8E8A0" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M12 30c3 3 7 5 12 5" stroke="#D4784A" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </>,
      s
    ),
});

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

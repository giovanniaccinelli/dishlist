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
  risotto: (s) =>
    svg(
      <>
        <ellipse cx="24" cy="30" rx="21" ry="11" fill="#ECECEC" />
        <ellipse cx="24" cy="28" rx="15" ry="7.5" fill="#F6D77A" />
        <g fill="#FFF0B8">
          {[[16, 27], [20, 25], [25, 26], [30, 28], [22, 30], [28, 31], [18, 30], [33, 26]].map(([x, y], i) => (
            <ellipse key={i} cx={x} cy={y} rx="1.6" ry="0.9" />
          ))}
        </g>
        <ellipse cx="27" cy="25" rx="3" ry="1.6" fill={GREEN} transform="rotate(-20 27 25)" />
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

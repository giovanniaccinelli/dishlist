"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChefHat,
  ChevronRight,
  Dumbbell,
  Flame,
  Camera,
  Fish,
  Globe2,
  Leaf,
  MessageCircle,
  MoonStar,
  Snowflake,
  Sun,
  Search as SearchIcon,
  Send,
  Sparkles,
  Sprout,
  Timer,
  Trophy,
  Users,
  Wheat,
  Zap,
  X,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { useUnreadDirects } from "../lib/useUnreadDirects";
import BottomNav from "../../components/BottomNav";
import SwipeDeck from "../../components/SwipeDeck";
import { CategoryRowsLoading } from "../../components/AppLoadingState";
import { saveDishToUserList } from "../lib/firebaseHelpers";
import { TAG_OPTIONS, getDarkTagChipClass, getTagChipClass } from "../lib/tags";
import { DEFAULT_DISH_IMAGE, getDishImageUrl } from "../lib/dishImage";
import { hasDishMedia } from "../lib/dishContent";
import { getDishIngredientItems, getIngredientPillStyle } from "../lib/ingredients";
import { getSessionPageCache } from "../lib/sessionPageCache";
import { EXPLORE_CACHE_KEY, getDishThumbUrls, loadExploreData, warmImages } from "../lib/backgroundPreload";
import { loadFoodProfile, pickDishesForProfile, readUsableLocalFoodProfile } from "../lib/foodProfile";
import { getDishRestaurantLocation, getRestaurantDistanceMeters } from "../lib/restaurants";
import { usePrivateGeolocation } from "../lib/usePrivateGeolocation";
import DishRatingBadge from "../../components/DishRatingBadge";
import { RatingStars } from "../../components/RatingStars";
import {
  dishModeMatches,
  DISH_MODE_ALL,
  DISH_MODE_COOKING,
  DISH_MODE_RESTAURANT,
  DishModeFilterButton,
  DishModeFilterModal,
  usePersistentDishMode,
} from "../../components/DishModeControls";
import { useLanguage } from "../../components/LanguageProvider";
import RestaurantExplore from "../../components/RestaurantExplore";
import { CosaCucinoCard, FridgeSheet, RecipeChatSheet } from "../../components/RecipeHelper";
import PeopleRail from "../../components/PeopleRail";
import { useClaudeUIEnabled } from "../lib/claudeUI";
import { CV_AMBER, CV_RED, Chip, CircleButton, Divider, GroupedList, SectionHeader, cvTokens, modeAccent } from "../../components/claude/kit";

const BASE_LIMIT = 20;
const TAP_MOVE_THRESHOLD = 18;
const explorePreviewImageCache = new Map();

function stableHash(value = "") {
  return String(value || "").split("").reduce((hash, char) => {
    const next = (hash << 5) - hash + char.charCodeAt(0);
    return next | 0;
  }, 0);
}

function toTitleCase(value = "") {
  return String(value || "")
    .split(" ")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function getDishOwnerLabel(dish) {
  return String(dish?.ownerName || dish?.userName || dish?.uploadedByName || dish?.createdByName || "Unknown").trim() || "Unknown";
}

function getDishOwnerPhoto(dish) {
  return String(dish?.ownerPhotoURL || dish?.userPhotoURL || dish?.uploadedByPhotoURL || dish?.createdByPhotoURL || "").trim();
}

function warmExploreImage(src) {
  if (typeof window === "undefined" || !src || src === DEFAULT_DISH_IMAGE) return;
  if (explorePreviewImageCache.has(src)) return;
  const image = new Image();
  image.decoding = "async";
  image.loading = "eager";
  image.src = src;
  explorePreviewImageCache.set(src, image);
  if (typeof image.decode === "function") {
    image.decode().catch(() => {});
  }
}


function SafeDishOpenButton({ href, label, onOpen }) {
  const router = useRouter();
  const pointerStartRef = useRef(null);
  const movedRef = useRef(false);
  const activePointersRef = useRef(new Set());

  const resetPointer = () => {
    pointerStartRef.current = null;
    movedRef.current = false;
    activePointersRef.current.clear();
  };

  const handlePointerDown = (event) => {
    activePointersRef.current.add(event.pointerId);
    pointerStartRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    movedRef.current = false;
    if (activePointersRef.current.size > 1 || event.isPrimary === false) {
      movedRef.current = true;
    }
  };

  const handlePointerMove = (event) => {
    if (!pointerStartRef.current || pointerStartRef.current.id !== event.pointerId || movedRef.current) return;
    const dx = event.clientX - pointerStartRef.current.x;
    const dy = event.clientY - pointerStartRef.current.y;
    if (Math.hypot(dx, dy) > TAP_MOVE_THRESHOLD) {
      movedRef.current = true;
    }
  };

  const handlePointerUp = (event) => {
    const multiTouch = activePointersRef.current.size > 1;
    activePointersRef.current.delete(event.pointerId);
    if (!movedRef.current) {
      if (multiTouch) {
        resetPointer();
        return;
      }
      if (typeof onOpen === "function") onOpen();
      else router.push(href);
    }
    resetPointer();
  };

  return (
    <button
      type="button"
      className="absolute inset-0 z-10 cursor-pointer bg-transparent"
      aria-label={label}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={resetPointer}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          if (typeof onOpen === "function") onOpen();
          else router.push(href);
        }
      }}
    />
  );
}

function PlateIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <ellipse cx="12" cy="12" rx="8.4" ry="6.5" />
      <ellipse cx="12" cy="12" rx="5.3" ry="3.9" />
      <path d="M6.8 18.9h10.4" />
    </svg>
  );
}

function PastaPlateIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M8.8 9.6c-.8-.9-.5-1.8.2-2.5.7-.8.9-1.5.1-2.3" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" opacity="0.72" />
      <path d="M12 9.1c-.9-1-.5-1.9.2-2.7.8-.8.9-1.6.1-2.5" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" opacity="0.72" />
      <path d="M15.2 9.5c-.7-.8-.5-1.7.2-2.4.7-.7.8-1.4.1-2.2" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" opacity="0.72" />
      <ellipse cx="12" cy="16.4" rx="8.2" ry="4.4" fill="currentColor" fillOpacity="0.08" stroke="currentColor" strokeWidth="1.65" />
      <ellipse cx="12" cy="16" rx="5.7" ry="2.45" fill="none" stroke="currentColor" strokeWidth="1.25" opacity="0.7" />
      <path d="M7.2 14.9c1.4-2 3.7-3.1 6.5-2.6 2 .4 3.2 1.5 3.8 2.7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M7.4 15.7c1.1.9 2.2.9 3.3 0s2.2-.9 3.3 0 2.2.9 3.3 0" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" />
      <path d="M8.2 13.8c1-.8 2.1-.9 3.2-.2 1.2.8 2.5.7 3.8-.2" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
      <path d="M9.1 12.2c1.9-1.1 3.8-1.2 5.8-.1" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
      <circle cx="12.2" cy="12.8" r="1.35" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function ItalianFlagIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="3.5" y="5.2" width="17" height="13.6" rx="2.4" fill="#fff" />
      <path d="M5.9 5.2h3.27v13.6H5.9a2.4 2.4 0 0 1-2.4-2.4V7.6a2.4 2.4 0 0 1 2.4-2.4Z" fill="#229246" />
      <path d="M14.83 5.2h3.27a2.4 2.4 0 0 1 2.4 2.4v8.8a2.4 2.4 0 0 1-2.4 2.4h-3.27V5.2Z" fill="#CE2B37" />
      <rect x="3.5" y="5.2" width="17" height="13.6" rx="2.4" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.28" />
    </svg>
  );
}

function FriedIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M7.1 8.2h9.8l-1.1 10.2a2 2 0 0 1-2 1.8H10.2a2 2 0 0 1-2-1.8L7.1 8.2Z" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.75" />
      <path d="M8.2 8.2 7.4 4.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M11.1 8.2 10.8 3.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M14 8.2 14.4 3.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M16.7 8.2 17.5 4.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M9.2 12.2h5.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.9" />
    </svg>
  );
}

function DeliveryBagIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M6.4 8.6h11.2l-1 10.1a2.2 2.2 0 0 1-2.2 2H9.6a2.2 2.2 0 0 1-2.2-2L6.4 8.6Z" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M9.1 8.6V7.4a2.9 2.9 0 0 1 5.8 0v1.2" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M9.4 12.8h5.2" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" />
      <path d="M10.7 15.8h2.6" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" />
      <path d="M4.1 11.2h2.1" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" opacity="0.75" />
      <path d="M3.5 14.2h2.6" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" opacity="0.75" />
      <path d="M4.4 17.2h2" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" opacity="0.75" />
    </svg>
  );
}

function DessertIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M6 11.2h12l-1.1 6.3a2.4 2.4 0 0 1-2.4 2H9.5a2.4 2.4 0 0 1-2.4-2L6 11.2Z" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.75" />
      <path d="M7.5 11.2c.8-2.5 2.3-3.8 4.5-3.8s3.7 1.3 4.5 3.8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="12" cy="6.2" r="1.3" fill="currentColor" />
      <path d="M8.8 14.3h6.4" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" opacity="0.85" />
    </svg>
  );
}

function AmericanFlagIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="3.5" y="5.2" width="17" height="13.6" rx="2.4" fill="#fff" />
      <path d="M3.5 7.4h17M3.5 10h17M3.5 12.6h17M3.5 15.2h17M3.5 17.8h17" stroke="#B22234" strokeWidth="1.2" />
      <path d="M5.9 5.2h6.1v6.7H3.5V7.6a2.4 2.4 0 0 1 2.4-2.4Z" fill="#3C3B6E" />
      <path d="M5.2 7.1h.01M7.1 7.1h.01M9 7.1h.01M10.9 7.1h.01M6.1 9h.01M8 9h.01M9.9 9h.01" stroke="#fff" strokeWidth="1.1" strokeLinecap="round" />
      <rect x="3.5" y="5.2" width="17" height="13.6" rx="2.4" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.28" />
    </svg>
  );
}

function RiceIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <ellipse cx="12" cy="12" rx="3.4" ry="8.2" fill="#FFFFFF" stroke="currentColor" strokeWidth="1.25" transform="rotate(38 12 12)" />
      <ellipse cx="9.2" cy="14.1" rx="2.1" ry="5.1" fill="#FFFFFF" stroke="currentColor" strokeWidth="1.05" transform="rotate(58 9.2 14.1)" opacity="0.95" />
      <ellipse cx="14.9" cy="9.7" rx="1.75" ry="4.6" fill="#FFFFFF" stroke="currentColor" strokeWidth="1.05" transform="rotate(39 14.9 9.7)" opacity="0.9" />
    </svg>
  );
}

function FastFoodIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M5.7 11.5h9.9c-.4-2.8-2.2-4.5-5-4.5s-4.5 1.7-4.9 4.5Z" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.65" />
      <path d="M5.4 14.2h10.5" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      <path d="M6.4 16.8h8.5" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      <path d="M18.2 7.2h2.2l-1 12.1h-3l-1-12.1h2.8Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M16 4.4h3.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function FancyStarsIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M12 4.3 13.7 8l4 .45-2.95 2.7.78 3.95L12 13.05 8.47 15.1l.78-3.95-2.95-2.7L10.3 8 12 4.3Z" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" />
      <path d="M3.8 9.35 4.82 11.55l2.4.28-1.78 1.62.47 2.37-2.11-1.23-2.11 1.23.47-2.37-1.78-1.62 2.4-.28 1.02-2.2Z" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.32" strokeLinejoin="round" />
      <path d="M20.2 9.35 21.22 11.55l2.4.28-1.78 1.62.47 2.37-2.11-1.23-2.11 1.23.47-2.37-1.78-1.62 2.4-.28 1.02-2.2Z" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.32" strokeLinejoin="round" />
    </svg>
  );
}

function PizzaSliceIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M11.9 20.1 4.4 6.2c4.8-2 10.2-2 15 0l-7.5 13.9Z"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path d="M6.3 8c3.7-1.3 7.7-1.3 11.4 0" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="11.9" cy="11.3" r="1.15" fill="currentColor" />
      <circle cx="9.2" cy="14.1" r="1.15" fill="currentColor" />
      <circle cx="14.5" cy="14.4" r="1.15" fill="currentColor" />
    </svg>
  );
}

function WalletIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M4.5 7.5h12.5a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Z" />
      <path d="M15.5 11.2h4v3.6h-4a1.8 1.8 0 1 1 0-3.6Z" />
      <path d="M6.5 7.5V6.7c0-1 0-1.7.4-2.2.5-.6 1.2-.7 2.4-.7h4.3" />
    </svg>
  );
}

function DrumstickIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M10.2 6.8c2.4-1.5 5.7-1.2 7.8.8 2.2 2.2 2.3 5.7.2 8-2 2.2-5.3 2.7-7.9 1.2l-2.4-1.5c-.9-.5-1-1.8-.2-2.5l2.5-2.1Z"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinejoin="round"
      />
      <path d="M7.8 15.4 5.9 17.3" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" />
      <circle cx="5" cy="18.2" r="1.15" stroke="currentColor" strokeWidth="1.85" />
      <circle cx="6.9" cy="20" r="1.15" stroke="currentColor" strokeWidth="1.85" />
      <path d="M15 8.6c1.9 1.5 2.5 4.2 1.1 6.2" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" opacity="0.9" />
    </svg>
  );
}

function HeartIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 19.4 5.8 13.2a4.3 4.3 0 0 1 0-6.1 4.2 4.2 0 0 1 6 0l.2.2.2-.2a4.2 4.2 0 0 1 6 0 4.3 4.3 0 0 1 0 6.1L12 19.4Z" />
    </svg>
  );
}

function ClinkingGlassesIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M6.2 4.1h4.5l-.7 5.2a2.05 2.05 0 0 1-3.1 0L6.2 4.1Z" fill="currentColor" fillOpacity="0.08" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
      <path d="M13.3 4.1h4.5l-.7 5.2a2.05 2.05 0 0 1-3.1 0L13.3 4.1Z" fill="currentColor" fillOpacity="0.08" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
      <path d="M8.45 10.35v5.9" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      <path d="M15.55 10.35v5.9" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      <path d="M6.35 18.35h4.2" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      <path d="M13.45 18.35h4.2" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    </svg>
  );
}

function NoWheatIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 4.5v14.5" stroke="#D9A400" />
      <path d="M12 7c-1.3 0-2.5-.8-3.1-2" stroke="#D9A400" />
      <path d="M12 9.5c-1.5 0-2.8-.9-3.6-2.2" stroke="#D9A400" />
      <path d="M12 12c-1.4 0-2.6-.8-3.3-2" stroke="#D9A400" />
      <path d="M12 7c1.3 0 2.5-.8 3.1-2" stroke="#D9A400" />
      <path d="M12 9.5c1.5 0 2.8-.9 3.6-2.2" stroke="#D9A400" />
      <path d="M12 12c1.4 0 2.6-.8 3.3-2" stroke="#D9A400" />
      <path d="M5 19 19 5" stroke="#D72D2D" strokeWidth="2.3" />
    </svg>
  );
}

function SaladIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M5.3 11.2h13.4l-1.35 5.1a4.2 4.2 0 0 1-4.05 3.1h-2.6a4.2 4.2 0 0 1-4.05-3.1L5.3 11.2Z" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M8.1 10.8c-.6-1.8.5-3.5 2.5-4 1.4 1.5 1.3 3.3-.1 4.2" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M13.1 10.9c-.3-2.1 1.1-3.8 3.1-4 1.1 1.8.6 3.4-1 4.2" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="9.1" cy="14.2" r="0.8" fill="currentColor" opacity="0.85" />
      <circle cx="12.1" cy="15.2" r="0.75" fill="currentColor" opacity="0.75" />
      <circle cx="15.2" cy="14" r="0.8" fill="currentColor" opacity="0.85" />
    </svg>
  );
}

function ChopsticksIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M5.2 12.1h13.6l-1.45 4.3a4.1 4.1 0 0 1-3.9 2.8h-2.9a4.1 4.1 0 0 1-3.9-2.8L5.2 12.1Z" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M6.1 12.1c1.25 1.35 3.25 2.15 5.9 2.15s4.65-.8 5.9-2.15" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" opacity="0.85" />
      <path d="M16.7 4.3 10.4 12" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      <path d="M13 3.8 7.6 11.6" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      <path d="M8.2 16.5h7.6" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" opacity="0.75" />
    </svg>
  );
}

function CoinStackIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <ellipse cx="7.2" cy="15.1" rx="4.1" ry="1.8" />
      <path d="M3.1 15.1v2.8c0 1 1.8 1.8 4.1 1.8s4.1-.8 4.1-1.8v-2.8" />
      <ellipse cx="12.6" cy="10.2" rx="4.2" ry="1.9" />
      <path d="M8.4 10.2V13c0 1 1.9 1.9 4.2 1.9s4.2-.9 4.2-1.9v-2.8" />
      <ellipse cx="17.7" cy="5.7" rx="4.2" ry="1.9" />
      <path d="M13.5 5.7v2.8c0 1 1.9 1.9 4.2 1.9s4.2-.9 4.2-1.9V5.7" />
    </svg>
  );
}

function ChiliIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M16.7 6.1c1.1 3.2-.7 7.8-4 10.6-2.3 2-5.2 2.6-6.8 1.7-.7-.4-.7-1.2 0-1.6 2.5-1.5 4.1-3.6 5.2-6.1 1-2.3 2.8-4.2 5-4.7l.6.1Z"
        fill="currentColor"
        fillOpacity="0.13"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M16.4 6.3c-.2-1.6.5-2.8 1.8-3.5" stroke="#2E9E57" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M16.4 6.3c1-.4 1.9-.2 2.8.4" stroke="#2E9E57" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

const TAG_DECOR = {
  "high protein": { icon: DrumstickIcon, iconClass: "text-[#A34723]", pillClass: "bg-[#FDE6D8] text-[#7C2D12] border-[#F2B38D]" },
  comfort: { icon: HeartIcon, iconClass: "text-[#C96A1B]", iconSize: "h-[1.42rem] w-[1.42rem]", pillClass: "bg-[#FFE7C7] text-[#8A4B14] border-[#F5C37A]" },
  "carb heavy": { icon: Wheat, iconClass: "text-[#B38717]", pillClass: "bg-[#F8E6B8] text-[#7A5A10] border-[#E5C86D]" },
  quick: { icon: Timer, iconClass: "text-[#1D7FA6]", pillClass: "bg-[#DDF5FF] text-[#124E68] border-[#96D7F2]" },
  cheat: { icon: PizzaSliceIcon, iconClass: "text-[#C6582C]", iconSize: "h-[1.42rem] w-[1.42rem]", pillClass: "bg-[#FFD8CC] text-[#8A2F16] border-[#F39B7A]" },
  easy: { icon: Zap, iconClass: "text-[#F5B700]", pillClass: "bg-[#FFF4BF] text-[#8A6700] border-[#F2D35E]" },
  fit: { icon: Dumbbell, iconClass: "text-[#1F8A4D]", pillClass: "bg-[#DDF7E7] text-[#17603A] border-[#9FDEB8]" },
  premium: { icon: CoinStackIcon, iconClass: "text-[#C69A00]", pillClass: "bg-[#FFF1B8] text-[#8A6700] border-[#E8C95B]" },
  veg: { icon: Leaf, iconClass: "text-[#33A047]", pillClass: "bg-[#E4F8D9] text-[#236A1C] border-[#A9E08D]" },
  fancy: { icon: FancyStarsIcon, iconClass: "text-[#7C4CC2]", pillClass: "bg-[#F1E8FF] text-[#5C2D91] border-[#CEB5F6]" },
  budget: { icon: WalletIcon, iconClass: "text-[#9B6A4A]", pillClass: "bg-[#F3E8E2] text-[#7A4B35] border-[#D6B6A6]" },
  winter: { icon: Snowflake, iconClass: "text-[#3C89C9]", pillClass: "bg-[#E3F2FF] text-[#1E4F7A] border-[#A9D2F5]" },
  "late night": { icon: MoonStar, iconClass: "text-[#5E54C7]", pillClass: "bg-[#E8E6FF] text-[#3E358C] border-[#B8B2F3]" },
  light: { icon: PlateIcon, iconClass: "text-[#7C8796]", pillClass: "bg-[#F5F6F8] text-[#505A68] border-[#D5DBE3]" },
  vegan: { icon: Sprout, iconClass: "text-[#2E9E57]", pillClass: "bg-[#E0F7E9] text-[#1F6A3D] border-[#A7E2BE]" },
  "low carb": { icon: NoWheatIcon, iconClass: "text-[#C53A4A]", pillClass: "bg-[#FFE3E0] text-[#8A1F2D] border-[#F3A0A9]" },
  spicy: { icon: ChiliIcon, iconClass: "text-[#D94A2E]", pillClass: "bg-[#FFD7D2] text-[#922B21] border-[#F28A7B]" },
  gourmet: { icon: ChefHat, iconClass: "text-[#8A6A46]", pillClass: "bg-[#F4ECE3] text-[#6D4C2F] border-[#D6C0A8]" },
  summer: { icon: Sun, iconClass: "text-[#D9A400]", pillClass: "bg-[#FFF0BF] text-[#8A5A00] border-[#F0CB68]" },
  "date night": { icon: ClinkingGlassesIcon, iconClass: "text-[#B13D56]", pillClass: "bg-[#FFE3EA] text-[#8E2338] border-[#F2A7B8]" },
  pasta: { icon: PastaPlateIcon, iconClass: "text-[#D99116]", iconSize: "h-[1.42rem] w-[1.42rem]", pillClass: "bg-[#FDE68A] text-[#78350F] border-[#F59E0B]" },
  italian: { icon: ItalianFlagIcon, iconClass: "text-black/50", iconSize: "h-[1.45rem] w-[1.45rem]", pillClass: "bg-[#DCFCE7] text-[#14532D] border-[#EF4444]" },
  ethnic: { icon: Globe2, iconClass: "text-[#3B82F6]", pillClass: "bg-[#DBEAFE] text-[#1E3A8A] border-[#60A5FA]" },
  seafood: { icon: Fish, iconClass: "text-[#0891B2]", pillClass: "bg-[#CFFAFE] text-[#155E75] border-[#22D3EE]" },
  aesthetic: { icon: Camera, iconClass: "text-[#DB2777]", pillClass: "bg-[#FCE7F3] text-[#831843] border-[#F472B6]" },
  fresh: { icon: SaladIcon, iconClass: "text-[#10B981]", iconSize: "h-[1.42rem] w-[1.42rem]", pillClass: "bg-[#D1FAE5] text-[#065F46] border-[#34D399]" },
  asian: { icon: ChopsticksIcon, iconClass: "text-[#DC2626]", iconSize: "h-[1.45rem] w-[1.45rem]", pillClass: "bg-[#FEE2E2] text-[#7F1D1D] border-[#F87171]" },
  fried: { icon: FriedIcon, iconClass: "text-[#C46A1A]", iconSize: "h-[1.42rem] w-[1.42rem]", pillClass: "bg-[#FFEDD5] text-[#7C2D12] border-[#FB923C]" },
  delivery: { icon: DeliveryBagIcon, iconClass: "text-[#0EA5E9]", iconSize: "h-[1.45rem] w-[1.45rem]", pillClass: "bg-[#E0F2FE] text-[#075985] border-[#38BDF8]" },
  dessert: { icon: DessertIcon, iconClass: "text-[#DB2777]", iconSize: "h-[1.42rem] w-[1.42rem]", pillClass: "bg-[#FCE7F3] text-[#9D174D] border-[#F9A8D4]" },
  american: { icon: AmericanFlagIcon, iconClass: "text-black/50", iconSize: "h-[1.45rem] w-[1.45rem]", pillClass: "bg-[#DBEAFE] text-[#1E3A8A] border-[#EF4444]" },
  rice: { icon: RiceIcon, iconClass: "text-[#C8A31B]", iconSize: "h-[1.42rem] w-[1.42rem]", pillClass: "bg-[#FEFCE8] text-[#713F12] border-[#FDE047]" },
  "fast food": { icon: FastFoodIcon, iconClass: "text-[#E11D48]", iconSize: "h-[1.45rem] w-[1.45rem]", pillClass: "bg-[#FFE4E6] text-[#9F1239] border-[#FB7185]" },
};

function TopActionButton({ href, icon: Icon, label, highlighted = false }) {
  return (
    <Link
      href={href}
      className="top-action-btn relative"
      aria-label={label}
    >
      <Icon size={18} />
      {highlighted ? <span className="no-accent-border absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#E64646]" /> : null}
    </Link>
  );
}

function SearchBar({ value, onChange, placeholder }) {
  return (
    <div className="relative">
      <SearchIcon size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-black/40" />
      <input
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        className="min-h-[2.75rem] w-full rounded-[0.95rem] border border-black/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.96)_0%,rgba(246,241,232,0.96)_100%)] py-2 pl-10 pr-3.5 text-[16px] text-black shadow-[0_10px_22px_rgba(0,0,0,0.055)] placeholder:text-black/38 focus:outline-none focus:ring-2 focus:ring-black/12"
      />
    </div>
  );
}

function DishPreview({ dish, title, t, priority = false, featuredTrophy = false, onOpen }) {
  const hasMedia = hasDishMedia(dish);
  const imageUrl = hasMedia ? getDishImageUrl(dish, "thumb") : "";
  const ownerPhoto = getDishOwnerPhoto(dish);
  const isRestaurant = String(dish?.dishMode || "").toLowerCase() === "restaurant";
  const restaurantName = String(dish?.restaurant?.name || dish?.restaurantName || dish?.placeName || "").trim();
  const ingredientItems = !isRestaurant ? getDishIngredientItems(dish).slice(0, 5) : [];
  const accentColor = isRestaurant ? "#E64646" : "#E4B43F";
  useEffect(() => {
    warmExploreImage(imageUrl);
    warmExploreImage(ownerPhoto);
  }, [imageUrl, ownerPhoto]);
  const renderNoPhotoMetadata = () => (
    <div className={`pointer-events-none absolute z-20 flex items-end ${isRestaurant ? "inset-x-3 bottom-[4.45rem]" : "inset-x-2 bottom-[3.05rem] min-h-7"}`}>
      {isRestaurant ? (
        restaurantName ? (
          <div className="max-w-full truncate rounded-full border border-[#E64646]/38 bg-[#2A1010]/88 px-3.5 py-1.5 text-[12px] font-black leading-none text-[#FFD4D0] shadow-[0_0_18px_rgba(230,70,70,0.18)]">
            {restaurantName}
          </div>
        ) : null
      ) : (
        <div className="flex max-h-[3.45rem] flex-wrap items-end gap-1 overflow-hidden pb-0.5">
          {ingredientItems.length ? (
            ingredientItems.map((item) => (
              <span
                key={item.key}
                className="inline-flex min-h-6 items-center rounded-full border px-2 py-0.5 text-[10px] font-bold leading-none"
                style={getIngredientPillStyle(item.color, true)}
              >
                {item.name}
              </span>
            ))
          ) : (
            <span className="rounded-full border border-[#E4B43F]/36 bg-[#241B08]/86 px-2.5 py-1 text-[10px] font-black leading-none text-[#FFE7A6]">
              Ricetta
            </span>
          )}
        </div>
      )}
    </div>
  );
  return (
    <div className="cv-tile w-full">
      <div className={`explore-dish-preview pressable-card relative w-full bg-white rounded-2xl overflow-hidden cursor-pointer border-2 shadow-none ${String(dish?.dishMode || "").toLowerCase() === "restaurant" ? "restaurant-accent-border" : "default-accent-border"}`}>
        <SafeDishOpenButton href={`/dish/${dish.id}?source=public&mode=single`} label="Open dish card" onOpen={onOpen} />
        <DishRatingBadge dish={dish} />
        {featuredTrophy ? (
          <div className="pointer-events-none absolute left-2.5 top-2.5 z-20 flex items-center justify-center text-[#F7D76B] drop-shadow-[0_2px_5px_rgba(0,0,0,0.75)]">
            <Trophy size={20} strokeWidth={2.6} />
          </div>
        ) : null}
        {hasMedia ? (
          <img
            src={imageUrl}
            alt={dish.name}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : "auto"}
            decoding="async"
            className="w-full h-36 object-cover"
            onError={(e) => {
              e.currentTarget.src = DEFAULT_DISH_IMAGE;
            }}
          />
        ) : (
          <div className="relative h-36 w-full overflow-hidden bg-black">
            <div
              className="pointer-events-none absolute inset-0 rounded-[0.95rem]"
              style={{ boxShadow: `inset 0 0 0 2px ${accentColor}, inset 0 0 28px ${isRestaurant ? "rgba(230,70,70,0.18)" : "rgba(228,180,63,0.16)"}` }}
            />
            {renderNoPhotoMetadata()}
          </div>
        )}
      </div>
      <div className="mt-2 min-w-0 px-0.5">
        <div className="truncate text-[15px] font-black leading-tight text-black">{dish.name || t("Untitled dish")}</div>
        <div className="mt-1 flex min-w-0 items-center gap-1.5">
          {ownerPhoto ? (
            <img src={ownerPhoto} alt="" loading="eager" decoding="async" className="h-4 w-4 shrink-0 rounded-full object-cover" />
          ) : (
            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-black/10 text-[8px] font-black text-black/45">
              {getDishOwnerLabel(dish).slice(0, 1).toUpperCase()}
            </span>
          )}
          <div className="min-w-0 truncate text-[12px] font-semibold leading-tight text-black/48">{getDishOwnerLabel(dish)}</div>
        </div>
      </div>
    </div>
  );
}

function SearchResultsGrid({ dishes, t, onDishOpen }) {
  if (!dishes.length) {
    return (
      <div className="rounded-[1.35rem] border border-black/8 bg-white/72 px-4 py-10 text-center text-sm font-semibold text-black/48">
        {t("No dishes found")}
      </div>
    );
  }

  return (
    <section className="pb-7">
      <div className="grid grid-cols-2 gap-3">
        {dishes.map((dish, index) => (
          <DishPreview
            key={`search-${dish.id}`}
            dish={dish}
            title="Search"
            t={t}
            priority={index < 4}
            featuredTrophy={false}
            onOpen={() => onDishOpen?.(dishes, index, "search")}
          />
        ))}
      </div>
    </section>
  );
}

function CategoryTitle({ row, t, darkMode = false }) {
  if (row.key.startsWith("restaurant-")) {
    return (
      <div className="flex min-w-0 items-center gap-2">
        <span className={`min-w-0 truncate text-[1.28rem] font-bold tracking-tight ${darkMode ? "text-white" : "text-black"}`}>{row.title}</span>
        {Number(row.averageRating || 0) > 0 ? (
          <RatingStars
            value={row.averageRating}
            readOnly
            size="text-[0.88rem]"
            className="shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]"
          />
        ) : null}
      </div>
    );
  }

  if (row.key === "most-saved") {
    return (
      <div className="flex items-center gap-2">
        <span className={`text-[1.28rem] font-bold tracking-tight ${darkMode ? "text-white" : "text-black"}`}>{toTitleCase(t(row.title))}</span>
        <Trophy size={22} strokeWidth={2.2} className="text-[#D7B443]" />
      </div>
    );
  }

  if (row.key === "trending") {
    return (
      <div className="flex items-center gap-2">
        <span className={`text-[1.28rem] font-bold tracking-tight ${darkMode ? "text-white" : "text-black"}`}>{toTitleCase(t(row.title))}</span>
        <Flame size={22} strokeWidth={2.2} className="text-[#F26A21]" />
      </div>
    );
  }

  const decor = TAG_DECOR[String(row.rawTag || "").toLowerCase()] || {
    icon: Users,
    iconClass: "text-black/55",
    iconSize: "h-[1.3rem] w-[1.3rem]",
    pillClass: getTagChipClass(row.rawTag || row.title, true),
  };
  const Icon = decor.icon;
  const darkPillClass = getDarkTagChipClass(row.rawTag || row.title, true);

  const displayTitle = toTitleCase(t(String(row.rawTag || row.title || "")));
  return (
    <div className="flex items-center gap-2">
      <span className={`explore-category-pill no-accent-border inline-flex items-center rounded-full border px-4 py-1.5 text-[1.05rem] font-semibold ${
        darkMode ? darkPillClass : decor.pillClass
      }`}>
        {displayTitle}
      </span>
      {Icon ? <Icon className={`${decor.iconSize || "h-[1.3rem] w-[1.3rem]"} shrink-0 ${decor.iconClass || ""}`} /> : null}
    </div>
  );
}

function ExploreRow({ row, onExpand, t, darkMode = false, rowIndex = 0, onDishOpen }) {
  const { title, dishes } = row;
  const visible = dishes;
  if (!visible.length) return null;
  const isRestaurantRow = row.key.startsWith("restaurant-");

  return (
    <section className="explore-row no-accent-border mb-6 shadow-none" style={{ boxShadow: "none" }}>
      <div className="no-accent-border mb-2.5 flex items-center justify-between shadow-none">
        {isRestaurantRow ? (
          <button
            type="button"
            onClick={() => {
              if (!row.placeId) return;
              window.location.href = `/map?placeId=${encodeURIComponent(row.placeId)}`;
            }}
            className="no-accent-border min-w-0 bg-transparent text-left"
            aria-label={`Open ${title} on map`}
          >
            <CategoryTitle row={row} t={t} darkMode={darkMode} />
          </button>
        ) : (
          <button
            type="button"
            onClick={onExpand}
            className="no-accent-border min-w-0 bg-transparent text-left"
            aria-label={`Open ${title}`}
          >
            <CategoryTitle row={row} t={t} darkMode={darkMode} />
          </button>
        )}
        {dishes.length > 3 ? (
          <button
            type="button"
            onClick={onExpand}
            className="explore-expand-btn no-accent-border w-10 h-10 rounded-[1rem] border border-black/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.96)_0%,rgba(246,241,232,0.96)_100%)] flex items-center justify-center"
            aria-label={`Open ${title}`}
          >
            <ChevronRight size={18} className="rotate-90" />
          </button>
        ) : null}
      </div>
      <div className="no-accent-border flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory shadow-none [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {visible.map((dish, index) => (
          <div key={`${title}-${dish.id}`} className="snap-start basis-[48%] min-w-[48%] shrink-0">
            <DishPreview
              dish={dish}
              title={title}
              t={t}
              priority={rowIndex < 2 && index < 2}
              onOpen={() => onDishOpen?.(visible, index, row.key)}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

function LeaderboardRail({ questions = [], t, darkMode = false }) {
  const [open, setOpen] = useState(false);
  if (!questions.length) return null;
  const accents = {
    red: { border: "border-[#E64646]", text: "text-[#E64646]", glow: "from-[#E64646]/24" },
    orange: { border: "border-[#F26A21]", text: "text-[#F26A21]", glow: "from-[#F26A21]/20" },
    yellow: { border: "border-[#D7B443]", text: "text-[#D7B443]", glow: "from-[#D7B443]/18" },
    blue: { border: "border-[#5CB7E8]", text: "text-[#5CB7E8]", glow: "from-[#5CB7E8]/18" },
    pink: { border: "border-[#D96EEA]", text: "text-[#D96EEA]", glow: "from-[#D96EEA]/18" },
  };
  return (
    <section className="mb-3">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={`no-accent-border mb-2 flex w-full items-center justify-between rounded-[1.05rem] px-0 py-1 text-left ${
          darkMode ? "text-white" : "text-black"
        }`}
        aria-expanded={open}
      >
        <div className="flex items-center gap-2">
          <h2 className={`text-[1.28rem] font-bold tracking-tight ${darkMode ? "text-white" : "text-black"}`}>Leaderboard</h2>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-[#E64646]">
            <path d="M4 11.25H8.35V20H4V11.25Z" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round" />
            <path d="M9.85 4H14.15V20H9.85V4Z" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round" />
            <path d="M15.65 8.25H20V20H15.65V8.25Z" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round" />
            <path d="M3 20H21" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
          </svg>
        </div>
        <span className="explore-expand-btn no-accent-border flex h-10 w-10 items-center justify-center rounded-[1rem] border border-black/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.96)_0%,rgba(246,241,232,0.96)_100%)]">
          <ChevronRight size={18} className={`transition-transform ${open ? "rotate-90" : ""}`} />
        </span>
      </button>
      {open ? (
      <div className="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {questions.map((question, index) => {
          const accent = accents[question.accent] || accents.red;
          const featured = index === 0;
          const hot = Number(question.recentVotes || 0) > 0;
          const cardBorder = featured ? "#E64646" : darkMode ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.12)";
          return (
            <Link
              href={`/leaderboard/${question.id}`}
              key={question.id}
              className={`relative ${questions.length > 3 ? "min-w-[29%] basis-[29%]" : "min-w-[31.5%] basis-[31.5%]"} snap-start overflow-hidden rounded-[1.05rem] border p-2.5 ${
                darkMode
                  ? "bg-[#121212]"
                  : "bg-white"
              }`}
              style={{
                borderColor: cardBorder,
                boxShadow: featured ? "inset 0 0 0 1.5px #E64646, inset 0 0 18px rgba(230,70,70,0.18), 0 8px 18px rgba(0,0,0,0.12)" : "0 8px 18px rgba(0,0,0,0.12)",
              }}
            >
              <div className={`mb-2 inline-flex min-h-[0.9rem] items-center gap-1 text-[7px] font-black uppercase tracking-[0.04em] ${featured ? "text-[#E64646]" : accent.text}`}>
                {hot ? <Flame size={9} fill="currentColor" /> : null}
                {question.label || t("IN TREND")}
              </div>
              <div className={`min-h-[2.25rem] text-[0.7rem] font-black leading-tight ${darkMode ? "text-white" : "text-black"}`}>
                {question.title}
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span className={`text-[9px] font-bold ${featured ? "text-[#E64646]" : accent.text}`}>+{Math.max(0, Number(question.totalVotes || 0))}</span>
                <span className={`flex h-7 w-7 items-center justify-center rounded-full border ${featured ? "border-[#E64646]" : accent.border} ${darkMode ? "bg-white/5" : "bg-black/5"}`}>
                  <MessageCircle size={13} className={darkMode ? "text-white" : "text-black"} />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
      ) : null}
    </section>
  );
}

function ClaudeCategoryTile({ dish, t, featured = false, priority = false, onOpen }) {
  const hasMedia = hasDishMedia(dish);
  const imageUrl = hasMedia ? getDishImageUrl(dish, "thumb") : "";
  const ownerPhoto = getDishOwnerPhoto(dish);
  const accent = modeAccent(dish);
  const saves = Math.max(0, Number(dish.saves || 0));
  useEffect(() => {
    warmExploreImage(imageUrl);
  }, [imageUrl]);
  return (
    <div
      className="pressable-card no-accent-border"
      style={{
        position: "relative",
        gridColumn: featured ? "span 2" : undefined,
        aspectRatio: featured ? "16 / 11" : "4 / 5",
        borderRadius: featured ? 22 : 18,
        overflow: "hidden",
        border: "1px solid rgba(255,255,255,0.08)",
        background: "#111114",
      }}
    >
      <SafeDishOpenButton href={`/dish/${dish.id}?source=public&mode=single`} label="Open dish card" onOpen={onOpen} />
      <DishRatingBadge dish={dish} className="left-2.5 top-2.5" />
      {hasMedia ? (
        <img
          src={imageUrl}
          alt={dish.name}
          loading="eager"
          fetchPriority={priority ? "high" : "auto"}
          decoding="async"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          onError={(e) => {
            e.currentTarget.src = DEFAULT_DISH_IMAGE;
          }}
        />
      ) : (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: `radial-gradient(circle at 50% 40%, ${accent.tint}, transparent 70%)`, color: accent.soft, fontSize: 13, fontWeight: 700 }}>
          {t("No photo")}
        </div>
      )}
      <div aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "50%", pointerEvents: "none", background: "linear-gradient(to top, rgba(0,0,0,0.76) 0%, rgba(0,0,0,0.36) 50%, rgba(0,0,0,0) 100%)" }} />
      <div style={{ position: "absolute", left: featured ? 14 : 11, right: featured ? 14 : 11, bottom: featured ? 13 : 10, pointerEvents: "none", color: "#fff" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: featured ? 21 : 15, fontWeight: 750, letterSpacing: featured ? "-0.025em" : "-0.015em", lineHeight: 1.15, textShadow: "0 1px 8px rgba(0,0,0,0.5)", minWidth: 0 }}>
          <span style={{ flex: "none", width: 7, height: 7, borderRadius: 999, background: accent.color, boxShadow: `0 0 8px ${accent.color}` }} />
          <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{dish.name || t("Untitled dish")}</span>
        </div>
        <div style={{ marginTop: 5, display: "flex", alignItems: "center", gap: 6, minWidth: 0, fontSize: 11.5, fontWeight: 700, color: "rgba(255,255,255,0.8)", textShadow: "0 1px 6px rgba(0,0,0,0.5)" }}>
          {ownerPhoto ? <img src={ownerPhoto} alt="" style={{ width: 16, height: 16, borderRadius: 999, objectFit: "cover", flex: "none" }} /> : null}
          <span style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{getDishOwnerLabel(dish)}</span>
          {saves > 0 ? (
            <span style={{ flex: "none", display: "flex", alignItems: "center", gap: 3 }}>
              <Users size={12} strokeWidth={2.3} />
              {saves}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ClaudeExpandedCategory({ row, onClose, t, darkMode = false, onDishOpen }) {
  const tk = cvTokens(darkMode);
  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto" style={{ background: tk.bg || (darkMode ? "#0a0a0b" : "#f5f5f7") }}>
      <div className="min-h-screen px-4 pt-1 pb-24" style={{ color: tk.text }}>
        <div className="app-top-nav -mx-4 px-4" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              {getClaudeRowIcon(row)}
              <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800, letterSpacing: "-0.04em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{getClaudeRowTitle(row, t)}</h1>
            </div>
            <div style={{ marginTop: 2, fontSize: 13, fontWeight: 650, color: tk.text3 }}>
              {row.dishes.length} {t(row.dishes.length === 1 ? "dish" : "dishes")}
            </div>
          </div>
          <CircleButton tk={tk} label="Close" onClick={onClose}>
            <X size={18} />
          </CircleButton>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          {row.dishes.map((dish, index) => (
            <ClaudeCategoryTile
              key={`${row.key}-${dish.id}`}
              dish={dish}
              t={t}
              featured={index === 0}
              priority={index < 5}
              onOpen={() => onDishOpen?.(row.dishes, index, row.key)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function ExpandedCategoryModal({ row, onClose, t, darkMode = false, onDishOpen, claudeUI = false }) {
  if (!row) return null;
  if (claudeUI) return <ClaudeExpandedCategory row={row} onClose={onClose} t={t} darkMode={darkMode} onDishOpen={onDishOpen} />;
  return (
    <div className="fixed inset-0 z-[80] bg-[#F7F2E8]/95 backdrop-blur-md overflow-y-auto">
      <div className="min-h-screen px-5 pt-1 pb-24 text-black">
        <div className="app-top-nav -mx-5 mb-6 px-5 flex items-center justify-between">
          <div className="min-w-0 pr-4">
            <CategoryTitle row={row} t={t} darkMode={darkMode} />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 rounded-[1.1rem] border border-black/10 bg-white shadow-[0_10px_24px_rgba(0,0,0,0.08)] flex items-center justify-center"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {row.dishes.map((dish, index) => (
            <DishPreview
              key={`${row.key}-${dish.id}`}
              dish={dish}
              title={row.title}
              t={t}
              priority={index < 4}
              onOpen={() => onDishOpen?.(row.dishes, index, row.key)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}


/* ---------------------------------------------------------------------------
   Claude version of Explore. Rendered only when the Claude version switch is
   on; uses the same data and handlers as the original components above.
   --------------------------------------------------------------------------- */

function getClaudeRowTitle(row, t) {
  if (row.key.startsWith("restaurant-")) return row.title;
  if (row.key === "most-saved" || row.key === "trending" || row.key === "for-you") return toTitleCase(t(row.title));
  return toTitleCase(t(String(row.rawTag || row.title || "")));
}

function ClaudeDishTile({ dish, t, tk, priority = false, onOpen, width = 168 }) {
  const hasMedia = hasDishMedia(dish);
  const imageUrl = hasMedia ? getDishImageUrl(dish, "thumb") : "";
  const ownerPhoto = getDishOwnerPhoto(dish);
  const accent = modeAccent(dish);
  useEffect(() => {
    warmExploreImage(imageUrl);
  }, [imageUrl]);
  return (
    <div style={{ width, flex: "none", display: "flex", flexDirection: "column", gap: 8 }}>
      <div
        className="no-accent-border"
        style={{ position: "relative", height: width, borderRadius: 22, overflow: "hidden", border: `1.5px solid ${accent.color}`, background: tk.surface2 }}
      >
        <SafeDishOpenButton href={`/dish/${dish.id}?source=public&mode=single`} label="Open dish card" onOpen={onOpen} />
        <DishRatingBadge dish={dish} className="left-2.5 top-2.5" />
        {hasMedia ? (
          <img
            src={imageUrl}
            alt={dish.name}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : "auto"}
            decoding="async"
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            onError={(e) => {
              e.currentTarget.src = DEFAULT_DISH_IMAGE;
            }}
          />
        ) : (
          <div style={{ width: "100%", height: "100%", display: "grid", placeItems: "center", background: `radial-gradient(circle at 50% 40%, ${accent.tint}, transparent 70%)`, color: accent.soft, fontSize: 13, fontWeight: 700 }}>
            {t("No photo")}
          </div>
        )}
      </div>
      <div style={{ minWidth: 0, padding: "0 2px" }}>
        <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: "-0.01em", color: tk.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{dish.name || t("Untitled dish")}</div>
        <div style={{ marginTop: 3, display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
          {ownerPhoto ? (
            <img src={ownerPhoto} alt="" style={{ width: 16, height: 16, borderRadius: 999, objectFit: "cover", flex: "none" }} />
          ) : null}
          <span style={{ fontSize: 12.5, color: tk.text3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{getDishOwnerLabel(dish)}</span>
        </div>
      </div>
    </div>
  );
}

function ClaudeRankedList({ row, t, tk, onExpand, onDishOpen }) {
  if (row.pending) {
    return (
      <section style={{ marginBottom: 28 }}>
        <SectionHeader tk={tk} title={getClaudeRowTitle(row, t)} icon={getClaudeRowIcon(row)} />
        <GroupedList tk={tk}>
          {[0, 1, 2].map((index) => (
            <div key={index}>
              {index > 0 ? <Divider tk={tk} inset={98} /> : null}
              <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px" }}>
                <span style={{ width: 22, flex: "none" }} />
                <span className="animate-pulse" style={{ width: 52, height: 52, borderRadius: 14, background: tk.surface2, flex: "none" }} />
                <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 7 }}>
                  <span className="animate-pulse" style={{ width: "62%", height: 13, borderRadius: 7, background: tk.surface2 }} />
                  <span className="animate-pulse" style={{ width: "38%", height: 10, borderRadius: 6, background: tk.surface2 }} />
                </span>
              </div>
            </div>
          ))}
        </GroupedList>
      </section>
    );
  }
  const dishes = row.dishes.slice(0, 3);
  const medal = ["#ffcc4d", "#cfd5dd", "#d99566"];
  return (
    <section style={{ marginBottom: 28 }}>
      <SectionHeader tk={tk} title={getClaudeRowTitle(row, t)} icon={getClaudeRowIcon(row)} action={row.dishes.length > 3 ? t("See all") : null} onAction={onExpand} />
      <GroupedList tk={tk}>
        {dishes.map((dish, index) => {
          const accent = modeAccent(dish);
          const imageUrl = hasDishMedia(dish) ? getDishImageUrl(dish, "thumb") : "";
          return (
            <div key={dish.id}>
              {index > 0 ? <Divider tk={tk} inset={98} /> : null}
              <button
                type="button"
                onClick={() => onDishOpen?.(row.dishes, index, row.key)}
                className="no-accent-border"
                style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", border: 0, background: "transparent", textAlign: "left", color: tk.text }}
              >
                <span style={{ width: 22, fontSize: 18, fontWeight: 800, color: medal[index], textAlign: "center", flex: "none" }}>{index + 1}</span>
                <span style={{ width: 52, height: 52, borderRadius: 14, overflow: "hidden", border: `1.5px solid ${accent.color}`, flex: "none", background: tk.surface2 }}>
                  {imageUrl ? <img src={imageUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : null}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 15, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{dish.name || t("Untitled dish")}</span>
                  <span style={{ display: "block", fontSize: 12.5, color: tk.text3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{getDishOwnerLabel(dish)}</span>
                </span>
                {Number(dish.saves || 0) > 0 ? (
                  <span style={{ fontSize: 13, fontWeight: 700, color: tk.text2, flex: "none", display: "flex", alignItems: "center", gap: 4 }}>
                    <Users size={13} strokeWidth={2.3} />
                    {Number(dish.saves)}
                  </span>
                ) : null}
              </button>
            </div>
          );
        })}
      </GroupedList>
    </section>
  );
}

function getClaudeRowIcon(row) {
  if (row.key === "most-saved") return <Trophy size={20} strokeWidth={2.2} className="shrink-0 text-[#D7B443]" />;
  if (row.key === "for-you") return <Sparkles size={20} strokeWidth={2.2} className="shrink-0 text-[#2BD36B]" />;
  if (row.key === "trending") return <Flame size={20} strokeWidth={2.2} className="shrink-0 text-[#F26A21]" />;
  if (row.key.startsWith("restaurant-")) return null;
  const decor = TAG_DECOR[String(row.rawTag || "").toLowerCase()];
  if (!decor?.icon) return null;
  const Icon = decor.icon;
  return <Icon className={`h-[1.3rem] w-[1.3rem] shrink-0 ${decor.iconClass || ""}`} strokeWidth={2.2} />;
}

// Renders a rail only once it gets near the screen (Explore scrolls in its own container,
// so observe against that, not the window). Same approach as RestaurantExplore.
function useNearScroller(initial = false) {
  const ref = useRef(null);
  const [near, setNear] = useState(initial);
  useEffect(() => {
    if (near) return undefined;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return undefined;
    }
    let root = node.parentElement;
    while (root && root !== document.body) {
      const overflowY = window.getComputedStyle(root).overflowY;
      if (overflowY === "auto" || overflowY === "scroll") break;
      root = root.parentElement;
    }
    if (root === document.body) root = null;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { root, rootMargin: "1200px 0px 1200px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [near]);
  return [ref, near];
}

const EXPLORE_ROW_LIMIT = 12; // "See all" has the rest

function ClaudeExploreRow({ row, onExpand, t, tk, rowIndex = 0, onDishOpen }) {
  const [railRef, near] = useNearScroller(rowIndex < 3);
  if (!row.dishes.length) return null;
  if (row.key === "most-saved") {
    return <ClaudeRankedList row={row} t={t} tk={tk} onExpand={onExpand} onDishOpen={onDishOpen} />;
  }
  const isRestaurantRow = row.key.startsWith("restaurant-");
  const openRestaurant = () => {
    if (row.placeId) window.location.href = `/map?placeId=${encodeURIComponent(row.placeId)}`;
  };
  if (!near) return <section ref={railRef} style={{ height: 270, marginBottom: 28 }} aria-hidden="true" />;
  return (
    <section ref={railRef} style={{ marginBottom: 28 }}>
      <SectionHeader
        tk={tk}
        title={getClaudeRowTitle(row, t)}
        icon={isRestaurantRow ? (Number(row.averageRating || 0) > 0 ? <RatingStars value={row.averageRating} readOnly size="text-[0.85rem]" className="shrink-0" /> : null) : getClaudeRowIcon(row)}
        action={isRestaurantRow ? (row.placeId ? t("Map") : null) : row.dishes.length > 3 ? t("See all") : null}
        onAction={isRestaurantRow ? openRestaurant : onExpand}
      />
      <div className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ display: "flex", alignItems: "flex-start", gap: 12, overflowX: "auto", overflowY: "hidden", overscrollBehaviorX: "contain", WebkitOverflowScrolling: "touch", margin: "0 -16px", padding: "0 16px 6px 16px" }}>
        {row.dishes.slice(0, EXPLORE_ROW_LIMIT).map((dish, index) => (
          <div key={`${row.key}-${dish.id}`}>
            <ClaudeDishTile dish={dish} t={t} tk={tk} priority={rowIndex < 2 && index < 2} onOpen={() => onDishOpen?.(row.dishes, index, row.key)} />
          </div>
        ))}
      </div>
    </section>
  );
}

function ClaudeLeaderboardRail({ questions = [], t, tk }) {
  if (!questions.length) return null;
  const palette = {
    red: { from: "#3a1414", to: "#1a0c0c", line: "rgba(230,70,70,0.4)", text: "#ff6b6b" },
    orange: { from: "#3a1f0e", to: "#1a100a", line: "rgba(242,106,33,0.4)", text: "#ff8f4d" },
    yellow: { from: "#33270b", to: "#1a140a", line: "rgba(255,176,32,0.4)", text: "#ffc85a" },
    blue: { from: "#10283a", to: "#0b1620", line: "rgba(63,181,255,0.35)", text: "#5cc3ff" },
    pink: { from: "#33103a", to: "#180a1c", line: "rgba(217,110,234,0.35)", text: "#e58cf2" },
  };
  return (
    <section style={{ marginBottom: 28 }}>
      <SectionHeader tk={tk} title="Leaderboard" />
      <div className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ display: "flex", gap: 10, overflowX: "auto", overscrollBehaviorX: "contain", margin: "0 -16px", padding: "0 16px 4px 16px" }}>
        {questions.map((question, index) => {
          const accent = index === 0 ? palette.red : palette[question.accent] || palette.red;
          const votes = Math.max(0, Number(question.totalVotes || 0));
          return (
            <Link
              key={question.id}
              href={`/leaderboard/${question.id}`}
              className="no-accent-border"
              style={{ width: 168, flex: "none", minHeight: 116, boxSizing: "border-box", borderRadius: 22, padding: 14, background: `linear-gradient(150deg, ${accent.from} 0%, ${accent.to} 100%)`, border: `1px solid ${accent.line}`, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 8, color: "#f5f5f7", textDecoration: "none" }}
            >
              <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: "0.12em", color: accent.text, textTransform: "uppercase", display: "flex", alignItems: "center", gap: 4 }}>
                {Number(question.recentVotes || 0) > 0 ? <Flame size={11} fill="currentColor" /> : null}
                {question.label || t("IN TREND")}
              </span>
              <span style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.2 }}>{question.title}</span>
              <span style={{ fontSize: 12, color: "rgba(255,255,255,0.62)", display: "flex", alignItems: "center", gap: 5 }}>
                <MessageCircle size={12} />
                {votes}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function ClaudeExploreHeader({ t, tk, user, hasUnreadDirects, search, onSearchChange, onSearchSubmit, searchPlaceholder, onOpenFilters, filtersActive, selectedDishMode, onSelectDishMode }) {
  const modes = [
    { value: DISH_MODE_ALL, label: "Mix" },
    { value: DISH_MODE_RESTAURANT, label: t("Restaurants"), accent: { color: CV_RED, soft: "#ff8a8a", tint: "rgba(230,70,70,0.12)" } },
    { value: DISH_MODE_COOKING, label: t("Recipes"), accent: { color: CV_AMBER, soft: "#ffc85a", tint: "rgba(255,176,32,0.12)" } },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, marginBottom: 18 }}>
      <div className="app-top-nav -mx-4 px-4" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h1 style={{ margin: 0, fontSize: 32, fontWeight: 800, letterSpacing: "-0.04em", color: tk.text }}>{t("Explore")}</h1>
        <CircleButton tk={tk} label="Open directs" href={user ? "/directs" : "/?auth=1"} as={Link} highlighted={hasUnreadDirects}>
          <Send size={19} />
        </CircleButton>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSearchSubmit?.();
        }}
        style={{ height: 50, borderRadius: 16, background: tk.surface, border: `1px solid ${tk.hairline}`, display: "flex", alignItems: "center", gap: 10, padding: "0 7px 0 16px" }}
      >
        <SearchIcon size={18} color={tk.text3} />
        <input
          type="text"
          enterKeyHint="search"
          value={search}
          onChange={onSearchChange}
          placeholder={searchPlaceholder || t("Search dishes")}
          aria-label={t("Search dishes")}
          className="profile-search-input"
          style={{ flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent", color: tk.text, fontSize: 16, fontWeight: 500 }}
        />
        <button
          type="button"
          onClick={onOpenFilters}
          aria-label={t("Add filters")}
          className="no-accent-border"
          style={{ width: 36, height: 36, borderRadius: 11, border: 0, background: filtersActive ? tk.invertBg : tk.surface3, color: filtersActive ? tk.invertText : tk.text, display: "grid", placeItems: "center" }}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
        </button>
      </form>
      <ModeSwitch tk={tk} modes={modes} value={selectedDishMode} onChange={onSelectDishMode} />
    </div>
  );
}

// Mix / Ristoranti / Ricette: one segmented control, the selected mode fills with its colour
// (green / red / amber) and slides; the others carry a small dot of their colour.
function ModeSwitch({ tk, modes, value, onChange }) {
  const index = Math.max(0, modes.findIndex((mode) => mode.value === value));
  const fills = ["#2bd36b", CV_RED, CV_AMBER]; // Mix is green, as in the app's mode picker
  const inks = ["#06210f", "#ffffff", "#1a1206"];
  return (
    <div style={{ position: "relative", display: "grid", gridTemplateColumns: `repeat(${modes.length}, minmax(0, 1fr))`, height: 46, padding: 4, borderRadius: 16, background: tk.surface, border: `1px solid ${tk.hairline}` }}>
      <span
        aria-hidden="true"
        style={{
          position: "absolute", top: 4, bottom: 4, left: 4, width: `calc((100% - 8px) / ${modes.length})`, borderRadius: 12,
          background: fills[index] || fills[0], transform: `translateX(${index * 100}%)`, transition: "transform 240ms cubic-bezier(.2,.8,.2,1), background 240ms ease",
          boxShadow: `0 4px 14px ${["rgba(43,211,107,0.3)", "rgba(230,70,70,0.35)", "rgba(255,176,32,0.3)"][index] || "transparent"}`,
        }}
      />
      {modes.map((mode, modeIndex) => {
        const active = modeIndex === index;
        return (
          <button
            key={mode.value}
            type="button"
            onClick={() => onChange(mode.value)}
            className="no-accent-border"
            style={{ position: "relative", zIndex: 1, border: 0, borderRadius: 12, background: "transparent", display: "flex", alignItems: "center", justifyContent: "center", gap: 7, fontSize: 14.5, fontWeight: active ? 800 : 650, letterSpacing: "-0.01em", color: active ? inks[modeIndex] : tk.text2, transition: "color 200ms ease" }}
          >
            {!active ? <span style={{ width: 7, height: 7, borderRadius: 999, background: fills[modeIndex] }} /> : null}
            {mode.label}
          </button>
        );
      })}
    </div>
  );
}

function ClaudeSearchResults({ dishes, t, tk, onDishOpen }) {
  if (!dishes.length) {
    return <div style={{ padding: "48px 0", textAlign: "center", fontSize: 14, fontWeight: 600, color: tk.text3 }}>{t("No dishes found")}</div>;
  }
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 14, paddingBottom: 28 }}>
      {dishes.map((dish, index) => (
        <ClaudeGridTile key={`search-${dish.id}`} dish={dish} t={t} tk={tk} priority={index < 4} onOpen={() => onDishOpen?.(dishes, index, "search")} />
      ))}
    </div>
  );
}

function ClaudeGridTile(props) {
  return (
    <div style={{ width: "100%" }}>
      <ClaudeDishTileFluid {...props} />
    </div>
  );
}

function ClaudeDishTileFluid({ dish, t, tk, priority, onOpen }) {
  const hasMedia = hasDishMedia(dish);
  const imageUrl = hasMedia ? getDishImageUrl(dish, "thumb") : "";
  const accent = modeAccent(dish);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="pressable-card no-accent-border" style={{ position: "relative", aspectRatio: "1 / 1", borderRadius: 22, overflow: "hidden", border: `1.5px solid ${accent.color}`, background: tk.surface2 }}>
        <SafeDishOpenButton href={`/dish/${dish.id}?source=public&mode=single`} label="Open dish card" onOpen={onOpen} />
        <DishRatingBadge dish={dish} className="left-2.5 top-2.5" />
        {hasMedia ? <img src={imageUrl} alt={dish.name} loading={priority ? "eager" : "lazy"} decoding="async" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : null}
      </div>
      <div style={{ fontSize: 15, fontWeight: 700, color: tk.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", padding: "0 2px" }}>{dish.name || t("Untitled dish")}</div>
    </div>
  );
}

export default function Explore() {
  const router = useRouter();
  const { user } = useAuth();
  const { t, darkMode, language } = useLanguage();
  const { hasUnread: hasUnreadDirects } = useUnreadDirects(user?.uid);
  const cachedExplore = getSessionPageCache(EXPLORE_CACHE_KEY)?.value;
  const [allDishes, setAllDishes] = useState(() => cachedExplore?.allDishes || []);
  const [trendingDishes, setTrendingDishes] = useState(() => cachedExplore?.trendingDishes || []);
  const [leaderboardQuestions, setLeaderboardQuestions] = useState(() => cachedExplore?.leaderboardQuestions || []);
  const [loading, setLoading] = useState(() => !cachedExplore);
  const [search, setSearch] = useState("");
  const [showTagsPicker, setShowTagsPicker] = useState(false);
  const [selectedTagsDraft, setSelectedTagsDraft] = useState([]);
  const [selectedTagsApplied, setSelectedTagsApplied] = useState([]);
  const [expandedRow, setExpandedRow] = useState(null);
  const [deckModal, setDeckModal] = useState(null);
  const [dishModeFilterOpen, setDishModeFilterOpen] = useState(false);
  const [selectedDishMode, setSelectedDishMode] = usePersistentDishMode("dish-mode:explore", DISH_MODE_ALL);
  const claudeUI = useClaudeUIEnabled();
  // Food profile answers drive the "For you" row.
  const [foodProfile, setFoodProfile] = useState(null);
  useEffect(() => {
    setFoodProfile(readUsableLocalFoodProfile());
    let cancelled = false;
    loadFoodProfile(user?.uid || "").then((value) => {
      if (!cancelled && value) setFoodProfile(value);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);
  const { location: currentLocation, status: locationStatus } = usePrivateGeolocation({
    enabled: selectedDishMode === DISH_MODE_RESTAURANT,
  });
  // "Most saved" breaks ties by distance in restaurant mode. While the location is still being
  // fetched (no saved one yet) the order would be wrong and then reshuffle, so wait (max 4s).
  const [locationWaitOver, setLocationWaitOver] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setLocationWaitOver(true), 4000);
    return () => window.clearTimeout(timer);
  }, []);
  const mostSavedPending =
    selectedDishMode === DISH_MODE_RESTAURANT && !currentLocation && locationStatus === "loading" && !locationWaitOver;

  const buildExploreUrl = (overrides = {}) => {
    const params = new URLSearchParams();
    const nextSearch = typeof overrides.search === "string" ? overrides.search : search;
    const nextCategory = Object.prototype.hasOwnProperty.call(overrides, "category")
      ? overrides.category
      : expandedRow?.key || "";
    if (String(nextSearch || "").trim()) {
      params.set("q", String(nextSearch).trim());
    }
    if (String(nextCategory || "").trim()) {
      params.set("category", String(nextCategory).trim());
    }
    const query = params.toString();
    return query ? `/explore?${query}` : "/explore";
  };

  useEffect(() => {
    const cached = getSessionPageCache(EXPLORE_CACHE_KEY)?.value;
    if (cached) {
      setAllDishes(cached.allDishes || []);
      setTrendingDishes(cached.trendingDishes || []);
      setLeaderboardQuestions(cached.leaderboardQuestions || []);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    loadExploreData()
      .then((data) => {
        if (!active) return;
        setAllDishes(data.allDishes || []);
        setTrendingDishes(data.trendingDishes || []);
        setLeaderboardQuestions(data.leaderboardQuestions || []);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);


  const visibleLeaderboardQuestions = useMemo(() => {
    return leaderboardQuestions.filter((question) => {
      if (selectedDishMode === DISH_MODE_ALL) return true;
      const mode = question?.dishMode === "home" ? DISH_MODE_COOKING : DISH_MODE_RESTAURANT;
      return mode === selectedDishMode;
    });
  }, [leaderboardQuestions, selectedDishMode]);
  const normalizedAppliedTags = useMemo(
    () => selectedTagsApplied.map((tag) => String(tag || "").trim().toLowerCase()).filter(Boolean),
    [selectedTagsApplied]
  );
  const searchResultDishes = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return [];
    return allDishes
      .filter((dish) => dishModeMatches(dish, selectedDishMode))
      .filter((dish) => {
        if (!normalizedAppliedTags.length) return true;
        if (!Array.isArray(dish.tags)) return false;
        const dishTags = dish.tags.map((tag) => String(tag || "").trim().toLowerCase()).filter(Boolean);
        return normalizedAppliedTags.every((tag) => dishTags.includes(tag));
      })
      .filter((dish) => {
        const name = String(dish.name || "").toLowerCase();
        const restaurantName = String(dish?.restaurant?.name || "").toLowerCase();
        const tags = Array.isArray(dish.tags) ? dish.tags.map((tag) => String(tag).toLowerCase()) : [];
        return name.includes(term) || restaurantName.includes(term) || tags.some((tag) => tag.includes(term));
      })
      .sort((a, b) => Number(b?.saves || 0) - Number(a?.saves || 0) || String(a?.name || "").localeCompare(String(b?.name || "")));
  }, [allDishes, normalizedAppliedTags, search, selectedDishMode]);
  const toggleTagFilter = (tag) => {
    setSelectedTagsDraft((prev) => {
      if (prev.includes(tag)) return prev.filter((t) => t !== tag);
      return [...prev, tag];
    });
  };

  const removeAppliedTag = (tag) => {
    const next = selectedTagsApplied.filter((t) => t !== tag);
    setSelectedTagsApplied(next);
    setSelectedTagsDraft(next);
  };

  const applyTagFilters = () => {
    setSelectedTagsApplied(selectedTagsDraft);
    setShowTagsPicker(false);
  };

  const categoryRows = useMemo(() => {
    // Restaurant mode in the new UI is drawn by RestaurantExplore; these rows (and the image
    // warm-up below, which would fetch every one of their photos) aren't shown there.
    if (selectedDishMode === DISH_MODE_RESTAURANT && !search.trim()) return [];
    const withRestaurantDistance = (items) => {
      if (selectedDishMode !== DISH_MODE_RESTAURANT || !Number.isFinite(currentLocation?.lat) || !Number.isFinite(currentLocation?.lng)) {
        return items.map((dish, index) => ({ dish, index, distance: Number.POSITIVE_INFINITY }));
      }
      return items
        .map((dish, index) => {
          const restaurantLocation = getDishRestaurantLocation(dish);
          return {
            dish,
            index,
            distance: restaurantLocation
              ? getRestaurantDistanceMeters(currentLocation, restaurantLocation)
              : Number.POSITIVE_INFINITY,
          };
        });
    };

    const sortMostSavedDishes = (items) => {
      const decorated = withRestaurantDistance(items);
      if (selectedDishMode === DISH_MODE_RESTAURANT && Number.isFinite(currentLocation?.lat) && Number.isFinite(currentLocation?.lng)) {
        return decorated
          .sort((a, b) => {
            const saveDelta = Number(b.dish?.saves || 0) - Number(a.dish?.saves || 0);
            if (saveDelta) return saveDelta;
            if (a.distance !== b.distance) return a.distance - b.distance;
            return a.index - b.index;
          })
          .map(({ dish }) => dish);
      }
      return decorated
        .sort((a, b) => Number(b.dish?.saves || 0) - Number(a.dish?.saves || 0) || a.index - b.index)
        .map(({ dish }) => dish);
    };

    const randomizeRowDishes = (items, rowKey = "") => {
      return items
        .map((dish, index) => ({
          dish,
          index,
          randomRank: Math.abs(stableHash(`${rowKey}:${dish?.id || dish?.name || index}`)),
        }))
        .sort((a, b) => a.randomRank - b.randomRank || a.index - b.index)
        .map(({ dish }) => dish);
    };

    const term = search.trim().toLowerCase();
    const normalizedSelectedTags = normalizedAppliedTags;
    const textFiltered = term
      ? allDishes.filter((dish) => {
          const name = String(dish.name || "").toLowerCase();
          const restaurantName = String(dish?.restaurant?.name || "").toLowerCase();
          const tags = Array.isArray(dish.tags) ? dish.tags.map((tag) => String(tag).toLowerCase()) : [];
          return name.includes(term) || restaurantName.includes(term) || tags.some((tag) => tag.includes(term));
        })
      : allDishes;
    const basePool =
      normalizedSelectedTags.length === 0
        ? textFiltered
        : textFiltered.filter((dish) => {
            if (!Array.isArray(dish.tags)) return false;
            const dishTags = dish.tags.map((tag) => String(tag || "").trim().toLowerCase()).filter(Boolean);
            return normalizedSelectedTags.every((tag) => dishTags.includes(tag));
          });
    const modePool = basePool.filter((dish) => dishModeMatches(dish, selectedDishMode));

    const rows = [];
    if (foodProfile) {
      rows.push({
        key: "for-you",
        title: "For you",
        dishes: pickDishesForProfile(modePool.filter((dish) => dish?.owner !== user?.uid), foodProfile, BASE_LIMIT),
      });
    }
    rows.push({
      key: "most-saved",
      title: "Most Saved",
      pending: mostSavedPending,
      dishes: mostSavedPending && !claudeUI ? [] : sortMostSavedDishes(modePool).slice(0, BASE_LIMIT),
    });

    const trendingPool = term
      ? trendingDishes.filter((dish) => {
          const name = String(dish.name || "").toLowerCase();
          const tags = Array.isArray(dish.tags) ? dish.tags.map((tag) => String(tag).toLowerCase()) : [];
          return name.includes(term) || tags.some((tag) => tag.includes(term));
        })
      : trendingDishes;
    const filteredTrendingPool = trendingPool.filter((dish) => dishModeMatches(dish, selectedDishMode));
    rows.push({
      key: "trending",
      title: "Trending Now",
      dishes: filteredTrendingPool.slice(0, BASE_LIMIT),
    });

    // Keep tag rows varied: each row prefers dishes not already shown in an earlier
    // row, and no single author takes more than a few slots in one row. Both rules
    // relax automatically when a row would otherwise end up too short.
    const MAX_DISHES_PER_AUTHOR_PER_ROW = 3;
    const MIN_ROW_LENGTH = 6;
    const getAuthorKey = (dish) => String(dish?.owner || dish?.ownerId || dish?.userId || getDishOwnerLabel(dish)).trim();
    const shownDishIds = new Set(rows.flatMap((row) => row.dishes.map((dish) => dish?.id)).filter(Boolean));
    const pickVariedRowDishes = (sortedDishes) => {
      const picked = [];
      const pickedIds = new Set();
      const perAuthor = new Map();
      const tryAdd = (dish, { allowRepeat, allowAuthorOverflow }) => {
        if (picked.length >= BASE_LIMIT || !dish?.id || pickedIds.has(dish.id)) return;
        if (!allowRepeat && shownDishIds.has(dish.id)) return;
        const author = getAuthorKey(dish);
        const authorCount = perAuthor.get(author) || 0;
        if (!allowAuthorOverflow && authorCount >= MAX_DISHES_PER_AUTHOR_PER_ROW) return;
        picked.push(dish);
        pickedIds.add(dish.id);
        perAuthor.set(author, authorCount + 1);
      };
      sortedDishes.forEach((dish) => tryAdd(dish, { allowRepeat: false, allowAuthorOverflow: false }));
      if (picked.length < MIN_ROW_LENGTH) {
        sortedDishes.forEach((dish) => tryAdd(dish, { allowRepeat: true, allowAuthorOverflow: false }));
      }
      if (picked.length < MIN_ROW_LENGTH) {
        sortedDishes.forEach((dish) => tryAdd(dish, { allowRepeat: true, allowAuthorOverflow: true }));
      }
      picked.forEach((dish) => shownDishIds.add(dish.id));
      return picked;
    };

    const tagRows = TAG_OPTIONS.map((tag) => {
      const tagged = modePool.filter(
        (dish) =>
          Array.isArray(dish.tags) &&
          dish.tags.some((dishTag) => String(dishTag).toLowerCase() === String(tag).toLowerCase())
      );
      return {
        key: `tag-${tag}`,
        rawTag: tag,
        title: String(tag),
        tagged,
        totalCount: tagged.length,
      };
    })
      .filter((row) => row.totalCount > 0)
      .sort((a, b) => b.totalCount - a.totalCount || t(a.title).localeCompare(t(b.title)))
      .map(({ tagged, ...row }) => ({
        ...row,
        dishes: randomizeRowDishes(pickVariedRowDishes(sortMostSavedDishes(tagged)), row.key),
      }));

    rows.push(...tagRows);

    return rows.filter((row) => row.dishes.length > 0);
  }, [allDishes, currentLocation?.lat, currentLocation?.lng, mostSavedPending, claudeUI, foodProfile, user?.uid, normalizedAppliedTags, search, selectedDishMode, t, trendingDishes]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const initialSearch = params.get("q") || "";
    setSearch(initialSearch);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const selectedCategory = (new URLSearchParams(window.location.search).get("category") || "").toLowerCase();
    if (!selectedCategory) {
      setExpandedRow(null);
      return;
    }
    const matched = categoryRows.find((row) => row.key.toLowerCase() === selectedCategory);
    if (matched) setExpandedRow(matched);
  }, [categoryRows]);

  const openExpandedRow = (row) => {
    setExpandedRow(row);
    router.replace(buildExploreUrl({ category: row.key }), { scroll: false });
  };

  const closeExpandedRow = () => {
    setExpandedRow(null);
    router.replace(buildExploreUrl({ category: "" }), { scroll: false });
  };
  const openDishDeck = (dishes, initialIndex = 0, key = "explore") => {
    const deckDishes = Array.isArray(dishes) ? dishes.filter(Boolean) : [];
    if (!deckDishes.length) return;
    setDeckModal({
      dishes: deckDishes,
      initialIndex: Math.max(0, Math.min(initialIndex, deckDishes.length - 1)),
      key: `${key}:${deckDishes.map((dish) => dish?.id || dish?.name || "").join("|")}`,
    });
  };
  const handleDeckSave = async (dish) => {
    if (!user?.uid || !dish?.id) {
      router.push("/?auth=1");
      return false;
    }
    return saveDishToUserList(user.uid, dish.id, dish);
  };
  const isSearching = search.trim().length > 0;
  // Ricette: "Cosa cucino?" -> fridge matcher / recipe chat (components/RecipeHelper.js).
  const [recipeHelper, setRecipeHelper] = useState(null); // "fridge" | "chat" | null
  const recipeDishes = useMemo(() => allDishes.filter((dish) => dishModeMatches(dish, DISH_MODE_COOKING)), [allDishes]);
  const submitSearch = () => {
    if (typeof document !== "undefined") document.activeElement?.blur?.();
  };

  // Every image of every category, in page order, ahead of the background queue.
  useEffect(() => {
    if (!categoryRows.length) return;
    warmImages(getDishThumbUrls(categoryRows.flatMap((row) => row.dishes)), { priority: "high" });
  }, [categoryRows]);

  return (
    <div
      className="bottom-nav-spacer box-border flex h-[100dvh] flex-col overflow-x-hidden overflow-y-auto overscroll-none bg-transparent px-4 pt-1 text-black relative"
    >
      {claudeUI ? (
        <ClaudeExploreHeader
          t={t}
          tk={cvTokens(darkMode)}
          user={user}
          hasUnreadDirects={hasUnreadDirects}
          search={search}
          onSearchChange={(e) => {
            const nextValue = e.target.value;
            setSearch(nextValue);
            router.replace(buildExploreUrl({ search: nextValue }), { scroll: false });
          }}
          onSearchSubmit={submitSearch}
          onOpenFilters={() => {
            setSelectedTagsDraft(selectedTagsApplied);
            setShowTagsPicker(true);
          }}
          filtersActive={selectedTagsApplied.length > 0}
          selectedDishMode={selectedDishMode}
          onSelectDishMode={setSelectedDishMode}
        />
      ) : (
        <>
      <div className="app-top-nav -mx-4 px-4 pb-1.5 mb-2 grid grid-cols-[1fr_auto_1fr] items-center relative">
        <h1 className="justify-self-start text-2xl font-bold">{t("Explore")}</h1>
        <div className="justify-self-center">
          <DishModeFilterButton value={selectedDishMode} onSelect={setSelectedDishMode} />
        </div>
        <div className="flex items-center gap-2 justify-self-end">
          <TopActionButton href={user ? "/directs" : "/?auth=1"} icon={Send} label="Open directs" highlighted={hasUnreadDirects} />
        </div>
      </div>
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <SearchBar
          value={search}
          onChange={(e) => {
            const nextValue = e.target.value;
            setSearch(nextValue);
            router.replace(buildExploreUrl({ search: nextValue }), { scroll: false });
          }}
          placeholder={t("Search dishes")}
        />
        <button
          type="button"
          onClick={() => {
            setSelectedTagsDraft(selectedTagsApplied);
            setShowTagsPicker(true);
          }}
          className="explore-filter-btn inline-flex h-9 shrink-0 items-center justify-center rounded-full border border-black bg-black px-3 text-xs font-medium leading-none text-white shadow-[0_10px_22px_rgba(0,0,0,0.08)]"
        >
          {t("Add filters")}
        </button>
      </div>
        </>
      )}
      <div className={`relative ${selectedTagsApplied.length ? "mb-6" : showTagsPicker ? "mb-2" : "mb-3"}`}>
        {selectedTagsApplied.length ? (
          <div className="flex flex-wrap gap-2 items-center">
            {selectedTagsApplied.map((tag) => (
              <span
                key={tag}
                className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs border ${darkMode ? getDarkTagChipClass(tag, true) : getTagChipClass(tag, true)}`}
              >
                {t(tag)}
                <button
                  type="button"
                  onClick={() => removeAppliedTag(tag)}
                  className="text-black/70 hover:text-black leading-none"
                  aria-label={`Remove ${tag} filter`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        ) : null}
        {showTagsPicker && claudeUI ? (
          <div
            className="fixed inset-0 z-[110] flex items-end justify-center"
            style={{ background: "rgba(0,0,0,0.62)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", padding: "calc(env(safe-area-inset-top,0px) + 40px) 8px calc(env(safe-area-inset-bottom,0px) + 8px)" }}
            onClick={() => {
              setSelectedTagsDraft(selectedTagsApplied);
              setShowTagsPicker(false);
            }}
          >
            <div
              className="no-accent-border flex w-full max-w-md flex-col overflow-hidden"
              style={{ maxHeight: "100%", borderRadius: 30, background: "#0d0d10", border: "1px solid rgba(255,255,255,0.12)", boxShadow: "0 40px 90px rgba(0,0,0,0.7)", color: "#f5f5f7" }}
              onClick={(event) => event.stopPropagation()}
            >
              <div style={{ flex: "none", padding: "10px 16px 12px" }}>
                <div style={{ width: 40, height: 5, borderRadius: 999, background: "rgba(255,255,255,0.2)", margin: "0 auto 12px" }} />
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-0.045em" }}>{t("Filters")}</span>
                    {selectedTagsDraft.length ? (
                      <span style={{ height: 26, minWidth: 26, padding: "0 9px", borderRadius: 999, background: "#2bd36b", color: "#04140a", fontSize: 13, fontWeight: 800, display: "inline-grid", placeItems: "center" }}>{selectedTagsDraft.length}</span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTagsDraft(selectedTagsApplied);
                      setShowTagsPicker(false);
                    }}
                    aria-label={t("Close")}
                    className="no-accent-border"
                    style={{ width: 38, height: 38, borderRadius: 999, display: "grid", placeItems: "center", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7" }}
                  >
                    <X size={17} />
                  </button>
                </div>
                <div style={{ marginTop: 4, fontSize: 13.5, color: "rgba(245,245,247,0.55)" }}>{t("Select tags")}</div>
              </div>
              <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "2px 16px 16px" }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {TAG_OPTIONS.map((tag) => {
                    const active = selectedTagsDraft.includes(tag);
                    const decor = TAG_DECOR[String(tag).toLowerCase()] || null;
                    const Icon = decor?.icon;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTagFilter(tag)}
                        className={`rounded-full border-2 ${getDarkTagChipClass(tag, active)}`}
                        style={{ display: "inline-flex", alignItems: "center", gap: 7, height: 42, padding: "0 15px 0 11px", fontSize: 14.5, fontWeight: 700, boxShadow: active ? "0 0 18px rgba(255,255,255,0.08)" : "none" }}
                      >
                        {Icon ? <Icon className={`h-[18px] w-[18px] shrink-0 ${decor.iconClass || ""}`} strokeWidth={2.2} /> : null}
                        {t(tag)}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ flex: "none", display: "flex", gap: 10, padding: "12px 16px 14px", borderTop: "1px solid rgba(255,255,255,0.08)" }}>
                <button
                  type="button"
                  onClick={() => setSelectedTagsDraft([])}
                  className="no-accent-border"
                  style={{ height: 52, padding: "0 20px", borderRadius: 18, background: "transparent", border: "1px solid rgba(255,255,255,0.18)", color: "#f5f5f7", fontSize: 15, fontWeight: 700 }}
                >
                  {t("Clear")}
                </button>
                <button
                  type="button"
                  onClick={applyTagFilters}
                  className="no-accent-border"
                  style={{ flex: 1, height: 52, borderRadius: 18, border: 0, background: "#2bd36b", color: "#04140a", fontSize: 16, fontWeight: 800, boxShadow: "0 12px 30px rgba(43,211,107,0.3)" }}
                >
                  {t("Done")}
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {showTagsPicker && !claudeUI && (
          <div className="absolute z-40 mt-2 w-full bg-white border border-black/10 rounded-2xl p-3 shadow-lg">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-semibold text-black">{t("Select tags")}</p>
              <button
                type="button"
                onClick={() => {
                  setSelectedTagsDraft(selectedTagsApplied);
                  setShowTagsPicker(false);
                }}
                className="px-3 py-1 rounded-full border border-black/20 text-xs font-medium"
              >
                {t("Close")}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {TAG_OPTIONS.map((tag) => {
                const active = selectedTagsDraft.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTagFilter(tag)}
                    className={`px-3 py-1 rounded-full text-xs border ${darkMode ? getDarkTagChipClass(tag, active) : getTagChipClass(tag, active)}`}
                  >
                    {t(tag)}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedTagsDraft([])}
                className="px-3 py-2 rounded-full border border-black/20 text-xs font-medium"
              >
                {t("Clear")}
              </button>
              <button
                type="button"
                onClick={applyTagFilters}
                className="px-4 py-2 rounded-full bg-black text-white text-xs font-semibold"
              >
                {t("Done")}
              </button>
            </div>
          </div>
        )}
      </div>
      {loading ? (
        <CategoryRowsLoading />
      ) : (
        <div>
          {isSearching ? (
            claudeUI ? (
              <ClaudeSearchResults dishes={searchResultDishes} t={t} tk={cvTokens(darkMode)} onDishOpen={openDishDeck} />
            ) : (
              <SearchResultsGrid dishes={searchResultDishes} t={t} onDishOpen={openDishDeck} />
            )
          ) : selectedDishMode === DISH_MODE_RESTAURANT ? (
            // Restaurant mode explores restaurants, not dishes (components/RestaurantExplore.js).
            <RestaurantExplore
              dishes={allDishes}
              leaderboardQuestions={visibleLeaderboardQuestions}
              appliedTags={selectedTagsApplied}
              user={user}
              location={currentLocation}
              tk={cvTokens(true)}
              language={language}
              t={t}
              getRowIcon={getClaudeRowIcon}
              foodProfile={foodProfile}
              renderLeaderboards={(questions) => (
                <ClaudeLeaderboardRail questions={questions} t={t} tk={cvTokens(true)} />
              )}
            />
          ) : claudeUI ? (
            <>
              {selectedDishMode === DISH_MODE_COOKING ? (
                <CosaCucinoCard tk={cvTokens(darkMode)} language={language} onFridge={() => setRecipeHelper("fridge")} onChat={() => setRecipeHelper("chat")} />
              ) : null}
              {selectedDishMode !== DISH_MODE_COOKING ? <ClaudeLeaderboardRail questions={visibleLeaderboardQuestions} t={t} tk={cvTokens(darkMode)} /> : null}
              {categoryRows.map((row, index) => (
                <Fragment key={row.key}>
                  <ClaudeExploreRow row={row} onExpand={() => openExpandedRow(row)} t={t} tk={cvTokens(darkMode)} rowIndex={index} onDishOpen={openDishDeck} />
                  {/* Mix only: people, right after the first food row (components/PeopleRail.js). */}
                  {index === 0 && selectedDishMode === DISH_MODE_ALL ? (
                    <PeopleRail
                      dishes={allDishes}
                      user={user}
                      tk={cvTokens(darkMode)}
                      t={t}
                      language={language}
                      onRequireAuth={() => router.push("/?auth=1")}
                      getTagIcon={(tag) => {
                        const decor = TAG_DECOR[String(tag || "").toLowerCase()];
                        if (!decor?.icon) return null;
                        const Icon = decor.icon;
                        // Custom icons (flag, pasta...) size only via classes, so give the class.
                        return <Icon strokeWidth={2.4} className={`h-4 w-4 shrink-0 ${decor.iconClass || ""}`} />;
                      }}
                    />
                  ) : null}
                </Fragment>
              ))}
            </>
          ) : (
            <>
              <LeaderboardRail questions={visibleLeaderboardQuestions} t={t} darkMode={darkMode} />
              {categoryRows.map((row, index) => (
                <div key={row.key}>
                  <ExploreRow row={row} onExpand={() => openExpandedRow(row)} t={t} darkMode={darkMode} rowIndex={index} onDishOpen={openDishDeck} />
                </div>
              ))}
            </>
          )}
        </div>
      )}

      <FridgeSheet open={recipeHelper === "fridge"} onClose={() => setRecipeHelper(null)} dishes={recipeDishes} tk={cvTokens(true)} language={language} onDishOpen={openDishDeck} />
      <RecipeChatSheet open={recipeHelper === "chat"} onClose={() => setRecipeHelper(null)} dishes={recipeDishes} tk={cvTokens(true)} language={language} onDishOpen={openDishDeck} />
      <ExpandedCategoryModal row={expandedRow} onClose={closeExpandedRow} t={t} darkMode={darkMode} onDishOpen={openDishDeck} claudeUI={claudeUI} />
      {deckModal ? (
        <div
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-black/76 px-4 py-[calc(var(--app-top-nav-offset)+0.75rem)] backdrop-blur-sm"
          onClick={() => setDeckModal(null)}
        >
          <div
            className="flex w-full max-w-md flex-col"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setDeckModal(null)}
              className="no-accent-border mb-3 flex h-11 w-11 items-center justify-center self-end rounded-full bg-white/12 text-white shadow-[0_10px_28px_rgba(0,0,0,0.28)] backdrop-blur-md"
              aria-label="Close dish deck"
            >
              <X size={19} />
            </button>
            <div className="relative h-[min(78dvh,42rem)] w-full">
              <SwipeDeck
                key={deckModal.key}
                dishes={deckModal.dishes}
                initialIndex={deckModal.initialIndex}
                fitHeight
                currentUser={user}
                onAction={handleDeckSave}
                onRightSwipe={handleDeckSave}
                actionOnRightSwipe={false}
                dismissOnAction={false}
                actionLabel="+"
                actionClassName="add-action-btn w-14 h-14 text-[36px]"
                actionToast="Added to DishList"
                rightSwipeToast="Aggiunto al profilo"
                onDeckEmpty={() => setDeckModal(null)}
                onAuthRequired={() => router.push("/?auth=1")}
              />
            </div>
          </div>
        </div>
      ) : null}
      <DishModeFilterModal
        open={dishModeFilterOpen}
        value={selectedDishMode}
        onClose={() => setDishModeFilterOpen(false)}
        onSelect={(mode) => {
          setSelectedDishMode(mode);
          setDishModeFilterOpen(false);
        }}
      />
      <BottomNav />
    </div>
  );
}

"use client";

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { setClaudeStackEnabled, setClaudeUIEnabled, setProfileV2Enabled, setProfileV3Enabled, useClaudeStackEnabled, useClaudeUIEnabled, useProfileV2Enabled, useProfileV3Enabled } from "../lib/claudeUI";
import ProfileV2 from "../../components/ProfileV2";
import ProfileV3, { ListTile as PhotoDishlistTile, pickPhotos as pickDishlistTilePhotos } from "../../components/ProfileV3";
import { rememberListPosition, restoreListPosition } from "../lib/listReturn";
import { ClaudeDishlistTileBody, claudeDishlistTileStyle } from "../../components/claude/DishlistTile";
import { Chip, cvTokens, CV_AMBER, CV_RED } from "../../components/claude/kit";
import DishPickerSheet from "../../components/claude/DishPickerSheet";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "../lib/auth";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import {
  createCustomDishlist,
  deleteCustomDishlist,
  getCustomDishlistsForUser,
  uploadDishImageVariants,
  uploadProfileImage,
  deleteImageByUrl,
  saveDishToFirestore,
  getDishesFromFirestore,
  getUploadedDishesForUserAliases,
  getAllDishlistsForUser,
  addDishIngredientsToShoppingList,
  getSavedDishesFromFirestore,
  getToTryDishesFromFirestore,
  removeDishFromAllUsers,
  deleteDishAndImage,
  updateOwnerNameForDishes,
  getUsersWhoSavedDish,
  getActiveStoriesForUser,
  markStoryViewed,
  deleteStory,
  removeDishFromToTry,
  removeDishFromCustomDishlist,
  removeSavedDishFromUser,
  saveDishToSelectedDishlist,
  getStoryPushStatsForUser,
  getPopularCustomDishlistNames,
  getPendingDishlistSorting,
  getLeaderboardAnswersForUser,
  getLeaderboardQuestions,
  getAdminUserAccessAnalytics,
  createLeaderboardQuestion,
  updateLeaderboardQuestion,
  deleteLeaderboardQuestion,
  updateCustomDishlistDetails,
  publishDishAsStory,
  removePendingDishlistSorting,
  addShoppingListIngredient,
  clearShoppingList,
  getAvatarTone,
  isDisplayNameTaken,
  isValidCustomDishlist,
  removeShoppingListIngredient,
  normalizeProfilePhotoURL,
} from "../lib/firebaseHelpers";
import {
  disableNativePushToken,
  dispatchPushEvent,
  getLastNativePushToken,
  isNativePushSupported,
  registerForNativePush,
  requestNativePushPermission,
  saveNativePushToken,
} from "../lib/pushClient";
import BottomNav from "../../components/BottomNav";
import { FullScreenLoading } from "../../components/AppLoadingState";
import AppToast from "../../components/AppToast";
import { auth, db } from "../lib/firebase";
import { signOut, updateProfile } from "firebase/auth";
import { collection, doc, getDoc, getDocs, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { Bell, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ListChecks, Lock, MapPin, Minus, MoreHorizontal, MousePointerClick, NotebookText, Pencil, Plus, Search, Send, Settings, ShoppingCart, Shuffle, Trophy, Trash2, Upload, Users, X } from "lucide-react";
import { TAG_OPTIONS, getDarkTagChipClass, getTagChipClass } from "../lib/tags";
import { TAG_DECOR } from "../lib/tagDecor";
import { buildDefaultTagDishlists, getTagForDishlistId, isTagDishlistId } from "../lib/tagDishlists";
import { suggestDishTagsFromName } from "../lib/dishTagSuggestions";
import { PROFILE_REPRESENTATIVE_TAG_LIMIT, normalizeRepresentativeTags } from "../lib/profileTags";
import { DEFAULT_DISH_IMAGE, getDishImageUrl } from "../lib/dishImage";
import { hasDishMedia, isTextOnlyDish, orderDishesForProfileList } from "../lib/dishContent";
import SaversModal from "../../components/SaversModal";
import StoryViewerModal from "../../components/StoryViewerModal";
import RestaurantMapView from "../../components/RestaurantMapView";
import DishlistPickerModal from "../../components/DishlistPickerModal";
import DishRatingBadge from "../../components/DishRatingBadge";
import { RatingStars } from "../../components/RatingStars";
import ProfileTakesStrip from "../../components/ProfileTakesStrip";
import MapPreview from "../../components/MapPreview";
import SwipeDeck from "../../components/SwipeDeck";
import IngredientBulletTextarea from "../../components/IngredientBulletTextarea";
import StoryMealTagModal, { getStoryMealTagLabel, getStoryMealTagOption } from "../../components/StoryMealTagModal";
import { useUnreadDirects } from "../lib/useUnreadDirects";
import {
  dishModeMatches,
  DISH_MODE_ALL,
  DISH_MODE_COOKING,
  DISH_MODE_RESTAURANT,
  DishModeFilterButton,
  DishModeFilterModal,
  RestaurantMapIcon,
  SLICE_MODE_STORAGE_KEY,
  setSliceModeEnabled,
} from "../../components/DishModeControls";
import { getRestaurantDishGroups } from "../lib/restaurants";
import { LANGUAGE_EN, LANGUAGE_IT, useLanguage } from "../../components/LanguageProvider";
import { clearSessionPageCache, getSessionPageCache, setSessionPageCache } from "../lib/sessionPageCache";
import { getDishThumbUrls, warmImages } from "../lib/backgroundPreload";
import { getDishIngredientItems, getIngredientPillStyle, inferIngredientColorId, normalizeIngredientItems, normalizeIngredientKey, normalizeIngredientName } from "../lib/ingredients";
import { hapticError, hapticImpact, hapticSuccess } from "../lib/haptics";
import { usePrivateGeolocation } from "../lib/usePrivateGeolocation";

const STORY_CHOOSER_STEPS = [
  { label: "Name", color: "#E64646" },
  { label: "Details", color: "#F59E0B" },
  { label: "Recipe", color: "#23C268" },
  { label: "Story", color: "#38BDF8" },
];
const PROFILE_DISHLIST_INITIAL_LIMIT = 10;
const PROFILE_DISHLIST_LOAD_INCREMENT = 10;
const SOURCE_DISHLIST_PINNED_IDS = ["saved", "all_dishes"];
const CARD_LAYOUT_STORAGE_KEY = "dishlist-card-layout";
const CARD_COLORS_STORAGE_KEY = "dishlist-card-colors";
const NOTIFICATIONS_ENABLED_KEY = "notifications:enabled";
const NOTIFICATIONS_ASKED_KEY = "notifications:asked";
const GEOLOCATION_CACHE_KEY = "dishlist:private-geolocation:v1";
const GEOLOCATION_ENABLED_KEY = "dishlist:location-enabled";
const HAPTICS_ENABLED_KEY = "dishlist:haptics-enabled";

function normalizeShoppingListSnapshotItems(docs = []) {
  const byKey = new Map();
  docs.forEach((docSnap) => {
    const data = docSnap.data();
    const name = normalizeIngredientName(data?.name);
    const key = normalizeIngredientKey(data?.key || name || docSnap.id);
    if (!key || !name) return;
    const existing = byKey.get(key);
    const dishIds = Array.isArray(data?.dishIds)
      ? Array.from(new Set(data.dishIds.map((id) => normalizeIngredientKey(id)).filter(Boolean)))
      : [];
    const count = Math.max(1, Number(data?.count || 1));
    if (existing) {
      existing.count = Math.max(existing.count, count);
      existing.dishIds = Array.from(new Set([...(existing.dishIds || []), ...dishIds]));
      existing.sourceIds.push(docSnap.id);
      return;
    }
    byKey.set(key, {
      id: key,
      key,
      sourceIds: [docSnap.id],
      dishIds,
      name,
      color: data?.color || inferIngredientColorId(name),
      count,
      createdAt: data?.createdAt || null,
      updatedAt: data?.updatedAt || null,
    });
  });
  return Array.from(byKey.values()).sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
}
const CORE_PROFILE_DISHLIST_ORDER = ["saved", "all_dishes", "uploaded", "to_try"];

function StoryStatIcon({ size = 10 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 24" fill="none" aria-hidden="true" className="shrink-0">
      <circle cx="12" cy="12" r="4.05" stroke="#2BD36B" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="6.8" stroke="#2BD36B" strokeWidth="1.8" opacity="0.88" />
      <path d="M1.35 3.55V8.7" stroke="#2BD36B" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M0.2 3.55V6.2" stroke="#2BD36B" strokeWidth="1.25" strokeLinecap="round" />
      <path d="M2.5 3.55V6.2" stroke="#2BD36B" strokeWidth="1.25" strokeLinecap="round" />
      <path d="M1.35 8.7V19" stroke="#2BD36B" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M23.6 3.55C20.95 4.92 19.65 7.02 19.65 9.68V12.08" stroke="#2BD36B" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M23.6 3.55V19" stroke="#2BD36B" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

const SLICE_WEEK_DAYS = [
  { key: 0, label: "SUN", color: "#8B5CF6", shadow: "rgba(139,92,246,0.42)" },
  { key: 1, label: "MON", color: "#FF3D4F", shadow: "rgba(255,61,79,0.42)" },
  { key: 2, label: "TUE", color: "#FF8429", shadow: "rgba(255,132,41,0.42)" },
  { key: 3, label: "WED", color: "#FFD633", shadow: "rgba(255,214,51,0.36)" },
  { key: 4, label: "THU", color: "#2BD36B", shadow: "rgba(43,211,107,0.40)" },
  { key: 5, label: "FRI", color: "#2F8CFF", shadow: "rgba(47,140,255,0.42)" },
  { key: 6, label: "SAT", color: "#7A7A7A", shadow: "rgba(255,255,255,0.16)" },
];

function slicePolarPoint(cx, cy, radius, angleDeg) {
  const angle = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(angle),
    y: cy + radius * Math.sin(angle),
  };
}

function sliceWedgePath(cx, cy, outerRadius, innerRadius, startAngle, endAngle) {
  const outerStart = slicePolarPoint(cx, cy, outerRadius, startAngle);
  const outerEnd = slicePolarPoint(cx, cy, outerRadius, endAngle);
  const innerEnd = slicePolarPoint(cx, cy, innerRadius, endAngle);
  const innerStart = slicePolarPoint(cx, cy, innerRadius, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? 0 : 1;
  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y}`,
    "Z",
  ].join(" ");
}

function SliceWeeklyWheel({ days, darkMode, onAddToday }) {
  const cx = 220;
  const cy = 220;
  const outerRadius = 166;
  const innerRadius = 36;
  const gap = 4.8;
  const explode = 17;
  const startOffset = -77.1;
  return (
    <section className="mb-5">
      <div className="mb-3 flex items-center justify-between px-1">
        <div>
          <div className={`text-[1.05rem] font-black leading-none ${darkMode ? "text-white" : "text-black"}`}>Slice</div>
          <div className={`mt-1 text-xs font-semibold ${darkMode ? "text-white/48" : "text-black/46"}`}>Weekly streak</div>
        </div>
        <div className={`rounded-full px-3 py-1.5 text-[11px] font-black ${darkMode ? "bg-white/8 text-white/62" : "bg-black/6 text-black/54"}`}>
          {days.filter((day) => day.dish).length}/7
        </div>
      </div>
      <div className="relative mx-auto h-[24rem] max-w-[24rem] overflow-visible bg-transparent">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(255,255,255,0.05),transparent_33%)]" />
        <svg viewBox="0 0 440 440" className="absolute inset-0 h-full w-full overflow-visible" aria-label="Slice weekly streak">
          <defs>
            <filter id="slice-week-glow" x="-25%" y="-25%" width="150%" height="150%">
              <feDropShadow dx="0" dy="0" stdDeviation="7" floodColor="#ffffff" floodOpacity="0.12" />
              <feDropShadow dx="0" dy="18" stdDeviation="16" floodColor="#000000" floodOpacity="0.42" />
            </filter>
            <linearGradient id="slice-week-empty" x1="0" x2="1" y1="0" y2="1">
              <stop offset="0%" stopColor="#525252" />
              <stop offset="100%" stopColor="#161616" />
            </linearGradient>
            {days.map((day, index) => {
              const imageUrl = day.dish ? getDishImageUrl(day.dish) : "";
              return imageUrl ? (
                <pattern key={`pattern-${day.dateKey}`} id={`slice-week-image-${index}`} patternUnits="userSpaceOnUse" x="34" y="34" width="372" height="372">
                  <image href={imageUrl} x="34" y="34" width="372" height="372" preserveAspectRatio="xMidYMid slice" />
                </pattern>
              ) : null;
            })}
          </defs>
          {days.map((day, index) => {
            const startAngle = startOffset + index * (360 / 7) + gap;
            const endAngle = startOffset + (index + 1) * (360 / 7) - gap;
            const midAngle = (startAngle + endAngle) / 2;
            const path = sliceWedgePath(cx, cy, outerRadius, innerRadius, startAngle, endAngle);
            const offsetPoint = slicePolarPoint(0, 0, explode, midAngle);
            const labelPoint = slicePolarPoint(cx, cy, 130, midAngle);
            const plusPoint = slicePolarPoint(cx, cy, 76, midAngle);
            const imageUrl = day.dish ? getDishImageUrl(day.dish) : "";
            const emptyToday = day.isToday && !day.dish;
            return (
              <g key={day.dateKey} filter="url(#slice-week-glow)" transform={`translate(${offsetPoint.x} ${offsetPoint.y})`}>
                <path
                  d={path}
                  fill={imageUrl ? `url(#slice-week-image-${index})` : "url(#slice-week-empty)"}
                  stroke={day.color}
                  strokeWidth="12"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  style={{ cursor: emptyToday ? "pointer" : "default" }}
                  onClick={emptyToday ? onAddToday : undefined}
                />
                <path d={path} fill="none" stroke={day.color} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" opacity="0.92" />
                <path d={path} fill="rgba(0,0,0,0.16)" stroke="rgba(255,255,255,0.18)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                {emptyToday ? (
                  <>
                    <circle cx={plusPoint.x} cy={plusPoint.y} r="22" fill="rgba(0,0,0,0.24)" stroke="rgba(255,255,255,0.72)" strokeWidth="3" />
                    <text x={plusPoint.x} y={plusPoint.y + 8} textAnchor="middle" fontSize="38" fontWeight="300" fill="white">+</text>
                  </>
                ) : null}
                <text
                  x={labelPoint.x}
                  y={labelPoint.y}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize="19"
                  fontWeight="900"
                  letterSpacing="0.04em"
                  fill="white"
                  style={{ filter: "drop-shadow(0 2px 6px rgba(0,0,0,0.85))" }}
                >
                  {day.label}
                </text>
              </g>
            );
          })}
          <circle cx={cx} cy={cy} r="21" fill="black" opacity="0.96" />
        </svg>
      </div>
    </section>
  );
}

function getStoryCalendarMillis(value) {
  if (!value) return 0;
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (typeof value?.seconds === "number") return value.seconds * 1000;
  return 0;
}

function getStoryCalendarKey(ms) {
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getCalendarTimelineCells(days = [], selectedDayKey = getStoryCalendarKey(Date.now())) {
  const todayMs = new Date(`${getStoryCalendarKey(Date.now())}T12:00:00`).getTime();
  const selectedMs = new Date(`${selectedDayKey}T12:00:00`).getTime();
  const entryMs = days.map((day) => Number(day.ms || 0)).filter((ms) => Number.isFinite(ms) && ms > 0);
  const defaultStart = todayMs - 119 * 86400000;
  const defaultEnd = todayMs + 90 * 86400000;
  const minMs = Math.min(defaultStart, todayMs, Number.isFinite(selectedMs) ? selectedMs : todayMs, ...entryMs);
  const maxMs = Math.max(defaultEnd, todayMs, Number.isFinite(selectedMs) ? selectedMs : todayMs, ...entryMs);
  const start = new Date(minMs);
  const end = new Date(maxMs);
  const totalDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1);
  return Array.from({ length: totalDays }).map((_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return {
      date,
      dayKey: getStoryCalendarKey(date.getTime()),
      inMonth: true,
      isToday: getStoryCalendarKey(date.getTime()) === getStoryCalendarKey(Date.now()),
    };
  });
}

function getCalendarMonthPreviewCells(referenceDate = new Date()) {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const first = new Date(year, month, 1, 12);
  const mondayOffset = (first.getDay() + 6) % 7;
  const start = new Date(first);
  start.setDate(first.getDate() - mondayOffset);
  return Array.from({ length: 42 }).map((_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return {
      date,
      dayKey: getStoryCalendarKey(date.getTime()),
      inMonth: date.getMonth() === month,
      isToday: getStoryCalendarKey(date.getTime()) === getStoryCalendarKey(Date.now()),
    };
  });
}

function getCalendarMonthDate(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  const validDate = Number.isNaN(date.getTime()) ? new Date() : date;
  return new Date(validDate.getFullYear(), validDate.getMonth(), 1, 12);
}

function addCalendarMonths(value, delta) {
  const date = getCalendarMonthDate(value);
  return new Date(date.getFullYear(), date.getMonth() + delta, 1, 12);
}

function getCalendarMonthValue(value = new Date()) {
  const date = getCalendarMonthDate(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function getCalendarMonthOptions(center = new Date(), language = "en") {
  const locale = language === LANGUAGE_IT ? "it-IT" : "en-US";
  const base = getCalendarMonthDate(center);
  return Array.from({ length: 25 }).map((_, index) => {
    const date = addCalendarMonths(base, index - 12);
    return {
      value: getCalendarMonthValue(date),
      label: date.toLocaleDateString(locale, { month: "long", year: "numeric" }),
    };
  });
}

function parseCalendarMonthValue(value = "") {
  const [year, month] = String(value).split("-").map((part) => Number(part));
  if (!Number.isFinite(year) || !Number.isFinite(month)) return getCalendarMonthDate(new Date());
  return new Date(year, month - 1, 1, 12);
}

function getMealCalendarDocId(dayKey, name, storyMealTag = "") {
  const safeName = String(name || "meal")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || "meal";
  const safeTag = String(storyMealTag || "altro").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-") || "altro";
  return `${dayKey || getStoryCalendarKey(Date.now())}-${safeTag}-${safeName}`;
}

function getCalendarEntryDedupeKey(entry) {
  const dayKey = entry?.dayKey || getStoryCalendarKey(entry?.ms || Date.now());
  const identity = entry?.dishId
    ? `dish:${entry.dishId}`
    : `name:${String(entry?.name || "").trim().toLowerCase()}`;
  const tag = String(entry?.storyMealTag || entry?.mealTag || "").trim().toLowerCase();
  return `${dayKey}|${identity}|${tag}`;
}

async function getMealCalendarEntriesForUserIds(userIds = []) {
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  const snapshots = await Promise.all(
    ids.map((userId) => getDocs(collection(db, "users", userId, "mealCalendar")))
  );
  return snapshots.flatMap((snap) =>
    snap.docs.map((docSnap) => {
      const data = docSnap.data() || {};
      const ateAtMs = Number(data.ateAtMs || 0) || getStoryCalendarMillis(data.createdAt);
      return {
        id: docSnap.id,
        name: data.name || data.title || "",
        dayKey: data.dayKey || getStoryCalendarKey(ateAtMs),
        ms: ateAtMs,
        storyMealTag: data.storyMealTag || data.mealTag || "",
        createdAt: data.createdAt || null,
        calendarOnly: true,
      };
    })
  );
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

function SystemDishlistIcon({ id, className = "h-5 w-5" }) {
  if (String(id || "").startsWith("tag:")) {
    const tag = getTagForDishlistId(id);
    const Icon = TAG_DECOR[tag]?.icon;
    return Icon ? <Icon className={`${className} ${TAG_DECOR[tag]?.iconClass || "text-[#2BD36B]"}`} strokeWidth={2.1} /> : null;
  }
  if (id === "saved") return <Trophy className={`${className} text-[#F2D46D]`} strokeWidth={2.1} />;
  if (id === "to_try") return <NotebookText className={`${className} text-[#38BDF8]`} strokeWidth={2.1} />;
  if (id === "uploaded") return <Upload className={`${className} text-[#F2A23A]`} strokeWidth={2.1} />;
  if (id === "all_dishes") return <ListChecks className={`${className} text-[#2BD36B]`} strokeWidth={2.1} />;
  return null;
}

function getSystemDishlistNeonStyle(id) {
  const styles = {
    saved: {
      background:
        "radial-gradient(circle at 88% 13%, rgba(242,212,109,0.22) 0%, rgba(242,212,109,0.09) 24%, transparent 43%), linear-gradient(145deg, rgba(91,68,22,0.40) 0%, rgba(39,30,16,0.62) 46%, rgba(17,14,11,0.98) 100%)",
    },
    all_dishes: {
      background:
        "radial-gradient(circle at 88% 13%, rgba(43,211,107,0.22) 0%, rgba(43,211,107,0.09) 24%, transparent 43%), linear-gradient(145deg, rgba(16,81,48,0.40) 0%, rgba(10,47,32,0.62) 46%, rgba(5,22,17,0.98) 100%)",
    },
    uploaded: {
      background:
        "radial-gradient(circle at 88% 13%, rgba(242,162,58,0.22) 0%, rgba(242,162,58,0.09) 24%, transparent 43%), linear-gradient(145deg, rgba(93,43,24,0.42) 0%, rgba(58,24,20,0.64) 46%, rgba(24,12,12,0.98) 100%)",
    },
    to_try: {
      background:
        "radial-gradient(circle at 88% 13%, rgba(56,189,248,0.22) 0%, rgba(56,189,248,0.09) 24%, transparent 43%), linear-gradient(145deg, rgba(19,64,111,0.42) 0%, rgba(14,38,78,0.64) 46%, rgba(6,17,35,0.98) 100%)",
    },
  };
  return styles[id] || null;
}

function getSystemDishlistIconShellStyle(id) {
  const colors = {
    saved: "242,212,109",
    all_dishes: "43,211,107",
    uploaded: "242,162,58",
    to_try: "56,189,248",
  };
  const color = colors[id];
  if (!color) return null;
  return {
    background: `rgba(${color},0.18)`,
    boxShadow: `inset 0 0 16px rgba(${color},0.16), 0 0 14px rgba(${color},0.12)`,
  };
}

function PodiumIcon({ className = "h-5 w-5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path d="M4 11.25H8.35V20H4V11.25Z" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round" />
      <path d="M9.85 4H14.15V20H9.85V4Z" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round" />
      <path d="M15.65 8.25H20V20H15.65V8.25Z" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round" />
      <path d="M3 20H21" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
}

function getTagDishlistCardClass(dishlist, darkMode = false) {
  const active = Number(dishlist?.count || 0) > 0;
  return darkMode ? getDarkTagChipClass(dishlist?.tag, active) : getTagChipClass(dishlist?.tag, active);
}

function getDishlistDisplayName(dishlist, t = (value) => value) {
  if (dishlist?.type === "tag_system") {
    const tag = dishlist?.tag || getTagForDishlistId(dishlist?.id);
    const translated = t(tag || dishlist?.name || "");
    return translated ? translated.charAt(0).toUpperCase() + translated.slice(1) : translated;
  }
  return t(dishlist?.name || "");
}

function TagDishlistPreview({ dishlist }) {
  const decor = TAG_DECOR[String(dishlist?.tag || "").toLowerCase()] || {};
  const Icon = decor.icon;
  return (
    <div className="flex aspect-square items-center justify-center p-4 text-center">
      {Icon ? <Icon className={`h-[5.35rem] w-[5.35rem] shrink-0 ${decor.iconClass || ""}`} strokeWidth={2.05} /> : null}
    </div>
  );
}

const profilePreviewImageCache = new Map();

function warmProfilePreviewImages(urls = []) {
  if (typeof window === "undefined") return;
  urls.filter(Boolean).forEach((url) => {
    if (profilePreviewImageCache.has(url)) return;
    const image = new Image();
    image.decoding = "async";
    image.loading = "eager";
    image.src = url;
    profilePreviewImageCache.set(url, image);
    if (typeof image.decode === "function") {
      image.decode().catch(() => {});
    }
  });
}

function DishlistPreviewGrid({ dishlist, preview = [], darkMode = false, t = (value) => value, tall = false }) {
  const cover = dishlist?.coverThumbURL || dishlist?.coverCardURL || dishlist?.coverURL || "";
  const previewImageUrls = [
    cover,
    ...preview.filter((dish) => dish && hasDishMedia(dish)).map((dish) => getDishImageUrl(dish, "thumb")),
  ].filter(Boolean);
  const previewImageKey = previewImageUrls.join("|");
  const previewAspectClass = tall ? "aspect-[1/1.09]" : "aspect-square";
  const tileRadiusClass = "rounded-[0.72rem]";
  useEffect(() => {
    warmProfilePreviewImages(previewImageUrls);
  }, [previewImageKey]);
  if (cover) {
    return (
      <div className={`relative ${previewAspectClass} w-full overflow-hidden ${tileRadiusClass}`}>
        <img
          src={cover}
          alt={dishlist.name || t("Dishlist cover")}
          className="h-full w-full object-cover"
          loading="eager"
          fetchPriority="high"
          decoding="async"
          onError={(event) => {
            event.currentTarget.src = DEFAULT_DISH_IMAGE;
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/38 via-transparent to-transparent" />
      </div>
    );
  }
  const renderPreviewTile = (dish, index) => {
    const tileClass = index === 0 ? "col-span-2 row-span-1" : "";
    if (!dish) {
      return (
        <div
          key={`${dishlist.id}-empty-${index}`}
          className={`${tileClass} h-full w-full ${tileRadiusClass} border ${darkMode ? "border-white/10 bg-white/6" : "border-black/10 bg-black/6"}`}
        />
      );
    }
        const isRestaurant = String(dish?.dishMode || "").toLowerCase() === "restaurant";
        const borderColor = isRestaurant ? "#E64646" : "#E4B43F";
        const accentClass = isRestaurant ? "restaurant-accent-border" : "default-accent-border";
        if (!hasDishMedia(dish)) {
          const restaurantName = String(dish?.restaurant?.name || dish?.restaurantName || dish?.placeName || "").trim();
          const ingredientItems = isRestaurant ? [] : getDishIngredientItems(dish).slice(0, 3);
          return (
            <div
              key={`${dishlist.id}-${dish.id}-${index}`}
              className={`no-accent-border ${tileClass} relative h-full w-full overflow-hidden ${tileRadiusClass} border-2 bg-black text-white ${accentClass}`}
              style={{ borderColor, boxShadow: `inset 0 0 0 2px ${borderColor}, inset 0 0 22px ${isRestaurant ? "rgba(230,70,70,0.16)" : "rgba(228,180,63,0.14)"}` }}
            >
              {isRestaurant && restaurantName ? (
                <span className="absolute bottom-7 left-1.5 right-1.5 z-10 truncate rounded-full border border-[#E64646]/38 bg-[#2A1010]/86 px-1.5 py-0.5 text-[7px] font-black leading-none text-[#FFD4D0]">
                  {restaurantName}
                </span>
              ) : null}
              {!isRestaurant && ingredientItems.length ? (
                <div className="absolute bottom-7 left-1.5 right-1.5 z-10 flex max-h-8 flex-wrap gap-0.5 overflow-hidden">
                  {ingredientItems.map((item) => (
                    <span
                      key={item.key}
                      className="inline-flex min-h-4 items-center rounded-full border px-1 py-0.5 text-[7px] font-bold leading-none"
                      style={getIngredientPillStyle(item.color, true)}
                    >
                      {item.name}
                    </span>
                  ))}
                </div>
              ) : null}
              <span className="absolute bottom-1.5 left-1.5 right-1.5 z-10 truncate text-left text-[9px] font-bold leading-tight text-white">{dish.name || t("Untitled dish")}</span>
            </div>
          );
        }
        return (
          <div key={`${dishlist.id}-${dish.id}-${index}`} className={`${tileClass} relative h-full w-full overflow-hidden ${tileRadiusClass}`}>
            <img
              src={getDishImageUrl(dish, "thumb")}
              alt={dish.name || dishlist.name}
              className={`no-accent-border h-full w-full ${tileRadiusClass} border-2 ${accentClass} object-cover`}
              style={{ borderColor }}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              onError={(event) => {
                event.currentTarget.src = DEFAULT_DISH_IMAGE;
              }}
            />
          </div>
        );
  };
  return (
    <div className={`grid ${previewAspectClass} grid-cols-2 grid-rows-[1.68fr_0.92fr] gap-1.5`}>
      {Array.from({ length: 3 }).map((_, index) => renderPreviewTile(preview[index], index))}
    </div>
  );
}

function MiniNoPhotoDishPreview({ dish, darkMode = false, className = "" }) {
  const isRestaurant = String(dish?.dishMode || "").toLowerCase() === "restaurant";
  const restaurantName = String(dish?.restaurant?.name || dish?.restaurantName || dish?.placeName || "").trim();
  const ingredients = isRestaurant ? [] : getDishIngredientItems(dish).slice(0, 4);
  return (
    <div className={`relative flex h-full w-full items-start justify-center overflow-hidden bg-black px-2 pt-5 text-white ${className}`} style={{ boxShadow: `inset 0 0 0 2px ${isRestaurant ? "#E64646" : "#E4B43F"}, inset 0 0 28px ${isRestaurant ? "rgba(230,70,70,0.18)" : "rgba(228,180,63,0.16)"}` }}>
      {isRestaurant ? (
        <span className="max-w-[86%] truncate rounded-full border border-[#E64646]/38 bg-[#2A1010]/88 px-2 py-1 text-[10px] font-black leading-none text-[#FFD4D0]">
          {restaurantName || "Ristorante"}
        </span>
      ) : (
        <div className="flex max-h-[3rem] w-full flex-wrap justify-center gap-1 overflow-hidden">
          {ingredients.map((item) => (
            <span key={item.key} className="inline-flex min-h-5 max-w-[92%] items-center rounded-full border px-2 py-0.5 text-[9px] font-bold leading-none" style={getIngredientPillStyle(item.color, darkMode)}>
              <span className="truncate">{item.name}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function getProfileIdCandidates(routeId, userDoc) {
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

function profileDocMatchesId(routeId, userDoc) {
  const data = userDoc?.data?.() || userDoc || {};
  const routeValue = String(routeId || "").trim();
  if (!routeValue) return false;
  const routeAppleSub = routeValue.startsWith("apple:") ? routeValue.slice(6) : "";
  const rawAppleSub = String(data.appleSub || "").trim();
  const actualIds = uniqueNonEmpty([
    userDoc?.id,
    data.uid,
    data.userId,
    data.appleUserId,
    data.authUid,
    rawAppleSub,
    rawAppleSub ? `apple:${rawAppleSub}` : "",
  ]);
  return actualIds.includes(routeValue) || Boolean(routeAppleSub && rawAppleSub === routeAppleSub);
}

function profileDocMatchesAccount(user, userDoc) {
  if (profileDocMatchesId(user?.uid, userDoc)) return true;
  const data = userDoc?.data?.() || {};
  const authEmail = String(user?.email || "").trim().toLowerCase();
  const docEmail = String(data.email || "").trim().toLowerCase();
  return Boolean(authEmail && docEmail && authEmail === docEmail);
}

function getProfileDocScore(routeId, userDoc) {
  const data = userDoc?.data?.() || {};
  const routeValue = String(routeId || "").trim();
  const hasArray = (value) => (Array.isArray(value) && value.length ? 1 : 0);
  return (
    (String(userDoc?.id || "") === routeValue ? 4 : 0) +
    (data.uid === routeValue ? 10 : 0) +
    (data.authUid === routeValue ? 10 : 0) +
    (data.userId === routeValue ? 8 : 0) +
    (data.appleUserId === routeValue ? 8 : 0) +
    (data.displayName ? 3 : 0) +
    (data.photoURL ? 2 : 0) +
    hasArray(data.followers) +
    hasArray(data.following) +
    hasArray(data.savedDishes) +
    hasArray(data.toTryDishes)
  );
}

function pickBestProfileDoc(routeId, docs = []) {
  return [...docs].sort((a, b) => getProfileDocScore(routeId, b) - getProfileDocScore(routeId, a))[0] || null;
}

function mergeUniqueById(groups = []) {
  return Array.from(
    new Map(
      groups
        .flat()
        .filter((item) => item?.id)
        .map((item) => [item.id, item])
    ).values()
  );
}

function sanitizeCustomDishlists(lists = []) {
  return (Array.isArray(lists) ? lists : []).filter((dishlist) => {
    if (!dishlist?.id) return false;
    if (dishlist.type === "tag_system" || isTagDishlistId(dishlist.id)) return Boolean(getTagForDishlistId(dishlist.id));
    return isValidCustomDishlist(dishlist);
  });
}

function mergeStoryStats(groups = []) {
  const merged = {};
  groups.forEach((group) => {
    Object.entries(group || {}).forEach(([dishId, data]) => {
      const existing = merged[dishId] || { count: 0, history: [], updatedAt: null };
      const nextHistory = Array.isArray(data?.history) ? data.history : [];
      merged[dishId] = {
        count: Math.max(existing.count || 0, Number(data?.count || 0)),
        history: Array.from(new Set([...(existing.history || []), ...nextHistory])),
        updatedAt: data?.updatedAt || existing.updatedAt || null,
      };
    });
  });
  return merged;
}

function collectCalendarDayKeysFromValues(values = []) {
  const keys = new Set();
  const addValue = (value) => {
    if (!value) return;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
        keys.add(trimmed.slice(0, 10));
        return;
      }
    }
    const ms = getStoryCalendarMillis(value);
    if (ms) keys.add(getStoryCalendarKey(ms));
  };
  values.forEach((item) => {
    if (!item) return;
    if (typeof item !== "object") {
      addValue(item);
      return;
    }
    [
      item.dayKey,
      item.dateKey,
      item.storyDayKey,
      item.calendarDayKey,
      item.date,
      item.ateAt,
      item.ateAtMs,
      item.dateMs,
      item.pushedAtMs,
      item.pushedAtISO,
      item.publishedAtMs,
      item.publishedAtISO,
      item.createdAt,
      item.updatedAt,
    ].forEach(addValue);
  });
  return keys;
}

export default function Profile() {
  const { user, loading, deleteAccount } = useAuth();
  const { location: currentLocation } = usePrivateGeolocation({ enabled: true });
  const { language, setLanguage, darkMode, setDarkMode, t } = useLanguage();
	  const { hasUnread: hasUnreadDirects } = useUnreadDirects(user?.uid);
	  const router = useRouter();
	  const pathname = usePathname();
  const cachedOwnProfile = user?.uid ? getSessionPageCache(`profile:own:${user.uid}`)?.value : null;

	  const [isModalOpen, setIsModalOpen] = useState(false);
	  const [editProfileModal, setEditProfileModal] = useState(false);
  const [uploadedDishes, setUploadedDishes] = useState(() => cachedOwnProfile?.uploadedDishes || []);
  const [savedDishes, setSavedDishes] = useState(() => cachedOwnProfile?.savedDishes || []);
  const [toTryDishes, setToTryDishes] = useState(() => cachedOwnProfile?.toTryDishes || []);
  const [customDishlists, setCustomDishlists] = useState(() => sanitizeCustomDishlists(cachedOwnProfile?.customDishlists || []));
  const [profileOwnerId, setProfileOwnerId] = useState(() => cachedOwnProfile?.profileOwnerId || "");
  const [profileAliasIds, setProfileAliasIds] = useState(() => cachedOwnProfile?.profileAliasIds || []);
  const [profileUser, setProfileUser] = useState(() => cachedOwnProfile?.profileUser || null);
  const [profileContentReady, setProfileContentReady] = useState(() => Boolean(cachedOwnProfile));
  // Dish counts are only trustworthy once the full dish fetch has finished;
  // until then show a placeholder instead of a misleading "0 dishes".
  const [profileDishesReady, setProfileDishesReady] = useState(Boolean(cachedOwnProfile));
  const [profileMeta, setProfileMeta] = useState(() => cachedOwnProfile?.profileMeta || { followers: [], following: [], savedDishes: [], bio: "", representativeTags: null, profileDishlistOrder: [] });
  const [activeDishlistId, setActiveDishlistId] = useState("overview");
  const [dishlistSearchOpen, setDishlistSearchOpen] = useState(false);
  const [dishlistSearch, setDishlistSearch] = useState("");
  const profileScrollRef = useRef(null);
  const overviewReturnScrollTopRef = useRef(0);
  const shouldRestoreOverviewScrollRef = useRef(false);
  const profileSearchPendingRef = useRef(false);
  const [dishlistsOpen, setDishlistsOpen] = useState(false);
  const [dishlistsEditMode, setDishlistsEditMode] = useState(false);
  const [dishlistManagementMode, setDishlistManagementMode] = useState(false);
  const [dishlistDeleteTarget, setDishlistDeleteTarget] = useState(null);
  const [dishlistRenameTarget, setDishlistRenameTarget] = useState(null);
  const [dishlistRenameValue, setDishlistRenameValue] = useState("");
  const [dishlistCoverFile, setDishlistCoverFile] = useState(null);
  const [dishlistCoverPreview, setDishlistCoverPreview] = useState("");
  const dishlistCoverInputRef = useRef(null);
  const dishlistDragRef = useRef({ id: "", active: false, moved: false, pointerId: null, lastTargetId: "" });
  const [draggingDishlistId, setDraggingDishlistId] = useState("");
  const [createDishlistOpen, setCreateDishlistOpen] = useState(false);
  const [newDishlistName, setNewDishlistName] = useState("");
  const [createDishlistStep, setCreateDishlistStep] = useState(0);
  const [popularDishlistNames, setPopularDishlistNames] = useState([]);
  const [selectedDishIds, setSelectedDishIds] = useState([]);
  const [createSourceDishlistId, setCreateSourceDishlistId] = useState("saved");
  const [createSourceDishlistsExpanded, setCreateSourceDishlistsExpanded] = useState(false);
  const [createDishSearch, setCreateDishSearch] = useState("");
  const [creatingDishlist, setCreatingDishlist] = useState(false);
  const [addDishesTarget, setAddDishesTarget] = useState(null);
  const [addDishesSourceId, setAddDishesSourceId] = useState("all_dishes");
  const [addDishesSourceExpanded, setAddDishesSourceExpanded] = useState(false);
  const [addDishesSearch, setAddDishesSearch] = useState("");
  const [addDishesSelectedIds, setAddDishesSelectedIds] = useState([]);
  const [addingExistingDishes, setAddingExistingDishes] = useState(false);
  const [visibleProfileDishlistCount, setVisibleProfileDishlistCount] = useState(PROFILE_DISHLIST_INITIAL_LIMIT);
  const [dishName, setDishName] = useState("");
  const [dishDescription, setDishDescription] = useState("");
  const [dishRecipeIngredients, setDishRecipeIngredients] = useState("");
  const [dishRecipeMethod, setDishRecipeMethod] = useState("");
  const [dishTags, setDishTags] = useState([]);
  const [dishIsPublic, setDishIsPublic] = useState(true);
  const [dishImage, setDishImage] = useState(null);
  const [preview, setPreview] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [loadingUpload, setLoadingUpload] = useState(false);
  const [newName, setNewName] = useState(user?.displayName || "");
  const [newBio, setNewBio] = useState("");
  const [newPhotoFile, setNewPhotoFile] = useState(null);
  const [newPhotoPreview, setNewPhotoPreview] = useState(user?.photoURL || "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [connectionsTitle, setConnectionsTitle] = useState("");
  const [connectionsLoading, setConnectionsLoading] = useState(false);
  const [connectionsUsers, setConnectionsUsers] = useState([]);
  const [profileOptionsOpen, setProfileOptionsOpen] = useState(false);
  const [representativeTagsDraft, setRepresentativeTagsDraft] = useState([]);
  const [representativeTagsSaving, setRepresentativeTagsSaving] = useState(false);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [saversOpen, setSaversOpen] = useState(false);
  const [saversLoading, setSaversLoading] = useState(false);
  const [saversUsers, setSaversUsers] = useState([]);
  const [activeStories, setActiveStories] = useState(() => cachedOwnProfile?.activeStories || []);
  const [storiesOpen, setStoriesOpen] = useState(false);
  const [storyActionOpen, setStoryActionOpen] = useState(false);
  const [storyMealTagDish, setStoryMealTagDish] = useState(null);
  const [storyPushStats, setStoryPushStats] = useState(() => cachedOwnProfile?.storyPushStats || {});
  const [profileCalendarOpen, setProfileCalendarOpen] = useState(false);
  const [profileTakesOpen, setProfileTakesOpen] = useState(false);
  const [profileCalendarSelectedDay, setProfileCalendarSelectedDay] = useState(() => getStoryCalendarKey(Date.now()));
  const [profileCalendarVisibleDay, setProfileCalendarVisibleDay] = useState(() => getStoryCalendarKey(Date.now()));
  const [profileCalendarMonthDate, setProfileCalendarMonthDate] = useState(() => getCalendarMonthDate(new Date()));
  const [mealCalendarEntries, setMealCalendarEntries] = useState(() => cachedOwnProfile?.mealCalendarEntries || []);
  const [mealCalendarEntryOpen, setMealCalendarEntryOpen] = useState(false);
  const [mealCalendarEntryName, setMealCalendarEntryName] = useState("");
  const [mealCalendarEntryNeedsTag, setMealCalendarEntryNeedsTag] = useState(false);
  const [mealCalendarEntrySaving, setMealCalendarEntrySaving] = useState(false);
  const mealCalendarEntrySavingRef = useRef(false);
  const [leaderboardTakes, setLeaderboardTakes] = useState(() => cachedOwnProfile?.leaderboardTakes || []);
  const [leaderboardAdminOpen, setLeaderboardAdminOpen] = useState(false);
  const [leaderboardAdminPassword, setLeaderboardAdminPassword] = useState("");
  const [leaderboardQuestionTitle, setLeaderboardQuestionTitle] = useState("");
  const [leaderboardQuestionLabel, setLeaderboardQuestionLabel] = useState("IN TREND");
  const [leaderboardQuestionAccent, setLeaderboardQuestionAccent] = useState("red");
  const [leaderboardQuestionDishMode, setLeaderboardQuestionDishMode] = useState("restaurant");
  const [leaderboardQuestionEditingId, setLeaderboardQuestionEditingId] = useState("");
  const [leaderboardAdminQuestions, setLeaderboardAdminQuestions] = useState([]);
  const [leaderboardQuestionSaving, setLeaderboardQuestionSaving] = useState(false);
  const [adminAnalyticsUsers, setAdminAnalyticsUsers] = useState([]);
  const [adminAnalyticsLoading, setAdminAnalyticsLoading] = useState(false);
  const [adminSelectedUserId, setAdminSelectedUserId] = useState("");
  const [dishCardActionTarget, setDishCardActionTarget] = useState(null);
  const [profileMapOpen, setProfileMapOpen] = useState(false);
  const [profileMapPreviewOpen, setProfileMapPreviewOpen] = useState(false);
  const [profileMapDish, setProfileMapDish] = useState(null);
  const [coloredCardsEnabled, setColoredCardsEnabled] = useState(false);
  const claudeUIEnabled = useClaudeUIEnabled();
  const profileV2Setting = useProfileV2Enabled();
  const profileV3Setting = useProfileV3Enabled();
  const profileV3 = profileV3Setting && claudeUIEnabled;
  const profileV2 = profileV2Setting && claudeUIEnabled && !profileV3;
  const claudeStackEnabled = useClaudeStackEnabled();
  const [toast, setToast] = useState("");
  const [toastVariant, setToastVariant] = useState("success");
  const [deleteAccountModal, setDeleteAccountModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState("");
  const [removePreviewTarget, setRemovePreviewTarget] = useState(null);
  const [dishlistPickerOpen, setDishlistPickerOpen] = useState(false);
  const [dishlistPickerDish, setDishlistPickerDish] = useState(null);
  const [dishlistPickerLists, setDishlistPickerLists] = useState([]);
  const [dishlistPickerLoading, setDishlistPickerLoading] = useState(false);
  const [dishlistPickerSaving, setDishlistPickerSaving] = useState(false);
  const [dishlistPickerSelectedIds, setDishlistPickerSelectedIds] = useState([]);
  const [dishlistPickerSource, setDishlistPickerSource] = useState("manual");
  const [pendingDishlistSorting, setPendingDishlistSorting] = useState([]);
  const [dismissedPendingDishIds, setDismissedPendingDishIds] = useState([]);
  const [shoppingListItems, setShoppingListItems] = useState([]);
  const [shoppingListOpen, setShoppingListOpen] = useState(false);
  const [shoppingIngredientDraft, setShoppingIngredientDraft] = useState("");
  const [squareCardLayout, setSquareCardLayout] = useState(true);
  const [sliceModeEnabled, setSliceModeEnabledState] = useState(false);
  const [notificationsPermissionEnabled, setNotificationsPermissionEnabled] = useState(false);
  const [locationPermissionEnabled, setLocationPermissionEnabled] = useState(true);
  const [hapticsPermissionEnabled, setHapticsPermissionEnabled] = useState(true);
  const [dishModeFilterOpen, setDishModeFilterOpen] = useState(false);
  const [selectedDishMode, setSelectedDishMode] = useState(DISH_MODE_ALL);
  const profileOptionsRef = useRef(null);
  const profileCalendarRailRef = useRef(null);
  const profileCalendarMonthSwipeRef = useRef(null);
  const dishlistDetailSwipeRef = useRef(null);
  const dishActionPointerGuardRef = useRef({ dishId: "", until: 0 });
  const dishlistLongPressRef = useRef(null);
  const dishlistLongPressTriggeredRef = useRef(false);
  const effectiveDisplayName = profileUser?.displayName || profileMeta.displayName || user?.displayName || "My Profile";
  const effectiveProfilePhotoURL = normalizeProfilePhotoURL(
    profileUser?.photoURL || (typeof profileMeta.photoURL === "string" ? profileMeta.photoURL : user?.photoURL || "")
  );
  const hasStories = activeStories.length > 0;
  const avatarTone = getAvatarTone(effectiveDisplayName);
  const profileIdCandidates = getProfileIdCandidates(user?.uid, profileUser);
  const profileDocId = profileOwnerId || profileUser?.id || user?.uid || "";
  const profileAliasKey = profileAliasIds.join("|");
  const canonicalProfileIds = profileAliasIds.length ? profileAliasIds : profileDocId ? [profileDocId] : [];
  const selectedRepresentativeTags = normalizeRepresentativeTags(profileMeta.representativeTags);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sharedRecipeNotice = String(new URLSearchParams(window.location.search).get("sharedRecipe") || "").trim();
    if (!sharedRecipeNotice) return;
    setToastVariant("success");
    setToast(
      language === LANGUAGE_IT
        ? `Ricetta salvata: ${sharedRecipeNotice}`
        : `Recipe saved: ${sharedRecipeNotice}`
    );
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", pathname || "/profile");
    }
  }, [language, pathname]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setSquareCardLayout(window.localStorage.getItem(CARD_LAYOUT_STORAGE_KEY) !== "full");
    setColoredCardsEnabled(window.localStorage.getItem(CARD_COLORS_STORAGE_KEY) === "1");
    setSliceModeEnabledState(window.localStorage.getItem(SLICE_MODE_STORAGE_KEY) === "1");
    setNotificationsPermissionEnabled(window.localStorage.getItem(NOTIFICATIONS_ENABLED_KEY) === "1");
    setLocationPermissionEnabled(window.localStorage.getItem(GEOLOCATION_ENABLED_KEY) !== "0");
    setHapticsPermissionEnabled(window.localStorage.getItem(HAPTICS_ENABLED_KEY) !== "0");
  }, []);

  const updateCardLayoutPreference = (enabled) => {
    setSquareCardLayout(enabled);
    if (typeof window === "undefined") return;
    window.localStorage.setItem(CARD_LAYOUT_STORAGE_KEY, enabled ? "square" : "full");
    window.dispatchEvent(new CustomEvent("dishlist-card-layout-change", { detail: enabled ? "square" : "full" }));
  };

  const updateColoredCardsPreference = (enabled) => {
    setColoredCardsEnabled(enabled);
    if (typeof window === "undefined") return;
    window.localStorage.setItem(CARD_COLORS_STORAGE_KEY, enabled ? "1" : "0");
    window.dispatchEvent(new CustomEvent("dishlist-card-colors-change", { detail: enabled ? "1" : "0" }));
  };

  const updateSliceModePreference = (enabled) => {
    setSliceModeEnabledState(enabled);
    setSliceModeEnabled(enabled);
  };

  const setPermissionStorageValue = (key, value) => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(key, value);
    window.sessionStorage.setItem(key, value);
  };

  const refreshLocationPermission = () => {
    if (typeof window === "undefined" || typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextLocation = {
          lat: Number(position.coords.latitude),
          lng: Number(position.coords.longitude),
          accuracy: Number(position.coords.accuracy || 0),
          timestamp: Number(position.timestamp || Date.now()),
        };
        setPermissionStorageValue(GEOLOCATION_CACHE_KEY, JSON.stringify(nextLocation));
        window.dispatchEvent(new Event("dishlist:location-setting-change"));
      },
      () => {},
      { enableHighAccuracy: false, timeout: 9000, maximumAge: 5 * 60 * 1000 }
    );
  };

  const toggleNotificationsPermission = async () => {
    if (typeof window === "undefined") return;
    const next = !notificationsPermissionEnabled;
    window.localStorage.setItem(NOTIFICATIONS_ASKED_KEY, "1");
    if (!next) {
      if (isNativePushSupported()) {
        const token = await getLastNativePushToken().catch(() => "");
        if (token) await disableNativePushToken(user?.uid, token).catch(() => {});
      }
      window.localStorage.setItem(NOTIFICATIONS_ENABLED_KEY, "0");
      setNotificationsPermissionEnabled(false);
      window.dispatchEvent(new Event("dishlist:notifications-setting-change"));
      return;
    }
    let granted = false;
    if (isNativePushSupported()) {
      const result = await requestNativePushPermission();
      granted = result === "granted";
      if (granted) {
        await registerForNativePush().catch(() => {});
        const token = await getLastNativePushToken().catch(() => "");
        if (token) await saveNativePushToken(user?.uid, token).catch(() => {});
      }
    } else if ("Notification" in window) {
      granted = Notification.permission === "granted" || (await Notification.requestPermission()) === "granted";
    } else {
      granted = true;
    }
    window.localStorage.setItem(NOTIFICATIONS_ENABLED_KEY, granted ? "1" : "0");
    setNotificationsPermissionEnabled(granted);
    window.dispatchEvent(new Event("dishlist:notifications-setting-change"));
  };

  const toggleLocationPermission = () => {
    if (typeof window === "undefined") return;
    const next = !locationPermissionEnabled;
    setPermissionStorageValue(GEOLOCATION_ENABLED_KEY, next ? "1" : "0");
    setLocationPermissionEnabled(next);
    window.dispatchEvent(new Event("dishlist:location-setting-change"));
    if (next) refreshLocationPermission();
  };

  const toggleHapticsPermission = () => {
    if (typeof window === "undefined") return;
    const next = !hapticsPermissionEnabled;
    window.localStorage.setItem(HAPTICS_ENABLED_KEY, next ? "1" : "0");
    setHapticsPermissionEnabled(next);
    if (next) void hapticImpact("light");
  };

  useEffect(() => {
    if (!user?.uid) {
      setShoppingListItems([]);
      setShoppingListOpen(false);
      return undefined;
    }
    return onSnapshot(collection(db, "users", user.uid, "shoppingListItems"), (snapshot) => {
      const items = normalizeShoppingListSnapshotItems(snapshot.docs);
      setShoppingListItems(items);
      if (!items.length) setShoppingListOpen(false);
    });
  }, [user?.uid]);

  const handleAddShoppingIngredient = async () => {
    const name = normalizeIngredientName(shoppingIngredientDraft);
    if (!user?.uid || !name) return;
    const ok = await addShoppingListIngredient(user.uid, { name, color: inferIngredientColorId(name) });
    if (ok) setShoppingIngredientDraft("");
  };

  const handleRemoveShoppingIngredient = async (item) => {
    if (!user?.uid) return;
    await removeShoppingListIngredient(user.uid, item?.key || item?.id || normalizeIngredientKey(item?.name));
  };

  const handleClearShoppingList = async () => {
    if (!user?.uid) return;
    await clearShoppingList(user.uid);
  };

  const handleDishModeSelect = (nextMode) => {
    const normalized =
      nextMode === DISH_MODE_COOKING || nextMode === DISH_MODE_RESTAURANT || nextMode === DISH_MODE_ALL
        ? nextMode
        : DISH_MODE_ALL;
    setSelectedDishMode(normalized);
  };

  useEffect(() => {
    if (!isModalOpen || loadingUpload) return undefined;
    const name = dishName.trim();
    if (!name || dishTags.length > 0) return undefined;
    let active = true;
    const timer = window.setTimeout(async () => {
      const suggestedTags = await suggestDishTagsFromName(name, DISH_MODE_COOKING);
      if (!active || !suggestedTags.length) return;
      setDishTags((prev) => (prev.length ? prev : suggestedTags.slice(0, 6)));
    }, 450);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [dishName, dishTags.length, isModalOpen, loadingUpload]);

  useEffect(() => {
    return () => {
      if (dishlistCoverPreview?.startsWith("blob:")) URL.revokeObjectURL(dishlistCoverPreview);
    };
  }, [dishlistCoverPreview]);

  const refreshCustomDishlists = async (ownerId = user?.uid) => {
    if (!ownerId) return [];
    const lists = await getCustomDishlistsForUser(ownerId);
    const sanitized = sanitizeCustomDishlists(lists);
    setCustomDishlists(sanitized);
    return sanitized;
  };
  const openMealCalendarEntry = (dayKey = getStoryCalendarKey(Date.now())) => {
    setProfileCalendarSelectedDay(dayKey);
    setProfileCalendarMonthDate(getCalendarMonthDate(new Date(`${dayKey}T12:00:00`)));
    setMealCalendarEntryName("");
    setMealCalendarEntryNeedsTag(false);
    setMealCalendarEntryOpen(true);
  };
  const saveMealCalendarEntry = async (selectedStoryMealTag = "") => {
    const storyMealTag = typeof selectedStoryMealTag === "string" ? selectedStoryMealTag : "";
    const name = mealCalendarEntryName.trim();
    if (!name || !user?.uid || mealCalendarEntrySaving || mealCalendarEntrySavingRef.current) return;
    if (!storyMealTag) {
      setMealCalendarEntryNeedsTag(true);
      return;
    }
    mealCalendarEntrySavingRef.current = true;
    setMealCalendarEntrySaving(true);
    try {
      const dayKey = profileCalendarSelectedDay || getStoryCalendarKey(Date.now());
      const ateAtMs = new Date(`${dayKey}T12:00:00`).getTime();
      const docId = getMealCalendarDocId(dayKey, name, storyMealTag);
      const docRef = doc(db, "users", user.uid, "mealCalendar", docId);
      await setDoc(docRef, {
        name,
        dayKey,
        ateAtMs: Number.isFinite(ateAtMs) ? ateAtMs : Date.now(),
        storyMealTag,
        createdAt: serverTimestamp(),
      }, { merge: true });
      const nextEntry = {
        id: docRef.id,
        name,
        dayKey,
        ms: Number.isFinite(ateAtMs) ? ateAtMs : Date.now(),
        storyMealTag,
        createdAt: null,
        calendarOnly: true,
      };
      setMealCalendarEntries((prev) => [nextEntry, ...prev.filter((entry) => entry.id !== docRef.id)]);
      setMealCalendarEntryOpen(false);
      setMealCalendarEntryNeedsTag(false);
      setMealCalendarEntryName("");
      setToast(t("Saved"));
      setToastVariant("success");
      setTimeout(() => setToast(""), 1200);
    } catch (error) {
      console.error("Failed to save calendar entry:", error);
      setToast(t("Something went wrong"));
      setToastVariant("error");
      setTimeout(() => setToast(""), 1400);
    } finally {
      setMealCalendarEntrySaving(false);
      mealCalendarEntrySavingRef.current = false;
    }
  };

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/");
    }
  }, [user, loading, router]);

	  useEffect(() => {
    if (!user) {
      setProfileContentReady(false);
      return undefined;
    }

    let cancelled = false;
    const cacheKey = `profile:own:${user.uid}`;
    const cachedProfile = getSessionPageCache(cacheKey)?.value;
    if (cachedProfile) {
      setProfileAliasIds(cachedProfile.profileAliasIds || [user.uid]);
      setProfileOwnerId(cachedProfile.profileOwnerId || user.uid);
      setProfileUser(cachedProfile.profileUser || null);
      setProfileMeta(cachedProfile.profileMeta || { followers: [], following: [], savedDishes: [], bio: "", representativeTags: null });
      setUploadedDishes(cachedProfile.uploadedDishes || []);
      setSavedDishes(cachedProfile.savedDishes || []);
      setToTryDishes(cachedProfile.toTryDishes || []);
      setCustomDishlists(sanitizeCustomDishlists(cachedProfile.customDishlists || []));
      setActiveStories(cachedProfile.activeStories || []);
      setStoryPushStats(cachedProfile.storyPushStats || {});
      setMealCalendarEntries(cachedProfile.mealCalendarEntries || []);
      setLeaderboardTakes(cachedProfile.leaderboardTakes || []);
      setProfileContentReady(true);
      setProfileDishesReady(true);
    } else {
      setProfileContentReady(false);
      setProfileDishesReady(false);
    }

    getDishesFromFirestore(user.uid)
      .then((directUploaded) => {
        if (!cancelled && Array.isArray(directUploaded)) {
          setUploadedDishes(directUploaded);
        }
      })
      .catch((error) => {
        console.error("Fast own uploaded dishes fetch failed:", error);
      });

    (async () => {
      try {
        const loadUserDoc = async () => {
          const matches = [];
          try {
            const direct = await getDoc(doc(db, "users", user.uid));
            if (direct.exists()) matches.push(direct);
          } catch (error) {
            console.error("Direct own-profile fetch failed:", error);
          }
          if (!matches.length) {
            try {
              const snapshot = await getDocs(collection(db, "users"));
              snapshot.docs.forEach((docSnap) => {
                if (profileDocMatchesAccount(user, docSnap)) matches.push(docSnap);
              });
            } catch (error) {
              console.error("Own-profile alias scan failed:", error);
            }
          }
          return {
            best: pickBestProfileDoc(user.uid, matches),
            aliases: uniqueNonEmpty([user.uid, ...matches.flatMap((docSnap) => getProfileIdCandidates(user.uid, docSnap))]),
          };
        };

        const { best: userDoc, aliases } = await loadUserDoc();
        const nextProfileUser = userDoc?.exists?.() ? { id: userDoc.id, ...userDoc.data() } : null;
        if (cancelled) return;
        setProfileAliasIds(aliases.length ? aliases : [user.uid]);
        setProfileOwnerId(nextProfileUser?.id || user.uid);
        setProfileUser(nextProfileUser);
        if (nextProfileUser) {
          setProfileMeta((prev) => ({
            ...prev,
            followers: Array.isArray(nextProfileUser.followers) ? nextProfileUser.followers : [],
            following: Array.isArray(nextProfileUser.following) ? nextProfileUser.following : [],
            savedDishes: Array.isArray(nextProfileUser.savedDishes) ? nextProfileUser.savedDishes : [],
            displayName: nextProfileUser.displayName || "",
            photoURL: nextProfileUser.photoURL || "",
            bio: nextProfileUser.bio || "",
            representativeTags: normalizeRepresentativeTags(nextProfileUser.representativeTags),
            profileDishlistOrder: Array.isArray(nextProfileUser.profileDishlistOrder) ? nextProfileUser.profileDishlistOrder : [],
          }));
        }
        setProfileContentReady(true);
        const candidateIds = aliases.length ? aliases : getProfileIdCandidates(user.uid, userDoc);
        Promise.all(candidateIds.map((candidateId) => getCustomDishlistsForUser(candidateId)))
          .then((lists) => {
            if (!cancelled) setCustomDishlists(sanitizeCustomDishlists(mergeUniqueById(lists)));
          })
          .catch((error) => {
            console.error("Fast own custom dishlists fetch failed:", error);
          });
        const results = await Promise.allSettled([
          getUploadedDishesForUserAliases(candidateIds),
          Promise.all(candidateIds.map((candidateId) => getSavedDishesFromFirestore(candidateId))),
          Promise.all(candidateIds.map((candidateId) => getToTryDishesFromFirestore(candidateId))),
          Promise.all(candidateIds.map((candidateId) => getCustomDishlistsForUser(candidateId))),
          Promise.all(candidateIds.map((candidateId) => getActiveStoriesForUser(candidateId))),
          Promise.all(candidateIds.map((candidateId) => getStoryPushStatsForUser(candidateId))),
          getMealCalendarEntriesForUserIds(candidateIds),
          getLeaderboardAnswersForUser(candidateIds, true),
        ]);
        const [uploadedRes, savedRes, toTryRes, customRes, storiesRes, statsRes, mealCalendarRes, takesRes] = results;
        if (cancelled) return;
        if (uploadedRes.status === "fulfilled") {
          setUploadedDishes(mergeUniqueById([uploadedRes.value]));
        }
        setSavedDishes(savedRes.status === "fulfilled" ? mergeUniqueById(savedRes.value) : []);
        setToTryDishes(toTryRes.status === "fulfilled" ? mergeUniqueById(toTryRes.value) : []);
        setCustomDishlists(customRes.status === "fulfilled" ? sanitizeCustomDishlists(mergeUniqueById(customRes.value)) : []);
        setActiveStories(storiesRes.status === "fulfilled" ? mergeUniqueById(storiesRes.value) : []);
        setStoryPushStats(statsRes.status === "fulfilled" ? mergeStoryStats(statsRes.value) : {});
        setMealCalendarEntries(mealCalendarRes.status === "fulfilled" ? mealCalendarRes.value : []);
        setLeaderboardTakes(takesRes.status === "fulfilled" ? takesRes.value : []);
        setProfileDishesReady(true);
      } catch (error) {
        console.error("Failed to load own profile:", error);
        if (!cancelled) {
          setProfileContentReady(true);
          setProfileDishesReady(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
	  }, [user]);

  useEffect(() => {
    if (!user?.uid || !profileContentReady) return undefined;
    let cancelled = false;
    getPendingDishlistSorting(user.uid).then((items) => {
      if (!cancelled) setPendingDishlistSorting(Array.isArray(items) ? items : []);
    });
    return () => {
      cancelled = true;
    };
  }, [profileContentReady, user?.uid]);

  // Warm every dish image in this profile (all dishlists) right away.
  useEffect(() => {
    warmImages(getDishThumbUrls([...uploadedDishes, ...savedDishes, ...toTryDishes]), { priority: "high" });
  }, [uploadedDishes, savedDishes, toTryDishes]);

  useEffect(() => {
    if (!user?.uid || !profileContentReady) return;
    setSessionPageCache(`profile:own:${user.uid}`, {
      profileAliasIds,
      profileOwnerId,
      profileUser,
      profileMeta,
      uploadedDishes,
      savedDishes,
      toTryDishes,
      customDishlists,
      activeStories,
      storyPushStats,
      mealCalendarEntries,
      leaderboardTakes,
    });
  }, [
    activeStories,
    customDishlists,
    leaderboardTakes,
    mealCalendarEntries,
    profileAliasIds,
    profileContentReady,
    profileMeta,
    profileOwnerId,
    profileUser,
    savedDishes,
    storyPushStats,
    toTryDishes,
    uploadedDishes,
    user?.uid,
  ]);

  useEffect(() => {
    if (!user?.uid || !profileAliasIds.length) return;
    let cancelled = false;
    (async () => {
      try {
        const userSnap = await getDoc(doc(db, "users", user.uid));
        if (cancelled) return;
        if (userSnap.exists()) {
          const data = userSnap.data() || {};
          setProfileOwnerId((prev) => prev || userSnap.id);
          setProfileMeta((prev) => ({
            ...prev,
            followers: Array.isArray(data.followers) ? data.followers : [],
            following: Array.isArray(data.following) ? data.following : [],
            savedDishes: Array.isArray(data.savedDishes) ? data.savedDishes : [],
            displayName: data.displayName || "",
            photoURL: data.photoURL || "",
            bio: data.bio || "",
            representativeTags: normalizeRepresentativeTags(data.representativeTags),
            profileDishlistOrder: Array.isArray(data.profileDishlistOrder) ? data.profileDishlistOrder : [],
          }));
        }
      } catch (err) {
        console.error("Failed to hydrate profile counts:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.uid, profileAliasKey]);

  const loadOwnUploadedDishes = async () => {
    if (!user?.uid) return [];
    const userSnap = await getDoc(doc(db, "users", user.uid));
    return getUploadedDishesForUserAliases(getProfileIdCandidates(user.uid, userSnap));
  };


  useEffect(() => {
    if (!editProfileModal) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [editProfileModal]);

  useEffect(() => {
    if (!editProfileModal) return;
    setNewName(user?.displayName || "");
    setNewBio(profileMeta.bio || "");
    setNewPhotoFile(null);
    setRemovePhoto(false);
    setNewPhotoPreview(effectiveProfilePhotoURL);
  }, [editProfileModal, user?.displayName, effectiveProfilePhotoURL, profileMeta.bio]);

  useEffect(() => {
    if (!profileOptionsOpen) return;
    setRepresentativeTagsDraft(selectedRepresentativeTags);
  }, [profileOptionsOpen, profileMeta.representativeTags]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("settings") !== "1") return;
    setProfileOptionsOpen(true);
    params.delete("settings");
    const query = params.toString();
    window.history.replaceState({}, "", query ? `/profile?${query}` : "/profile");
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("calendarEntry") !== "1") return;
    setProfileCalendarOpen(true);
    openMealCalendarEntry(getStoryCalendarKey(Date.now()));
    params.delete("calendarEntry");
    const query = params.toString();
    window.history.replaceState({}, "", query ? `/profile?${query}` : "/profile");
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    const userRef = doc(db, "users", user.uid);
    const unsubscribeUser = onSnapshot(userRef, (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      setProfileMeta({
        followers: data.followers || [],
        following: data.following || [],
        savedDishes: data.savedDishes || [],
        displayName: data.displayName || "",
        photoURL: data.photoURL || "",
        bio: data.bio || "",
        representativeTags: normalizeRepresentativeTags(data.representativeTags),
      });
      setProfileUser((prev) => (prev ? { ...prev, ...data, id: prev.id || user.uid } : { ...data, id: user.uid }));
    });

    const savedRef = collection(db, "users", user.uid, "saved");
    const unsubscribeSaved = onSnapshot(savedRef, async () => {
      const saved = await getSavedDishesFromFirestore(user.uid, { force: true });
      setSavedDishes(saved);
    });

    const toTryRef = collection(db, "users", user.uid, "toTry");
    const unsubscribeToTry = onSnapshot(toTryRef, async () => {
      const items = await getToTryDishesFromFirestore(user.uid, { force: true });
      setToTryDishes(items);
    });

    const storiesRef = collection(db, "users", user.uid, "stories");
    const unsubscribeStories = onSnapshot(storiesRef, async () => {
      const stories = await getActiveStoriesForUser(user.uid);
      setActiveStories(stories);
    });

    const storyPushesRef = collection(db, "users", user.uid, "storyPushes");
    const unsubscribeStoryPushes = onSnapshot(storyPushesRef, async () => {
      const stats = await getStoryPushStatsForUser(user.uid);
      setStoryPushStats(stats);
    });

    const mealCalendarRef = collection(db, "users", user.uid, "mealCalendar");
    const unsubscribeMealCalendar = onSnapshot(mealCalendarRef, async (snap) => {
      setMealCalendarEntries(
        snap.docs.map((itemDoc) => {
          const data = itemDoc.data() || {};
          const ateAtMs = Number(data.ateAtMs || 0) || getStoryCalendarMillis(data.createdAt);
          return {
            id: itemDoc.id,
            name: data.name || data.title || "",
            dayKey: data.dayKey || getStoryCalendarKey(ateAtMs),
            ms: ateAtMs,
            storyMealTag: data.storyMealTag || data.mealTag || "",
            createdAt: data.createdAt || null,
            calendarOnly: true,
          };
        })
      );
      const entries = await getMealCalendarEntriesForUserIds([user.uid]);
      setMealCalendarEntries(entries);
    });

    return () => {
      unsubscribeUser();
      unsubscribeSaved();
      unsubscribeToTry();
      unsubscribeStories();
      unsubscribeStoryPushes();
      unsubscribeMealCalendar();
    };
  }, [user]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const queryDishlistId = params.get("list");
    if (!queryDishlistId) return;
    setActiveDishlistId(queryDishlistId);
  }, []);

  useEffect(() => {
    if (activeDishlistId === "overview" || activeDishlistId === "saved" || activeDishlistId === "to_try" || activeDishlistId === "all_dishes" || activeDishlistId === "uploaded" || isTagDishlistId(activeDishlistId)) return;
    if (customDishlists.some((dishlist) => dishlist.id === activeDishlistId)) return;
    setActiveDishlistId("overview");
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      params.delete("list");
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    }
  }, [activeDishlistId, customDishlists, pathname, router]);

  useEffect(() => {
    if (profileSearchPendingRef.current) {
      profileSearchPendingRef.current = false;
      setDishlistSearchOpen(true);
      return;
    }
    setDishlistSearchOpen(false);
    setDishlistSearch("");
  }, [activeDishlistId]);

  useEffect(() => {
    if (!createDishlistOpen || createDishlistStep !== 0) return;
    getPopularCustomDishlistNames().then(setPopularDishlistNames);
  }, [createDishlistOpen, createDishlistStep]);

  const selectDishlist = (dishlistId) => {
    if (activeDishlistId === "overview" && dishlistId !== "overview") {
      overviewReturnScrollTopRef.current = profileScrollRef.current?.scrollTop || 0;
    }
    if (dishlistId === "overview") {
      shouldRestoreOverviewScrollRef.current = true;
    }
    setActiveDishlistId(dishlistId);
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (dishlistId === "overview") {
      params.delete("list");
      const query = params.toString();
      window.history.replaceState(window.history.state, "", query ? `${pathname}?${query}` : pathname);
      return;
    } else {
      params.set("list", dishlistId);
    }
    const query = params.toString();
    window.history.pushState({ dishlistId }, "", query ? `${pathname}?${query}` : pathname);
  };

  // Opening a dishlist starts at its top, unless we're coming back from a dish opened in it:
  // then land on the dish you were on (app/lib/listReturn.js).
  useLayoutEffect(() => {
    if (activeDishlistId === "overview") return;
    const node = profileScrollRef.current;
    if (node && !restoreListPosition(activeDishlistId, node)) node.scrollTop = 0;
  }, [activeDishlistId]);

  useEffect(() => {
    if (activeDishlistId !== "overview" || !shouldRestoreOverviewScrollRef.current) return;
    shouldRestoreOverviewScrollRef.current = false;
    const scrollTop = overviewReturnScrollTopRef.current || 0;
    window.requestAnimationFrame(() => {
      profileScrollRef.current?.scrollTo({ top: scrollTop, behavior: "auto" });
    });
  }, [activeDishlistId]);

  const openProfileDishSearch = () => {
    profileSearchPendingRef.current = true;
    setDishlistSearch("");
    setActiveDishlistId("all_dishes");
    setDishlistSearchOpen(true);
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    params.set("list", "all_dishes");
    const query = params.toString();
    window.history.pushState({ dishlistId: "all_dishes" }, "", query ? `${pathname}?${query}` : pathname);
  };

  const handleDishlistDetailPointerDown = (event) => {
    if (showingDishlistOverview) return;
    dishlistDetailSwipeRef.current = { x: event.clientX, y: event.clientY };
  };

  const handleDishlistDetailPointerUp = (event) => {
    const start = dishlistDetailSwipeRef.current;
    dishlistDetailSwipeRef.current = null;
    if (!start || showingDishlistOverview) return;
    const deltaX = event.clientX - start.x;
    const deltaY = Math.abs(event.clientY - start.y);
    if (deltaX > 120 && deltaY < 80) {
      event.preventDefault();
      event.stopPropagation();
      selectDishlist("overview");
    }
  };

  useEffect(() => {
    if (typeof window === "undefined" || activeDishlistId === "overview") return undefined;
    const handlePopState = () => {
      shouldRestoreOverviewScrollRef.current = true;
      setActiveDishlistId("overview");
      const params = new URLSearchParams(window.location.search);
      params.delete("list");
      const query = params.toString();
      window.history.replaceState(window.history.state, "", query ? `${pathname}?${query}` : pathname);
    };
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let didReturn = false;

    const handleTouchStart = (event) => {
      const touch = event.touches?.[0];
      if (!touch) return;
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = Date.now();
    };

    const handleTouchEnd = (event) => {
      if (didReturn) return;
      const touch = event.changedTouches?.[0];
      if (!touch) return;
      const deltaX = touch.clientX - startX;
      const deltaY = Math.abs(touch.clientY - startY);
      const elapsed = Date.now() - startTime;
      if (deltaX > 90 && deltaY < 90 && elapsed < 900) {
        event.preventDefault();
        selectDishlist("overview");
      }
    };
    const handleTouchMove = (event) => {
      if (didReturn) return;
      const touch = event.touches?.[0];
      if (!touch) return;
      const deltaX = touch.clientX - startX;
      const deltaY = Math.abs(touch.clientY - startY);
      if (deltaX > 42 && deltaY < 70) {
        didReturn = true;
        event.preventDefault();
        selectDishlist("overview");
      }
    };

    window.addEventListener("popstate", handlePopState);
    window.addEventListener("touchstart", handleTouchStart, { capture: true, passive: true });
    window.addEventListener("touchmove", handleTouchMove, { capture: true, passive: false });
    window.addEventListener("touchend", handleTouchEnd, { capture: true, passive: false });
    return () => {
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("touchstart", handleTouchStart, true);
      window.removeEventListener("touchmove", handleTouchMove, true);
      window.removeEventListener("touchend", handleTouchEnd, true);
    };
  }, [activeDishlistId, pathname]);

  const buildProfileReturnTo = () => {
    return activeDishlistId && activeDishlistId !== "overview"
      ? `${pathname}?list=${encodeURIComponent(activeDishlistId)}`
      : pathname;
  };

  const getProfileAddTargetListId = () => {
    if (!activeDishlist?.id) return "to_try";
    if (activeDishlist.id === "all_dishes") return "to_try";
    return activeDishlist.id;
  };

  const handleStoryViewed = async (story) => {
    if (!user?.uid || !story?.id) return;
    await markStoryViewed(user.uid, story.id, user.uid);
  };

  const handleDeleteStory = async (story) => {
    if (!user?.uid || !story?.id) return false;
    const ok = await deleteStory(user.uid, story.id);
    if (!ok) return false;
    const nextStories = activeStories.filter((item) => item.id !== story.id);
    setActiveStories(nextStories);
    if (nextStories.length === 0) setStoriesOpen(false);
    return nextStories.length === 0;
  };

  const handleImageChange = (file) => {
    setDishImage(file);
    setPreview(URL.createObjectURL(file));
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith("image/")) handleImageChange(file);
  };

  const handlePost = async () => {
    if (!dishName) {
      void hapticError();
      setToastVariant("error");
      setToast("Dish name is required");
      setTimeout(() => setToast(""), 1200);
      return;
    }
    setLoadingUpload(true);
    void hapticImpact("medium");
    try {
      let imageFields = { imageURL: "", cardURL: "", thumbURL: "", mediaType: "image", mediaMimeType: "" };
      if (dishImage) {
        imageFields = await uploadDishImageVariants(dishImage, user.uid);
        if (!imageFields.imageURL) throw new Error("Failed to upload image.");
      }
      const normalizedIngredientItems = normalizeIngredientItems(dishRecipeIngredients);
      const dishId = await saveDishToFirestore({
        name: dishName,
        description: dishDescription || "",
        dishMode: DISH_MODE_COOKING,
        recipeIngredients: dishRecipeIngredients || "",
        recipeIngredientItems: normalizedIngredientItems,
        recipeMethod: dishRecipeMethod || "",
        tags: dishTags,
        rating: 0,
        isPublic: dishIsPublic,
        ...imageFields,
        owner: user.uid,
        ownerName: user.displayName || "Anonymous",
        ownerPhotoURL: effectiveProfilePhotoURL || "",
        createdAt: new Date(),
      });
      clearSessionPageCache("feed:");
      clearSessionPageCache("explore:");
      clearSessionPageCache("people:");
      clearSessionPageCache("profile:");
      if (dishId) {
        await dispatchPushEvent("dish_posted", {
          ownerId: user.uid,
          dishId,
          dishName: dishName || "",
        });
      }
      setUploadedDishes((prev) =>
        mergeUniqueById([
          [
            {
              id: dishId,
              name: dishName,
              description: dishDescription || "",
              dishMode: DISH_MODE_COOKING,
              recipeIngredients: dishRecipeIngredients || "",
              recipeIngredientItems: normalizedIngredientItems,
              recipeMethod: dishRecipeMethod || "",
              rating: 0,
              tags: dishTags,
              isPublic: dishIsPublic,
              ...imageFields,
              owner: user.uid,
              ownerName: user.displayName || "Anonymous",
              ownerPhotoURL: effectiveProfilePhotoURL || "",
              createdAt: new Date(),
            },
          ],
          prev,
        ])
      );
      setDishName("");
      setDishDescription("");
      setDishRecipeIngredients("");
      setDishRecipeMethod("");
      setDishTags([]);
      setDishIsPublic(true);
      setDishImage(null);
      setPreview(null);
      setIsModalOpen(false);
      setToastVariant("success");
      void hapticSuccess();
      setToast("Dish uploaded");
      setTimeout(() => setToast(""), 1200);
    } catch {
      void hapticError();
      setToastVariant("error");
      setToast("Upload failed");
      setTimeout(() => setToast(""), 1400);
    }
    setLoadingUpload(false);
  };

  const handleDeleteDish = async (dish) => {
    if (!dish?.id) return;
    const dishId = dish.id;
    setUploadedDishes((prev) => prev.filter((item) => item.id !== dishId));
    setSavedDishes((prev) => prev.filter((item) => item.id !== dishId));
    setToTryDishes((prev) => prev.filter((item) => item.id !== dishId));
    setCustomDishlists((prev) =>
      prev.map((dishlist) => ({
        ...dishlist,
        dishes: (dishlist.dishes || []).filter((item) => item.id !== dishId),
        count: Math.max(0, Number(dishlist.count || 0) - ((dishlist.dishes || []).some((item) => item.id === dishId) ? 1 : 0)),
      }))
    );
    await deleteDishAndImage(
      dishId,
      dish.imageURL || dish.imageUrl || dish.image_url || dish.image
    );
    await removeDishFromAllUsers(dishId);
    const refreshedUploaded = await loadOwnUploadedDishes();
    const refreshedSaved = await getSavedDishesFromFirestore(user.uid);
    setUploadedDishes(refreshedUploaded);
    setSavedDishes(refreshedSaved);
    setToastVariant("success");
    setToast("Dish deleted");
    setTimeout(() => setToast(""), 1200);
  };

  const handleAddDishCardToStory = async (dish) => {
    if (!user?.uid || !dish?.id) return;
    const guard = dishActionPointerGuardRef.current;
    if (guard?.dishId === dish.id && Date.now() < Number(guard.until || 0)) {
      return;
    }
    setDishCardActionTarget(null);
    setStoryMealTagDish(dish);
  };

  const handleAddDishToShoppingList = async (dish) => {
    if (!user?.uid || !dish || String(dish?.dishMode || "").toLowerCase() === "restaurant") return false;
    const ok = await addDishIngredientsToShoppingList(user.uid, dish);
    setToastVariant(ok ? "success" : "error");
    setToast(ok ? "Aggiunto alla lista della spesa" : "Lista spesa non aggiornata");
    setTimeout(() => setToast(""), 1200);
    return ok;
  };

  const publishDishCardToStory = async (storyMealTag) => {
    if (!user?.uid || !storyMealTagDish?.id) return;
    const ok = await publishDishAsStory(user.uid, storyMealTagDish, { storyMealTag });
    if (ok) {
      getStoryPushStatsForUser(user.uid)
        .then((stats) => setStoryPushStats(stats))
        .catch((err) => console.warn("Failed to refresh story push stats:", err));
    }
    setStoryMealTagDish(null);
    setToastVariant(ok ? "success" : "error");
    setToast(ok ? "Story posted" : "Story failed");
    setTimeout(() => setToast(""), 1200);
  };

  const handleRemoveSavedDish = async (dish) => {
    const ok = await removeSavedDishFromUser(user.uid, dish.id);
    if (!ok) return;
    const refreshedSaved = await getSavedDishesFromFirestore(user.uid);
    setSavedDishes(refreshedSaved);
    setToastVariant("success");
    setToast("Removed from DishList");
    setTimeout(() => setToast(""), 1200);
  };

  const handleRemoveToTryDish = async (dish) => {
    const ok = await removeDishFromToTry(user.uid, dish.id);
    if (!ok) return;
    const refreshed = await getToTryDishesFromFirestore(user.uid);
    setToTryDishes(refreshed);
    setToastVariant("success");
    setToast("Removed from To Try");
    setTimeout(() => setToast(""), 1200);
  };

  const handleEditProfile = async () => {
    if (!user?.uid || savingProfile) return;
    const cleanedName = newName.trim() || user.displayName || "Unnamed";
    const cleanedBio = newBio.trim();
    setSavingProfile(true);
    try {
      if (await isDisplayNameTaken(cleanedName, user.uid)) {
        throw new Error("That display name is already taken.");
      }
      const currentPhotoURL = profileMeta.photoURL || user?.photoURL || "";
      let nextPhotoURL = currentPhotoURL;

      if (removePhoto) {
        nextPhotoURL = "";
      }
      if (newPhotoFile) {
        nextPhotoURL = await uploadProfileImage(newPhotoFile, user.uid);
      }

      const currentAuthUser = auth.currentUser;
      if (!currentAuthUser) throw new Error("No authenticated user.");

      await updateProfile(currentAuthUser, {
        displayName: cleanedName,
        photoURL: nextPhotoURL ? nextPhotoURL : null,
      });
      await currentAuthUser.reload();

      await setDoc(
        doc(db, "users", user.uid),
        {
          displayName: cleanedName,
          displayNameLower: cleanedName.toLowerCase(),
          photoURL: nextPhotoURL || "",
          bio: cleanedBio,
          email: currentAuthUser.email || user.email || "",
        },
        { merge: true }
      );

      setProfileMeta((prev) => ({
        ...prev,
        displayName: cleanedName,
        photoURL: nextPhotoURL || "",
        bio: cleanedBio,
      }));
      setNewName(cleanedName);
      setNewPhotoPreview(nextPhotoURL || "");
      setEditProfileModal(false);
      setNewPhotoFile(null);
      setRemovePhoto(false);
      setToastVariant("success");
      setToast("Profile updated");
      setTimeout(() => setToast(""), 1200);

      updateOwnerNameForDishes(user.uid, cleanedName, nextPhotoURL || "").catch((err) => {
        console.warn("Failed to update owner metadata on dishes:", err);
      });

      if ((newPhotoFile || removePhoto) && currentPhotoURL && currentPhotoURL !== nextPhotoURL) {
        deleteImageByUrl(currentPhotoURL).catch((err) => {
          console.warn("Failed to delete old profile image:", err);
        });
      }
    } catch (err) {
      console.error("Failed to update profile:", err);
      setToastVariant("error");
      setToast(err?.message || "Profile update failed");
      setTimeout(() => setToast(""), 1400);
    } finally {
      setSavingProfile(false);
    }
  };

  const saveRepresentativeTags = async () => {
    if (!user?.uid || representativeTagsSaving) return;
    const cleanedTags = normalizeRepresentativeTags(representativeTagsDraft);
    setRepresentativeTagsSaving(true);
    setProfileMeta((prev) => ({ ...prev, representativeTags: cleanedTags }));
    try {
      const targetProfileIds = Array.from(new Set([user.uid, profileDocId].filter(Boolean)));
      await Promise.all(targetProfileIds.map((targetId) => setDoc(doc(db, "users", targetId), { representativeTags: cleanedTags }, { merge: true })));
      setToastVariant("success");
      setToast("Tags saved");
      setTimeout(() => setToast(""), 1200);
    } catch (err) {
      console.error("Failed to update representative tags:", err);
      setToastVariant("error");
      setToast("Could not update tags");
      setTimeout(() => setToast(""), 1400);
    } finally {
      setRepresentativeTagsSaving(false);
    }
  };

  const toggleRepresentativeTag = (tag) => {
    if (!TAG_OPTIONS.includes(tag)) return;
    setRepresentativeTagsDraft((prev) => {
      const cleaned = normalizeRepresentativeTags(prev);
      const active = cleaned.includes(tag);
      if (active) return cleaned.filter((item) => item !== tag);
      if (cleaned.length >= PROFILE_REPRESENTATIVE_TAG_LIMIT) return cleaned;
      return [...cleaned, tag];
    });
  };

  const loadLeaderboardAdminQuestions = async () => {
    if (leaderboardAdminPassword !== "cravy1723") {
      setToastVariant("error");
      setToast(t("Wrong password"));
      setTimeout(() => setToast(""), 1400);
      return;
    }
    const questions = await getLeaderboardQuestions(50);
    setLeaderboardAdminQuestions(questions);
  };

  const loadAdminAnalytics = async () => {
    if (leaderboardAdminPassword !== "cravy1723") {
      setToastVariant("error");
      setToast(t("Wrong password"));
      setTimeout(() => setToast(""), 1400);
      return;
    }
    setAdminAnalyticsLoading(true);
    try {
      const users = await getAdminUserAccessAnalytics({ maxUsers: 100, maxSessionsPerUser: 30 });
      setAdminAnalyticsUsers(users);
      setAdminSelectedUserId((prev) => prev || users[0]?.id || "");
    } finally {
      setAdminAnalyticsLoading(false);
    }
  };

  useEffect(() => {
    if (!leaderboardAdminOpen || leaderboardAdminPassword !== "cravy1723") return;
    loadLeaderboardAdminQuestions();
    loadAdminAnalytics();
  }, [leaderboardAdminOpen, leaderboardAdminPassword]);

  const handleCreateLeaderboardQuestion = async () => {
    const title = leaderboardQuestionTitle.trim();
    if (!user?.uid || leaderboardQuestionSaving) return;
    if (leaderboardAdminPassword !== "cravy1723") {
      setToastVariant("error");
      setToast(t("Wrong password"));
      setTimeout(() => setToast(""), 1400);
      return;
    }
    if (!title) {
      setToastVariant("error");
      setToast(t("Write a question"));
      setTimeout(() => setToast(""), 1400);
      return;
    }
    setLeaderboardQuestionSaving(true);
    try {
      const payload = {
        title,
        label: leaderboardQuestionLabel.trim() || "IN TREND",
        accent: leaderboardQuestionAccent,
        dishMode: leaderboardQuestionDishMode,
      };
      if (leaderboardQuestionEditingId) {
        const ok = await updateLeaderboardQuestion(leaderboardQuestionEditingId, user.uid, payload);
        if (!ok) throw new Error("Question was not updated.");
      } else {
        const questionId = await createLeaderboardQuestion(user.uid, payload);
        if (!questionId) throw new Error("Question was not created.");
      }
      setLeaderboardQuestionTitle("");
      setLeaderboardQuestionLabel("IN TREND");
      setLeaderboardQuestionAccent("red");
      setLeaderboardQuestionDishMode("restaurant");
      setLeaderboardQuestionEditingId("");
      await loadLeaderboardAdminQuestions();
      setToastVariant("success");
      setToast(t(leaderboardQuestionEditingId ? "Leaderboard question updated" : "Leaderboard question published"));
      setTimeout(() => setToast(""), 1300);
    } catch (error) {
      console.error("Failed to create leaderboard question:", error);
      setToastVariant("error");
      setToast(t("Could not publish question"));
      setTimeout(() => setToast(""), 1500);
    } finally {
      setLeaderboardQuestionSaving(false);
    }
  };

  const handleDeleteLeaderboardQuestion = async (questionId) => {
    if (!user?.uid || !questionId || leaderboardAdminPassword !== "cravy1723") return;
    const ok = await deleteLeaderboardQuestion(questionId, user.uid);
    if (ok) {
      if (leaderboardQuestionEditingId === questionId) {
        setLeaderboardQuestionEditingId("");
        setLeaderboardQuestionTitle("");
        setLeaderboardQuestionLabel("IN TREND");
        setLeaderboardQuestionAccent("red");
        setLeaderboardQuestionDishMode("restaurant");
      }
      await loadLeaderboardAdminQuestions();
      setToastVariant("success");
      setToast(t("Question deleted"));
      setTimeout(() => setToast(""), 1300);
    } else {
      setToastVariant("error");
      setToast(t("Could not delete question"));
      setTimeout(() => setToast(""), 1500);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    router.replace("/");
  };

  const handleDeleteAccount = async () => {
    if (!user?.uid || deletingAccount) return;
    setDeleteAccountError("");
    setDeletingAccount(true);
    try {
      await deleteAccount({ password: deletePassword });
      setDeleteAccountModal(false);
      alert("Your account has been deleted.");
      router.replace("/");
    } catch (err) {
      console.error("Failed to delete account:", err);
      setDeleteAccountError(err?.message || "Could not delete account. Please sign in again and retry.");
    } finally {
      setDeletingAccount(false);
    }
  };

  const openShuffleDeck = (source) => {
    const customDishlist = customDishlists.find((dishlist) => dishlist.id === source);
    const sourceDishlist =
      source === "uploaded"
        ? allDishlists.find((dishlist) => dishlist.id === "uploaded")
        : source === "all_dishes"
          ? allDishlists.find((dishlist) => dishlist.id === "all_dishes")
          : source === "to_try"
            ? allDishlists.find((dishlist) => dishlist.id === "to_try")
            : source === "saved"
              ? allDishlists.find((dishlist) => dishlist.id === "saved")
              : customDishlist;
    const pool = (sourceDishlist?.dishes || []).filter((dish) => dishModeMatches(dish, selectedDishMode));
    if (!pool.length) {
      alert("No dishes to shuffle.");
      return;
    }
    const shuffledPool = pool
      .slice()
      .sort(() => Math.random() - 0.5)
      .filter((dish) => dish?.id);
    const randomDish = shuffledPool[0];
    const returnTo = encodeURIComponent(buildProfileReturnTo());
    const encodedDeckIds = encodeURIComponent(shuffledPool.map((dish) => dish.id).join(","));
    if (customDishlist) {
      router.push(`/dish/${randomDish.id}?source=dishlist&listId=${customDishlist.id}&mode=shuffle&returnTo=${returnTo}&deckIds=${encodedDeckIds}`);
      return;
    }
    router.push(`/dish/${randomDish.id}?source=${source}&mode=shuffle&returnTo=${returnTo}&deckIds=${encodedDeckIds}`);
  };

  const removeDishFromProfileOnly = async (dish) => {
    const customMemberships = customDishlists.filter((dishlist) =>
      (dishlist.dishes || []).some((item) => item.id === dish.id)
    );
    await Promise.all(customMemberships.map((dishlist) => removeDishFromCustomDishlist(user.uid, dishlist.id, dish.id)));
    const savedMembership = savedDishes.some((item) => item.id === dish.id);
    const toTryMembership = toTryDishes.some((item) => item.id === dish.id);
    if (savedMembership) await removeSavedDishFromUser(user.uid, dish.id);
    if (toTryMembership) await removeDishFromToTry(user.uid, dish.id);
    if (dish.owner === user.uid) {
      await deleteDishAndImage(
        dish.id,
        dish.imageURL || dish.imageUrl || dish.image_url || dish.image
      );
      await removeDishFromAllUsers(dish.id);
    }
    const [refreshedUploaded, refreshedSaved, refreshedToTry] = await Promise.all([
      loadOwnUploadedDishes(),
      getSavedDishesFromFirestore(user.uid),
      getToTryDishesFromFirestore(user.uid),
    ]);
    setUploadedDishes(refreshedUploaded);
    setSavedDishes(refreshedSaved);
    setToTryDishes(refreshedToTry);
    await refreshCustomDishlists(user.uid);
  };

  const handleDishPreviewRemove = (dish, source) => {
    setRemovePreviewTarget({ dish, source });
  };

  const handleOpenDishlistPicker = async (dish) => {
    if (!user?.uid || !dish?.id) return;
    setDishlistPickerSource("manual");
    setDishlistPickerDish(dish);
    setDishlistPickerOpen(true);
    setDishlistPickerLoading(true);
    try {
      const lists = (await getAllDishlistsForUser(user.uid)).filter(
        (dishlist) => dishlist.id !== "uploaded"
      );
      const memberships = lists
        .filter((dishlist) => dishlist.id !== "all_dishes" && dishlist.id !== "saved")
        .filter((dishlist) => (dishlist.dishes || []).some((item) => item.id === dish.id))
        .map((dishlist) => dishlist.id);
      setDishlistPickerLists(lists);
      setDishlistPickerSelectedIds(["all_dishes", ...memberships]);
    } finally {
      setDishlistPickerLoading(false);
    }
  };

  const loadPendingDishlistPicker = async (dish) => {
    if (!dish?.id) return;
    setDishlistPickerDish(dish);
    setDishlistPickerLoading(true);
    try {
      const lists = allDishlists.filter((dishlist) => dishlist.id !== "all_dishes" && dishlist.id !== "uploaded");
      const memberships = lists
        .filter((dishlist) => dishlist.id !== "saved")
        .filter((dishlist) => (dishlist.dishes || []).some((item) => item.id === dish.id))
        .map((dishlist) => dishlist.id);
      setDishlistPickerLists(lists);
      setDishlistPickerSelectedIds(memberships);
    } finally {
      setDishlistPickerLoading(false);
    }
  };

  const openPendingDishlistPicker = async (dish) => {
    if (!user?.uid || !dish?.id) return;
    setDishlistPickerSource("pending");
    setDishlistPickerOpen(true);
    await loadPendingDishlistPicker(dish);
  };

  const pendingQueueDishes = pendingDishlistSorting.filter((dish) => dish?.id && !dismissedPendingDishIds.includes(dish.id));
  const pendingQueueCount = pendingQueueDishes.length;

  const openPendingDishlistQueue = () => {
    const nextPending = pendingQueueDishes[0];
    if (nextPending) openPendingDishlistPicker(nextPending);
  };

  const startDishlistLongPress = () => {
    dishlistLongPressTriggeredRef.current = false;
    window.clearTimeout(dishlistLongPressRef.current);
    dishlistLongPressRef.current = window.setTimeout(() => {
      dishlistLongPressTriggeredRef.current = true;
      setDishlistManagementMode(true);
    }, 650);
  };

  const clearDishlistLongPress = () => {
    window.clearTimeout(dishlistLongPressRef.current);
  };

  const persistProfileDishlistOrder = async (ids) => {
    if (!user?.uid || !Array.isArray(ids) || !ids.length) return;
    try {
      await setDoc(doc(db, "users", user.uid), { profileDishlistOrder: ids }, { merge: true });
    } catch (err) {
      console.error("Failed to save dishlist order:", err);
    }
  };

  const moveProfileDishlist = (fromId, toId) => {
    if (!fromId || !toId || fromId === toId) return null;
    const coreIds = new Set(CORE_PROFILE_DISHLIST_ORDER);
    if (coreIds.has(fromId) || coreIds.has(toId)) return null;
    const ids = allDishlists.map((dishlist) => dishlist.id).filter(Boolean);
    const fromIndex = ids.indexOf(fromId);
    const toIndex = ids.indexOf(toId);
    if (fromIndex < 0 || toIndex < 0) return null;
    const nextIds = [...ids];
    const [movedId] = nextIds.splice(fromIndex, 1);
    nextIds.splice(toIndex, 0, movedId);
    setProfileMeta((prev) => ({ ...prev, profileDishlistOrder: nextIds }));
    return nextIds;
  };

  const handleDishlistDragStart = (event, dishlist) => {
    if (!dishlistManagementMode || !dishlist?.id || CORE_PROFILE_DISHLIST_ORDER.includes(dishlist.id)) return;
    clearDishlistLongPress();
    dishlistDragRef.current = { id: dishlist.id, active: true, moved: false, pointerId: event.pointerId, lastTargetId: dishlist.id };
    setDraggingDishlistId(dishlist.id);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handleDishlistDragMove = (event) => {
    const drag = dishlistDragRef.current;
    if (!drag.active || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-profile-dishlist-id]");
    const targetId = target?.getAttribute("data-profile-dishlist-id") || "";
    if (!targetId || targetId === drag.id || targetId === drag.lastTargetId) return;
    const nextOrder = moveProfileDishlist(drag.id, targetId);
    if (!nextOrder) return;
    dishlistDragRef.current = { ...drag, moved: true, lastTargetId: targetId, latestOrder: nextOrder };
  };

  const handleDishlistDragEnd = (event) => {
    const drag = dishlistDragRef.current;
    if (drag.pointerId !== event.pointerId) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    dishlistDragRef.current = { id: "", active: false, moved: false, pointerId: null, lastTargetId: "" };
    setDraggingDishlistId("");
    if (drag.moved && Array.isArray(drag.latestOrder)) {
      persistProfileDishlistOrder(drag.latestOrder);
    }
  };

  const openDishlistEditModal = (dishlist) => {
    if (!dishlist || dishlist.type !== "custom") return;
    setDishlistRenameTarget(dishlist);
    setDishlistRenameValue(dishlist.name || "");
    setDishlistCoverFile(null);
    setDishlistCoverPreview(dishlist.coverThumbURL || dishlist.coverCardURL || dishlist.coverURL || "");
  };

  const handleDishlistCoverChange = (event) => {
    const file = event.target.files?.[0];
    if (!file || !file.type?.startsWith("image/")) return;
    if (dishlistCoverPreview?.startsWith("blob:")) URL.revokeObjectURL(dishlistCoverPreview);
    setDishlistCoverFile(file);
    setDishlistCoverPreview(URL.createObjectURL(file));
  };

  const closeDishlistPicker = () => {
    if (dishlistPickerSource === "pending" && dishlistPickerDish?.id) {
      setDismissedPendingDishIds((prev) =>
        prev.includes(dishlistPickerDish.id) ? prev : [...prev, dishlistPickerDish.id]
      );
    }
    setDishlistPickerOpen(false);
    setDishlistPickerDish(null);
    setDishlistPickerLists([]);
    setDishlistPickerSelectedIds([]);
    setDishlistPickerSource("manual");
  };

  const handleConfirmDishlistPicker = async () => {
    if (!user?.uid || !dishlistPickerDish?.id || dishlistPickerSaving) return;
    const selectedSet = new Set(dishlistPickerSelectedIds);
    const persistDishlistIds = dishlistPickerSelectedIds.filter(
      (dishlistId) => dishlistId !== "all_dishes" && dishlistId !== "shopping_list" && !(dishlistId === "to_try" && selectedSet.has("saved"))
    );
    const currentIds = new Set(
      dishlistPickerLists
        .filter((dishlist) => (dishlist.dishes || []).some((item) => item.id === dishlistPickerDish.id))
        .map((dishlist) => dishlist.id)
    );
    const nextIds = new Set(persistDishlistIds);
    if (dishlistPickerSource === "pending") {
      const dish = dishlistPickerDish;
      const userId = user.uid;
      const nextPending = pendingDishlistSorting.find(
        (item) => item?.id && item.id !== dish.id && !dismissedPendingDishIds.includes(item.id)
      );
      setPendingDishlistSorting((prev) => prev.filter((item) => item.id !== dish.id));
      setDismissedPendingDishIds((prev) => prev.filter((id) => id !== dish.id));
      if (nextPending) {
        setDishlistPickerLists([]);
        setDishlistPickerSelectedIds([]);
        loadPendingDishlistPicker(nextPending);
      } else {
        setDishlistPickerOpen(false);
        setDishlistPickerDish(null);
        setDishlistPickerLists([]);
        setDishlistPickerSelectedIds([]);
        setDishlistPickerSource("manual");
      }
      setToastVariant("success");
      setToast("Fatto");
      setTimeout(() => setToast(""), 1000);

      (async () => {
        const addResults = await Promise.all(
          persistDishlistIds.map((dishlistId) => saveDishToSelectedDishlist(userId, dishlistId, dish))
        );
        const removeResults = await Promise.all(
          Array.from(currentIds)
            .filter((dishlistId) => dishlistId !== "all_dishes" && dishlistId !== "saved" && !nextIds.has(dishlistId))
            .map((dishlistId) => {
              if (dishlistId === "saved") return removeSavedDishFromUser(userId, dish.id);
              if (dishlistId === "to_try") return removeDishFromToTry(userId, dish.id);
              return removeDishFromCustomDishlist(userId, dishlistId, dish.id);
            })
        );
        const removedPending = await removePendingDishlistSorting(userId, dish.id);
        const ok = addResults.every(Boolean) && removeResults.every(Boolean) && removedPending;
        if (!ok) {
          setToastVariant("error");
          setToast("Save failed");
          setTimeout(() => setToast(""), 1200);
          setPendingDishlistSorting((prev) =>
            prev.some((item) => item.id === dish.id) ? prev : [dish, ...prev]
          );
          return;
        }
        const [saved, toTry, custom] = await Promise.all([
          getSavedDishesFromFirestore(userId),
          getToTryDishesFromFirestore(userId),
          getCustomDishlistsForUser(userId),
        ]);
        setSavedDishes(saved);
        setToTryDishes(toTry);
        setCustomDishlists(sanitizeCustomDishlists(custom));
      })();
      return;
    }
    setDishlistPickerSaving(true);
    const minimumLoading = new Promise((resolve) => setTimeout(resolve, 650));
    try {
      const addResults = await Promise.all(
        persistDishlistIds.map((dishlistId) =>
          saveDishToSelectedDishlist(user.uid, dishlistId, dishlistPickerDish)
        )
      );
      const removeResults = await Promise.all(
        Array.from(currentIds)
          .filter((dishlistId) => !nextIds.has(dishlistId))
          .map((dishlistId) => {
            if (dishlistId === "saved") return removeSavedDishFromUser(user.uid, dishlistPickerDish.id);
            if (dishlistId === "to_try") return removeDishFromToTry(user.uid, dishlistPickerDish.id);
            return removeDishFromCustomDishlist(user.uid, dishlistId, dishlistPickerDish.id);
          })
      );
      await minimumLoading;
      const ok = addResults.every(Boolean) && removeResults.every(Boolean);
      setToast(ok ? "Added to DishList" : "Save failed");
      setTimeout(() => setToast(""), 1200);
      if (ok) {
        if (dishlistPickerSource === "pending") {
          await removePendingDishlistSorting(user.uid, dishlistPickerDish.id);
          setPendingDishlistSorting((prev) => prev.filter((dish) => dish.id !== dishlistPickerDish.id));
          setDismissedPendingDishIds((prev) => prev.filter((id) => id !== dishlistPickerDish.id));
        }
        setDishlistPickerOpen(false);
        setDishlistPickerDish(null);
        setDishlistPickerLists([]);
        setDishlistPickerSelectedIds([]);
        setDishlistPickerSource("manual");
        const [saved, toTry, custom] = await Promise.all([
          getSavedDishesFromFirestore(user.uid),
          getToTryDishesFromFirestore(user.uid),
          getCustomDishlistsForUser(user.uid),
        ]);
        setSavedDishes(saved);
        setToTryDishes(toTry);
        setCustomDishlists(sanitizeCustomDishlists(custom));
      }
    } finally {
      setDishlistPickerSaving(false);
    }
  };

  const handleDiscardPendingDish = async () => {
    if (!user?.uid || dishlistPickerSource !== "pending" || !dishlistPickerDish?.id) return;
    const dish = dishlistPickerDish;
    const userId = user.uid;
    const nextPending = pendingDishlistSorting.find(
      (item) => item?.id && item.id !== dish.id && !dismissedPendingDishIds.includes(item.id)
    );

    setPendingDishlistSorting((prev) => prev.filter((item) => item.id !== dish.id));
    setDismissedPendingDishIds((prev) => prev.filter((id) => id !== dish.id));

    if (nextPending) {
      setDishlistPickerLists([]);
      setDishlistPickerSelectedIds([]);
      loadPendingDishlistPicker(nextPending);
    } else {
      setDishlistPickerOpen(false);
      setDishlistPickerDish(null);
      setDishlistPickerLists([]);
      setDishlistPickerSelectedIds([]);
      setDishlistPickerSource("manual");
    }

    const [removedSaved, removedPending] = await Promise.all([
      removeSavedDishFromUser(userId, dish.id),
      removePendingDishlistSorting(userId, dish.id),
    ]);

    if (!removedSaved || !removedPending) {
      setToastVariant("error");
      setToast("Save failed");
      setTimeout(() => setToast(""), 1200);
      setPendingDishlistSorting((prev) =>
        prev.some((item) => item.id === dish.id) ? prev : [dish, ...prev]
      );
      return;
    }

    const [saved, custom] = await Promise.all([
      getSavedDishesFromFirestore(userId),
      getCustomDishlistsForUser(userId),
    ]);
    setSavedDishes(saved);
    setCustomDishlists(sanitizeCustomDishlists(custom));
    setToastVariant("success");
    setToast("Rimosso");
    setTimeout(() => setToast(""), 1000);
  };

  const confirmDishPreviewRemove = async (scope) => {
    const target = removePreviewTarget;
    if (!target?.dish) return;
    const { dish, source } = target;
    if (scope === "profile") {
      await removeDishFromProfileOnly(dish);
      setToastVariant("success");
      setToast("Removed from profile");
      setTimeout(() => setToast(""), 1200);
      setRemovePreviewTarget(null);
      return;
    }
    if (source === "saved") {
      await handleRemoveSavedDish(dish);
      setRemovePreviewTarget(null);
      return;
    }
    if (source === "uploaded") {
      await handleDeleteDish(dish);
      setRemovePreviewTarget(null);
      return;
    }
    const customDishlist = customDishlists.find((dishlist) => dishlist.id === source);
    if (customDishlist) {
      const ok = await removeDishFromCustomDishlist(user.uid, customDishlist.id, dish.id);
      if (ok) {
        await refreshCustomDishlists(user.uid);
        setToastVariant("success");
        setToast("Removed from dishlist");
        setTimeout(() => setToast(""), 1200);
      }
      setRemovePreviewTarget(null);
      return;
    }
    const allDishesMembership = [
      savedDishes.some((item) => item.id === dish.id) ? "saved" : null,
      ...customDishlists
        .filter((dishlist) => (dishlist.dishes || []).some((item) => item.id === dish.id))
        .map((dishlist) => dishlist.id),
      dish.owner === user.uid ? "uploaded" : null,
    ].filter(Boolean);
    const firstMembership = allDishesMembership[0];
    if (firstMembership === "saved") {
      await handleRemoveSavedDish(dish);
    } else if (firstMembership === "uploaded") {
      await handleDeleteDish(dish);
    } else if (firstMembership) {
      const ok = await removeDishFromCustomDishlist(user.uid, firstMembership, dish.id);
      if (ok) {
        await refreshCustomDishlists(user.uid);
        setToastVariant("success");
        setToast("Removed from dishlist");
        setTimeout(() => setToast(""), 1200);
      }
    }
    setRemovePreviewTarget(null);
  };

  const openConnections = async (type) => {
    if (!user) return;
    const rawIds = type === "followers" ? profileMeta.followers || [] : profileMeta.following || [];
    const ids = Array.from(new Set(rawIds));
    setConnectionsTitle(type === "followers" ? "Followers" : "Following");
    setConnectionsOpen(true);
    setConnectionsLoading(true);
    try {
      const docs = await Promise.all(ids.map((uid) => getDoc(doc(db, "users", uid))));
      const usersList = docs
        .filter((snap) => snap.exists())
        .map((snap) => ({ ...snap.data(), id: snap.id }));
      setConnectionsUsers(usersList);
    } catch (err) {
      console.error(`Failed to load ${type}:`, err);
      setConnectionsUsers([]);
    } finally {
      setConnectionsLoading(false);
    }
  };

  const handleOpenSavers = async (dish) => {
    setSaversOpen(true);
    setSaversLoading(true);
    try {
      const usersList = await getUsersWhoSavedDish(dish?.id);
      setSaversUsers(usersList);
    } finally {
      setSaversLoading(false);
    }
  };

  const getStoryPushCount = (dish) => Number(storyPushStats[dish?.id]?.count || 0);
  const getDishTimeMs = (value) => {
    if (!value) return 0;
    if (typeof value === "number") return value;
    if (value instanceof Date) return value.getTime();
    if (value?.toMillis) return value.toMillis();
    if (value?.seconds) return value.seconds * 1000;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const getAddedTime = (dish) =>
    Math.max(
      getDishTimeMs(dish?.addedAt),
      getDishTimeMs(dish?.savedAt),
      getDishTimeMs(dish?.updatedAt),
      getDishTimeMs(dish?.createdAt)
    );
  const sortDishlistDishes = (dishesList, dishlistId = "") =>
    [...(dishesList || [])].sort((a, b) => {
      if (dishlistId === "uploaded") {
        return getDishTimeMs(b?.createdAt) - getDishTimeMs(a?.createdAt);
      }
      if (dishlistId === "to_try") {
        return getAddedTime(b) - getAddedTime(a);
      }
      if (dishlistId === "all_dishes") {
        return Number(b?.saves || 0) - Number(a?.saves || 0) || getAddedTime(b) - getAddedTime(a);
      }
      return (
        getStoryPushCount(b) - getStoryPushCount(a) ||
        Number(b?.saves || 0) - Number(a?.saves || 0) ||
        getAddedTime(b) - getAddedTime(a)
      );
    });
  const normalizeProfileDishlist = (dishlist) => {
    const dishes = sortDishlistDishes(dishlist?.dishes || [], dishlist?.id || "");
    return {
      ...dishlist,
      dishes,
      dishIds: dishes.map((dish) => dish.id).filter(Boolean),
      count: dishes.length,
    };
  };
  const allDishesCollection = Array.from(
    new Map(
      [...uploadedDishes, ...savedDishes, ...toTryDishes, ...customDishlists.flatMap((dishlist) => dishlist.dishes || [])]
        .filter((dish) => dish?.id)
        .map((dish) => [dish.id, dish])
    ).values()
  );
  const savedDishIds = new Set(savedDishes.map((dish) => dish?.id).filter(Boolean));
  const toTryCollection = Array.from(
    new Map(
      toTryDishes
        .filter((dish) => dish?.id && !savedDishIds.has(dish.id))
        .filter((dish) => dish?.id)
        .map((dish) => [dish.id, dish])
    ).values()
  );

  const baseDishlists = [
    { id: "saved", name: "Your Classics", type: "system", dishes: savedDishes, count: savedDishes.length },
    {
      id: "all_dishes",
      name: "All dishes",
      type: "system",
      dishes: allDishesCollection,
      count: allDishesCollection.length,
    },
    { id: "uploaded", name: "Uploaded", type: "system", dishes: uploadedDishes, count: uploadedDishes.length },
    { id: "to_try", name: "To Try", type: "system", dishes: toTryCollection, count: toTryCollection.length },
  ].map(normalizeProfileDishlist);
  const tagDishlists = buildDefaultTagDishlists(customDishlists).map(normalizeProfileDishlist);
  const nonTagCustomDishlists = customDishlists.filter((dishlist) => dishlist.type !== "tag_system");
  const localDishlists = [
    ...baseDishlists,
    ...tagDishlists,
    ...nonTagCustomDishlists.map((dishlist) => ({
      ...dishlist,
      dishes: dishlist.dishes || [],
    })).map(normalizeProfileDishlist),
  ];
  const storedDishlistOrder = Array.isArray(profileMeta.profileDishlistOrder) ? profileMeta.profileDishlistOrder : [];
  const orderRank = new Map(storedDishlistOrder.map((id, index) => [id, index]));
  const coreOrderRank = new Map(CORE_PROFILE_DISHLIST_ORDER.map((id, index) => [id, index]));
  const allDishlists = localDishlists
    .map((dishlist, index) => ({ ...normalizeProfileDishlist(dishlist), fallbackRank: index }))
    .sort((a, b) => {
      const aCoreRank = coreOrderRank.has(a.id) ? coreOrderRank.get(a.id) : Number.POSITIVE_INFINITY;
      const bCoreRank = coreOrderRank.has(b.id) ? coreOrderRank.get(b.id) : Number.POSITIVE_INFINITY;
      if (aCoreRank !== bCoreRank) return aCoreRank - bCoreRank;
      // Everything else: most dishes first, empty lists always last. The order saved from
      // "manage dishlists" only breaks ties between lists with the same count.
      const aCount = Number(a.count || 0);
      const bCount = Number(b.count || 0);
      if (aCount !== bCount) return bCount - aCount;
      const aRank = orderRank.has(a.id) ? orderRank.get(a.id) : Number.POSITIVE_INFINITY;
      const bRank = orderRank.has(b.id) ? orderRank.get(b.id) : Number.POSITIVE_INFINITY;
      if (aRank !== bRank) return aRank - bRank;
      return a.fallbackRank - b.fallbackRank;
    })
    .map(({ fallbackRank, ...dishlist }) => dishlist);
  const nonEmptyProfileDishlistCount = allDishlists.filter((dishlist) => Number(dishlist.count || 0) > 0).length;
  const effectiveVisibleProfileDishlistCount = Math.max(visibleProfileDishlistCount, nonEmptyProfileDishlistCount);
  const visibleProfileDishlists = allDishlists.slice(0, effectiveVisibleProfileDishlistCount);
  const hasMoreProfileDishlists = effectiveVisibleProfileDishlistCount < allDishlists.length;
  const pinnedSourceDishlists = SOURCE_DISHLIST_PINNED_IDS
    .map((id) => allDishlists.find((dishlist) => dishlist.id === id))
    .filter(Boolean);
  const remainingSourceDishlists = allDishlists.filter(
    (dishlist) => !SOURCE_DISHLIST_PINNED_IDS.includes(dishlist.id)
  );
  const visibleCreateSourceDishlists = createSourceDishlistsExpanded
    ? [...pinnedSourceDishlists, ...remainingSourceDishlists]
    : pinnedSourceDishlists;
  const visibleAddSourceDishlists = addDishesSourceExpanded
    ? [...pinnedSourceDishlists, ...remainingSourceDishlists]
    : pinnedSourceDishlists;
  const defaultSourceDishlistId = allDishlists.find((dishlist) => dishlist.id === "saved")?.id
    || allDishlists.find((dishlist) => dishlist.id === "all_dishes")?.id
    || allDishlists[0]?.id
    || "all_dishes";
  const showingDishlistOverview = activeDishlistId === "overview";
  const dishlistSearchTerm = dishlistSearch.trim().toLowerCase();
  const dishMatchesSearch = (dish) => {
    if (!dishlistSearchTerm) return true;
    return [
      dish?.name,
      dish?.description,
      dish?.restaurantName,
      dish?.placeName,
      dish?.taggedUser,
      ...(Array.isArray(dish?.tags) ? dish.tags : []),
    ]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(dishlistSearchTerm));
  };
  const getVisibleDishlistDishes = (dishlist) => {
    const sourceDishes = Array.isArray(dishlist?.dishes) ? dishlist.dishes : [];
    const filteredDishes = sourceDishes.filter((dish) => dishModeMatches(dish, selectedDishMode));
    return orderDishesForProfileList(filteredDishes);
  };
  const getDishlistPreviewDishes = (dishlist) => sortDishlistDishes(dishlist?.dishes || [], dishlist?.id || "").slice(0, 3);
  const unfilteredActiveDishlist =
    showingDishlistOverview ? null : allDishlists.find((dishlist) => dishlist.id === activeDishlistId) || allDishlists[0] || null;
  const activeDishlist = unfilteredActiveDishlist
    ? {
        ...unfilteredActiveDishlist,
        dishes: getVisibleDishlistDishes(unfilteredActiveDishlist),
      }
    : null;
  const visibleLeaderboardTakes = (Array.isArray(leaderboardTakes) ? leaderboardTakes : []).filter((take) => {
    if (selectedDishMode === DISH_MODE_ALL) return true;
    const mode = take?.questionDishMode === "home" ? DISH_MODE_COOKING : DISH_MODE_RESTAURANT;
    return mode === selectedDishMode;
  });
  const sliceWeekDays = useMemo(() => {
    const now = new Date();
    const todayKey = getStoryCalendarKey(now.getTime());
    const weekStart = new Date(now);
    weekStart.setHours(0, 0, 0, 0);
    weekStart.setDate(now.getDate() - now.getDay());
    const dishesByDate = new Map();
    (uploadedDishes || []).forEach((dish) => {
      const ms = getDishTimeMs(dish?.createdAt || dish?.updatedAt || dish?.addedAt);
      if (!ms) return;
      const key = getStoryCalendarKey(ms);
      const existing = dishesByDate.get(key);
      if (!existing || getDishTimeMs(dish?.createdAt || dish?.updatedAt) > getDishTimeMs(existing?.createdAt || existing?.updatedAt)) {
        dishesByDate.set(key, dish);
      }
    });
    return SLICE_WEEK_DAYS.map((day, index) => {
      const date = new Date(weekStart);
      date.setDate(weekStart.getDate() + index);
      const dateKey = getStoryCalendarKey(date.getTime());
      return {
        ...day,
        dateKey,
        isToday: dateKey === todayKey,
        dish: dishesByDate.get(dateKey) || null,
      };
    });
  }, [uploadedDishes]);
  const searchedActiveDishlistDishes = activeDishlist?.dishes?.filter(dishMatchesSearch) || [];
  const profileCounts = useMemo(
    () => ({
      followers: profileMeta.followers?.length || 0,
      following: profileMeta.following?.length || 0,
      uploaded: uploadedDishes.length,
    }),
    [profileMeta.followers, profileMeta.following, uploadedDishes.length]
  );
  const adminSelectedUser = adminAnalyticsUsers.find((item) => item.id === adminSelectedUserId) || adminAnalyticsUsers[0] || null;
  const formatAdminDate = (value) => {
    const ms =
      Number(value?.lastActiveAtMs || value?.startedAtMs || value?.lastSeenAtMs || value?.endedAtMs || 0) ||
      Number(value?.lastActiveAt?.seconds || value?.startedAt?.seconds || value?.lastSeenAt?.seconds || value?.endedAt?.seconds || 0) * 1000;
    if (!ms) return "Mai";
    return new Intl.DateTimeFormat("it-IT", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ms));
  };
  const formatAdminDuration = (ms) => {
    const totalSeconds = Math.max(0, Math.round(Number(ms || 0) / 1000));
    if (totalSeconds < 60) return `${totalSeconds}s`;
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    if (minutes < 60) return `${minutes}m ${seconds}s`;
    const hours = Math.floor(minutes / 60);
    return `${hours}h ${minutes % 60}m`;
  };
  
  const uploadedRestaurantGroups = useMemo(
    () => getRestaurantDishGroups(uploadedDishes),
    [uploadedDishes]
  );

  // Personal map only (owner view): restaurants where you never posted a dish but have one
  // saved in any dishlist. Drawn with a blue ring + bookmark and filterable as "Salvati".
  const savedOnlyRestaurantGroups = useMemo(() => {
    const uploadedIds = new Set(uploadedDishes.map((dish) => String(dish?.id || "")).filter(Boolean));
    const uploadedPlaceIds = new Set(uploadedRestaurantGroups.map((group) => String(group?.placeId || "")).filter(Boolean));
    const byId = new Map();
    allDishlists.forEach((dishlist) => {
      (dishlist.dishes || []).forEach((dish) => {
        const id = String(dish?.id || "");
        if (!id || uploadedIds.has(id) || byId.has(id)) return;
        if (user?.uid && String(dish?.owner || dish?.ownerId || dish?.userId || "") === String(user.uid)) return;
        byId.set(id, dish);
      });
    });
    return getRestaurantDishGroups(Array.from(byId.values()))
      .filter((group) => group?.placeId && !uploadedPlaceIds.has(String(group.placeId)))
      .map((group) => ({ ...group, savedOnly: true }));
  }, [allDishlists, uploadedDishes, uploadedRestaurantGroups, user?.uid]);

  const personalMapGroups = useMemo(
    () => [...uploadedRestaurantGroups, ...savedOnlyRestaurantGroups],
    [uploadedRestaurantGroups, savedOnlyRestaurantGroups]
  );

  const storyCalendarDays = useMemo(() => {
    const dishById = new Map();
    allDishlists.forEach((dishlist) => {
      (dishlist.dishes || []).forEach((dish) => {
        if (dish?.id && !dishById.has(dish.id)) dishById.set(dish.id, dish);
      });
    });
    uploadedDishes.forEach((dish) => {
      if (dish?.id && !dishById.has(dish.id)) dishById.set(dish.id, dish);
    });

    const entries = [];
    Object.entries(storyPushStats || {}).forEach(([dishId, stats]) => {
      const dish = dishById.get(dishId) || { id: dishId };
      const history = Array.isArray(stats?.history) ? stats.history : [];
      const fallbackMs = getStoryCalendarMillis(stats?.lastPushedAtMs || stats?.lastPushedAtISO || stats?.updatedAt || stats?.createdAt);
      const entriesToRead = history.length ? history : fallbackMs ? [{ pushedAtMs: fallbackMs }] : [];
      entriesToRead.forEach((entry, index) => {
        const ms = getStoryCalendarMillis(entry?.pushedAtMs || entry?.pushedAtISO || entry?.createdAt || entry?.updatedAt || entry?.publishedAtMs || entry?.publishedAtISO);
        if (!ms) return;
        entries.push({
          id: `${dishId}-${ms}-${index}`,
          dayKey: getStoryCalendarKey(ms),
          ms,
          dishId,
          name: dish.name || entry?.name || "Untitled dish",
          imageDish: dish,
          storyMealTag: entry?.storyMealTag || entry?.mealTag || "",
        });
      });
    });

    activeStories.forEach((story) => {
      const ms = getStoryCalendarMillis(story.ateAtMs || story.pushedAtMs || story.pushedAtISO || story.createdAt || story.updatedAt);
      if (!ms) return;
      entries.push({
        id: `active-${story.id || story.dishId || ms}`,
        dayKey: getStoryCalendarKey(ms),
        ms,
        dishId: story.dishId || story.id || "",
        name: story.name || story.dishName || "Untitled dish",
        imageDish: story,
        storyMealTag: story.storyMealTag || story.mealTag || "",
      });
    });

    mealCalendarEntries.forEach((entry) => {
      const ms = Number(entry.ms || entry.ateAtMs || entry.dateMs || 0) || getStoryCalendarMillis(entry.createdAt || entry.updatedAt || entry.date) || Date.now();
      const dayKey = entry.dayKey || getStoryCalendarKey(ms);
      if (!dayKey) return;
      entries.push({
        id: `manual-${entry.id || `${dayKey}-${entry.name}`}`,
        dayKey,
        ms,
        dishId: "",
        name: entry.name || "Untitled",
        imageDish: null,
        storyMealTag: entry.storyMealTag || entry.mealTag || "",
        calendarOnly: true,
      });
    });

    const byDay = new Map();
    entries
      .filter((entry) => entry.dayKey)
      .sort((a, b) => b.ms - a.ms)
      .forEach((entry) => {
        if (!byDay.has(entry.dayKey)) {
          byDay.set(entry.dayKey, { key: entry.dayKey, ms: entry.ms, items: [] });
        }
        const day = byDay.get(entry.dayKey);
        const entryKey = getCalendarEntryDedupeKey(entry);
        if (!day.items.some((item) => item.id === entry.id || getCalendarEntryDedupeKey(item) === entryKey)) {
          day.items.push(entry);
        }
      });

    return Array.from(byDay.values()).sort((a, b) => b.ms - a.ms);
  }, [activeStories, allDishlists, mealCalendarEntries, storyPushStats, uploadedDishes]);

  const storyCalendarByDay = useMemo(
    () => new Map(storyCalendarDays.map((day) => [day.key, day.items])),
    [storyCalendarDays]
  );
  const loggedCalendarDayKeys = useMemo(() => {
    const keys = new Set(storyCalendarDays.map((day) => day.key).filter(Boolean));
    collectCalendarDayKeysFromValues(activeStories).forEach((key) => keys.add(key));
    collectCalendarDayKeysFromValues(mealCalendarEntries).forEach((key) => keys.add(key));
    Object.values(storyPushStats || {}).forEach((stats) => {
      collectCalendarDayKeysFromValues([
        stats,
        ...(Array.isArray(stats?.history) ? stats.history : []),
      ]).forEach((key) => keys.add(key));
    });
    return keys;
  }, [activeStories, mealCalendarEntries, storyCalendarDays, storyPushStats]);
  const profileCalendarCells = useMemo(
    () => getCalendarTimelineCells(storyCalendarDays, profileCalendarSelectedDay),
    [profileCalendarSelectedDay, storyCalendarDays]
  );
  const updateProfileCalendarVisibleMonth = () => {
    const rail = profileCalendarRailRef.current;
    if (!rail) return;
    const railRect = rail.getBoundingClientRect();
    const railCenter = railRect.left + railRect.width / 2;
    let closestDay = "";
    let closestDistance = Infinity;
    Array.from(rail.querySelectorAll("[data-calendar-day]")).forEach((node) => {
      const rect = node.getBoundingClientRect();
      const distance = Math.abs(rect.left + rect.width / 2 - railCenter);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestDay = node.getAttribute("data-calendar-day") || "";
      }
    });
    if (closestDay) setProfileCalendarVisibleDay(closestDay);
  };
  useEffect(() => {
    if (!profileCalendarOpen) return undefined;
    const frame = window.requestAnimationFrame(() => {
      const rail = profileCalendarRailRef.current;
      const todayButton = rail?.querySelector(`[data-calendar-day="${getStoryCalendarKey(Date.now())}"]`);
      if (todayButton) {
        todayButton.scrollIntoView({ behavior: "auto", inline: "center", block: "nearest" });
        setProfileCalendarVisibleDay(getStoryCalendarKey(Date.now()));
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [profileCalendarOpen, profileCalendarCells.length]);
  const profileCalendarSelectedDate = useMemo(
    () => new Date(`${profileCalendarSelectedDay}T12:00:00`),
    [profileCalendarSelectedDay]
  );
  const profileCalendarVisibleDate = useMemo(
    () => new Date(`${profileCalendarVisibleDay || profileCalendarSelectedDay}T12:00:00`),
    [profileCalendarSelectedDay, profileCalendarVisibleDay]
  );
  const profileCalendarMonthLabel = useMemo(
    () =>
      profileCalendarVisibleDate.toLocaleDateString(language === LANGUAGE_IT ? "it-IT" : "en-US", {
        month: "long",
        year: "numeric",
      }),
    [language, profileCalendarVisibleDate]
  );
  const profileCalendarSelectedItems = storyCalendarByDay.get(profileCalendarSelectedDay) || [];
  const calendarDaysWithEntries = storyCalendarDays.length;
  const profileCalendarMonthCells = useMemo(
    () => getCalendarMonthPreviewCells(profileCalendarMonthDate),
    [profileCalendarMonthDate]
  );
  const profileCalendarMonthOptions = useMemo(
    () => getCalendarMonthOptions(profileCalendarMonthDate, language),
    [language, profileCalendarMonthDate]
  );
  const changeProfileCalendarMonth = (delta) => {
    setProfileCalendarMonthDate((prev) => addCalendarMonths(prev, delta));
  };
  const selectProfileCalendarDay = (dayKey) => {
    setProfileCalendarSelectedDay(dayKey);
    setProfileCalendarVisibleDay(dayKey);
    setProfileCalendarMonthDate(getCalendarMonthDate(new Date(`${dayKey}T12:00:00`)));
  };
  const handleProfileCalendarMonthPointerDown = (event) => {
    profileCalendarMonthSwipeRef.current = { x: event.clientX, y: event.clientY };
  };
  const handleProfileCalendarMonthPointerUp = (event) => {
    const start = profileCalendarMonthSwipeRef.current;
    profileCalendarMonthSwipeRef.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
    changeProfileCalendarMonth(dx < 0 ? 1 : -1);
  };
  const selectedCreateDishes = Array.from(
    new Map(
      allDishlists
        .flatMap((dishlist) => dishlist.dishes || [])
        .filter((dish) => selectedDishIds.includes(dish.id))
        .map((dish) => [dish.id, dish])
  ).values()
  );
  const createSourceDishlist =
    allDishlists.find((dishlist) => dishlist.id === createSourceDishlistId) || allDishlists[0] || null;
  const createDishSearchTerm = createDishSearch.trim().toLowerCase();
  const createDishSearchPool =
    allDishlists.find((dishlist) => dishlist.id === "all_dishes")?.dishes || [];
  const visibleCreateDishes = createDishSearchTerm
    ? createDishSearchPool.filter((dish) => (dish?.name || "").toLowerCase().includes(createDishSearchTerm))
    : createSourceDishlist?.dishes || [];
  const addDishesSourceDishlist =
    allDishlists.find((dishlist) => dishlist.id === addDishesSourceId) || allDishlists.find((dishlist) => dishlist.id === "all_dishes") || allDishlists[0] || null;
  const addDishesSearchTerm = addDishesSearch.trim().toLowerCase();
  const addDishesSearchPool = allDishlists.find((dishlist) => dishlist.id === "all_dishes")?.dishes || [];
  const visibleAddDishes = addDishesSearchTerm
    ? addDishesSearchPool.filter((dish) => (dish?.name || "").toLowerCase().includes(addDishesSearchTerm))
    : addDishesSourceDishlist?.dishes || [];
  const selectedAddDishes = Array.from(
    new Map(
      allDishlists
        .flatMap((dishlist) => dishlist.dishes || [])
        .filter((dish) => addDishesSelectedIds.includes(dish.id))
        .map((dish) => [dish.id, dish])
    ).values()
  );

  const toggleDishSelection = (dish) => {
    if (!dish?.id) return;
    setSelectedDishIds((prev) =>
      prev.includes(dish.id) ? prev.filter((id) => id !== dish.id) : [...prev, dish.id]
    );
  };

  const toggleAddDishSelection = (dish) => {
    if (!dish?.id) return;
    setAddDishesSelectedIds((prev) =>
      prev.includes(dish.id) ? prev.filter((id) => id !== dish.id) : [...prev, dish.id]
    );
  };

  const openAddExistingDishes = (dishlistId) => {
    const target = allDishlists.find((dishlist) => dishlist.id === dishlistId);
    if (!target) return;
    setAddDishesTarget(target);
    setAddDishesSelectedIds([]);
    setAddDishesSearch("");
    setAddDishesSourceExpanded(false);
    setAddDishesSourceId(defaultSourceDishlistId);
  };

  const closeAddExistingDishes = () => {
    if (addingExistingDishes) return;
    setAddDishesTarget(null);
    setAddDishesSelectedIds([]);
    setAddDishesSearch("");
  };

  const confirmAddExistingDishes = async () => {
    if (!user?.uid || !addDishesTarget?.id || addingExistingDishes) return;
    if (selectedAddDishes.length === 0) {
      closeAddExistingDishes();
      return;
    }
    setAddingExistingDishes(true);
    try {
      const results = await Promise.all(
        selectedAddDishes.map((dish) => saveDishToSelectedDishlist(user.uid, addDishesTarget.id, dish))
      );
      const ok = results.every(Boolean);
      const [saved, toTry, custom] = await Promise.all([
        getSavedDishesFromFirestore(user.uid),
        getToTryDishesFromFirestore(user.uid),
        getCustomDishlistsForUser(user.uid),
      ]);
      setSavedDishes(saved);
      setToTryDishes(toTry);
      setCustomDishlists(sanitizeCustomDishlists(custom));
      setToastVariant(ok ? "success" : "error");
      setToast(ok ? "Dishes added" : "Save failed");
      setTimeout(() => setToast(""), 1200);
      if (ok) {
        setAddDishesTarget(null);
        setAddDishesSelectedIds([]);
        setAddDishesSearch("");
      }
    } finally {
      setAddingExistingDishes(false);
    }
  };

  const handleOpenCreateDishlist = () => {
    setDishlistsOpen(false);
    setDishlistsEditMode(false);
    setCreateDishlistStep(0);
    setNewDishlistName("");
    setSelectedDishIds([]);
    setCreateSourceDishlistsExpanded(false);
    setCreateSourceDishlistId(defaultSourceDishlistId);
    setCreateDishSearch("");
    setCreateDishlistOpen(true);
  };

  const getRemovalTargetMeta = (source) => {
    if (source === "saved") {
      return {
        label: "Your Classics",
        description: "Remove it from Your Classics only",
        buttonClass: "border-[#D8C66A] bg-[#FFFBE7]",
        iconClass: "border-[#D0B74A] bg-[#D0B74A] text-white",
      };
    }
    const customDishlist = customDishlists.find((dishlist) => dishlist.id === source);
    if (customDishlist) {
      return {
        label: customDishlist.name || "Dishlist",
        description: `Remove it from ${customDishlist.name || "this dishlist"} only`,
        buttonClass: "border-[#8FD7AE] bg-[#F3FFF7]",
        iconClass: "border-[#2F9B5F] bg-[#2F9B5F] text-white",
      };
    }
    return null;
  };

  const handleCreateDishlist = async () => {
    if (!user?.uid || creatingDishlist) return;
    if (!newDishlistName.trim()) return;
    setCreatingDishlist(true);
    try {
      const dishlistId = await createCustomDishlist(user.uid, newDishlistName, selectedCreateDishes);
      await refreshCustomDishlists(user.uid);
      if (dishlistId) {
        selectDishlist(dishlistId);
      }
      setCreateDishlistOpen(false);
      setToastVariant("success");
      setToast("Dishlist created");
      setTimeout(() => setToast(""), 1200);
    } catch (err) {
      console.error("Failed to create dishlist:", err);
      setToastVariant("error");
      setToast("Dishlist creation failed");
      setTimeout(() => setToast(""), 1400);
    } finally {
      setCreatingDishlist(false);
    }
  };

  const handleDeleteDishlist = async () => {
    if (!user?.uid || !dishlistDeleteTarget?.id) return;
    const deleted = await deleteCustomDishlist(user.uid, dishlistDeleteTarget.id);
    if (!deleted) {
      setToastVariant("error");
      setToast("Dishlist deletion failed");
      setTimeout(() => setToast(""), 1400);
      return;
    }
    await refreshCustomDishlists(user.uid);
    if (activeDishlistId === dishlistDeleteTarget.id) {
      selectDishlist("overview");
    }
    setProfileMeta((prev) => ({
      ...prev,
      profileDishlistOrder: (prev.profileDishlistOrder || []).filter((id) => id !== dishlistDeleteTarget.id),
    }));
    setDishlistDeleteTarget(null);
    setDishlistsEditMode(false);
    setToastVariant("success");
    setToast("Dishlist deleted");
    setTimeout(() => setToast(""), 1200);
  };

  const handleRenameDishlist = async () => {
    if (!user?.uid || !dishlistRenameTarget?.id || !dishlistRenameValue.trim()) return;
    let coverUpdates = {};
    if (dishlistCoverFile) {
      const uploaded = await uploadDishImageVariants(dishlistCoverFile, user.uid);
      coverUpdates = {
        coverURL: uploaded.imageURL || "",
        coverCardURL: uploaded.cardURL || uploaded.imageURL || "",
        coverThumbURL: uploaded.thumbURL || uploaded.cardURL || uploaded.imageURL || "",
      };
      const oldCover =
        dishlistRenameTarget.coverURL ||
        dishlistRenameTarget.coverCardURL ||
        dishlistRenameTarget.coverThumbURL ||
        "";
      if (oldCover && oldCover !== coverUpdates.coverURL) {
        deleteImageByUrl(oldCover).catch((err) => {
          console.warn("Failed to delete old dishlist cover:", err);
        });
      }
    }
    const renamed = await updateCustomDishlistDetails(user.uid, dishlistRenameTarget.id, {
      name: dishlistRenameValue,
      ...coverUpdates,
    });
    if (!renamed) {
      setToastVariant("error");
      setToast("Dishlist rename failed");
      setTimeout(() => setToast(""), 1400);
      return;
    }
    await refreshCustomDishlists(user.uid);
    setDishlistRenameTarget(null);
    setDishlistRenameValue("");
    setDishlistCoverFile(null);
    setDishlistCoverPreview("");
    setToastVariant("success");
    setToast("Dishlist renamed");
    setTimeout(() => setToast(""), 1200);
  };

  const renderDishCounters = (dish, className = "text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.45)]") => (
    <div className={`flex items-center gap-3.5 text-[13px] font-bold ${className}`}>
      <div className="inline-flex items-center gap-1.5">
        <StoryStatIcon size={14} />
        <span>: {getStoryPushCount(dish)}</span>
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          handleOpenSavers(dish);
        }}
        className="pointer-events-auto inline-flex items-center gap-1.5 text-left"
      >
        <Users size={13} strokeWidth={2.2} />
        <span>{Math.max(0, Number(dish.saves || 0))}</span>
      </button>
    </div>
  );


  if (loading) {
    return <FullScreenLoading title="Loading profile" />;
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-transparent flex items-center justify-center text-black">
        Redirecting to login...
      </div>
    );
  }

  const DishGrid = ({ title, dishes, allowDelete, source, showHeader = true, onRemovePreview }) => (
    <>
      {showHeader && title && !claudeUIEnabled ? (
        <div className="mt-4 mb-3 flex items-center justify-between">
          <h2 className="text-xl font-semibold">{title}</h2>
          <button
            onClick={() => openShuffleDeck(source)}
            className="profile-shuffle-btn inline-flex items-center gap-2 bg-[linear-gradient(135deg,#111111_0%,#1E8A4C_58%,#F59E0B_100%)] text-white py-2 px-4 rounded-full text-sm font-semibold shadow-[0_12px_30px_rgba(0,0,0,0.18)] disabled:opacity-40"
            disabled={dishes.length === 0}
          >
            <Shuffle size={14} />
            Shuffle
          </button>
        </div>
      ) : null}
	      <div className={`${claudeUIEnabled ? "cv-dish-grid " : ""}grid grid-cols-2 gap-3`}>
          <AnimatePresence initial={false}>
            {dishes.map((dish, index) => {
              const textOnly = false;
              const canEditTextOnly = profileIdCandidates.includes(dish?.owner);
              if (textOnly) {
                return (
                  <motion.div
                    key={`${dish.id}-${index}`}
                    className={`pressable-card relative overflow-hidden rounded-[1.15rem] border-2 px-3 py-3 shadow-md ${
                      String(dish?.dishMode || "").toLowerCase() === "restaurant" ? "restaurant-accent-border" : "default-accent-border"
                    } ${darkMode ? "bg-[#171717] text-white" : "bg-white text-black"}`}
                  >
                    <div className="truncate text-[15px] font-bold leading-tight">{dish.name || "Untitled dish"}</div>
                    {canEditTextOnly ? (
                      <button
                        type="button"
                        onClick={() => {
                          const returnParam = encodeURIComponent(buildProfileReturnTo());
                          router.push(`/dish/${dish.id}?source=uploaded&mode=single&edit=1&returnTo=${returnParam}`);
                        }}
                        className={`mt-2 inline-flex rounded-full border px-3 py-1.5 text-[12px] font-semibold ${
                          darkMode ? "border-white/12 bg-white/8 text-white" : "border-black/10 bg-black/5 text-black"
                        }`}
                      >
                        {t("Edit dish")}
                      </button>
                    ) : null}
                  </motion.div>
                );
              }
              return (
              <motion.div
                key={`${dish.id}-${index}`}
                data-list-dish-id={dish.id}
                className="relative group"
              >
                <div className={`relative overflow-hidden rounded-2xl border-2 bg-white shadow-md ${String(dish?.dishMode || "").toLowerCase() === "restaurant" ? "restaurant-accent-border" : "default-accent-border"}`}>
                  <Link
                    href={(() => {
                      const deckParam = encodeURIComponent(dishes.map((item) => item.id).filter(Boolean).join(","));
                      const returnParam = encodeURIComponent(buildProfileReturnTo());
                      return source === "dishlist" || activeDishlist?.type === "custom" || activeDishlist?.type === "tag_system"
                        ? `/dish/${dish.id}?source=dishlist&listId=${activeDishlist?.id}&mode=single&returnTo=${returnParam}&deckIds=${deckParam}`
                        : `/dish/${dish.id}?source=${source}&mode=single&returnTo=${returnParam}&deckIds=${deckParam}`;
                    })()}
                    onClick={() => rememberListPosition(activeDishlistId, profileScrollRef.current, dish.id)}
                    className="absolute inset-0 z-10"
                  >
                    <span className="sr-only">Open dish</span>
                  </Link>
                  <DishRatingBadge dish={dish} />
                {hasDishMedia(dish) ? (() => {
                  const imageSrc = getDishImageUrl(dish, "thumb");
                  return (
                    <img
                      src={imageSrc}
                      alt={dish.name}
                      loading="eager"
                      decoding="async"
                      className="w-full h-40 object-cover"
                      onError={(e) => {
                        e.currentTarget.src = DEFAULT_DISH_IMAGE;
                      }}
                    />
                  );
                })() : (() => {
                  const isRestaurantPreview = String(dish?.dishMode || "").toLowerCase() === "restaurant";
                  const restaurantName = String(dish?.restaurant?.name || dish?.restaurantName || dish?.placeName || "").trim();
                  const ingredientItems = isRestaurantPreview ? [] : getDishIngredientItems(dish).slice(0, 5);
                  const accentColor = isRestaurantPreview ? "#E64646" : "#E4B43F";
                  return (
                    <div className="relative h-40 w-full overflow-hidden bg-black">
                      <div
                        className="pointer-events-none absolute inset-0 rounded-[0.95rem]"
                        style={{ boxShadow: `inset 0 0 0 2px ${accentColor}, inset 0 0 30px ${isRestaurantPreview ? "rgba(230,70,70,0.18)" : "rgba(228,180,63,0.16)"}` }}
                      />
                      {isRestaurantPreview ? (
                        <>
                          {restaurantName ? (
                            <div className="pointer-events-none absolute bottom-[5rem] left-3 right-3 z-20 max-w-[calc(100%-1.5rem)] truncate rounded-full border border-[#E64646]/38 bg-[#2A1010]/88 px-3.5 py-1.5 text-[12px] font-black leading-none text-[#FFD4D0] shadow-[0_0_18px_rgba(230,70,70,0.18)]">
                              {restaurantName}
                            </div>
                          ) : null}
                        </>
                      ) : (
                        <div className="pointer-events-none absolute bottom-[3.9rem] left-3 right-3 z-20 flex max-h-[3.45rem] flex-wrap items-end gap-1 overflow-hidden pb-0.5">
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
                })()}
                {(allowDelete || onRemovePreview || profileIdCandidates.includes(dish?.owner)) && (
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      dishActionPointerGuardRef.current = { dishId: dish?.id || "", until: Date.now() + 450 };
                    }}
                    onPointerUp={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      dishActionPointerGuardRef.current = { dishId: dish?.id || "", until: Date.now() + 450 };
                    }}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDishCardActionTarget({
                        dish,
                        allowDelete,
                        onRemovePreview,
                        source,
                        listId: activeDishlist?.type === "custom" || activeDishlist?.type === "tag_system" ? activeDishlist.id : activeDishlist?.id,
                      });
                    }}
                    className="no-accent-border absolute right-2 top-2 z-30 flex h-8 w-8 items-center justify-center rounded-full bg-transparent text-white/90 drop-shadow-[0_2px_5px_rgba(0,0,0,0.55)] transition hover:bg-black/10"
                    aria-label="Dish actions"
                  >
                    <MoreHorizontal size={19} strokeWidth={2.35} />
                  </button>
                )}
                </div>
                <div className={`mt-1.5 px-0.5 ${darkMode ? "text-white" : "text-black"}`}>
                  <div className="truncate text-[17px] font-bold leading-tight">
                    {dish.name || "Untitled dish"}
                  </div>
                  {renderDishCounters(dish, darkMode ? "text-white/70 drop-shadow-none" : "text-black/52 drop-shadow-none")}
                </div>
              </motion.div>
              );
            })}
          </AnimatePresence>
          <button
            type="button"
            onClick={() => openAddExistingDishes(source)}
            className={`flex h-40 items-center justify-center rounded-2xl border-2 border-dashed transition active:scale-[0.98] ${
              darkMode ? "border-[#2BD36B]/55 bg-[#0D2717] text-[#A7F3BE]" : "border-[#1FA463]/55 bg-[#F3FFF7] text-[#176A37]"
            }`}
            aria-label={t("Add dishes")}
          >
            <div className="flex flex-col items-center gap-2 text-center">
              <div className="grid h-12 w-12 place-items-center rounded-full bg-[#1FA463] text-white shadow-[0_10px_24px_rgba(31,164,99,0.24)]">
                <Plus size={25} strokeWidth={2.35} />
              </div>
              <div className="text-sm font-black">{t("Add dishes")}</div>
            </div>
          </button>
      </div>
    </>
  );

  const toggleTag = (tag) => {
    setDishTags((prev) => {
      if (prev.includes(tag)) return prev.filter((t) => t !== tag);
      if (prev.length >= 6) return prev;
      return [...prev, tag];
    });
  };

  const handleProfileMapDishAction = async (dish) => {
    await handleOpenDishlistPicker(dish);
    return { skipToast: true };
  };

  return (
    <div ref={profileScrollRef} className="bottom-nav-spacer h-[100dvh] overflow-y-auto overscroll-none bg-transparent px-4 pt-1 text-black relative">
      <div className="app-top-nav -mx-4 mb-1 grid grid-cols-[152px_1fr_152px] items-center px-4 pb-1.5 relative">
        <div className="flex min-w-[152px] items-center justify-start gap-2">
          <Link
            href="/dishlists?search=1"
            className="top-action-btn"
            aria-label={t("People")}
          >
            <Users size={19} strokeWidth={2.35} />
          </Link>
          <button
            type="button"
            onClick={() => setProfileTakesOpen(true)}
            className="top-action-btn relative"
            aria-label={t("Takes")}
          >
            <PodiumIcon className="h-[18px] w-[18px] text-white" />
          </button>
        </div>
        <div className="flex items-center justify-center" />
        <div ref={profileOptionsRef} className="relative z-20 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setProfileCalendarOpen(true)}
            className="top-action-btn"
            aria-label={t("Open calendar")}
          >
            <CalendarDays size={18} strokeWidth={2.05} />
          </button>
          <button
            type="button"
            onClick={() => {
              if (!user) return;
              router.push("/directs");
            }}
            className="top-action-btn relative"
            aria-label={t("Directs")}
          >
            <Send size={18} />
            {hasUnreadDirects ? <span className="no-accent-border absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#E64646]" /> : null}
          </button>
          <button
            type="button"
            onClick={() => setProfileOptionsOpen(true)}
            className="top-action-btn"
            aria-label={t("Profile options")}
          >
            <Settings size={18} />
          </button>
        </div>
      </div>
      <div className={`cv-profile-hero mb-4 ${(claudeUIEnabled && !showingDishlistOverview) || ((profileV2 || profileV3) && showingDishlistOverview) ? "hidden" : ""}`}>
        <div className="cv-profile-hero__row flex items-start gap-4">
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                if (hasStories) setStoriesOpen(true);
              }}
              className={`cv-profile-avatar no-accent-border h-20 w-20 rounded-full p-[4px] ${hasStories ? "bg-[#2BD36B]" : "bg-transparent"}`}
              aria-label="Open your stories"
            >
              <div className="no-accent-border w-full h-full rounded-full bg-[#F6F6F2] p-[3px]">
                <div
                  className="no-accent-border w-full h-full rounded-full bg-black/10 flex items-center justify-center text-2xl font-bold overflow-hidden"
                  style={effectiveProfilePhotoURL ? undefined : { backgroundColor: avatarTone.bg }}
                >
                  {effectiveProfilePhotoURL ? (
                    <img
                      src={effectiveProfilePhotoURL}
                      alt="Profile"
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full rounded-full object-cover"
                    />
                  ) : (
                    <span style={{ color: avatarTone.text }}>{effectiveDisplayName?.[0] || "U"}</span>
                  )}
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setStoryActionOpen(true)}
              className="no-accent-border absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-black text-white border-2 border-[#F6F6F2] flex items-center justify-center shadow-md"
              aria-label="Add story"
            >
              <Plus size={17} />
            </button>
          </div>

          <div className="cv-profile-meta flex-1 min-h-16 flex flex-col justify-start py-0.5">
            <div className="ml-2">
              <h1 className="cv-profile-name text-[1.8rem] leading-none font-bold tracking-tight">{effectiveDisplayName || t("My Profile")}</h1>
              {profileMeta.bio ? (
                <p className="mt-2 line-clamp-2 text-sm leading-5 text-black/68 whitespace-pre-wrap">{profileMeta.bio}</p>
              ) : null}
            </div>
            <div className="cv-profile-stats ml-2 mt-2 flex items-start justify-start gap-7">
              <div className="flex min-h-[44px] min-w-[3.65rem] flex-col items-start justify-start text-left">
                <div key={`uploaded-${profileCounts.uploaded}`} data-no-translate="true" className="text-[1.28rem] font-bold leading-none">{Math.max(0, Number(profileCounts.uploaded) || 0)}</div>
                <button
                  onClick={() => selectDishlist("uploaded")}
                  className="mt-1 text-left text-[10px] leading-[1.1] text-black/50 hover:text-black"
                >
                  {t("Uploaded")}
                </button>
              </div>
              <div className="flex min-h-[44px] min-w-[3.65rem] flex-col items-start justify-start text-left">
                <div key={`followers-${profileCounts.followers}`} data-no-translate="true" className="text-[1.28rem] font-bold leading-none">{Math.max(0, Number(profileCounts.followers) || 0)}</div>
                <button
                  onClick={() => openConnections("followers")}
                  className="mt-1 text-left text-[10px] leading-[1.1] text-black/50 hover:text-black"
                >
                  {t("Followers")}
                </button>
              </div>
              <div className="flex min-h-[44px] min-w-[3.65rem] flex-col items-start justify-start text-left">
                <div key={`following-${profileCounts.following}`} data-no-translate="true" className="text-[1.28rem] font-bold leading-none">{Math.max(0, Number(profileCounts.following) || 0)}</div>
                <button
                  onClick={() => openConnections("following")}
                  className="mt-1 text-left text-[10px] leading-[1.1] text-black/50 hover:text-black"
                >
                  {t("Following")}
                </button>
              </div>
            </div>
          </div>
        </div>

      </div>

      {!profileContentReady ? (
        <div className="mx-auto w-full max-w-3xl px-2 pb-4">
          <div className={`mb-2 flex items-center justify-between rounded-[1.1rem] px-0 py-1 ${darkMode ? "text-white" : "text-black"}`}>
            <div className="flex items-center gap-2">
              <div className={`h-5 w-32 animate-pulse rounded-full ${darkMode ? "bg-white/10" : "bg-black/6"}`} />
              <div className="h-4 w-4 animate-pulse rounded-md bg-[#E64646]/40" />
            </div>
            <div className={`h-10 w-10 animate-pulse rounded-[1rem] ${darkMode ? "bg-white/10" : "bg-black/6"}`} />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[0, 1, 2, 3].map((item) => (
              <div
                key={item}
                className={`min-h-[11.4rem] animate-pulse rounded-[1.5rem] border ${
                  darkMode ? "border-white/8 bg-white/6" : "border-black/8 bg-black/5"
                }`}
              />
            ))}
          </div>
        </div>
      ) : (
        <>
          {profileV2 && showingDishlistOverview && !dishlistManagementMode ? (
            <ProfileV2
              tk={cvTokens(true)}
              t={t}
              language={language}
              displayName={effectiveDisplayName || t("My Profile")}
              photoURL={effectiveProfilePhotoURL}
              bio={profileMeta.bio}
              hasStories={hasStories}
              counts={profileCounts}
              dishlists={allDishlists}
              allDishes={allDishesCollection}
              uploadedDishes={uploadedDishes}
              restaurantGroupsCount={uploadedRestaurantGroups.length}
              onOpenStories={() => setStoriesOpen(true)}
              onAddStory={() => setStoryActionOpen(true)}
              onOpenConnections={openConnections}
              onSelectDishlist={selectDishlist}
              onOpenMap={() => setProfileMapOpen(true)}
              onCreateDishlist={handleOpenCreateDishlist}
            />
          ) : null}
          {profileV3 && showingDishlistOverview && !dishlistManagementMode ? (
            <ProfileV3
              t={t}
              language={language}
              displayName={effectiveDisplayName || t("My Profile")}
              photoURL={effectiveProfilePhotoURL}
              avatarTone={avatarTone}
              bio={profileMeta.bio}
              hasStories={hasStories}
              counts={profileCounts}
              dishlists={visibleProfileDishlists}
              getPreview={getDishlistPreviewDishes}
              getDisplayName={(dishlist) => getDishlistDisplayName(dishlist, t)}
              countReady={profileDishesReady}
              pendingCount={pendingQueueCount}
              restaurantGroups={uploadedRestaurantGroups}
              hasMore={hasMoreProfileDishlists}
              onLoadMore={() => setVisibleProfileDishlistCount((count) => Math.min(Math.max(count, nonEmptyProfileDishlistCount) + PROFILE_DISHLIST_LOAD_INCREMENT, allDishlists.length))}
              onOpenStories={() => setStoriesOpen(true)}
              onAddStory={() => setStoryActionOpen(true)}
              onOpenConnections={openConnections}
              onSelectDishlist={selectDishlist}
              onOpenPending={openPendingDishlistQueue}
              onOpenMap={() => setProfileMapOpen(true)}
              onCreateDishlist={handleOpenCreateDishlist}
              onLongPressStart={() => {
                if (!dishlistManagementMode) startDishlistLongPress();
              }}
              onLongPressClear={clearDishlistLongPress}
              longPressTriggeredRef={dishlistLongPressTriggeredRef}
            />
          ) : null}
          {showingDishlistOverview && claudeUIEnabled && !((profileV2 || profileV3) && !dishlistManagementMode) ? (
            <div className="mx-auto w-full max-w-3xl px-2 mb-1">
              {/* Map row: name + count on the left, photos of a few of your restaurants on the right. */}
              <button
                type="button"
                onClick={() => setProfileMapOpen(true)}
                className="no-accent-border"
                aria-label="Open map"
                style={{
                  position: "relative",
                  display: "flex",
                  alignItems: "center",
                  gap: 11,
                  width: "100%",
                  height: 58,
                  padding: "0 12px 0 9px",
                  borderRadius: 18,
                  border: 0,
                  overflow: "hidden",
                  textAlign: "left",
                  color: "#f5f5f7",
                  background: "radial-gradient(120% 140% at 0% 50%, rgba(230,70,70,0.2) 0%, rgba(230,70,70,0.05) 45%, transparent 70%), rgba(255,255,255,0.045)",
                  boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.07)",
                }}
              >
                <span style={{ width: 40, height: 40, borderRadius: 13, display: "grid", placeItems: "center", flex: "none", background: "#e64646", boxShadow: "0 6px 18px rgba(230,70,70,0.45)" }}>
                  <RestaurantMapIcon className="h-[1.15rem] w-[1.15rem] text-white" strokeWidth={2.3} />
                </span>
                <span style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                  <span style={{ fontSize: 15.5, fontWeight: 800, letterSpacing: "-0.02em", whiteSpace: "nowrap" }}>{t("Restaurant map")}</span>
                  <span data-no-translate="true" style={{ fontSize: 12.5, fontWeight: 700, color: "#ff8a8a", whiteSpace: "nowrap" }}>{uploadedRestaurantGroups.length}</span>
                </span>
                <span style={{ flex: 1, minWidth: 0, display: "flex", justifyContent: "flex-end", alignItems: "center" }}>
                  {uploadedRestaurantGroups
                    .map((group) => (group.dishes || []).find((dish) => hasDishMedia(dish)))
                    .filter(Boolean)
                    .slice(0, 4)
                    .map((dish, index, list) => (
                      <img
                        key={dish.id || index}
                        src={getDishImageUrl(dish, "thumb")}
                        alt=""
                        decoding="async"
                        draggable={false}
                        style={{
                          width: 36,
                          height: 36,
                          marginLeft: index ? -11 : 0,
                          borderRadius: 999,
                          objectFit: "cover",
                          border: "2.5px solid #161618",
                          boxShadow: "0 4px 10px rgba(0,0,0,0.4)",
                          position: "relative",
                          zIndex: list.length - index,
                          flex: "none",
                        }}
                      />
                    ))}
                </span>
                <ChevronRight size={18} strokeWidth={2.5} style={{ flex: "none", color: "rgba(245,245,247,0.45)" }} />
              </button>
            </div>
          ) : null}
          {showingDishlistOverview && !claudeUIEnabled && !((profileV2 || profileV3) && !dishlistManagementMode) ? (
            <div className={`mx-auto w-full max-w-3xl px-2 ${profileMapPreviewOpen ? "mb-4" : "mb-2"}`}>
              <div className="flex items-center justify-between gap-3 leading-none">
                <div className="flex min-w-0 items-center gap-2">
                  <span className={`truncate text-[1.02rem] font-bold ${darkMode ? "text-white" : "text-black"}`}>{t("Restaurant map")}</span>
                  <RestaurantMapIcon className="h-[1.05rem] w-[1.05rem] shrink-0 text-[#E64646]" strokeWidth={2.05} />
                </div>
                <button
                  type="button"
                  onClick={() => setProfileMapPreviewOpen((open) => !open)}
                  className="explore-expand-btn no-accent-border inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[1rem] border border-black/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.96)_0%,rgba(246,241,232,0.96)_100%)] text-black"
                  aria-label={profileMapPreviewOpen ? "Hide map" : "Show map"}
                >
                  <ChevronRight size={18} className={`transition-transform ${profileMapPreviewOpen ? "rotate-90" : ""}`} />
                </button>
              </div>
              {profileMapPreviewOpen ? (
                <button
                  type="button"
                  onClick={() => setProfileMapOpen(true)}
                  className={`relative mt-2 block h-[7.25rem] w-full overflow-hidden rounded-[1.35rem] border text-left shadow-[0_12px_28px_rgba(0,0,0,0.12)] transition active:scale-[0.98] ${
                    darkMode ? "border-white/10 bg-[#121212]" : "border-black/10 bg-[#F2EFE8]"
                  }`}
                  aria-label="Open map"
                >
                  <MapPreview groups={uploadedRestaurantGroups} />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
                </button>
              ) : null}
            </div>
          ) : null}

          {showingDishlistOverview && !((profileV2 || profileV3) && !dishlistManagementMode) ? (
            <div className="mx-auto w-full max-w-3xl px-2 pb-4">
              {dishlistManagementMode ? (
                <div className="mb-3 flex items-center justify-between rounded-[1rem] border border-[#E64646]/35 bg-[#E64646]/12 px-3 py-2 text-sm font-bold text-[#FF8A8A]">
                  <span>{t("Gestisci dishlists")}</span>
                  <button type="button" onClick={() => setDishlistManagementMode(false)} className="rounded-full bg-black/30 px-3 py-1 text-white">
                    {t("Done")}
                  </button>
                </div>
              ) : null}
              {sliceModeEnabled ? (
                <SliceWeeklyWheel
                  days={sliceWeekDays}
                  darkMode={darkMode}
                  onAddToday={() => router.push("/upload?direct=1&slice=1")}
                />
              ) : null}
              <div className={`grid grid-cols-2 gap-3 ${claudeUIEnabled ? "" : "sm:grid-cols-3"}`}>
                {(() => { const usedTilePhotos = new Set(); return visibleProfileDishlists.map((dishlist, index) => {
                  const isMap = dishlist.type === "map";
                  const isTagDishlist = dishlist.type === "tag_system";
                  const isTopDishlistPreview = index < 4 && !isTagDishlist && !isMap;
                  const neonDishlistStyle = isTopDishlistPreview ? getSystemDishlistNeonStyle(dishlist.id) : null;
                  const neonIconShellStyle = neonDishlistStyle ? getSystemDishlistIconShellStyle(dishlist.id) : null;
                  const hasPendingBadge = dishlist.id === "all_dishes" && pendingQueueCount > 0;
                  const preview = getDishlistPreviewDishes(dishlist);
                  const canManageDishlist = dishlist.type === "custom";
                  const canReorderDishlist = !CORE_PROFILE_DISHLIST_ORDER.includes(dishlist.id) && !isMap;
                  const isDraggingDishlist = draggingDishlistId === dishlist.id;
                  // Photo tiles (same look as Profilo v3): the 4 main lists always, every other
                  // list only when it actually has dish photos; empty ones keep the icon tile.
                  const tilePhotos = claudeUIEnabled && !isMap ? pickDishlistTilePhotos(dishlist, preview, 3, usedTilePhotos) : [];
                  const usePhotoTile = claudeUIEnabled && !isMap && (CORE_PROFILE_DISHLIST_ORDER.includes(dishlist.id) || tilePhotos.length > 0);
                  const isCoreTile = CORE_PROFILE_DISHLIST_ORDER.includes(dishlist.id);
                  const prevIsCore = index > 0 && CORE_PROFILE_DISHLIST_ORDER.includes(visibleProfileDishlists[index - 1]?.id);
                  const sectionTitle = !claudeUIEnabled
                    ? ""
                    : index === 0 && isCoreTile
                      ? (language === LANGUAGE_IT ? "Le tue liste" : "Your lists")
                      : !isCoreTile && (index === 0 || prevIsCore)
                        ? (language === LANGUAGE_IT ? "Per categoria" : "By category")
                        : "";
                  return (
                    <Fragment key={`wrap-${dishlist.id}`}>
                    {sectionTitle ? (
                      <div className="col-span-2" style={{ margin: index === 0 ? "12px 4px 0" : "18px 4px 0", fontSize: 20, fontWeight: 800, letterSpacing: "-0.03em", color: "#f5f5f7" }}>
                        {sectionTitle}
                      </div>
                    ) : null}
                    <motion.div
                      key={dishlist.id}
                      data-profile-dishlist-id={dishlist.id}
                      className={`relative ${dishlistManagementMode && canReorderDishlist ? "touch-none" : ""}`}
                      animate={dishlistManagementMode ? { rotate: [-0.7, 0.7, -0.7] } : { rotate: 0 }}
                      transition={dishlistManagementMode ? { duration: 0.18, repeat: Infinity, ease: "easeInOut" } : { duration: 0.12 }}
                      style={{ opacity: isDraggingDishlist ? 0.72 : 1, zIndex: isDraggingDishlist ? 40 : "auto" }}
                      onPointerDown={(event) => handleDishlistDragStart(event, dishlist)}
                      onPointerMove={handleDishlistDragMove}
                      onPointerUp={handleDishlistDragEnd}
                      onPointerCancel={handleDishlistDragEnd}
                    >
                    {usePhotoTile ? (
                      <PhotoDishlistTile
                        dishlist={dishlist}
                        urls={tilePhotos}
                        name={getDishlistDisplayName(dishlist, t)}
                        countLabel={`${Number(dishlist.count || 0)} ${t("dishes")}`}
                        countReady={profileDishesReady || Number(dishlist.count || 0) > 0}
                        badgeCount={hasPendingBadge ? pendingQueueCount : 0}
                        variant={CORE_PROFILE_DISHLIST_ORDER.includes(dishlist.id) ? "core" : "rest"}
                        aspect={CORE_PROFILE_DISHLIST_ORDER.includes(dishlist.id) ? "1 / 0.98" : undefined}
                        pressHandlers={{
                          onPointerDown: () => {
                            if (!dishlistManagementMode) startDishlistLongPress();
                          },
                          onPointerUp: clearDishlistLongPress,
                          onPointerCancel: clearDishlistLongPress,
                          onPointerLeave: clearDishlistLongPress,
                          shouldSkipClick: () => {
                            if (dishlistLongPressTriggeredRef.current) {
                              dishlistLongPressTriggeredRef.current = false;
                              return true;
                            }
                            return dishlistManagementMode;
                          },
                        }}
                        onOpen={() => {
                          if (hasPendingBadge) {
                            openPendingDishlistQueue();
                            return;
                          }
                          selectDishlist(dishlist.id);
                        }}
                      />
                    ) : (
                    <button
                      type="button"
                      onPointerDown={() => {
                        if (!dishlistManagementMode) startDishlistLongPress();
                      }}
                      onPointerUp={clearDishlistLongPress}
                      onPointerCancel={clearDishlistLongPress}
                      onPointerLeave={clearDishlistLongPress}
                      onClick={() => {
                        if (dishlistLongPressTriggeredRef.current) {
                          dishlistLongPressTriggeredRef.current = false;
                          return;
                        }
                        if (dishlistManagementMode) return;
                        if (hasPendingBadge) {
                          openPendingDishlistQueue();
                          return;
                        }
                        isMap ? setProfileMapOpen(true) : selectDishlist(dishlist.id);
                      }}
                      className={claudeUIEnabled ? `cv-dishlist-tile no-accent-border relative w-full text-left ${isTagDishlist ? `border-2 ${getTagDishlistCardClass({ ...dishlist, count: Math.max(1, Number(dishlist.count || 0)) }, darkMode)}` : ""}` : `cv-dishlist-tile relative w-full rounded-[1.5rem] p-3 text-left ${isTagDishlist ? `aspect-square border-2 shadow-[0_12px_28px_rgba(0,0,0,0.08)] ${getTagDishlistCardClass(dishlist, darkMode)}` : neonDishlistStyle ? "profile-system-dishlist-card text-white" : darkMode ? "border border-white/10 bg-[#151515] shadow-[0_12px_28px_rgba(0,0,0,0.08)]" : "border border-black/10 bg-white shadow-[0_12px_28px_rgba(0,0,0,0.08)]"}`}
                      style={claudeUIEnabled ? claudeDishlistTileStyle({ dishlist, isTagDishlist, neonDishlistStyle, darkMode }) : neonDishlistStyle || undefined}
                    >
                      {claudeUIEnabled ? (
                        <ClaudeDishlistTileBody
                          dishlist={dishlist}
                          preview={preview}
                          darkMode={darkMode}
                          t={t}
                          name={getDishlistDisplayName(dishlist, t)}
                          isMap={isMap}
                          isTagDishlist={isTagDishlist}
                          icon={!isTagDishlist && !isMap ? <SystemDishlistIcon id={dishlist.id} className="h-[0.95rem] w-[0.95rem]" /> : null}
                          mapIcon={<RestaurantMapIcon className="relative h-10 w-10 text-[#E64646]" strokeWidth={2.05} />}
                          badgeCount={hasPendingBadge ? pendingQueueCount : 0}
                          countReady={profileDishesReady || Number(dishlist.count || 0) > 0}
                        />
                      ) : (<>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div className={`min-w-0 truncate text-[1rem] font-bold ${neonDishlistStyle || darkMode ? "text-white" : "text-black"}`}>{getDishlistDisplayName(dishlist, t)}</div>
                        {!isTagDishlist ? (
                          <span
                            className={`relative shrink-0 ${neonIconShellStyle ? "grid h-8 w-8 place-items-center rounded-full" : ""}`}
                            style={neonIconShellStyle || undefined}
                          >
                            <SystemDishlistIcon id={dishlist.id} className="h-[1.1rem] w-[1.1rem]" />
                            {hasPendingBadge ? (
                              <span className="absolute -right-2.5 -top-2.5 grid min-h-5 min-w-5 place-items-center rounded-full border-2 border-[#151515] bg-[#E64646] px-1 text-[10px] font-black leading-none text-white shadow-[0_6px_14px_rgba(230,70,70,0.45)]">
                                {pendingQueueCount > 99 ? "99+" : pendingQueueCount}
                              </span>
                            ) : null}
                          </span>
                        ) : null}
                      </div>
                      {isTagDishlist ? (
                        <TagDishlistPreview dishlist={dishlist} darkMode={darkMode} t={t} />
                      ) : isMap ? (
                        <div className={`relative grid aspect-square place-items-center overflow-hidden rounded-[1rem] border ${
                          darkMode ? "border-white/10 bg-[#0C1711]" : "border-black/10 bg-[#EAF6E9]"
                        }`}>
                          <div className="absolute inset-0 opacity-70" style={{ backgroundImage: "linear-gradient(90deg, rgba(255,255,255,.08) 1px, transparent 1px), linear-gradient(rgba(255,255,255,.08) 1px, transparent 1px)", backgroundSize: "28px 28px" }} />
                          <RestaurantMapIcon className="relative h-10 w-10 text-[#E64646]" strokeWidth={2.05} />
                        </div>
                      ) : (
                        <DishlistPreviewGrid dishlist={dishlist} preview={preview} darkMode={darkMode} t={t} tall={isTopDishlistPreview} />
                      )}
                      {profileDishesReady || Number(dishlist.count || 0) > 0 ? (
                        <div className={`mt-2 text-xs ${neonDishlistStyle ? "text-white/72" : darkMode ? "text-white/48" : "text-black/48"}`}>{Number(dishlist.count || 0)} {t("dishes")}</div>
                      ) : (
                        <div className={`mt-2 h-3 w-14 animate-pulse rounded-full ${neonDishlistStyle || darkMode ? "bg-white/12" : "bg-black/10"}`} aria-hidden="true" />
                      )}
                      </>)}
                    </button>
                    )}
                    {dishlistManagementMode && canManageDishlist ? (
                      <>
                      <div className="absolute left-2 top-2 z-50">
                        <button
                          type="button"
                          onPointerDown={(event) => event.stopPropagation()}
                          onClick={() => setDishlistDeleteTarget(dishlist)}
                          className="grid h-8 w-8 place-items-center rounded-full border-2 border-[#151515] bg-[#E64646] text-white shadow-[0_10px_22px_rgba(230,70,70,0.35)]"
                          aria-label={`Delete ${dishlist.name}`}
                        >
                          <Minus size={16} strokeWidth={3} />
                        </button>
                      </div>
                      <div className="absolute right-2 top-2 z-50">
                        <button
                          type="button"
                          onPointerDown={(event) => event.stopPropagation()}
                          onClick={() => openDishlistEditModal(dishlist)}
                          className={`grid h-8 w-8 place-items-center rounded-full border-2 shadow-[0_10px_22px_rgba(0,0,0,0.22)] ${
                            darkMode ? "border-[#151515] bg-white text-black" : "border-white bg-black text-white"
                          }`}
                          aria-label={`Edit ${dishlist.name}`}
                        >
                          <Pencil size={15} strokeWidth={2.6} />
                        </button>
                      </div>
                      </>
                    ) : null}
                    </motion.div>
                    </Fragment>
                  );
                }); })()}
              </div>
              <button
                type="button"
                onClick={handleOpenCreateDishlist}
                className={claudeUIEnabled ? "cv-create-dishlist no-accent-border mt-3 w-full" : `mt-3 min-h-[11.4rem] w-full rounded-[1.5rem] border-2 border-dashed border-[#45C47A]/55 p-3 text-left sm:max-w-[calc((100%-1.5rem)/3)] ${
                  darkMode ? "bg-[#12351F]" : "bg-[#F3FFF7]"
                }`}
              >
                <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-[#63D892]">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1FA463] text-white">
                    <Plus size={22} />
                  </div>
                  <div className="text-sm font-semibold">{t("Create dishlist")}</div>
                </div>
              </button>
              {hasMoreProfileDishlists ? (
                <div className="mt-6 mb-1 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleProfileDishlistCount((count) => Math.min(Math.max(count, nonEmptyProfileDishlistCount) + PROFILE_DISHLIST_LOAD_INCREMENT, allDishlists.length))}
                    className={`no-accent-border inline-flex min-h-11 w-full max-w-[15rem] items-center justify-center gap-2 rounded-[1rem] border px-4 text-[13px] font-bold transition active:scale-[0.98] ${
                      darkMode
                        ? "border-white/10 bg-[#151515] text-white/78 shadow-[0_10px_22px_rgba(0,0,0,0.22)]"
                        : "border-black/8 bg-[#F7F4EC] text-black/62 shadow-[0_10px_22px_rgba(54,43,23,0.08)]"
                    }`}
                  >
                    <ChevronDown size={15} strokeWidth={2.3} />
                    {t("Load more")}
                  </button>
                </div>
              ) : null}
            </div>
          ) : !showingDishlistOverview ? (
            <div
              onPointerDown={handleDishlistDetailPointerDown}
              onPointerUp={handleDishlistDetailPointerUp}
              onPointerCancel={() => {
                dishlistDetailSwipeRef.current = null;
              }}
            >
              {claudeUIEnabled ? (() => {
                const tk = cvTokens(darkMode);
                const circle = { width: 44, height: 44, borderRadius: 999, display: "grid", placeItems: "center", border: `1px solid ${tk.hairlineStrong}`, background: tk.surface, color: tk.text, flex: "none" };
                const modes = [
                  { value: DISH_MODE_ALL, label: "Mix" },
                  { value: DISH_MODE_RESTAURANT, label: t("Restaurants"), accent: { color: CV_RED, soft: "#ff8a8a", tint: "rgba(230,70,70,0.12)" } },
                  { value: DISH_MODE_COOKING, label: t("Recipes"), accent: { color: CV_AMBER, soft: "#ffc85a", tint: "rgba(255,176,32,0.12)" } },
                ];
                return (
                  <div
                    style={{ padding: "0 8px", marginBottom: 14 }}
                    onPointerDown={(event) => event.stopPropagation()}
                    onPointerUp={(event) => event.stopPropagation()}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <button type="button" onClick={() => selectDishlist("overview")} aria-label={t("Back")} className="no-accent-border" style={circle}>
                        <ChevronLeft size={19} />
                      </button>
                      <div style={{ flex: 1 }} />
                      {activeDishlist?.type === "custom" ? (
                        <button type="button" onClick={() => openDishlistEditModal(activeDishlist)} aria-label="Edit dishlist" className="no-accent-border" style={circle}>
                          <Pencil size={17} />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => {
                          setDishlistSearchOpen((open) => !open);
                          if (dishlistSearchOpen) setDishlistSearch("");
                        }}
                        aria-label={t("Search dishes")}
                        className="no-accent-border"
                        style={circle}
                      >
                        {dishlistSearchOpen ? <X size={17} /> : <Search size={17} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => openShuffleDeck(activeDishlist?.id || "all_dishes")}
                        disabled={searchedActiveDishlistDishes.length === 0}
                        aria-label="Shuffle"
                        className="no-accent-border"
                        style={{ ...circle, background: tk.invertBg, color: tk.invertText, border: 0, opacity: searchedActiveDishlistDishes.length === 0 ? 0.4 : 1 }}
                      >
                        <Shuffle size={17} />
                      </button>
                    </div>
                    <div style={{ marginTop: 16, display: "flex", alignItems: "center", gap: 10 }}>
                      <h1 style={{ margin: 0, fontSize: 34, lineHeight: 1, fontWeight: 800, letterSpacing: "-0.045em", color: tk.text, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {activeDishlist ? getDishlistDisplayName(activeDishlist, t) : t("All dishes")}
                      </h1>
                      {activeDishlist?.type !== "tag_system" ? <SystemDishlistIcon id={activeDishlist?.id} className="h-6 w-6 shrink-0" /> : null}
                    </div>
                    <div style={{ marginTop: 6, fontSize: 14, color: tk.text2 }}>
                      {searchedActiveDishlistDishes.length} {t("dishes")}
                    </div>
                    <div style={{ marginTop: 14, display: "flex", gap: 8 }}>
                      {modes.map((mode) => (
                        <Chip key={mode.value} tk={tk} active={selectedDishMode === mode.value} accent={mode.accent} onClick={() => handleDishModeSelect(mode.value)}>
                          {mode.label}
                        </Chip>
                      ))}
                    </div>
                  </div>
                );
              })() : null}
              <div
                className={`mb-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-2 ${claudeUIEnabled ? "hidden" : ""}`}
              >
                <button
                  type="button"
                  onClick={() => selectDishlist("overview")}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-full border text-sm font-semibold ${
                    darkMode ? "border-white/14 bg-[#161616] text-white" : "border-black/12 bg-white text-black"
                  }`}
                  aria-label={t("Back")}
                >
                  <ChevronLeft size={16} />
                </button>
                <div
                  onPointerDown={(event) => event.stopPropagation()}
                  onPointerUp={(event) => event.stopPropagation()}
                  onClick={(event) => event.stopPropagation()}
                >
                  <DishModeFilterButton value={selectedDishMode} onSelect={handleDishModeSelect} />
                </div>
	                <div className="flex justify-end">
	                  {activeDishlist?.type === "custom" ? (
	                    <button
                      type="button"
                      onClick={() => openDishlistEditModal(activeDishlist)}
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-full border ${
                        darkMode ? "border-white/14 bg-[#161616] text-white" : "border-black/12 bg-white text-black"
                      }`}
                      aria-label="Edit dishlist"
                    >
                      <Pencil size={16} />
	                    </button>
	                  ) : (
	                    null
	                  )}
                    <button
                      type="button"
                      onClick={() => {
                        setDishlistSearchOpen((open) => !open);
                        if (dishlistSearchOpen) setDishlistSearch("");
                      }}
                      className={`ml-2 inline-flex h-10 w-10 items-center justify-center rounded-full border ${
                        darkMode ? "border-white/14 bg-[#161616] text-white" : "border-black/12 bg-white text-black"
                      }`}
                      aria-label={t("Search dishes")}
                    >
                      {dishlistSearchOpen ? <X size={16} /> : <Search size={16} />}
                    </button>
	                </div>
	              </div>
                {dishlistSearchOpen ? (
                  <div
                    className="mb-3 px-2"
                    onPointerDown={(event) => event.stopPropagation()}
                    onPointerUp={(event) => event.stopPropagation()}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className={`flex h-11 items-center gap-2 rounded-[1.15rem] border px-3 ${
                      darkMode ? "border-white/12 bg-white/8 text-white" : "border-black/10 bg-white text-black"
                    }`}>
                      <Search size={16} className={darkMode ? "text-white/45" : "text-black/40"} />
                      <input
                        autoFocus
                        type="search"
                        value={dishlistSearch}
                        onChange={(event) => setDishlistSearch(event.target.value)}
                        placeholder={t("Search dishes...")}
                        className={`profile-search-input min-w-0 flex-1 appearance-none bg-transparent text-base outline-none [-webkit-appearance:none] [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden [&::-webkit-search-results-button]:hidden [&::-webkit-search-results-decoration]:hidden ${
                          darkMode ? "placeholder:text-white/35" : "placeholder:text-black/35"
                        }`}
                      />
                    </div>
                  </div>
                ) : null}
	              <DishGrid
                title={
                  <span className="inline-flex items-center gap-2">
                    {activeDishlist ? getDishlistDisplayName(activeDishlist, t) : t("All dishes")}
                    {activeDishlist?.type !== "tag_system" ? <SystemDishlistIcon id={activeDishlist?.id} className="h-5 w-5" /> : null}
                  </span>
                }
	                dishes={searchedActiveDishlistDishes}
	                allowDelete={false}
	                source={activeDishlist?.id || "all_dishes"}
	                onRemovePreview={(dish) => handleDishPreviewRemove(dish, activeDishlist?.type === "custom" || activeDishlist?.type === "tag_system" ? activeDishlist.id : activeDishlist?.id)}
	                emptyText={dishlistSearchTerm ? t("No matching dishes.") : t("No dishes here.")}
	              />
            </div>
          ) : null}
        </>
      )}

      {!showingDishlistOverview ? (
        <motion.button
          onClick={openProfileDishSearch}
          className="bottom-nav-floating-action add-action-btn fixed right-6 w-16 h-16 text-[40px] z-50"
          aria-label={t("Search dishes")}
        >
          <Search size={27} strokeWidth={2.35} />
        </motion.button>
      ) : null}

      {/* Upload Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <motion.div
            className="fixed inset-0 bg-black bg-opacity-50 backdrop-blur-md flex items-center justify-center z-50 overflow-y-auto"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              className="bg-white p-6 rounded-3xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl border border-black/10 my-6"
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 25 }}
            >
              <h2 className="text-2xl font-semibold mb-4 text-black">Add New Dish</h2>
              <input
                type="text"
                placeholder="Dish name"
                value={dishName}
                onChange={(e) => setDishName(e.target.value)}
                className="w-full p-3 rounded-full bg-[#F6F6F2] text-black mb-3 border border-black/10 focus:outline-none focus:ring-2 focus:ring-black/20"
                disabled={loadingUpload}
              />
              <textarea
                placeholder="Description"
                value={dishDescription}
                onChange={(e) => setDishDescription(e.target.value)}
                className="w-full p-3 rounded-2xl bg-[#F6F6F2] text-black mb-4 border border-black/10 focus:outline-none focus:ring-2 focus:ring-black/20"
                rows={3}
                disabled={loadingUpload}
              />
              <IngredientBulletTextarea
                placeholder="Recipe ingredients"
                value={dishRecipeIngredients}
                onChange={setDishRecipeIngredients}
                className="w-full p-3 rounded-2xl bg-[#F6F6F2] text-black mb-3 border border-black/10 focus:outline-none focus:ring-2 focus:ring-black/20"
                rows={3}
                disabled={loadingUpload}
              />
              <textarea
                placeholder="Recipe method"
                value={dishRecipeMethod}
                onChange={(e) => setDishRecipeMethod(e.target.value)}
                className="w-full p-3 rounded-2xl bg-[#F6F6F2] text-black mb-4 border border-black/10 focus:outline-none focus:ring-2 focus:ring-black/20"
                rows={4}
                disabled={loadingUpload}
              />
              <div className="mb-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-medium text-black">Tags</p>
                  <p className="text-xs text-black/60">{dishTags.length}/6</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {TAG_OPTIONS.map((tag) => {
                    const active = dishTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={`px-3 py-1 rounded-full text-xs border transition ${getTagChipClass(tag, active)}`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDishIsPublic((value) => !value)}
                disabled={loadingUpload}
                className={`dish-public-toggle ${dishIsPublic ? "dish-public-toggle--active" : ""} mb-4 flex w-full items-center justify-between gap-4 px-4 py-3 text-left`}
                aria-pressed={dishIsPublic}
              >
                <span>
                  <span className={`block text-sm font-black ${darkMode ? "text-white" : "text-black"}`}>{t("Public dish")}</span>
                  <span className={`mt-0.5 block text-xs font-semibold ${darkMode ? "text-white/58" : "text-black/54"}`}>
                    {dishIsPublic ? t("Visible in feed") : t("Hidden from feed")}
                  </span>
                </span>
                <span className="dish-public-toggle__switch no-accent-border shrink-0">
                  <span className="dish-public-toggle__knob no-accent-border" />
                </span>
              </button>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={`w-full h-40 rounded-2xl border-2 border-dashed ${
                  dragActive ? "border-black bg-[#F6F6F2]" : "border-black/20"
                } flex items-center justify-center text-black/50 mb-4 cursor-pointer relative`}
              >
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageChange(e.target.files[0])}
                  className="absolute opacity-0 w-full h-full cursor-pointer"
                  disabled={loadingUpload}
                />
                {preview ? (
                  <img
                    src={preview}
                    alt="Preview"
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover rounded-2xl"
                  />
                ) : loadingUpload ? (
                  "Uploading..."
                ) : (
                  "Drag & Drop or Click to Upload"
                )}
              </div>
              <div className="mb-4 rounded-2xl border border-black/10 bg-[#F6F6F2] p-3">
                <p className="text-sm text-black/70 mb-2">
                  If you don&apos;t have an image, search if the dish is already posted.
                </p>
                <button
                  onClick={() => {
                    setIsModalOpen(false);
                    router.push("/dishes");
                  }}
                  className="w-full bg-white border border-black/20 py-2 rounded-full text-sm font-semibold hover:bg-black/5 transition"
                  disabled={loadingUpload}
                >
                  Search Existing Dishes
                </button>
              </div>
              <motion.button
                whileTap={{ scale: 0.95 }}
                onClick={handlePost}
                className="w-full bg-black text-white py-3 rounded-full font-semibold hover:opacity-90 transition"
                disabled={loadingUpload}
              >
                {loadingUpload ? (
                  <span className="inline-flex items-center justify-center gap-2">
                    <span className="dishlist-action-spinner" />
                    <span>Uploading...</span>
                  </span>
                ) : "Post Dish"}
              </motion.button>
              <button
                onClick={() => {
                  if (!loadingUpload) setIsModalOpen(false);
                }}
                className="mt-3 w-full bg-white border border-black/20 py-2 rounded-full hover:bg-black/5 transition text-black"
                disabled={loadingUpload}
              >
                Cancel
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Settings */}
      <AnimatePresence>
        {profileOptionsOpen && (
          <motion.div
            className={`cv-settings fixed inset-0 z-[95] flex flex-col ${
              darkMode ? "bg-[#050505] text-white" : "bg-[#F8F6F0] text-black"
            }`}
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 420, damping: 38 }}
          >
            <div className="app-top-nav flex items-center justify-between px-5 pb-3">
              <button
                type="button"
                onClick={() => setProfileOptionsOpen(false)}
                className={`no-accent-border flex h-11 w-11 items-center justify-center rounded-full ${
                  darkMode ? "bg-white/8 text-white" : "bg-white text-black"
                } shadow-[0_10px_28px_rgba(0,0,0,0.12)]`}
                aria-label="Close settings"
              >
                <X size={19} />
              </button>
              <h2 className="text-[1.45rem] font-semibold leading-none">{t("Settings")}</h2>
              <div className="h-11 w-11" />
            </div>
            <div className="bottom-nav-spacer flex-1 overflow-y-auto px-5 pb-8 pt-2">
              <button
                type="button"
                onClick={() => {
                  setProfileOptionsOpen(false);
                  setEditProfileModal(true);
                }}
                className={`no-accent-border mb-5 flex w-full items-center gap-4 rounded-[1.6rem] p-4 text-left ${
                  darkMode ? "bg-[#141414]" : "bg-white"
                } shadow-[0_14px_34px_rgba(0,0,0,0.10)]`}
              >
                <div className="h-16 w-16 overflow-hidden rounded-full bg-black/10">
                  {effectiveProfilePhotoURL ? (
                    <img src={effectiveProfilePhotoURL} alt="Profile" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xl font-bold">
                      {(user?.displayName?.[0] || "U").toUpperCase()}
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[1.05rem] font-semibold">{user?.displayName || "User"}</div>
                  <div className={`mt-1 text-sm ${darkMode ? "text-white/55" : "text-black/52"}`}>{t("Edit Profile")}</div>
                </div>
                <Pencil size={17} className={darkMode ? "text-white/55" : "text-black/45"} />
              </button>

              <Link
                href="/food-profile"
                onClick={() => setProfileOptionsOpen(false)}
                className="no-accent-border mb-5 flex w-full items-center gap-4 rounded-[1.6rem] p-4 text-left"
                style={{ background: "linear-gradient(150deg, rgba(43,211,107,0.2), rgba(43,211,107,0.04) 65%), #141414", border: "1.5px solid rgba(43,211,107,0.45)", color: "#f5f5f7" }}
              >
                <span style={{ width: 48, height: 48, borderRadius: 16, flex: "none", display: "grid", placeItems: "center", fontSize: 26, background: "rgba(43,211,107,0.16)" }}>🍽️</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[1.02rem] font-semibold">{language === LANGUAGE_IT ? "Profilo food" : "Food profile"}</span>
                  <span className="mt-0.5 block text-sm" style={{ color: "rgba(245,245,247,0.55)" }}>
                    {language === LANGUAGE_IT ? "Cosa mangi, come cucini" : "What you eat, how you cook"}
                  </span>
                </span>
                <ChevronRight size={18} style={{ color: "rgba(245,245,247,0.5)" }} />
              </Link>

              <section className="mb-5">
                <div className={`mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.18em] ${
                  darkMode ? "text-white/45" : "text-black/40"
                }`}>
                  {t("Language")}
                </div>
                <div className="cv-lang-seg grid grid-cols-2 gap-3">
                  {[
                    // Language names are shown in their own language, never translated.
                    { code: LANGUAGE_EN, flag: "🇬🇧", label: "English" },
                    { code: LANGUAGE_IT, flag: "🇮🇹", label: "Italiano" },
                  ].map((item) => {
                    const active = language === item.code;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => setLanguage(item.code)}
                        data-cv-active={active ? "true" : "false"}
                        className={`cv-lang-btn no-accent-border flex items-center gap-3 rounded-[1.45rem] p-4 text-left transition ${
                          active
                            ? darkMode
                              ? "bg-[#27200F] text-white ring-2 ring-[#FFC247]"
                              : "bg-[#FFF3C7] text-black ring-2 ring-[#D7A51E]"
                            : darkMode
                              ? "bg-[#141414] text-white/62"
                              : "bg-white text-black/62"
                        }`}
                      >
                        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/10 text-[1.45rem]">{item.flag}</span>
                        <span className="font-semibold" data-no-translate="true">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="mb-5">
                <div className={`mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.18em] ${
                  darkMode ? "text-white/45" : "text-black/40"
                }`}>
                  {t("Permissions")}
                </div>
                <div className={`no-accent-border overflow-hidden rounded-[1.45rem] ${darkMode ? "bg-[#141414]" : "bg-white"}`}>
                  {[
                    {
                      key: "notifications",
                      label: t("Notifications"),
                      detail: t("Directs, comments, and new dishes"),
                      enabled: notificationsPermissionEnabled,
                      onClick: toggleNotificationsPermission,
                      icon: Bell,
                    },
                    {
                      key: "location",
                      label: t("Location"),
                      detail: t("Center maps around you"),
                      enabled: locationPermissionEnabled,
                      onClick: toggleLocationPermission,
                      icon: MapPin,
                    },
                    {
                      key: "haptics",
                      label: t("Haptic feedback"),
                      detail: t("Small taps while using the app"),
                      enabled: hapticsPermissionEnabled,
                      onClick: toggleHapticsPermission,
                      icon: MousePointerClick,
                    },
                  ].map((permission, index) => {
                    const Icon = permission.icon;
                    return (
                      <button
                        key={permission.key}
                        type="button"
                        onClick={permission.onClick}
                        className={`no-accent-border flex w-full items-center justify-between gap-3 px-4 py-4 text-left ${
                          index > 0 ? darkMode ? "border-t border-white/8" : "border-t border-black/7" : ""
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <span data-cv-icon={permission.key} className={`cv-settings-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                            permission.enabled
                              ? darkMode ? "bg-[#14371F] text-[#8EF0A9]" : "bg-[#EAFBF0] text-[#168A4A]"
                              : darkMode ? "bg-white/8 text-white/48" : "bg-black/5 text-black/42"
                          }`}>
                            <Icon size={18} strokeWidth={2.25} />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate font-semibold">{permission.label}</span>
                            <span className={`mt-0.5 block truncate text-sm ${darkMode ? "text-white/50" : "text-black/48"}`}>
                              {permission.detail}
                            </span>
                          </span>
                        </span>
                        <span className={`no-accent-border flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition ${
                          permission.enabled ? "bg-[#2BD36B]" : darkMode ? "bg-white/14" : "bg-black/14"
                        }`}>
                          <span className={`no-accent-border h-6 w-6 rounded-full shadow-sm transition ${
                            permission.enabled ? "translate-x-6 bg-white" : darkMode ? "translate-x-0 bg-[#050505]" : "translate-x-0 bg-white"
                          }`} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="mb-5">
                <div className={`mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.18em] ${
                  darkMode ? "text-white/45" : "text-black/40"
                }`}>
                  {t("Appearance")}
                </div>
                <button
                  type="button"
                  onClick={() => setDarkMode(!darkMode)}
                  className={`no-accent-border flex w-full items-center justify-between rounded-[1.45rem] p-4 text-left ${
                    darkMode ? "bg-[#141414] text-white" : "bg-white text-black"
                  }`}
                >
                  <div>
                    <div className="font-semibold">{t("Dark mode")}</div>
                    <div className={`mt-1 text-sm ${darkMode ? "text-white/52" : "text-black/50"}`}>
                      {t("Use a dark theme across the app")}
                    </div>
                  </div>
                  <span className={`no-accent-border flex h-8 w-14 items-center rounded-full p-1 transition ${
                    darkMode ? "bg-[#FFC247]" : "bg-black/14"
                  }`}>
                    <span className={`no-accent-border h-6 w-6 rounded-full shadow-sm transition ${darkMode ? "translate-x-6 bg-black" : "translate-x-0 bg-white"}`} />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => updateCardLayoutPreference(!squareCardLayout)}
                  className={`no-accent-border mt-3 flex w-full items-center justify-between rounded-[1.45rem] p-4 text-left ${
                    darkMode ? "bg-[#141414] text-white" : "bg-white text-black"
                  }`}
                >
                  <div>
                    <div className="font-semibold">{t("Compact cards")}</div>
                    <div className={`mt-1 text-sm ${darkMode ? "text-white/52" : "text-black/50"}`}>
                      {t("Square image with details")}
                    </div>
                  </div>
                  <span className={`no-accent-border flex h-8 w-14 items-center rounded-full p-1 transition ${
                    squareCardLayout ? "bg-[#FFC247]" : "bg-black/14"
                  }`}>
                    <span className={`no-accent-border h-6 w-6 rounded-full shadow-sm transition ${squareCardLayout ? "translate-x-6 bg-black" : "translate-x-0 bg-white"}`} />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => updateColoredCardsPreference(!coloredCardsEnabled)}
                  className={`no-accent-border mt-3 flex w-full items-center justify-between rounded-[1.45rem] p-4 text-left ${
                    darkMode ? "bg-[#141414] text-white" : "bg-white text-black"
                  }`}
                >
                  <div>
                    <div className="font-semibold">{t("Colored cards")}</div>
                    <div className={`mt-1 text-sm ${darkMode ? "text-white/52" : "text-black/50"}`}>
                      {t("Red or yellow card backgrounds")}
                    </div>
                  </div>
                  <span className={`no-accent-border flex h-8 w-14 items-center rounded-full p-1 transition ${
                    coloredCardsEnabled ? "bg-[#FFC247]" : "bg-black/14"
                  }`}>
                    <span className={`no-accent-border h-6 w-6 rounded-full shadow-sm transition ${coloredCardsEnabled ? "translate-x-6 bg-black" : "translate-x-0 bg-white"}`} />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => updateSliceModePreference(!sliceModeEnabled)}
                  className={`no-accent-border mt-3 flex w-full items-center justify-between rounded-[1.45rem] p-4 text-left ${
                    darkMode ? "bg-[#141414] text-white" : "bg-white text-black"
                  }`}
                >
                  <div>
                    <div className="font-semibold">Slice</div>
                    <div className={`mt-1 text-sm ${darkMode ? "text-white/52" : "text-black/50"}`}>
                      {language === "it" ? "Selettore e settimana a spicchi" : "Sliced picker and weekly streak"}
                    </div>
                  </div>
                  <span className={`no-accent-border flex h-8 w-14 items-center rounded-full p-1 transition ${
                    sliceModeEnabled ? "bg-[#2BD36B]" : "bg-black/14"
                  }`}>
                    <span className={`no-accent-border h-6 w-6 rounded-full shadow-sm transition ${sliceModeEnabled ? "translate-x-6 bg-black" : "translate-x-0 bg-white"}`} />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setClaudeUIEnabled(!claudeUIEnabled)}
                  className={`claude-ui-toggle no-accent-border mt-3 flex w-full items-center justify-between rounded-[1.45rem] p-4 text-left ${
                    darkMode ? "bg-[#141414] text-white" : "bg-white text-black"
                  }`}
                >
                  <div>
                    <div className="font-semibold">Claude version</div>
                    <div className={`mt-1 text-sm ${darkMode ? "text-white/52" : "text-black/50"}`}>
                      {language === "it" ? "Nuovo design, più pulito e moderno" : "A cleaner, modern redesign of the app"}
                    </div>
                  </div>
                  <span className={`no-accent-border flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition ${
                    claudeUIEnabled ? "bg-[#2BD36B]" : "bg-black/14"
                  }`}>
                    <span className={`no-accent-border h-6 w-6 rounded-full shadow-sm transition ${claudeUIEnabled ? "translate-x-6 bg-black" : "translate-x-0 bg-white"}`} />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setClaudeStackEnabled(!claudeStackEnabled)}
                  className={`claude-ui-toggle no-accent-border mt-3 flex w-full items-center justify-between rounded-[1.45rem] p-4 text-left ${
                    darkMode ? "bg-[#141414] text-white" : "bg-white text-black"
                  }`}
                >
                  <div>
                    <div className="font-semibold">Claude TikTok</div>
                    <div className={`mt-1 text-sm ${darkMode ? "text-white/52" : "text-black/50"}`}>
                      {language === "it" ? "Versione Claude con i pulsanti in colonna" : "Claude version with stacked side buttons"}
                    </div>
                  </div>
                  <span className={`no-accent-border flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition ${
                    claudeStackEnabled ? "bg-[#2BD36B]" : "bg-black/14"
                  }`}>
                    <span className={`no-accent-border h-6 w-6 rounded-full shadow-sm transition ${claudeStackEnabled ? "translate-x-6 bg-black" : "translate-x-0 bg-white"}`} />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setProfileV2Enabled(!profileV2Setting)}
                  className={`claude-ui-toggle no-accent-border mt-3 flex w-full items-center justify-between rounded-[1.45rem] p-4 text-left ${
                    darkMode ? "bg-[#141414] text-white" : "bg-white text-black"
                  }`}
                >
                  <div>
                    <div className="font-semibold">{language === "it" ? "Profilo nuovo" : "New profile"}</div>
                    <div className={`mt-1 text-sm ${darkMode ? "text-white/52" : "text-black/50"}`}>
                      {language === "it" ? "Il profilo ripensato da zero, attorno al tuo gusto" : "The profile rethought from scratch, around your taste"}
                    </div>
                  </div>
                  <span className={`no-accent-border flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition ${
                    profileV2Setting ? "bg-[#2BD36B]" : "bg-black/14"
                  }`}>
                    <span className={`no-accent-border h-6 w-6 rounded-full shadow-sm transition ${profileV2Setting ? "translate-x-6 bg-black" : "translate-x-0 bg-white"}`} />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setProfileV3Enabled(!profileV3Setting)}
                  className={`claude-ui-toggle no-accent-border mt-3 flex w-full items-center justify-between rounded-[1.45rem] p-4 text-left ${
                    darkMode ? "bg-[#141414] text-white" : "bg-white text-black"
                  }`}
                >
                  <div>
                    <div className="font-semibold">{language === "it" ? "Profilo v3" : "Profile v3"}</div>
                    <div className={`mt-1 text-sm ${darkMode ? "text-white/52" : "text-black/50"}`}>
                      {language === "it" ? "Il profilo classico, stesse liste, con un look tutto nuovo" : "The classic profile, same lists, with a whole new look"}
                    </div>
                  </div>
                  <span className={`no-accent-border flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition ${
                    profileV3Setting ? "bg-[#2BD36B]" : "bg-black/14"
                  }`}>
                    <span className={`no-accent-border h-6 w-6 rounded-full shadow-sm transition ${profileV3Setting ? "translate-x-6 bg-black" : "translate-x-0 bg-white"}`} />
                  </span>
                </button>
              </section>

              <section className="mb-5">
                <div className={`mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.18em] ${
                  darkMode ? "text-white/45" : "text-black/40"
                }`}>
                  {t("Representative tags")}
                </div>
                <div className={`no-accent-border rounded-[1.45rem] p-4 ${darkMode ? "bg-[#141414]" : "bg-white"}`}>
                  <div className={`text-sm leading-5 ${darkMode ? "text-white/58" : "text-black/54"}`}>
                    {t("Choose up to 3 tags for your profile. Leave empty to use your most common dish tags.")}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {TAG_OPTIONS.map((tag) => {
                      const active = representativeTagsDraft.includes(tag);
                      const disabled = !active && representativeTagsDraft.length >= PROFILE_REPRESENTATIVE_TAG_LIMIT;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleRepresentativeTag(tag)}
                          disabled={disabled}
                          className={`rounded-full border px-3 py-2 text-xs font-bold transition ${
                            darkMode ? getDarkTagChipClass(tag, active) : getTagChipClass(tag, active)
                          } ${disabled ? "opacity-35" : ""}`}
                        >
                          {t(tag)}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setRepresentativeTagsDraft([])}
                    className={`mt-3 text-sm font-semibold ${darkMode ? "text-white/62" : "text-black/54"}`}
                  >
                    {t("Use automatic tags")}
                  </button>
                  <button
                    type="button"
                    onClick={saveRepresentativeTags}
                    disabled={representativeTagsSaving}
                    className={`mt-3 w-full rounded-full px-4 py-3 text-sm font-bold transition ${
                      darkMode ? "bg-[#2BD36B] text-black" : "bg-[#111111] text-white"
                    } ${representativeTagsSaving ? "opacity-60" : ""}`}
                  >
                    {representativeTagsSaving ? t("Saving...") : t("Save tags")}
                  </button>
                </div>
              </section>

              <section className="mb-5">
                <div className={`mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.18em] ${
                  darkMode ? "text-white/45" : "text-black/40"
                }`}>
                  Admin
                </div>
                <div className={`no-accent-border rounded-[1.45rem] p-4 ${darkMode ? "bg-[#141414]" : "bg-white"}`}>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${darkMode ? "bg-white/8 text-white" : "bg-black/6 text-black"}`}>
                        <Lock size={17} />
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold">Admin Dashboard</div>
                      <div className={`mt-1 text-sm ${darkMode ? "text-white/52" : "text-black/50"}`}>
                          Analytics e gestione leaderboard.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLeaderboardAdminOpen(true)}
                      className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${
                        darkMode ? "bg-white text-black" : "bg-black text-white"
                      }`}
                    >
                      {t("Open")}
                    </button>
                  </div>
                </div>
              </section>

              <section>
                <div className={`mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.18em] ${
                  darkMode ? "text-white/45" : "text-black/40"
                }`}>
                  {t("Account")}
                </div>
                <div className={`no-accent-border overflow-hidden rounded-[1.45rem] ${darkMode ? "bg-[#141414]" : "bg-white"}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOptionsOpen(false);
                      handleLogout();
                    }}
                    className="no-accent-border flex w-full items-center justify-between px-4 py-4 text-left font-semibold"
                  >
                    {t("Log Out")}
                  </button>
                  <div className={darkMode ? "h-px bg-white/8" : "h-px bg-black/8"} />
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOptionsOpen(false);
                      setDeletePassword("");
                      setDeleteAccountError("");
                      setDeleteAccountModal(true);
                    }}
                    className="no-accent-border flex w-full items-center justify-between px-4 py-4 text-left font-semibold text-[#E64646]"
                  >
                    {t("Delete Account")}
                  </button>
                </div>
              </section>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Leaderboard Manager */}
      <AnimatePresence>
        {leaderboardAdminOpen && (
          <motion.div
            className={`fixed inset-0 z-[110] flex flex-col ${darkMode ? "bg-[#050505] text-white" : "bg-[#F8F6F0] text-black"}`}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 420, damping: 38 }}
          >
            <div className="app-top-nav flex items-center justify-between px-5 pb-3">
              <button
                type="button"
                onClick={() => setLeaderboardAdminOpen(false)}
                className={`no-accent-border flex h-11 w-11 items-center justify-center rounded-full ${darkMode ? "bg-white/8 text-white" : "bg-white text-black"}`}
                aria-label="Close leaderboard manager"
              >
                <X size={19} />
              </button>
              <h2 className="text-[1.25rem] font-bold leading-none">Admin Dashboard</h2>
              <div className="h-11 w-11" />
            </div>

            <div className="bottom-nav-spacer flex-1 overflow-y-auto px-5 pb-8 pt-2">
              <input
                type="password"
                value={leaderboardAdminPassword}
                onChange={(event) => setLeaderboardAdminPassword(event.target.value)}
                placeholder={t("Admin password")}
                className={`mb-4 w-full rounded-[1.1rem] border px-4 py-3 text-[16px] outline-none ${
                  darkMode ? "border-white/10 bg-[#111111] text-white placeholder:text-white/35" : "border-black/10 bg-white text-black placeholder:text-black/35"
                }`}
              />

              {leaderboardAdminPassword === "cravy1723" ? (
                <div className="space-y-4">
                  <section className={`rounded-[1.35rem] border p-4 ${darkMode ? "border-white/10 bg-[#111111]" : "border-black/10 bg-white"}`}>
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[1rem] font-black">Analytics</div>
                        <div className={`mt-1 text-xs ${darkMode ? "text-white/45" : "text-black/45"}`}>
                          Utenti ordinati per ultimo accesso
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={loadAdminAnalytics}
                        className={`rounded-full border px-3 py-1.5 text-xs font-black ${darkMode ? "border-white/12 text-white" : "border-black/12 text-black"}`}
                      >
                        {adminAnalyticsLoading ? t("Loading...") : t("Refresh")}
                      </button>
                    </div>
                    <div className="grid gap-3 md:grid-cols-[0.95fr_1.05fr]">
                      <div className="max-h-80 space-y-2 overflow-y-auto pr-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        {adminAnalyticsUsers.length ? adminAnalyticsUsers.map((adminUser) => {
                          const active = adminSelectedUser?.id === adminUser.id;
                          return (
                            <button
                              key={adminUser.id}
                              type="button"
                              onClick={() => setAdminSelectedUserId(adminUser.id)}
                              className={`flex w-full items-center gap-3 rounded-[1rem] border p-3 text-left ${
                                active
                                  ? "border-[#2BD36B] bg-[#102817] text-white"
                                  : darkMode ? "border-white/10 bg-[#080808] text-white" : "border-black/10 bg-[#F5F2EA] text-black"
                              }`}
                            >
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-black/10 text-sm font-black">
                                {adminUser.photoURL ? <img src={adminUser.photoURL} alt="" className="h-full w-full object-cover" /> : (adminUser.displayName || "U").slice(0, 1).toUpperCase()}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-black">{adminUser.displayName || "User"}</span>
                                <span className="mt-0.5 block truncate text-[11px] opacity-58">{formatAdminDate(adminUser)}</span>
                              </span>
                            </button>
                          );
                        }) : (
                          <div className={`rounded-[1rem] border border-dashed p-4 text-sm ${darkMode ? "border-white/10 text-white/45" : "border-black/10 text-black/45"}`}>
                            {adminAnalyticsLoading ? t("Loading...") : "Nessun accesso ancora."}
                          </div>
                        )}
                      </div>
                      <div className={`rounded-[1rem] border p-3 ${darkMode ? "border-white/10 bg-[#080808]" : "border-black/10 bg-[#F5F2EA]"}`}>
                        {adminSelectedUser ? (
                          <>
                            <div className="mb-3">
                              <div className="truncate text-base font-black">{adminSelectedUser.displayName}</div>
                              <div className={`mt-1 truncate text-xs ${darkMode ? "text-white/45" : "text-black/45"}`}>{adminSelectedUser.email || adminSelectedUser.id}</div>
                            </div>
                            <div className="space-y-2">
                              {(adminSelectedUser.sessions || []).map((session) => (
                                <div key={session.id} className={`rounded-[0.9rem] px-3 py-2 text-xs ${darkMode ? "bg-white/7" : "bg-white"}`}>
                                  <div className="font-black">{formatAdminDate(session)}</div>
                                  <div className={`mt-1 ${darkMode ? "text-white/48" : "text-black/48"}`}>
                                    Durata: {formatAdminDuration(session.durationMs)} · Ultimo ping: {formatAdminDate({ lastSeenAtMs: session.lastSeenAtMs, lastSeenAt: session.lastSeenAt })}
                                  </div>
                                  {session.path ? <div className={`mt-1 truncate ${darkMode ? "text-white/36" : "text-black/36"}`}>{session.path}</div> : null}
                                </div>
                              ))}
                              {!adminSelectedUser.sessions?.length ? (
                                <div className={`text-sm ${darkMode ? "text-white/45" : "text-black/45"}`}>Nessuna sessione registrata.</div>
                              ) : null}
                            </div>
                          </>
                        ) : (
                          <div className={`text-sm ${darkMode ? "text-white/45" : "text-black/45"}`}>Seleziona un utente.</div>
                        )}
                      </div>
                    </div>
                  </section>
                  <section className={`rounded-[1.35rem] border p-4 ${darkMode ? "border-white/10 bg-[#111111]" : "border-black/10 bg-white"}`}>
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div className="text-[1rem] font-black">{t("Edit existing questions")}</div>
                      <button
                        type="button"
                        onClick={loadLeaderboardAdminQuestions}
                        className={`rounded-full border px-3 py-1.5 text-xs font-black ${darkMode ? "border-white/12 text-white" : "border-black/12 text-black"}`}
                      >
                        {t("Refresh")}
                      </button>
                    </div>
                    {leaderboardAdminQuestions.length ? (
                      <div className="max-h-72 space-y-2 overflow-y-auto pr-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        {leaderboardAdminQuestions.map((question) => {
                          const active = leaderboardQuestionEditingId === question.id;
                          return (
                            <div
                              key={question.id}
                              className={`rounded-[1rem] border p-3 ${active ? "border-[#E64646] bg-[#2A1414] text-white" : darkMode ? "border-white/10 bg-[#080808] text-white" : "border-black/10 bg-[#F5F2EA] text-black"}`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setLeaderboardQuestionEditingId(question.id);
                                  setLeaderboardQuestionTitle(question.title || "");
                                  setLeaderboardQuestionLabel(question.label || "IN TREND");
                                  setLeaderboardQuestionAccent(question.accent || "red");
                                  setLeaderboardQuestionDishMode(question.dishMode === "home" ? "home" : "restaurant");
                                }}
                                className="w-full text-left"
                              >
                                <div className="truncate text-sm font-black">{question.title}</div>
                                <div className="mt-1 text-xs opacity-60">{t(question.dishMode === "home" ? "Eat in" : "Eat out")} · {active ? t("Editing") : t("Tap to edit")}</div>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteLeaderboardQuestion(question.id)}
                                className="mt-2 inline-flex items-center gap-1 rounded-full border border-[#E64646]/60 px-3 py-1.5 text-xs font-black text-[#E64646]"
                              >
                                <Trash2 size={13} />
                                {t("Delete")}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className={`text-sm ${darkMode ? "text-white/45" : "text-black/45"}`}>{t("No questions yet")}</div>
                    )}
                  </section>

                  <section className={`rounded-[1.35rem] border p-4 ${darkMode ? "border-white/10 bg-[#111111]" : "border-black/10 bg-white"}`}>
                    <div className="mb-3 text-[1rem] font-black">{leaderboardQuestionEditingId ? t("Update question") : t("Create new question")}</div>
                    <div className="space-y-3">
                      <input
                        type="text"
                        value={leaderboardQuestionTitle}
                        onChange={(event) => setLeaderboardQuestionTitle(event.target.value)}
                        placeholder={t("Question")}
                        className={`w-full rounded-[1rem] border px-4 py-3 text-[16px] outline-none ${
                          darkMode ? "border-white/10 bg-[#080808] text-white placeholder:text-white/35" : "border-black/10 bg-[#F5F2EA] text-black placeholder:text-black/35"
                        }`}
                      />
                      <div className="grid grid-cols-[1fr_auto] gap-2">
                        <input
                          type="text"
                          value={leaderboardQuestionLabel}
                          onChange={(event) => setLeaderboardQuestionLabel(event.target.value)}
                          placeholder={t("Label")}
                          className={`min-w-0 rounded-[1rem] border px-4 py-3 text-[16px] outline-none ${
                            darkMode ? "border-white/10 bg-[#080808] text-white placeholder:text-white/35" : "border-black/10 bg-[#F5F2EA] text-black placeholder:text-black/35"
                          }`}
                        />
                        <select
                          value={leaderboardQuestionAccent}
                          onChange={(event) => setLeaderboardQuestionAccent(event.target.value)}
                          className={`rounded-[1rem] border px-3 py-3 text-[16px] outline-none ${darkMode ? "border-white/10 bg-[#080808] text-white" : "border-black/10 bg-[#F5F2EA] text-black"}`}
                        >
                          <option value="red">Red</option>
                          <option value="orange">Orange</option>
                          <option value="yellow">Yellow</option>
                          <option value="blue">Blue</option>
                          <option value="pink">Pink</option>
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { id: "restaurant", label: t("Eat out"), color: "#E64646" },
                          { id: "home", label: t("Eat in"), color: "#E4B43F" },
                        ].map((item) => {
                          const active = leaderboardQuestionDishMode === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setLeaderboardQuestionDishMode(item.id)}
                              className={`rounded-[1rem] border px-4 py-3 text-sm font-black transition ${darkMode ? "bg-[#080808] text-white" : "bg-[#F5F2EA] text-black"}`}
                              style={{
                                borderColor: active ? item.color : darkMode ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.12)",
                                boxShadow: active ? `0 0 0 1px ${item.color}` : "none",
                                color: active ? item.color : undefined,
                              }}
                            >
                              {item.label}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={handleCreateLeaderboardQuestion}
                        disabled={leaderboardQuestionSaving}
                        className={`w-full rounded-full px-4 py-3 text-sm font-black transition ${darkMode ? "bg-[#E64646] text-white" : "bg-[#E64646] text-white"} ${leaderboardQuestionSaving ? "opacity-60" : ""}`}
                      >
                        {leaderboardQuestionSaving ? t("Publishing...") : t(leaderboardQuestionEditingId ? "Update question" : "Publish question")}
                      </button>
                      {leaderboardQuestionEditingId ? (
                        <button
                          type="button"
                          onClick={() => {
                            setLeaderboardQuestionEditingId("");
                            setLeaderboardQuestionTitle("");
                            setLeaderboardQuestionLabel("IN TREND");
                            setLeaderboardQuestionAccent("red");
                            setLeaderboardQuestionDishMode("restaurant");
                          }}
                          className={`w-full rounded-full border px-4 py-3 text-sm font-black ${darkMode ? "border-white/12 bg-[#080808] text-white" : "border-black/12 bg-[#F5F2EA] text-black"}`}
                        >
                          {t("Create new question")}
                        </button>
                      ) : null}
                    </div>
                  </section>
                </div>
              ) : (
                <div className={`rounded-[1.35rem] border p-4 text-sm ${darkMode ? "border-white/10 bg-[#111111] text-white/55" : "border-black/10 bg-white text-black/55"}`}>
                  {t("Enter the admin password to manage leaderboard questions.")}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit Profile Modal */}
      <AnimatePresence>
        {editProfileModal && (
          <motion.div
            className={`cv-edit-profile fixed inset-0 z-[96] flex flex-col overflow-hidden ${
              darkMode ? "bg-[#050505] text-white" : "bg-[#F8F6F0] text-black"
            }`}
            onClick={() => {
              setEditProfileModal(false);
              setRemovePhoto(false);
            }}
          >
            <motion.div
              className="flex h-full w-full flex-col overflow-hidden"
              initial={{ y: 26, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 26, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="app-top-nav flex items-center justify-between px-5 pb-3">
                <button
                  type="button"
                  onClick={() => {
                    setEditProfileModal(false);
                    setRemovePhoto(false);
                  }}
                  className={`no-accent-border flex h-11 w-11 items-center justify-center rounded-full ${
                    darkMode ? "bg-white/8 text-white" : "bg-white text-black"
                  } shadow-[0_10px_28px_rgba(0,0,0,0.12)]`}
                  aria-label="Close"
                >
                  <X size={19} />
                </button>
                <h2 className="text-[1.35rem] font-semibold leading-none">{t("Edit profile")}</h2>
                <div className="h-11 w-11" />
              </div>

              <div className="bottom-nav-spacer flex-1 overflow-y-auto px-5 pb-8 pt-2">
              <div className="mb-6 flex items-start justify-between gap-4">
                <div>
                <div className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] ${
                  darkMode ? "bg-white/8 text-white/55" : "bg-black/6 text-black/45"
                }`}>
                  Profile
                </div>
                <h2 className="mt-3 text-[2rem] leading-none font-semibold">{t("Edit profile")}</h2>
                <p className={`mt-3 text-sm ${darkMode ? "text-white/58" : "text-black/58"}`}>{t("Update your name, photo and bio.")}</p>
                </div>
              </div>

              <div className="space-y-5">
                <div>
                  <label className={`mb-2 block text-sm font-medium ${darkMode ? "text-white/72" : "text-black/72"}`}>{t("Display name")}</label>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className={`w-full rounded-full border px-4 py-3 focus:outline-none focus:ring-2 ${
                      darkMode ? "border-white/10 bg-[#141414] text-white focus:ring-white/10" : "border-black/10 bg-white px-4 py-3 text-black focus:ring-black/10"
                    }`}
                  />
                </div>

                <div className={`no-accent-border rounded-[1.6rem] p-4 ${darkMode ? "bg-[#141414]" : "bg-white"}`}>
                  <div className="mb-3 flex items-center justify-between">
                    <label className={`text-sm font-medium ${darkMode ? "text-white/72" : "text-black/72"}`}>{t("Profile picture")}</label>
                    {newPhotoPreview ? (
                      <button
                        type="button"
                        onClick={() => {
                          setNewPhotoFile(null);
                          setNewPhotoPreview("");
                          setRemovePhoto(true);
                        }}
                        className={`text-sm font-medium ${darkMode ? "text-white/58 hover:text-white" : "text-black/55 hover:text-black"}`}
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-4">
                    <div className={`h-24 w-24 overflow-hidden rounded-full flex items-center justify-center text-2xl font-bold ${darkMode ? "bg-white/8" : "bg-black/5"}`}>
                      {newPhotoPreview ? (
                        <img
                          src={newPhotoPreview}
                          alt="Profile preview"
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        newName?.[0] || user?.displayName?.[0] || "U"
                      )}
                    </div>
                    <label className={`no-accent-border inline-flex cursor-pointer items-center rounded-full px-4 py-2 text-sm font-semibold shadow-[0_10px_22px_rgba(0,0,0,0.08)] ${
                      darkMode ? "bg-white text-black" : "bg-black text-white"
                    }`}>
                      {t("Change photo")}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0] || null;
                          setNewPhotoFile(file);
                          if (file) {
                            setNewPhotoPreview(URL.createObjectURL(file));
                            setRemovePhoto(false);
                          }
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div>
                  <label className={`mb-2 block text-sm font-medium ${darkMode ? "text-white/72" : "text-black/72"}`}>Bio</label>
                  <textarea
                    value={newBio}
                    onChange={(e) => setNewBio(e.target.value)}
                    rows={4}
                    placeholder="Add a short bio"
                    className={`w-full resize-none rounded-[1.5rem] border px-4 py-3 focus:outline-none focus:ring-2 ${
                      darkMode ? "border-white/10 bg-[#141414] text-white focus:ring-white/10" : "border-black/10 bg-white px-4 py-3 text-black focus:ring-black/10"
                    }`}
                  />
                </div>
              </div>

              <div className="mt-6 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setEditProfileModal(false);
                    setRemovePhoto(false);
                  }}
                  className={`no-accent-border rounded-full px-5 py-3 font-medium ${
                    darkMode ? "bg-white/8 text-white/72" : "bg-white text-black/72"
                  }`}
                >
                  Cancel
                </button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={handleEditProfile}
                  disabled={savingProfile}
                  className={`no-accent-border rounded-full px-6 py-3 font-semibold shadow-[0_14px_30px_rgba(0,0,0,0.12)] ${
                    savingProfile ? "bg-white/10 text-white/40" : "bg-[#FFC247] text-black"
                  }`}
                >
                  {savingProfile ? "Saving..." : t("Save profile")}
                </motion.button>
              </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {deleteAccountModal && (
          <motion.div
            className="fixed inset-0 z-[85] bg-black/50 flex items-center justify-center p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (deletingAccount) return;
              setDeleteAccountModal(false);
              setDeletePassword("");
              setDeleteAccountError("");
            }}
          >
            <motion.div
              className="w-full max-w-md rounded-[2rem] border border-black/10 bg-white p-5 shadow-[0_30px_80px_rgba(0,0,0,0.22)]"
              initial={{ y: 18, scale: 0.98 }}
              animate={{ y: 0, scale: 1 }}
              exit={{ y: 18, scale: 0.98 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="inline-flex items-center rounded-full bg-red-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-red-600">
                    Permanent
                  </div>
                  <h2 className="mt-3 text-[1.9rem] leading-none font-semibold text-black">Delete account</h2>
                  <p className="mt-3 text-sm leading-6 text-black/62">
                    This permanently deletes your profile, uploaded dishes, saved lists, stories, comments and direct messages.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (deletingAccount) return;
                    setDeleteAccountModal(false);
                    setDeletePassword("");
                    setDeleteAccountError("");
                  }}
                  className="h-10 w-10 shrink-0 rounded-2xl border border-black/10 bg-black/[0.03] text-black/60"
                  aria-label="Close"
                >
                  ×
                </button>
              </div>

              {user?.providerData?.some((provider) => provider.providerId === "password") ? (
                <div className="mt-5">
                  <label className="mb-2 block text-sm font-medium text-black/68">Confirm your password</label>
                  <input
                    type="password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    className="w-full rounded-full border border-black/10 bg-black/[0.03] px-4 py-3 text-black focus:outline-none focus:ring-2 focus:ring-red-200"
                    placeholder="Password"
                  />
                </div>
              ) : (
                <p className="mt-5 rounded-[1.25rem] bg-black/[0.04] px-4 py-3 text-sm text-black/62">
                  You may be asked to confirm your sign-in before deletion.
                </p>
              )}

              {deleteAccountError ? (
                <p className="mt-4 rounded-[1rem] bg-red-50 px-4 py-3 text-sm text-red-600">{deleteAccountError}</p>
              ) : null}

              <div className="mt-6 flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (deletingAccount) return;
                    setDeleteAccountModal(false);
                    setDeletePassword("");
                    setDeleteAccountError("");
                  }}
                  className="flex-1 rounded-full border border-black/12 bg-white px-4 py-3 font-semibold text-black/70"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeleteAccount}
                  disabled={deletingAccount}
                  className="flex-1 rounded-full border border-red-600 bg-red-600 px-4 py-3 font-semibold text-white shadow-[0_16px_32px_rgba(220,38,38,0.22)] disabled:opacity-55"
                >
                  {deletingAccount ? "Deleting..." : "Delete forever"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {connectionsOpen && (
          <motion.div
            className="fixed inset-0 bg-black/45 backdrop-blur-sm flex items-center justify-center z-50 p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              className="cv-sheet bg-white rounded-3xl w-full max-w-md max-h-[85vh] overflow-y-auto p-5"
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xl font-semibold">{connectionsTitle}</h3>
                <button onClick={() => setConnectionsOpen(false)} className="text-sm text-black/60">
                  Close
                </button>
              </div>
              {connectionsLoading ? (
                <div className="text-black/60">Loading...</div>
              ) : connectionsUsers.length === 0 ? (
                <div className="bg-[#f0f0ea] rounded-xl h-24 flex items-center justify-center text-gray-500">
                  No users.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  {connectionsUsers.map((u) => (
                    <Link
                      key={u.id}
                      href={u.id === user.uid ? "/profile" : `/profile/${encodeURIComponent(u.id)}`}
                      onClick={() => setConnectionsOpen(false)}
                      className="bg-white rounded-2xl p-4 shadow-md border border-black/5 flex items-center gap-3"
                    >
                      <div className="w-11 h-11 rounded-full bg-black/10 flex items-center justify-center text-lg font-bold">
                        {u.photoURL ? (
                          <img
                            src={u.photoURL}
                            alt="Profile"
                            loading="lazy"
                            decoding="async"
                            className="w-11 h-11 rounded-full object-cover"
                          />
                        ) : (
                          u.displayName?.[0] || "U"
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-base font-semibold truncate">{u.displayName || "User"}</div>
                        <div className="text-xs text-black/60">
                          {u.followers?.length || 0} followers
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <SaversModal
        open={saversOpen}
        onClose={() => setSaversOpen(false)}
        loading={saversLoading}
        users={saversUsers}
        currentUserId={user?.uid}
      />
      <AnimatePresence>
        {dishlistsOpen && (
          <motion.div
            className="fixed inset-0 z-[88] overflow-y-auto"
            style={{
              background: darkMode ? "#050505" : "#FFF8EF",
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setDishlistsOpen(false)}
          >
            <motion.div
              className={`min-h-screen w-full px-4 pb-28 pt-24 ${darkMode ? "text-white" : "text-black"}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => {
                  setDishlistsOpen(false);
                  setDishlistsEditMode(false);
                }}
                className={`fixed right-5 top-[calc(env(safe-area-inset-top,0px)+2.9rem)] z-[89] flex h-11 w-11 items-center justify-center rounded-full border shadow-[0_10px_24px_rgba(0,0,0,0.08)] ${
                  darkMode ? "border-white/12 bg-[#202020] text-white" : "border-black/10 bg-white/92 text-black"
                }`}
                aria-label="Close dishlists"
              >
                <X size={18} />
              </button>
              <div className="mx-auto w-full max-w-3xl">
              <div className="mb-6 flex items-center justify-between">
                <div>
                  <div className={`text-[11px] font-semibold uppercase tracking-[0.18em] ${darkMode ? "text-white/38" : "text-black/38"}`}>
                    {t("Dishlists")}
                  </div>
                  <h3 className={`mt-2 text-[1.9rem] leading-none font-bold ${darkMode ? "text-white" : "text-black"}`}>{t("Your DishLists")}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDishlistsEditMode((prev) => !prev)}
                  className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ${
                    dishlistsEditMode
                      ? "border border-[#D56A6A] bg-[#FFF1F1] text-[#B34747]"
                      : darkMode
                        ? "border border-white/12 bg-[#202020] text-white/70"
                        : "border border-black/10 bg-white text-black/70"
                  }`}
                >
                  <Pencil size={14} />
                  {dishlistsEditMode ? t("Done") : t("Edit")}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {allDishlists.map((dishlist) => {
                  const preview = getDishlistPreviewDishes(dishlist);
                  return (
                    <div key={dishlist.id} className={`rounded-[1.5rem] border p-3 text-left shadow-[0_12px_28px_rgba(0,0,0,0.06)] ${dishlist.type === "tag_system" ? `border-2 ${getTagDishlistCardClass(dishlist, darkMode)}` : darkMode ? "border-white/10 bg-[#151515]" : "border-black/10 bg-white"}`}>
                      <div className="mb-2 flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            selectDishlist(dishlist.id);
                            setDishlistsOpen(false);
                            setDishlistsEditMode(false);
                          }}
                          className="no-accent-border min-w-0 flex-1 bg-transparent text-left"
                        >
                          <div className={`truncate pr-1 text-[1rem] font-bold ${darkMode ? "text-white" : "text-black"}`}>{getDishlistDisplayName(dishlist, t)}</div>
                        </button>
                        {dishlistsEditMode && dishlist.type === "custom" ? (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(event) => {
                                event.preventDefault();
                                event.stopPropagation();
                                openDishlistEditModal(dishlist);
                              }}
                              className="flex h-8 w-8 items-center justify-center rounded-full border border-[#111111] bg-white text-black shadow-[0_10px_20px_rgba(0,0,0,0.12)]"
                              aria-label={`Rename ${dishlist.name}`}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.preventDefault();
                                event.stopPropagation();
                                setDishlistDeleteTarget(dishlist);
                              }}
                              className="flex h-8 w-8 items-center justify-center rounded-full border border-[#D56A6A] bg-[#D56A6A] text-white shadow-[0_10px_20px_rgba(213,106,106,0.24)]"
                              aria-label={`Delete ${dishlist.name}`}
                            >
                              <Minus size={15} />
                            </button>
                          </div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          selectDishlist(dishlist.id);
                          setDishlistsOpen(false);
                          setDishlistsEditMode(false);
                        }}
                        className={`block w-full ${dishlist.type === "tag_system" ? "aspect-square" : ""}`}
                      >
                        {dishlist.type === "tag_system" ? (
                          <TagDishlistPreview dishlist={dishlist} darkMode={darkMode} t={t} />
                        ) : (
                          <DishlistPreviewGrid dishlist={dishlist} preview={preview} darkMode={darkMode} t={t} />
                        )}
                      </button>
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={handleOpenCreateDishlist}
                  className={`min-h-[11.4rem] rounded-[1.5rem] border-2 border-dashed border-[#2BD36B]/55 p-3 text-left ${
                    darkMode ? "bg-[#102817]" : "bg-[#F3FFF7]"
                  }`}
                >
                  <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-[#176A37]">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#2BD36B] text-white">
                      <Plus size={22} />
                    </div>
                    <div className="text-sm font-semibold">{t("Create dishlist")}</div>
                  </div>
                </button>
              </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {createDishlistOpen && claudeUIEnabled && createDishlistStep === 0 ? (
          <motion.div
            key="cv-create-name"
            className="fixed inset-0 z-[95] flex items-end justify-center"
            style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", padding: "0 8px calc(env(safe-area-inset-bottom,0px) + 8px)" }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (!creatingDishlist) setCreateDishlistOpen(false);
            }}
          >
            <motion.div
              className="no-accent-border relative w-full max-w-md overflow-hidden"
              style={{ borderRadius: 30, background: "#0d0d10", border: "1px solid rgba(255,255,255,0.12)", boxShadow: "0 40px 90px rgba(0,0,0,0.7)", color: "#f5f5f7", padding: "10px 18px 18px" }}
              initial={{ y: 50, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 32 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div style={{ position: "absolute", inset: "0 0 auto 0", height: 170, pointerEvents: "none", background: "radial-gradient(90% 100% at 12% 0%, rgba(43,211,107,0.25), transparent 70%)" }} />
              <div style={{ position: "relative" }}>
                <div style={{ width: 40, height: 5, borderRadius: 999, background: "rgba(255,255,255,0.2)", margin: "0 auto 14px" }} />
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: "#2bd36b" }}>{t("New Dishlist")}</div>
                    <div style={{ marginTop: 2, fontSize: 28, fontWeight: 800, letterSpacing: "-0.045em" }}>{t("Name it")}</div>
                  </div>
                  <button type="button" onClick={() => setCreateDishlistOpen(false)} aria-label={t("Close")} className="no-accent-border" style={{ width: 40, height: 40, borderRadius: 999, display: "grid", placeItems: "center", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7" }}>
                    <X size={18} />
                  </button>
                </div>
                <input
                  type="text"
                  value={newDishlistName}
                  onChange={(event) => setNewDishlistName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && newDishlistName.trim()) setCreateDishlistStep(1);
                  }}
                  placeholder={t("Dishlist name")}
                  className="profile-search-input no-accent-border"
                  style={{ marginTop: 18, width: "100%", height: 62, borderRadius: 20, background: "#16161a", border: "1.5px solid rgba(43,211,107,0.45)", color: "#f5f5f7", fontSize: 22, fontWeight: 750, letterSpacing: "-0.02em", padding: "0 18px", outline: "none" }}
                />
                {popularDishlistNames.length ? (
                  <>
                    <div style={{ marginTop: 18, marginBottom: 10, fontSize: 13, fontWeight: 700, color: "rgba(245,245,247,0.55)" }}>{t("Popular names")}</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {popularDishlistNames.map((name, index) => {
                        const colors = ["#ffb020", "#e64646", "#3fb5ff", "#b779ff", "#2bd36b"];
                        const color = colors[index % colors.length];
                        const active = newDishlistName.trim() === name;
                        return (
                          <button
                            key={name}
                            type="button"
                            onClick={() => setNewDishlistName(name)}
                            className="no-accent-border"
                            style={{ height: 38, padding: "0 14px", borderRadius: 999, fontSize: 14, fontWeight: 700, background: active ? color : `${color}1f`, color: active ? "#0a0a0b" : color, border: `1.5px solid ${color}88` }}
                          >
                            {name}
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    if (!newDishlistName.trim()) return;
                    setCreateDishlistStep(1);
                  }}
                  disabled={!newDishlistName.trim()}
                  className="no-accent-border"
                  style={{ marginTop: 22, width: "100%", height: 54, borderRadius: 18, border: 0, background: "#2bd36b", color: "#04140a", fontSize: 16, fontWeight: 800, boxShadow: "0 12px 30px rgba(43,211,107,0.33)", opacity: newDishlistName.trim() ? 1 : 0.45 }}
                >
                  {t("Next")} · {t("Add dishes")}
                </button>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
        {createDishlistOpen && !claudeUIEnabled && (
          <motion.div
            className="fixed inset-0 z-[89] bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (creatingDishlist) return;
              setCreateDishlistOpen(false);
            }}
          >
            <motion.div
              className={`cv-flow-sheet w-full max-w-md rounded-[2rem] border p-4 shadow-[0_30px_80px_rgba(0,0,0,0.18)] ${
                darkMode ? "border-white/12 bg-[#111111] text-white" : "border-black/10 bg-white text-black"
              }`}
              initial={{ y: 18, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 12, opacity: 0 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <div className={`text-[11px] font-semibold uppercase tracking-[0.18em] ${darkMode ? "text-white/42" : "text-black/38"}`}>
                    {t("New Dishlist")}
                  </div>
                  <h3 className={`mt-2 text-[1.7rem] leading-none font-semibold ${darkMode ? "text-white" : "text-black"}`}>
                    {createDishlistStep === 0 ? t("Name it") : t("Add dishes")}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setCreateDishlistOpen(false)}
                  className={`text-sm ${darkMode ? "text-white/62" : "text-black/55"}`}
                >
                  {t("Close")}
                </button>
              </div>

              {createDishlistStep === 0 ? (
                <>
                  <input
                    type="text"
                    value={newDishlistName}
                    onChange={(event) => setNewDishlistName(event.target.value)}
                    placeholder={t("Dishlist name")}
                    className={`w-full rounded-full border px-4 py-3 focus:outline-none focus:ring-2 ${
                      darkMode ? "border-white/12 bg-[#1B1B1B] text-white placeholder:text-white/35 focus:ring-white/10" : "border-black/10 bg-[#F7F4ED] text-black focus:ring-black/10"
                    }`}
                  />
                  {popularDishlistNames.length ? (
                    <div className="mt-4">
                      <div className={`mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] ${darkMode ? "text-white/42" : "text-black/42"}`}>
                        {t("Popular names")}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {popularDishlistNames.map((name, index) => (
                          <button
                            key={name}
                            type="button"
                            onClick={() => setNewDishlistName(name)}
                            className={[
                              "rounded-full border px-3 py-1.5 text-[11px] font-semibold shadow-[0_8px_18px_rgba(0,0,0,0.06)]",
                              darkMode
                                ? [
                                    "border-[#F0A623]/45 bg-[#2A1D08] text-[#FFD986]",
                                    "border-[#E64646]/42 bg-[#2B1010] text-[#FFB7B7]",
                                    "border-[#5FA8F2]/42 bg-[#0D2034] text-[#B9DAFF]",
                                    "border-[#B779FF]/42 bg-[#231333] text-[#E2C9FF]",
                                    "border-[#2BD36B]/42 bg-[#0D2717] text-[#B8F8CC]",
                                  ][index % 5]
                                : [
                                    "border-[#F0A623]/45 bg-[#FFF3C7] text-[#8A5A00]",
                                    "border-[#E64646]/36 bg-[#FFE7E7] text-[#A92F2F]",
                                    "border-[#5FA8F2]/38 bg-[#E8F3FF] text-[#195C9A]",
                                    "border-[#B779FF]/36 bg-[#F4EAFF] text-[#6B2AA0]",
                                    "border-[#2BD36B]/35 bg-[#EAFBF0] text-[#176A37]",
                                  ][index % 5],
                            ].join(" ")}
                          >
                            {name}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <div className="mt-4 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        if (!newDishlistName.trim()) return;
                        setCreateDishlistStep(1);
                      }}
                      className="dish-modal-primary-btn min-h-[3.15rem] rounded-full px-6 text-sm font-bold transition"
                    >
                      {t("Next")}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="max-h-[58vh] overflow-y-auto px-1 pb-1">
                    <div className={`mb-4 flex items-center gap-2 rounded-[1.15rem] border px-3 py-2.5 shadow-[0_8px_20px_rgba(0,0,0,0.04)] ${
                      darkMode ? "border-white/12 bg-[#1B1B1B]" : "border-black/10 bg-white"
                    }`}>
                      <Search size={16} className={`shrink-0 ${darkMode ? "text-white/42" : "text-black/40"}`} />
                      <input
                        type="text"
                        value={createDishSearch}
                        onChange={(e) => setCreateDishSearch(e.target.value)}
                        placeholder={t("Search your dishes")}
                        className={`profile-search-input min-w-0 flex-1 bg-transparent text-base focus:outline-none ${darkMode ? "text-white placeholder:text-white/35" : "text-black placeholder:text-black/35"}`}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {visibleCreateSourceDishlists.map((dishlist) => {
                        const preview = getDishlistPreviewDishes(dishlist);
                        const selected = dishlist.id === createSourceDishlist?.id;
                        return (
                          <button
                            key={`create-${dishlist.id}`}
                            type="button"
                            onClick={() => setCreateSourceDishlistId(dishlist.id)}
                            className={`rounded-[1.35rem] border p-3 text-left shadow-[0_10px_26px_rgba(0,0,0,0.08)] ${dishlist.type === "tag_system" ? `aspect-square border-2 ${getTagDishlistCardClass(dishlist, darkMode)}` : ""} ${
                              selected
                                ? darkMode
                                  ? "border-[#45C47A] bg-[#12351F] text-white"
                                  : "border-[#1FA463] bg-[#F4FFF7] text-black"
                                : darkMode
                                  ? "border-white/12 bg-[#1A1A1A] text-white"
                                  : "border-black/10 bg-white text-black"
                            }`}
                          >
                            <div className={`mb-2 truncate text-sm font-semibold ${darkMode ? "text-white" : "text-black"}`}>{getDishlistDisplayName(dishlist, t)}</div>
                            {dishlist.type === "tag_system" ? (
                              <TagDishlistPreview dishlist={dishlist} darkMode={darkMode} t={t} />
                            ) : (
                              <DishlistPreviewGrid dishlist={dishlist} preview={preview} darkMode={darkMode} t={t} />
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {!createSourceDishlistsExpanded && remainingSourceDishlists.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setCreateSourceDishlistsExpanded(true)}
                        className={`no-accent-border mx-auto mt-4 inline-flex min-h-11 w-full max-w-[15rem] items-center justify-center gap-2 rounded-[1rem] border px-4 text-[13px] font-bold transition active:scale-[0.98] ${
                          darkMode
                            ? "border-white/10 bg-[#151515] text-white/78 shadow-[0_10px_22px_rgba(0,0,0,0.22)]"
                            : "border-black/8 bg-[#F7F4EC] text-black/62 shadow-[0_10px_22px_rgba(54,43,23,0.08)]"
                        }`}
                      >
                        <ChevronDown size={15} strokeWidth={2.3} />
                        {t("Load more")}
                      </button>
                    ) : null}
                    {createSourceDishlist ? (
                      <div className="mt-5">
                        <div className={`mb-2 text-sm font-semibold ${darkMode ? "text-white" : "text-black"}`}>
                          {createDishSearchTerm ? t("Search results") : getDishlistDisplayName(createSourceDishlist, t)}
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          {visibleCreateDishes.map((dish) => {
                            const selected = selectedDishIds.includes(dish.id);
                            return (
                              <button
                                key={`${createSourceDishlist.id}-${dish.id}`}
                                type="button"
                                onClick={() => toggleDishSelection(dish)}
                                className={`overflow-hidden rounded-[1rem] border-2 text-left ${
                                  selected
                                    ? "border-[#45C47A] ring-2 ring-[#1FA463]/45"
                                    : String(dish?.dishMode || "").toLowerCase() === "restaurant"
                                      ? "restaurant-accent-border"
                                      : "default-accent-border"
                                }`}
                                style={selected ? { borderColor: "#45C47A", boxShadow: "0 0 0 3px rgba(31,164,99,0.26)" } : undefined}
                              >
                                {hasDishMedia(dish) ? (
                                  <img
                                    src={getDishImageUrl(dish, "thumb")}
                                    alt={dish.name}
                                    className="h-28 w-full object-cover"
                                    loading="lazy"
                                    fetchPriority="low"
                                    decoding="async"
                                    onError={(event) => {
                                      event.currentTarget.src = DEFAULT_DISH_IMAGE;
                                    }}
                                  />
                                ) : (
                                  <div className="h-28 w-full">
                                    <MiniNoPhotoDishPreview dish={dish} darkMode={darkMode} />
                                  </div>
                                )}
                                <div className={`px-2 py-1.5 text-[11px] font-semibold truncate ${darkMode || !hasDishMedia(dish) ? "bg-[#151515] text-white" : "text-black"}`}>
                                  {dish.name || t("Untitled dish")}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                        {visibleCreateDishes.length === 0 ? (
                          <div className="mt-2 rounded-[1rem] border border-dashed border-black/10 bg-white/70 px-4 py-5 text-center text-sm text-black/50">
                            {t("No matching dishes.")}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setCreateDishlistStep(0)}
                      className="rounded-full border border-black/12 px-4 py-3 text-sm font-medium text-black/72"
                      disabled={creatingDishlist}
                    >
                      {t("Back")}
                    </button>
                    <button
                      type="button"
                      onClick={handleCreateDishlist}
                      disabled={creatingDishlist}
                      className="dish-modal-primary-btn min-h-[3.15rem] rounded-full px-6 text-sm font-bold transition disabled:opacity-60"
                    >
                      {creatingDishlist ? t("Creating...") : `${t("Create")} (${selectedCreateDishes.length})`}
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {claudeUIEnabled ? (
        <DishPickerSheet
          open={createDishlistOpen && createDishlistStep === 1}
          onClose={() => {
            if (!creatingDishlist) setCreateDishlistOpen(false);
          }}
          onBack={() => setCreateDishlistStep(0)}
          eyebrow={t("New Dishlist")}
          title={newDishlistName.trim() || t("Add dishes")}
          sources={[...pinnedSourceDishlists, ...remainingSourceDishlists]}
          activeSourceId={createSourceDishlist?.id || ""}
          onSourceChange={setCreateSourceDishlistId}
          getSourceName={(dishlist) => getDishlistDisplayName(dishlist, t)}
          search={createDishSearch}
          onSearch={setCreateDishSearch}
          searchPlaceholder={t("Search your dishes")}
          searching={Boolean(createDishSearchTerm)}
          resultsLabel={t("Search results")}
          dishes={visibleCreateDishes}
          selectedIds={selectedDishIds}
          selectedDishes={selectedCreateDishes}
          onToggleDish={toggleDishSelection}
          emptyText={t("No matching dishes.")}
          primaryLabel={`${t("Create")}${selectedCreateDishes.length ? ` · ${selectedCreateDishes.length} ${t("dishes")}` : ""}`}
          onPrimary={handleCreateDishlist}
          busy={creatingDishlist}
        />
      ) : null}
      {claudeUIEnabled ? (
        <DishPickerSheet
          open={Boolean(addDishesTarget)}
          onClose={closeAddExistingDishes}
          eyebrow={t("Add dishes")}
          title={addDishesTarget ? getDishlistDisplayName(addDishesTarget, t) : ""}
          sources={[...pinnedSourceDishlists, ...remainingSourceDishlists].filter((dishlist) => dishlist.id !== addDishesTarget?.id)}
          activeSourceId={addDishesSourceDishlist?.id || ""}
          onSourceChange={setAddDishesSourceId}
          getSourceName={(dishlist) => getDishlistDisplayName(dishlist, t)}
          search={addDishesSearch}
          onSearch={setAddDishesSearch}
          searchPlaceholder={t("Search your dishes")}
          searching={Boolean(addDishesSearchTerm)}
          resultsLabel={t("Search results")}
          dishes={visibleAddDishes}
          selectedIds={addDishesSelectedIds}
          selectedDishes={selectedAddDishes}
          onToggleDish={toggleAddDishSelection}
          emptyText={t("No matching dishes.")}
          primaryLabel={selectedAddDishes.length ? `${t("Add dishes")} · ${selectedAddDishes.length}` : t("Add dishes")}
          primaryDisabled={selectedAddDishes.length === 0}
          onPrimary={confirmAddExistingDishes}
          busy={addingExistingDishes}
        />
      ) : null}
      <AnimatePresence>
        {addDishesTarget && !claudeUIEnabled ? (
          <motion.div
            className="fixed inset-0 z-[90] bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeAddExistingDishes}
          >
            <motion.div
              className={`cv-flow-sheet flex max-h-[86vh] w-full max-w-md flex-col rounded-[2rem] border p-4 shadow-[0_30px_80px_rgba(0,0,0,0.22)] ${
                darkMode ? "border-white/12 bg-[#111111] text-white" : "border-black/10 bg-white text-black"
              }`}
              initial={{ y: 18, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 12, opacity: 0 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <div className={`text-[11px] font-semibold uppercase tracking-[0.18em] ${darkMode ? "text-white/42" : "text-black/38"}`}>
                    {t("Add dishes")}
                  </div>
                  <h3 className={`mt-2 text-[1.5rem] leading-none font-semibold ${darkMode ? "text-white" : "text-black"}`}>
                    {t(addDishesTarget.name)}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeAddExistingDishes}
                  className={`text-sm ${darkMode ? "text-white/62" : "text-black/55"}`}
                >
                  {t("Close")}
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-1">
                <div className={`mb-4 flex items-center gap-2 rounded-[1.15rem] border px-3 py-2.5 shadow-[0_8px_20px_rgba(0,0,0,0.04)] ${
                  darkMode ? "border-white/12 bg-[#1B1B1B]" : "border-black/10 bg-white"
                }`}>
                  <Search size={16} className={`shrink-0 ${darkMode ? "text-white/42" : "text-black/40"}`} />
                  <input
                    type="text"
                    value={addDishesSearch}
                    onChange={(event) => setAddDishesSearch(event.target.value)}
                    placeholder={t("Search your dishes")}
                    className={`profile-search-input min-w-0 flex-1 bg-transparent text-base focus:outline-none ${darkMode ? "text-white placeholder:text-white/35" : "text-black placeholder:text-black/35"}`}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {visibleAddSourceDishlists.map((dishlist) => {
                    const preview = getDishlistPreviewDishes(dishlist);
                    const selected = dishlist.id === addDishesSourceDishlist?.id;
                    return (
                      <button
                        key={`add-source-${dishlist.id}`}
                        type="button"
                        onClick={() => setAddDishesSourceId(dishlist.id)}
                        className={`rounded-[1.35rem] border p-3 text-left shadow-[0_10px_26px_rgba(0,0,0,0.08)] ${dishlist.type === "tag_system" ? `aspect-square border-2 ${getTagDishlistCardClass(dishlist, darkMode)}` : ""} ${
                          selected
                            ? darkMode
                              ? "border-[#45C47A] bg-[#12351F] text-white"
                              : "border-[#1FA463] bg-[#F4FFF7] text-black"
                            : darkMode
                              ? "border-white/12 bg-[#1A1A1A] text-white"
                              : "border-black/10 bg-white text-black"
                        }`}
                      >
                        <div className={`mb-2 truncate text-sm font-semibold ${darkMode ? "text-white" : "text-black"}`}>{getDishlistDisplayName(dishlist, t)}</div>
                        {dishlist.type === "tag_system" ? (
                          <TagDishlistPreview dishlist={dishlist} darkMode={darkMode} />
                        ) : (
                          <DishlistPreviewGrid dishlist={dishlist} preview={preview} darkMode={darkMode} t={t} />
                        )}
                      </button>
                    );
                  })}
                </div>
                {!addDishesSourceExpanded && remainingSourceDishlists.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setAddDishesSourceExpanded(true)}
                    className={`no-accent-border mx-auto mt-4 inline-flex min-h-11 w-full max-w-[15rem] items-center justify-center gap-2 rounded-[1rem] border px-4 text-[13px] font-bold transition active:scale-[0.98] ${
                      darkMode
                        ? "border-white/10 bg-[#151515] text-white/78 shadow-[0_10px_22px_rgba(0,0,0,0.22)]"
                        : "border-black/8 bg-[#F7F4EC] text-black/62 shadow-[0_10px_22px_rgba(54,43,23,0.08)]"
                    }`}
                  >
                    <ChevronDown size={15} strokeWidth={2.3} />
                    {t("Load more")}
                  </button>
                ) : null}
                {addDishesSourceDishlist ? (
                  <div className="mt-5">
                    <div className={`mb-2 text-sm font-semibold ${darkMode ? "text-white" : "text-black"}`}>
                      {addDishesSearchTerm ? t("Search results") : getDishlistDisplayName(addDishesSourceDishlist, t)}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {visibleAddDishes.map((dish) => {
                        const selected = addDishesSelectedIds.includes(dish.id);
                        return (
                          <button
                            key={`add-${addDishesSourceDishlist.id}-${dish.id}`}
                            type="button"
                            onClick={() => toggleAddDishSelection(dish)}
                            className={`overflow-hidden rounded-[1rem] border-2 text-left ${
                              selected
                                ? "border-[#45C47A] ring-2 ring-[#1FA463]/45"
                                : String(dish?.dishMode || "").toLowerCase() === "restaurant"
                                  ? "restaurant-accent-border"
                                  : "default-accent-border"
                            }`}
                            style={selected ? { borderColor: "#45C47A", boxShadow: "0 0 0 3px rgba(31,164,99,0.26)" } : undefined}
                          >
                            {hasDishMedia(dish) ? (
                              <img
                                src={getDishImageUrl(dish, "thumb")}
                                alt={dish.name}
                                className="h-28 w-full object-cover"
                                loading="lazy"
                                fetchPriority="low"
                                decoding="async"
                                onError={(event) => {
                                  event.currentTarget.src = DEFAULT_DISH_IMAGE;
                                }}
                              />
                            ) : (
                              <div className="h-28 w-full">
                                <MiniNoPhotoDishPreview dish={dish} darkMode={darkMode} />
                              </div>
                            )}
                            <div className={`px-2 py-1.5 text-[11px] font-semibold truncate ${darkMode || !hasDishMedia(dish) ? "bg-[#151515] text-white" : "text-black"}`}>
                              {dish.name || "Untitled dish"}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    {visibleAddDishes.length === 0 ? (
                      <div className={`mt-2 rounded-[1rem] border border-dashed px-4 py-5 text-center text-sm ${
                        darkMode ? "border-white/12 bg-white/6 text-white/55" : "border-black/10 bg-white/70 text-black/50"
                      }`}>
                        {t("No matching dishes.")}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <div className="mt-4 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={closeAddExistingDishes}
                  className={`rounded-full border px-4 py-3 text-sm font-medium ${darkMode ? "border-white/12 text-white/72" : "border-black/12 text-black/72"}`}
                  disabled={addingExistingDishes}
                >
                  {t("Cancel")}
                </button>
                <button
                  type="button"
                  onClick={confirmAddExistingDishes}
                  disabled={addingExistingDishes}
                  className="dish-modal-primary-btn min-h-[3.15rem] rounded-full px-6 text-sm font-bold transition disabled:opacity-60"
                >
                  {addingExistingDishes ? t("Saving...") : `${t("Add dishes")} (${selectedAddDishes.length})`}
                </button>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <AnimatePresence>
        {dishlistDeleteTarget ? (
          <motion.div
            className="fixed inset-0 z-[91] bg-black/45 backdrop-blur-sm flex items-end justify-center p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setDishlistDeleteTarget(null)}
          >
            <motion.div
              className={`w-full max-w-md rounded-[2rem] border px-5 pb-5 pt-4 shadow-[0_24px_60px_rgba(0,0,0,0.18)] ${
                darkMode
                  ? "border-white/12 bg-[#111111] text-white"
                  : "border-black/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(248,245,238,0.98)_100%)]"
              }`}
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 18, opacity: 0 }}
              transition={{ type: "spring", stiffness: 280, damping: 26 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className={`mx-auto mb-4 h-1.5 w-12 rounded-full ${darkMode ? "bg-white/18" : "bg-black/12"}`} />
              <div className="mb-4 flex items-start justify-between gap-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B34747]">
                    {t("Delete Dishlist")}
                  </p>
                  <h3 className="mt-1 text-[1.4rem] font-semibold leading-tight text-black">
                    {t("Delete")} {getDishlistDisplayName(dishlistDeleteTarget, t)}?
                  </h3>
                  <p className="mt-1 text-sm text-black/55">
                    {t("This removes the dishlist itself, but keeps the dishes in your profile.")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDishlistDeleteTarget(null)}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-black/60"
                  aria-label="Close delete dishlist dialog"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDishlistDeleteTarget(null)}
                  className="rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-semibold text-black/70"
                >
                  {t("Cancel")}
                </button>
                <button
                  type="button"
                  onClick={handleDeleteDishlist}
                  className="inline-flex items-center gap-2 rounded-full bg-[#C93A3A] px-4 py-2 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(201,58,58,0.25)]"
                >
                  <Trash2 size={16} />
                  {t("Delete")}
                </button>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <AnimatePresence>
        {dishlistRenameTarget ? (
          <motion.div
            className="fixed inset-0 z-[91] bg-black/45 backdrop-blur-sm flex items-end justify-center p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              setDishlistRenameTarget(null);
              setDishlistRenameValue("");
              setDishlistCoverFile(null);
              setDishlistCoverPreview("");
            }}
          >
            <motion.div
              className={`w-full max-w-md rounded-[2rem] border px-5 pb-5 pt-4 shadow-[0_24px_60px_rgba(0,0,0,0.18)] ${
                darkMode
                  ? "border-white/12 bg-[#111111] text-white"
                  : "border-black/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(248,245,238,0.98)_100%)]"
              }`}
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 18, opacity: 0 }}
              transition={{ type: "spring", stiffness: 280, damping: 26 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className={`mx-auto mb-4 h-1.5 w-12 rounded-full ${darkMode ? "bg-white/18" : "bg-black/12"}`} />
              <div className="mb-4 flex items-start justify-between gap-4">
                <div>
                  <p className={`text-[11px] font-semibold uppercase tracking-[0.16em] ${darkMode ? "text-white/42" : "text-black/40"}`}>
                    {t("Rename Dishlist")}
                  </p>
                  <h3 className={`mt-1 text-[1.4rem] font-semibold leading-tight ${darkMode ? "text-white" : "text-black"}`}>
                    {t("Edit the list name")}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDishlistRenameTarget(null);
                    setDishlistRenameValue("");
                    setDishlistCoverFile(null);
                    setDishlistCoverPreview("");
                  }}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-black/60"
                  aria-label="Close rename dishlist dialog"
                >
                  <X size={18} />
                </button>
              </div>
              <input
                type="text"
                value={dishlistRenameValue}
                onChange={(event) => setDishlistRenameValue(event.target.value)}
                placeholder={t("Dishlist name")}
                className={`w-full rounded-full border px-4 py-3 focus:outline-none focus:ring-2 ${
                  darkMode ? "border-white/12 bg-[#1B1B1B] text-white placeholder:text-white/35 focus:ring-white/10" : "border-black/10 bg-[#F7F4ED] text-black focus:ring-black/10"
                }`}
              />
              <input
                ref={dishlistCoverInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleDishlistCoverChange}
              />
              <button
                type="button"
                onClick={() => dishlistCoverInputRef.current?.click()}
                className={`mt-3 flex w-full items-center gap-3 rounded-[1.2rem] border p-3 text-left transition active:scale-[0.99] ${
                  darkMode ? "border-white/12 bg-[#181818] text-white" : "border-black/10 bg-[#F7F4ED] text-black"
                }`}
              >
                <div className={`grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-[1rem] border ${
                  darkMode ? "border-white/10 bg-white/6" : "border-black/10 bg-black/5"
                }`}>
                  {dishlistCoverPreview ? (
                    <img
                      src={dishlistCoverPreview}
                      alt={t("Dishlist cover")}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Upload size={19} className={darkMode ? "text-white/55" : "text-black/45"} />
                  )}
                </div>
                <div className="min-w-0">
                  <div className={`text-sm font-bold ${darkMode ? "text-white" : "text-black"}`}>{t("Cover image")}</div>
                  <div className={`mt-0.5 text-xs ${darkMode ? "text-white/45" : "text-black/45"}`}>{t("Choose a dishlist cover")}</div>
                </div>
              </button>
              <div className="mt-4 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDishlistDeleteTarget(dishlistRenameTarget);
                    setDishlistRenameTarget(null);
                    setDishlistRenameValue("");
                    setDishlistCoverFile(null);
                    setDishlistCoverPreview("");
                  }}
                  className={`rounded-full border px-4 py-2 text-sm font-semibold ${
                    darkMode ? "border-[#E64646]/45 bg-[#2A1212] text-[#FFD5D5]" : "border-[#D56A6A] bg-[#FFF1F1] text-[#B34747]"
                  }`}
                >
                  {t("Delete")}
                </button>
                <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDishlistRenameTarget(null);
                    setDishlistRenameValue("");
                    setDishlistCoverFile(null);
                    setDishlistCoverPreview("");
                  }}
                  className="rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-semibold text-black/70"
                >
                  {t("Cancel")}
                </button>
                <button
                  type="button"
                  onClick={handleRenameDishlist}
                  className="inline-flex items-center gap-2 rounded-full bg-black px-4 py-2 text-sm font-semibold text-white"
                >
                  <Pencil size={15} />
                  {t("Save")}
                </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <StoryViewerModal
        open={storiesOpen}
        onClose={() => setStoriesOpen(false)}
        stories={activeStories}
        ownerName={user?.displayName || "You"}
        ownerPhotoURL={effectiveProfilePhotoURL}
        onViewed={handleStoryViewed}
        canDelete
        onDelete={handleDeleteStory}
        currentUser={user}
      />
      <AnimatePresence>
        {removePreviewTarget ? (
          (() => {
            const removalMeta = getRemovalTargetMeta(removePreviewTarget.source);
            return (
          <motion.div
            className="fixed inset-0 z-[92] bg-black/45 backdrop-blur-sm flex items-end justify-center p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setRemovePreviewTarget(null)}
          >
            <motion.div
              className={`w-full max-w-md rounded-[2rem] border px-5 pb-5 pt-4 shadow-[0_24px_60px_rgba(0,0,0,0.18)] ${
                darkMode
                  ? "border-white/12 bg-[#111111] text-white"
                  : "border-black/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(248,245,238,0.98)_100%)]"
              }`}
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 18, opacity: 0 }}
              transition={{ type: "spring", stiffness: 280, damping: 26 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className={`mx-auto mb-4 h-1.5 w-12 rounded-full ${darkMode ? "bg-white/18" : "bg-black/12"}`} />
              <div className="mb-4 flex items-start justify-between gap-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B34747]">
                    {t("Remove Dish")}
                  </p>
                  <h3 className={`mt-1 text-[1.4rem] font-semibold leading-tight ${darkMode ? "text-white" : "text-black"}`}>
                    {t("Choose how to remove it")}
                  </h3>
                  <p className={`mt-1 text-sm ${darkMode ? "text-white/55" : "text-black/55"}`}>{removePreviewTarget.dish?.name || "dish"}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setRemovePreviewTarget(null)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full ${darkMode ? "bg-white/8 text-white/70" : "bg-white text-black/60"}`}
                  aria-label="Close remove options"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="flex flex-col gap-2">
                {removalMeta ? (
                  <button
                    type="button"
                    onClick={() => confirmDishPreviewRemove("list")}
                    className={`flex items-center justify-between rounded-[1.25rem] border px-4 py-3 text-left shadow-[0_8px_24px_rgba(0,0,0,0.05)] ${
                      darkMode ? "border-white/12 bg-[#181818] text-white" : removalMeta.buttonClass
                    }`}
                  >
                    <div className="min-w-0">
                      <div className={`truncate text-sm font-semibold ${darkMode ? "text-white" : "text-black"}`}>
                        {t("Remove from")} {t(removalMeta.label)} {t("only")}
                      </div>
                      <div className={`mt-0.5 text-xs ${darkMode ? "text-white/48" : "text-black/48"}`}>{t(removalMeta.description)}</div>
                    </div>
                    <div className={`ml-4 flex h-9 w-9 items-center justify-center rounded-full border ${removalMeta.iconClass}`}>
                      <Minus size={16} />
                    </div>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => confirmDishPreviewRemove("profile")}
                  className={`flex items-center justify-between rounded-[1.25rem] border px-4 py-3 text-left shadow-[0_8px_24px_rgba(0,0,0,0.05)] ${
                    darkMode ? "border-[#E64646]/55 bg-[#241111] text-white" : "border-[#D56A6A] bg-[#FFF1F1]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className={`truncate text-sm font-semibold ${darkMode ? "text-white" : "text-black"}`}>{t("Remove from profile completely")}</div>
                    <div className={`mt-0.5 text-xs ${darkMode ? "text-white/48" : "text-black/48"}`}>{t("Delete it from your saved lists and profile")}</div>
                  </div>
                  <div className="ml-4 flex h-9 w-9 items-center justify-center rounded-full border border-[#C93A3A] bg-[#C93A3A] text-white">
                    <Trash2 size={16} />
                  </div>
                </button>
              </div>
            </motion.div>
          </motion.div>
            );
          })()
        ) : null}
      </AnimatePresence>
      <AnimatePresence>
        {dishCardActionTarget ? (
          <motion.div
            className="fixed inset-0 z-[93] bg-black/50 backdrop-blur-sm flex items-end justify-center p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setDishCardActionTarget(null)}
          >
            <motion.div
              className={`w-full max-w-md rounded-[1.7rem] border p-4 shadow-[0_24px_70px_rgba(0,0,0,0.32)] ${
                darkMode ? "border-white/12 bg-[#111111] text-white" : "border-black/10 bg-white text-black"
              }`}
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 18, opacity: 0 }}
              transition={{ type: "spring", stiffness: 280, damping: 26 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-3 flex items-center gap-3">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-[1rem]">
                  {hasDishMedia(dishCardActionTarget.dish) ? (
                    <img
                      src={getDishImageUrl(dishCardActionTarget.dish, "thumb")}
                      alt={dishCardActionTarget.dish?.name || "Dish"}
                      className="h-full w-full object-cover"
                      onError={(event) => {
                        event.currentTarget.src = DEFAULT_DISH_IMAGE;
                      }}
                    />
                  ) : (
                    <MiniNoPhotoDishPreview dish={dishCardActionTarget.dish} darkMode={darkMode} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-base font-bold">{dishCardActionTarget.dish?.name || "Untitled dish"}</div>
                  <div className={`text-xs ${darkMode ? "text-white/50" : "text-black/50"}`}>{t("Dish actions")}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setDishCardActionTarget(null)}
                  className={`flex h-9 w-9 items-center justify-center rounded-full ${darkMode ? "bg-white/10 text-white/70" : "bg-black/6 text-black/60"}`}
                  aria-label="Close dish actions"
                >
                  <X size={17} />
                </button>
              </div>
              <div className="flex flex-col gap-2">
                {String(dishCardActionTarget.dish?.dishMode || "").toLowerCase() !== "restaurant" ? (
                  <button
                    type="button"
                    onClick={async (event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      const target = dishCardActionTarget.dish;
                      setDishCardActionTarget(null);
                      await handleAddDishToShoppingList(target);
                    }}
                    className={`flex items-center justify-between rounded-[1.2rem] border px-4 py-3 text-left text-sm font-semibold ${
                      darkMode ? "border-[#2BD36B]/45 bg-[#102817] text-white" : "border-[#2BD36B]/45 bg-[#F4FFF7] text-black"
                    }`}
                  >
                    <span>{t("Metti in lista della spesa")}</span>
                    <ShoppingCart size={16} className="text-[#2BD36B]" />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    handleAddDishCardToStory(dishCardActionTarget.dish);
                  }}
                  className={`flex items-center justify-between rounded-[1.2rem] border px-4 py-3 text-left text-sm font-semibold ${
                    darkMode ? "border-[#38BDF8]/45 bg-[#0D2634] text-white" : "border-[#38BDF8]/45 bg-[#EFFAFF] text-black"
                  }`}
                >
                  <span>{t("Add to story")}</span>
                  <StoryStatIcon size={17} />
                </button>
                {profileIdCandidates.includes(dishCardActionTarget.dish?.owner) ? (
                  <button
                    type="button"
                    onClick={() => {
                      const returnParam = encodeURIComponent(buildProfileReturnTo());
                      const dishId = dishCardActionTarget.dish?.id;
                      setDishCardActionTarget(null);
                      router.push(`/dish/${dishId}?source=uploaded&mode=single&edit=1&returnTo=${returnParam}`);
                    }}
                    className={`flex items-center justify-between rounded-[1.2rem] border px-4 py-3 text-left text-sm font-semibold ${
                      darkMode ? "border-white/12 bg-white/8 text-white" : "border-black/8 bg-black/4 text-black"
                    }`}
                  >
                    <span>{t("Edit dish")}</span>
                    <Pencil size={16} />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    const target = dishCardActionTarget.dish;
                    setDishCardActionTarget(null);
                    handleOpenDishlistPicker(target);
                  }}
                  className={`flex items-center justify-between rounded-[1.2rem] border px-4 py-3 text-left text-sm font-semibold ${
                    darkMode ? "border-[#2BD36B]/45 bg-[#102817] text-white" : "border-[#2BD36B]/45 bg-[#F4FFF7] text-black"
                  }`}
                >
                  <span>{t("Manage dishlists")}</span>
                  <ListChecks size={16} />
                </button>
                {dishCardActionTarget.onRemovePreview || dishCardActionTarget.allowDelete ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = dishCardActionTarget;
                      setDishCardActionTarget(null);
                      if (target.onRemovePreview) {
                        target.onRemovePreview(target.dish);
                      } else if (target.allowDelete) {
                        handleDeleteDish(target.dish);
                      }
                    }}
                    className={`flex items-center justify-between rounded-[1.2rem] border px-4 py-3 text-left text-sm font-semibold ${
                      darkMode ? "border-[#E64646]/45 bg-[#2A1212] text-[#FFD5D5]" : "border-[#E64646]/35 bg-[#FFF1F1] text-[#B34747]"
                    }`}
                  >
                    <span>{dishCardActionTarget.allowDelete ? t("Delete") : t("Remove")}</span>
                    <Trash2 size={16} />
                  </button>
                ) : null}
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <AppToast message={toast} variant={toastVariant} />
      <AnimatePresence>
        {profileTakesOpen ? (
          <motion.div
            className="fixed inset-0 z-[92] flex items-end justify-center bg-black/45 px-4 pb-[5.75rem] pt-[5.35rem] backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setProfileTakesOpen(false)}
          >
            <motion.div
              className={`mx-auto flex max-h-full w-full max-w-[30rem] flex-col overflow-y-auto overscroll-contain rounded-[1.35rem] border p-3.5 shadow-2xl ${
                darkMode ? "border-white/12 bg-[#101010] text-white" : "border-black/10 bg-[#FAF7F0] text-black"
              }`}
              initial={{ y: 18, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 18, opacity: 0 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className={`text-[10px] font-semibold uppercase tracking-[0.16em] ${darkMode ? "text-white/42" : "text-black/38"}`}>
                    {t("Leaderboard")}
                  </div>
                  <h3 className={`mt-1.5 text-[1.35rem] leading-none font-semibold ${darkMode ? "text-white" : "text-black"}`}>
                    {t("Takes")}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setProfileTakesOpen(false)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full border ${darkMode ? "border-white/12 bg-white/8 text-white/70" : "border-black/10 bg-white text-black/55"}`}
                  aria-label="Close takes"
                >
                  <X size={16} />
                </button>
              </div>
              {visibleLeaderboardTakes.length ? (
                <ProfileTakesStrip takes={visibleLeaderboardTakes} darkMode={darkMode} t={t} hideHeader />
              ) : (
                <div className={`flex h-28 items-center justify-center rounded-[1rem] text-center text-sm ${darkMode ? "bg-black/20 text-white/45" : "bg-[#F7F2E8] text-black/45"}`}>
                  {t("No takes yet.")}
                </div>
              )}
            </motion.div>
          </motion.div>
        ) : null}
        {storyActionOpen && claudeUIEnabled && (() => {
          const it = language === LANGUAGE_IT;
          const close = () => setStoryActionOpen(false);
          const options = [
            {
              key: "upload",
              color: "#e64646",
              Icon: Plus,
              title: it ? "Carica un piatto" : "Upload a dish",
              sub: it ? "Scatta o scegli una foto e mettila nella storia" : "Take or pick a photo and post it to your story",
              primary: true,
              onClick: () => {
                close();
                router.push("/upload?story=1");
              },
            },
            {
              key: "find",
              color: "#ffb020",
              Icon: Search,
              title: it ? "Scegli un piatto" : "Pick a dish",
              sub: it ? "Uno che hai già caricato o salvato" : "One you already uploaded or saved",
              onClick: () => {
                close();
                router.push("/dishes?storyPicker=1");
              },
            },
            {
              key: "calendar",
              color: "#2bd36b",
              Icon: CalendarDays,
              title: it ? "Solo calendario" : "Calendar only",
              sub: it ? "Segna cosa hai mangiato, senza pubblicare" : "Log what you ate, without posting",
              onClick: () => {
                close();
                setProfileCalendarOpen(true);
                openMealCalendarEntry(getStoryCalendarKey(Date.now()));
              },
            },
          ];
          return (
            <motion.div
              key="story-action-sheet"
              className="fixed inset-0 z-[90] flex items-end justify-center bg-black/55 backdrop-blur-[3px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={close}
            >
              <motion.div
                className="no-accent-border w-full max-w-md text-white"
                style={{
                  background: "#0f0f11",
                  borderRadius: "28px 28px 0 0",
                  boxShadow: "0 -20px 50px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.06)",
                  padding: "10px 16px calc(env(safe-area-inset-bottom) + 22px)",
                }}
                initial={{ y: 40, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 40, opacity: 0 }}
                transition={{ type: "spring", stiffness: 420, damping: 36 }}
                onClick={(e) => e.stopPropagation()}
              >
                <div style={{ width: 40, height: 5, borderRadius: 999, background: "rgba(255,255,255,0.18)", margin: "0 auto 16px" }} />
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "0 4px 14px" }}>
                  <div>
                    <div style={{ fontSize: 23, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.1 }}>{it ? "Cosa hai mangiato?" : "What did you eat?"}</div>
                    <div style={{ marginTop: 4, fontSize: 13.5, color: "rgba(245,245,247,0.55)" }}>{it ? "Aggiungilo alla storia o al calendario" : "Add it to your story or your calendar"}</div>
                  </div>
                  <button
                    type="button"
                    onClick={close}
                    aria-label="Dismiss"
                    className="no-accent-border"
                    style={{ width: 36, height: 36, borderRadius: 999, display: "grid", placeItems: "center", background: "rgba(255,255,255,0.08)", border: 0, color: "rgba(245,245,247,0.8)", flex: "none" }}
                  >
                    <X size={18} strokeWidth={2.4} />
                  </button>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {options.map(({ key, color, Icon, title, sub, primary, onClick }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={onClick}
                      className="no-accent-border"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 14,
                        width: "100%",
                        minHeight: primary ? 92 : 74,
                        padding: primary ? "14px 14px 14px 14px" : "12px 14px",
                        borderRadius: 22,
                        textAlign: "left",
                        color: "#f5f5f7",
                        border: 0,
                        background: primary
                          ? `radial-gradient(120% 140% at 0% 0%, ${color}38 0%, ${color}12 45%, transparent 75%), #17171b`
                          : "#17171b",
                        boxShadow: primary ? `inset 0 0 0 1.5px ${color}88, 0 10px 30px ${color}22` : "inset 0 0 0 1px rgba(255,255,255,0.07)",
                      }}
                    >
                      <span
                        style={{
                          width: primary ? 56 : 46,
                          height: primary ? 56 : 46,
                          borderRadius: primary ? 18 : 15,
                          display: "grid",
                          placeItems: "center",
                          flex: "none",
                          background: primary ? color : `${color}22`,
                          color: primary ? "#fff" : color,
                          boxShadow: primary ? `0 6px 18px ${color}66` : "none",
                        }}
                      >
                        <Icon size={primary ? 28 : 22} strokeWidth={primary ? 2.6 : 2.3} />
                      </span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: "block", fontSize: primary ? 18 : 16, fontWeight: 800, letterSpacing: "-0.02em" }}>{title}</span>
                        <span style={{ display: "block", marginTop: 3, fontSize: 13, lineHeight: 1.35, color: "rgba(245,245,247,0.55)" }}>{sub}</span>
                      </span>
                      <ChevronRight size={19} strokeWidth={2.4} style={{ flex: "none", color: "rgba(245,245,247,0.35)" }} />
                    </button>
                  ))}
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
        {storyActionOpen && !claudeUIEnabled && (
          <motion.div
            className="fixed inset-0 z-[90] overflow-y-auto bg-black/45 backdrop-blur-sm flex items-center justify-center p-2"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setStoryActionOpen(false)}
          >
            <motion.div
              className={`no-accent-border my-auto w-full max-w-md max-h-[calc(100dvh-1rem)] overflow-y-auto overscroll-contain rounded-[2rem] p-4 shadow-2xl border ${
                darkMode ? "border-white/12 bg-[#101010] text-white" : "border-black/10 bg-white"
              }`}
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-end mb-3">
                <button
                  type="button"
                  onClick={() => setStoryActionOpen(false)}
                  className={`text-sm ${darkMode ? "text-white/55" : "text-black/55"}`}
                >
                  Close
                </button>
              </div>
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => {
                    setStoryActionOpen(false);
                    router.push("/upload?story=1");
                  }}
                  className={`w-full min-h-[15.5rem] rounded-[2rem] px-8 py-8 text-left transition-transform hover:scale-[1.01] border-[3px] border-[#E64646] backdrop-blur-[6px] ${
                    darkMode ? "bg-[#251111] text-white shadow-[0_18px_40px_rgba(230,70,70,0.14)]" : "bg-[rgba(255,255,255,0.72)] text-black shadow-[0_18px_40px_rgba(230,70,70,0.12)]"
                  }`}
                >
                  <div className="flex h-full flex-col justify-between gap-8">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-[2.15rem] font-semibold leading-none">{t("Upload dish")}</p>
                        <p className={`mt-4 text-base ${darkMode ? "text-white/68" : "text-black/78"}`}>{t("Post directly to your story.")}</p>
                      </div>
                      <div className="size-16 rounded-[1.4rem] bg-[#E64646] text-white flex items-center justify-center shadow-md border-[2px] border-[#E64646]/55 shrink-0 aspect-square">
                        <Plus size={32} />
                      </div>
                    </div>
                    <div>
                      <div className={`mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] ${darkMode ? "text-white/50" : "text-black/55"}`}>
                        Steps
                      </div>
                      <div className="grid grid-cols-4 gap-3">
                        {STORY_CHOOSER_STEPS.map((step) => (
                          <div key={step.label}>
                            <div className="mb-2 h-1.5 rounded-full" style={{ backgroundColor: step.color }} />
                            <div className={`text-[0.72rem] font-medium ${darkMode ? "text-white/62" : "text-black/72"}`}>{step.label}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStoryActionOpen(false);
                    router.push("/dishes?storyPicker=1");
                  }}
                  className={`w-full min-h-[15.5rem] rounded-[2rem] border-[3px] border-[#F0A623] px-8 py-8 text-left transition-transform hover:scale-[1.01] backdrop-blur-[6px] ${
                    darkMode ? "bg-[#241A09] text-white shadow-[0_18px_40px_rgba(240,166,35,0.14)]" : "bg-[rgba(255,255,255,0.72)] shadow-[0_18px_40px_rgba(240,166,35,0.12)]"
                  }`}
                >
                  <div className="flex h-full flex-col justify-between gap-8">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className={`text-[2.15rem] font-semibold leading-none ${darkMode ? "text-white" : "text-black"}`}>{t("Find dish")}</p>
                        <p className={`mt-4 text-base ${darkMode ? "text-white/62" : "text-black/60"}`}>{t("Pick an existing dish for your story.")}</p>
                      </div>
                      <div className="size-16 rounded-[1.4rem] bg-[#F0A623] text-white flex items-center justify-center border-[2px] border-[#F0A623]/55 shadow-md shrink-0 aspect-square">
                        <Search size={30} />
                      </div>
                    </div>
                    <div>
                      <div className={`mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] ${darkMode ? "text-white/50" : "text-black/55"}`}>
                        Tags you can explore
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {TAG_OPTIONS.slice(0, 10).map((tag) => (
                          <span
                            key={tag}
                            className={`px-3 py-1 rounded-full text-[11px] border ${darkMode ? getDarkTagChipClass(tag, true) : getTagChipClass(tag, true)}`}
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStoryActionOpen(false);
                    setProfileCalendarOpen(true);
                    openMealCalendarEntry(getStoryCalendarKey(Date.now()));
                  }}
                  className={`w-full rounded-[1.45rem] border-2 px-5 py-4 text-left transition-transform hover:scale-[1.01] ${
                    darkMode
                      ? "border-white/14 bg-white/7 text-white"
                      : "border-black/10 bg-[#F7F5EF] text-black"
                  }`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-xl font-semibold leading-tight">{t("Calendar only")}</p>
                      <p className={`mt-1.5 text-sm leading-snug ${darkMode ? "text-white/58" : "text-black/58"}`}>
                        {t("This will not post a story.")}
                      </p>
                    </div>
                    <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-[1rem] ${darkMode ? "bg-white/12 text-white" : "bg-black text-white"}`}>
                      <CalendarDays size={23} />
                    </div>
                  </div>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <DishModeFilterModal
        open={dishModeFilterOpen}
        value={selectedDishMode}
        onClose={() => setDishModeFilterOpen(false)}
        onSelect={(mode) => {
          setSelectedDishMode(mode);
          setDishModeFilterOpen(false);
        }}
      />
      <DishlistPickerModal
        open={dishlistPickerOpen}
        onClose={closeDishlistPicker}
        onDiscard={dishlistPickerSource === "pending" ? handleDiscardPendingDish : undefined}
        lists={dishlistPickerLists}
        dishName={dishlistPickerDish?.name || "dish"}
        mode="multiple"
        selectedIds={dishlistPickerSelectedIds}
        lockedIds={[]}
        onToggle={(dishlist) =>
          setDishlistPickerSelectedIds((prev) =>
            prev.includes(dishlist.id)
              ? prev.filter((id) => id !== dishlist.id)
              : [...prev, dishlist.id]
          )
        }
        onConfirm={handleConfirmDishlistPicker}
        confirmLabel={dishlistPickerSource === "pending" ? "Salta" : t("Save dish")}
        loading={dishlistPickerLoading}
        saving={dishlistPickerSaving}
        variant={dishlistPickerSource === "pending" ? "sorting" : "sheet"}
        dishPreview={dishlistPickerSource === "pending" ? dishlistPickerDish : null}
        queueCount={dishlistPickerSource === "pending" ? pendingQueueCount : 0}
        upcomingDishes={dishlistPickerSource === "pending" ? pendingQueueDishes.filter((item) => item.id !== dishlistPickerDish?.id).slice(0, 2) : []}
        dishData={dishlistPickerDish}
        onShoppingListAdd={handleAddDishToShoppingList}
      />
      <AnimatePresence>
        {profileCalendarOpen ? (
          <motion.div
            className={`${claudeUIEnabled ? "cv-calendar-overlay pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] " : "pb-[5.75rem] "}fixed inset-0 z-[90] flex items-start justify-center bg-black/45 px-4 pt-[5.35rem] backdrop-blur-sm`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setProfileCalendarOpen(false)}
          >
            <motion.div
              className={`${claudeUIEnabled ? "cv-calendar-sheet no-accent-border h-full " : ""}mx-auto flex max-h-full w-full max-w-[30rem] flex-col overflow-y-auto overscroll-contain rounded-[1.35rem] border p-3.5 shadow-2xl ${
                darkMode ? "border-white/12 bg-[#101010] text-white" : "border-black/10 bg-[#FAF7F0] text-black"
              }`}
              initial={{ scale: 0.98, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.98, opacity: 0 }}
              onClick={(event) => event.stopPropagation()}
            >
              {claudeUIEnabled ? (
                <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, padding: "4px 4px 14px" }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.14em", color: "#2bd36b", textTransform: "uppercase", whiteSpace: "nowrap" }}>
                      {t("What you ate")} · {profileCalendarMonthDate.getFullYear()}
                    </div>
                    {/* Month name only (the year is in the line above). The native picker sits invisibly on top. */}
                    <div style={{ position: "relative", marginTop: 4, display: "inline-flex", alignItems: "center", gap: 6, maxWidth: "100%" }}>
                      <span style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-0.04em", lineHeight: 1.05, textTransform: "capitalize", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {profileCalendarMonthDate.toLocaleDateString(language === LANGUAGE_IT ? "it-IT" : "en-US", { month: "long" })}
                      </span>
                      <ChevronDown size={18} strokeWidth={2.6} style={{ flex: "none", opacity: 0.5 }} />
                    <select
                      value={getCalendarMonthValue(profileCalendarMonthDate)}
                      onChange={(event) => setProfileCalendarMonthDate(parseCalendarMonthValue(event.target.value))}
                      className="cv-cal-month no-accent-border"
                      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, fontSize: 16, appearance: "none", WebkitAppearance: "none" }}
                      aria-label="Choose month"
                    >
                      {profileCalendarMonthOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, flex: "none" }}>
                    {[
                      { key: "prev", label: "Previous month", onClick: () => changeProfileCalendarMonth(-1), icon: <ChevronLeft size={16} /> },
                      { key: "next", label: "Next month", onClick: () => changeProfileCalendarMonth(1), icon: <ChevronLeft size={16} className="rotate-180" /> },
                      { key: "close", label: "Close food calendar", onClick: () => setProfileCalendarOpen(false), icon: <X size={16} /> },
                    ].map((btn) => (
                      <button
                        key={btn.key}
                        type="button"
                        onClick={btn.onClick}
                        aria-label={btn.label}
                        className="no-accent-border"
                        style={{ width: 36, height: 36, borderRadius: 999, display: "grid", placeItems: "center", border: `1px solid ${darkMode ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)"}`, background: darkMode ? "#1b1b1f" : "#fff", color: "inherit" }}
                      >
                        {btn.icon}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              <div className="cv-cal-orig mb-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className={`text-[10px] font-semibold uppercase tracking-[0.16em] ${darkMode ? "text-white/42" : "text-black/38"}`}>
                    {t("What you ate")}
                  </div>
                  <h3 className={`mt-1.5 text-[1.35rem] leading-none font-semibold ${darkMode ? "text-white" : "text-black"}`}>
                    {t("Calendar")}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setProfileCalendarOpen(false)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full border ${darkMode ? "border-white/12 bg-white/8 text-white/70" : "border-black/10 bg-white text-black/55"}`}
                  aria-label="Close food calendar"
                >
                  <X size={16} />
                </button>
              </div>
              <div className={`cv-cal-box rounded-[1rem] border p-2 ${darkMode ? "border-white/10 bg-white/5" : "border-black/8 bg-white/86"}`}>
                <div className="cv-cal-orig mb-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => changeProfileCalendarMonth(-1)}
                    className={`flex h-8 w-8 items-center justify-center rounded-full border ${darkMode ? "border-white/10 bg-white/7 text-white/70" : "border-black/8 bg-white text-black/55"}`}
                    aria-label="Previous month"
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <select
                    value={getCalendarMonthValue(profileCalendarMonthDate)}
                    onChange={(event) => setProfileCalendarMonthDate(parseCalendarMonthValue(event.target.value))}
                    className={`min-w-0 flex-1 rounded-full border px-3 py-1.5 text-center text-sm font-bold capitalize outline-none ${
                      darkMode ? "border-white/10 bg-[#171717] text-white" : "border-black/8 bg-white text-black"
                    }`}
                    aria-label="Choose month"
                  >
                    {profileCalendarMonthOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => changeProfileCalendarMonth(1)}
                    className={`flex h-8 w-8 items-center justify-center rounded-full border ${darkMode ? "border-white/10 bg-white/7 text-white/70" : "border-black/8 bg-white text-black/55"}`}
                    aria-label="Next month"
                  >
                    <ChevronLeft className="rotate-180" size={15} />
                  </button>
                </div>
                <div
                  onPointerDown={handleProfileCalendarMonthPointerDown}
                  onPointerUp={handleProfileCalendarMonthPointerUp}
                  onPointerCancel={() => {
                    profileCalendarMonthSwipeRef.current = null;
                  }}
                >
                  <div className={`mb-1 grid grid-cols-7 gap-1 text-center text-[0.62rem] font-black uppercase ${darkMode ? "text-white/38" : "text-black/35"}`}>
                    {["L", "M", "M", "G", "V", "S", "D"].map((day, index) => (
                      <span key={`${day}-${index}`}>{day}</span>
                    ))}
                  </div>
                  <div className={`cv-cal-grid grid grid-cols-7 ${claudeUIEnabled ? "gap-y-2" : "gap-1"}`}>
                    {profileCalendarMonthCells.map((cell) => {
                      const items = storyCalendarByDay.get(cell.dayKey) || [];
                      const hasItems = loggedCalendarDayKeys.has(cell.dayKey);
                      const selected = cell.dayKey === profileCalendarSelectedDay;
                      return (
                        claudeUIEnabled ? (() => {
                          const photoItem = items.find((item) => item?.imageDish && hasDishMedia(item.imageDish));
                          const photoUrl = photoItem ? getDishImageUrl(photoItem.imageDish, "thumb") : "";
                          const base = { width: 38, height: 38, borderRadius: 999, display: "grid", placeItems: "center", justifySelf: "center", fontSize: 14, fontWeight: 650, border: 0, padding: 0, color: "inherit", background: "transparent", position: "relative", overflow: "hidden" };
                          let look = {};
                          if (selected && !(hasItems && photoUrl)) look = { background: darkMode ? "#f5f5f7" : "#141210", color: darkMode ? "#0a0a0b" : "#fff", fontWeight: 800 };
                          if (hasItems && photoUrl) {
                            // Photo day: the photo always stays visible; selection = bright ring + lift.
                            look = {
                              backgroundImage: `linear-gradient(rgba(0,0,0,${selected ? 0.12 : 0.3}), rgba(0,0,0,${selected ? 0.12 : 0.3})), url("${photoUrl}")`,
                              backgroundSize: "cover",
                              backgroundPosition: "center",
                              color: "#fff",
                              fontWeight: 800,
                              textShadow: "0 1px 3px rgba(0,0,0,0.7)",
                              boxShadow: selected
                                ? `0 0 0 2.5px ${darkMode ? "#0a0a0b" : "#fff"}, 0 0 0 5px #ffb020, 0 6px 18px rgba(255,176,32,0.45)`
                                : "0 0 0 2px #ffb020",
                              transform: selected ? "scale(1.08)" : undefined,
                              overflow: "visible",
                            };
                          } else if (hasItems) {
                            look = {
                              ...look,
                              boxShadow: `0 0 0 2px ${selected ? (darkMode ? "#f5f5f7" : "#141210") : "#ffb020"}`,
                              ...(selected ? {} : { background: "rgba(255,176,32,0.16)", color: "#ffc85a", fontWeight: 800 }),
                            };
                          } else if (cell.isToday && !selected) {
                            look = { boxShadow: "0 0 0 2px #2bd36b", color: "#2bd36b", fontWeight: 800 };
                          }
                          if (!cell.inMonth) look = { ...look, opacity: 0.28 };
                          return (
                            <button
                              key={cell.dayKey}
                              type="button"
                              onClick={() => selectProfileCalendarDay(cell.dayKey)}
                              className="no-accent-border"
                              style={{ ...base, transition: "transform 180ms cubic-bezier(0.2,0.9,0.3,1.2), box-shadow 180ms ease", ...look }}
                            >
                              {cell.date.getDate()}
                            </button>
                          );
                        })() : (
                        <button
                          key={cell.dayKey}
                          type="button"
                          onClick={() => selectProfileCalendarDay(cell.dayKey)}
                          style={{
                            ...(hasItems ? { borderColor: "#F0A623", borderWidth: 2, borderStyle: "solid", boxShadow: "inset 0 0 0 1px #F0A623" } : {}),
                            ...(hasItems && selected ? { color: "#050505" } : {}),
                          }}
                          data-logged-day={hasItems ? "true" : undefined}
                          className={`relative flex h-10 items-center justify-center rounded-[0.65rem] border text-sm font-black ${
                            hasItems
                              ? selected
                                ? "bg-[#F0A623] !text-[#050505]"
                                : darkMode
                                  ? "bg-[#171717] text-white"
                                  : "bg-white text-black"
                              : cell.isToday
                              ? "border-[#2BD36B] text-[#168944] shadow-[0_0_10px_rgba(43,211,107,0.22)]"
                              : selected
                                ? darkMode ? "border-white bg-white text-black" : "border-black bg-black text-white"
                                : cell.inMonth
                                  ? darkMode ? "border-white/8 bg-[#171717] text-white/78" : "border-black/8 bg-white text-black/72"
                                  : darkMode ? "border-white/[0.04] bg-white/[0.03] text-white/20" : "border-black/[0.04] bg-black/[0.02] text-black/20"
                          }`}
                        >
                          {cell.date.getDate()}
                        </button>
                        )
                      );
                    })}
                  </div>
                </div>
              </div>
              {claudeUIEnabled ? (() => {
                const dayDate = new Date(`${profileCalendarSelectedDay}T12:00:00`);
                const locale = language === LANGUAGE_IT ? "it-IT" : "en-US";
                const items = profileCalendarSelectedItems;
                const single = items.length === 1;
                const isTodaySelected = profileCalendarSelectedDay === getStoryCalendarKey(Date.now());
                return (
                  <div style={{ marginTop: 18, padding: "0 2px 4px" }}>
                    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase", color: "#2bd36b" }}>
                          {isTodaySelected ? (language === LANGUAGE_IT ? "Oggi" : "Today") : dayDate.toLocaleDateString(locale, { weekday: "long" })}
                        </div>
                        <div style={{ marginTop: 2, fontSize: 24, fontWeight: 800, letterSpacing: "-0.035em", lineHeight: 1.05 }}>
                          {dayDate.toLocaleDateString(locale, { day: "numeric", month: "long" })}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openMealCalendarEntry(profileCalendarSelectedDay)}
                        className="no-accent-border"
                        style={{ flex: "none", display: "flex", alignItems: "center", gap: 5, height: 34, padding: "0 13px", borderRadius: 999, background: "rgba(43,211,107,0.14)", border: "1px solid rgba(43,211,107,0.55)", color: "#2bd36b", fontSize: 13, fontWeight: 800 }}
                      >
                        <Plus size={15} strokeWidth={2.6} />
                        {t("Add")}
                      </button>
                    </div>
                    {items.length ? (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 10,
                          padding: "2px 0 4px",
                        }}
                      >
                        {items.map((item) => {
                          const dish = item.imageDish || {};
                          const isRestaurant = String(dish.dishMode || "").toLowerCase() === "restaurant";
                          const accent = isRestaurant ? "#ff4d5e" : "#ffb020";
                          const restaurantName = String(dish?.restaurant?.name || dish?.restaurantName || "").trim();
                          const mealTagLabel = getStoryMealTagLabel(item.storyMealTag, language, { showOther: false });
                          const mealTagOption = getStoryMealTagOption(item.storyMealTag);
                          const hasPhoto = !item.calendarOnly && hasDishMedia(item.imageDish);
                          const timeLabel = item.calendarOnly
                            ? ""
                            : new Date(item.ms).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
                          const subtitle = item.calendarOnly ? t("Calendar only") : isRestaurant ? restaurantName : language === LANGUAGE_IT ? "Ricetta" : "Recipe";
                          const card = (
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 12,
                                height: 84,
                                padding: 6,
                                paddingRight: 12,
                                borderRadius: 20,
                                background: darkMode ? "#161619" : "#fff",
                                border: `1.5px solid ${item.calendarOnly ? (darkMode ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.1)") : accent}`,
                                boxShadow: item.calendarOnly ? "none" : `0 0 18px ${isRestaurant ? "rgba(255,77,94,0.22)" : "rgba(255,176,32,0.2)"}`,
                              }}
                            >
                              <div style={{ position: "relative", width: 72, height: 72, flex: "none", borderRadius: 15, overflow: "hidden", background: "#0d0d0f" }}>
                                {hasPhoto ? (
                                  <img
                                    src={getDishImageUrl(item.imageDish, "thumb")}
                                    alt={item.name}
                                    style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
                                    onError={(event) => {
                                      event.currentTarget.src = DEFAULT_DISH_IMAGE;
                                    }}
                                  />
                                ) : item.calendarOnly ? (
                                  <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "rgba(43,211,107,0.12)", color: "#2bd36b" }}>
                                    <CalendarDays size={26} strokeWidth={1.9} />
                                  </div>
                                ) : (
                                  <div style={{ position: "absolute", inset: 0 }}>
                                    <MiniNoPhotoDishPreview dish={item.imageDish} darkMode={darkMode} />
                                  </div>
                                )}
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {item.name}
                                </div>
                                {subtitle ? (
                                  <div style={{ marginTop: 2, fontSize: 12.5, fontWeight: 700, color: item.calendarOnly ? (darkMode ? "rgba(245,245,247,0.5)" : "rgba(0,0,0,0.45)") : accent, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                    {subtitle}
                                  </div>
                                ) : null}
                                {mealTagLabel || timeLabel ? (
                                  <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                                    {mealTagLabel ? (
                                      <span style={{ padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 800, background: mealTagOption?.bg || "#102818", color: mealTagOption?.text || "#BBF7D0", boxShadow: `0 0 0 1px ${mealTagOption?.color || "#22C55E"}aa`, whiteSpace: "nowrap" }}>
                                        {mealTagLabel}
                                      </span>
                                    ) : null}
                                    {timeLabel ? (
                                      <span style={{ fontSize: 11.5, fontWeight: 700, color: darkMode ? "rgba(245,245,247,0.45)" : "rgba(0,0,0,0.42)" }}>{timeLabel}</span>
                                    ) : null}
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          );
                          const wrapStyle = { display: "block", flex: "none", width: "100%", minWidth: 0, color: "inherit" };
                          return item.calendarOnly || !item.dishId ? (
                            <div key={item.id} style={wrapStyle}>{card}</div>
                          ) : (
                            <Link key={item.id} href={`/dish/${item.dishId}?source=uploaded&mode=single&returnTo=${encodeURIComponent("/profile")}`} style={wrapStyle}>
                              {card}
                            </Link>
                          );
                        })}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openMealCalendarEntry(profileCalendarSelectedDay)}
                        className="no-accent-border"
                        style={{ width: "100%", padding: "26px 16px", borderRadius: 22, border: `1.5px dashed ${darkMode ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.16)"}`, background: "transparent", color: darkMode ? "rgba(245,245,247,0.55)" : "rgba(0,0,0,0.5)", fontSize: 14, fontWeight: 650, textAlign: "center" }}
                      >
                        {t("No calendar entries that day.")}
                      </button>
                    )}
                  </div>
                );
              })() : (
              <div className={`cv-cal-box mt-3 max-h-[22rem] min-h-[16rem] overflow-y-auto rounded-[1rem] border p-3 ${darkMode ? "border-white/10 bg-white/5" : "border-black/8 bg-white/86"}`}>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div className={`text-xs font-bold uppercase tracking-[0.14em] ${darkMode ? "text-white/48" : "text-black/45"}`}>
                    {new Date(`${profileCalendarSelectedDay}T12:00:00`).toLocaleDateString(language === LANGUAGE_IT ? "it-IT" : "en-US", {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => openMealCalendarEntry(profileCalendarSelectedDay)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${
                      darkMode ? "bg-white text-black" : "bg-black text-white"
                    }`}
                  >
                    {profileCalendarSelectedDay === getStoryCalendarKey(Date.now()) ? t("Add today") : t("Add")}
                  </button>
                </div>
                {profileCalendarSelectedItems.length && claudeUIEnabled ? (
                  <div style={{ display: "grid", gridTemplateColumns: profileCalendarSelectedItems.length === 1 ? "1fr" : "1fr 1fr", gap: 10 }}>
                    {profileCalendarSelectedItems.map((item) => {
                      const mealTagLabel = getStoryMealTagLabel(item.storyMealTag, language, { showOther: false });
                      const mealTagOption = getStoryMealTagOption(item.storyMealTag);
                      const single = profileCalendarSelectedItems.length === 1;
                      const hasPhoto = !item.calendarOnly && hasDishMedia(item.imageDish);
                      const timeLabel = item.calendarOnly
                        ? t("Calendar only")
                        : new Date(item.ms).toLocaleTimeString(language === LANGUAGE_IT ? "it-IT" : "en-US", { hour: "2-digit", minute: "2-digit" });
                      const tile = (
                        <div
                          style={{
                            position: "relative",
                            aspectRatio: single ? "16 / 10" : "4 / 5",
                            borderRadius: 18,
                            overflow: "hidden",
                            background: darkMode ? "#1c1c1f" : "#efe9dd",
                            boxShadow: darkMode ? "0 0 0 1px rgba(255,255,255,0.08)" : "0 0 0 1px rgba(0,0,0,0.06)",
                          }}
                        >
                          {hasPhoto ? (
                            <img
                              src={getDishImageUrl(item.imageDish, single ? "card" : "thumb")}
                              alt={item.name}
                              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
                              onError={(event) => {
                                event.currentTarget.src = DEFAULT_DISH_IMAGE;
                              }}
                            />
                          ) : item.calendarOnly ? (
                            <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "radial-gradient(circle at 30% 20%, rgba(255,176,32,0.28), transparent 60%)", color: "#ffb020" }}>
                              <CalendarDays size={34} />
                            </div>
                          ) : (
                            <div style={{ position: "absolute", inset: 0 }}>
                              <MiniNoPhotoDishPreview dish={item.imageDish} darkMode={darkMode} />
                            </div>
                          )}
                          <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.25) 42%, rgba(0,0,0,0) 65%)" }} />
                          {mealTagLabel ? (
                            <span
                              style={{
                                position: "absolute",
                                top: 9,
                                left: 9,
                                padding: "4px 9px",
                                borderRadius: 999,
                                fontSize: 11,
                                fontWeight: 800,
                                background: mealTagOption?.bg || "#102818",
                                color: mealTagOption?.text || "#BBF7D0",
                                boxShadow: `0 0 0 1px ${mealTagOption?.color || "#22C55E"}99, 0 4px 12px rgba(0,0,0,0.35)`,
                              }}
                            >
                              {mealTagLabel}
                            </span>
                          ) : null}
                          <div style={{ position: "absolute", left: 11, right: 11, bottom: 10, color: "#fff" }}>
                            <div style={{ fontSize: single ? 17 : 14, fontWeight: 800, lineHeight: 1.15, letterSpacing: "-0.01em", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", textShadow: "0 1px 4px rgba(0,0,0,0.5)" }}>
                              {item.name}
                            </div>
                            <div style={{ marginTop: 3, fontSize: 11, fontWeight: 650, opacity: 0.72 }}>{timeLabel}</div>
                          </div>
                        </div>
                      );
                      return item.calendarOnly || !item.dishId ? (
                        <div key={item.id}>{tile}</div>
                      ) : (
                        <Link key={item.id} href={`/dish/${item.dishId}?source=uploaded&mode=single&returnTo=${encodeURIComponent("/profile")}`} style={{ display: "block" }}>
                          {tile}
                        </Link>
                      );
                    })}
                  </div>
                ) : profileCalendarSelectedItems.length ? (
                  <div className="space-y-2">
                    {profileCalendarSelectedItems.map((item) => {
                      const mealTagLabel = getStoryMealTagLabel(item.storyMealTag, language, { showOther: false });
                      const mealTagOption = getStoryMealTagOption(item.storyMealTag);
                      const content = (
                        <>
                          {item.calendarOnly ? (
                            <div className={`flex h-20 w-20 shrink-0 items-center justify-center rounded-[1rem] ${darkMode ? "bg-white/10 text-white" : "bg-black/8 text-black"}`}>
                              <CalendarDays size={28} />
                            </div>
                          ) : hasDishMedia(item.imageDish) ? (
                            <img
                              src={getDishImageUrl(item.imageDish, "thumb")}
                              alt={item.name}
                              className="h-20 w-20 shrink-0 rounded-[1rem] object-cover"
                              onError={(event) => {
                                event.currentTarget.src = DEFAULT_DISH_IMAGE;
                              }}
                            />
                          ) : (
                            <div className="h-20 w-20 shrink-0 overflow-hidden rounded-[1rem]">
                              <MiniNoPhotoDishPreview dish={item.imageDish} darkMode={darkMode} />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className={`truncate text-base font-semibold ${darkMode ? "text-white" : "text-black"}`}>{item.name}</div>
                            <div className={`mt-1 text-xs ${darkMode ? "text-white/45" : "text-black/45"}`}>
                              {mealTagLabel ? (
                                <span
                                  className="inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold normal-case tracking-0"
                                  style={{
                                    backgroundColor: mealTagOption?.bg || "#102818",
                                    borderColor: `${mealTagOption?.color || "#22C55E"}BF`,
                                    color: mealTagOption?.text || "#BBF7D0",
                                  }}
                                >
                                  {mealTagLabel}
                                </span>
                              ) : (
                                item.calendarOnly
                                  ? t("Calendar only")
                                  : new Date(item.ms).toLocaleTimeString(language === LANGUAGE_IT ? "it-IT" : "en-US", {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })
                              )}
                            </div>
                          </div>
                        </>
                      );
                      const rowClassName = `flex items-center gap-3 rounded-[1rem] p-3 ${darkMode ? "bg-black/24" : "bg-[#F7F2E8]"}`;
                      return item.calendarOnly || !item.dishId ? (
                        <div key={item.id} className={rowClassName}>
                          {content}
                        </div>
                      ) : (
                        <Link
                          key={item.id}
                          href={`/dish/${item.dishId}?source=uploaded&mode=single&returnTo=${encodeURIComponent("/profile")}`}
                          className={rowClassName}
                        >
                          {content}
                        </Link>
                      );
                    })}
                  </div>
                ) : (
                  <div className={`flex h-20 items-center justify-center rounded-[1rem] text-center text-sm ${darkMode ? "bg-black/20 text-white/45" : "bg-[#F7F2E8] text-black/45"}`}>
                    {t("No calendar entries that day.")}
                  </div>
                )}
              </div>
              )}
            </motion.div>
          </motion.div>
        ) : null}
        {mealCalendarEntryOpen ? (
          <motion.div
            className="fixed inset-0 z-[105] flex items-start justify-center overflow-y-auto bg-black/55 px-4 pb-[42dvh] pt-[12dvh] backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMealCalendarEntryOpen(false)}
          >
            <motion.div
              className={`w-full max-w-sm rounded-[1.5rem] border p-4 shadow-2xl ${
                darkMode ? "border-white/12 bg-[#101010] text-white" : "border-black/10 bg-white text-black"
              }`}
              initial={{ scale: 0.98, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.98, opacity: 0 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-4 flex items-start justify-between gap-4">
                <div>
                  <div className={`text-[11px] font-semibold uppercase tracking-[0.18em] ${darkMode ? "text-white/42" : "text-black/38"}`}>
                    {new Date(`${profileCalendarSelectedDay}T12:00:00`).toLocaleDateString(language === LANGUAGE_IT ? "it-IT" : "en-US", {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                    })}
                  </div>
                  <h3 className="mt-2 text-2xl font-semibold leading-tight">{t("Write what you ate")}</h3>
                  <p className={`mt-1 text-sm ${darkMode ? "text-white/54" : "text-black/54"}`}>
                    {t("This will not post a story.")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMealCalendarEntryOpen(false)}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${darkMode ? "border-white/12 bg-white/8 text-white/70" : "border-black/10 bg-white text-black/55"}`}
                  aria-label="Close calendar entry"
                >
                  <X size={15} />
                </button>
              </div>
              <label className={`mb-2 block text-xs font-bold uppercase tracking-[0.14em] ${darkMode ? "text-white/45" : "text-black/45"}`}>
                {t("What did you eat?")}
              </label>
              <input
                value={mealCalendarEntryName}
                onChange={(event) => setMealCalendarEntryName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") saveMealCalendarEntry();
                }}
                className={`w-full rounded-[1rem] border px-4 py-3 text-base font-semibold outline-none ${
                  darkMode ? "border-white/12 bg-white/8 text-white placeholder:text-white/28" : "border-black/10 bg-[#F7F5EF] text-black placeholder:text-black/28"
                }`}
                placeholder={t("Dish name")}
                autoFocus
              />
              <button
                type="button"
                disabled={!mealCalendarEntryName.trim() || mealCalendarEntrySaving}
                onClick={saveMealCalendarEntry}
                className={`mt-4 w-full rounded-full px-4 py-3 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  darkMode ? "bg-white text-black" : "bg-black text-white"
                }`}
              >
                {mealCalendarEntrySaving ? t("Saving...") : t("Save to calendar")}
              </button>
            </motion.div>
          </motion.div>
        ) : null}
        <StoryMealTagModal
          open={Boolean(storyMealTagDish) || mealCalendarEntryNeedsTag}
          onClose={() => {
            setStoryMealTagDish(null);
            setMealCalendarEntryNeedsTag(false);
          }}
          onSelect={(tag) => {
            if (storyMealTagDish) {
              publishDishCardToStory(tag);
              return;
            }
            saveMealCalendarEntry(tag);
          }}
          language={language}
          darkMode={darkMode}
        />
        {profileMapOpen ? (
          <motion.div
            className="fixed inset-0 z-[90] flex items-start justify-center bg-black/45 px-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] pt-[calc(var(--app-top-nav-offset)+0.55rem)] backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setProfileMapOpen(false)}
          >
            <motion.div
              className="mx-auto flex h-[calc(100dvh-var(--app-top-nav-offset)-env(safe-area-inset-bottom,0px)-2rem)] max-h-[calc(100dvh-var(--app-top-nav-offset)-env(safe-area-inset-bottom,0px)-2rem)] w-full max-w-[46rem] flex-col overflow-hidden"
              initial={{ scale: 0.98, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.98, opacity: 0 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-2 flex items-center justify-between gap-3 px-1 text-white">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/48">
                    Profile map
                  </div>
                  <h3 className="mt-1.5 text-[1.45rem] leading-none font-semibold text-white">
                    Restaurants you&apos;ve pinned
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setProfileMapOpen(false)}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/16 bg-white/12 text-white shadow-[0_10px_24px_rgba(0,0,0,0.18)] backdrop-blur-md"
                  aria-label="Close profile map"
                >
                  <X size={16} />
                </button>
              </div>
              <RestaurantMapView
                hideAvatars={claudeUIEnabled}
                groups={personalMapGroups}
                enableSavedFilter={savedOnlyRestaurantGroups.length > 0}
                currentLocation={currentLocation}
                className="h-full min-h-0 flex-1 max-h-none"
                emptyTitle="No restaurant dishes yet"
                emptyText="Restaurant-mode dishes with a selected place will show up here."
                dishHrefBuilder={(dish) => `/dish/${dish.id}?source=uploaded&mode=single&returnTo=${encodeURIComponent("/profile?list=uploaded")}`}
                onDishSelect={setProfileMapDish}
              />
            </motion.div>
            {profileMapDish ? (
              <div
                className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-black/72 px-4 py-[calc(var(--app-top-nav-offset)+0.75rem)] backdrop-blur-sm"
                onClick={(event) => {
                  event.stopPropagation();
                  setProfileMapDish(null);
                }}
              >
                <div
                  className="flex w-full max-w-[29rem] flex-col"
                  onClick={(event) => event.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => setProfileMapDish(null)}
                    className="no-accent-border mb-3 flex h-11 w-11 items-center justify-center self-end rounded-full bg-white/12 text-white shadow-[0_10px_28px_rgba(0,0,0,0.28)] backdrop-blur-md"
                    aria-label="Close dish"
                  >
                    <X size={19} />
                  </button>
                  <div className="relative h-[min(78dvh,42rem)] w-full">
                    <SwipeDeck
                      dishes={[profileMapDish]}
                      fitHeight
                      trackSwipes={false}
                      onAction={handleProfileMapDishAction}
                      actionLabel="+"
                      actionClassName="add-action-btn w-14 h-14 text-[36px]"
                      actionToast="Added to DishList"
                      dismissOnAction={false}
                      currentUser={user}
                    />
                  </div>
                </div>
              </div>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>

      {shoppingListItems.length > 0 && showingDishlistOverview && claudeUIEnabled ? (
        <Link
          href="/shopping-list"
          aria-label="Open shopping list"
          className="no-accent-border fixed right-4 z-[65]"
          style={{
            bottom: "calc(env(safe-area-inset-bottom, 0px) + 4.1rem + 22px)",
            display: "flex",
            alignItems: "center",
            gap: 10,
            height: 52,
            padding: "0 16px 0 7px",
            borderRadius: 999,
            background: "rgba(16,16,19,0.88)",
            border: "1px solid rgba(43,211,107,0.45)",
            backdropFilter: "blur(18px) saturate(160%)",
            WebkitBackdropFilter: "blur(18px) saturate(160%)",
            color: "#f5f5f7",
            boxShadow: "0 0 26px rgba(43,211,107,0.22), 0 14px 32px rgba(0,0,0,0.5)",
          }}
        >
          <span style={{ width: 38, height: 38, borderRadius: 999, display: "grid", placeItems: "center", background: "#2bd36b", color: "#04140a", boxShadow: "0 4px 14px rgba(43,211,107,0.45)" }}>
            <ShoppingCart size={18} strokeWidth={2.5} />
          </span>
          <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.1 }}>
            <span style={{ fontSize: 14, fontWeight: 750 }}>{t("Shopping list")}</span>
            <span style={{ fontSize: 12, fontWeight: 650, color: "#2bd36b" }}>
              {shoppingListItems.reduce((sum, item) => sum + Math.max(1, Number(item.count || 1)), 0)} {language === "it" ? "ingredienti" : "ingredients"}
            </span>
          </span>
        </Link>
      ) : null}
      {shoppingListItems.length > 0 && showingDishlistOverview && !claudeUIEnabled ? (
        <Link
          href="/shopping-list"
          className="shopping-list-floating-button no-accent-border fixed right-5 z-[65] flex h-16 w-16 items-center justify-center rounded-full bg-[#07140B]/96 text-[#2BD36B] shadow-[0_18px_42px_rgba(0,0,0,0.32)] backdrop-blur-md"
          style={{
            bottom: "calc(var(--app-bottom-nav-height) + 1rem)",
            borderColor: "#2BD36B",
            boxShadow: "0 18px 42px rgba(0,0,0,0.32)",
          }}
          aria-label="Open shopping list"
        >
          <ShoppingCart size={27} strokeWidth={2.2} />
          <span className="no-accent-border absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-[#2BD36B] px-1.5 text-[11px] font-black leading-none text-black">
            {shoppingListItems.reduce((sum, item) => sum + Math.max(1, Number(item.count || 1)), 0)}
          </span>
        </Link>
      ) : null}

      <AnimatePresence>
        {shoppingListOpen ? (
          <motion.div
            className="fixed inset-0 z-[130] flex items-end justify-center bg-black/50 px-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShoppingListOpen(false)}
          >
            <motion.div
              className={`w-full max-w-md overflow-hidden rounded-[2rem] border px-5 pb-5 pt-4 shadow-[0_24px_70px_rgba(0,0,0,0.35)] ${
                darkMode ? "border-[#2BD36B]/28 bg-[#0D120E] text-white" : "border-[#2BD36B]/32 bg-[linear-gradient(180deg,#F7FFF8_0%,#F5F4EC_100%)] text-black"
              }`}
              initial={{ y: 28, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 22, opacity: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 28 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className={`no-accent-border mx-auto mb-4 h-1.5 w-12 rounded-full ${darkMode ? "bg-white/14" : "bg-black/12"}`} />
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#2BD36B]">Shopping</p>
                  <h3 className="mt-1 text-[1.45rem] font-semibold leading-tight">{t("Shopping list")}</h3>
                </div>
                <button
                  type="button"
                  onClick={handleClearShoppingList}
                  className={`rounded-full border px-3 py-2 text-xs font-bold ${
                    darkMode ? "border-[#2BD36B]/28 bg-[#132318] text-[#7AF0A0]" : "border-[#2BD36B]/35 bg-white text-[#168A4A]"
                  }`}
                >
                  {t("Svuota")}
                </button>
              </div>
              <div className="mb-4 flex gap-2">
                <input
                  type="text"
                  value={shoppingIngredientDraft}
                  onChange={(event) => setShoppingIngredientDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    handleAddShoppingIngredient();
                  }}
                  placeholder={t("Aggiungi ingrediente")}
                  className={`min-w-0 flex-1 rounded-full border px-4 py-3 text-[16px] outline-none ${
                    darkMode ? "border-white/12 bg-[#171717] text-white placeholder:text-white/32" : "border-black/8 bg-white text-black placeholder:text-black/35"
                  }`}
                  style={{ fontSize: 16 }}
                />
                <button
                  type="button"
                  onClick={handleAddShoppingIngredient}
                  className="no-accent-border flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#2BD36B] text-black"
                  aria-label="Add ingredient"
                >
                  <Plus size={19} strokeWidth={2.4} />
                </button>
              </div>
              <div className="flex max-h-[46dvh] flex-wrap gap-2 overflow-y-auto pr-1">
                {shoppingListItems.map((item) => {
                  const count = Math.max(1, Number(item.count || 1));
                  return (
                    <span
                      key={item.id}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-semibold leading-none"
                      style={getIngredientPillStyle(item.color || inferIngredientColorId(item.name), darkMode)}
                    >
                      {item.name}
                      {count > 1 ? <span className="font-black">x{count}</span> : null}
                      <button
                        type="button"
                        onClick={() => handleRemoveShoppingIngredient(item)}
                        className="no-accent-border -mr-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/8"
                        aria-label={`Remove ${item.name}`}
                      >
                        <X size={12} strokeWidth={2.4} />
                      </button>
                    </span>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <BottomNav />
    </div>
  );
}

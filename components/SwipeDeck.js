"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  motion,
  AnimatePresence,
  useMotionValue,
  useTransform,
  animate,
} from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, CornerUpRight, Heart, ListPlus, Pencil, Maximize2, X, Users, MessageCircle, ShoppingCart, ChefHat, Languages } from "lucide-react";
import CommentsModal from "./CommentsModal";
import ShareModal from "./ShareModal";
import StoryHistoryModal from "./StoryHistoryModal";
import AppToast from "./AppToast";
import RestaurantMapView from "./RestaurantMapView";
import MapPreview from "./MapPreview";
import { addCommentToDish, deleteCommentThread, getCommentsForDish, getDishLikeState, toggleDishLike } from "../app/lib/firebaseHelpers";
import { DEFAULT_DISH_IMAGE, getDishImageUrl, getDishMediaItems, isDishVideo } from "../app/lib/dishImage";
import { hasDishMedia, isRecipeOnlyDish } from "../app/lib/dishContent";
import { dispatchPushEvent } from "../app/lib/pushClient";
import { DishModeBadge, RestaurantMapIcon } from "./DishModeControls";
import { useLanguage } from "./LanguageProvider";
import { saveCardAspect } from "../app/lib/cardAspect";
import { useClaudeStackEnabled, useClaudeUIEnabled } from "../app/lib/claudeUI";
import {
  applyDishTranslation,
  dishNeedsTranslation,
  isDishTranslationReady,
  isDishTranslationShown,
  prefetchDishTranslations,
  setDishTranslationShown,
  useDishTranslationVersion,
} from "../app/lib/dishTranslation";
import { RatingStars } from "./RatingStars";
import { formatDishPrice } from "../app/lib/dishPrice";
import { getDishIngredientItems, getIngredientColor, getIngredientPillStyle } from "../app/lib/ingredients";
import { hapticError, hapticImpact, hapticSelection, hapticSuccess } from "../app/lib/haptics";

const CARD_LAYOUT_STORAGE_KEY = "dishlist-card-layout";
const CARD_COLORS_STORAGE_KEY = "dishlist-card-colors";

// iPhone only lets a page start a <video> element that a tap has "unlocked". A fresh element is
// created for every card, so swiping (a drag, not a tap) to a new card left it refused. Instead
// the feed uses ONE shared player, unlocked by the first tap anywhere, and moves it into
// whichever card is current. Sound: muted until the first touch, then on.
let deckSoundUnlocked = false;
let sharedDeckVideo = null;
let sharedDeckVideoUnlocked = false;
let sharedDeckVideoOwner = null;

function getSharedDeckVideo() {
  if (typeof document === "undefined") return null;
  if (sharedDeckVideo) return sharedDeckVideo;
  const video = document.createElement("video");
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "true");
  video.setAttribute("webkit-playsinline", "true");
  video.setAttribute("x-webkit-airplay", "deny");
  video.preload = "auto";
  video.controls = false;
  video.disablePictureInPicture = true;
  video.className = "deck-video pointer-events-none absolute inset-0 block h-full w-full object-cover";
  sharedDeckVideo = video;
  return video;
}

function handleDeckUserGesture() {
  const video = getSharedDeckVideo();
  if (!video) return;
  if (!sharedDeckVideoUnlocked) {
    // Calling load()/play() inside a tap is what unlocks the element for later programmatic play.
    sharedDeckVideoUnlocked = true;
    try {
      if (video.getAttribute("src")) {
        video.play?.().catch(() => {});
      } else {
        video.load();
      }
    } catch {}
  }
  if (!deckSoundUnlocked) {
    deckSoundUnlocked = true;
    if (!video.paused) {
      try {
        video.muted = false;
        video.volume = 1;
      } catch {}
    }
  }
}

if (typeof window !== "undefined") {
  ["touchend", "pointerup", "click", "keydown"].forEach((type) => {
    window.addEventListener(type, handleDeckUserGesture, { capture: true, passive: true });
  });
}

function unlockDeckSound() {
  handleDeckUserGesture();
}

// Plays only while it's the active card AND on screen AND the app is visible; otherwise the card
// shows a paused first frame. If iPhone still refuses, a play button appears (one tap starts it).
function DeckAutoplayVideo({
  src,
  className = "",
  onVideoRef = null,
  active = false,
  poster = "",
}) {
  const containerRef = useRef(null);
  const stillRef = useRef(null);
  const ownerToken = useRef({});
  const [onScreen, setOnScreen] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const [blocked, setBlocked] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setOnScreen(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setOnScreen(Boolean(entry?.isIntersecting) && entry.intersectionRatio >= 0.55),
      { threshold: [0, 0.55, 1] }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const update = () => setPageVisible(!document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  const shouldPlay = Boolean(active && onScreen && pageVisible && src);

  const startPlayback = useCallback((fromTap = false) => {
    const container = containerRef.current;
    const video = getSharedDeckVideo();
    if (!container || !video || !src) return;
    if (fromTap) handleDeckUserGesture();
    sharedDeckVideoOwner = ownerToken.current;
    if (video.parentNode !== container) container.appendChild(video);
    if (video.getAttribute("src") !== src) {
      video.setAttribute("src", src);
      try {
        video.load();
      } catch {}
    }
    video.muted = !deckSoundUnlocked;
    const onPlaying = () => {
      if (sharedDeckVideoOwner !== ownerToken.current) return;
      setPlaying(true);
      setBlocked(false);
    };
    video.addEventListener("playing", onPlaying, { once: true });
    const playPromise = video.play?.();
    if (!playPromise?.catch) return;
    playPromise
      .then(onPlaying)
      .catch(() => {
        if (sharedDeckVideoOwner !== ownerToken.current) return;
        if (!video.muted) {
          video.muted = true;
          video.play?.().then(onPlaying).catch(() => {
            if (sharedDeckVideoOwner === ownerToken.current) setBlocked(true);
          });
          return;
        }
        setBlocked(true);
      });
  }, [src]);

  useEffect(() => {
    const video = getSharedDeckVideo();
    if (!shouldPlay) {
      if (video && sharedDeckVideoOwner === ownerToken.current) {
        try {
          video.pause();
        } catch {}
        video.remove();
        sharedDeckVideoOwner = null;
      }
      setPlaying(false);
      setBlocked(false);
      return undefined;
    }
    startPlayback(false);
    return undefined;
  }, [shouldPlay, startPlayback]);

  useEffect(() => () => {
    const video = sharedDeckVideo;
    if (video && sharedDeckVideoOwner === ownerToken.current) {
      try {
        video.pause();
      } catch {}
      video.remove();
      sharedDeckVideoOwner = null;
    }
  }, []);

  useEffect(() => {
    if (typeof onVideoRef !== "function") return undefined;
    onVideoRef(stillRef.current);
    return () => onVideoRef(null);
  }, [onVideoRef, src]);

  return (
    <div ref={containerRef} className={`relative h-full w-full overflow-hidden ${className}`}>
      {/* Still first frame (never plays) shown until the shared player is running here. */}
      <video
        ref={stillRef}
        src={src ? `${src.split("#")[0]}#t=0.001` : undefined}
        poster={poster || undefined}
        className="deck-video pointer-events-none absolute inset-0 block h-full w-full object-cover"
        muted
        playsInline
        webkit-playsinline="true"
        preload="metadata"
        controls={false}
        disablePictureInPicture
        style={{ opacity: playing ? 0 : 1 }}
        onPlay={(event) => event.currentTarget.pause()}
      />
      {blocked && active ? (
        <button
          type="button"
          data-no-drag="true"
          aria-label="Play video"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            event.preventDefault();
            startPlayback(true);
          }}
          className="no-accent-border pointer-events-auto absolute left-1/2 top-1/2 z-[30] grid h-20 w-20 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full"
          style={{ background: "rgba(0,0,0,0.5)", border: "1.5px solid rgba(255,255,255,0.35)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)" }}
        >
          <svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5-11-6.5z" fill="#fff" /></svg>
        </button>
      ) : null}
    </div>
  );
}

function isRestaurantDish(dish) {
  return String(dish?.dishMode || "").trim().toLowerCase() === "restaurant";
}

function getSafeRestaurantLabel(dish) {
  return typeof dish?.restaurant?.name === "string" ? dish.restaurant.name.trim() : "";
}

function getSafeRestaurantPlaceId(dish) {
  return typeof dish?.restaurant?.placeId === "string" ? dish.restaurant.placeId.trim() : "";
}

function getRestaurantGoogleMapsUrl(restaurant = {}) {
  const placeId = String(restaurant.placeId || "").trim();
  const name = String(restaurant.name || "").trim();
  const address = String(restaurant.address || "").trim();
  const lat = Number(restaurant.lat);
  const lng = Number(restaurant.lng);
  if (placeId) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name || address || "Restaurant")}&query_place_id=${encodeURIComponent(placeId)}`;
  }
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
  }
  if (name || address) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([name, address].filter(Boolean).join(", "))}`;
  }
  return "";
}

function formatDeckDishes(dishes = []) {
  return dishes.map((dish, index) => ({
    ...dish,
    _key: dish.id || `${dish.owner || "local"}-${dish.name || "dish"}-${index}`,
  }));
}

function getRelativeUploadTime(value) {
  const rawDate = value?.toDate?.() || value;
  const date = rawDate instanceof Date ? rawDate : rawDate ? new Date(rawDate) : null;
  const time = date?.getTime?.();
  if (!time || Number.isNaN(time)) return "";
  const diffSeconds = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (diffSeconds < 60) return "now";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

const preloadedMedia = new Set();
const preloadingMedia = new Map();

function preloadDeckImage(src) {
  if (!src || src === DEFAULT_DISH_IMAGE || preloadedMedia.has(src)) return Promise.resolve();
  if (preloadingMedia.has(src)) return preloadingMedia.get(src);
  if (typeof window === "undefined" || typeof Image === "undefined") return Promise.resolve();

  const promise = new Promise((resolve) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = async () => {
      try {
        await image.decode?.();
      } catch {}
      preloadedMedia.add(src);
      resolve();
    };
    image.onerror = () => resolve();
    image.src = src;
    if (image.complete && image.naturalWidth > 0) {
      preloadedMedia.add(src);
      resolve();
    }
  }).finally(() => {
    preloadingMedia.delete(src);
  });

  preloadingMedia.set(src, promise);
  return promise;
}

// TikTok-style filled comment bubble with three dots.
function splitRecipeSteps(text = "") {
  const clean = String(text || "").replace(/\r/g, "").trim();
  if (!clean) return [];
  let parts = clean.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  if (parts.length === 1 && parts[0].length > 140) {
    parts = parts[0].split(/(?<=[.!?])\s+(?=[A-ZÀ-ÖØ-Þ0-9])/).map((line) => line.trim()).filter(Boolean);
  }
  return parts.map((line) => line.replace(/^(\d+\s*[.)\-:]|[-•*·])\s*/, "").trim()).filter(Boolean);
}

function CommentDotsIcon({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M12 2.6c5.4 0 9.6 3.75 9.6 8.6s-4.2 8.6-9.6 8.6c-1.1 0-2.17-.16-3.16-.46l-3.68 1.94c-.5.26-1.08-.16-.98-.72l.58-3.22C3.15 15.8 2.4 13.6 2.4 11.2 2.4 6.35 6.6 2.6 12 2.6z" />
      <circle cx="7.9" cy="11.2" r="1.45" fill="#141416" />
      <circle cx="12" cy="11.2" r="1.45" fill="#141416" />
      <circle cx="16.1" cy="11.2" r="1.45" fill="#141416" />
    </svg>
  );
}

// TikTok-style filled "share" arrow.
function ShareArrowIcon({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M13.2 4.2c0-.62.73-.95 1.2-.55l7.1 6.08c.35.3.35.84 0 1.14l-7.1 6.08c-.47.4-1.2.07-1.2-.55v-3.25c-4.6 0-7.55 1.35-9.7 4.6-.3.45-1 .2-.92-.34.75-5.25 3.7-8.86 10.62-9.73V4.2z" />
    </svg>
  );
}

// Claude: the "add" cue drawn ON the card. While dragging right it builds with the drag
// (green edge glow, tint, plus badge spinning in); past the swipe threshold it locks in.
// On release the flying card carries the full cue plus a confetti pop, so it all leaves together.
const ADD_CUE_PARTICLES = Array.from({ length: 14 }, (_, index) => {
  const angle = (index / 14) * Math.PI * 2 + (index % 2 ? 0.2 : -0.1);
  const radius = 96 + (index % 3) * 22;
  return {
    x: Math.cos(angle) * radius,
    y: Math.sin(angle) * radius,
    size: index % 4 === 0 ? 9 : index % 3 === 0 ? 5 : 7,
    rect: index % 5 === 2,
    color: ["#2BD36B", "#FFB800", "#FFFFFF", "#7CF2AE"][index % 4],
  };
});

function ClaudeAddCue({ dragX = null, full = false, lock = 88, label = "" }) {
  const fallback = useMotionValue(lock);
  const source = dragX || fallback;
  const tintOpacity = useTransform(source, [0, 30, lock], [0, 0.15, 1]);
  const badgeOpacity = useTransform(source, [0, 25, lock * 0.6], [0, 0.4, 1]);
  const badgeScale = useTransform(source, [0, lock, lock + 60], [0.35, 1, 1.12]);
  const badgeRotate = useTransform(source, [0, lock], [-120, 0]);
  const ringScale = useTransform(source, [0, lock], [0.5, 1]);
  const ringOpacity = useTransform(source, [lock * 0.7, lock], [0, 1]);
  const labelOpacity = useTransform(source, [lock * 0.6, lock], [0, 1]);
  const labelY = useTransform(source, [lock * 0.6, lock], [10, 0]);
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" style={{ borderRadius: "inherit" }}>
      <motion.div
        className="absolute inset-0"
        style={{
          opacity: full ? 1 : tintOpacity,
          background: "linear-gradient(90deg, rgba(43,211,107,0) 0%, rgba(43,211,107,0.16) 45%, rgba(43,211,107,0.5) 100%)",
          boxShadow: "inset 0 0 0 3px rgba(43,211,107,0.95), inset 0 0 70px rgba(43,211,107,0.6)",
          borderRadius: "inherit",
        }}
      />
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="relative" style={{ width: 0, height: 0 }}>
          <motion.span
            className="absolute rounded-full"
            style={{
              width: 150,
              height: 150,
              left: -75,
              top: -75,
              border: "2px solid rgba(43,211,107,0.85)",
              boxShadow: "0 0 26px rgba(43,211,107,0.5)",
              scale: full ? 1 : ringScale,
              opacity: full ? 1 : ringOpacity,
            }}
            animate={full ? { scale: [1, 1.9], opacity: [1, 0] } : undefined}
            transition={full ? { duration: 0.5, ease: [0.16, 0.84, 0.3, 1] } : undefined}
          />
          {full
            ? ADD_CUE_PARTICLES.map((particle, index) => (
                <motion.span
                  key={index}
                  className="absolute"
                  style={{
                    width: particle.size,
                    height: particle.rect ? particle.size * 1.9 : particle.size,
                    left: -particle.size / 2,
                    top: -particle.size / 2,
                    borderRadius: particle.rect ? 3 : 999,
                    background: particle.color,
                    boxShadow: `0 0 10px ${particle.color}`,
                  }}
                  initial={{ x: 0, y: 0, scale: 0.3, opacity: 0 }}
                  animate={{ x: particle.x, y: particle.y, scale: [0.3, 1.1, 0.7], opacity: [0, 1, 0], rotate: particle.rect ? 150 : 0 }}
                  transition={{ duration: 0.55, ease: [0.12, 0.8, 0.32, 1] }}
                />
              ))
            : null}
          <motion.div
            className="absolute grid place-items-center rounded-full"
            style={{
              width: 112,
              height: 112,
              left: -56,
              top: -56,
              background: "radial-gradient(circle at 32% 26%, #8CFFBE 0%, #2BD36B 46%, #0C8C45 100%)",
              border: "2px solid rgba(255,255,255,0.6)",
              boxShadow: "0 0 0 7px rgba(43,211,107,0.22), 0 18px 46px rgba(43,211,107,0.6), inset 0 2px 0 rgba(255,255,255,0.45)",
              opacity: full ? 1 : badgeOpacity,
              scale: full ? 1.12 : badgeScale,
              rotate: full ? 0 : badgeRotate,
            }}
            animate={full ? { scale: [1.12, 1.28, 1.15] } : undefined}
            transition={full ? { duration: 0.32, ease: [0.2, 0.9, 0.3, 1.2] } : undefined}
          >
            <Plus size={58} strokeWidth={3} color="#ffffff" style={{ filter: "drop-shadow(0 2px 4px rgba(0,80,40,0.45))" }} />
          </motion.div>
        </div>
        {label ? (
          <motion.div
            className="absolute"
            style={{
              top: "calc(50% + 74px)",
              padding: "8px 15px",
              borderRadius: 999,
              background: "rgba(10,10,11,0.78)",
              border: "1px solid rgba(43,211,107,0.6)",
              color: "#fff",
              fontSize: 14,
              fontWeight: 800,
              letterSpacing: "-0.01em",
              boxShadow: "0 10px 30px rgba(0,0,0,0.45), 0 0 18px rgba(43,211,107,0.3)",
              whiteSpace: "nowrap",
              opacity: full ? 1 : labelOpacity,
              y: full ? 0 : labelY,
            }}
          >
            + {label}
          </motion.div>
        ) : null}
      </div>
    </div>
  );
}

// TikTok layout heart: liked = one solid colour, no outline, same dark shadow as the other
// buttons (clean like TikTok). Shared by live and preview cards.
const STACK_LIKED_RECIPE = "#FFC21A";
const STACK_LIKED_RESTAURANT = "#FF3B4E";
function getStackHeartProps(liked, isRestaurant) {
  if (!liked) {
    return { strokeWidth: 2.2, className: "text-white", fill: "currentColor", color: "currentColor" };
  }
  const accent = isRestaurant ? STACK_LIKED_RESTAURANT : STACK_LIKED_RECIPE;
  return { strokeWidth: 2.2, className: "cv-heart-liked", fill: accent, color: accent };
}

// Live card overlay blocks are promoted to their own GPU layers with these exact styles; the
// preview copies must use them too, or iOS renders shadows/blurred pills differently.
const PREVIEW_LAYER_STYLE = { backfaceVisibility: "hidden", transform: "translateZ(0)", willChange: "transform, opacity" };

const SwipeDeck = forwardRef(function SwipeDeck({
  dishes,
  onSwiped,
  onDeckEmpty,
  loadMoreDishes,
  hasMore,
  loadingMore,
  onResetFeed,
  onAction,
  onRightSwipe,
  onSavesPress,
  onShoppingListAction,
  onTertiaryAction,
  actionOnRightSwipe = true,
  dismissOnAction = true,
  onSecondaryAction,
  dismissOnTertiaryAction = false,
  dismissOnSecondaryAction = true,
  actionLabel = "+",
  secondaryActionLabel,
  tertiaryActionLabel,
  actionClassName,
  secondaryActionClassName,
  tertiaryActionClassName,
  movePrimaryActionToTopRight = false,
  actionToast,
  secondaryActionToast,
  rightSwipeToast = "Aggiunto al profilo",
  rightSwipeErrorToast = "Action failed",
  trackSwipes = true,
  onAuthRequired,
  preserveContinuity = true,
  initialIndex = 0,
  advanceOnAnySwipe = false,
  disabled = false,
  currentUser = null,
  onCardViewed,
  onIndexChange,
  fitHeight = false,
  recordCardShape = false,
  disableSwipeGestures = false,
  storyPushStatsByDish = {},
  showStoryHistoryCounter = false,
}, ref) {
  const router = useRouter();
  const { darkMode, t, language } = useLanguage();
  const appLanguage = language === "it" ? "it" : "en";
  const translationVersion = useDishTranslationVersion();
  const claudeUI = useClaudeUIEnabled();
  // "Claude TikTok": vertical side buttons, mode pill top-right, text at the bottom.
  const claudeStack = useClaudeStackEnabled();
  const claudeStackRef = useRef(claudeStack);
  claudeStackRef.current = claudeStack;
  const stackTitleRef = useRef(null);
  const [stackTitleExpanded, setStackTitleExpanded] = useState(false);
  const [stackTitleClamped, setStackTitleClamped] = useState(false);
  const [cardLayout, setCardLayout] = useState(() => {
    if (typeof window === "undefined") return "square";
    return window.localStorage.getItem(CARD_LAYOUT_STORAGE_KEY) === "full" ? "full" : "square";
  });
  const [coloredCardsEnabled, setColoredCardsEnabled] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(CARD_COLORS_STORAGE_KEY) === "1";
  });
  const SWIPE_EJECT_THRESHOLD = 88;
  const SWIPE_EJECT_VELOCITY = 680;
  const SWIPE_PROJECTED_THRESHOLD = 128;
  const SWIPE_MIN_ACTUAL_TRAVEL = 52;
  const initialDeck = formatDeckDishes(dishes);
  const initialDeckIndex = initialDeck.length > 0 ? Math.max(0, Math.min(initialIndex, initialDeck.length - 1)) : 0;

  const [deck, setDeck] = useState(() => initialDeck);
  const [currentIndex, setCurrentIndex] = useState(() => initialDeckIndex);
  const [deckInitialized, setDeckInitialized] = useState(() => initialDeck.length > 0);
  const [deckEmpty, setDeckEmpty] = useState(() => initialDeck.length === 0);
  const [toast, setToast] = useState("");
  const [toastVariant, setToastVariant] = useState("success");
  const [showRecipe, setShowRecipe] = useState(false);
  const [isEjecting, setIsEjecting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [outgoingSwipe, setOutgoingSwipe] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [secondaryActionLoading, setSecondaryActionLoading] = useState(false);
  const [tertiaryActionLoading, setTertiaryActionLoading] = useState(false);
  const [shoppingActionLoading, setShoppingActionLoading] = useState(false);
  const [shoppingCartBurstId, setShoppingCartBurstId] = useState(0);
  const [promotedCardMotionLocked, setPromotedCardMotionLocked] = useState(false);
  const [scrollPanelActive, setScrollPanelActive] = useState(false);
  const [recipeTab, setRecipeTab] = useState("ingredients");
  const [recipePanelModal, setRecipePanelModal] = useState(null);
  const [descriptionModalOpen, setDescriptionModalOpen] = useState(false);
  const [descriptionTruncated, setDescriptionTruncated] = useState(false);
  const [noRecipeNoticeOpen, setNoRecipeNoticeOpen] = useState(false);
  const [recipePanelOverflow, setRecipePanelOverflow] = useState({
    ingredients: false,
    method: false,
  });
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [comments, setComments] = useState([]);
  const [dishCommentCountRaw, setDishCommentCountRaw] = useState(0);
  // Per-dish like/comment info, fetched ahead for the next card so it renders
  // exactly like it will once it becomes the current card.
  const [socialById, setSocialById] = useState({});
  const [socialOwnerId, setSocialOwnerId] = useState("");
  const socialLoadingRef = useRef(new Set());
  const [previewTitleClampedById, setPreviewTitleClampedById] = useState({});
  const [recipeCommentCount, setRecipeCommentCount] = useState(0);
  const [recipePreviewComment, setRecipePreviewComment] = useState(null);
  const [dishLikeCountRaw, setDishLikeCount] = useState(0);
  const [dishLikedRaw, setDishLiked] = useState(false);
  const [dishLikeSaving, setDishLikeSaving] = useState(false);
  const [commentsScope, setCommentsScope] = useState("dish");
  const [newComment, setNewComment] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [storyHistoryOpen, setStoryHistoryOpen] = useState(false);
  const [mediaIndexByCardKey, setMediaIndexByCardKey] = useState({});
  const [zoomMedia, setZoomMedia] = useState(null);
  const [zoomTransform, setZoomTransform] = useState({ scale: 1, x: 0, y: 0 });
  const mediaPinchRef = useRef({ startDistance: 0, opened: false, suppressClickUntil: 0 });
  const zoomGestureRef = useRef({ distance: 0, scale: 1, x: 0, y: 0, point: null });
  const ingredientsPanelRef = useRef(null);
  const methodPanelRef = useRef(null);
  const descriptionRef = useRef(null);
  const currentCardShellRef = useRef(null);
  const topMetadataRef = useRef(null);
  const bottomMetadataRef = useRef(null);
  const [shareDish, setShareDish] = useState(null);
  const [bottomMetadataHeight, setBottomMetadataHeight] = useState(0);
  const nextCardShellRef = useRef(null);
  const nextTopMetadataRef = useRef(null);
  const nextBottomMetadataRef = useRef(null);
  const compactMediaBoundsByCardRef = useRef(new Map());
  const [compactMediaBounds, setCompactMediaBounds] = useState({ top: 112, bottom: 180 });
  const [nextCompactMediaBounds, setNextCompactMediaBounds] = useState({ top: 112, bottom: 180 });
  const [compactMediaMeasured, setCompactMediaMeasured] = useState(false);
  const [nextCompactMediaMeasured, setNextCompactMediaMeasured] = useState(false);
  const scrollPanelActiveRef = useRef(false);
  const currentVideoRef = useRef(null);
  const nextVideoRef = useRef(null);
  const mediaUnlockedRef = useRef(false);
  const mediaUnlockInFlightRef = useRef(false);
  const cardBackTapRef = useRef(null);
  const cardBackTapCancelledRef = useRef(false);
  const cardSidePreferenceRef = useRef(new Map());
  const autoResetRequestedRef = useRef(false);
  const dragTiltFactorRef = useRef(0);
  const outgoingClearedRef = useRef(false);
  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);
  const cardRotate = useMotionValue(0);
  const finishOutgoingSwipe = useCallback(() => {
    if (outgoingClearedRef.current) return;
    outgoingClearedRef.current = true;
    setOutgoingSwipe(null);
    setPromotedCardMotionLocked(false);
    setIsEjecting(false);
    setIsDragging(false);
  }, []);
  const resetDragPosition = useCallback(() => {
    dragX.stop();
    dragY.stop();
    cardRotate.stop();
    dragX.set(0);
    dragY.set(0);
    cardRotate.set(0);
    dragTiltFactorRef.current = 0;
    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => {
        dragX.stop();
        dragY.stop();
        cardRotate.stop();
        dragX.set(0);
        dragY.set(0);
        cardRotate.set(0);
      });
    }
  }, [cardRotate, dragX, dragY]);
  const updateDragTiltFactor = useCallback((event) => {
    const target = event.target;
    if (
      typeof Element !== "undefined" &&
      target instanceof Element &&
      target.closest("[data-no-drag='true']")
    ) {
      dragTiltFactorRef.current = 0;
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const centerY = rect.top + rect.height / 2;
    const halfHeight = Math.max(1, rect.height / 2);
    const fromCenter = (event.clientY - centerY) / halfHeight;
    const distance = Math.min(1, Math.abs(fromCenter));
    const rawFactor = fromCenter === 0 ? 0 : Math.sign(-fromCenter) * Math.min(1, Math.max(0.38, distance * 1.35));
    dragTiltFactorRef.current = rawFactor;
  }, []);
  const updateDragRotation = useCallback(() => {
    const x = dragX.get();
    const rotate = (x / 170) * 18 * dragTiltFactorRef.current;
    cardRotate.set(Math.max(-18, Math.min(18, rotate)));
  }, [cardRotate, dragX]);
  const swipeAddEnabled = actionLabel === "+" && typeof onAction === "function";
  const rightCueOpacity = useTransform(dragX, [0, 50, 160], [0, 0.25, 0.75]);
  const leftCueOpacity = useTransform(dragX, [0, -50, -160], [0, 0.25, 0.75]);
  const rightCueScale = useTransform(dragX, [0, 50, 160], [0.7, 0.9, 1.1]);
  const leftCueScale = useTransform(dragX, [0, -50, -160], [0.7, 0.9, 1.1]);
  const normalizedDishLink = useMemo(() => {
    const rawLink = deck[currentIndex]?.dishLink?.trim();
    if (!rawLink) return "";
    return /^https?:\/\//i.test(rawLink) ? rawLink : `https://${rawLink}`;
  }, [deck, currentIndex]);

  useEffect(() => {
    setStackTitleExpanded(false);
  }, [currentIndex]);

  useLayoutEffect(() => {
    const el = stackTitleRef.current;
    if (!claudeStack || !el || stackTitleExpanded) return undefined;
    const measure = () => setStackTitleClamped(el.scrollHeight - el.clientHeight > 2);
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  });

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const readLayout = () => {
      setCardLayout(window.localStorage.getItem(CARD_LAYOUT_STORAGE_KEY) === "full" ? "full" : "square");
    };
    readLayout();
    const handleLayoutChange = (event) => {
      const nextLayout = event?.detail === "square" ? "square" : "full";
      setCardLayout(nextLayout);
    };
    window.addEventListener("dishlist-card-layout-change", handleLayoutChange);
    window.addEventListener("storage", readLayout);
    return () => {
      window.removeEventListener("dishlist-card-layout-change", handleLayoutChange);
      window.removeEventListener("storage", readLayout);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const readColoredCards = () => {
      setColoredCardsEnabled(window.localStorage.getItem(CARD_COLORS_STORAGE_KEY) === "1");
    };
    readColoredCards();
    const handleColoredCardsChange = (event) => {
      setColoredCardsEnabled(event?.detail === "1");
    };
    window.addEventListener("dishlist-card-colors-change", handleColoredCardsChange);
    window.addEventListener("storage", readColoredCards);
    return () => {
      window.removeEventListener("dishlist-card-colors-change", handleColoredCardsChange);
      window.removeEventListener("storage", readColoredCards);
    };
  }, []);

  useEffect(() => {
    const formatted = formatDeckDishes(dishes);

    if (formatted.length > 0 && deckEmpty && currentIndex < formatted.length) {
      setDeckEmpty(false);
    }

    if (!deckInitialized) {
      if (formatted.length > 0) {
        setDeck(formatted);
        setCurrentIndex(Math.max(0, Math.min(initialIndex, formatted.length - 1)));
        setDeckInitialized(true);
        setDeckEmpty(false);
      } else {
        setDeckEmpty(true);
      }
      return;
    }

    if (preserveContinuity) {
      const currentKey = deck[currentIndex]?._key || null;
      const previousKeys = deck.map((dish) => dish._key).join("|");
      const nextKeys = formatted.map((dish) => dish._key).join("|");
      if (previousKeys !== nextKeys) {
        setDeck(formatted);
        setCurrentIndex(() => {
          if (!formatted.length) return 0;
          const nextIndex = currentKey ? formatted.findIndex((dish) => dish._key === currentKey) : -1;
          return nextIndex >= 0 ? nextIndex : 0;
        });
        setDeckEmpty(formatted.length === 0);
      }
      return;
    }

    if (!preserveContinuity) {
      setDeck((prev) => {
        const existing = new Set(prev.map((d) => d._key));
        const appended = formatted.filter((d) => !existing.has(d._key));
        return appended.length > 0 ? [...prev, ...appended] : prev;
      });
    }
  }, [dishes, deck, currentIndex, deckInitialized, preserveContinuity, initialIndex]);

  const rawCurrentCard = useMemo(() => deck[currentIndex] || null, [deck, currentIndex]);
  // Translated text is laid over the card for display only; `__original` is what gets saved / shared.
  const currentTranslationShown = rawCurrentCard ? isDishTranslationShown(rawCurrentCard, appLanguage) : false;
  const currentCard = useMemo(
    () => (currentTranslationShown ? applyDishTranslation(rawCurrentCard, appLanguage) : rawCurrentCard),
    [rawCurrentCard, currentTranslationShown, appLanguage, translationVersion]
  );
  // TikTok layout: dragging down brings the previous card in from the top (see below).
  const rawPrevCard = currentIndex > 0 ? deck[currentIndex - 1] || null : null;
  const prevCard = rawPrevCard && isDishTranslationShown(rawPrevCard, appLanguage) ? applyDishTranslation(rawPrevCard, appLanguage) : rawPrevCard;
  const rawNextCard = deck[currentIndex + 1] || null;
  const nextCard = rawNextCard && isDishTranslationShown(rawNextCard, appLanguage) ? applyDishTranslation(rawNextCard, appLanguage) : rawNextCard;
  // The live card reads its counts from the same per-dish cache the preview used, so the
  // very first frame after a card becomes current already shows its own counts (no
  // one-frame flash of the previous dish's counts that made the buttons jump).
  const liveSocial = rawCurrentCard?.id ? socialById[rawCurrentCard.id] || null : null;
  const rawSocialIsCurrent = Boolean(rawCurrentCard?.id) && socialOwnerId === rawCurrentCard.id;
  const dishCommentCount = liveSocial ? liveSocial.comments : rawSocialIsCurrent ? dishCommentCountRaw : 0;
  const dishLikeCount = liveSocial ? liveSocial.likes : rawSocialIsCurrent ? dishLikeCountRaw : Math.max(0, Number(rawCurrentCard?.likes || 0));
  const dishLiked = liveSocial ? liveSocial.liked : rawSocialIsCurrent ? dishLikedRaw : false;
  const patchCurrentSocial = (patch) => {
    const id = rawCurrentCard?.id;
    if (!id) return;
    setSocialById((prev) => (prev[id] ? { ...prev, [id]: { ...prev[id], ...patch } } : prev));
  };
  const originalCard = (card) => card?.__original || card;
  // Every dish on its own (Instagram-style): instant local language check; when it differs from the
  // app's, a "Translate" pill is offered. The current and upcoming cards are prepared in the background
  // so a tap shows the translation right away.
  useEffect(() => {
    if (!claudeStack) return undefined;
    const node = bottomMetadataRef.current;
    if (!node || typeof ResizeObserver === "undefined") return undefined;
    const update = () => setBottomMetadataHeight(node.getBoundingClientRect().height || 0);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [claudeStack, rawCurrentCard?.id]);
  const currentCardNeedsTranslation = rawCurrentCard ? dishNeedsTranslation(rawCurrentCard, appLanguage) : false;
  const currentTranslationReady = currentTranslationShown && rawCurrentCard ? isDishTranslationReady(rawCurrentCard, appLanguage) : false;
  useEffect(() => {
    if (!rawCurrentCard) return;
    prefetchDishTranslations(deck.slice(currentIndex, currentIndex + 8), appLanguage);
  }, [rawCurrentCard?.id, deck.length, appLanguage]);


  const currentCardStableKey = currentCard?.id || currentCard?._key || "";
  const nextCardStableKey = nextCard?.id || nextCard?._key || "";
  useEffect(() => {
    setIsDragging(false);
    resetDragPosition();
  }, [currentCardStableKey, resetDragPosition]);

  useEffect(() => {
    if (!deckEmpty) {
      autoResetRequestedRef.current = false;
      return;
    }
    if (typeof onResetFeed !== "function" || autoResetRequestedRef.current) return;
    autoResetRequestedRef.current = true;
    onResetFeed();
  }, [deckEmpty, onResetFeed]);

  useEffect(() => {
    const upcoming = deck
      .slice(currentIndex, currentIndex + 6)
      .filter(Boolean)
      .flatMap((dish) => {
        const mediaItems = getDishMediaItems(dish);
        const imageItems = mediaItems
          .filter((item) => item.mediaType !== "video" && !item.mediaMimeType?.startsWith("video/"))
          .flatMap((item) => [item.cardURL, item.imageURL, item.thumbURL]);
        return imageItems.length ? imageItems : [getDishImageUrl(dish)];
      })
      .filter(Boolean);

    Array.from(new Set(upcoming)).forEach((src) => {
      void preloadDeckImage(src);
    });
  }, [deck, currentIndex]);

  useEffect(() => {
    if (typeof onIndexChange === "function") {
      onIndexChange(currentIndex, originalCard(currentCard));
    }
  }, [currentIndex, currentCard?._key, onIndexChange]);

  const setCardBackVisible = useCallback((nextVisible) => {
    if (currentCardStableKey) cardSidePreferenceRef.current.set(currentCardStableKey, nextVisible);
    setShowRecipe(nextVisible);
  }, [currentCardStableKey]);

  useEffect(() => {
    const savedSide = currentCardStableKey ? cardSidePreferenceRef.current.get(currentCardStableKey) : undefined;
    const recipeOnly = hasDishMedia(currentCard) && isRecipeOnlyDish(currentCard);
    setShowRecipe(typeof savedSide === "boolean" ? savedSide || recipeOnly : recipeOnly);
    setRecipePanelModal(null);
    setDescriptionModalOpen(false);
    setDescriptionTruncated(false);
    setNoRecipeNoticeOpen(false);
    setScrollPanelActive(false);
    scrollPanelActiveRef.current = false;
  }, [currentCardStableKey]);

  useLayoutEffect(() => {
    if (!currentCard?.description || showRecipe) {
      setDescriptionTruncated(false);
      return undefined;
    }

    const measureDescription = () => {
      const node = descriptionRef.current;
      setDescriptionTruncated(Boolean(node && node.scrollHeight - node.clientHeight > 2));
    };

    measureDescription();

    const node = descriptionRef.current;
    if (!node || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measureDescription);
    observer.observe(node);
    return () => observer.disconnect();
  }, [currentCard?._key, currentCard?.description, showRecipe]);

  useEffect(() => {
    const shouldMeasureRecipePanels = showRecipe || (!hasDishMedia(currentCard) && !isRestaurantDish(currentCard));
    if (!shouldMeasureRecipePanels) {
      setRecipePanelOverflow({ ingredients: false, method: false });
      return;
    }

    const measureOverflow = () => {
      const ingredientsNode = ingredientsPanelRef.current;
      const methodNode = methodPanelRef.current;
      setRecipePanelOverflow({
        ingredients: Boolean(
          ingredientsNode && ingredientsNode.scrollHeight - ingredientsNode.clientHeight > 8
        ),
        method: Boolean(methodNode && methodNode.scrollHeight - methodNode.clientHeight > 8),
      });
    };

    measureOverflow();

    const nodes = [ingredientsPanelRef.current, methodPanelRef.current].filter(Boolean);
    if (!nodes.length || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measureOverflow);
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [showRecipe, currentCard?._key, currentCard?.dishMode, currentCard?.restaurantMode, currentCard?.type]);

  useEffect(() => {
    if (!currentCard?.id) return;
    let cancelled = false;
    let idleId = null;
    let timeoutId = null;
    onCardViewed?.(originalCard(currentCard));
    setComments([]);
    const cachedSocial = socialById[currentCard.id];
    setDishCommentCountRaw(cachedSocial ? cachedSocial.comments : 0);
    setRecipeCommentCount(0);
    setRecipePreviewComment(null);
    setDishLikeCount(cachedSocial ? cachedSocial.likes : Math.max(0, Number(currentCard.likes || 0)));
    setDishLiked(cachedSocial ? cachedSocial.liked : false);
    setSocialOwnerId(currentCard.id);
    setDishLikeSaving(false);
    setCommentsScope("dish");
    setNewComment("");
    setReplyTo(null);
    const loadPreviewComments = async () => {
      const [dishItems, recipeItems, firstRecipeItems, likeState] = await Promise.all([
        getCommentsForDish(currentCard.id, 50, "dish"),
        getCommentsForDish(currentCard.id, 50, "recipe"),
        getCommentsForDish(currentCard.id, 1, "recipe", "asc"),
        getDishLikeState(currentCard.id, currentUser?.uid || null),
      ]);
      if (cancelled) return;
      setDishCommentCountRaw(Array.isArray(dishItems) ? dishItems.length : 0);
      setRecipeCommentCount(Array.isArray(recipeItems) ? recipeItems.length : 0);
      setRecipePreviewComment(Array.isArray(firstRecipeItems) ? firstRecipeItems[0] || null : null);
      setDishLikeCount(Math.max(0, Number(likeState?.count || 0)));
      setDishLiked(Boolean(likeState?.liked));
      setSocialById((prev) => ({
        ...prev,
        [currentCard.id]: {
          comments: Array.isArray(dishItems) ? dishItems.length : 0,
          likes: Math.max(0, Number(likeState?.count || 0)),
          liked: Boolean(likeState?.liked),
        },
      }));
    };

    if (typeof window !== "undefined" && "requestIdleCallback" in window) {
      idleId = window.requestIdleCallback(() => {
        void loadPreviewComments();
      }, { timeout: 900 });
    } else if (typeof window !== "undefined") {
      timeoutId = window.setTimeout(() => {
        void loadPreviewComments();
      }, 250);
    } else {
      void loadPreviewComments();
    }

    return () => {
      cancelled = true;
      if (idleId !== null && typeof window !== "undefined" && "cancelIdleCallback" in window) {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId !== null && typeof window !== "undefined") {
        window.clearTimeout(timeoutId);
      }
    };
  }, [currentCard?.id, onCardViewed]);

  useEffect(() => {
    const nextId = rawNextCard?.id;
    if (!nextId || socialById[nextId] || socialLoadingRef.current.has(nextId)) return undefined;
    socialLoadingRef.current.add(nextId);
    let cancelled = false;
    Promise.all([getCommentsForDish(nextId, 50, "dish"), getDishLikeState(nextId, currentUser?.uid || null)])
      .then(([dishItems, likeState]) => {
        if (cancelled) return;
        setSocialById((prev) => (prev[nextId] ? prev : {
          ...prev,
          [nextId]: {
            comments: Array.isArray(dishItems) ? dishItems.length : 0,
            likes: Math.max(0, Number(likeState?.count || 0)),
            liked: Boolean(likeState?.liked),
          },
        }));
      })
      .catch(() => {})
      .finally(() => socialLoadingRef.current.delete(nextId));
    return () => {
      cancelled = true;
    };
  }, [rawNextCard?.id, currentUser?.uid, socialById]);


  const actionBottom = 24;
  const addCueLabel = typeof onRightSwipe === "function" ? (appLanguage === "it" ? "Tutti i piatti" : "All dishes") : "";
  useEffect(() => {
    setRecipeTab("ingredients");
  }, [currentIndex]);
  const viewToggleBottom = actionBottom + 12;
  const tagsBottom = actionBottom + 64;
  const commentBottom = tagsBottom + 8;
  const textBottom = Math.max(88, commentBottom + 4);
  // In the TikTok layout the text stops before the button column on the right.
  // Text column's right edge: clear of the like/comment/share column (66px), and
  // when the text's last row sits level with the bigger "+" (no pill under the
  // text), clear of the "+" too (16px inset + 56px button + 12px gap).
  const getStackCardHasViewPill = (dish) => {
    if (!dish || !hasDishMedia(dish) || isRecipeOnlyDish(dish)) return false;
    const isRestaurant = isRestaurantDish(dish);
    if (isRestaurant) {
      const restaurant = dish?.restaurant || null;
      return Boolean(getSafeRestaurantPlaceId(dish) && getSafeRestaurantLabel(dish)) &&
        Number.isFinite(Number(restaurant?.lat)) &&
        Number.isFinite(Number(restaurant?.lng));
    }
    if (!darkMode) return false;
    return getDishIngredientItems(dish).length > 0 ||
      Boolean(String(dish?.recipeIngredients || "").trim()) ||
      Boolean(String(dish?.recipeMethod || "").trim());
  };
  const getStackTextRight = (hasPill) => (hasPill ? 66 : 84);
  const recipeContentBottom = Math.max(tagsBottom + 28, 132);
  const currentCardBorderClass = isRestaurantDish(currentCard) ? "border-[#E64646]" : "border-[#E4B43F]";
  const nextCardBorderClass = isRestaurantDish(nextCard) ? "border-[#E64646]" : "border-[#E4B43F]";
  const currentCardBaseBorderColor = currentCardBorderClass === "border-[#E64646]" ? "#E64646" : "#E4B43F";
  const activeCardBorderColor = useTransform(
    dragX,
    [-160, -40, 0, 36, 140],
    [currentCardBaseBorderColor, currentCardBaseBorderColor, currentCardBaseBorderColor, "#2BD36B", "#2BD36B"]
  );
  const currentStoryStats = currentCard?.id ? storyPushStatsByDish?.[currentCard.id] || null : null;
  const currentStoryPushCount = Number(currentStoryStats?.count || 0);
  const currentStoryPushHistory = Array.isArray(currentStoryStats?.history) ? currentStoryStats.history : [];
  const currentRestaurantLabel = getSafeRestaurantLabel(currentCard);
  const currentRestaurantPlaceId = getSafeRestaurantPlaceId(currentCard);
  const currentRestaurant = currentCard?.restaurant || null;
  const currentRestaurantLat = Number(currentRestaurant?.lat);
  const currentRestaurantLng = Number(currentRestaurant?.lng);
  const getSelectedMediaIndexForDish = (dish) => {
    const mediaItems = getDishMediaItems(dish);
    if (!mediaItems.length) return 0;
    const cardKey = String(dish?._key || dish?.id || dish?.cardURL || dish?.imageURL || "");
    return Math.min(Math.max(0, Number(mediaIndexByCardKey[cardKey] || 0)), Math.max(0, mediaItems.length - 1));
  };
  const getActiveMediaItemForDish = (dish) => {
    const mediaItems = getDishMediaItems(dish);
    return mediaItems[getSelectedMediaIndexForDish(dish)] || null;
  };
  const mergeDishWithActiveMediaDetails = (dish, mediaItem) => {
    if (!mediaItem) return dish || {};
    const details = {};
    ["name", "rating", "price", "priceAmount", "restaurantPrice", "priceCurrency", "currency"].forEach((key) => {
      if (mediaItem[key] !== undefined && mediaItem[key] !== null && mediaItem[key] !== "") {
        details[key] = mediaItem[key];
      }
    });
    return { ...(dish || {}), ...details };
  };
  const currentActiveMediaItem = getActiveMediaItemForDish(currentCard);
  const currentActiveDishName = currentActiveMediaItem?.name || currentCard?.name || "";
  const currentActiveRating = currentActiveMediaItem?.rating ?? currentCard?.rating;
  const currentDishPriceLabel = formatDishPrice(mergeDishWithActiveMediaDetails(currentCard, currentActiveMediaItem));
  const uploadDateLabel = getRelativeUploadTime(currentCard?.createdAt);
  const restaurantAccentBorder = isRestaurantDish(currentCard) ? "restaurant-accent-border" : "default-accent-border";
  const currentCardIsRestaurant = isRestaurantDish(currentCard);
  const currentIngredientItems = !currentCardIsRestaurant ? getDishIngredientItems(currentCard) : [];
  const hasIngredientsText = !currentCardIsRestaurant && (currentIngredientItems.length > 0 || Boolean(String(currentCard?.recipeIngredients || "").trim()));
  const hasMethodText = !currentCardIsRestaurant && Boolean(String(currentCard?.recipeMethod || "").trim());
  const hasAnyRecipeText = hasIngredientsText || hasMethodText;
  const hasRestaurantMapView =
    currentCardIsRestaurant &&
    Boolean(currentRestaurantPlaceId && currentRestaurantLabel) &&
    Number.isFinite(currentRestaurantLat) &&
    Number.isFinite(currentRestaurantLng);
  const hasCardBackView = hasAnyRecipeText || hasRestaurantMapView;
  const cardBackAccent = hasRestaurantMapView ? "#B93A32" : "#FFC247";
  const cardBackSelectedTextColor = hasRestaurantMapView ? "#FFE7C7" : "#050505";
  const cardFrontLabel = t("dish");
  const cardBackLabel = hasRestaurantMapView ? t("restaurant") : t("recipe");
  const currentRestaurantMapGroups = hasRestaurantMapView
    ? [
        {
          placeId: currentRestaurantPlaceId,
          name: currentRestaurantLabel,
          address: currentRestaurant?.address || "",
          lat: currentRestaurantLat,
          lng: currentRestaurantLng,
          googleMapsUrl: getRestaurantGoogleMapsUrl(currentRestaurant),
          dishes: currentCard ? [currentCard] : [],
          users: currentCard
            ? [
                {
                  id: String(currentCard.owner || currentCard.ownerId || currentCard.userId || "").trim(),
                  aliases: [
                    currentCard.owner,
                    currentCard.ownerId,
                    currentCard.userId,
                    currentCard.profileId,
                  ].filter(Boolean),
                  name: currentCard.ownerName || "User",
                  photoURL: currentCard.ownerPhotoURL || "",
                  dishes: [currentCard],
                },
              ].filter((item) => item.id)
            : [],
        },
      ]
    : [];
  const currentCardNoMediaSingleSide = !hasDishMedia(currentCard);
  const currentCardNoMediaRecipeSide = currentCardNoMediaSingleSide && !currentCardIsRestaurant;
  const currentCardRecipeOnly = hasDishMedia(currentCard) && isRecipeOnlyDish(currentCard);
  // TikTok layout: the dish text sits right on top of whatever is below it. With no
  // piatto / ricetta pill underneath it drops to the bottom of the card.
  const currentHasViewPill = Boolean(((darkMode && hasAnyRecipeText) || hasRestaurantMapView) && !currentCardRecipeOnly && !currentCardNoMediaSingleSide);
  const stackTextBottom = currentHasViewPill ? viewToggleBottom + 32 + 10 : actionBottom + 4;
  const visibleRecipe = currentCardRecipeOnly || currentCardNoMediaRecipeSide || (!currentCardNoMediaSingleSide && showRecipe);
  const visibleRestaurantMap = visibleRecipe && hasRestaurantMapView;
  // Claude: the recipe face gets the full card width; like/comment/share step aside.
  const recipeFaceClearsSideButtons = claudeUI && visibleRecipe && !visibleRestaurantMap;
  const showShoppingListAction = Boolean(onShoppingListAction) && !currentCardIsRestaurant && !visibleRestaurantMap;
  // The Claude version always uses the full-photo card from its design.
  const squareCardLayout = !claudeUI && cardLayout === "square" && !visibleRecipe && !visibleRestaurantMap;
  const outgoingSwipeSquareLayout = !claudeUI && cardLayout === "square" && outgoingSwipe?.card && !isRecipeOnlyDish(outgoingSwipe.card);
  const getColoredCardClass = (dish) => {
    if (!coloredCardsEnabled || !dish || visibleRestaurantMap) return "";
    return isRestaurantDish(dish) ? "dish-card-shell--colored-restaurant" : "dish-card-shell--colored-default";
  };
  useLayoutEffect(() => {
    if (!squareCardLayout || !currentCardStableKey) {
      setCompactMediaMeasured(false);
      return;
    }
    const cachedBounds = compactMediaBoundsByCardRef.current.get(currentCardStableKey);
    if (!cachedBounds) {
      setCompactMediaMeasured(false);
      return;
    }
    setCompactMediaBounds((prev) => (
      prev.top === cachedBounds.top && prev.bottom === cachedBounds.bottom ? prev : cachedBounds
    ));
    setCompactMediaMeasured(true);
  }, [squareCardLayout, currentCardStableKey]);

  // Feed only: remember the card's real shape so upload framing matches it.
  useEffect(() => {
    if (!recordCardShape) return undefined;
    const node = currentCardShellRef.current;
    if (!node) return undefined;
    const save = () => {
      const rect = node.getBoundingClientRect();
      saveCardAspect(rect.width, rect.height);
    };
    save();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(save) : null;
    observer?.observe(node);
    return () => observer?.disconnect();
  }, [recordCardShape, currentCard?._key]);

  useLayoutEffect(() => {
    if (!squareCardLayout) {
      setCompactMediaMeasured(false);
      return undefined;
    }

    let frameId = 0;
    const measureBounds = () => {
      const cardRect = currentCardShellRef.current?.getBoundingClientRect?.();
      if (!cardRect) return;

      const topRect = topMetadataRef.current?.getBoundingClientRect?.();
      const bottomRect = bottomMetadataRef.current?.getBoundingClientRect?.();
      const top = topRect ? Math.max(64, Math.round(topRect.bottom - cardRect.top + 14)) : 112;
      const bottom = bottomRect ? Math.max(104, Math.round(cardRect.bottom - bottomRect.top + 14)) : 180;
      const nextBounds = { top, bottom };

      if (currentCardStableKey) compactMediaBoundsByCardRef.current.set(currentCardStableKey, nextBounds);
      setCompactMediaBounds((prev) => (
        prev.top === top && prev.bottom === bottom ? prev : nextBounds
      ));
      setCompactMediaMeasured(true);
    };

    const scheduleMeasure = () => {
      if (frameId) cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(measureBounds);
    };

    measureBounds();
    const observedNodes = [currentCardShellRef.current, topMetadataRef.current, bottomMetadataRef.current].filter(Boolean);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleMeasure) : null;
    observedNodes.forEach((node) => observer?.observe(node));
    window.addEventListener("resize", scheduleMeasure);

    return () => {
      if (frameId) cancelAnimationFrame(frameId);
      observer?.disconnect();
      window.removeEventListener("resize", scheduleMeasure);
    };
  }, [
    squareCardLayout,
    currentCardStableKey,
    currentCard?.description,
    currentCard?.name,
    currentCard?.taggedUserName,
    currentDishPriceLabel,
    currentRestaurantLabel,
    darkMode,
    normalizedDishLink,
    showStoryHistoryCounter,
  ]);
  useLayoutEffect(() => {
    if (!squareCardLayout || !nextCard) {
      setNextCompactMediaMeasured(false);
      return undefined;
    }

    let frameId = 0;
    const measureBounds = () => {
      const cardRect = nextCardShellRef.current?.getBoundingClientRect?.();
      if (!cardRect) return;

      const topRect = nextTopMetadataRef.current?.getBoundingClientRect?.();
      const bottomRect = nextBottomMetadataRef.current?.getBoundingClientRect?.();
      const top = topRect ? Math.max(64, Math.round(topRect.bottom - cardRect.top + 14)) : 112;
      const bottom = bottomRect ? Math.max(104, Math.round(cardRect.bottom - bottomRect.top + 14)) : 180;
      const nextBounds = { top, bottom };

      if (nextCardStableKey) compactMediaBoundsByCardRef.current.set(nextCardStableKey, nextBounds);
      setNextCompactMediaBounds((prev) => (
        prev.top === top && prev.bottom === bottom ? prev : nextBounds
      ));
      setNextCompactMediaMeasured(true);
    };

    const scheduleMeasure = () => {
      if (frameId) cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(measureBounds);
    };

    measureBounds();
    const observedNodes = [nextCardShellRef.current, nextTopMetadataRef.current, nextBottomMetadataRef.current].filter(Boolean);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleMeasure) : null;
    observedNodes.forEach((node) => observer?.observe(node));
    window.addEventListener("resize", scheduleMeasure);

    return () => {
      if (frameId) cancelAnimationFrame(frameId);
      observer?.disconnect();
      window.removeEventListener("resize", scheduleMeasure);
    };
  }, [
    squareCardLayout,
    nextCard,
    nextCardStableKey,
    nextCard?.description,
    nextCard?.name,
    nextCard?.taggedUserName,
    showStoryHistoryCounter,
  ]);
  const resolvedSecondaryActionLabel =
    typeof secondaryActionLabel === "function" ? secondaryActionLabel(currentCard) : secondaryActionLabel;
  const resolvedSecondaryActionClassName =
    typeof secondaryActionClassName === "function"
      ? secondaryActionClassName(currentCard)
      : secondaryActionClassName;
  const resolvedSecondaryActionToast =
    typeof secondaryActionToast === "function" ? secondaryActionToast(currentCard) : secondaryActionToast;
  const hasBottomActionRow =
    Boolean(resolvedSecondaryActionLabel) &&
    Boolean(tertiaryActionLabel) &&
    Boolean(actionLabel);
  const shouldMovePrimaryActionTop = Boolean(!claudeStack && movePrimaryActionToTopRight && showShoppingListAction && actionLabel && !hasBottomActionRow);
  const nextCardScale = useTransform(dragX, [-120, -18, 0, 18, 120], [1, 1, 1, 1, 1]);
  // While dragging down in the TikTok layout, the previous card slides in from the top of the
  // card frame, following the finger; on release it lands exactly where the deck switches to
  // it, so what you see while dragging is the card you end up on.
  const deckBoxRef = useRef(null);
  const prevCardY = useTransform(dragY, (value) => {
    const height = deckBoxRef.current?.clientHeight || (typeof window !== "undefined" ? window.innerHeight : 820);
    return value > 0 ? value - height : -height - 40;
  });
  const prevCardOpacity = useTransform(dragY, (value) => (value > 0 ? 1 : 0));
  // Exact reverse of swiping up: going forward the live card follows the finger and the next card
  // waits still underneath; going back the live card stays still and the previous card comes down
  // over it.
  const liveCardY = useTransform(dragY, (value) => (claudeStackRef.current && value > 0 ? 0 : value));

  const startCardVideo = useCallback((video) => {
    if (!video) return () => {};

    let cancelled = false;

    const run = async () => {
      if (cancelled || !video.isConnected) return;
      try {
        video.autoplay = true;
        video.loop = true;
        video.playsInline = true;
        video.controls = false;
        video.preload = "auto";
        video.defaultMuted = false;
        await video.play?.();
      } catch {
        if (cancelled) return;
      }
    };

    const handleReady = () => {
      video.removeEventListener("loadeddata", handleReady);
      video.removeEventListener("canplay", handleReady);
      run();
    };

    if (video.readyState >= 2) {
      run();
    } else {
      video.addEventListener("loadeddata", handleReady, { once: true });
      video.addEventListener("canplay", handleReady, { once: true });
      try {
        video.load();
      } catch {}
    }

    return () => {
      cancelled = true;
      video.removeEventListener("loadeddata", handleReady);
      video.removeEventListener("canplay", handleReady);
    };
  }, []);

  const unlockDeckMedia = useCallback(async () => {
    unlockDeckSound();
  }, []);

  const handleDeckMediaUnlock = useCallback(() => {
    void unlockDeckMedia();
  }, [unlockDeckMedia]);


  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden) return;
      try {
        currentVideoRef.current?.pause?.();
      } catch {}
      try {
        nextVideoRef.current?.pause?.();
      } catch {}
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const StoryStatIcon = ({ size = 10 }) => (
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

  const openRecipePanelModal = (panel) => {
    scrollPanelActiveRef.current = true;
    setScrollPanelActive(true);
    setRecipePanelModal(panel);
  };

  const closeRecipePanelModal = () => {
    scrollPanelActiveRef.current = false;
    setScrollPanelActive(false);
    setRecipePanelModal(null);
  };

  const loadComments = async (scope = commentsScope) => {
    if (!currentCard?.id) return;
    setCommentsLoading(true);
    try {
      const items = await getCommentsForDish(currentCard.id, 30, scope);
      setComments(items);
    } finally {
      setCommentsLoading(false);
    }
  };

  const openComments = async (scope = "dish") => {
    setCommentsScope(scope);
    setCommentsOpen(true);
    await loadComments(scope);
  };

  const submitComment = async () => {
    if (!currentCard?.id) return;
    if (!currentUser?.uid) {
      if (typeof onAuthRequired === "function") onAuthRequired();
      return;
    }
    const text = newComment.trim();
    if (!text) return;
    const ok = await addCommentToDish(currentCard.id, {
      userId: currentUser.uid,
      userName: currentUser.displayName || "User",
      userPhotoURL: currentUser.photoURL || "",
      text,
      parentId: replyTo?.id || null,
    }, commentsScope);
    if (!ok) return;
    const recipients = Array.from(
      new Set([String(currentCard.owner || "").trim()].filter(Boolean))
    ).filter((id) => id && id !== currentUser.uid);
    if (recipients.length) {
      void dispatchPushEvent("comment_posted", {
        actorId: currentUser.uid,
        recipientIds: recipients,
        dishId: currentCard.id,
        dishName: currentCard.name || "",
        commentText: text,
        isStoryComment: false,
      });
    }
    setNewComment("");
    setReplyTo(null);
    await loadComments(commentsScope);
    const items = await getCommentsForDish(currentCard.id, 50, commentsScope);
    if (commentsScope === "recipe") {
      setRecipeCommentCount(Array.isArray(items) ? items.length : 0);
      const firstItems = await getCommentsForDish(currentCard.id, 1, "recipe", "asc");
      setRecipePreviewComment(Array.isArray(firstItems) ? firstItems[0] || null : null);
    } else {
      setDishCommentCountRaw(Array.isArray(items) ? items.length : 0);
      patchCurrentSocial({ comments: Array.isArray(items) ? items.length : 0 });
    }
  };

  const handleDeleteComment = async (comment) => {
    if (!currentCard?.id || !comment?.id) return;
    if (comment.userId !== currentUser?.uid) return;
    const ok = await deleteCommentThread(currentCard.id, comment.id, commentsScope);
    if (!ok) return;
    await loadComments(commentsScope);
    const items = await getCommentsForDish(currentCard.id, 50, commentsScope);
    if (commentsScope === "recipe") {
      setRecipeCommentCount(Array.isArray(items) ? items.length : 0);
      const firstItems = await getCommentsForDish(currentCard.id, 1, "recipe", "asc");
      setRecipePreviewComment(Array.isArray(firstItems) ? firstItems[0] || null : null);
    } else {
      setDishCommentCountRaw(Array.isArray(items) ? items.length : 0);
      patchCurrentSocial({ comments: Array.isArray(items) ? items.length : 0 });
    }
  };

  const advanceCard = () => {
    setCurrentIndex((prev) => {
      const next = prev + 1;
      if (next >= deck.length) {
        setDeckEmpty(true);
        if (typeof onDeckEmpty === "function") onDeckEmpty();
      }
      return next;
    });
  };

  const goToPreviousCard = () => {
    if (disabled || isEjecting || currentIndex <= 0) return;
    setDeckEmpty(false);
    setShowRecipe(false);
    setCurrentIndex((prev) => Math.max(prev - 1, 0));
    resetDragPosition();
  };

  // "Claude TikTok": swipe up = next card, swipe down = previous card. No actions on swipe.
  const handleVerticalSwipeEnd = (info, dish) => {
    const offsetY = info.offset.y;
    const velocityY = info.velocity.y;
    const projectedY = offsetY + velocityY * 0.28;
    const up =
      offsetY <= -SWIPE_EJECT_THRESHOLD ||
      (offsetY <= -SWIPE_MIN_ACTUAL_TRAVEL && velocityY <= -SWIPE_EJECT_VELOCITY && projectedY <= -SWIPE_PROJECTED_THRESHOLD);
    const down =
      currentIndex > 0 &&
      (offsetY >= SWIPE_EJECT_THRESHOLD ||
        (offsetY >= SWIPE_MIN_ACTUAL_TRAVEL && velocityY >= SWIPE_EJECT_VELOCITY && projectedY >= SWIPE_PROJECTED_THRESHOLD));
    const viewportHeight = typeof window !== "undefined" ? window.innerHeight : 820;
    if (up) {
      setIsEjecting(true);
      if (trackSwipes && typeof onSwiped === "function") {
        // Defer bookkeeping so it doesn't compete with the release animation.
        window.setTimeout(() => onSwiped(dish.id), 450);
      }
      const releaseY = dragY.get();
      const startY = Number.isFinite(releaseY) ? releaseY : offsetY;

      outgoingClearedRef.current = false;
      setOutgoingSwipe({
        key: `${dish?._key || dish?.id || "dish"}-${Date.now()}`,
        card: dish,
        startX: 0,
        startY,
        targetX: 0,
        targetY: -viewportHeight * 1.05,
        rotateStart: 0,
        rotateEnd: 0,
        // Leave at the finger's own speed: the curve's start slope is 1.5, so
        // duration = 1.5 * distance / speed. Speed clamped to sane finger values.
        duration: Math.min(0.55, Math.max(0.2, (1.5 * Math.max(120, viewportHeight * 1.05 + startY)) / Math.min(3600, Math.max(900, Math.abs(velocityY))))),
        ease: [0.2, 0.3, 0.5, 1],
        borderColor: isRestaurantDish(dish) ? "#E64646" : "#E4B43F",
        borderClass: isRestaurantDish(dish) ? "dish-card-shell--restaurant" : "dish-card-shell--default",
        compactBounds: compactMediaBounds,
      });
      setPromotedCardMotionLocked(true);
      resetDragPosition();
      advanceCard();
      return;
    }
    if (down) {
      setIsEjecting(true);
      const boxHeight = deckBoxRef.current?.clientHeight || viewportHeight;
      const downDuration = Math.min(0.55, Math.max(0.2, (1.5 * Math.max(120, boxHeight - dragY.get())) / Math.min(3600, Math.max(900, Math.abs(velocityY)))));
      animate(dragY, boxHeight, { type: "tween", duration: downDuration, ease: [0.2, 0.3, 0.5, 1] })
        .finished.catch(() => {})
        .finally(() => {
          setIsEjecting(false);
          setDeckEmpty(false);
          setShowRecipe(false);
          setCurrentIndex((prev) => Math.max(prev - 1, 0));
          resetDragPosition();
        });
      return;
    }
    void Promise.all([
      animate(dragX, 0, { type: "spring", stiffness: 380, damping: 34, mass: 0.7 }).finished,
      animate(dragY, 0, { type: "spring", stiffness: 380, damping: 34, mass: 0.7 }).finished,
      animate(cardRotate, 0, { type: "spring", stiffness: 380, damping: 34, mass: 0.7 }).finished,
    ]);
  };

  const goToNextCardFromArrow = async () => {
    if (disabled || isEjecting || !currentCard) return;
    setIsEjecting(true);
    const targetX = -(typeof window !== "undefined" ? window.innerWidth + 180 : 760);
    try {
      await Promise.all([
        animate(dragX, targetX, {
          type: "tween",
          duration: 0.38,
          ease: [0.16, 1, 0.3, 1],
        }).finished,
        animate(dragY, -24, {
          type: "tween",
          duration: 0.38,
          ease: [0.16, 1, 0.3, 1],
        }).finished,
      ]);
    } catch {}
    if (trackSwipes && typeof onSwiped === "function") onSwiped(currentCard.id);
    advanceCard();
    setIsEjecting(false);
    resetDragPosition();
  };

  useImperativeHandle(
    ref,
    () => ({
      previous: goToPreviousCard,
      next: goToNextCardFromArrow,
    }),
    [currentIndex, currentCard, disabled, isEjecting]
  );

  const runAction = (card) => {
    if (typeof onAction !== "function") {
      if (typeof onAuthRequired === "function") onAuthRequired();
      setActionLoading(false);
      return;
    }
    Promise.resolve(onAction(originalCard(card)))
      .then((result) => {
        if (result && typeof result === "object" && result.skipToast) {
          return;
        }
        if (result === false) {
          void hapticError();
          return;
        }
        void hapticSuccess();
        setToastVariant("success");
        setToast(actionToast || "Added to DishList");
        setTimeout(() => setToast(""), 1200);
      })
      .catch((err) => {
        console.error("Deck action failed:", err);
        void hapticError();
        setToastVariant("error");
        setToast("Action failed");
        setTimeout(() => setToast(""), 1200);
      })
      .finally(() => {
        setTimeout(() => setActionLoading(false), 650);
      });
  };

  const handleActionPress = (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (disabled || isEjecting || actionLoading) return;
    const card = currentCard;
    setActionLoading(true);
    void hapticImpact("medium");
    if (dismissOnAction) advanceCard();
    resetDragPosition();
    runAction(card);
  };

  const handleLikePress = async (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (disabled || dishLikeSaving || !currentCard?.id) return;
    if (!currentUser?.uid) {
      if (typeof onAuthRequired === "function") onAuthRequired();
      return;
    }
    const previousLiked = dishLiked;
    const previousCount = dishLikeCount;
    const optimisticLiked = !previousLiked;
    setDishLiked(optimisticLiked);
    setDishLikeCount((count) => Math.max(0, Number(count || 0) + (optimisticLiked ? 1 : -1)));
    patchCurrentSocial({ liked: optimisticLiked, likes: Math.max(0, Number(previousCount || 0) + (optimisticLiked ? 1 : -1)) });
    setDishLikeSaving(true);
    const result = await toggleDishLike(currentCard.id, currentUser.uid);
    setDishLikeSaving(false);
    if (!result) {
      setDishLiked(previousLiked);
      setDishLikeCount(previousCount);
      patchCurrentSocial({ liked: previousLiked, likes: previousCount });
      return;
    }
    setDishLiked(Boolean(result.liked));
    setDishLikeCount(Math.max(0, Number(result.count || 0)));
    const likedId = currentCard.id;
    setSocialById((prev) => (prev[likedId] ? { ...prev, [likedId]: { ...prev[likedId], liked: Boolean(result.liked), likes: Math.max(0, Number(result.count || 0)) } } : prev));
  };

  const handleSecondaryActionPress = (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (disabled || isEjecting || secondaryActionLoading) return;
    if (typeof onSecondaryAction !== "function") return;
    const card = currentCard;
    setSecondaryActionLoading(true);
    if (dismissOnSecondaryAction) advanceCard();
    resetDragPosition();
    Promise.resolve(onSecondaryAction(originalCard(card)))
      .then((result) => {
        if (result === false) {
          void hapticError();
          setToastVariant("error");
          setToast("Action failed");
          setTimeout(() => setToast(""), 1200);
          return;
        }
        if (resolvedSecondaryActionToast) {
          void hapticSuccess();
          setToastVariant("success");
          setToast(resolvedSecondaryActionToast);
          setTimeout(() => setToast(""), 1200);
        }
      })
      .catch((err) => {
        console.error("Deck secondary action failed:", err);
        void hapticError();
        setToastVariant("error");
        setToast("Action failed");
        setTimeout(() => setToast(""), 1200);
      })
      .finally(() => {
        setTimeout(() => setSecondaryActionLoading(false), 650);
      });
  };

  const handleTertiaryActionPress = (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (disabled || isEjecting || tertiaryActionLoading) return;
    if (typeof onTertiaryAction !== "function") return;
    const card = currentCard;
    setTertiaryActionLoading(true);
    void hapticImpact("light");
    if (dismissOnTertiaryAction) advanceCard();
    resetDragPosition();
    Promise.resolve(onTertiaryAction(originalCard(card))).catch((err) => {
      console.error("Deck tertiary action failed:", err);
      setToastVariant("error");
      setToast("Action failed");
      setTimeout(() => setToast(""), 1200);
    }).finally(() => {
      setTimeout(() => setTertiaryActionLoading(false), 650);
    });
  };

  const handleShoppingListActionPress = (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (disabled || isEjecting || shoppingActionLoading) return;
    if (typeof onShoppingListAction !== "function" || !currentCard || currentCardIsRestaurant) return;
    const card = currentCard;
    setShoppingActionLoading(true);
    void hapticImpact("medium");
    Promise.resolve(onShoppingListAction(originalCard(card)))
      .then((result) => {
        if (result?.ok === false) {
          void hapticError();
          setToastVariant("error");
          setToast(result?.message || "Lista spesa non aggiornata");
          setTimeout(() => setToast(""), 1200);
          return;
        }
        setShoppingCartBurstId(Date.now());
        setTimeout(() => setShoppingCartBurstId(0), 780);
        if (result?.skipToast) return;
        setToastVariant("success");
        void hapticSuccess();
        setToast(result?.message || "Aggiunto alla lista della spesa");
        setTimeout(() => setToast(""), 1200);
      })
      .catch((err) => {
        console.error("Deck shopping list action failed:", err);
        void hapticError();
        setToastVariant("error");
        setToast("Lista spesa non aggiornata");
        setTimeout(() => setToast(""), 1200);
      })
      .finally(() => {
        setTimeout(() => setShoppingActionLoading(false), 650);
      });
  };

  const handleStartOver = () => {
    if (typeof onResetFeed === "function") {
      onResetFeed();
      return;
    }
    setCurrentIndex(0);
    setDeckEmpty(false);
    setShowRecipe(false);
    resetDragPosition();
  };

  const handleSwipeEnd = async (info, dish) => {
    setIsDragging(false);
    if (disabled || isEjecting) return;
    // TikTok layout: the gesture is locked to one axis (dragDirectionLock);
    // vertical = next/previous card, horizontal = the classic ×/+ swipe.
    if (claudeStack && Math.abs(info.offset.y) >= Math.abs(info.offset.x)) {
      handleVerticalSwipeEnd(info, dish);
      return;
    }
    const projectedX = info.offset.x + info.velocity.x * 0.28;
    const horizontalTravel = Math.abs(projectedX);
    const actualHorizontalTravel = Math.abs(info.offset.x);
    const horizontalIntent =
      actualHorizontalTravel >= SWIPE_EJECT_THRESHOLD ||
      (actualHorizontalTravel >= SWIPE_MIN_ACTUAL_TRAVEL &&
        Math.abs(info.velocity.x) >= SWIPE_EJECT_VELOCITY &&
        horizontalTravel >= SWIPE_PROJECTED_THRESHOLD);
    const verticalDominant = Math.abs(info.offset.y) > Math.max(90, horizontalTravel * 1.45);
    const shouldEject =
      horizontalIntent && !verticalDominant;
    if (shouldEject) {
      const direction = projectedX >= 0 ? 1 : -1;
      if (direction > 0) void hapticImpact("medium");
      setIsEjecting(true);
      if (!advanceOnAnySwipe && swipeAddEnabled && actionOnRightSwipe && direction > 0) {
        runAction(dish);
      }
      if (!advanceOnAnySwipe && direction > 0 && typeof onRightSwipe === "function") {
        setToastVariant("swipe");
        setToast(rightSwipeToast);
        setTimeout(() => setToast(""), 1450);
        Promise.resolve(onRightSwipe(originalCard(dish)))
          .then((result) => {
            if (result === false) {
              void hapticError();
              setToastVariant("error");
              setToast(rightSwipeErrorToast);
              setTimeout(() => setToast(""), 1200);
              return;
            }
            void hapticSuccess();
          })
          .catch((err) => {
            console.error("Right swipe action failed:", err);
            void hapticError();
            setToastVariant("error");
            setToast(rightSwipeErrorToast);
            setTimeout(() => setToast(""), 1200);
          });
      }
      if (trackSwipes && typeof onSwiped === "function") onSwiped(dish.id);

      const releaseX = dragX.get();
      const releaseY = dragY.get();
      const startX = Number.isFinite(releaseX) ? releaseX : info.offset.x;
      const startY = Number.isFinite(releaseY) ? releaseY : info.offset.y;
      const viewportWidth = typeof window !== "undefined" ? window.innerWidth : 580;
      const viewportHeight = typeof window !== "undefined" ? window.innerHeight : 820;
      const cardWidth = Math.min(viewportWidth, 448);
      const vectorX = Math.abs(startX) > 6 ? startX : direction * 80;
      const vectorY = Number.isFinite(startY) ? startY : 0;
      const vectorLength = Math.max(1, Math.hypot(vectorX, vectorY));
      const targetDistance = Math.max(cardWidth + 28, viewportHeight * 0.7);
      const targetX = (vectorX / vectorLength) * targetDistance;
      const targetY = Math.max(-viewportHeight * 0.7, Math.min(viewportHeight * 0.7, (vectorY / vectorLength) * targetDistance));
      const liveRotate = cardRotate.get();
      const releaseRotate = Math.max(-18, Math.min(18, Number.isFinite(liveRotate) ? liveRotate : 0));
      const continuedRotate = Math.abs(releaseRotate) > 0.5 ? releaseRotate * 1.22 : releaseRotate;
      const targetRotate = Math.max(-22, Math.min(22, continuedRotate));
      const duration = 0.5;
      outgoingClearedRef.current = false;
      setOutgoingSwipe({
        key: `${dish?._key || dish?.id || "dish"}-${Date.now()}`,
        card: dish,
        startX,
        startY,
        targetX,
        targetY,
        rotateStart: releaseRotate,
        rotateEnd: targetRotate,
        duration,
        borderColor: isRestaurantDish(dish) ? "#E64646" : "#E4B43F",
        borderClass: isRestaurantDish(dish) ? "dish-card-shell--restaurant" : "dish-card-shell--default",
        compactBounds: compactMediaBounds,
      });
      setPromotedCardMotionLocked(true);
      resetDragPosition();
      advanceCard();
      return;
    }
    void Promise.all([
      animate(dragX, 0, {
        type: "spring",
        stiffness: 360,
        damping: 32,
        mass: 0.72,
      }).finished,
      animate(dragY, 0, {
        type: "spring",
        stiffness: 360,
        damping: 32,
        mass: 0.72,
      }).finished,
      animate(cardRotate, 0, {
        type: "spring",
        stiffness: 360,
        damping: 32,
        mass: 0.72,
      }).finished,
    ]);
  };

  const renderImage = (
    dish,
    { active = false, preview = false, onVideoRef = null, onImageReady = null, carousel = true, zoomable = true, onPlainTap = null } = {}
  ) => {
    const dishHasMedia = hasDishMedia(dish);
    if (!dishHasMedia) {
      const placeholderIsRestaurant = isRestaurantDish(dish);
      const placeholderRestaurantLabel = getSafeRestaurantLabel(dish);
      const placeholderRestaurant = dish?.restaurant || null;
      const placeholderRestaurantLat = Number(placeholderRestaurant?.lat);
      const placeholderRestaurantLng = Number(placeholderRestaurant?.lng);
      const placeholderRestaurantPlaceId = getSafeRestaurantPlaceId(dish);
      const placeholderHasRestaurantMap =
        placeholderIsRestaurant &&
        Boolean(placeholderRestaurantPlaceId && placeholderRestaurantLabel) &&
        Number.isFinite(placeholderRestaurantLat) &&
        Number.isFinite(placeholderRestaurantLng);
      const placeholderRestaurantGroups = placeholderHasRestaurantMap
        ? [
            {
              placeId: placeholderRestaurantPlaceId,
              name: placeholderRestaurantLabel,
              address: placeholderRestaurant?.address || "",
              lat: placeholderRestaurantLat,
              lng: placeholderRestaurantLng,
              googleMapsUrl: getRestaurantGoogleMapsUrl(placeholderRestaurant),
              dishes: dish ? [dish] : [],
              users: [],
            },
          ]
        : [];
      return (
        <div className={`relative h-full w-full overflow-hidden bg-black ${
          placeholderIsRestaurant ? "shadow-[inset_0_0_0_2px_rgba(230,70,70,0.76),inset_0_0_42px_rgba(230,70,70,0.18)]" : "shadow-[inset_0_0_0_2px_rgba(228,180,63,0.76),inset_0_0_42px_rgba(228,180,63,0.16)]"
        }`}>
          {placeholderHasRestaurantMap ? (
            <div className="pointer-events-none absolute inset-0">
              <MapPreview
                groups={placeholderRestaurantGroups}
                focusSingleGroup
                singleGroupZoom={15}
                showAvatars={false}
              />
            </div>
          ) : placeholderIsRestaurant ? (
            <div className="absolute inset-0 bg-black" />
          ) : (
            <div className="absolute inset-0 bg-black" />
          )}
          {typeof onImageReady === "function" ? (
            <img alt="" src={DEFAULT_DISH_IMAGE} className="hidden" onLoad={onImageReady} />
          ) : null}
        </div>
      );
    }
    const mediaItems = getDishMediaItems(dish);
    const fallbackMedia = {
      name: dish?.name || "",
      cardURL: getDishImageUrl(dish),
      thumbURL: getDishImageUrl(dish, "thumb"),
      mediaType: isDishVideo(dish) ? "video" : "image",
      mediaMimeType: dish?.mediaMimeType || "",
    };
    const items = mediaItems.length ? mediaItems : [fallbackMedia];
    const cardKey = String(dish?._key || dish?.id || dish?.cardURL || dish?.imageURL || "");
    const selectedIndex = Math.min(Math.max(0, Number(mediaIndexByCardKey[cardKey] || 0)), Math.max(0, items.length - 1));
    const media = items[selectedIndex] || items[0] || fallbackMedia;
    const imageSrc = media.cardURL || media.imageURL || media.url || DEFAULT_DISH_IMAGE;
    const mediaIsVideo = media.mediaType === "video" || media.mediaMimeType?.startsWith("video/") || (selectedIndex === 0 && isDishVideo(dish));
    const hasCarousel = carousel && items.length > 1;
    const setMediaIndex = (nextIndex) => {
      void hapticImpact("light");
      setMediaIndexByCardKey((prev) => ({ ...prev, [cardKey]: Math.min(Math.max(0, nextIndex), items.length - 1) }));
    };
    const openZoomFromPinch = () => {
      if (mediaIsVideo || !zoomable) return;
      mediaPinchRef.current.opened = true;
      mediaPinchRef.current.suppressClickUntil = Date.now() + 520;
      setZoomMedia({ dishName: media?.name || dish?.name || "Dish", items, index: selectedIndex, cardKey });
      setZoomTransform({ scale: 1, x: 0, y: 0 });
    };
    const endMediaPinch = () => {
      const pinch = mediaPinchRef.current;
      if (!pinch.startDistance) return;
      pinch.suppressClickUntil = Date.now() + 420;
      pinch.startDistance = 0;
      const el = pinch.el;
      const shell = pinch.shell;
      const deck = pinch.deck;
      if (el) {
        el.style.transition = "transform 420ms cubic-bezier(0.2, 1.2, 0.35, 1)";
        el.style.transform = "translate3d(0, 0, 0) scale(1)";
      }
      pinch.resetTimer = window.setTimeout(() => {
        if (el) {
          el.style.transition = "";
          el.style.transform = "";
          el.style.transformOrigin = "";
          el.style.zIndex = "";
          el.style.willChange = "";
        }
        if (shell) {
          shell.style.overflow = "";
          shell.style.zIndex = "";
        }
        el?.classList.remove("pinch-zoom-media");
        deck?.classList.remove("pinch-zoom-active");
        scrollPanelActiveRef.current = false;
        setScrollPanelActive(false);
      }, 440);
      pinch.el = null;
      pinch.shell = null;
      pinch.opened = false;
    };
    const getTouchMidpoint = (touches) => ({
      x: (touches[0].clientX + touches[1].clientX) / 2,
      y: (touches[0].clientY + touches[1].clientY) / 2,
    });
    const getTouchDistance = (touches) => {
      if (!touches || touches.length < 2) return 0;
      const first = touches[0];
      const second = touches[1];
      return Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY);
    };
    const mediaNode = mediaIsVideo ? (
        <DeckAutoplayVideo
          src={imageSrc}
          active={Boolean(active) && !preview}
          poster={media.thumbURL && media.thumbURL !== imageSrc && !/\.(mp4|webm|mov|m4v|ogg)(\?|#|$)/i.test(media.thumbURL) ? media.thumbURL : ""}
          onVideoRef={onVideoRef}
          className="pointer-events-none block w-full h-full object-cover"
        />
      ) : (
      <img
        src={imageSrc}
        alt={media?.name || dish.name}
        decoding="async"
        fetchPriority={active || preview ? "high" : "auto"}
        className="block w-full h-full object-cover"
        onLoad={onImageReady || undefined}
        onError={(e) => {
          e.currentTarget.src = DEFAULT_DISH_IMAGE;
          if (typeof onImageReady === "function") onImageReady();
        }}
      />
    );
    if (!hasCarousel && !zoomable) return mediaNode;
    return (
      <div
        className={`relative h-full w-full ${active ? "z-[20]" : "z-0"}`}
        onTouchStart={(event) => {
          if (!zoomable || mediaIsVideo || event.touches.length < 2) return;
          // Instagram-style: the photo itself zooms/pans under the fingers, then springs back.
          const el = event.currentTarget;
          const rect = el.getBoundingClientRect();
          const mid = getTouchMidpoint(event.touches);
          const shell = el.closest(".dish-card-shell");
          mediaPinchRef.current.startDistance = getTouchDistance(event.touches);
          mediaPinchRef.current.startMid = mid;
          mediaPinchRef.current.el = el;
          mediaPinchRef.current.shell = shell;
          mediaPinchRef.current.opened = false;
          window.clearTimeout(mediaPinchRef.current.resetTimer);
          scrollPanelActiveRef.current = true;
          setScrollPanelActive(true);
          dragX.set(0);
          dragY.set(0);
          el.style.transition = "none";
          el.style.transformOrigin = `${mid.x - rect.left}px ${mid.y - rect.top}px`;
          el.style.zIndex = "120";
          el.style.willChange = "transform";
          if (shell) {
            shell.style.overflow = "visible";
            shell.style.zIndex = "120";
          }
          // Only the photo stays visible while zooming (buttons, text, shades hide).
          el.classList.add("pinch-zoom-media");
          const deck = shell?.parentElement || null;
          deck?.classList.add("pinch-zoom-active");
          mediaPinchRef.current.deck = deck;
        }}
        onTouchMove={(event) => {
          const pinch = mediaPinchRef.current;
          if (!zoomable || mediaIsVideo || !pinch.startDistance || !pinch.el || event.touches.length < 2) return;
          event.stopPropagation();
          const scale = Math.min(4, Math.max(1, getTouchDistance(event.touches) / pinch.startDistance));
          const mid = getTouchMidpoint(event.touches);
          const dx = mid.x - pinch.startMid.x;
          const dy = mid.y - pinch.startMid.y;
          pinch.opened = true;
          dragX.set(0);
          dragY.set(0);
          pinch.el.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;
        }}
        onTouchEnd={(event) => {
          if (event.touches.length >= 2) return;
          endMediaPinch();
        }}
        onTouchCancel={endMediaPinch}
        onClickCapture={(event) => {
          if (event.target instanceof Element && event.target.closest('[aria-label="Play video"]')) return;
          if (Date.now() <= mediaPinchRef.current.suppressClickUntil) {
            event.stopPropagation();
            event.preventDefault();
            return;
          }
          if (hasCarousel || typeof onPlainTap !== "function") return;
          event.stopPropagation();
          event.preventDefault();
          onPlainTap();
        }}
      >
        {mediaNode}
        {hasCarousel ? (
          <>
            <button
              type="button"
              data-no-drag="true"
              className="absolute left-0 top-0 z-[9] h-full w-1/2"
              aria-label="Previous image"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                event.preventDefault();
                setMediaIndex(selectedIndex <= 0 ? items.length - 1 : selectedIndex - 1);
              }}
            />
            <button
              type="button"
              data-no-drag="true"
              className="absolute right-0 top-0 z-[9] h-full w-1/2"
              aria-label="Next image"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                event.preventDefault();
                setMediaIndex(selectedIndex >= items.length - 1 ? 0 : selectedIndex + 1);
              }}
            />
            {claudeUI ? (
              <>
                {/* Soft shade so the bars read on bright photos. */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 z-[9]"
                  style={{ height: 46, background: "linear-gradient(to bottom, rgba(0,0,0,0.32) 0%, rgba(0,0,0,0.12) 55%, rgba(0,0,0,0) 100%)" }}
                />
                <div className="pointer-events-none absolute z-[10] flex" style={{ left: 14, right: 14, top: 9, gap: 3 }}>
                  {items.map((item, index) => {
                    const seen = index < selectedIndex;
                    const current = index === selectedIndex;
                    return (
                      <span
                        key={`${item.cardURL || item.imageURL || index}-${index}`}
                        className="no-accent-border"
                        style={{
                          position: "relative",
                          flex: 1,
                          height: 2.5,
                          borderRadius: 999,
                          overflow: "hidden",
                          background: "rgba(255,255,255,0.3)",
                          boxShadow: "0 0 0 0.5px rgba(0,0,0,0.12)",
                        }}
                      >
                        <span
                          key={current ? `on-${selectedIndex}` : "off"}
                          className={current ? "cv-carousel-fill" : undefined}
                          style={{
                            position: "absolute",
                            inset: 0,
                            borderRadius: 999,
                            background: "#fff",
                            transformOrigin: "left center",
                            transform: current || seen ? "scaleX(1)" : "scaleX(0)",
                            opacity: current ? 1 : seen ? 0.62 : 0,
                            boxShadow: current ? "0 0 6px rgba(255,255,255,0.55)" : "none",
                          }}
                        />
                      </span>
                    );
                  })}
                </div>
              </>
            ) : (
            <div className="pointer-events-none absolute left-3 right-3 top-3 z-[10] flex gap-1.5">
              {items.map((item, index) => (
                <span
                  key={`${item.cardURL || item.imageURL || index}-${index}`}
                  className="h-1 rounded-full shadow-[0_1px_5px_rgba(0,0,0,0.5)] transition-opacity"
                  style={{
                    flex: 1,
                    backgroundColor: index === selectedIndex ? "rgba(255,255,255,0.98)" : "rgba(255,255,255,0.36)",
                  }}
                />
              ))}
            </div>
            )}
          </>
        ) : null}
      </div>
    );
  };

  const getActiveMediaDisplayName = (dish) => {
    return getActiveMediaItemForDish(dish)?.name || dish?.name || "";
  };

  // Claude TikTok: shade that hugs the text block (lives inside it, so every copy of the card —
  // current, next, flying-off — carries the exact same shade).
  const renderStackTextShade = (textBottomPx, textRightPx) => (
    <div
      aria-hidden="true"
      className="cv-stack-shade pointer-events-none absolute"
      style={{
        zIndex: -1,
        left: -20,
        right: -textRightPx,
        top: -64,
        bottom: -textBottomPx,
        background: "linear-gradient(to top, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.46) 38%, rgba(0,0,0,0.2) 72%, rgba(0,0,0,0) 100%)",
      }}
    />
  );

  const getTranslatePillStyle = (shown) => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    height: 28,
    marginBottom: 8,
    padding: "0 11px 0 9px",
    borderRadius: 999,
    background: shown ? "rgba(63,181,255,0.22)" : "rgba(0,0,0,0.5)",
    border: `1px solid ${shown ? "rgba(63,181,255,0.6)" : "rgba(255,255,255,0.28)"}`,
    color: "#fff",
    fontSize: 12.5,
    fontWeight: 700,
    backdropFilter: "blur(12px)",
    WebkitBackdropFilter: "blur(12px)",
  });
  const getTranslatePillLabel = (shown, ready) =>
    !shown
      ? appLanguage === "it" ? "Traduci in italiano" : "Translate to English"
      : ready
        ? appLanguage === "it" ? "Mostra originale" : "Show original"
        : appLanguage === "it" ? "Traduzione…" : "Translating…";

  const renderPreviewChrome = (dish, { compact = false, topRef = null, bottomRef = null } = {}) => {
    if (!dish) return null;
    const activeDishName = getActiveMediaDisplayName(dish);
    const activeMediaItem = getActiveMediaItemForDish(dish);
    const activeRating = activeMediaItem?.rating ?? dish?.rating;
    const previewAccentBorder = isRestaurantDish(dish) ? "restaurant-accent-border" : "default-accent-border";
    const previewRestaurantLabel = getSafeRestaurantLabel(dish);
    const previewPriceLabel = formatDishPrice(mergeDishWithActiveMediaDetails(dish, activeMediaItem));
    const previewUploadDate = getRelativeUploadTime(dish.createdAt);
    const previewStoryStats = dish?.id ? storyPushStatsByDish?.[dish.id] || null : null;
    const previewStoryPushCount = Number(previewStoryStats?.count || 0);
    const previewIsRestaurant = isRestaurantDish(dish);
    const previewDishLink = String(dish?.dishLink || "").trim();
    const previewHasRecipe = !previewIsRestaurant && (Boolean(String(dish?.recipeIngredients || "").trim()) || Boolean(String(dish?.recipeMethod || "").trim()));
    const previewHasRestaurantMap = previewIsRestaurant && Boolean(getSafeRestaurantPlaceId(dish) && previewRestaurantLabel);
    // In the TikTok layout the preview must decide "pill or no pill" exactly like the
    // live card does, so text and buttons sit in the same place before/after the swipe.
    const previewHasToggle = claudeStack ? getStackCardHasViewPill(dish) : previewHasRecipe || previewHasRestaurantMap;
    const previewBackAccent = previewHasRestaurantMap ? "#B93A32" : "#FFC247";
    const previewRaw = originalCard(dish);
    const previewSocial = dish?.id ? socialById[dish.id] || null : null;
    const previewLikeCount = previewSocial ? previewSocial.likes : Math.max(0, Number(dish.likes || 0));
    const previewLiked = Boolean(previewSocial?.liked);
    const previewCommentCount = previewSocial ? previewSocial.comments : 0;
    const previewNeedsTranslation = previewRaw ? dishNeedsTranslation(previewRaw, appLanguage) : false;
    const previewTranslationShown = previewNeedsTranslation && isDishTranslationShown(previewRaw, appLanguage);
    const previewTranslationReady = previewTranslationShown && isDishTranslationReady(previewRaw, appLanguage);
    const previewShowsShopping = Boolean(onShoppingListAction) && !previewIsRestaurant;
    const previewSelectedTextColor = previewHasRestaurantMap ? "#FFE7C7" : "#050505";

    return (
      <>
        {darkMode ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-[12] h-32 bg-gradient-to-b from-black/50 via-black/22 via-55% to-transparent"
            style={claudeUI ? { height: "11rem", background: "linear-gradient(to bottom, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.2) 45%, rgba(0,0,0,0.06) 75%, rgba(0,0,0,0) 100%)" } : PREVIEW_LAYER_STYLE}
          />
        ) : null}
        <div
          ref={topRef}
          className={`pointer-events-none absolute left-4 top-4 z-[13] flex max-w-[14.5rem] flex-col items-start gap-1.5 text-white`}
          style={PREVIEW_LAYER_STYLE}
        >
          {darkMode ? (
            <div className="flex min-w-0 items-center gap-2">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 ${previewAccentBorder} bg-black/35 text-sm font-bold`}>
                {dish.ownerPhotoURL ? (
                  <img src={dish.ownerPhotoURL} alt={dish.ownerName || "User"} className="h-full w-full object-cover" />
                ) : (
                  (dish.ownerName?.[0] || "U").toUpperCase()
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate text-[0.98rem] font-semibold leading-tight">{dish.ownerName || "Unknown"}</p>
                {previewUploadDate ? (
                  <div className="mt-0.5 truncate text-[0.82rem] font-medium leading-none text-white/75">
                    {previewUploadDate}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
          <div className="flex items-center gap-1.5">
            {!darkMode && dish?.dishMode ? <DishModeBadge dishMode={dish.dishMode} className="h-8 w-8 shrink-0 self-center" /> : null}
            {showStoryHistoryCounter ? (
              <div className="no-accent-border inline-flex h-8 items-center gap-1 rounded-full bg-black/70 px-3 text-xs font-semibold leading-none text-white shadow-[0_8px_22px_rgba(0,0,0,0.28)] backdrop-blur-md self-center">
                <StoryStatIcon size={12} />
                <span>:</span>
                <span>{previewStoryPushCount}</span>
              </div>
            ) : null}
          </div>
          {previewHasRestaurantMap && previewRestaurantLabel ? (
            <div className="cv-place-pill no-accent-border max-w-[13.5rem] truncate rounded-full border border-[#E64646]/18 bg-[rgba(35,12,12,0.76)] px-3.5 py-[0.42rem] text-[12px] font-semibold leading-none text-white shadow-[0_10px_24px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-[10px]">
              {previewRestaurantLabel}
            </div>
          ) : null}
        </div>
        <div className={`no-accent-border pointer-events-none absolute right-4 top-4 z-[13] inline-flex h-8 items-center gap-1.5 rounded-full bg-black/70 px-3 text-xs font-semibold leading-none text-white shadow-[0_8px_22px_rgba(0,0,0,0.28)] backdrop-blur-md`} style={PREVIEW_LAYER_STYLE}>
          <Users size={13} strokeWidth={2.25} />
          <span>{Math.max(0, Number(dish.saves || 0))}</span>
        </div>
        {previewHasToggle ? (
          <div className="pointer-events-none absolute left-5 z-[14]" style={{ bottom: viewToggleBottom }}>
            <div className="no-accent-border inline-flex h-8 items-center gap-0.5 rounded-full bg-black/82 p-0.5 text-white shadow-[0_8px_22px_rgba(0,0,0,0.24)] backdrop-blur-md">
              <div
                className="no-accent-border inline-flex h-7 items-center rounded-full px-2.5 text-[13px] font-semibold leading-none"
                style={{ backgroundColor: previewBackAccent, color: previewSelectedTextColor, WebkitTextFillColor: previewSelectedTextColor }}
              >
                {t("dish")}
              </div>
              <div className="no-accent-border inline-flex h-7 items-center rounded-full px-2.5 text-[13px] font-semibold leading-none text-white/95">
                {previewHasRestaurantMap ? t("restaurant") : t("recipe")}
              </div>
            </div>
          </div>
        ) : null}
        {actionLabel ? (
          <div className={claudeStack ? "cv-stack-col pointer-events-none absolute right-4 z-[14] flex flex-col items-center" : "pointer-events-none absolute right-6 z-[14] flex items-center gap-1.5"} style={{ bottom: actionBottom, ...(claudeStack ? { gap: 14 } : {}), ...PREVIEW_LAYER_STYLE }}>
            <div className={claudeUI ? (claudeStack ? "cv-count-btn cv-count-btn--stack" : "cv-count-btn") : "cv-card-icon-btn relative inline-flex h-14 w-10 items-center justify-center text-white drop-shadow-[0_2px_5px_rgba(0,0,0,0.55)]"}>
              {claudeUI ? null : <span className="absolute -top-1 left-1/2 min-h-[14px] -translate-x-1/2 text-[12px] font-bold leading-none" />}
              {claudeStack ? <CommentDotsIcon /> : <MessageCircle size={28} strokeWidth={2.15} />}
              {claudeStack && previewCommentCount > 0 ? <span className="cv-count">{previewCommentCount}</span> : null}
            </div>
            <div className={claudeUI ? (claudeStack ? "cv-count-btn cv-count-btn--stack" : "cv-count-btn") : "cv-card-icon-btn relative inline-flex h-14 w-10 -translate-x-1 items-center justify-center text-white drop-shadow-[0_2px_5px_rgba(0,0,0,0.55)]"}>
              {claudeUI ? null : <span className="absolute -top-1 left-1/2 min-h-[14px] -translate-x-1/2 text-[12px] font-bold leading-none">{Number(dish.likes || 0) > 0 ? Number(dish.likes || 0) : ""}</span>}
              {claudeStack ? (
                <Heart size={31} {...getStackHeartProps(previewLiked, previewIsRestaurant)} />
              ) : (
                <Heart size={31} strokeWidth={2.2} fill="none" />
              )}
              {claudeStack
                ? previewLikeCount > 0 ? <span className="cv-count">{previewLikeCount}</span> : null
                : claudeUI && Number(dish.likes || 0) > 0 ? <span className="cv-count">{Number(dish.likes || 0)}</span> : null}
            </div>
            {claudeStack ? (
              <div className="cv-count-btn cv-count-btn--stack cv-stack-share">
                <ShareArrowIcon />
              </div>
            ) : null}
            {claudeStack && previewShowsShopping ? (
              <div
                className="add-action-btn relative h-[3.75rem] w-[3.75rem] shrink-0 overflow-visible"
                style={{ borderColor: "#2BD36B", borderWidth: "2px", color: "#2BD36B", WebkitTextFillColor: "#2BD36B", backgroundColor: "rgba(7,20,11,0.82)" }}
              >
                <ShoppingCart size={27} strokeWidth={2.35} color="#2BD36B" />
              </div>
            ) : null}
            <div className={actionClassName || "add-action-btn no-accent-border w-14 h-14 text-[36px]"}>
              {actionLabel === "+" ? <Plus size={26} strokeWidth={2.1} /> : actionLabel}
            </div>
          </div>
        ) : null}
        {!compact && !claudeStack ? (
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 z-[12]"
            style={{
              height: claudeUI ? "58%" : "42%",
              background: claudeUI
                ? "linear-gradient(to top, rgba(0,0,0,0.94) 0%, rgba(0,0,0,0.82) 30%, rgba(0,0,0,0.45) 62%, rgba(0,0,0,0) 100%)"
                : "linear-gradient(to top, rgba(0,0,0,0.68) 0%, rgba(0,0,0,0.58) 42%, rgba(0,0,0,0.32) 72%, rgba(0,0,0,0) 100%)",
              ...(claudeUI ? {} : PREVIEW_LAYER_STYLE),
            }}
          />
        ) : null}
        {/* Live card: front face lives in a preserve-3d flip container with a backface-hidden face. */}
        <motion.div className="pointer-events-none absolute inset-0 z-[13]" style={{ transformStyle: "preserve-3d" }} initial={false} animate={{ rotateY: 0 }}>
        <div className="pointer-events-none absolute inset-0" style={{ backfaceVisibility: "hidden" }}>
        <div ref={bottomRef} className={`pointer-events-none absolute left-5 right-5 z-[13] text-white${claudeStack ? " cv-stack-meta" : ""}`} style={{ bottom: claudeStack ? (previewHasToggle ? viewToggleBottom + 42 : actionBottom + 4) : textBottom, ...(claudeStack ? { right: getStackTextRight(previewHasToggle), isolation: "isolate" } : {}), ...PREVIEW_LAYER_STYLE }}>
          {claudeStack && !compact ? renderStackTextShade(previewHasToggle ? viewToggleBottom + 42 : actionBottom + 4, getStackTextRight(previewHasToggle)) : null}
          {!darkMode ? (
            <div className="mb-1 flex items-center gap-2">
              <div className={`flex h-7 w-7 items-center justify-center overflow-hidden rounded-full border-2 ${previewAccentBorder} bg-white/20 text-xs font-bold`}>
                {dish.ownerPhotoURL ? (
                  <img src={dish.ownerPhotoURL} alt={dish.ownerName || "User"} className="h-full w-full object-cover" />
                ) : (
                  (dish.ownerName?.[0] || "U").toUpperCase()
                )}
              </div>
              <p className="text-lg font-semibold leading-none">{dish.ownerName || "Unknown"}</p>
            </div>
          ) : null}
          {claudeStack && previewNeedsTranslation ? (
            <div className="no-accent-border" style={getTranslatePillStyle(previewTranslationShown)}>
              {previewTranslationShown && !previewTranslationReady ? <span className="dishlist-action-spinner h-3 w-3" /> : <Languages size={14} strokeWidth={2.3} />}
              {getTranslatePillLabel(previewTranslationShown, previewTranslationReady)}
            </div>
          ) : null}
          <div className="cv-dish-title m-0 block w-full p-0 text-left text-2xl font-bold leading-[2rem] text-white" >{claudeStack ? (
            <span
              className="block"
              ref={(el) => {
                if (!el || !dish?.id) return;
                const clamped = el.scrollHeight - el.clientHeight > 2;
                if (Boolean(previewTitleClampedById[dish.id]) !== clamped) {
                  setPreviewTitleClampedById((prev) => ({ ...prev, [dish.id]: clamped }));
                }
              }}
              style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden", lineHeight: 1.14, maxHeight: "2.28em" }}
            >
              {activeDishName}
            </span>
          ) : activeDishName}</div>
          {claudeStack && previewTitleClampedById[dish?.id] ? (
            <div className="cv-title-more mt-1 mb-1.5 bg-transparent p-0 text-[0.82rem] font-semibold text-white/85">
              {appLanguage === "it" ? "…altro" : "…more"}
            </div>
          ) : null}
          {dish.description || previewDishLink ? (
            <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-white/80${claudeStack ? " mt-1.5" : ""}`}>
              {dish.description ? (
                <p className="min-w-0 flex-1 line-clamp-2">{dish.description}</p>
              ) : null}
              {previewDishLink ? (
                <span
                  className={darkMode
                    ? "no-accent-border inline-flex shrink-0 items-center gap-1 rounded-full bg-black/68 px-2.5 py-1 text-[11px] font-semibold text-white/92 shadow-[0_8px_22px_rgba(0,0,0,0.22)] backdrop-blur-md"
                    : `inline-flex shrink-0 items-center gap-1 rounded-full border-2 ${previewAccentBorder} bg-black/18 px-2.5 py-1 text-[11px] font-semibold text-white/92 backdrop-blur-[6px]`
                  }
                >
                  <span>Link</span>
                  <CornerUpRight className="h-3.5 w-3.5" strokeWidth={2.2} />
                </span>
              ) : null}
            </div>
          ) : null}
          {dish.taggedUserName ? (
            <div
              className={darkMode
                ? "no-accent-border mt-1 inline-flex max-w-full items-center rounded-full bg-black/68 px-3 py-1 text-[11px] font-semibold text-white/92 shadow-[0_8px_22px_rgba(0,0,0,0.22)] backdrop-blur-md"
                : `mt-1 inline-flex max-w-full items-center rounded-full border-2 ${previewAccentBorder} bg-black/18 px-3 py-1 text-[11px] font-semibold text-white/92 backdrop-blur-[6px]`
              }
            >
              @{String(dish.taggedUserName).replace(/^@+/, "")}
            </div>
          ) : null}
          {dish?.dishMode === "restaurant" ? (
            <div className="mt-1 flex flex-col items-start gap-1">
              <RatingStars value={activeRating} size="text-[1.05rem]" readOnly />
              {previewPriceLabel ? (
                <span
                  className={darkMode
                    ? "no-accent-border inline-flex rounded-full bg-black/68 px-2.5 py-1 text-[11px] font-black text-white/92 shadow-[0_8px_22px_rgba(0,0,0,0.22)] backdrop-blur-md"
                    : `inline-flex rounded-full border-2 ${previewAccentBorder} bg-black/18 px-2.5 py-1 text-[11px] font-black text-white/92 backdrop-blur-[6px]`
                  }
                >
                  {previewPriceLabel}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        </div>
        </motion.div>
      </>
    );
  };

  if (deckEmpty || !currentCard) {
    if (typeof onResetFeed === "function") {
      return (
        <div className={`flex items-center justify-center ${fitHeight ? "h-full" : "h-[70vh]"}`}>
          <img
            src="/logo-real.png"
            alt="DishList"
            className="h-20 w-20 object-contain dishlist-loading-logo"
          />
        </div>
      );
    }
    return (
      <div className={`flex flex-col items-center justify-center text-gray-500 text-lg ${fitHeight ? "h-full" : "h-[70vh]"}`}>
        You&apos;re all caught up!
        {hasMore ? (
          <button
            onClick={loadMoreDishes}
            disabled={loadingMore}
            className="mt-4 bg-black text-white px-6 py-3 rounded-full font-semibold disabled:opacity-60"
          >
            {loadingMore ? "Loading..." : "Load More"}
          </button>
        ) : (
          <button
            onClick={handleStartOver}
            className="mt-4 bg-black text-white px-6 py-3 rounded-full font-semibold"
          >
            Start Over
          </button>
        )}
      </div>
    );
  }

  const freezeCurrentMotion = promotedCardMotionLocked;
  const releasePromotedMotionLock = (event) => {
    if (outgoingSwipe || isEjecting) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const target = event.target;
    if (
      typeof Element !== "undefined" &&
      target instanceof Element &&
      target.closest("[data-no-drag='true']")
    ) {
      return;
    }
    resetDragPosition();
    finishOutgoingSwipe();
  };
  return (
    <div className={`flex flex-col items-center justify-center ${fitHeight ? "h-full min-h-0" : "min-h-[72vh]"}`}>
      <div
        ref={deckBoxRef}
        className={`relative w-full max-w-[29rem] ${fitHeight ? "h-full min-h-0" : "h-[74vh]"}`}
        onPointerDownCapture={(event) => {
          handleDeckMediaUnlock(event);
          releasePromotedMotionLock(event);
        }}
        onTouchStartCapture={(event) => {
          handleDeckMediaUnlock(event);
          releasePromotedMotionLock(event);
        }}
        onClickCapture={handleDeckMediaUnlock}
      >
        {nextCard ? (
          <motion.div
            ref={nextCardShellRef}
            className={`dish-card-shell pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-[28px] ${nextCardBorderClass === "border-[#E64646]" ? "dish-card-shell--restaurant" : "dish-card-shell--default"} ${getColoredCardClass(nextCard)} ${squareCardLayout ? "bg-black" : "bg-white"} ${fitHeight ? "h-full" : "h-[74vh]"}`}
            style={{
              scale: nextCardScale,
              zIndex: 0,
              borderColor: nextCardBorderClass === "border-[#E64646]" ? "#E64646" : "#E4B43F",
              // Same compositing as the live card (its own GPU layer). Without this, iOS draws the
              // preview's text/drop shadows and blurred pills differently from the live card.
              transformOrigin: "50% 50%",
              willChange: "transform",
              backfaceVisibility: "hidden",
            }}
          >
            {squareCardLayout ? (
              <div
                className="absolute left-5 right-5 z-0 flex items-center justify-center overflow-hidden"
                style={{
                  top: nextCompactMediaBounds.top,
                  bottom: nextCompactMediaBounds.bottom,
                  opacity: nextCompactMediaMeasured ? 1 : 0,
                }}
              >
                <div className="aspect-square max-h-full w-full overflow-hidden rounded-[1.45rem] bg-black">
                  {renderImage(nextCard, {
                    preview: true,
                    onVideoRef: (node) => {
                      nextVideoRef.current = node;
                    },
                  })}
                </div>
              </div>
            ) : (
              renderImage(nextCard, {
                preview: true,
                onVideoRef: (node) => {
                  nextVideoRef.current = node;
                },
              })
            )}
            {renderPreviewChrome(nextCard, {
              compact: squareCardLayout,
              topRef: nextTopMetadataRef,
              bottomRef: nextBottomMetadataRef,
            })}
          </motion.div>
        ) : null}
        <AnimatePresence>
          {outgoingSwipe ? (
            <motion.div
              layout={false}
              key={outgoingSwipe.key}
              className={`dish-card-shell pointer-events-none absolute inset-0 z-[70] overflow-hidden rounded-[28px] ${outgoingSwipe.borderClass} ${getColoredCardClass(outgoingSwipe.card)} ${outgoingSwipeSquareLayout ? "bg-black" : "bg-white"} ${fitHeight ? "h-full" : "h-[74vh]"}`}
              initial={{
                x: outgoingSwipe.startX,
                y: outgoingSwipe.startY,
                rotate: outgoingSwipe.rotateStart,
                opacity: 1,
              }}
              animate={{
                x: outgoingSwipe.targetX,
                y: outgoingSwipe.targetY,
                rotate: outgoingSwipe.rotateEnd,
                opacity: 1,
              }}
              exit={{ opacity: 0 }}
              transition={{
                x: { type: "tween", duration: outgoingSwipe.duration, ease: outgoingSwipe.ease || "linear" },
                y: Number.isFinite(outgoingSwipe.springVelocity)
                  ? { type: "spring", velocity: outgoingSwipe.springVelocity, stiffness: 240, damping: 31, restDelta: 6, restSpeed: 120 }
                  : { type: "tween", duration: outgoingSwipe.duration, ease: outgoingSwipe.ease || "linear" },
                rotate: { type: "tween", duration: outgoingSwipe.duration, ease: outgoingSwipe.ease || "linear" },
                opacity: { duration: 0.12 },
              }}
              style={{
                borderColor: outgoingSwipe.borderColor,
                transformOrigin: "50% 50%",
                willChange: "transform",
                backfaceVisibility: "hidden",
              }}
              onAnimationComplete={() => {
                finishOutgoingSwipe();
              }}
            >
              {outgoingSwipeSquareLayout ? (
                <div
                  className="absolute left-5 right-5 z-0 flex items-center justify-center overflow-hidden"
                  style={{
                    top: (outgoingSwipe.compactBounds || compactMediaBounds).top,
                    bottom: (outgoingSwipe.compactBounds || compactMediaBounds).bottom,
                  }}
                >
                  <div className="aspect-square max-h-full w-full overflow-hidden rounded-[1.45rem] bg-black">
                    {renderImage(outgoingSwipe.card, { preview: true })}
                  </div>
                </div>
              ) : (
                renderImage(outgoingSwipe.card, { preview: true })
              )}
              {renderPreviewChrome(outgoingSwipe.card, { compact: outgoingSwipeSquareLayout })}
              {!outgoingSwipe.targetX && claudeStack ? null : claudeUI && outgoingSwipe.targetX > 0 ? (
                <ClaudeAddCue full lock={SWIPE_EJECT_THRESHOLD} label={addCueLabel} />
              ) : claudeUI && outgoingSwipe.targetX ? (
                <div
                  className="pointer-events-none absolute inset-0 z-20"
                  style={{
                    background: outgoingSwipe.targetX > 0
                      ? "linear-gradient(90deg, rgba(43,211,107,0.05) 0%, rgba(43,211,107,0.42) 100%)"
                      : "linear-gradient(270deg, rgba(0,0,0,0.05) 0%, rgba(0,0,0,0.55) 100%)",
                    boxShadow: outgoingSwipe.targetX > 0 ? "inset 0 0 60px rgba(43,211,107,0.55)" : "inset 0 0 60px rgba(0,0,0,0.5)",
                  }}
                />
              ) : outgoingSwipe.targetX > 0 ? (
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#23C268]/22">
                  <div className="flex h-48 w-48 scale-110 flex-col items-center justify-center rounded-full border-4 border-[#23C268]/90 bg-black/45 px-5 text-center shadow-[0_0_42px_rgba(35,194,104,0.45)] backdrop-blur-sm">
                    {typeof onRightSwipe === "function" ? (
                      <>
                        <div className="mb-2 text-[1.15rem] font-black uppercase tracking-[0.1em] text-[#23C268]">
                          All dishes
                        </div>
                        <Plus size={92} strokeWidth={2.35} className="text-[#23C268]" />
                      </>
                    ) : (
                      <Plus size={110} strokeWidth={2.35} className="text-[#23C268]" />
                    )}
                  </div>
                </div>
              ) : (
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/30">
                  <div className="flex h-48 w-48 scale-110 items-center justify-center rounded-full border-4 border-white/80 bg-black/30 text-[110px] font-light leading-none text-white backdrop-blur-sm">
                    ×
                  </div>
                </div>
              )}
            </motion.div>
          ) : null}
        </AnimatePresence>
        {claudeStack && prevCard ? (
          <div className="pointer-events-none absolute inset-0 z-[75]">
            <motion.div
              className={`dish-card-shell absolute inset-0 overflow-hidden rounded-[28px] ${isRestaurantDish(prevCard) ? "dish-card-shell--restaurant" : "dish-card-shell--default"} ${getColoredCardClass(prevCard)} ${squareCardLayout ? "bg-black" : "bg-white"}`}
              style={{
                y: prevCardY,
                opacity: prevCardOpacity,
                borderColor: isRestaurantDish(prevCard) ? "#E64646" : "#E4B43F",
                willChange: "transform",
                backfaceVisibility: "hidden",
              }}
            >
              {squareCardLayout ? (
                <div className="absolute left-5 right-5 z-0 flex items-center justify-center overflow-hidden" style={{ top: compactMediaBounds.top, bottom: compactMediaBounds.bottom }}>
                  <div className="aspect-square max-h-full w-full overflow-hidden rounded-[1.45rem] bg-black">{renderImage(prevCard, { preview: true })}</div>
                </div>
              ) : (
                renderImage(prevCard, { preview: true })
              )}
              {renderPreviewChrome(prevCard, { compact: squareCardLayout })}
            </motion.div>
          </div>
        ) : null}
        <motion.div
          ref={currentCardShellRef}
          key={currentCard._key}
          drag={disabled || disableSwipeGestures || isEjecting || scrollPanelActive || visibleRestaurantMap ? false : true}
          dragDirectionLock={claudeStack}
          dragConstraints={claudeStack ? undefined : { left: 0, right: 0, top: 0, bottom: 0 }}
          dragElastic={0.74}
          dragMomentum={false}
          style={{
            x: freezeCurrentMotion ? 0 : dragX,
            y: freezeCurrentMotion ? 0 : liveCardY,
            rotate: freezeCurrentMotion ? 0 : cardRotate,
            transformOrigin: "50% 50%",
            willChange: "transform",
            backfaceVisibility: "hidden",
            touchAction: disableSwipeGestures ? "pan-y" : visibleRestaurantMap ? "auto" : "none",
            borderColor: freezeCurrentMotion ? currentCardBaseBorderColor : activeCardBorderColor,
          }}
          onPointerDownCapture={updateDragTiltFactor}
          onTouchStartCapture={(event) => {
            const touch = event.touches?.[0];
            if (!touch) return;
            updateDragTiltFactor({
              target: event.target,
              currentTarget: event.currentTarget,
              clientY: touch.clientY,
            });
          }}
          onDrag={updateDragRotation}
          onDragStart={() => setIsDragging(true)}
          onDragEnd={(e, info) => handleSwipeEnd(info, currentCard)}
          className={`dish-card-shell pressable-card relative ${isDragging ? "z-[70]" : "z-30"} overflow-hidden w-full cursor-grab rounded-[28px] ${currentCardBorderClass === "border-[#E64646]" ? "dish-card-shell--restaurant" : "dish-card-shell--default"} ${getColoredCardClass(currentCard)} ${visibleRestaurantMap ? "dish-card-shell--map-open" : ""} ${squareCardLayout ? "bg-black" : "bg-white"} ${fitHeight ? "h-full" : "h-[74vh]"}`}
        >
          {(actionLoading || secondaryActionLoading || tertiaryActionLoading || shoppingActionLoading) && !outgoingSwipe ? (
            <div className="pointer-events-none absolute inset-0 z-[90] flex items-center justify-center bg-black/34 backdrop-blur-[2px]">
              <div className="no-accent-border flex h-28 w-28 flex-col items-center justify-center rounded-full bg-black/78 text-[#2BD36B] shadow-[0_18px_48px_rgba(0,0,0,0.38)]">
                <span className="dishlist-action-spinner text-[2.15rem]" />
                <span className="mt-2 text-[12px] font-black uppercase tracking-[0.16em] text-white/88">Carica</span>
              </div>
            </div>
          ) : null}
          {swipeAddEnabled && !outgoingSwipe && claudeUI ? (
            <ClaudeAddCue dragX={dragX} lock={SWIPE_EJECT_THRESHOLD} label={addCueLabel} />
          ) : null}
          {swipeAddEnabled && !outgoingSwipe && !claudeUI && (
            <motion.div
              className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#23C268]/22"
              style={{ opacity: rightCueOpacity }}
            >
              <motion.div
                style={{ scale: rightCueScale }}
                className="flex h-48 w-48 flex-col items-center justify-center rounded-full border-4 border-[#23C268]/90 bg-black/45 px-5 text-center shadow-[0_0_42px_rgba(35,194,104,0.45)] backdrop-blur-sm"
              >
                {typeof onRightSwipe === "function" ? (
                  <>
                    <div className="mb-2 text-[1.15rem] font-black uppercase tracking-[0.1em] text-[#23C268]">
                      All dishes
                    </div>
                    <Plus size={92} strokeWidth={2.35} className="text-[#23C268]" />
                  </>
                ) : (
                  <Plus size={110} strokeWidth={2.35} className="text-[#23C268]" />
                )}
              </motion.div>
            </motion.div>
          )}
          {!outgoingSwipe ? (
            <motion.div
              className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/30"
              style={{ opacity: leftCueOpacity }}
            >
              <motion.div
                style={{ scale: leftCueScale }}
                className="w-48 h-48 rounded-full border-4 border-white/80 bg-black/30 backdrop-blur-sm flex items-center justify-center text-white text-[110px] leading-none font-light"
              >
                ×
              </motion.div>
            </motion.div>
          ) : null}
          {!darkMode ? (
            <div
              data-no-drag="true"
              className={`absolute top-4 left-1/2 z-30 -translate-x-1/2`}
              onPointerDownCapture={(e) => e.stopPropagation()}
              onPointerMoveCapture={(e) => e.stopPropagation()}
              onPointerUpCapture={(e) => e.stopPropagation()}
            >
              {hasAnyRecipeText && !currentCardRecipeOnly && !currentCardNoMediaSingleSide ? (
                <div className={`no-accent-border flex h-8 items-center gap-0.5 rounded-full border-2 ${restaurantAccentBorder} bg-black/65 p-0.5 text-white`}>
                  <button
                    data-no-drag="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setCardBackVisible(false);
                    }}
                    className={`no-accent-border inline-flex h-7 items-center rounded-full px-2.5 text-[13px] font-semibold leading-none ${
                      !visibleRecipe ? "" : "text-white/80"
                    }`}
                    style={!visibleRecipe ? { backgroundColor: cardBackAccent, color: cardBackSelectedTextColor, WebkitTextFillColor: cardBackSelectedTextColor } : undefined}
                  >
                    {cardFrontLabel}
                  </button>
                  <button
                    data-no-drag="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setCardBackVisible(true);
                    }}
                    className={`no-accent-border inline-flex h-7 items-center rounded-full px-2.5 text-[13px] font-semibold leading-none ${
                      visibleRecipe ? "" : "text-white/80"
                    }`}
                    style={visibleRecipe ? { backgroundColor: cardBackAccent, color: cardBackSelectedTextColor, WebkitTextFillColor: cardBackSelectedTextColor } : undefined}
                  >
                    {cardBackLabel}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
          {darkMode && !visibleRecipe ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 z-[24] h-32 bg-gradient-to-b from-black/50 via-black/22 via-55% to-transparent"
              style={claudeUI ? { height: "11rem", background: "linear-gradient(to bottom, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.2) 45%, rgba(0,0,0,0.06) 75%, rgba(0,0,0,0) 100%)" } : { backfaceVisibility: "hidden", transform: "translateZ(0)", willChange: "transform, opacity" }}
            />
          ) : null}
          <div
            ref={topMetadataRef}
            className={`absolute top-4 left-4 z-30 flex flex-col items-start gap-1.5 ${darkMode ? "max-w-[14.5rem]" : "max-w-[11.5rem]"} ${visibleRestaurantMap ? "hidden" : ""}`}
            style={{ backfaceVisibility: "hidden", transform: "translateZ(0)", willChange: "transform, opacity" }}
          >
            {darkMode ? (
              <div className="flex min-w-0 items-center gap-2 text-white">
                <div className={`h-10 w-10 shrink-0 overflow-hidden rounded-full border-2 ${restaurantAccentBorder} bg-black/35 flex items-center justify-center text-sm font-bold`}>
                  {currentCard.ownerPhotoURL ? (
                    <img
                      src={currentCard.ownerPhotoURL}
                      alt={currentCard.ownerName || "User"}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    (currentCard.ownerName?.[0] || "U").toUpperCase()
                  )}
                </div>
                <div className="min-w-0">
                  {currentCard.owner ? (
                    <Link
                      data-no-drag="true"
                      href={`/profile/${currentCard.owner}`}
                      className="block truncate text-[0.98rem] font-semibold leading-tight"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {currentCard.ownerName || "Unknown"}
                    </Link>
                  ) : (
                    <p
                      className="truncate text-[0.98rem] font-semibold leading-tight"
                    >
                      {currentCard.ownerName || "Unknown"}
                    </p>
                  )}
                  {uploadDateLabel ? (
                    <div className="mt-0.5 truncate text-[0.82rem] font-medium leading-none text-white/75">
                      {uploadDateLabel}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
            <div className="flex items-center gap-1.5">
              {!darkMode && currentCard?.dishMode ? <DishModeBadge dishMode={currentCard.dishMode} className="h-8 w-8 shrink-0 self-center" /> : null}
              {showStoryHistoryCounter && !currentCardNoMediaRecipeSide ? (
                <button
                  type="button"
                  data-no-drag="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setStoryHistoryOpen(true);
                  }}
                  className={darkMode
                    ? "no-accent-border inline-flex h-8 items-center gap-1 rounded-full bg-black/70 px-3 text-xs font-semibold leading-none text-white shadow-[0_8px_22px_rgba(0,0,0,0.28)] backdrop-blur-md self-center"
                    : `inline-flex h-8 items-center gap-1 rounded-full border-2 ${restaurantAccentBorder} bg-black/65 px-3 text-xs font-semibold leading-none text-white self-center`
                  }
                  aria-label="Open story push history"
                >
                  <StoryStatIcon size={12} />
                  <span>:</span>
                  <span>{currentStoryPushCount}</span>
                </button>
              ) : null}
            </div>
            {currentCardIsRestaurant && currentRestaurantPlaceId && currentRestaurantLabel ? (
              <button
                type="button"
                data-no-drag="true"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  event.preventDefault();
                  if (hasRestaurantMapView) setShowRecipe(true);
                }}
                className="cv-place-pill no-accent-border max-w-[13.5rem] truncate rounded-full border border-[#E64646]/18 bg-[rgba(35,12,12,0.76)] px-3.5 py-[0.42rem] text-[12px] font-semibold leading-none text-white shadow-[0_10px_24px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-[10px] transition active:scale-[0.98]"
                aria-label={`Open ${currentRestaurantLabel} on card map`}
              >
                {currentRestaurantLabel}
              </button>
            ) : null}
          </div>
          {!visibleRestaurantMap && tertiaryActionLabel && !hasBottomActionRow ? (
            <button
              type="button"
              data-no-drag="true"
              onClick={handleTertiaryActionPress}
              className={`absolute z-30 ${tertiaryActionClassName || "add-action-btn w-14 h-14"}`}
              style={{ bottom: actionBottom, right: actionLabel ? 168 : 96 }}
              aria-label="Additional action"
            >
              {tertiaryActionLabel === "list-plus" ? <ListPlus size={22} strokeWidth={2.1} /> : tertiaryActionLabel}
            </button>
          ) : null}
          {!visibleRestaurantMap ? (
            <>
              {currentCardNoMediaRecipeSide && showStoryHistoryCounter ? (
                <button
                  type="button"
                  data-no-drag="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setStoryHistoryOpen(true);
                  }}
                  className={darkMode
                    ? "no-accent-border absolute right-[5.65rem] top-4 z-30 inline-flex h-8 items-center gap-1 rounded-full bg-black/70 px-3 text-xs font-semibold leading-none text-white shadow-[0_8px_22px_rgba(0,0,0,0.28)] backdrop-blur-md"
                    : `absolute right-[5.65rem] top-4 z-30 inline-flex h-8 items-center gap-1 rounded-full border-2 ${restaurantAccentBorder} bg-black/65 px-3 text-xs font-semibold leading-none text-white`
                  }
                  style={{ backfaceVisibility: "hidden", transform: "translateZ(0)", willChange: "transform, opacity" }}
                  aria-label="Open story push history"
                >
                  <StoryStatIcon size={12} />
                  <span>:</span>
                  <span>{currentStoryPushCount}</span>
                </button>
              ) : null}
              <button
                type="button"
                data-no-drag="true"
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  if (typeof onSavesPress === "function") onSavesPress(originalCard(currentCard));
                }}
                className={darkMode
                  ? `no-accent-border absolute top-4 right-4 z-30 inline-flex h-8 items-center gap-1.5 rounded-full bg-black/70 px-3 text-xs font-semibold leading-none text-white shadow-[0_8px_22px_rgba(0,0,0,0.28)] backdrop-blur-md`
                  : `absolute top-4 right-4 z-30 inline-flex h-8 items-center gap-1.5 rounded-full border-2 ${restaurantAccentBorder} bg-black/65 px-3 text-xs font-semibold leading-none text-white`
                }
                style={{ backfaceVisibility: "hidden", transform: "translateZ(0)", willChange: "transform, opacity" }}
              >
                <Users size={13} strokeWidth={2.25} />
                <span>{Math.max(0, Number(currentCard.saves || 0))}</span>
              </button>
            </>
          ) : null}
          {shouldMovePrimaryActionTop ? (
            <button
              data-no-drag="true"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {}
              }}
              onPointerMove={(e) => {
                e.stopPropagation();
                e.preventDefault();
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
              }}
              onTouchStart={(e) => {
                e.stopPropagation();
                e.preventDefault();
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                e.preventDefault();
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {}
                handleActionPress(e);
              }}
              className={`absolute right-4 z-30 ${actionClassName || "add-action-btn no-accent-border text-[36px]"}`}
              style={{
                top: "3.75rem",
                width: "2.9rem",
                height: "2.9rem",
                borderWidth: "1.5px",
                backfaceVisibility: "hidden",
                transform: "translateZ(0)",
                willChange: "transform, opacity",
              }}
              aria-label="Action"
              disabled={disabled || actionLoading}
            >
              {actionLoading ? <span className="dishlist-action-spinner" /> : actionLabel === "+" ? <Plus size={26} strokeWidth={2.1} /> : actionLabel}
            </button>
          ) : null}
          {((darkMode && hasAnyRecipeText) || hasRestaurantMapView) && !currentCardRecipeOnly && !currentCardNoMediaSingleSide ? (
            <div
              data-no-drag="true"
              className={`absolute left-5 z-40`}
              style={{ bottom: viewToggleBottom }}
              onPointerDownCapture={(e) => e.stopPropagation()}
              onPointerMoveCapture={(e) => e.stopPropagation()}
              onPointerUpCapture={(e) => e.stopPropagation()}
            >
              <div className={`no-accent-border inline-flex h-8 items-center gap-0.5 rounded-full p-0.5 text-white shadow-[0_8px_22px_rgba(0,0,0,0.24)] ${
                visibleRestaurantMap ? "bg-black/95" : "bg-black/82 backdrop-blur-md"
              }`}>
                <button
                  data-no-drag="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setCardBackVisible(false);
                  }}
                  className={`no-accent-border inline-flex h-7 items-center rounded-full px-2.5 text-[13px] font-semibold leading-none ${
                    !visibleRecipe ? "" : "text-white/95"
                  }`}
                  style={!visibleRecipe ? { backgroundColor: cardBackAccent, color: cardBackSelectedTextColor, WebkitTextFillColor: cardBackSelectedTextColor } : undefined}
                >
                  {cardFrontLabel}
                </button>
                <button
                  data-no-drag="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setCardBackVisible(true);
                  }}
                  className={`no-accent-border inline-flex h-7 items-center rounded-full px-2.5 text-[13px] font-semibold leading-none ${
                    visibleRecipe ? "" : "text-white/95"
                  }`}
                  style={visibleRecipe ? { backgroundColor: cardBackAccent, color: cardBackSelectedTextColor, WebkitTextFillColor: cardBackSelectedTextColor } : undefined}
                >
                  {cardBackLabel}
                </button>
              </div>
            </div>
          ) : null}
          <motion.div
            className="absolute inset-0"
            style={{ transformStyle: "preserve-3d" }}
            animate={{ rotateY: visibleRecipe ? 180 : 0 }}
            transition={{ duration: currentCardNoMediaRecipeSide ? 0 : 0.35, ease: "easeInOut" }}
          >
            <div
              className={`absolute inset-0 ${visibleRecipe ? "pointer-events-none" : "pointer-events-auto"}`}
              style={{ backfaceVisibility: "hidden" }}
            >
              {!visibleRecipe && hasCardBackView && !currentCardRecipeOnly && !currentCardNoMediaSingleSide ? (
                <button
                  type="button"
                  className="absolute inset-0 z-10"
                  onPointerDown={(e) => {
                    cardBackTapCancelledRef.current = false;
                    cardBackTapRef.current = { x: e.clientX, y: e.clientY };
                  }}
                  onPointerMove={(e) => {
                    const start = cardBackTapRef.current;
                    if (!start) return;
                    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) {
                      cardBackTapCancelledRef.current = true;
                    }
                  }}
                  onPointerUp={(e) => {
                    const start = cardBackTapRef.current;
                    cardBackTapRef.current = null;
                    const moved = start ? Math.hypot(e.clientX - start.x, e.clientY - start.y) : 0;
                    if (moved > 10 || cardBackTapCancelledRef.current) return;
                    e.stopPropagation();
                    e.preventDefault();
                    setCardBackVisible(true);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    if (cardBackTapCancelledRef.current) {
                      cardBackTapCancelledRef.current = false;
                      return;
                    }
                    setCardBackVisible(true);
                  }}
                  style={{ touchAction: "manipulation" }}
                  aria-label={hasRestaurantMapView ? "Open restaurant map view" : "Open recipe view"}
                />
              ) : null}
              {squareCardLayout ? (
                <div
                  className="absolute left-5 right-5 z-20 flex items-center justify-center overflow-hidden"
                  style={{
                    top: compactMediaBounds.top,
                    bottom: compactMediaBounds.bottom,
                    opacity: compactMediaMeasured ? 1 : 0,
                  }}
                >
                  <div className="aspect-square max-h-full w-full overflow-hidden rounded-[1.45rem] bg-black">
                    {renderImage(currentCard, {
                      active: !visibleRecipe,
                      onVideoRef: (node) => {
                        currentVideoRef.current = node;
                      },
                      onPlainTap: hasCardBackView && !currentCardRecipeOnly && !currentCardNoMediaSingleSide ? () => setCardBackVisible(true) : null,
                    })}
                  </div>
                </div>
              ) : (
                renderImage(currentCard, {
                  active: !visibleRecipe,
                  onVideoRef: (node) => {
                    currentVideoRef.current = node;
                  },
                  onPlainTap: hasCardBackView && !currentCardRecipeOnly && !currentCardNoMediaSingleSide ? () => setCardBackVisible(true) : null,
                })
              )}
              {!visibleRecipe && isDishVideo(currentCard) ? (
                <div
                  data-no-drag="true"
                  className="absolute inset-0 z-[11]"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                  }}
                  aria-hidden="true"
                />
              ) : null}
              {!visibleRecipe && !squareCardLayout && !claudeStack ? (
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 z-[15]"
                  style={{
                    ...(claudeUI ? { zIndex: 20 } : null),
                    height: claudeUI ? "58%" : "42%",
                    background: claudeUI
                      ? "linear-gradient(to top, rgba(0,0,0,0.94) 0%, rgba(0,0,0,0.82) 30%, rgba(0,0,0,0.45) 62%, rgba(0,0,0,0) 100%)"
                      : "linear-gradient(to top, rgba(0,0,0,0.68) 0%, rgba(0,0,0,0.58) 42%, rgba(0,0,0,0.32) 72%, rgba(0,0,0,0) 100%)",
                    ...(claudeUI ? {} : { backfaceVisibility: "hidden", transform: "translateZ(0)", willChange: "transform, opacity" }),
                  }}
                />
              ) : null}
              {!visibleRecipe ? (
                <div
                  ref={bottomMetadataRef}
                  className={`absolute left-5 right-5 text-white z-20${claudeStack ? " cv-stack-meta" : ""}`}
                  style={{ bottom: claudeStack ? stackTextBottom : textBottom, ...(claudeStack ? { right: getStackTextRight(currentHasViewPill), isolation: "isolate" } : {}), backfaceVisibility: "hidden", transform: "translateZ(0)", willChange: "transform, opacity" }}
                >
                  {claudeStack && !squareCardLayout ? renderStackTextShade(stackTextBottom, getStackTextRight(currentHasViewPill)) : null}
                  {!darkMode ? (
                    <div className="flex items-center gap-2 mb-1">
                      <div className={`w-7 h-7 rounded-full border-2 ${restaurantAccentBorder} bg-white/20 overflow-hidden flex items-center justify-center text-xs font-bold`}>
                        {currentCard.ownerPhotoURL ? (
                          <img
                            src={currentCard.ownerPhotoURL}
                            alt={currentCard.ownerName || "User"}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          (currentCard.ownerName?.[0] || "U").toUpperCase()
                        )}
                      </div>
                      {currentCard.owner ? (
                        <Link
                          data-no-drag="true"
                          href={`/profile/${currentCard.owner}`}
                          className="text-lg font-semibold leading-none"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {currentCard.ownerName || "Unknown"}
                        </Link>
                      ) : (
                        <p className="text-lg font-semibold leading-none">
                          {currentCard.ownerName || "Unknown"}
                        </p>
                      )}
                    </div>
                  ) : null}
                  {currentCardNeedsTranslation ? (
                    <button
                      type="button"
                      data-no-drag="true"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        void hapticSelection();
                        if (rawCurrentCard) setDishTranslationShown(rawCurrentCard, appLanguage, !currentTranslationShown);
                      }}
                      className="no-accent-border"
                      style={{ ...getTranslatePillStyle(currentTranslationShown), pointerEvents: "auto" }}
                    >
                      {currentTranslationShown && !currentTranslationReady ? <span className="dishlist-action-spinner h-3 w-3" /> : <Languages size={14} strokeWidth={2.3} />}
                      {getTranslatePillLabel(currentTranslationShown, currentTranslationReady)}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    data-no-drag="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      router.push(`/dishes?q=${encodeURIComponent(currentActiveDishName || "")}`);
                    }}
                    className="cv-dish-title m-0 block w-full appearance-none bg-transparent p-0 text-left text-2xl font-bold leading-[2rem] text-white"
                  >
                    {claudeStack ? (
                      <span
                        ref={stackTitleRef}
                        className="block"
                        style={stackTitleExpanded ? { lineHeight: 1.14 } : { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden", lineHeight: 1.14, maxHeight: "2.28em" }}
                      >
                        {currentActiveDishName}
                      </span>
                    ) : (
                      currentActiveDishName
                    )}
                  </button>
                  {claudeStack && (stackTitleClamped || stackTitleExpanded) ? (
                    <button
                      type="button"
                      data-no-drag="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        setStackTitleExpanded((v) => !v);
                      }}
                      className="cv-title-more mt-1 mb-1.5 block bg-transparent p-0 text-left text-[0.82rem] font-semibold text-white/85"
                    >
                      {stackTitleExpanded
                        ? appLanguage === "it" ? "meno" : "less"
                        : appLanguage === "it" ? "…altro" : "…more"}
                    </button>
                  ) : null}
                    {currentCard.description || normalizedDishLink ? (
                    <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-white/80${claudeStack ? " mt-1.5" : ""}`}>
                    {currentCard.description ? (
                      <p
                        ref={descriptionRef}
                        data-no-drag={descriptionTruncated ? "true" : undefined}
                        onClick={(e) => {
                          if (!descriptionTruncated) return;
                          e.stopPropagation();
                          e.preventDefault();
                          setDescriptionModalOpen(true);
                        }}
                        onPointerDown={(e) => {
                          if (descriptionTruncated) e.stopPropagation();
                        }}
                        className={`min-w-0 flex-1 line-clamp-2 ${descriptionTruncated ? "cursor-pointer" : ""}`}
                        title={descriptionTruncated ? currentCard.description : undefined}
                      >
                        {currentCard.description}
                      </p>
                    ) : null}
                    {normalizedDishLink ? (
                      <a
                        href={normalizedDishLink}
                        target="_blank"
                        rel="noreferrer"
                        data-no-drag="true"
                        onClick={(e) => {
                          e.stopPropagation();
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                        }}
                        className={darkMode
                          ? "no-accent-border inline-flex shrink-0 items-center gap-1 rounded-full bg-black/68 px-2.5 py-1 text-[11px] font-semibold text-white/92 shadow-[0_8px_22px_rgba(0,0,0,0.22)] backdrop-blur-md"
                          : `inline-flex shrink-0 items-center gap-1 rounded-full border-2 ${restaurantAccentBorder} bg-black/18 px-2.5 py-1 text-[11px] font-semibold text-white/92 backdrop-blur-[6px]`
                        }
                      >
                        <span>Link</span>
                        <CornerUpRight className="h-3.5 w-3.5" strokeWidth={2.2} />
                      </a>
                    ) : null}
                  </div>
                  ) : null}
                  {currentCard.taggedUserName ? (
                    currentCard.taggedUserId ? (
                      <Link
                        data-no-drag="true"
                        href={currentUser?.uid && currentCard.taggedUserId === currentUser.uid ? "/profile" : `/profile/${currentCard.taggedUserId}`}
                        className={darkMode
                          ? "no-accent-border mt-1 inline-flex max-w-full items-center rounded-full bg-black/68 px-3 py-1 text-[11px] font-semibold text-white/92 shadow-[0_8px_22px_rgba(0,0,0,0.22)] backdrop-blur-md"
                          : `mt-1 inline-flex max-w-full items-center rounded-full border-2 ${restaurantAccentBorder} bg-black/18 px-3 py-1 text-[11px] font-semibold text-white/92 backdrop-blur-[6px]`
                        }
                        onClick={(e) => e.stopPropagation()}
                      >
                        @{String(currentCard.taggedUserName).replace(/^@+/, "")}
                      </Link>
                    ) : (
                      <div
                        className={darkMode
                          ? "no-accent-border mt-1 inline-flex max-w-full items-center rounded-full bg-black/68 px-3 py-1 text-[11px] font-semibold text-white/92 shadow-[0_8px_22px_rgba(0,0,0,0.22)] backdrop-blur-md"
                          : `mt-1 inline-flex max-w-full items-center rounded-full border-2 ${restaurantAccentBorder} bg-black/18 px-3 py-1 text-[11px] font-semibold text-white/92 backdrop-blur-[6px]`
                        }
                      >
                        @{String(currentCard.taggedUserName).replace(/^@+/, "")}
                      </div>
                    )
                  ) : null}
                  {currentCard?.dishMode === "restaurant" ? (
                    <div className="mt-1 flex flex-col items-start gap-1">
                      <RatingStars value={currentActiveRating} size="text-[1.05rem]" readOnly />
                      {currentDishPriceLabel ? (
                        <span
                          className={darkMode
                            ? "no-accent-border inline-flex rounded-full bg-black/68 px-2.5 py-1 text-[11px] font-black text-white/92 shadow-[0_8px_22px_rgba(0,0,0,0.22)] backdrop-blur-md"
                            : `inline-flex rounded-full border-2 ${restaurantAccentBorder} bg-black/18 px-2.5 py-1 text-[11px] font-black text-white/92 backdrop-blur-[6px]`
                          }
                        >
                          {currentDishPriceLabel}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div
              className={`${claudeUI && !hasRestaurantMapView ? `cv-recipe-back ${visibleRecipe ? "cv-recipe-back--open " : ""}` : ""}absolute inset-0 overflow-hidden ${
                darkMode ? "bg-[#101010] text-white" : "bg-white text-black"
              } ${hasRestaurantMapView ? "p-0" : "p-6 pt-16"} ${visibleRecipe ? "pointer-events-auto" : "pointer-events-none"}`}
              style={{ transform: "rotateY(180deg)", backfaceVisibility: "hidden" }}
            >
              {claudeUI && !hasRestaurantMapView ? (
                <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                  {visibleRecipe && hasDishMedia(currentCard) ? (
                    <img
                      src={getDishImageUrl(currentCard, "thumb")}
                      alt=""
                      className="no-accent-border"
                      style={{ position: "absolute", inset: "-12%", width: "124%", height: "124%", objectFit: "cover", filter: "blur(26px) saturate(150%)", opacity: 0.9 }}
                    />
                  ) : null}
                  <div style={{ position: "absolute", inset: 0, background: "radial-gradient(110% 55% at 15% 0%, rgba(255,176,32,0.3) 0%, rgba(255,176,32,0) 65%), linear-gradient(180deg, rgba(10,10,11,0.35) 0%, rgba(10,10,11,0.62) 50%, rgba(10,10,11,0.85) 100%)" }} />
                </div>
              ) : null}
              {!hasRestaurantMapView && !currentCardNoMediaSingleSide ? (
                <button
                  type="button"
                  className="absolute inset-0 z-10"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    if (!currentCardRecipeOnly) setCardBackVisible(false);
                  }}
                  aria-label="Close recipe view"
                />
              ) : null}
              {hasRestaurantMapView ? (
                <div className="absolute inset-0 bg-black shadow-none">
                  <RestaurantMapView
                    groups={currentRestaurantMapGroups}
                    initialSelectedPlaceId={currentRestaurantPlaceId}
                    showSearch={false}
                    embedded
                    onMapClick={() => {
                      if (!currentCardRecipeOnly) setCardBackVisible(false);
                    }}
                  />
                </div>
              ) : claudeUI ? (
              <div
                className="cv-rb pointer-events-none absolute z-20 flex min-h-0 flex-col"
                style={{
                  left: 18,
                  right: 18,
                  top: "6.2rem",
                  // Only the "+" stays bottom-right (and the dish/recipe toggle bottom-left).
                  bottom: claudeStack ? actionBottom + 72 : recipeContentBottom,
                  gap: 10,
                }}
              >
                <div className="shrink-0">
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, height: 24, padding: "0 10px", borderRadius: 999, background: "#ffb020", color: "#1a1205", fontSize: 12, fontWeight: 800, letterSpacing: "0.02em" }}>
                      <ChefHat size={13} strokeWidth={2.5} />
                      {t("recipe").charAt(0).toUpperCase() + t("recipe").slice(1)}
                    </span>
                    {hasIngredientsText || hasMethodText ? (
                      <span style={{ fontSize: 12.5, fontWeight: 650, color: "rgba(255,255,255,0.62)" }}>
                        {hasIngredientsText ? `${currentIngredientItems.length} ${appLanguage === "it" ? "ingredienti" : "ingredients"}` : appLanguage === "it" ? "Procedimento" : "Method"}
                      </span>
                    ) : null}
                  </div>
                  <h2
                    className="cv-dish-title"
                    style={{ margin: "8px 0 0", fontSize: "1.7rem", lineHeight: 1.12, display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden" }}
                  >
                    {currentActiveDishName}
                  </h2>
                </div>

                {!hasAnyRecipeText ? (
                  <div className="cv-rb-panel" style={{ flex: "1 1 auto", display: "grid", placeItems: "center", textAlign: "center" }}>
                    <div>
                      <ChefHat size={30} strokeWidth={2} style={{ display: "block", color: "rgba(255,200,90,0.75)", margin: "0 auto 8px" }} />
                      <div style={{ fontSize: 16, fontWeight: 750, color: "rgba(255,255,255,0.7)" }}>
                        {appLanguage === "it" ? "Nessuna ricetta inserita" : "No recipe provided"}
                      </div>
                    </div>
                  </div>
                ) : null}

                {hasAnyRecipeText ? (() => {
                  const bothSections = hasIngredientsText && hasMethodText;
                  const activeTab = !hasIngredientsText ? "method" : !hasMethodText ? "ingredients" : recipeTab;
                  // Pressing inside the scroll area pauses card swiping so the text can scroll.
                  const holdScroll = {
                    onPointerDown: (e) => {
                      e.stopPropagation();
                      scrollPanelActiveRef.current = true;
                      setScrollPanelActive(true);
                    },
                    onPointerUp: () => {
                      scrollPanelActiveRef.current = false;
                      setScrollPanelActive(false);
                    },
                    onPointerCancel: () => {
                      scrollPanelActiveRef.current = false;
                      setScrollPanelActive(false);
                    },
                    onTouchEnd: () => {
                      scrollPanelActiveRef.current = false;
                      setScrollPanelActive(false);
                    },
                  };
                  return (
                    <div className="cv-rb-panel cv-rb-sheet" style={{ flex: "1 1 0", minHeight: 0 }}>
                      {bothSections ? (
                        <div className="cv-rb-tabs" data-no-drag="true">
                          {[
                            { key: "ingredients", label: appLanguage === "it" ? "Ingredienti" : "Ingredients", count: currentIngredientItems.length },
                            { key: "method", label: appLanguage === "it" ? "Procedimento" : "Method" },
                          ].map((tab) => (
                            <button
                              key={tab.key}
                              type="button"
                              data-no-drag="true"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                void hapticSelection();
                                setRecipeTab(tab.key);
                              }}
                              className={`cv-rb-tab${activeTab === tab.key ? " is-active" : ""}`}
                            >
                              {tab.label}
                              {tab.count ? <span className="cv-rb-tab-count">{tab.count}</span> : null}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="cv-rb-head">
                          <span className="cv-rb-title">
                            {activeTab === "ingredients" ? (appLanguage === "it" ? "Ingredienti" : "Ingredients") : appLanguage === "it" ? "Procedimento" : "Method"}
                          </span>
                        </div>
                      )}
                      <div
                        key={activeTab}
                        ref={activeTab === "ingredients" ? ingredientsPanelRef : methodPanelRef}
                        data-no-drag="true"
                        className="cv-rb-scroll"
                        {...holdScroll}
                      >
                        {activeTab === "ingredients" ? (
                          <>
                            <ul className="cv-rb-ingredients">
                              {currentIngredientItems.map((item) => {
                                const color = getIngredientColor(item.color);
                                return (
                                  <li key={item.key}>
                                    <span className="cv-rb-dot" style={{ background: color.darkText || color.border, boxShadow: `0 0 10px ${(color.darkText || color.border)}66` }} />
                                    <span className="cv-rb-ing-name">{item.name}</span>
                                  </li>
                                );
                              })}
                            </ul>
                            {showShoppingListAction ? (
                              <button
                                type="button"
                                data-no-drag="true"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => handleShoppingListActionPress(e)}
                                className="cv-rb-cart"
                                disabled={disabled || shoppingActionLoading}
                              >
                                {shoppingActionLoading ? <span className="dishlist-action-spinner h-4 w-4" /> : <ShoppingCart size={16} strokeWidth={2.4} />}
                                {appLanguage === "it" ? "Aggiungi alla lista della spesa" : "Add to shopping list"}
                              </button>
                            ) : null}
                          </>
                        ) : (
                          <p className="cv-rb-method-text">{String(currentCard.recipeMethod || "").trim()}</p>
                        )}
                      </div>
                    </div>
                  );
                })() : null}

                <button
                  type="button"
                  data-no-drag="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    openComments("recipe");
                  }}
                  className="cv-rb-comment pointer-events-auto"
                >
                  {recipePreviewComment ? (
                    <>
                      <span className="cv-rb-avatar">
                        {recipePreviewComment.userPhotoURL ? (
                          <img src={recipePreviewComment.userPhotoURL} alt="" loading="lazy" decoding="async" />
                        ) : (
                          recipePreviewComment.userName?.[0] || "U"
                        )}
                      </span>
                      <span className="cv-rb-comment-text">
                        <strong>{recipePreviewComment.userName || "User"}</strong> {recipePreviewComment.text}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="cv-rb-avatar cv-rb-avatar--icon"><MessageCircle size={15} strokeWidth={2.3} /></span>
                      <span className="cv-rb-comment-text">{t("Comment on the recipe")}</span>
                    </>
                  )}
                  {recipeCommentCount > 0 ? <span className="cv-rb-count">{recipeCommentCount}</span> : null}
                </button>
              </div>
              ) : (
              <div
                className="pointer-events-none absolute left-6 right-6 top-16 z-20 min-h-0 flex flex-col"
                style={{ bottom: `${recipeContentBottom}px` }}
              >
                <div className="mb-5 shrink-0">
                  {claudeUI ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 28, padding: "0 12px", borderRadius: 999, background: "#ffb020", color: "#1a1205", fontSize: 13, fontWeight: 800, boxShadow: "0 8px 22px rgba(255,176,32,0.35)" }}>
                      <ChefHat size={15} strokeWidth={2.4} />
                      {t("recipe").charAt(0).toUpperCase() + t("recipe").slice(1)}
                    </span>
                  ) : (
                  <div className={`text-[11px] font-semibold uppercase tracking-[0.18em] ${darkMode ? "text-white/42" : "text-black/40"}`}>
                    Recipe
                  </div>
                  )}
                  <h2 className="cv-dish-title mt-2 text-[2rem] leading-none font-bold tracking-tight">{currentActiveDishName}</h2>
                </div>
                <div className="flex min-h-0 flex-1 flex-col gap-4">
                  {!hasAnyRecipeText ? (
                    <div className={`flex min-h-0 flex-1 items-center justify-center rounded-[1.6rem] border px-6 py-8 text-center shadow-[0_12px_30px_rgba(0,0,0,0.04)] ${
                      darkMode ? "border-white/10 bg-[#1A1A1A]" : "border-black/8 bg-[linear-gradient(180deg,#FFFDFC_0%,#F7F2E8_100%)]"
                    }`}>
                      <div className={`text-[1.65rem] font-bold tracking-tight ${darkMode ? "text-white/42" : "text-black/42"}`}>
                        No recipe provided
                      </div>
                    </div>
                  ) : null}
                  {hasIngredientsText ? (
                  <div
                    ref={ingredientsPanelRef}
                    data-no-drag="true"
                    className={`min-h-0 flex-1 rounded-[1.4rem] border-2 ${restaurantAccentBorder} px-4 py-4 shadow-[0_12px_30px_rgba(0,0,0,0.04)] overflow-hidden relative ${
                      darkMode ? "bg-[#1A1A1A] text-white" : "bg-white"
                    }`}
                  >
                    <div className="mb-1 pr-10">
                      <h3 className={`text-[13px] font-semibold uppercase tracking-[0.16em] ${darkMode ? "text-white/45" : "text-black/45"}`}>Ingredients</h3>
                      {recipePanelOverflow.ingredients ? (
                        <button
                          type="button"
                          data-no-drag="true"
                          data-expand-panel="true"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            scrollPanelActiveRef.current = true;
                            setScrollPanelActive(true);
                          }}
                          onPointerUp={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            openRecipePanelModal("ingredients");
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            openRecipePanelModal("ingredients");
                          }}
                          className={`pointer-events-auto absolute right-3 top-3 z-30 inline-flex h-8 w-8 items-center justify-center rounded-full border-2 ${restaurantAccentBorder} ${
                            darkMode ? "bg-[#242424] text-white/70" : "bg-[#F7F5EF] text-black/65"
                          }`}
                          style={{ touchAction: "manipulation" }}
                          aria-label="Open ingredients full screen"
                        >
                          <Maximize2 size={14} />
                        </button>
                      ) : null}
                    </div>
                    {currentIngredientItems.length ? (
                      <div className="flex flex-wrap gap-2">
                        {currentIngredientItems.map((item) => {
                          return (
                            <span
                              key={item.key}
                              className="inline-flex min-h-8 items-center rounded-full border px-3 py-1 text-[13px] font-semibold leading-none"
                              style={getIngredientPillStyle(item.color, darkMode)}
                            >
                              {item.name}
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <p className={`text-sm leading-6 whitespace-pre-wrap ${darkMode ? "text-white/78" : "text-black/80"}`}>
                        {currentCard.recipeIngredients}
                      </p>
                    )}
                  </div>
                  ) : null}
                  {hasMethodText ? (
                  <div
                    ref={methodPanelRef}
                    data-no-drag="true"
                    className={`min-h-0 flex-1 rounded-[1.4rem] border-2 ${restaurantAccentBorder} px-4 py-4 shadow-[0_12px_30px_rgba(0,0,0,0.04)] overflow-hidden relative ${
                      darkMode ? "bg-[#1A1A1A] text-white" : "bg-white"
                    }`}
                  >
                    <div className="mb-1 pr-10">
                      <h3 className={`text-[13px] font-semibold uppercase tracking-[0.16em] ${darkMode ? "text-white/45" : "text-black/45"}`}>Method</h3>
                      {recipePanelOverflow.method ? (
                        <button
                          type="button"
                          data-no-drag="true"
                          data-expand-panel="true"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            scrollPanelActiveRef.current = true;
                            setScrollPanelActive(true);
                          }}
                          onPointerUp={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            openRecipePanelModal("method");
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            openRecipePanelModal("method");
                          }}
                          className={`pointer-events-auto absolute right-3 top-3 z-30 inline-flex h-8 w-8 items-center justify-center rounded-full border-2 ${restaurantAccentBorder} ${
                            darkMode ? "bg-[#242424] text-white/70" : "bg-[#F7F5EF] text-black/65"
                          }`}
                          style={{ touchAction: "manipulation" }}
                          aria-label="Open method full screen"
                        >
                          <Maximize2 size={14} />
                        </button>
                      ) : null}
                    </div>
                    <p className={`text-sm leading-6 whitespace-pre-wrap ${darkMode ? "text-white/78" : "text-black/80"}`}>
                      {currentCard.recipeMethod}
                    </p>
                  </div>
                  ) : null}
                  <button
                    type="button"
                    data-no-drag="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      openComments("recipe");
                    }}
                    className={`pointer-events-auto flex w-full shrink-0 items-center gap-3 rounded-[1.25rem] border-2 ${restaurantAccentBorder} px-3 py-3 text-left ${
                      darkMode ? "bg-[#181818] text-white" : "bg-white text-black"
                    }`}
                  >
                    {recipePreviewComment ? (
                      <>
                        <div className={`flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-[12px] font-bold ${
                          darkMode ? "bg-white/12 text-white/70" : "bg-black/10 text-black/70"
                        }`}>
                          {recipePreviewComment.userPhotoURL ? (
                            <img
                              src={recipePreviewComment.userPhotoURL}
                              alt={recipePreviewComment.userName || "User"}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            recipePreviewComment.userName?.[0] || "U"
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className={`truncate text-[13px] leading-5 ${darkMode ? "text-white/82" : "text-black/78"}`}>
                            <span className={`font-semibold ${darkMode ? "text-white" : "text-black"}`}>
                              {recipePreviewComment.userName || "User"}
                            </span>{" "}
                            {recipePreviewComment.text}
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className={`min-w-0 flex-1 text-[13px] font-semibold ${darkMode ? "text-white/76" : "text-black/70"}`}>
                        {t("Comment on the recipe")}
                      </div>
                    )}
                    {recipeCommentCount > 0 ? (
                      <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-bold ${
                        darkMode ? "bg-white/10 text-white" : "bg-black/6 text-black"
                      }`}>
                        {recipeCommentCount}
                      </span>
                    ) : null}
                  </button>
                </div>
              </div>
              )}
            </div>
          </motion.div>

          {!visibleRestaurantMap && (actionLabel || showShoppingListAction) && !hasBottomActionRow ? (
            <div
              className={`${recipeFaceClearsSideButtons ? "cv-col--recipe-face " : ""}${claudeStack ? "cv-stack-col absolute right-4 z-30 flex flex-col items-center" : `absolute right-6 z-30 flex items-center gap-1.5`}`}
              style={{ bottom: actionBottom, ...(claudeStack ? { gap: 14 } : {}), backfaceVisibility: "hidden", transform: "translateZ(0)", willChange: "transform, opacity" }}
            >
              <button
                type="button"
                data-no-drag="true"
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  openComments("dish");
                }}
                className={claudeUI ? (claudeStack ? "cv-count-btn cv-count-btn--stack" : "cv-count-btn") : "cv-card-icon-btn relative inline-flex h-14 w-10 items-center justify-center text-white drop-shadow-[0_2px_5px_rgba(0,0,0,0.55)]"}
                aria-label="Open comments"
              >
                {claudeUI ? null : <span className="absolute -top-1 left-1/2 min-h-[14px] -translate-x-1/2 text-[12px] font-bold leading-none">{dishCommentCount > 0 ? dishCommentCount : ""}</span>}
                {claudeStack ? <CommentDotsIcon /> : <MessageCircle size={28} strokeWidth={2.15} />}
                {claudeUI && (dishCommentCount > 0 ? dishCommentCount : "") !== "" ? <span className="cv-count">{dishCommentCount > 0 ? dishCommentCount : ""}</span> : null}
              </button>
              <button
                type="button"
                data-no-drag="true"
                onPointerDown={(e) => {
                  void handleLikePress(e);
                }}
                onPointerMove={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                className={claudeUI ? (claudeStack ? "cv-count-btn cv-count-btn--stack" : "cv-count-btn") : "cv-card-icon-btn relative inline-flex h-14 w-10 -translate-x-1 items-center justify-center text-white drop-shadow-[0_2px_5px_rgba(0,0,0,0.55)]"}
                aria-label={dishLiked ? "Unlike dish" : "Like dish"}
                aria-disabled={dishLikeSaving}
              >
                {claudeUI ? null : <span className="absolute -top-1 left-1/2 min-h-[14px] -translate-x-1/2 text-[12px] font-bold leading-none">{dishLikeCount > 0 ? dishLikeCount : ""}</span>}
                {claudeStack ? (
                  <Heart size={31} {...getStackHeartProps(dishLiked, currentCardIsRestaurant)} />
                ) : (
                  <Heart
                    size={31}
                    strokeWidth={2.2}
                    className={dishLiked ? "" : "text-white"}
                    fill={dishLiked ? (currentCardIsRestaurant ? "#E64646" : "#E4B43F") : "none"}
                    color={dishLiked ? (currentCardIsRestaurant ? "#E64646" : "#E4B43F") : "currentColor"}
                  />
                )}
                {claudeUI && (dishLikeCount > 0 ? dishLikeCount : "") !== "" ? <span className="cv-count">{dishLikeCount > 0 ? dishLikeCount : ""}</span> : null}
              </button>
              {claudeStack ? (
                <button
                  type="button"
                  data-no-drag="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    if (!currentUser?.uid) {
                      if (typeof onAuthRequired === "function") onAuthRequired();
                      return;
                    }
                    setShareDish(originalCard(currentCard));
                  }}
                  className="cv-count-btn cv-count-btn--stack cv-stack-share"
                  aria-label={appLanguage === "it" ? "Invia piatto" : "Send dish"}
                >
                  <ShareArrowIcon />
                </button>
              ) : null}
              {showShoppingListAction ? (
                <button
                  data-no-drag="true"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {}
                  }}
                  onPointerMove={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                  }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                  }}
                  onTouchStart={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    try {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    } catch {}
                    handleShoppingListActionPress(e);
                  }}
                  className="add-action-btn relative h-[3.75rem] w-[3.75rem] shrink-0 overflow-visible"
                  style={{
                    borderColor: "#2BD36B",
                    borderWidth: "2px",
                    color: "#2BD36B",
                    WebkitTextFillColor: "#2BD36B",
                    backgroundColor: "rgba(7,20,11,0.82)",
                  }}
                  aria-label="Aggiungi alla lista della spesa"
                  disabled={disabled || shoppingActionLoading}
                >
                  <AnimatePresence>
                    {shoppingCartBurstId ? (
                      <motion.span
                        key={shoppingCartBurstId}
                        className="pointer-events-none absolute inset-0 z-[2]"
                        initial={{ opacity: 1 }}
                        animate={{ opacity: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.72, ease: "easeOut" }}
                        aria-hidden="true"
                      >
                        {[0, 1, 2].map((dot) => (
                          <motion.span
                            key={dot}
                            className="absolute h-2 w-2 rounded-full"
                            style={{
                              left: dot === 0 ? "30%" : dot === 1 ? "48%" : "64%",
                              top: dot === 0 ? "-0.45rem" : dot === 1 ? "-0.85rem" : "-0.35rem",
                              backgroundColor: dot === 0 ? "#2BD36B" : dot === 1 ? "#E4B43F" : "#7DD3FC",
                              boxShadow: "0 0 12px rgba(43,211,107,0.45)",
                            }}
                            initial={{ y: -18, x: dot === 0 ? -18 : dot === 1 ? 0 : 18, scale: 0.72, opacity: 0 }}
                            animate={{ y: 22, x: dot === 0 ? 6 : dot === 1 ? 0 : -6, scale: [0.72, 1, 0.55], opacity: [0, 1, 0] }}
                            transition={{ duration: 0.62, delay: dot * 0.055, ease: "easeInOut" }}
                          />
                        ))}
                        <motion.span
                          className="absolute inset-[-0.25rem] rounded-full"
                          style={{ border: "1px solid rgba(43,211,107,0.78)" }}
                          initial={{ scale: 0.78, opacity: 0.5 }}
                          animate={{ scale: 1.28, opacity: 0 }}
                          transition={{ duration: 0.58, ease: "easeOut" }}
                        />
                      </motion.span>
                    ) : null}
                  </AnimatePresence>
                  {shoppingActionLoading ? (
                    <span className="dishlist-action-spinner" />
                  ) : (
                    <ShoppingCart size={27} strokeWidth={2.35} color="#2BD36B" />
                  )}
                </button>
              ) : null}
              {!shouldMovePrimaryActionTop && actionLabel ? (
              <button
                data-no-drag="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {}
                }}
                onPointerMove={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onTouchStart={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {}
                  handleActionPress(e);
                }}
                className={
                  actionClassName ||
                  "add-action-btn no-accent-border w-14 h-14 text-[36px]"
                }
                aria-label="Action"
                disabled={disabled || actionLoading}
              >
                {actionLoading ? <span className="dishlist-action-spinner" /> : actionLabel === "+" ? <Plus size={26} strokeWidth={2.1} /> : actionLabel}
              </button>
              ) : null}
            </div>
          ) : null}

          {!visibleRestaurantMap && resolvedSecondaryActionLabel && !hasBottomActionRow && (
            <div className={`absolute left-6 z-30`} style={{ bottom: actionBottom }}>
              <button
                data-no-drag="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {}
                }}
                onPointerMove={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onTouchStart={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {}
                  handleSecondaryActionPress(e);
                }}
                className={
                  resolvedSecondaryActionClassName ||
                  "no-accent-border px-4 py-2 rounded-full bg-black text-white text-sm font-semibold shadow-lg"
                }
                aria-label="Secondary action"
                disabled={disabled || secondaryActionLoading}
              >
                {secondaryActionLoading ? (
                  <span className="dishlist-action-spinner" />
                ) : resolvedSecondaryActionLabel === "Edit" ? (
                  <Pencil size={18} strokeWidth={2.1} />
                ) : resolvedSecondaryActionLabel === "map" ? (
                  <RestaurantMapIcon className="h-[1.45rem] w-[1.45rem] text-white" strokeWidth={2.1} />
                ) : (
                  resolvedSecondaryActionLabel
                )}
              </button>
            </div>
          )}

          {!visibleRestaurantMap && hasBottomActionRow ? (
            <div className={`absolute left-4 right-4 z-30 flex items-center justify-end gap-1.5`} style={{ bottom: actionBottom }}>
              <button
                data-no-drag="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {}
                }}
                onPointerMove={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onTouchStart={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {}
                  handleSecondaryActionPress(e);
                }}
                className="add-action-btn action-btn-white-ring h-14 w-14 shrink-0"
                aria-label="Secondary action"
                disabled={disabled || secondaryActionLoading}
              >
                {secondaryActionLoading ? <span className="dishlist-action-spinner" /> : resolvedSecondaryActionLabel === "Edit" ? <Pencil size={18} strokeWidth={2.1} /> : resolvedSecondaryActionLabel}
              </button>
              <button
                type="button"
                data-no-drag="true"
                onClick={handleTertiaryActionPress}
                className="add-action-btn action-btn-white-ring h-14 w-14 shrink-0"
                aria-label="Additional action"
                disabled={disabled || tertiaryActionLoading}
              >
                {tertiaryActionLoading ? <span className="dishlist-action-spinner" /> : tertiaryActionLabel === "list-plus" ? <ListPlus size={22} strokeWidth={2.1} /> : tertiaryActionLabel}
              </button>
              <button
                type="button"
                data-no-drag="true"
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  openComments("dish");
                }}
                className={claudeUI ? (claudeStack ? "cv-count-btn cv-count-btn--stack" : "cv-count-btn") : "cv-card-icon-btn relative inline-flex h-14 w-10 items-center justify-center text-white drop-shadow-[0_2px_5px_rgba(0,0,0,0.55)]"}
                aria-label="Open comments"
              >
                {claudeUI ? null : <span className="absolute -top-1 left-1/2 min-h-[14px] -translate-x-1/2 text-[12px] font-bold leading-none">{dishCommentCount > 0 ? dishCommentCount : ""}</span>}
                {claudeStack ? <CommentDotsIcon /> : <MessageCircle size={28} strokeWidth={2.15} />}
                {claudeUI && (dishCommentCount > 0 ? dishCommentCount : "") !== "" ? <span className="cv-count">{dishCommentCount > 0 ? dishCommentCount : ""}</span> : null}
              </button>
              <button
                type="button"
                data-no-drag="true"
                onPointerDown={(e) => {
                  void handleLikePress(e);
                }}
                onPointerMove={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                className={claudeUI ? (claudeStack ? "cv-count-btn cv-count-btn--stack" : "cv-count-btn") : "cv-card-icon-btn relative inline-flex h-14 w-10 -translate-x-1 items-center justify-center text-white drop-shadow-[0_2px_5px_rgba(0,0,0,0.55)]"}
                aria-label={dishLiked ? "Unlike dish" : "Like dish"}
                aria-disabled={dishLikeSaving}
              >
                {claudeUI ? null : <span className="absolute -top-1 left-1/2 min-h-[14px] -translate-x-1/2 text-[12px] font-bold leading-none">{dishLikeCount > 0 ? dishLikeCount : ""}</span>}
                {claudeStack ? (
                  <Heart size={31} {...getStackHeartProps(dishLiked, currentCardIsRestaurant)} />
                ) : (
                  <Heart
                    size={31}
                    strokeWidth={2.2}
                    className={dishLiked ? "" : "text-white"}
                    fill={dishLiked ? (currentCardIsRestaurant ? "#E64646" : "#E4B43F") : "none"}
                    color={dishLiked ? (currentCardIsRestaurant ? "#E64646" : "#E4B43F") : "currentColor"}
                  />
                )}
                {claudeUI && (dishLikeCount > 0 ? dishLikeCount : "") !== "" ? <span className="cv-count">{dishLikeCount > 0 ? dishLikeCount : ""}</span> : null}
              </button>
              <button
                data-no-drag="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {}
                }}
                onPointerMove={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onTouchStart={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {}
                  handleActionPress(e);
                }}
                className={`add-action-btn action-btn-white-ring h-14 w-14 shrink-0 ${String(actionClassName || "").includes("text-[#2BD36B]") ? "text-[#2BD36B]" : "text-[36px]"}`}
                aria-label="Action"
                disabled={disabled || actionLoading}
              >
                {actionLoading ? <span className="dishlist-action-spinner" /> : actionLabel === "+" ? <Plus size={26} strokeWidth={2.1} /> : actionLabel}
              </button>
            </div>
          ) : null}

        </motion.div>
      </div>

      {claudeStack ? (
        <ShareModal open={Boolean(shareDish)} onClose={() => setShareDish(null)} dish={shareDish} currentUser={currentUser} suggestFollowing />
      ) : null}
      <CommentsModal
        open={commentsOpen}
        onClose={() => setCommentsOpen(false)}
        title={commentsScope === "recipe" ? "Recipe comments" : "Comments"}
        comments={comments}
        loading={commentsLoading}
        onDelete={handleDeleteComment}
        newComment={newComment}
        setNewComment={setNewComment}
        disabled={false}
        onSubmit={submitComment}
        currentUser={currentUser}
        replyTo={replyTo}
        setReplyTo={setReplyTo}
      />
      {showStoryHistoryCounter ? (
        <StoryHistoryModal
          open={storyHistoryOpen}
          onClose={() => setStoryHistoryOpen(false)}
          dishName={currentCard?.name || "Dish"}
          history={currentStoryPushHistory}
        />
      ) : null}
      <AnimatePresence>
        {zoomMedia ? (
          <motion.div
            className="fixed inset-0 z-[150] flex items-center justify-center bg-black/96 p-3 backdrop-blur-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setZoomMedia(null)}
          >
            <motion.div
              className="relative h-full w-full max-w-3xl overflow-hidden"
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              onClick={(event) => event.stopPropagation()}
              onWheel={(event) => {
                event.preventDefault();
                const nextScale = Math.min(4, Math.max(1, zoomTransform.scale - event.deltaY * 0.004));
                setZoomTransform((prev) => ({ ...prev, scale: nextScale, x: nextScale === 1 ? 0 : prev.x, y: nextScale === 1 ? 0 : prev.y }));
              }}
              onTouchStart={(event) => {
                if (event.touches.length === 2) {
                  const [first, second] = event.touches;
                  zoomGestureRef.current = {
                    distance: Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY),
                    scale: zoomTransform.scale,
                    x: zoomTransform.x,
                    y: zoomTransform.y,
                    point: null,
                  };
                  return;
                }
                if (event.touches.length === 1 && zoomTransform.scale > 1) {
                  zoomGestureRef.current.point = { x: event.touches[0].clientX, y: event.touches[0].clientY, baseX: zoomTransform.x, baseY: zoomTransform.y };
                }
              }}
              onTouchMove={(event) => {
                if (event.touches.length === 2) {
                  event.preventDefault();
                  const [first, second] = event.touches;
                  const distance = Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY);
                  const start = zoomGestureRef.current.distance || distance;
                  const nextScale = Math.min(4, Math.max(1, zoomGestureRef.current.scale * (distance / start)));
                  setZoomTransform((prev) => ({ ...prev, scale: nextScale, x: nextScale === 1 ? 0 : prev.x, y: nextScale === 1 ? 0 : prev.y }));
                  return;
                }
                if (event.touches.length === 1 && zoomTransform.scale > 1 && zoomGestureRef.current.point) {
                  event.preventDefault();
                  const point = zoomGestureRef.current.point;
                  setZoomTransform((prev) => ({
                    ...prev,
                    x: point.baseX + event.touches[0].clientX - point.x,
                    y: point.baseY + event.touches[0].clientY - point.y,
                  }));
                }
              }}
            >
              <img
                src={zoomMedia.items?.[zoomMedia.index]?.cardURL || zoomMedia.items?.[zoomMedia.index]?.imageURL || DEFAULT_DISH_IMAGE}
                alt={zoomMedia.dishName}
                className="h-full w-full object-contain transition-transform duration-75"
                style={{ transform: `translate3d(${zoomTransform.x}px, ${zoomTransform.y}px, 0) scale(${zoomTransform.scale})`, transformOrigin: "center center" }}
                onError={(event) => {
                  event.currentTarget.src = DEFAULT_DISH_IMAGE;
                }}
              />
              <button
                type="button"
                onClick={() => {
                  setZoomMedia(null);
                  setZoomTransform({ scale: 1, x: 0, y: 0 });
                }}
                className="absolute right-4 z-[12] flex h-11 w-11 items-center justify-center rounded-full border border-white/18 bg-black/72 text-white backdrop-blur-md"
                style={{ top: "calc(env(safe-area-inset-top, 0px) + 3.75rem)" }}
                aria-label="Close image"
              >
                <X size={20} />
              </button>
              {zoomMedia.items?.length > 1 ? (
                <>
                  <button
                    type="button"
                    className="absolute left-0 top-0 z-[2] h-full w-1/2"
                    aria-label="Previous image"
                    onClick={() => {
                      setZoomMedia((prev) => {
                        if (!prev) return prev;
                        const nextIndex = prev.index <= 0 ? prev.items.length - 1 : prev.index - 1;
                        void hapticImpact("light");
                        setZoomTransform({ scale: 1, x: 0, y: 0 });
                        setMediaIndexByCardKey((map) => ({ ...map, [prev.cardKey]: nextIndex }));
                        return { ...prev, index: nextIndex };
                      });
                    }}
                  />
                  <button
                    type="button"
                    className="absolute right-0 top-0 z-[2] h-full w-1/2"
                    aria-label="Next image"
                    onClick={() => {
                      setZoomMedia((prev) => {
                        if (!prev) return prev;
                        const nextIndex = prev.index >= prev.items.length - 1 ? 0 : prev.index + 1;
                        void hapticImpact("light");
                        setZoomTransform({ scale: 1, x: 0, y: 0 });
                        setMediaIndexByCardKey((map) => ({ ...map, [prev.cardKey]: nextIndex }));
                        return { ...prev, index: nextIndex };
                      });
                    }}
                  />
                  <div
                    className="pointer-events-none absolute left-4 right-4 z-[20] flex gap-1.5"
                    style={{ top: "calc(env(safe-area-inset-top, 0px) + 1rem)" }}
                  >
                    {zoomMedia.items.map((item, index) => (
                      <span
                        key={`${item.cardURL || item.imageURL || index}-${index}`}
                        className="h-1 rounded-full shadow-[0_1px_5px_rgba(0,0,0,0.5)] transition-opacity"
                        style={{
                          flex: 1,
                          backgroundColor: index === zoomMedia.index ? "rgba(255,255,255,0.98)" : "rgba(255,255,255,0.36)",
                        }}
                      />
                    ))}
                  </div>
                </>
              ) : null}
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <AnimatePresence>
        {descriptionModalOpen ? (
          <motion.div
            className="fixed inset-0 z-[141] flex items-center justify-center bg-black/34 p-4 backdrop-blur-[3px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setDescriptionModalOpen(false)}
          >
            <motion.div
              className={`w-full max-w-sm rounded-[1.45rem] border p-4 shadow-[0_24px_70px_rgba(0,0,0,0.28)] ${
                darkMode ? "border-white/12 bg-[#111] text-white" : "border-black/10 bg-white text-black"
              }`}
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-3 flex items-start justify-between gap-3">
                <div className="min-w-0 text-lg font-black leading-tight">{currentCard?.name || "Dish"}</div>
                <button
                  type="button"
                  onClick={() => setDescriptionModalOpen(false)}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                    darkMode ? "bg-white/8 text-white" : "bg-black/5 text-black"
                  }`}
                  aria-label="Close description"
                >
                  <X size={16} />
                </button>
              </div>
              <p className={`max-h-[48vh] overflow-y-auto whitespace-pre-wrap text-sm font-semibold leading-6 ${darkMode ? "text-white/76" : "text-black/72"}`}>
                {currentCard?.description || ""}
              </p>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <AnimatePresence>
        {noRecipeNoticeOpen ? (
          <motion.div
            className="fixed inset-0 z-[141] flex items-center justify-center bg-black/22 p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setNoRecipeNoticeOpen(false)}
          >
            <motion.div
              className="w-full max-w-xs rounded-[1.6rem] border border-black/10 bg-white px-5 pb-5 pt-4 text-center shadow-[0_24px_60px_rgba(0,0,0,0.18)]"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => setNoRecipeNoticeOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/5 text-black/60"
                  aria-label="Close message"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="text-[1.1rem] font-semibold text-black">This dish has no recipe.</div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {recipePanelModal ? (
          <motion.div
            className="fixed inset-0 z-[140] bg-black/28 backdrop-blur-[3px] flex items-center justify-center p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeRecipePanelModal}
          >
            <motion.div
              className={`relative w-full max-w-md max-h-[68vh] overflow-hidden rounded-[30px] border shadow-[0_30px_80px_rgba(0,0,0,0.24)] ${
                darkMode ? "border-white/12 bg-[#101010] text-white" : "border-black/10 bg-[linear-gradient(180deg,#FCFAF4_0%,#F7F2E8_100%)] text-black"
              }`}
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              onClick={(e) => {
                e.stopPropagation();
              }}
            >
              <div className="flex max-h-[68vh] min-h-0 flex-col px-5 pb-5 pt-4">
              <div className="mb-4 flex items-start justify-between gap-4">
                <div>
                  <div className={`text-[11px] font-semibold uppercase tracking-[0.16em] ${darkMode ? "text-white/42" : "text-black/40"}`}>
                    Recipe
                  </div>
                  <h3 className="mt-1 text-[1.6rem] font-bold leading-none">
                    {recipePanelModal === "ingredients" ? "Ingredients" : "Method"}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeRecipePanelModal}
                  className={`w-11 h-11 rounded-[1.1rem] border shadow-[0_10px_24px_rgba(0,0,0,0.08)] flex items-center justify-center ${
                    darkMode ? "border-white/12 bg-[#202020] text-white" : "border-black/10 bg-white"
                  }`}
                  aria-label="Close full screen recipe panel"
                >
                  <X size={18} />
                </button>
              </div>
              <div
                className={`min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-[1.7rem] border px-5 py-5 shadow-[0_18px_40px_rgba(0,0,0,0.08)] touch-pan-y [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden ${
                  darkMode ? "border-white/10 bg-[#1A1A1A]" : "border-black/8 bg-white"
                }`}
                style={{ WebkitOverflowScrolling: "touch" }}
              >
                {recipePanelModal === "ingredients" && currentIngredientItems.length ? (
                  <div className="flex flex-wrap gap-2">
                    {currentIngredientItems.map((item) => {
                      return (
                        <span
                          key={item.key}
                          className="inline-flex min-h-9 items-center rounded-full border px-3 py-1.5 text-[13px] font-semibold leading-none"
                          style={getIngredientPillStyle(item.color, darkMode)}
                        >
                          {item.name}
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <p className={`text-sm leading-7 whitespace-pre-wrap ${darkMode ? "text-white/80" : "text-black/80"}`}>
                    {recipePanelModal === "ingredients"
                      ? currentCard?.recipeIngredients || "No ingredients provided."
                      : currentCard?.recipeMethod || "No method provided."}
                  </p>
                )}
              </div>
            </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AppToast message={toast} variant={toastVariant} />
    </div>
  );
});

export default SwipeDeck;

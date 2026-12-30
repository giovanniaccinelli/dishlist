"use client";

import { getCardAspect } from "../lib/cardAspect";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, AtSign, Camera, Check, ChefHat, CornerUpRight, Hash, ImageOff, Images, Link2, MapPin, Plus, X } from "lucide-react";
import { useClaudeUIEnabled } from "../lib/claudeUI";
import { ClaudeStepTitle } from "../../components/claude/kit";
import { collection, getDocs } from "firebase/firestore";
import BottomNav from "../../components/BottomNav";
import { FullScreenLoading } from "../../components/AppLoadingState";
import AppToast from "../../components/AppToast";
import AuthPromptModal from "../../components/AuthPromptModal";
import DishlistPickerModal from "../../components/DishlistPickerModal";
import IngredientPillEditor from "../../components/IngredientPillEditor";
import StoryMealTagModal from "../../components/StoryMealTagModal";
import { CookingHomeIcon, DISH_MODE_COOKING, DISH_MODE_RESTAURANT, RestaurantForkKnifeIcon } from "../../components/DishModeControls";
import RestaurantPlacePicker from "../../components/RestaurantPlacePicker";
import { RatingStars } from "../../components/RatingStars";
import { useAuth } from "../lib/auth";
import { dispatchPushEvent } from "../lib/pushClient";
import {
  getAllDishlistsForUser,
  addDishIngredientsToShoppingList,
  publishCustomStory,
  publishDishAsStory,
  saveDishToFirestore,
  saveDishToSelectedDishlist,
  uploadDishMediaItems,
} from "../lib/firebaseHelpers";
import { TAG_OPTIONS, getDarkTagChipClass, getTagChipClass } from "../lib/tags";
import { getTagDishlistId } from "../lib/tagDishlists";
import { suggestDishTagsFromName } from "../lib/dishTagSuggestions";
import { suggestIngredientsFromName } from "../lib/ingredientSuggestions";
import { ingredientItemsToText, normalizeIngredientItems } from "../lib/ingredients";
import { normalizeRestaurantCategoryId, RESTAURANT_CATEGORY_OPTIONS } from "../lib/restaurantCategories";
import { useLanguage } from "../../components/LanguageProvider";
import { db } from "../lib/firebase";
import { clearSessionPageCache } from "../lib/sessionPageCache";
import { hapticError, hapticImpact, hapticSelection, hapticSuccess } from "../lib/haptics";
import { deleteDraft, getDraft, listDrafts, newDraftId, saveDraft, timeAgo, DRAFTS_CHANGED_EVENT } from "../lib/uploadDrafts";
import { getFreshPosition, getNearbyRestaurants, getRecentRestaurants, mergeRestaurantSuggestions } from "../lib/restaurantSuggestions";
import { trackEvent } from "../lib/analytics";

const COMPOSER_STEPS = ["Modo", "Media", "Dettagli", "Tags", "Extra", "Review"];
// Framing zoom range. Below 1 the photo gets smaller than the frame, with black around it.
const MIN_FRAME_ZOOM = 0.5;
const MAX_FRAME_ZOOM = 3.2;

const PRICE_CURRENCIES = [
  { code: "EUR", symbol: "€" },
  { code: "USD", symbol: "$" },
  { code: "GBP", symbol: "£" },
  { code: "CHF", symbol: "Fr." },
  { code: "JPY", symbol: "¥" },
];

function UploadBlockingOverlay({ label = "Caricamento..." }) {
  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/52 backdrop-blur-[3px]">
      <div className="no-accent-border flex h-32 w-32 flex-col items-center justify-center rounded-full bg-black/82 text-[#2BD36B] shadow-[0_22px_58px_rgba(0,0,0,0.42)]">
        <span className="dishlist-action-spinner text-[2.35rem]" />
        <span className="mt-2 text-[12px] font-black uppercase tracking-[0.16em] text-white/88">{label}</span>
      </div>
    </div>
  );
}

const clampNumber = (value, min, max) => Math.min(max, Math.max(min, value));
const getPointerDistance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const getPointerCenter = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function loadImageElement(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

async function cropImageFileToFrame(file, frame = {}, frameWidthPx = 1000, frameHeightPx = frameWidthPx) {
  if (!file?.type?.startsWith("image/")) return file;
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImageElement(url);
    const naturalWidth = image.naturalWidth || image.width;
    const naturalHeight = image.naturalHeight || image.height;
    const frameW = Math.max(1, Number(frameWidthPx || 1000));
    const frameH = Math.max(1, Number(frameHeightPx || frameW));
    const zoom = clampNumber(Number(frame.zoom || 1), MIN_FRAME_ZOOM, MAX_FRAME_ZOOM);
    const offsetX = Number(frame.x || 0);
    const offsetY = Number(frame.y || 0);
    const coverScale = Math.max(frameW / naturalWidth, frameH / naturalHeight);
    const scale = coverScale * zoom;
    // Output keeps the frame's shape (the real card shape), 1080px wide.
    const outputWidth = 1080;
    const outputHeight = Math.round(outputWidth * (frameH / frameW));
    const k = outputWidth / frameW;
    // Where the photo sits inside the frame (in frame pixels), then scaled to the output.
    const drawWidth = naturalWidth * scale;
    const drawHeight = naturalHeight * scale;
    const left = frameW / 2 + offsetX - drawWidth / 2;
    const top = frameH / 2 + offsetY - drawHeight / 2;
    const canvas = document.createElement("canvas");
    canvas.width = outputWidth;
    canvas.height = outputHeight;
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, outputWidth, outputHeight);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, naturalWidth, naturalHeight, left * k, top * k, drawWidth * k, drawHeight * k);
    return await new Promise((resolve) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          const baseName = file?.name ? file.name.replace(/\.[^.]+$/, "") : "dish";
          resolve(new File([blob], `${baseName}-framed.jpg`, { type: "image/jpeg" }));
        },
        "image/jpeg",
        0.9
      );
    });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function DraftThumb({ blob }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) return undefined;
    const nextUrl = URL.createObjectURL(blob);
    setUrl(nextUrl);
    return () => URL.revokeObjectURL(nextUrl);
  }, [blob]);
  return (
    <span style={{ width: 46, height: 46, borderRadius: 14, flex: "none", overflow: "hidden", background: "#222", display: "grid", placeItems: "center", color: "rgba(255,255,255,0.4)" }}>
      {url ? <img src={url} alt="" className="no-accent-border" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <ImageOff size={18} />}
    </span>
  );
}

export default function UploadPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { t, language, darkMode } = useLanguage();
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [dishName, setDishName] = useState("");
  const [dishDescription, setDishDescription] = useState("");
  const [dishLink, setDishLink] = useState("");
  const [dishRecipeIngredients, setDishRecipeIngredients] = useState("");
  const [dishRecipeIngredientItems, setDishRecipeIngredientItems] = useState([]);
  const [dishRecipeMethod, setDishRecipeMethod] = useState("");
  const [storyTaggedUser, setStoryTaggedUser] = useState("");
  const [storyTaggedUserId, setStoryTaggedUserId] = useState("");
  const [dishTags, setDishTags] = useState([]);
  const [restaurantPrimaryCategory, setRestaurantPrimaryCategory] = useState("");
  const [restaurantCategoryPickerOpen, setRestaurantCategoryPickerOpen] = useState(false);
  const [dishRating, setDishRating] = useState(0);
  const [dishPrice, setDishPrice] = useState("");
  const [dishPriceCurrency, setDishPriceCurrency] = useState("EUR");
  const [dishIsPublic, setDishIsPublic] = useState(true);
  const [dishImage, setDishImage] = useState(null);
  const [preview, setPreview] = useState(null);
  const [dishMediaFiles, setDishMediaFiles] = useState([]);
  const [dishMediaPreviews, setDishMediaPreviews] = useState([]);
  const [activeMediaIndex, setActiveMediaIndex] = useState(0);
  const [dishMediaFrames, setDishMediaFrames] = useState([]);
  const [dishMediaImageSizes, setDishMediaImageSizes] = useState([]);
  const [dishMediaNames, setDishMediaNames] = useState([]);
  const [dishMediaRestaurantDetails, setDishMediaRestaurantDetails] = useState([]);
  const [mediaRestaurantDetailsOpen, setMediaRestaurantDetailsOpen] = useState(false);
  const [noPhotoConfirmOpen, setNoPhotoConfirmOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [loadingUpload, setLoadingUpload] = useState(false);
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [composerStep, setComposerStep] = useState(0);
  const claudeUI = useClaudeUIEnabled();
  const [cardAspect, setCardAspect] = useState(0.62);
  const framingSizeRef = useRef(null);
  const frameIsCardShape = composerStep === 1 && dishMediaPreviews.length > 0;
  useLayoutEffect(() => {
    if (!frameIsCardShape) return undefined;
    const node = mediaFrameRef.current;
    if (!node) return undefined;
    const save = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) framingSizeRef.current = { width: rect.width, height: rect.height };
    };
    save();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(save) : null;
    observer?.observe(node);
    return () => observer?.disconnect();
  }, [frameIsCardShape, cardAspect]);
  useEffect(() => {
    setCardAspect(getCardAspect());
  }, []);
  const [composerDetailsOpen, setComposerDetailsOpen] = useState(true);
  const [uploadStep, setUploadStep] = useState(0);
  const [storyMode, setStoryMode] = useState(false);
  const [directEntryMode, setDirectEntryMode] = useState(false);
  const [toast, setToast] = useState("");
  const [toastVariant, setToastVariant] = useState("success");
  const [dishlistPickerOpen, setDishlistPickerOpen] = useState(false);
  const [dishlists, setDishlists] = useState([]);
  const [dishlistsLoading, setDishlistsLoading] = useState(false);
  const [selectedDishlistIds, setSelectedDishlistIds] = useState(["all_dishes", "uploaded"]);
  const [uploadToStory, setUploadToStory] = useState(false);
  const [storyMealTagPickerOpen, setStoryMealTagPickerOpen] = useState(false);
  const [targetDishlistId, setTargetDishlistId] = useState("to_try");
  const [showLinkField, setShowLinkField] = useState(false);
  const [dishMode, setDishMode] = useState(DISH_MODE_COOKING);
  const [restaurant, setRestaurant] = useState(null);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [tagUserPickerOpen, setTagUserPickerOpen] = useState(false);
  const [taggableUsers, setTaggableUsers] = useState([]);
  const [tagUserSearch, setTagUserSearch] = useState("");
  const [tagUsersLoading, setTagUsersLoading] = useState(false);
  const suggestedIngredientsForNameRef = useRef("");
  const isRestaurantUpload = dishMode === DISH_MODE_RESTAURANT;
  const showLegacyUploadFlow = false;
  const libraryInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const dishMediaPreviewsRef = useRef([]);
  const mediaFrameRef = useRef(null);
  const mediaFrameGestureRef = useRef(null);
  const mediaFramePointersRef = useRef(new Map());

  // ---------------------------------------------------------------------------
  // Drafts: a dish started but not published is kept on this device (photos
  // included) when you leave the composer or the app goes to the background, and
  // can be finished later from "Bozze". See app/lib/uploadDrafts.js.
  // ---------------------------------------------------------------------------
  const draftIdRef = useRef("");
  const draftCreatedAtRef = useRef(0);
  const publishedRef = useRef(false);
  const draftSnapshotRef = useRef(null);
  const [drafts, setDrafts] = useState([]);
  const [captureLocation, setCaptureLocation] = useState(null);
  const captureLocationRequestedRef = useRef(false);
  const [restaurantSuggestions, setRestaurantSuggestions] = useState([]);
  const [draftSavedFlash, setDraftSavedFlash] = useState(false);

  draftSnapshotRef.current = {
    hasContent: Boolean(dishMediaFiles.length || dishName.trim()),
    blocked: storyMode || publishedRef.current || loadingUpload,
    ownerId: user?.uid || "",
    data: {
      dishMode,
      dishName,
      dishDescription,
      dishLink,
      dishRecipeIngredients,
      dishRecipeIngredientItems,
      dishRecipeMethod,
      dishTags,
      restaurantPrimaryCategory,
      dishRating,
      dishPrice,
      dishPriceCurrency,
      dishIsPublic,
      restaurant,
      storyTaggedUser,
      storyTaggedUserId,
      mediaFiles: dishMediaFiles,
      mediaFrames: dishMediaFrames,
      mediaNames: dishMediaNames,
      mediaRestaurantDetails: dishMediaRestaurantDetails,
      mediaRestaurantDetailsOpen,
      composerStep,
      location: captureLocation,
    },
  };

  const persistDraft = async ({ force = false } = {}) => {
    const snapshot = draftSnapshotRef.current;
    if (!snapshot?.ownerId || !snapshot.hasContent || (snapshot.blocked && !force)) return false;
    if (!draftIdRef.current) {
      draftIdRef.current = newDraftId();
      draftCreatedAtRef.current = Date.now();
    }
    const firstFile = snapshot.data.mediaFiles?.[0] || null;
    const ok = await saveDraft({
      id: draftIdRef.current,
      ownerId: snapshot.ownerId,
      createdAt: draftCreatedAtRef.current || Date.now(),
      ...snapshot.data,
      thumbnail: firstFile && String(firstFile.type || "").startsWith("image/") ? firstFile : null,
    });
    if (ok) trackEvent("post_draft_saved", { step: snapshot.data.composerStep });
    return ok;
  };

  const refreshDrafts = async () => {
    if (!user?.uid) {
      setDrafts([]);
      return;
    }
    setDrafts(await listDrafts(user.uid));
  };

  useEffect(() => {
    refreshDrafts();
    const onChanged = () => refreshDrafts();
    window.addEventListener(DRAFTS_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(DRAFTS_CHANGED_EVENT, onChanged);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  // Save automatically when the app is backgrounded (phone back in the pocket at the
  // table) and when leaving the composer without publishing.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") persistDraft();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onVisibility);
      persistDraft();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resumeDraft = (draft) => {
    if (!draft?.id) return;
    draftIdRef.current = draft.id;
    draftCreatedAtRef.current = Number(draft.createdAt || draft.savedAt || Date.now());
    publishedRef.current = false;
    const files = Array.isArray(draft.mediaFiles) ? draft.mediaFiles.filter(Boolean).slice(0, 5) : [];
    setDishMode(draft.dishMode === DISH_MODE_RESTAURANT ? DISH_MODE_RESTAURANT : DISH_MODE_COOKING);
    setDishName(draft.dishName || "");
    setDishDescription(draft.dishDescription || "");
    setDishLink(draft.dishLink || "");
    setDishRecipeIngredients(draft.dishRecipeIngredients || "");
    setDishRecipeIngredientItems(Array.isArray(draft.dishRecipeIngredientItems) ? draft.dishRecipeIngredientItems : []);
    setDishRecipeMethod(draft.dishRecipeMethod || "");
    setDishTags(Array.isArray(draft.dishTags) ? draft.dishTags : []);
    setRestaurantPrimaryCategory(draft.restaurantPrimaryCategory || "");
    setDishRating(Number(draft.dishRating || 0));
    setDishPrice(draft.dishPrice || "");
    setDishPriceCurrency(draft.dishPriceCurrency || "EUR");
    setDishIsPublic(draft.dishIsPublic !== false);
    setRestaurant(draft.restaurant || null);
    setStoryTaggedUser(draft.storyTaggedUser || "");
    setStoryTaggedUserId(draft.storyTaggedUserId || "");
    setCaptureLocation(draft.location || null);
    captureLocationRequestedRef.current = Boolean(draft.location);
    setDishMediaPreviews((previous) => {
      previous.forEach((item) => {
        if (item?.url) URL.revokeObjectURL(item.url);
      });
      const nextPreviews = files.map((file) => ({ url: URL.createObjectURL(file), type: file.type || "" }));
      setPreview(nextPreviews[0]?.url || null);
      return nextPreviews;
    });
    setDishMediaFiles(files);
    setDishImage(files[0] || null);
    setActiveMediaIndex(0);
    setDishMediaFrames(files.map((_, index) => draft.mediaFrames?.[index] || { x: 0, y: 0, zoom: 1 }));
    setDishMediaImageSizes(files.map(() => ({ width: 0, height: 0 })));
    setDishMediaNames(files.map((_, index) => draft.mediaNames?.[index] ?? draft.dishName ?? ""));
    setDishMediaRestaurantDetails(files.map((_, index) => draft.mediaRestaurantDetails?.[index] || { rating: Number(draft.dishRating || 0), price: draft.dishPrice || "", priceCurrency: draft.dishPriceCurrency || "EUR" }));
    setMediaRestaurantDetailsOpen(Boolean(draft.mediaRestaurantDetailsOpen));
    setComposerDetailsOpen(true);
    setComposerStep(Math.min(Math.max(Number(draft.composerStep || 1), 1), COMPOSER_STEPS.length - 1));
    trackEvent("post_draft_resumed", { age_minutes: Math.round((Date.now() - Number(draft.savedAt || Date.now())) / 60000) });
  };

  // /upload?draft=<id> (from the drafts badge) opens that draft directly.
  useEffect(() => {
    if (typeof window === "undefined" || !user?.uid) return;
    const draftId = new URLSearchParams(window.location.search).get("draft");
    if (!draftId) return;
    getDraft(draftId).then((draft) => {
      if (draft && draft.ownerId === user.uid) resumeDraft(draft);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  const discardDraft = async (draftId) => {
    await deleteDraft(draftId);
    if (draftIdRef.current === draftId) draftIdRef.current = "";
  };

  const saveDraftAndLeave = async () => {
    const ok = await persistDraft({ force: true });
    if (!ok) return;
    void hapticSuccess();
    setDraftSavedFlash(true);
    setToastVariant("success");
    setToast(language === "it" ? "Bozza salvata" : "Draft saved");
    publishedRef.current = true; // already saved: don't save again on unmount
    setTimeout(() => {
      setToast("");
      navigateBackToOrigin();
    }, 900);
  };

  // ---------------------------------------------------------------------------
  // Restaurant suggestions: restaurants near where the photo was taken first,
  // then the ones you posted from recently. One tap instead of a search.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!isRestaurantUpload || composerStep < 1 || captureLocationRequestedRef.current) return;
    captureLocationRequestedRef.current = true;
    getFreshPosition({ allowPrompt: true }).then((position) => {
      if (position) setCaptureLocation(position);
    });
  }, [composerStep, isRestaurantUpload]);

  useEffect(() => {
    if (!isRestaurantUpload || !user?.uid) {
      setRestaurantSuggestions([]);
      return undefined;
    }
    let active = true;
    Promise.all([
      captureLocation ? getNearbyRestaurants(captureLocation) : Promise.resolve([]),
      getRecentRestaurants(user.uid),
    ]).then(([nearby, recent]) => {
      if (!active) return;
      const it = language === "it";
      const label = (item) =>
        item.source === "recent"
          ? { ...item, subtitle: [it ? "Recente" : "Recent", item.subtitle].filter(Boolean).join(" · ") }
          : item;
      setRestaurantSuggestions(mergeRestaurantSuggestions(nearby, recent).map(label));
    });
    return () => {
      active = false;
    };
  }, [isRestaurantUpload, user?.uid, captureLocation?.lat, captureLocation?.lng, language]);

  const navigateBackToOrigin = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    const params = new URLSearchParams();
    if (targetDishlistId && targetDishlistId !== "to_try") {
      params.set("list", targetDishlistId);
    }
    router.replace(`/profile${params.toString() ? `?${params.toString()}` : ""}`);
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const nextStoryMode = params.get("story") === "1";
    const nextDirectMode = params.get("direct") === "1";
    const isSharedDraft = params.get("shared") === "1";
    const nextTargetDishlistId = params.get("targetList") || "to_try";
    const sharedUrl = String(params.get("sharedUrl") || "").trim();
    const sharedTitle = String(params.get("sharedTitle") || "").trim();
    const sharedText = String(params.get("sharedText") || "").trim();
    const sharedDescription = String(params.get("sharedDescription") || "").trim();
    const sharedIngredients = String(params.get("sharedIngredients") || "").trim();
    const sharedMethod = String(params.get("sharedMethod") || "").trim();
    const sharedTags = String(params.get("sharedTags") || "").trim();
    const sharedTotalTime = String(params.get("sharedTotalTime") || "").trim();
    const sharedPrepTime = String(params.get("sharedPrepTime") || "").trim();
    const sharedCookTime = String(params.get("sharedCookTime") || "").trim();
    setStoryMode(nextStoryMode);
    setDirectEntryMode(nextDirectMode);
    setShowUploadForm(nextStoryMode || nextDirectMode || isSharedDraft);
    setUploadStep(0);
    setTargetDishlistId(nextTargetDishlistId);
    if (isSharedDraft) {
      const draftName = sharedTitle || sharedText.split(/\n|\. /)[0]?.slice(0, 90) || "";
      setDishMode(DISH_MODE_COOKING);
      setDishName(draftName);
      setDishMediaNames(draftName ? [draftName] : []);
      setDishLink(sharedUrl);
      setShowLinkField(Boolean(sharedUrl));
      const timingNote = [sharedTotalTime && `Tempo totale: ${sharedTotalTime}`, sharedPrepTime && `Prep: ${sharedPrepTime}`, sharedCookTime && `Cottura: ${sharedCookTime}`]
        .filter(Boolean)
        .join(" · ");
      const nextDescription = [sharedDescription, timingNote].filter(Boolean).join("\n");
      if (nextDescription) {
        setDishDescription(nextDescription);
      }
      if (sharedIngredients) {
        const items = normalizeIngredientItems(sharedIngredients.split("\n").map((name) => ({ name })));
        setDishRecipeIngredientItems(items);
        setDishRecipeIngredients(ingredientItemsToText(items));
      }
      if (sharedMethod) {
        setDishRecipeMethod(sharedMethod);
      }
      if (sharedTags) {
        const allowedTags = new Set(TAG_OPTIONS);
        const nextTags = sharedTags
          .split(",")
          .map((tag) => tag.trim().toLowerCase())
          .filter((tag, index, tags) => allowedTags.has(tag) && tags.indexOf(tag) === index)
          .slice(0, 6);
        if (nextTags.length) setDishTags(nextTags);
      }
      setComposerStep(2);
      setComposerDetailsOpen(true);
    }
  }, []);

  useEffect(() => {
    if (!tagUserPickerOpen) return;
    let active = true;
    (async () => {
      setTagUsersLoading(true);
      try {
        const snap = await getDocs(collection(db, "users"));
        const usersList = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((u) => u.id !== user?.uid);
        if (active) setTaggableUsers(usersList);
      } finally {
        if (active) setTagUsersLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [tagUserPickerOpen, user?.uid]);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      setShowAuthPrompt(true);
    }
  }, [loading, user]);

  useEffect(() => {
    dishMediaPreviewsRef.current = dishMediaPreviews;
  }, [dishMediaPreviews]);

  useEffect(() => () => {
    dishMediaPreviewsRef.current.forEach((item) => {
      if (item?.url) URL.revokeObjectURL(item.url);
    });
  }, []);

  useEffect(() => {
    const shouldSuggestTags = showLegacyUploadFlow ? uploadStep === 2 : composerStep === 3;
    if (!shouldSuggestTags || loadingUpload) return undefined;
    const name = dishName.trim();
    if (!name || dishTags.length > 0) return undefined;
    let active = true;
    (async () => {
      const suggestedTags = await suggestDishTagsFromName(name, dishMode);
      if (!active || !suggestedTags.length) return;
      setDishTags((prev) => (prev.length ? prev : suggestedTags.slice(0, 6)));
    })();
    return () => {
      active = false;
    };
  }, [composerStep, dishMode, dishName, dishTags.length, loadingUpload, showUploadForm, uploadStep]);

  useEffect(() => {
    const shouldSuggestIngredients = showLegacyUploadFlow ? uploadStep >= 1 : composerStep >= 2;
    const name = dishName.trim();
    if (!shouldSuggestIngredients || loadingUpload || isRestaurantUpload || name.length < 2) return undefined;
    if (dishRecipeIngredientItems.length > 0) return undefined;
    if (suggestedIngredientsForNameRef.current === name.toLowerCase()) return undefined;
    suggestedIngredientsForNameRef.current = name.toLowerCase();
    let active = true;
    (async () => {
      const suggestions = await suggestIngredientsFromName(name, dishMode, language);
      if (!active || !suggestions.length) return;
      setDishRecipeIngredientItems((prev) => (prev.length ? prev : suggestions));
      setDishRecipeIngredients((prev) => prev || ingredientItemsToText(suggestions));
    })();
    return () => {
      active = false;
    };
  }, [composerStep, dishMode, dishName, dishRecipeIngredientItems.length, isRestaurantUpload, language, loadingUpload, showLegacyUploadFlow, uploadStep]);

  useEffect(() => {
    if (isRestaurantUpload) return;
    setRestaurantPrimaryCategory("");
    setRestaurantCategoryPickerOpen(false);
  }, [isRestaurantUpload]);

  const toggleTag = (tag) => {
    setDishTags((prev) => {
      if (prev.includes(tag)) return prev.filter((t) => t !== tag);
      if (prev.length >= 6) return prev;
      return [...prev, tag];
    });
  };

  const chooseRestaurantCategory = (categoryId) => {
    const normalizedId = normalizeRestaurantCategoryId(categoryId);
    if (!normalizedId) return;
    void hapticSelection();
    setRestaurantPrimaryCategory(normalizedId);
    setRestaurantCategoryPickerOpen(false);
  };

  const selectedRestaurantCategory = RESTAURANT_CATEGORY_OPTIONS.find((category) => category.id === restaurantPrimaryCategory) || null;

  const renderRestaurantCategoryField = () => {
    if (!isRestaurantUpload) return null;
    const SelectedIcon = selectedRestaurantCategory?.icon;
    return (
      <div className="mb-4">
        <div className="mb-2 flex items-center gap-2">
          <p className="shrink-0 text-sm font-semibold text-white/88">Categoria ristorante</p>
          <button
            type="button"
            onClick={() => {
              void hapticSelection();
              setRestaurantCategoryPickerOpen(true);
            }}
            className={`flex h-11 min-w-0 flex-1 items-center justify-center rounded-full border-2 px-3 text-sm font-semibold transition active:scale-[0.985] ${
              selectedRestaurantCategory ? selectedRestaurantCategory.chip : "border-white/18 bg-white/8 text-white/58"
            }`}
            aria-label="Select restaurant category"
          >
            <span className="flex min-w-0 items-center justify-center gap-2">
              {SelectedIcon ? <SelectedIcon className="h-6 w-6 shrink-0" /> : null}
              <span className="truncate">{selectedRestaurantCategory?.label || "+"}</span>
            </span>
          </button>
        </div>
      </div>
    );
  };

  const handleImageFilesChange = (files, { append = false } = {}) => {
    const incomingFiles = Array.from(files || []).filter((file) => file?.type?.startsWith("image/") || file?.type?.startsWith("video/"));
    if (!incomingFiles.length) return;
    setMediaPickerOpen(false);
    const remainingSlots = append ? Math.max(0, 5 - dishMediaFiles.length) : 5;
    if (remainingSlots <= 0) return;
    const usableFiles = incomingFiles[0]?.type?.startsWith("video/")
      ? incomingFiles.slice(0, 1)
      : incomingFiles.filter((file) => file.type?.startsWith("image/")).slice(0, remainingSlots);
    const nextPreviews = usableFiles.map((file) => ({ url: URL.createObjectURL(file), type: file.type || "" }));
    setDishMediaFiles((previousFiles) => {
      const nextFiles = append ? [...previousFiles, ...usableFiles].slice(0, 5) : usableFiles;
      setDishImage(nextFiles[0] || null);
      setActiveMediaIndex(append ? Math.max(0, nextFiles.length - 1) : 0);
      return nextFiles;
    });
    setDishMediaPreviews((previousPreviews) => {
      const previewsToRevoke = append ? [] : previousPreviews;
      previewsToRevoke.forEach((item) => {
        if (item?.url) URL.revokeObjectURL(item.url);
      });
      const merged = append ? [...previousPreviews, ...nextPreviews].slice(0, 5) : nextPreviews;
      setPreview(merged[0]?.url || null);
      return merged;
    });
    setDishMediaFrames((previousFrames) => {
      const nextFrames = usableFiles.map(() => ({ x: 0, y: 0, zoom: 1 }));
      return append ? [...previousFrames, ...nextFrames].slice(0, 5) : nextFrames;
    });
    setDishMediaImageSizes((previousSizes) => {
      const nextSizes = usableFiles.map(() => ({ width: 0, height: 0 }));
      return append ? [...previousSizes, ...nextSizes].slice(0, 5) : nextSizes;
    });
    setDishMediaNames((previousNames) => {
      const defaultName = dishName.trim();
      const nextNames = usableFiles.map(() => defaultName);
      return append ? [...previousNames, ...nextNames].slice(0, 5) : nextNames;
    });
    setDishMediaRestaurantDetails((previousDetails) => {
      const nextDetails = usableFiles.map(() => ({
        rating: dishRating,
        price: dishPrice,
        priceCurrency: dishPriceCurrency,
      }));
      return append ? [...previousDetails, ...nextDetails].slice(0, 5) : nextDetails;
    });
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    handleImageFilesChange(e.dataTransfer.files);
  };

  const getNormalizedDishLink = () => {
    const trimmed = dishLink.trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `https://${trimmed}`;
  };

  const handlePost = async (selectedStoryMealTag = "") => {
    const storyMealTag = typeof selectedStoryMealTag === "string" ? selectedStoryMealTag : "";
    if (!user) {
      void hapticError();
      setShowAuthPrompt(true);
      return;
    }
    if (!dishName.trim()) {
      void hapticError();
      setToastVariant("error");
      setToast("Dish name is required");
      setTimeout(() => setToast(""), 1200);
      return;
    }
    if (isRestaurantUpload && !restaurant?.placeId) {
      void hapticError();
      setToastVariant("error");
      setToast("Restaurant is required");
      setTimeout(() => setToast(""), 1400);
      return;
    }
    if ((storyMode || uploadToStory) && !storyMealTag) {
      void hapticImpact("light");
      setDishlistPickerOpen(false);
      setStoryMealTagPickerOpen(true);
      return;
    }
      setDishlistPickerOpen(false);
      setStoryMealTagPickerOpen(false);
      setLoadingUpload(true);
      void hapticImpact("medium");
    try {
      let imageFields = { imageURL: "", cardURL: "", thumbURL: "", mediaType: "image", mediaMimeType: "", mediaItems: [] };
        if (dishMediaFiles.length) {
          const frameRect = framingSizeRef.current || mediaFrameRef.current?.getBoundingClientRect?.();
          const frameWidthPx = frameRect?.width || 1000;
          const frameHeightPx = frameRect?.height || Math.round(frameWidthPx / (cardAspect || 0.62));
          const framedMediaFiles = await Promise.all(
            dishMediaFiles.map((file, index) => cropImageFileToFrame(file, dishMediaFrames[index], frameWidthPx, frameHeightPx))
          );
          imageFields = await uploadDishMediaItems(framedMediaFiles, user.uid);
          const fallbackName = dishName.trim();
          imageFields = {
            ...imageFields,
            mediaItems: (imageFields.mediaItems || []).map((item, index) => {
              const details = mediaRestaurantDetailsOpen ? dishMediaRestaurantDetails[index] || null : null;
              const rawPrice = details?.price;
              const normalized = Number(String(rawPrice ?? "").replace(/[^\d.,]/g, "").replace(",", "."));
              const mediaPrice = Number.isFinite(normalized) && normalized > 0 ? normalized : dishPricePayload;
              const mediaCurrency = details?.priceCurrency || dishPriceCurrency;
              return {
                ...item,
                name: String(dishMediaNames[index] || "").trim() || fallbackName,
                rating: isRestaurantUpload ? Number(details?.rating ?? dishRating ?? 0) : 0,
                price: isRestaurantUpload ? mediaPrice : null,
                priceAmount: isRestaurantUpload ? mediaPrice : null,
                restaurantPrice: isRestaurantUpload ? mediaPrice : null,
                priceCurrency: isRestaurantUpload ? mediaCurrency : "",
                currency: isRestaurantUpload ? mediaCurrency : "",
              };
            }),
          };
      }
      const normalizedIngredientItems = isRestaurantUpload ? [] : normalizeIngredientItems(dishRecipeIngredientItems);
      const recipeIngredientsText = isRestaurantUpload ? "" : ingredientItemsToText(normalizedIngredientItems);
      const primaryRestaurantCategory = isRestaurantUpload ? normalizeRestaurantCategoryId(restaurantPrimaryCategory) : "";
      const secondaryRestaurantCategory = "";
      if (storyMode) {
        const storyId = `story-${Date.now()}`;
        publishedRef.current = true;
        const ok = await publishCustomStory(user.uid, {
          id: storyId,
          dishId: storyId,
          name: dishName.trim(),
          description: dishDescription.trim(),
          dishLink: getNormalizedDishLink(),
          recipeIngredients: recipeIngredientsText,
          recipeIngredientItems: normalizedIngredientItems,
          recipeMethod: isRestaurantUpload ? "" : dishRecipeMethod.trim(),
          tags: dishTags,
          restaurantPrimaryCategory: primaryRestaurantCategory,
          restaurantSecondaryCategory: secondaryRestaurantCategory,
          rating: isRestaurantUpload ? dishRating : 0,
          price: dishPricePayload,
          priceAmount: dishPricePayload,
          restaurantPrice: dishPricePayload,
          priceCurrency: isRestaurantUpload ? dishPriceCurrency : "",
          currency: isRestaurantUpload ? dishPriceCurrency : "",
          taggedUserName: storyTaggedUser.trim(),
          taggedUserId: storyTaggedUserId || "",
          ...imageFields,
          ownerName: user.displayName || "Anonymous",
          ownerPhotoURL: user.photoURL || "",
          taggedUserName: storyTaggedUser.trim(),
          restaurant: dishMode === DISH_MODE_RESTAURANT ? restaurant : null,
          storyMealTag,
        });
        if (!ok) throw new Error("Failed to publish story.");
        await dispatchPushEvent("story_posted", {
          ownerId: user.uid,
          storyName: dishName.trim(),
        });
        setToastVariant("success");
        void hapticSuccess();
        setToast("Story published");
        setTimeout(() => navigateBackToOrigin(), 1200);
      } else {
        const dishPayload = {
          name: dishName.trim(),
          description: dishDescription.trim(),
          dishLink: getNormalizedDishLink(),
          dishMode,
          restaurant: dishMode === DISH_MODE_RESTAURANT ? restaurant : null,
          recipeIngredients: recipeIngredientsText,
          recipeIngredientItems: normalizedIngredientItems,
          recipeMethod: isRestaurantUpload ? "" : dishRecipeMethod.trim(),
          tags: dishTags,
          restaurantPrimaryCategory: primaryRestaurantCategory,
          restaurantSecondaryCategory: secondaryRestaurantCategory,
          rating: isRestaurantUpload ? dishRating : 0,
          price: dishPricePayload,
          priceAmount: dishPricePayload,
          restaurantPrice: dishPricePayload,
          priceCurrency: isRestaurantUpload ? dishPriceCurrency : "",
          currency: isRestaurantUpload ? dishPriceCurrency : "",
          taggedUserName: storyTaggedUser.trim(),
          taggedUserId: storyTaggedUserId || "",
          isPublic: dishIsPublic,
          ...imageFields,
          owner: user.uid,
          ownerName: user.displayName || "Anonymous",
          ownerPhotoURL: user.photoURL || "",
          createdAt: new Date(),
        };
        const dishId = await saveDishToFirestore(dishPayload);
        if (dishId) {
          publishedRef.current = true;
          if (draftIdRef.current) {
            const finishedDraftId = draftIdRef.current;
            draftIdRef.current = "";
            deleteDraft(finishedDraftId);
            trackEvent("post_published", { from_draft: true, mode: dishMode });
          } else {
            trackEvent("post_published", { from_draft: false, mode: dishMode });
          }
        }
        clearSessionPageCache("feed:");
        clearSessionPageCache("explore:");
        clearSessionPageCache("people:");
        clearSessionPageCache("profile:");
        if (dishId) {
          await dispatchPushEvent("dish_posted", {
            ownerId: user.uid,
            dishId,
            dishName: dishPayload.name || "",
          });
        }
        const savedTargets = selectedDishlistIds.filter((dishlistId) => dishlistId !== "uploaded" && dishlistId !== "shopping_list");
        if (dishId && savedTargets.length) {
          const savedDish = { id: dishId, ...dishPayload };
          await Promise.all(
            savedTargets.map((dishlistId) => saveDishToSelectedDishlist(user.uid, dishlistId, savedDish))
          );
          if (uploadToStory) {
            const storyOk = await publishDishAsStory(user.uid, savedDish, { storyMealTag });
            if (storyOk) {
              await dispatchPushEvent("story_posted", {
                ownerId: user.uid,
                storyName: dishPayload.name || "",
              });
            }
          }
        }
        setToastVariant("success");
        void hapticSuccess();
        setToast("Dish uploaded");
        setTimeout(() => navigateBackToOrigin(), 1200);
        setDishRating(0);
        setDishPrice("");
        setDishPriceCurrency("EUR");
        setRestaurantPrimaryCategory("");
        setUploadToStory(false);
      }
    } catch (err) {
      console.error("Failed to upload dish:", err);
      void hapticError();
      setToastVariant("error");
      setToast(storyMode ? "Story failed" : "Upload failed");
      setTimeout(() => setToast(""), 1400);
    } finally {
      setLoadingUpload(false);
    }
  };

  const openLibraryPicker = () => {
    setMediaPickerOpen(false);
    if (libraryInputRef.current) {
      libraryInputRef.current.value = "";
    }
    libraryInputRef.current?.click();
  };

  const openCameraPicker = () => {
    setMediaPickerOpen(false);
    if (cameraInputRef.current) {
      cameraInputRef.current.value = "";
    }
    cameraInputRef.current?.click();
  };

  const filteredTaggableUsers = taggableUsers.filter((candidate) =>
    (candidate.displayName || "").toLowerCase().includes(tagUserSearch.trim().toLowerCase())
  );
  const normalizedDishPrice = Number(String(dishPrice).replace(/[^\d.,]/g, "").replace(",", "."));
  const dishPricePayload = isRestaurantUpload && Number.isFinite(normalizedDishPrice) && normalizedDishPrice > 0
    ? normalizedDishPrice
    : null;
  const composerAccent = isRestaurantUpload ? "#E64646" : "#E4B43F";
  const composerAccentSoft = isRestaurantUpload ? "rgba(230,70,70,0.24)" : "rgba(228,180,63,0.24)";
  useEffect(() => {
    if (!isRestaurantUpload && dishRating !== 0) setDishRating(0);
    if (!isRestaurantUpload) {
      setMediaRestaurantDetailsOpen(false);
      setDishMediaRestaurantDetails([]);
    }
  }, [dishRating, isRestaurantUpload]);

  const goToNextStep = () => {
    if (uploadStep === 0 && !dishName.trim()) {
      setToastVariant("error");
      setToast("Dish name is required");
      setTimeout(() => setToast(""), 1200);
      return;
    }
    if (uploadStep === 0 && isRestaurantUpload && !restaurant?.placeId) {
      setToastVariant("error");
      setToast("Restaurant is required");
      setTimeout(() => setToast(""), 1400);
      return;
    }
    setUploadStep((prev) => {
      return Math.min(prev + 1, 3);
    });
  };

  const openDishlistPicker = async () => {
    if (!user || storyMode) {
      handlePost();
      return;
    }
    setDishlistPickerOpen(true);
    setDishlistsLoading(true);
    try {
      const nextLists = await getAllDishlistsForUser(user.uid);
      setDishlists(nextLists);
      const availableListIds = new Set(nextLists.map((dishlist) => dishlist.id));
      const matchingTagDishlistIds = dishTags
        .map((tag) => getTagDishlistId(tag))
        .filter((id) => availableListIds.has(id));
      const nextSelectedIds = ["all_dishes", "uploaded", ...matchingTagDishlistIds];
      setSelectedDishlistIds(Array.from(new Set(nextSelectedIds)));
    } finally {
      setDishlistsLoading(false);
    }
  };

  const goToPreviousStep = () => {
    setUploadStep((prev) => {
      return Math.max(prev - 1, 0);
    });
  };

  // Required per step: a name on the photo step, the restaurant on the details step (restaurant
  // dishes). Every other step is optional, so Next is lit there from the start.
  const composerStepReady =
    composerStep === 1 ? Boolean(dishName.trim()) : composerStep === 2 && isRestaurantUpload ? Boolean(restaurant?.placeId) : true;

  const goToNextComposerStep = () => {
    if (composerStep === 1 && !dishName.trim()) {
      setToastVariant("error");
      setToast(language === "it" ? "Il nome del piatto è obbligatorio" : "Dish name is required");
      setTimeout(() => setToast(""), 1200);
      return;
    }
    if (composerStep === 1 && dishMediaFiles.length === 0) {
      setNoPhotoConfirmOpen(true);
      return;
    }
    if (composerStep === 2 && isRestaurantUpload && !restaurant?.placeId) {
      setToastVariant("error");
      setToast(language === "it" ? "Scegli il ristorante" : "Restaurant is required");
      setTimeout(() => setToast(""), 1400);
      return;
    }
    setComposerStep((prev) => {
      const nextStep = Math.min(prev + 1, COMPOSER_STEPS.length - 1);
      if (nextStep === 2) {
        setComposerDetailsOpen(true);
      }
      return nextStep;
    });
  };

  const goToPreviousComposerStep = () => {
    setComposerStep((prev) => {
      const nextStep = Math.max(prev - 1, 0);
      if (nextStep !== 2) {
        setComposerDetailsOpen(true);
      }
      return nextStep;
    });
  };

  const continueWithoutPhoto = () => {
    setNoPhotoConfirmOpen(false);
    setComposerStep((prev) => Math.min(prev + 1, COMPOSER_STEPS.length - 1));
    setComposerDetailsOpen(true);
  };

  const closeUploadFlow = () => {
    setShowUploadForm(false);
    setUploadStep(0);
    setComposerStep(0);
    setComposerDetailsOpen(true);
    setRestaurant(null);
    setDishImage(null);
    setPreview(null);
    setDishMediaFiles([]);
    setDishMediaPreviews((items) => {
      items.forEach((item) => {
        if (item?.url) URL.revokeObjectURL(item.url);
      });
      return [];
    });
    setDishMediaFrames([]);
    setDishMediaImageSizes([]);
    setDishMediaNames([]);
    setDishMediaRestaurantDetails([]);
    setMediaRestaurantDetailsOpen(false);
    setNoPhotoConfirmOpen(false);
    setActiveMediaIndex(0);
  };

  const getMediaFrameBounds = (zoom = 1, index = activeMediaIndex) => {
    const liveRect = mediaFrameRef.current?.getBoundingClientRect?.();
    // Framing always happens against the card shape; later (square) steps reuse that size
    // so offsets stay consistent, and the preview there is clamped to fit the square.
    const frameRect = framingSizeRef.current && composerStep !== 1 ? framingSizeRef.current : liveRect;
    const frameWidth = frameRect?.width || 320;
    const frameHeight = frameRect?.height || frameWidth;
    const imageSize = dishMediaImageSizes[index] || {};
    const imageWidth = imageSize.width || frameWidth;
    const imageHeight = imageSize.height || frameHeight;
    const coverScale = Math.max(frameWidth / imageWidth, frameHeight / imageHeight);
    const displayWidth = imageWidth * coverScale * zoom;
    const displayHeight = imageHeight * coverScale * zoom;
    return {
      x: Math.abs(displayWidth - frameWidth) / 2,
      y: Math.abs(displayHeight - frameHeight) / 2,
      displayWidth,
      displayHeight,
    };
  };

  const clampMediaFrame = (frame = {}, index = activeMediaIndex) => {
    const zoom = clampNumber(Number(frame.zoom || 1), MIN_FRAME_ZOOM, MAX_FRAME_ZOOM);
    const bounds = getMediaFrameBounds(zoom, index);
    return {
      x: clampNumber(Number(frame.x || 0), -bounds.x, bounds.x),
      y: clampNumber(Number(frame.y || 0), -bounds.y, bounds.y),
      zoom,
    };
  };

  const updateActiveMediaFrame = (updater) => {
    setDishMediaFrames((previousFrames) => {
      const nextFrames = [...previousFrames];
      const currentFrame = nextFrames[activeMediaIndex] || { x: 0, y: 0, zoom: 1 };
      nextFrames[activeMediaIndex] = clampMediaFrame(typeof updater === "function" ? updater(currentFrame) : updater, activeMediaIndex);
      return nextFrames;
    });
  };

  // Removes one photo of the carousel (and its framing, name and details).
  const removeMediaAt = (index) => {
    void hapticImpact("light");
    const drop = (list) => (Array.isArray(list) ? list.filter((_, i) => i !== index) : list);
    const removed = dishMediaPreviews[index];
    if (removed?.url) URL.revokeObjectURL(removed.url);
    const nextFiles = drop(dishMediaFiles);
    const nextPreviews = drop(dishMediaPreviews);
    const nextNames = drop(dishMediaNames);
    setDishMediaFiles(nextFiles);
    setDishMediaPreviews(nextPreviews);
    setDishMediaFrames(drop);
    setDishMediaImageSizes(drop);
    setDishMediaNames(nextNames);
    setDishMediaRestaurantDetails(drop);
    setDishImage(nextFiles[0] || null);
    setPreview(nextPreviews[0]?.url || null);
    if (index === 0 && nextNames.length) setDishName(nextNames[0] || dishName);
    setActiveMediaIndex((current) => Math.max(0, Math.min(current > index ? current - 1 : current, nextPreviews.length - 1)));
  };

  const showPreviousMedia = () => {
    void hapticImpact("light");
    setActiveMediaIndex((index) => Math.max(0, index - 1));
  };

  const showNextMedia = () => {
    void hapticImpact("light");
    setActiveMediaIndex((index) => Math.min(dishMediaPreviews.length - 1, index + 1));
  };

  const updateActiveDishName = (value) => {
    if (activeMediaIndex === 0 || dishMediaPreviews.length <= 1) {
      setDishName(value);
    }
    setDishMediaNames((previousNames) => {
      const nextNames = [...previousNames];
      nextNames[activeMediaIndex] = value;
      return nextNames.slice(0, 5);
    });
  };

  const applyActiveDishNameToAllMedia = () => {
    const name = String(dishMediaNames[activeMediaIndex] || dishName).trim();
    if (!name) return;
    setDishName(name);
    setDishMediaNames(dishMediaPreviews.map(() => name).slice(0, 5));
  };

  const syncRestaurantDetailsForCarousel = () => {
    setDishMediaRestaurantDetails((previousDetails) =>
      dishMediaPreviews.map((_, index) => ({
        rating: previousDetails[index]?.rating ?? dishRating,
        price: previousDetails[index]?.price ?? dishPrice,
        priceCurrency: previousDetails[index]?.priceCurrency || dishPriceCurrency,
      })).slice(0, 5)
    );
  };

  const openMediaRestaurantDetails = () => {
    syncRestaurantDetailsForCarousel();
    setMediaRestaurantDetailsOpen(true);
  };

  const updateMediaRestaurantDetail = (index, patch) => {
    setDishMediaRestaurantDetails((previousDetails) =>
      dishMediaPreviews.map((_, detailIndex) => ({
        rating: previousDetails[detailIndex]?.rating ?? dishRating,
        price: previousDetails[detailIndex]?.price ?? dishPrice,
        priceCurrency: previousDetails[detailIndex]?.priceCurrency || dishPriceCurrency,
        ...(detailIndex === index ? patch : null),
      })).slice(0, 5)
    );
  };

  const getFramePoint = (point) => {
    const rect = mediaFrameRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: point.x - rect.left - rect.width / 2,
      y: point.y - rect.top - rect.height / 2,
    };
  };

  const startMediaPanGesture = (pointer) => {
    mediaFrameGestureRef.current = {
      type: "pan",
      pointerId: pointer.id,
      startX: pointer.x,
      startY: pointer.y,
      moved: false,
      startFrame: dishMediaFrames[activeMediaIndex] || { x: 0, y: 0, zoom: 1 },
    };
  };

  const startMediaPinchGesture = () => {
    const pointers = Array.from(mediaFramePointersRef.current.values()).slice(0, 2);
    if (pointers.length < 2) return;
    const center = getPointerCenter(pointers[0], pointers[1]);
    mediaFrameGestureRef.current = {
      type: "pinch",
      pointerIds: [pointers[0].id, pointers[1].id],
      startCenter: getFramePoint(center),
      startDistance: Math.max(1, getPointerDistance(pointers[0], pointers[1])),
      moved: true,
      startFrame: dishMediaFrames[activeMediaIndex] || { x: 0, y: 0, zoom: 1 },
    };
  };

  const handleMediaFramePointerDown = (event) => {
    if (composerStep !== 1) return; // framing happens only on the photo step (card shape)
    const activePreview = dishMediaPreviews[activeMediaIndex] || dishMediaPreviews[0] || null;
    if (!activePreview || activePreview.type?.startsWith("video/")) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    mediaFramePointersRef.current.set(event.pointerId, {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    });
    if (mediaFramePointersRef.current.size >= 2) {
      startMediaPinchGesture();
    } else {
      startMediaPanGesture({ id: event.pointerId, x: event.clientX, y: event.clientY });
    }
  };

  const handleMediaFramePointerMove = (event) => {
    if (!mediaFramePointersRef.current.has(event.pointerId)) return;
    event.preventDefault();
    event.stopPropagation();
    mediaFramePointersRef.current.set(event.pointerId, {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    });

    const gesture = mediaFrameGestureRef.current;
    if (!gesture) return;

    if (gesture.type === "pinch") {
      const [firstId, secondId] = gesture.pointerIds;
      const first = mediaFramePointersRef.current.get(firstId);
      const second = mediaFramePointersRef.current.get(secondId);
      if (!first || !second) return;
      const currentDistance = Math.max(1, getPointerDistance(first, second));
      const currentCenter = getFramePoint(getPointerCenter(first, second));
      const startZoom = clampNumber(Number(gesture.startFrame.zoom || 1), MIN_FRAME_ZOOM, MAX_FRAME_ZOOM);
      const nextZoom = clampNumber(startZoom * (currentDistance / gesture.startDistance), MIN_FRAME_ZOOM, MAX_FRAME_ZOOM);
      const zoomRatio = nextZoom / startZoom;
      updateActiveMediaFrame({
        x: currentCenter.x + (Number(gesture.startFrame.x || 0) - gesture.startCenter.x) * zoomRatio,
        y: currentCenter.y + (Number(gesture.startFrame.y || 0) - gesture.startCenter.y) * zoomRatio,
        zoom: nextZoom,
      });
      return;
    }

    if (gesture.pointerId !== event.pointerId || mediaFramePointersRef.current.size > 1) return;
    const deltaX = event.clientX - gesture.startX;
    const deltaY = event.clientY - gesture.startY;
    if (Math.abs(deltaX) + Math.abs(deltaY) > 4) gesture.moved = true;
    updateActiveMediaFrame({
      ...gesture.startFrame,
      x: Number(gesture.startFrame.x || 0) + deltaX,
      y: Number(gesture.startFrame.y || 0) + deltaY,
    });
  };

  const handleMediaFramePointerUp = (event) => {
    const gesture = mediaFrameGestureRef.current;
    mediaFramePointersRef.current.delete(event.pointerId);
    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    } catch {}
    if (gesture && !gesture.moved && dishMediaPreviews.length > 1 && composerStep !== 1) {
      const rect = mediaFrameRef.current?.getBoundingClientRect?.();
      if (rect) {
        const tapX = event.clientX - rect.left;
        if (tapX < rect.width * 0.35) showPreviousMedia();
        if (tapX > rect.width * 0.65) showNextMedia();
      }
    }
    if (mediaFramePointersRef.current.size >= 2) {
      startMediaPinchGesture();
      return;
    }
    if (mediaFramePointersRef.current.size === 1) {
      startMediaPanGesture(Array.from(mediaFramePointersRef.current.values())[0]);
      return;
    }
    mediaFrameGestureRef.current = null;
  };

  const handleMediaFrameWheel = (event) => {
    if (composerStep !== 1) return; // framing happens only on the photo step (card shape)
    const activePreview = dishMediaPreviews[activeMediaIndex] || dishMediaPreviews[0] || null;
    if (!activePreview || activePreview.type?.startsWith("video/")) return;
    event.preventDefault();
    const currentFrame = dishMediaFrames[activeMediaIndex] || { x: 0, y: 0, zoom: 1 };
    const currentZoom = clampNumber(Number(currentFrame.zoom || 1), MIN_FRAME_ZOOM, MAX_FRAME_ZOOM);
    const nextZoom = clampNumber(currentZoom * (1 - event.deltaY * 0.002), MIN_FRAME_ZOOM, MAX_FRAME_ZOOM);
    if (nextZoom === currentZoom) return;
    const framePoint = getFramePoint({ x: event.clientX, y: event.clientY });
    const zoomRatio = nextZoom / currentZoom;
    updateActiveMediaFrame({
      x: framePoint.x + (Number(currentFrame.x || 0) - framePoint.x) * zoomRatio,
      y: framePoint.y + (Number(currentFrame.y || 0) - framePoint.y) * zoomRatio,
      zoom: nextZoom,
    });
  };

  const renderGuidedComposer = () => {
    const previewName = dishName.trim() || (language === "it" ? "Nome piatto" : "Dish name");
    const previewDescription = dishDescription.trim();
    const namePlaceholder = language === "it" ? "Nome del piatto" : "Dish name";
    const descriptionPlaceholder = language === "it" ? "Aggiungi una descrizione" : "Add a description";
    const detailLabel = isRestaurantUpload ? "ristorante" : "ricetta";
    const detailAccent = isRestaurantUpload ? "#B93A32" : "#FFC247";
    const detailTextColor = isRestaurantUpload ? "#FFE7C7" : "#050505";
    const showNameInputs = composerStep === 1;
    const saveDraftButton = composerStep >= 1 && !storyMode && user?.uid && (dishMediaFiles.length || dishName.trim()) ? (
      <button
        type="button"
        onClick={saveDraftAndLeave}
        disabled={loadingUpload || draftSavedFlash}
        className="no-accent-border"
        style={{ height: 30, padding: "0 12px", borderRadius: 999, border: "1px solid rgba(255,255,255,0.16)", background: "rgba(255,255,255,0.07)", color: "#f5f5f7", fontSize: 12.5, fontWeight: 750, whiteSpace: "nowrap" }}
      >
        {draftSavedFlash ? (language === "it" ? "Salvata" : "Saved") : language === "it" ? "Finisci dopo" : "Finish later"}
      </button>
    ) : null;
    const showTagsStep = composerStep === 3;
    const showExtraStep = composerStep === 4;
    const showReviewStep = composerStep === 5;
    const showGhostModeStep = composerStep === 0;
    const detailPanelOpen = composerStep === 2 && composerDetailsOpen;
    const pillShowsFrontSelected = showExtraStep || showReviewStep;
    const hideBaseText = detailPanelOpen || showTagsStep || showExtraStep || showGhostModeStep;
    const activeMediaPreview = dishMediaPreviews[activeMediaIndex] || dishMediaPreviews[0] || null;
    const activeMediaFrame = dishMediaFrames[activeMediaIndex] || { x: 0, y: 0, zoom: 1 };
    const activeMediaIsImage = Boolean(activeMediaPreview && !activeMediaPreview.type?.startsWith("video/"));
    const hasMediaCarousel = dishMediaPreviews.length > 1;
    const activeDishNameValue = hasMediaCarousel
      ? (dishMediaNames[activeMediaIndex] ?? (activeMediaIndex === 0 ? dishName : ""))
      : dishName;
    const activePreviewName = String(activeDishNameValue || dishName).trim() || previewName;
    const activeRestaurantDetails = mediaRestaurantDetailsOpen ? dishMediaRestaurantDetails[activeMediaIndex] || null : null;
    const activeRestaurantRating = isRestaurantUpload ? Number(activeRestaurantDetails?.rating ?? dishRating ?? 0) : 0;
    const activeRestaurantPrice = isRestaurantUpload ? String(activeRestaurantDetails?.price ?? dishPrice ?? "").trim() : "";
    const activeRestaurantCurrency = activeRestaurantDetails?.priceCurrency || dishPriceCurrency;
    const activeRestaurantPriceSymbol = PRICE_CURRENCIES.find((currency) => currency.code === activeRestaurantCurrency)?.symbol || "€";
    const canAddMoreMedia = dishMediaFiles.length > 0 && dishMediaFiles.length < 5 && !dishImage?.type?.startsWith("video/");
    const showMediaStrip = composerStep === 1 && dishMediaPreviews.length > 0;
    const uploadMediaBounds = showMediaStrip
      ? { top: 0, bottom: 0, left: 0, right: 0 }
      : {
          top: showNameInputs ? "4.4rem" : "6.85rem",
          bottom: showNameInputs ? "11.6rem" : "13.95rem",
        };
    const classicBottomShade =
      "linear-gradient(to top, rgba(0,0,0,0.84) 0%, rgba(0,0,0,0.72) 34%, rgba(0,0,0,0.46) 62%, rgba(0,0,0,0.18) 82%, rgba(0,0,0,0) 100%)";
    const renderUploadMediaPreview = (mediaPreview, frame = null, className = "absolute inset-0 h-full w-full object-cover") => {
      if (!mediaPreview) return null;
      if (mediaPreview.type?.startsWith("video/")) {
        return <video src={mediaPreview.url} className={className} autoPlay muted loop playsInline controls={false} />;
      }
      const bounds = frame ? getMediaFrameBounds(Number(frame.zoom || 1), activeMediaIndex) : null;
      let squareScale = 1;
      if (frame && composerStep !== 1 && framingSizeRef.current) {
        const liveRect = mediaFrameRef.current?.getBoundingClientRect?.();
        const framed = framingSizeRef.current;
        if (liveRect?.width && liveRect?.height) {
          squareScale = Math.max(liveRect.width / framed.width, liveRect.height / framed.height);
        }
      }
      const imageStyle = frame
        ? {
            width: bounds?.displayWidth ? bounds.displayWidth * squareScale : "100%",
            height: bounds?.displayHeight ? bounds.displayHeight * squareScale : "100%",
            transform: `translate(calc(-50% + ${Number(frame.x || 0) * squareScale}px), calc(-50% + ${Number(frame.y || 0) * squareScale}px))`,
            objectFit: "fill",
            borderRadius: 0,
          }
        : undefined;
      const imageClassName = frame
        ? "pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none will-change-transform"
        : className;
      return (
        <img
          src={mediaPreview.url}
          alt="Dish preview"
          className={imageClassName}
          style={imageStyle}
          draggable={false}
          onLoad={(event) => {
            const image = event.currentTarget;
            setDishMediaImageSizes((previousSizes) => {
              const nextSizes = [...previousSizes];
              nextSizes[activeMediaIndex] = {
                width: image.naturalWidth || image.width || 0,
                height: image.naturalHeight || image.height || 0,
              };
              return nextSizes;
            });
          }}
        />
      );
    };
    const cardTopIdentity = (
      <>
        <div className="pointer-events-none absolute inset-x-0 top-0 z-[30] h-32 bg-gradient-to-b from-black/50 via-black/22 via-55% to-transparent" />
        <div className="pointer-events-none absolute left-4 top-4 z-[31] flex max-w-[14.5rem] items-center gap-2 text-white">
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 ${isRestaurantUpload ? "border-[#E64646]" : "border-[#E4B43F]"} bg-black/35 text-sm font-bold`}>
            {user?.photoURL ? <img src={user.photoURL} alt="You" className="h-full w-full object-cover" /> : (user?.displayName?.[0] || "U").toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate text-[0.98rem] font-semibold leading-tight">{user?.displayName || "You"}</p>
            <div className="mt-0.5 truncate text-[0.82rem] font-medium leading-none text-white/75">{language === "it" ? "ora" : "now"}</div>
          </div>
        </div>
        {composerStep >= 1 && composerStep !== 2 && isRestaurantUpload && restaurant?.name ? (
          <div
            className="pointer-events-none absolute left-4 top-[4.4rem] z-[32] max-w-[13.5rem] truncate rounded-full border border-[#E64646]/18 bg-[rgba(35,12,12,0.76)] px-3.5 py-[0.42rem] text-[12px] font-semibold leading-none text-white shadow-[0_10px_24px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-[10px]"
          >
            {restaurant.name}
          </div>
        ) : null}
      </>
    );

    return (
      <motion.div
        className={`${claudeUI ? "cv-composer " : ""}w-full max-w-[29rem] mx-auto pt-2`}
        style={showMediaStrip ? { alignSelf: "stretch", height: "100%", minHeight: 0, display: "flex", flexDirection: "column" } : undefined}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
      >
        {claudeUI ? (
          <div style={{ marginBottom: 12, paddingTop: 4 }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
              <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800, letterSpacing: "-0.04em", color: "#f5f5f7" }}>{language === "it" ? "Nuovo piatto" : "New dish"}</h1>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                {saveDraftButton}
                <span style={{ fontSize: 13, fontWeight: 650, color: "rgba(245,245,247,0.5)" }}>{composerStep + 1} / {COMPOSER_STEPS.length}</span>
              </span>
            </div>
            <div style={{ marginTop: 12, display: "flex", gap: 5 }}>
              {COMPOSER_STEPS.map((step, index) => (
                <span key={step} style={{ flex: 1, height: 4, borderRadius: 999, background: index <= composerStep ? ["#E64646", "#F59E0B", "#23C268", "#38BDF8", "#8B5CF6", "#2BD36B"][index] || "#2BD36B" : "rgba(255,255,255,0.12)" }} />
              ))}
            </div>
          </div>
        ) : (
        <div className="mb-3 pt-1">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-[2.05rem] leading-[0.95] font-semibold text-white drop-shadow-[0_6px_18px_rgba(0,0,0,0.34)]">
              {language === "it" ? "Aggiungi un piatto" : "Add a dish"}
            </h1>
            {saveDraftButton}
          </div>
          <div className="mt-3 flex justify-center gap-2">
            {COMPOSER_STEPS.map((step, index) => (
              <span
                key={step}
                className={`no-accent-border h-1.5 rounded-full transition-all ${
                  index <= composerStep
                    ? index === 0
                      ? "w-10 bg-[#E64646]"
                      : index === 1
                        ? "w-10 bg-[#F59E0B]"
                        : index === 2
                          ? "w-10 bg-[#23C268]"
                          : index === 3
                            ? "w-10 bg-[#38BDF8]"
                            : index === 4
                              ? "w-10 bg-[#8B5CF6]"
                              : "w-10 bg-[#2BD36B]"
                    : "w-7 bg-transparent"
                }`}
                style={index > composerStep ? { boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.92)" } : undefined}
              />
            ))}
          </div>
        </div>
        )}

        {showMediaStrip ? (
          // All photos on top (like Edit dish): tap one to frame it and give it its own name.
          <div className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ "--thumb": "clamp(48px, 7.8dvh, 66px)", display: "flex", flex: "none", gap: 8, overflowX: "auto", margin: "0 -4px 8px", padding: "4px 4px 2px" }}>
            {dishMediaPreviews.map((item, index) => {
              const selected = index === activeMediaIndex;
              const name = String(dishMediaNames[index] ?? (index === 0 ? dishName : "")).trim();
              return (
                <div key={`${item.url}-${index}`} style={{ position: "relative", flex: "none", width: "var(--thumb)" }}>
                  <button
                    type="button"
                    onClick={() => {
                      void hapticSelection();
                      setActiveMediaIndex(index);
                    }}
                    className="no-accent-border"
                    style={{ display: "block", width: "var(--thumb)", padding: 0, border: 0, background: "transparent", textAlign: "center", color: "#f5f5f7" }}
                  >
                    <span style={{ position: "relative", display: "block", width: "var(--thumb)", height: "var(--thumb)", borderRadius: 16, overflow: "hidden", background: "#000", border: `2px solid ${selected ? composerAccent : "rgba(255,255,255,0.12)"}`, boxShadow: selected ? `0 0 16px ${composerAccent}55` : "none", opacity: selected ? 1 : 0.7 }}>
                      {item.type?.startsWith("video/") ? (
                        <video src={item.url} muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      ) : (
                        <img src={item.url} alt="" draggable={false} className="no-accent-border" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      )}
                      <span style={{ position: "absolute", left: 5, top: 5, minWidth: 18, height: 18, padding: "0 5px", borderRadius: 999, background: selected ? composerAccent : "rgba(0,0,0,0.6)", color: selected ? "#0a0a0b" : "#fff", fontSize: 10.5, fontWeight: 850, display: "grid", placeItems: "center" }}>{index + 1}</span>
                    </span>
                    <span style={{ display: "block", marginTop: 4, fontSize: 11, fontWeight: 700, lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: name ? (selected ? "#fff" : "rgba(255,255,255,0.7)") : composerAccent }}>
                      {name || (language === "it" ? "Senza nome" : "No name")}
                    </span>
                  </button>
                  {selected && dishMediaPreviews.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => removeMediaAt(index)}
                      aria-label={language === "it" ? "Rimuovi foto" : "Remove photo"}
                      className="no-accent-border"
                      style={{ position: "absolute", right: -5, top: -5, width: 22, height: 22, borderRadius: 999, display: "grid", placeItems: "center", background: "#1c1c20", border: "1.5px solid rgba(255,255,255,0.25)", color: "#fff", padding: 0 }}
                    >
                      <X size={12} strokeWidth={3} />
                    </button>
                  ) : null}
                </div>
              );
            })}
            {canAddMoreMedia ? (
              <button
                type="button"
                onClick={() => setMediaPickerOpen(true)}
                aria-label={language === "it" ? "Aggiungi foto" : "Add photo"}
                className="no-accent-border"
                style={{ flex: "none", width: "var(--thumb)", height: "var(--thumb)", borderRadius: 16, display: "grid", placeItems: "center", background: `${composerAccent}1f`, border: `1.5px dashed ${composerAccent}99`, color: composerAccent, padding: 0 }}
              >
                <Plus size={22} strokeWidth={2.6} />
              </button>
            ) : null}
          </div>
        ) : null}

        {/* While framing, the card itself is the frame: final card shape, as big as fits
            between the photo row and the bottom nav. */}
        <div style={showMediaStrip ? { flex: "1 1 auto", minHeight: 0, containerType: "size", display: "flex", justifyContent: "center", paddingBottom: 2 } : undefined}>
        <div
          className={`dish-card-shell relative ${showMediaStrip ? "dish-card-shell--framing" : "h-[74vh] max-h-[39rem] min-h-[32rem]"} overflow-hidden rounded-[28px] bg-black ${isRestaurantUpload ? "dish-card-shell--restaurant" : "dish-card-shell--default"}`}
          style={showMediaStrip ? { width: `min(100cqw, calc(100cqh * ${cardAspect || 0.62}))`, height: `min(100cqh, calc(100cqw / ${cardAspect || 0.62}))`, flex: "none" } : undefined}
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_18%,rgba(255,255,255,0.12),transparent_30%),linear-gradient(155deg,#151515_0%,#030303_100%)]" />
          {composerStep >= 1 ? (
            <div className="absolute left-5 right-5 z-[4] flex items-center justify-center" style={uploadMediaBounds}>
              <div
                ref={mediaFrameRef}
                onPointerDown={handleMediaFramePointerDown}
                onPointerMove={handleMediaFramePointerMove}
                onPointerUp={handleMediaFramePointerUp}
                onPointerCancel={() => {
                  mediaFramePointersRef.current.clear();
                  mediaFrameGestureRef.current = null;
                }}
                onWheel={handleMediaFrameWheel}
                className={`${claudeUI && !activeMediaPreview ? "cv-media-frame--empty " : ""}relative ${frameIsCardShape ? "h-full max-w-full" : "aspect-square max-h-full w-full"} overflow-hidden rounded-[1.45rem] border bg-black shadow-[0_18px_48px_rgba(0,0,0,0.34)] ${
                  isRestaurantUpload ? "border-[#E64646]/60" : "border-[#E4B43F]/60"
                }`}
                style={{ touchAction: activeMediaIsImage ? "none" : "auto", ...(frameIsCardShape ? { aspectRatio: String(cardAspect) } : null), ...(showMediaStrip ? { border: 0, borderRadius: 0, boxShadow: "none" } : null) }}
              >
                {activeMediaPreview ? (
                  renderUploadMediaPreview(activeMediaPreview, activeMediaIsImage ? activeMediaFrame : null)
                ) : claudeUI ? (
                  <div className="absolute inset-0 z-[2] flex flex-col justify-center" style={{ gap: 12, padding: 16, borderRadius: "inherit", border: `1.5px dashed ${composerAccent}77`, background: `radial-gradient(90% 70% at 50% 30%, ${composerAccent}1f, transparent 70%)` }}>
                    <div style={{ textAlign: "center", fontSize: 17, fontWeight: 800, letterSpacing: "-0.02em", color: "#fff" }}>{language === "it" ? "Aggiungi una foto o un video" : "Add a photo or a video"}</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                      {[
                        { key: "lib", onClick: openLibraryPicker, icon: Images, title: language === "it" ? "Galleria" : "Gallery", sub: language === "it" ? "Fino a 5" : "Up to 5", primary: true },
                        { key: "cam", onClick: openCameraPicker, icon: Camera, title: language === "it" ? "Scatta" : "Camera", sub: language === "it" ? "Foto o video" : "Photo or video", primary: false },
                      ].map(({ key, onClick, icon: Icon, title, sub, primary }) => (
                        <button
                          key={key}
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setNoPhotoConfirmOpen(false);
                            onClick();
                          }}
                          className="no-accent-border"
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "flex-start",
                            gap: 10,
                            padding: 14,
                            borderRadius: 20,
                            textAlign: "left",
                            color: "#fff",
                            background: primary ? `linear-gradient(150deg, ${composerAccent} 0%, ${composerAccent}bb 100%)` : "rgba(255,255,255,0.07)",
                            border: primary ? "0" : "1px solid rgba(255,255,255,0.16)",
                            boxShadow: primary ? `0 14px 30px ${composerAccent}44` : "none",
                          }}
                        >
                          <span style={{ width: 42, height: 42, borderRadius: 14, display: "grid", placeItems: "center", background: primary ? "rgba(0,0,0,0.22)" : "rgba(255,255,255,0.1)", color: primary ? "#0a0a0b" : "#fff" }}>
                            <Icon size={21} strokeWidth={2.3} />
                          </span>
                          <span>
                            <span style={{ display: "block", fontSize: 16, fontWeight: 800, color: primary ? "#0a0a0b" : "#fff" }}>{title}</span>
                            <span style={{ display: "block", marginTop: 2, fontSize: 12.5, fontWeight: 600, color: primary ? "rgba(10,10,11,0.65)" : "rgba(255,255,255,0.55)" }}>{sub}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="absolute inset-0 z-[2] flex flex-col items-center justify-center gap-3 px-8 text-white">
                    <div
                      className={`flex h-[4.2rem] w-[4.2rem] items-center justify-center rounded-[1.3rem] border-2 text-white shadow-[0_18px_38px_rgba(0,0,0,0.28)] ${
                        isRestaurantUpload ? "restaurant-accent-border" : "default-accent-border"
                      }`}
                      style={{
                        background: isRestaurantUpload
                          ? "linear-gradient(135deg,rgba(230,70,70,0.98)_0%,rgba(120,24,24,0.98)_100%)"
                          : "linear-gradient(135deg,rgba(228,180,63,0.98)_0%,rgba(122,88,14,0.98)_100%)",
                      }}
                    >
                      <Camera size={28} />
                    </div>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        setNoPhotoConfirmOpen(false);
                        openLibraryPicker();
                      }}
                      className="w-full rounded-full border px-5 py-3 text-[0.98rem] font-black text-white shadow-[0_14px_32px_rgba(0,0,0,0.24),0_0_16px_rgba(52,211,153,0.12),inset_0_1px_0_rgba(255,255,255,0.1)] backdrop-blur-md transition active:scale-[0.985]"
                      style={{ backgroundColor: "rgba(15,52,38,0.94)", borderColor: "rgba(52,211,153,0.58)" }}
                    >
                      {language === "it" ? "Carica foto o video" : "Add photo or video"}
                    </button>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        setNoPhotoConfirmOpen(false);
                        openCameraPicker();
                      }}
                      className="w-full rounded-full border px-5 py-3 text-[0.96rem] font-bold text-white shadow-[0_12px_26px_rgba(0,0,0,0.18),0_0_16px_rgba(251,146,60,0.12)] backdrop-blur-md transition active:scale-[0.985]"
                      style={{ backgroundColor: "rgba(55,34,16,0.94)", borderColor: "rgba(251,146,60,0.58)" }}
                    >
                      {language === "it" ? "Scatta" : "Shoot"}
                    </button>
                  </div>
                )}
                {activeMediaPreview && hasMediaCarousel && !activeMediaIsImage ? (
                  <>
                    <button type="button" className="absolute left-0 top-0 h-full w-1/2" aria-label="Previous image" onClick={showPreviousMedia} />
                    <button type="button" className="absolute right-0 top-0 h-full w-1/2" aria-label="Next image" onClick={showNextMedia} />
                  </>
                ) : null}
                {canAddMoreMedia && !showMediaStrip ? (
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      setMediaPickerOpen(true);
                    }}
                    className="absolute right-3 top-3 z-[6] flex h-10 w-10 items-center justify-center rounded-full border border-white/18 bg-black/72 text-white shadow-[0_10px_24px_rgba(0,0,0,0.28)] backdrop-blur-md"
                    aria-label="Add more images"
                  >
                    <Plus size={19} strokeWidth={2.4} />
                  </button>
                ) : null}
                {hasMediaCarousel && !showMediaStrip ? (
                  <div className="pointer-events-none absolute inset-x-0 bottom-3 z-[6] flex justify-center gap-1.5">
                    {dishMediaPreviews.map((item, index) => (
                      <span
                        key={`${item.url}-${index}`}
                        className={`h-1.5 rounded-full bg-white transition-all ${index === activeMediaIndex ? "w-8 opacity-95" : "w-4 opacity-42"}`}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {false && composerStep === 1 && !preview ? (
            <button
              type="button"
              onClick={() => setMediaPickerOpen(true)}
              className="absolute inset-0 z-[2] flex flex-col items-center justify-center gap-3 text-white"
              style={{ transform: "translateY(-2.15rem)" }}
            >
              <div
                className={`flex h-[4.85rem] w-[4.85rem] items-center justify-center rounded-[1.4rem] border-2 text-white shadow-[0_18px_38px_rgba(0,0,0,0.28)] ${
                  isRestaurantUpload ? "restaurant-accent-border" : "default-accent-border"
                }`}
                style={{
                  background: isRestaurantUpload
                    ? "linear-gradient(135deg,rgba(230,70,70,0.98)_0%,rgba(120,24,24,0.98)_100%)"
                    : "linear-gradient(135deg,rgba(228,180,63,0.98)_0%,rgba(122,88,14,0.98)_100%)",
                }}
              >
                <Camera size={28} />
              </div>
              <div className="text-[1rem] font-bold">{language === "it" ? "Carica foto o video" : "Add photo or video"}</div>
            </button>
          ) : null}

          <div className="pointer-events-none absolute inset-x-0 top-0 z-[12] h-32 bg-gradient-to-b from-black/50 via-black/22 via-55% to-transparent" />
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 z-[12]"
            style={{
              height: "48%",
              background: classicBottomShade,
            }}
          />

          {cardTopIdentity}

          {showGhostModeStep ? (
            <>
              <div className="absolute inset-x-5 top-1/2 z-[14] -translate-y-1/2 text-center">
                <div className="mb-4 text-[1.2rem] font-semibold leading-tight text-white/88">
                  {language === "it" ? "Che piatto vuoi aggiungere?" : "What dish do you want to add?"}
                </div>
                {claudeUI ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12, textAlign: "left" }}>
                    {[
                      { mode: DISH_MODE_COOKING, title: "Ricetta", sub: language === "it" ? "Qualcosa che hai cucinato tu" : "Something you cooked", color: "#ffb020", from: "#3d2c08", to: "#16120a", iconColor: "#ffc240", glow: "rgba(255,176,32,0.18)", Icon: CookingHomeIcon, onPick: () => { setDishMode(DISH_MODE_COOKING); setRestaurant(null); } },
                      { mode: DISH_MODE_RESTAURANT, title: "Ristorante", sub: language === "it" ? "Qualcosa che hai mangiato fuori" : "Something you ate out", color: "#e64646", from: "#2a1010", to: "#140b0b", iconColor: "#ff6b6b", glow: "rgba(230,70,70,0.2)", Icon: RestaurantForkKnifeIcon, onPick: () => setDishMode(DISH_MODE_RESTAURANT) },
                    ].map((option) => {
                      const selected = dishMode === option.mode;
                      const OptionIcon = option.Icon;
                      return (
                        <button
                          key={option.mode}
                          type="button"
                          onClick={option.onPick}
                          className="no-accent-border"
                          style={{ position: "relative", display: "flex", alignItems: "center", gap: 16, padding: 18, borderRadius: 26, textAlign: "left", color: "#f5f5f7", background: `linear-gradient(150deg, ${option.from} 0%, ${option.to} 100%)`, border: selected ? `2px solid ${option.color}` : "1.5px solid rgba(255,255,255,0.1)", boxShadow: selected ? `inset 0 0 36px ${option.glow}, 0 0 36px ${option.glow}` : "none" }}
                        >
                          <span style={{ width: 56, height: 56, borderRadius: 18, background: `${option.color}33`, color: option.iconColor, display: "grid", placeItems: "center", flex: "none" }}>
                            <OptionIcon className="h-[1.9rem] w-[1.9rem]" strokeWidth={2} />
                          </span>
                          <span style={{ flex: 1, minWidth: 0 }}>
                            <span style={{ display: "block", fontSize: 21, fontWeight: 800, letterSpacing: "-0.02em" }}>{option.title}</span>
                            <span style={{ display: "block", marginTop: 2, fontSize: 13.5, color: "rgba(245,245,247,0.62)" }}>{option.sub}</span>
                          </span>
                          <span style={{ width: 26, height: 26, borderRadius: 999, flex: "none", display: "grid", placeItems: "center", background: selected ? option.color : "transparent", border: selected ? 0 : "2px solid rgba(255,255,255,0.2)", color: "#141005" }}>
                            {selected ? <Check size={15} strokeWidth={3} /> : null}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                <div className="mx-auto grid max-w-[21rem] grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setDishMode(DISH_MODE_COOKING);
                      setRestaurant(null);
                    }}
                    className={`h-[13rem] rounded-[1.15rem] border px-4 py-4 text-left shadow-[0_10px_24px_rgba(0,0,0,0.14)] transition active:scale-[0.985] ${
                      dishMode === DISH_MODE_COOKING
                        ? "border-[#FFBF3C] bg-[#4A340B] text-[#FFF0BC]"
                        : darkMode
                          ? "border-white/12 bg-[#181818] text-white/70"
                          : "border-black/10 bg-[#FFFDFC] text-black/70"
                    }`}
                  >
                    <div className="flex h-full flex-col items-start justify-between text-left">
                      <span className={`inline-flex h-[6.1rem] w-full shrink-0 items-center justify-center rounded-[1.05rem] ${
                        dishMode === DISH_MODE_COOKING ? "border-2 border-[#FFBF3C] bg-[#FFF3BE] text-[#E8A900]" : "border border-[#F0A623]/45 bg-[#2A210A] text-[#F0A623]"
                      }`}>
                        <CookingHomeIcon className="h-[3.15rem] w-[3.15rem]" strokeWidth={2} />
                      </span>
                      <div className="w-full truncate text-center text-[1.24rem] font-semibold leading-none">Ricetta</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDishMode(DISH_MODE_RESTAURANT)}
                    className={`h-[13rem] rounded-[1.15rem] border px-4 py-4 text-left shadow-[0_10px_24px_rgba(0,0,0,0.14)] transition active:scale-[0.985] ${
                      dishMode === DISH_MODE_RESTAURANT
                        ? "border-[#FF6B5F] bg-[#4A1414] text-[#FFE2DE]"
                        : darkMode
                          ? "border-white/12 bg-[#181818] text-white/70"
                          : "border-black/10 bg-[#FFFDFC] text-black/70"
                    }`}
                  >
                    <div className="flex h-full flex-col items-start justify-between text-left">
                      <span className={`inline-flex h-[6.1rem] w-full shrink-0 items-center justify-center rounded-[1.05rem] ${
                        dishMode === DISH_MODE_RESTAURANT ? "border-2 border-[#FF6B5F] bg-[#2A0A0A] text-[#FF7D72]" : "border border-[#E64646]/45 bg-[#2A1111] text-[#E64646]"
                      }`}>
                        <RestaurantForkKnifeIcon className="h-[2.65rem] w-[2.65rem]" strokeWidth={2} />
                      </span>
                      <div className="w-full truncate text-center text-[1.24rem] font-semibold leading-none">Ristorante</div>
                    </div>
                  </button>
                </div>
                )}
                {drafts.length ? (
                  <div className="no-accent-border" style={{ marginTop: 18, textAlign: "left", borderRadius: 22, background: "rgba(14,14,16,0.92)", border: "1px solid rgba(255,255,255,0.1)", padding: "10px 12px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                      <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: "#F59E0B" }}>
                        {language === "it" ? "Da finire" : "To finish"} · {drafts.length}
                      </span>
                      <span style={{ fontSize: 11.5, color: "rgba(245,245,247,0.45)" }}>{language === "it" ? "Solo su questo telefono" : "Only on this phone"}</span>
                    </div>
                    {drafts.slice(0, 3).map((draft) => (
                      <div key={draft.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                        <button
                          type="button"
                          onClick={() => resumeDraft(draft)}
                          className="no-accent-border"
                          style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, background: "transparent", border: 0, padding: 0, textAlign: "left", color: "#f5f5f7" }}
                        >
                          <DraftThumb blob={draft.thumbnail} />
                          <span style={{ minWidth: 0, flex: 1 }}>
                            <span style={{ display: "block", fontSize: 15, fontWeight: 750, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {draft.dishName?.trim() || (language === "it" ? "Piatto senza nome" : "Untitled dish")}
                            </span>
                            <span style={{ display: "block", fontSize: 12.5, color: "rgba(245,245,247,0.55)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {[draft.restaurant?.name, timeAgo(draft.savedAt, language)].filter(Boolean).join(" · ")}
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => discardDraft(draft.id)}
                          aria-label={language === "it" ? "Elimina bozza" : "Delete draft"}
                          className="no-accent-border"
                          style={{ width: 30, height: 30, flex: "none", borderRadius: 999, display: "grid", placeItems: "center", background: "rgba(255,255,255,0.07)", border: 0, color: "rgba(245,245,247,0.6)" }}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                    {drafts.length > 3 ? (
                      <div style={{ paddingTop: 4, fontSize: 12, color: "rgba(245,245,247,0.45)" }}>
                        {language === "it" ? `+ altre ${drafts.length - 3}` : `+ ${drafts.length - 3} more`}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </>
          ) : null}

          {composerStep >= 2 ? (
            <div className="pointer-events-none absolute left-5 z-[24]" style={{ bottom: "2.25rem" }}>
              <div className="pointer-events-auto no-accent-border inline-flex h-8 items-center gap-0.5 rounded-full bg-black/72 p-0.5 text-white shadow-[0_8px_22px_rgba(0,0,0,0.24)] backdrop-blur-md">
                <span
                  className="no-accent-border inline-flex h-7 items-center rounded-full px-2.5 text-[13px] font-semibold leading-none"
                  style={pillShowsFrontSelected ? { backgroundColor: detailAccent, color: detailTextColor, WebkitTextFillColor: detailTextColor } : undefined}
                >
                  piatto
                </span>
                <span
                  className="no-accent-border inline-flex h-7 items-center rounded-full px-2.5 text-[13px] font-semibold leading-none"
                  style={!pillShowsFrontSelected ? { backgroundColor: detailAccent, color: detailTextColor, WebkitTextFillColor: detailTextColor } : undefined}
                >
                  {detailLabel}
                </span>
              </div>
            </div>
          ) : null}

          {detailPanelOpen ? (
            <motion.div
              className="absolute inset-0 z-[18]"
              style={{ transformStyle: "preserve-3d" }}
              initial={{ rotateY: 92, opacity: 0.35 }}
              animate={{ rotateY: 0, opacity: 1 }}
              transition={{ duration: 0.34, ease: "easeInOut" }}
            >
              <div
                className={`${claudeUI ? "cv-step-panel " : ""}absolute inset-0 overflow-y-auto p-5 pb-24 text-white ${isRestaurantUpload ? "bg-[linear-gradient(180deg,rgba(49,15,15,0.98)_0%,rgba(15,10,10,0.98)_100%)]" : "bg-[linear-gradient(180deg,rgba(74,52,11,0.98)_0%,rgba(27,20,8,0.98)_100%)]"}`}
                style={claudeUI ? { background: isRestaurantUpload ? "radial-gradient(120% 55% at 15% 0%, rgba(230,70,70,0.45) 0%, rgba(230,70,70,0) 70%), #0d0a0a" : "radial-gradient(120% 55% at 15% 0%, rgba(255,176,32,0.42) 0%, rgba(255,176,32,0) 70%), #0e0c08" } : undefined}
              >
                <div className="space-y-3 pt-16">
                    {claudeUI ? (
                      <ClaudeStepTitle
                        icon={isRestaurantUpload ? MapPin : ChefHat}
                        color={isRestaurantUpload ? "#ff5a5a" : "#ffb020"}
                        title={isRestaurantUpload ? (language === "it" ? "Dove?" : "Where?") : (language === "it" ? "Ricetta" : "Recipe")}
                        subtitle={isRestaurantUpload ? (language === "it" ? "Ristorante, voto e prezzo" : "Restaurant, rating and price") : (language === "it" ? "Ingredienti e procedimento" : "Ingredients and method")}
                      />
                    ) : (
                    <div className="mb-2">
                      <div className="text-[11px] font-black uppercase tracking-[0.18em] text-white/40">
                        {isRestaurantUpload ? (language === "it" ? "Luogo" : "Place") : (language === "it" ? "Ricetta" : "Recipe")}
                      </div>
                    </div>
                    )}
                    {isRestaurantUpload ? (
                      <>
                        <div className={claudeUI ? "cv-edit-place" : ""}>
                          <RestaurantPlacePicker
                            value={restaurant}
                            onChange={setRestaurant}
                            placeholder={language === "it" ? "Cerca ristorante" : "Search restaurant"}
                            label=""
                            accent="restaurant"
                            suggestions={restaurantSuggestions}
                            suggestionsTitle={captureLocation ? (language === "it" ? "Vicino a te e recenti" : "Near you and recent") : (language === "it" ? "Recenti" : "Recent")}
                            onSuggestionPicked={(suggestion) => trackEvent("restaurant_suggestion_picked", { source: suggestion.source })}
                          />
                        </div>
                        {!mediaRestaurantDetailsOpen && claudeUI ? (
                          <>
                            <div style={{ ...{ width: "100%", borderRadius: 16, background: "#16161a", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7", fontSize: 16, outline: "none", boxSizing: "border-box" }, padding: "12px 16px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                              <span style={{ fontSize: 15, fontWeight: 650 }}>{language === "it" ? "Voto" : "Rating"}</span>
                              <RatingStars value={dishRating} onChange={setDishRating} size="text-[1.5rem]" />
                            </div>
                            <div style={{ display: "flex", gap: 8 }}>
                              <input
                                type="text"
                                inputMode="decimal"
                                placeholder={language === "it" ? "Prezzo" : "Price"}
                                value={dishPrice}
                                onChange={(e) => setDishPrice(e.target.value)}
                                className="cv-plain-field no-accent-border"
                                style={{ ...{ width: "100%", borderRadius: 16, background: "#16161a", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7", fontSize: 16, outline: "none", boxSizing: "border-box" }, height: 52, flex: 1, minWidth: 0, padding: "0 16px" }}
                              />
                              <select
                                value={dishPriceCurrency}
                                onChange={(e) => setDishPriceCurrency(e.target.value)}
                                className="cv-plain-field no-accent-border"
                                style={{ ...{ width: "100%", borderRadius: 16, background: "#16161a", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7", fontSize: 16, outline: "none", boxSizing: "border-box" }, height: 52, width: 84, padding: "0 12px", fontWeight: 700 }}
                              >
                                {PRICE_CURRENCIES.map((currency) => <option key={currency.code} value={currency.code}>{currency.symbol}</option>)}
                              </select>
                            </div>
                            {hasMediaCarousel ? (
                              <button
                                type="button"
                                onClick={openMediaRestaurantDetails}
                                className="no-accent-border"
                                style={{ ...{ width: "100%", borderRadius: 16, background: "#16161a", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7", fontSize: 16, outline: "none", boxSizing: "border-box" }, height: 48, padding: "0 16px", display: "flex", alignItems: "center", justifyContent: "space-between", background: "transparent", border: "1px dashed rgba(255,255,255,0.18)", color: "rgba(245,245,247,0.75)", fontSize: 14, fontWeight: 650 }}
                              >
                                <span>{language === "it" ? "Voti e prezzi diversi per ogni foto" : "Different rating and price per photo"}</span>
                                <span style={{ height: 24, minWidth: 24, padding: "0 8px", borderRadius: 999, background: "rgba(255,255,255,0.1)", fontSize: 12, fontWeight: 800, display: "inline-grid", placeItems: "center" }}>{dishMediaPreviews.length}</span>
                              </button>
                            ) : null}
                          </>
                        ) : !mediaRestaurantDetailsOpen ? (
                          <>
                            <div className="rounded-[1rem] border border-white/10 bg-white/8 px-3 py-3">
                              <div className="mb-2 text-[11px] font-black uppercase tracking-[0.14em] text-white/42">{language === "it" ? "Valutazione" : "Rating"}</div>
                              <RatingStars value={dishRating} onChange={setDishRating} size="text-[1.45rem]" />
                            </div>
                            <div className="grid grid-cols-[1fr_auto] gap-2">
                              <input type="text" inputMode="decimal" placeholder={language === "it" ? "Prezzo" : "Price"} value={dishPrice} onChange={(e) => setDishPrice(e.target.value)} className="min-w-0 rounded-full border border-white/10 bg-white px-4 py-3 text-[16px] text-black focus:outline-none" style={{ fontSize: 16 }} disabled={loadingUpload} />
                              <select value={dishPriceCurrency} onChange={(e) => setDishPriceCurrency(e.target.value)} className="rounded-full border border-white/10 bg-white px-3 py-3 text-[16px] font-semibold text-black focus:outline-none" style={{ fontSize: 16 }} disabled={loadingUpload}>
                                {PRICE_CURRENCIES.map((currency) => <option key={currency.code} value={currency.code}>{currency.symbol}</option>)}
                              </select>
                            </div>
                            {hasMediaCarousel ? (
                              <button
                                type="button"
                                onClick={openMediaRestaurantDetails}
                                className="group flex w-full items-center justify-between rounded-[1rem] border border-[#E64646]/24 bg-[linear-gradient(135deg,rgba(230,70,70,0.16),rgba(255,255,255,0.06))] px-4 py-3 text-left text-white shadow-[0_14px_30px_rgba(0,0,0,0.18),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-md transition active:scale-[0.985]"
                              >
                                <span className="text-[13px] font-black uppercase tracking-[0.08em]">
                                  {language === "it" ? "Voti e prezzi separati" : "Separate ratings and prices"}
                                </span>
                                <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white/70 group-active:bg-white/14">
                                  {dishMediaPreviews.length}
                                </span>
                              </button>
                            ) : null}
                          </>
                        ) : (
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-3">
                              <div className="text-[11px] font-black uppercase tracking-[0.18em] text-white/42">
                                {language === "it" ? "Voti e prezzi separati" : "Separate ratings and prices"}
                              </div>
                              <button
                                type="button"
                                onClick={() => setMediaRestaurantDetailsOpen(false)}
                                className="rounded-full border border-white/12 bg-white/10 px-3 py-1.5 text-[11px] font-black uppercase tracking-[0.06em] text-white/72 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                              >
                                {language === "it" ? "Unifica" : "Unify"}
                              </button>
                            </div>
                            {dishMediaPreviews.map((mediaPreview, index) => {
                              const details = dishMediaRestaurantDetails[index] || {};
                              return (
                                <div key={`${mediaPreview.url}-${index}`} className="rounded-[1.05rem] border border-white/10 bg-white/8 p-2.5">
                                  <div className="flex gap-3">
                                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-[0.9rem] bg-black/60">
                                      {mediaPreview.type?.startsWith("video/") ? (
                                        <video src={mediaPreview.url} className="h-full w-full object-cover" muted playsInline />
                                      ) : (
                                        <img src={mediaPreview.url} alt="" className="h-full w-full object-cover" />
                                      )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="mb-1 truncate text-[13px] font-bold text-white/90">
                                        {dishMediaNames[index] || dishName || (language === "it" ? `Foto ${index + 1}` : `Photo ${index + 1}`)}
                                      </div>
                                      <RatingStars
                                        value={details.rating ?? dishRating}
                                        onChange={(value) => updateMediaRestaurantDetail(index, { rating: value })}
                                        size="text-[1.22rem]"
                                      />
                                      <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
                                        <input
                                          type="text"
                                          inputMode="decimal"
                                          placeholder={language === "it" ? "Prezzo" : "Price"}
                                          value={details.price ?? dishPrice}
                                          onChange={(event) => updateMediaRestaurantDetail(index, { price: event.target.value })}
                                          className="min-w-0 rounded-full border border-white/10 bg-white px-3 py-2 text-[16px] text-black focus:outline-none"
                                          style={{ fontSize: 16 }}
                                          disabled={loadingUpload}
                                        />
                                        <select
                                          value={details.priceCurrency || dishPriceCurrency}
                                          onChange={(event) => updateMediaRestaurantDetail(index, { priceCurrency: event.target.value })}
                                          className="rounded-full border border-white/10 bg-white px-2.5 py-2 text-[16px] font-semibold text-black focus:outline-none"
                                          style={{ fontSize: 16 }}
                                          disabled={loadingUpload}
                                        >
                                          {PRICE_CURRENCIES.map((currency) => <option key={currency.code} value={currency.code}>{currency.symbol}</option>)}
                                        </select>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <IngredientPillEditor
                          placeholder={language === "it" ? "Aggiungi ingrediente" : "Add ingredient"}
                          value={dishRecipeIngredientItems}
                          onChange={(items) => {
                            const normalized = normalizeIngredientItems(items);
                            setDishRecipeIngredientItems(normalized);
                            setDishRecipeIngredients(ingredientItemsToText(normalized));
                          }}
                          disabled={loadingUpload}
                        />
                        <textarea placeholder={language === "it" ? "Procedimento" : "Method"} value={dishRecipeMethod} onChange={(e) => setDishRecipeMethod(e.target.value)} className="w-full resize-none rounded-[1rem] border border-white/10 bg-white px-4 py-3 text-[16px] text-black focus:outline-none" style={{ fontSize: 16 }} rows={6} disabled={loadingUpload} />
                      </>
                    )}
                </div>
              </div>
            </motion.div>
          ) : null}

          {showTagsStep || showExtraStep ? (
            <motion.div
              className="absolute inset-0 z-[19]"
              style={claudeUI && showTagsStep ? { transformStyle: "flat", background: "radial-gradient(120% 55% at 15% 0%, rgba(56,189,248,0.4) 0%, rgba(56,189,248,0) 70%), #080b0e" } : { transformStyle: "preserve-3d", perspective: 1600 }}
              initial={showTagsStep ? false : { rotateY: 0 }}
              animate={{ rotateY: showExtraStep ? 180 : 0 }}
              transition={{ duration: 0.38, ease: [0.22, 0.72, 0.2, 1] }}
            >
              <div
                className={`${claudeUI ? "cv-step-panel cv-step-panel--tags " : ""}absolute inset-0 overflow-y-auto bg-[linear-gradient(180deg,rgba(16,16,20,0.985)_0%,rgba(8,8,10,0.985)_100%)] p-5 pb-24`}
                style={claudeUI && showTagsStep ? { background: "transparent", WebkitOverflowScrolling: "touch" } : { backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden", ...(showExtraStep ? { pointerEvents: "none" } : {}), ...(claudeUI ? { background: "radial-gradient(120% 55% at 15% 0%, rgba(56,189,248,0.4) 0%, rgba(56,189,248,0) 70%), #080b0e" } : {}) }}
              >
                {claudeUI ? (
                  <div className="mb-4 pt-16">
                    <ClaudeStepTitle
                      icon={Hash}
                      color="#38bdf8"
                      title={language === "it" ? "Tag" : "Tags"}
                      subtitle={language === "it" ? "Scegline fino a 6" : "Pick up to 6"}
                      badge={`${dishTags.length}/6`}
                    />
                  </div>
                ) : (
                <div className="mb-4 pt-16">
                  <div className="text-[11px] font-black uppercase tracking-[0.18em] text-white/40">
                    {language === "it" ? "Tag" : "Tags"}
                  </div>
                </div>
                )}
                {renderRestaurantCategoryField()}
                <div className={`mb-2 flex items-center justify-between ${claudeUI ? "hidden" : ""}`}>
                  <p className={`text-sm font-semibold text-white ${claudeUI ? "invisible" : ""}`}>Tag</p>
                  <p className="text-xs font-medium text-white/45">{dishTags.length}/6</p>
                </div>
                <div className="flex flex-wrap content-start gap-2">
                  {TAG_OPTIONS.map((tag) => {
                    const active = dishTags.includes(tag);
                    return (
                      <button key={tag} type="button" onClick={() => toggleTag(tag)} className={`px-3 py-1 rounded-full text-xs border-2 transition ${darkMode ? getDarkTagChipClass(tag, active) : getTagChipClass(tag, active)}`}>
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                className="absolute inset-0 bg-black"
                style={{ transform: "rotateY(180deg)", backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden", ...(showTagsStep ? { visibility: "hidden", pointerEvents: "none" } : {}) }}
              >
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_18%,rgba(255,255,255,0.12),transparent_30%),linear-gradient(155deg,#151515_0%,#030303_100%)]" />
                <div className="absolute left-5 right-5 z-[4] flex items-center justify-center" style={uploadMediaBounds}>
                  <div className={`relative aspect-square max-h-full w-full overflow-hidden rounded-[1.45rem] border bg-black shadow-[0_18px_48px_rgba(0,0,0,0.34)] ${isRestaurantUpload ? "border-[#E64646]/60" : "border-[#E4B43F]/60"}`}>
                    {activeMediaPreview ? renderUploadMediaPreview(activeMediaPreview, activeMediaIsImage ? activeMediaFrame : null) : null}
                    {canAddMoreMedia ? (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setMediaPickerOpen(true);
                        }}
                        className="absolute right-3 top-3 z-[6] flex h-10 w-10 items-center justify-center rounded-full border border-white/18 bg-black/72 text-white shadow-[0_10px_24px_rgba(0,0,0,0.28)] backdrop-blur-md"
                        aria-label="Add more images"
                      >
                        <Plus size={19} strokeWidth={2.4} />
                      </button>
                    ) : null}
                    {hasMediaCarousel ? (
                      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-[6] flex justify-center gap-1.5">
                        {dishMediaPreviews.map((item, index) => (
                          <span key={`${item.url}-${index}`} className={`h-1.5 rounded-full bg-white transition-all ${index === activeMediaIndex ? "w-8 opacity-95" : "w-4 opacity-42"}`} />
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
                <div className="pointer-events-none absolute inset-x-0 top-0 z-[12] h-32 bg-gradient-to-b from-black/50 via-black/22 via-55% to-transparent" />
                <div className="absolute left-5 right-5 z-[13] text-white" style={{ bottom: "5.8rem" }}>
                  <div className="text-left text-2xl font-bold leading-tight">{activePreviewName}</div>
                  {previewDescription ? <p className="mt-0.5 line-clamp-2 text-sm font-medium text-white/80">{previewDescription}</p> : null}
                  {isRestaurantUpload ? (
                    <div className="mt-1 flex items-center gap-2">
                      <RatingStars value={activeRestaurantRating} size="text-[1.05rem]" readOnly />
                      {activeRestaurantPrice ? <span className="rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white/90">{activeRestaurantPriceSymbol}{activeRestaurantPrice}</span> : null}
                    </div>
                  ) : null}
                  <div className="mt-3 space-y-2">
                    <button
                      type="button"
                      onClick={() => setTagUserPickerOpen(true)}
                      className={`${claudeUI ? "cv-extra-pill " : ""}inline-flex h-10 w-fit max-w-full items-center rounded-[1rem] border-[2px] px-4 py-2 text-[14px] font-semibold text-white shadow-[0_8px_22px_rgba(0,0,0,0.22)]`}
                      style={claudeUI ? { gap: 8, height: 44, borderRadius: 999, backgroundColor: "rgba(139,92,246,0.22)", borderColor: "rgba(167,139,250,0.75)", boxShadow: "0 0 22px rgba(139,92,246,0.3)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" } : { backgroundColor: "rgba(255,255,255,0.08)", borderColor: "rgba(255,255,255,0.18)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" }}
                    >
                      {claudeUI ? <AtSign size={16} strokeWidth={2.6} style={{ color: "#c4b5fd" }} /> : null}
                      {storyTaggedUser ? `@${storyTaggedUser.replace(/^@+/, "")}` : language === "it" ? "Tagga utente" : "Tag user"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowLinkField((prev) => !prev)}
                      className={`${claudeUI ? "cv-extra-pill " : ""}inline-flex h-10 w-fit max-w-full items-center rounded-[1rem] border-[2px] px-4 py-2 text-[14px] font-semibold text-white shadow-[0_8px_22px_rgba(0,0,0,0.22)]`}
                      style={claudeUI ? { gap: 8, height: 44, borderRadius: 999, backgroundColor: "rgba(56,189,248,0.2)", borderColor: "rgba(56,189,248,0.75)", boxShadow: "0 0 22px rgba(56,189,248,0.28)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" } : { backgroundColor: "rgba(255,255,255,0.08)", borderColor: "rgba(255,255,255,0.18)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" }}
                    >
                      {claudeUI ? <Link2 size={16} strokeWidth={2.6} style={{ color: "#7dd3fc" }} /> : null}
                      {dishLink ? dishLink : language === "it" ? "Aggiungi link" : "Add link"}
                    </button>
                    {showLinkField || dishLink ? (
                      <input type="text" placeholder="https://..." value={dishLink} onChange={(e) => setDishLink(e.target.value)} inputMode="url" enterKeyHint="done" className="w-full rounded-[1rem] border-[2px] px-4 py-3 text-[16px] text-white placeholder:text-white/55 focus:outline-none" style={{ fontSize: 16, backgroundColor: "rgba(7,7,7,0.88)", borderColor: "rgba(255,255,255,0.18)" }} disabled={loadingUpload} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
                    ) : null}
                  </div>
                </div>
              </div>
            </motion.div>
          ) : null}

          <AnimatePresence>
            {noPhotoConfirmOpen && composerStep === 1 && claudeUI ? (
              <motion.div
                key="cv-no-photo"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 12 }}
                className="no-accent-border absolute left-4 right-4 z-[34]"
                style={{ bottom: "5.4rem", borderRadius: 24, background: "rgba(13,13,16,0.97)", border: `1px solid ${composerAccent}66`, boxShadow: `0 0 34px ${composerAccent}22, 0 24px 60px rgba(0,0,0,0.6)`, padding: 16, color: "#fff", backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)" }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ width: 44, height: 44, borderRadius: 14, flex: "none", display: "grid", placeItems: "center", background: `${composerAccent}26`, color: composerAccent }}>
                    <ImageOff size={21} strokeWidth={2.2} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: "-0.02em" }}>{language === "it" ? "Nessuna foto?" : "No photo?"}</div>
                    <div style={{ marginTop: 2, fontSize: 13, color: "rgba(255,255,255,0.6)" }}>{language === "it" ? "Potrai aggiungerla anche dopo, modificando il piatto." : "You can add one later by editing the dish."}</div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setNoPhotoConfirmOpen(false);
                      openLibraryPicker();
                    }}
                    className="no-accent-border"
                    style={{ flex: 1.3, height: 46, borderRadius: 15, border: 0, background: "#f5f5f7", color: "#0a0a0b", fontSize: 14.5, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", gap: 7 }}
                  >
                    <Images size={17} strokeWidth={2.4} /> {language === "it" ? "Aggiungi foto" : "Add photo"}
                  </button>
                  <button
                    type="button"
                    onClick={continueWithoutPhoto}
                    className="no-accent-border"
                    style={{ flex: 1, height: 46, borderRadius: 15, background: "transparent", border: "1px solid rgba(255,255,255,0.2)", color: "rgba(255,255,255,0.85)", fontSize: 14.5, fontWeight: 700 }}
                  >
                    {language === "it" ? "Continua così" : "Continue"}
                  </button>
                </div>
              </motion.div>
            ) : null}
            {noPhotoConfirmOpen && composerStep === 1 && !claudeUI ? (
              <motion.div
                initial={{ opacity: 0, y: 16, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.98 }}
                className={`absolute left-5 right-5 z-[34] rounded-[1.35rem] border p-3 text-white shadow-[0_22px_52px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl ${
                  isRestaurantUpload ? "border-[#E64646]/34 bg-[#140909]/95" : "border-[#E4B43F]/34 bg-[#11100B]/95"
                }`}
                style={{ bottom: "5.55rem" }}
              >
                <div className="text-[0.98rem] font-bold leading-tight">
                  {language === "it" ? "Sei sicuro di non voler caricare una foto?" : "Are you sure you do not want to upload a photo?"}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNoPhotoConfirmOpen(false);
                      openLibraryPicker();
                    }}
                    className="rounded-full border px-4 py-2.5 text-[0.92rem] font-black text-white shadow-[0_0_16px_rgba(52,211,153,0.12)] transition active:scale-[0.985]"
                    style={{ backgroundColor: "rgba(15,52,38,0.94)", borderColor: "rgba(52,211,153,0.58)" }}
                  >
                    {language === "it" ? "carica foto" : "upload photo"}
                  </button>
                  <button
                    type="button"
                    onClick={continueWithoutPhoto}
                    className="rounded-full border px-4 py-2.5 text-[0.92rem] font-bold text-white shadow-[0_0_16px_rgba(251,146,60,0.12)] transition active:scale-[0.985]"
                    style={{ backgroundColor: "rgba(55,34,16,0.94)", borderColor: "rgba(251,146,60,0.58)" }}
                  >
                    {language === "it" ? "si" : "yes"}
                  </button>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>

          <div className="absolute right-6 z-[26] flex items-center gap-2" style={{ bottom: "1.25rem" }}>
            {composerStep >= 1 ? (
              <button
                type="button"
                onClick={goToPreviousComposerStep}
                disabled={loadingUpload}
                className="dish-modal-back-btn flex h-14 w-14 items-center justify-center rounded-full transition"
                aria-label="Back"
              >
                <ArrowLeft size={20} />
              </button>
            ) : null}
            <div className="relative flex items-center">
              {showReviewStep ? (
                <div className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-[1.35rem] text-[0.82rem] font-semibold tracking-[0.02em] text-[#2BD36B]">
                  {language === "it" ? "carica" : "upload"}
                </div>
              ) : null}
              <button
                type="button"
                onClick={showReviewStep ? openDishlistPicker : goToNextComposerStep}
                disabled={loadingUpload}
                data-cv-final={showReviewStep ? "true" : undefined}
                data-ready={composerStepReady ? "true" : "false"}
                className="dish-modal-next-btn flex h-14 w-14 items-center justify-center rounded-full transition"
                aria-label={showReviewStep ? "Choose dishlists" : "Next"}
              >
                {showReviewStep ? <Plus size={24} strokeWidth={2.15} /> : <ArrowRight size={22} />}
              </button>
            </div>
          </div>

          <div className={`absolute ${showMediaStrip ? "left-3 right-3" : "left-5 right-5"} z-[13] text-white`} style={{ bottom: showNameInputs ? "5.15rem" : "5.8rem" }}>
            {!hideBaseText && showNameInputs && claudeUI ? (
              <div className="cv-name-panel" style={{ borderRadius: 20, background: "rgba(12,12,14,0.94)", border: `1px solid ${composerAccent}55`, boxShadow: `0 0 28px ${composerAccent}22, 0 18px 40px rgba(0,0,0,0.45)`, padding: "8px 14px 4px", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 11, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: composerAccent }}>
                    {language === "it" ? "Nome" : "Name"}
                  </span>
                  {hasMediaCarousel ? (
                    <button
                      type="button"
                      onClick={applyActiveDishNameToAllMedia}
                      disabled={loadingUpload || !String(activeDishNameValue || dishName).trim()}
                      className="no-accent-border"
                      style={{ flex: "none", whiteSpace: "nowrap", height: 26, padding: "0 10px", borderRadius: 999, background: "rgba(255,255,255,0.1)", border: 0, color: "rgba(255,255,255,0.85)", fontSize: 11.5, fontWeight: 750 }}
                    >
                      {language === "it" ? "Usa su tutte" : "Use on all"}
                    </button>
                  ) : null}
                </div>
                <input
                  type="text"
                  placeholder={namePlaceholder}
                  value={activeDishNameValue}
                  onChange={(e) => updateActiveDishName(e.target.value)}
                  enterKeyHint="next"
                  disabled={loadingUpload}
                  className="cv-plain-field no-accent-border"
                  style={{ display: "block", width: "100%", height: 34, padding: 0, border: 0, background: "transparent", color: "#fff", fontSize: 20, fontWeight: 800, letterSpacing: "-0.02em", outline: "none" }}
                />
                <div style={{ height: 1, background: "rgba(255,255,255,0.1)", margin: "2px 0 0" }} />
                <textarea
                  placeholder={descriptionPlaceholder}
                  value={dishDescription}
                  onChange={(e) => setDishDescription(e.target.value)}
                  rows={1}
                  disabled={loadingUpload}
                  className="cv-plain-field no-accent-border"
                  style={{ display: "block", width: "100%", padding: "5px 0", border: 0, background: "transparent", color: "rgba(255,255,255,0.85)", fontSize: 16, lineHeight: 1.35, resize: "none", outline: "none" }}
                />
              </div>
            ) : !hideBaseText && showNameInputs ? (
              <>
                <div className="relative">
                  <input
                    type="text"
                    placeholder={namePlaceholder}
                    value={activeDishNameValue}
                    onChange={(e) => updateActiveDishName(e.target.value)}
                    enterKeyHint="next"
                    className={`w-full rounded-[1.15rem] border-[3px] py-3.5 pl-11 text-left text-[21px] font-bold leading-tight text-white placeholder:text-white/76 focus:outline-none ${hasMediaCarousel ? "pr-28" : "pr-5"}`}
                    style={{
                      fontSize: 21,
                      borderColor: composerAccent,
                      backgroundColor: "rgba(8,8,8,0.9)",
                      boxShadow: `0 0 0 1px ${composerAccent}`,
                    }}
                    disabled={loadingUpload}
                  />
                  <div className="pointer-events-none absolute left-4 top-1/2 z-[2] -translate-y-1/2 text-white/76">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M4 20L8.5 18.9L18.2 9.2C19.3 8.1 19.3 6.3 18.2 5.2V5.2C17.1 4.1 15.3 4.1 14.2 5.2L4.5 14.9L4 20Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M13 6.5L17 10.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                  {hasMediaCarousel ? (
                    <button
                      type="button"
                      onClick={applyActiveDishNameToAllMedia}
                      className="absolute right-2 top-1/2 z-[3] -translate-y-1/2 rounded-full border border-white/14 bg-white/10 px-3 py-2 text-[10px] font-black uppercase tracking-[0.04em] text-white/84 shadow-[0_8px_18px_rgba(0,0,0,0.18)] backdrop-blur-md transition active:scale-[0.98]"
                      disabled={loadingUpload || !String(activeDishNameValue || dishName).trim()}
                    >
                      {language === "it" ? "Usa su tutte" : "Use on all"}
                    </button>
                  ) : null}
                </div>
                <textarea
                  placeholder={descriptionPlaceholder}
                  value={dishDescription}
                  onChange={(e) => setDishDescription(e.target.value)}
                  className={`mt-1 w-full resize-none rounded-[0.9rem] border bg-black/22 px-3 py-2 text-[16px] font-medium leading-snug text-white/82 placeholder:text-white/62 focus:outline-none ${isRestaurantUpload ? "border-[#E64646]/45" : "border-[#E4B43F]/45"}`}
                  style={{ fontSize: 16 }}
                  rows={2}
                  disabled={loadingUpload}
                />
              </>
            ) : !hideBaseText ? (
              <>
                <div className="text-left text-2xl font-bold leading-tight">{activePreviewName}</div>
                {previewDescription ? <p className="mt-0.5 line-clamp-2 text-sm font-medium text-white/80">{previewDescription}</p> : null}
                {showReviewStep && (storyTaggedUser || dishLink) ? (
                  <div className="mt-2 flex flex-col items-start gap-1">
                    {dishLink ? (
                      <div className="no-accent-border inline-flex shrink-0 items-center gap-1 rounded-full bg-black/68 px-2.5 py-1 text-[11px] font-semibold text-white/92 shadow-[0_8px_22px_rgba(0,0,0,0.22)] backdrop-blur-md">
                        <span>Link</span>
                        <CornerUpRight className="h-3.5 w-3.5" strokeWidth={2.2} />
                      </div>
                    ) : null}
                    {storyTaggedUser ? (
                      <div className="no-accent-border inline-flex max-w-full items-center rounded-full bg-black/68 px-3 py-1 text-[11px] font-semibold text-white/92 shadow-[0_8px_22px_rgba(0,0,0,0.22)] backdrop-blur-md">
                        @{String(storyTaggedUser).replace(/^@+/, "")}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : null}

            {!hideBaseText && composerStep >= 1 && isRestaurantUpload ? (
              <div className="mt-1 flex items-center gap-2">
                <RatingStars value={activeRestaurantRating} size="text-[1.05rem]" readOnly />
                {activeRestaurantPrice ? <span className="rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white/90">{activeRestaurantPriceSymbol}{activeRestaurantPrice}</span> : null}
              </div>
            ) : null}

          </div>
        </div>
        </div>
        
        <input ref={libraryInputRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={(e) => handleImageFilesChange(e.target.files, { append: Boolean(dishMediaFiles.length) })} />
        <input ref={cameraInputRef} type="file" accept="image/*,video/*" capture="environment" className="hidden" onChange={(e) => handleImageFilesChange(e.target.files, { append: Boolean(dishMediaFiles.length) })} />
      </motion.div>
    );
  };

  if (loading) {
    return <FullScreenLoading title="Loading upload" />;
  }

  return (
    <div className={`${showLegacyUploadFlow ? "h-[100dvh] overflow-y-auto" : "bottom-nav-spacer h-[100dvh] overflow-hidden"} bg-transparent text-black flex flex-col`}>
      {!showLegacyUploadFlow ? <div className="h-[calc(var(--app-top-nav-offset)-0.75rem)]" /> : null}

      <div className={showLegacyUploadFlow ? "fixed inset-0 z-[80] overflow-y-auto bg-black/45 px-4 py-4 backdrop-blur-sm flex items-center justify-center" : "screen-between-navs-center px-3"}>
        {showLegacyUploadFlow ? (
          <div className="w-full max-w-[29rem] mx-auto">
            <div className="mb-4 flex items-center justify-between">
              {directEntryMode ? (
                <h1 className="text-[2.05rem] leading-[0.95] font-semibold text-white drop-shadow-[0_6px_18px_rgba(0,0,0,0.34)]">
                  {language === "it" ? "Aggiungi un piatto" : "Add a dish"}
                </h1>
              ) : (
                <div className="h-11 w-11" />
              )}
              <button
                type="button"
                onClick={closeUploadFlow}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-white/22 bg-black/18 text-white shadow-[0_12px_24px_rgba(0,0,0,0.22)] backdrop-blur-sm"
                aria-label="Close upload"
              >
                <X size={18} />
              </button>
            </div>
          <motion.div
            className={`upload-step-modal max-h-[calc(100dvh-var(--app-top-nav-offset)-var(--app-bottom-nav-height)-1rem)] overflow-y-auto p-4 rounded-[1.75rem] w-full shadow-[0_20px_55px_rgba(0,0,0,0.08)] border-2 ${dishMode === DISH_MODE_RESTAURANT ? "restaurant-accent-border" : "default-accent-border"} ${darkMode ? "bg-[#101010] text-white" : dishMode === DISH_MODE_RESTAURANT ? "bg-[#FFFDFC]" : "bg-white"} my-0`}
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
          >
            <div className="flex items-center justify-between mb-5">
              <div className="h-11 w-11" />
              <div className="flex gap-2">
                {[0, 1, 2, 3].map((step) => (
                  <span
                    key={step}
                    className={`no-accent-border h-1.5 rounded-full transition-all ${
                      step <= uploadStep
                        ? step === 0
                          ? "w-10 bg-[#E64646]"
                          : step === 1
                            ? "w-10 bg-[#F59E0B]"
                            : step === 2
                              ? "w-10 bg-[#23C268]"
                              : "w-10 bg-[#38BDF8]"
                        : darkMode
                          ? "w-7 bg-white/16"
                          : "w-7 bg-[#C9C9C2]"
                    }`}
                    style={step > uploadStep ? { boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.92)" } : undefined}
                  />
                ))}
              </div>
              {!directEntryMode ? (
                <button
                  type="button"
                  onClick={closeUploadFlow}
                  className={`flex h-11 w-11 items-center justify-center rounded-full border-2 ${dishMode === DISH_MODE_RESTAURANT ? "restaurant-accent-border" : "default-accent-border"} bg-white text-black/70 shadow-[0_10px_24px_rgba(0,0,0,0.08)]`}
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              ) : (
                <div className="h-11 w-11" />
              )}
            </div>

            {uploadStep === 0 ? (
              <>
                <div className="mb-4">
                  <h2 className={`text-[1.75rem] leading-none font-semibold ${darkMode ? "text-white" : "text-black"}`}>
                    {storyMode
                      ? language === "it"
                        ? "Titolo e foto della storia"
                        : "Story title and photo"
                      : language === "it"
                        ? "Nome e foto"
                        : "Name and photo"}
                  </h2>
                </div>
                {true ? (
                  <div className="mb-4 grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDishMode(DISH_MODE_COOKING);
                        setRestaurant(null);
                      }}
                    className={`rounded-[1.05rem] border px-3.5 py-3 text-left shadow-[0_10px_24px_rgba(0,0,0,0.07)] transition active:scale-[0.985] ${dishMode === DISH_MODE_COOKING ? "border-[#FFBF3C] bg-[#4A340B] text-[#FFF0BC]" : darkMode ? "border-white/12 bg-[#181818] text-white/70" : "border-black/10 bg-[#FFFDFC] text-black/70"}`}
                  >
                      <div className="grid min-h-[2.6rem] grid-cols-[2.25rem,1fr] items-center gap-2.5">
                        <span className={`inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-[0.8rem] ${dishMode === DISH_MODE_COOKING ? "border-2 border-[#FFBF3C] bg-[#FFF3BE] text-[#E8A900]" : "border border-[#F0A623]/45 bg-[#2A210A] text-[#F0A623]"}`}>
                          <CookingHomeIcon className="h-5 w-5" strokeWidth={2.35} />
                        </span>
                        <div className="min-w-0">
	                        <div className="truncate text-[14px] font-black leading-none">Ricetta</div>
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDishMode(DISH_MODE_RESTAURANT)}
	                      className={`rounded-[1.05rem] border px-3.5 py-3 text-left shadow-[0_10px_24px_rgba(0,0,0,0.07)] transition active:scale-[0.985] ${dishMode === DISH_MODE_RESTAURANT ? "border-[#FF6B5F] bg-[#4A1414] text-[#FFE2DE]" : darkMode ? "border-white/12 bg-[#181818] text-white/70" : "border-black/10 bg-[#FFFDFC] text-black/70"}`}
                    >
                      <div className="grid min-h-[2.6rem] grid-cols-[2.25rem,1fr] items-center gap-2.5">
                        <span className={`inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-[0.8rem] ${dishMode === DISH_MODE_RESTAURANT ? "border-2 border-[#FF6B5F] bg-[#2A0A0A] text-[#FF7D72]" : "border border-[#E64646]/45 bg-[#2A1111] text-[#E64646]"}`}>
                          <RestaurantForkKnifeIcon className="h-5 w-5" strokeWidth={2.35} />
                        </span>
                        <div className="min-w-0">
	                        <div className="truncate text-[14px] font-black leading-none">Ristorante</div>
                        </div>
                      </div>
                    </button>
                  </div>
                ) : null}
                {dishMode === DISH_MODE_RESTAURANT ? (
                  <div className="mb-4">
                    <RestaurantPlacePicker
                      value={restaurant}
                      onChange={setRestaurant}
                      placeholder="Search where you ate it"
                      accent="restaurant"
                    />
                  </div>
                ) : null}
                <input
                  type="text"
                  placeholder="Dish name"
                  value={dishName}
                  onChange={(e) => setDishName(e.target.value)}
                  enterKeyHint="next"
                    className={`w-full p-4 rounded-full bg-white text-black mb-4 border-2 ${dishMode === DISH_MODE_RESTAURANT ? "restaurant-accent-border shadow-[0_10px_24px_rgba(230,70,70,0.14)] focus:ring-[#E64646]/25" : "border-[#E5C15A] shadow-[0_10px_24px_rgba(229,193,90,0.14)] focus:ring-[#E5C15A]/30"} focus:outline-none focus:ring-2 text-base`}
                  disabled={loadingUpload}
                />
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                  onClick={() => {
                    if (!loadingUpload) setMediaPickerOpen(true);
                  }}
                  className={`w-full h-36 rounded-[1.65rem] border-2 border-dashed ${
                    dragActive
                      ? dishMode === DISH_MODE_RESTAURANT
                        ? "restaurant-accent-border bg-[#FFE8E4]"
                        : "border-[#F59E0B] bg-[#FFF1CC]"
	                      : darkMode
	                        ? dishMode === DISH_MODE_RESTAURANT
	                          ? "restaurant-accent-border bg-[#241313]"
	                          : "border-[#F0A623] bg-[#211806]"
	                        : dishMode === DISH_MODE_RESTAURANT
	                          ? "restaurant-accent-border bg-[linear-gradient(180deg,#FFF1F1_0%,#FFF8F2_100%)]"
	                          : "border-[#D9CCB6] bg-[linear-gradient(180deg,#FFF7E2_0%,#F5FFE7_100%)]"
	                  } flex items-center justify-center ${darkMode ? "text-white/75" : "text-black/50"} mb-4 cursor-pointer relative overflow-hidden`}
                >
                  <input
                    ref={libraryInputRef}
                    type="file"
                    accept="image/*,video/*"
                    multiple
                    onChange={(e) => handleImageFilesChange(e.target.files, { append: Boolean(dishMediaFiles.length) })}
                    className="hidden"
                    disabled={loadingUpload}
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*,video/*"
                    capture="environment"
                    onChange={(e) => handleImageFilesChange(e.target.files, { append: Boolean(dishMediaFiles.length) })}
                    className="hidden"
                    disabled={loadingUpload}
                  />
                  {preview ? (
                    dishImage?.type?.startsWith("video/") ? (
                      <video
                        src={preview}
                        className="w-full h-full object-cover rounded-[1.65rem]"
                        autoPlay
                        muted
                        loop
                        playsInline
                        controls={false}
                      />
                    ) : (
                      <img src={preview} alt="Preview" className="w-full h-full object-cover rounded-[1.65rem]" />
                    )
                  ) : (
                    <div className="flex flex-col items-center gap-3">
                        <div className={`w-16 h-16 rounded-full border-2 text-white flex items-center justify-center shadow-lg ${
                          dishMode === DISH_MODE_RESTAURANT
                            ? "restaurant-accent-border bg-[linear-gradient(135deg,#4AB7D8_0%,#6B8BFF_100%)]"
                            : "border-transparent bg-[linear-gradient(135deg,#4AB7D8_0%,#6B8BFF_100%)]"
                        }`}>
                        <Camera size={28} />
                      </div>
                      <div className="text-sm font-medium">Add a photo or video</div>
	                      <div className={`text-xs ${darkMode ? "text-white/45" : "text-black/40"}`}>Optional</div>
                    </div>
                  )}
                </div>
              </>
            ) : null}

            {uploadStep === 1 ? (
              <>
                {isRestaurantUpload ? (
                  <>
                    <div className="mb-4">
                      <h2 className={`text-[1.75rem] leading-none font-semibold ${darkMode ? "text-white" : "text-black"}`}>
                        {language === "it" ? "Dettagli ristorante" : "Restaurant details"}
                      </h2>
                    </div>
                    <div className={`mb-4 rounded-[1.35rem] border-2 px-4 py-3 restaurant-accent-border ${darkMode ? "bg-[#181818]" : "bg-white/85"}`}>
                      <div className={`mb-2 text-sm font-semibold ${darkMode ? "text-white" : "text-black"}`}>
                        {language === "it" ? "Valutazione" : "Rating"}
                      </div>
                      <RatingStars value={dishRating} onChange={setDishRating} size="text-[1.55rem]" />
                    </div>
                    <div className="mb-4 grid grid-cols-[1fr_auto] gap-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        enterKeyHint="done"
                        placeholder={language === "it" ? "Prezzo" : "Price"}
                        value={dishPrice}
                        onChange={(e) => setDishPrice(e.target.value)}
                        className="min-w-0 rounded-full border-2 restaurant-accent-border bg-white px-4 py-3 text-[16px] text-black focus:outline-none focus:ring-2 focus:ring-[#E64646]/20"
                        disabled={loadingUpload}
                      />
                      <select
                        value={dishPriceCurrency}
                        onChange={(e) => setDishPriceCurrency(e.target.value)}
                        inputMode="none"
                        className="rounded-full border-2 restaurant-accent-border bg-white px-3 py-3 text-[16px] font-semibold text-black focus:outline-none focus:ring-2 focus:ring-[#E64646]/20"
                        disabled={loadingUpload}
                      >
                        {PRICE_CURRENCIES.map((currency) => (
                          <option key={currency.code} value={currency.code}>{currency.symbol}</option>
                        ))}
                      </select>
                    </div>
                    <div className="mb-4">
                      <button
                        type="button"
                        onClick={() => setShowLinkField((prev) => !prev)}
                        className="inline-flex items-center rounded-full border-2 restaurant-accent-border bg-white/80 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-black/55"
                      >
                        {showLinkField || dishLink ? "Dish link" : "Add link"}
                      </button>
                      {showLinkField || dishLink ? (
                        <input
                          type="text"
                          placeholder="https://..."
                          value={dishLink}
                          onChange={(e) => setDishLink(e.target.value)}
                          inputMode="url"
                          enterKeyHint="done"
                          className="mt-3 w-full rounded-full border-2 restaurant-accent-border bg-white px-4 py-3 text-base text-black focus:outline-none focus:ring-2 focus:ring-[#E64646]/20"
                          disabled={loadingUpload}
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                        />
                      ) : null}
                    </div>
                    <div className="mb-4">
                      <p className={`mb-2 text-sm font-medium ${darkMode ? "text-white" : "text-black"}`}>
                        {language === "it" ? "Tagga un utente" : "Tag a user"}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setTagUserPickerOpen(true)}
                          className="flex-1 rounded-full border-2 restaurant-accent-border bg-white px-4 py-3 text-left text-base text-black focus:outline-none focus:ring-2 focus:ring-[#E64646]/20"
                          disabled={loadingUpload}
                        >
                          {storyTaggedUser
                            ? `@${storyTaggedUser.replace(/^@+/, "")}`
                            : language === "it"
                              ? "Seleziona utente (opzionale)"
                              : "Select user (optional)"}
                        </button>
                        {storyTaggedUser ? (
                          <button
                            type="button"
                            onClick={() => {
                              setStoryTaggedUser("");
                              setStoryTaggedUserId("");
                            }}
                            className="flex h-11 w-11 items-center justify-center rounded-full border border-black/10 bg-white text-black/55"
                            aria-label="Clear tagged user"
                          >
                            <X size={16} />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                <div className="mb-4 text-center">
                  <div className="text-[11px] font-semibold tracking-[0.22em] uppercase text-black/35">Optional</div>
                </div>
                <h2 className="text-[1.75rem] leading-none font-semibold mb-4 text-black text-center">Ingredients and recipe</h2>
	                <IngredientPillEditor
	                  placeholder="Add ingredient"
	                  value={dishRecipeIngredientItems}
	                  onChange={(items) => {
	                    const normalized = normalizeIngredientItems(items);
	                    setDishRecipeIngredientItems(normalized);
	                    setDishRecipeIngredients(ingredientItemsToText(normalized));
	                  }}
	                  className="mb-3 border-2 default-accent-border bg-[linear-gradient(180deg,#FFFFFF_0%,#F3FFF7_100%)] shadow-[0_12px_26px_rgba(43,211,107,0.12)]"
	                  disabled={loadingUpload}
	                />
	                <textarea
	                  placeholder="Method"
	                  value={dishRecipeMethod}
	                  onChange={(e) => setDishRecipeMethod(e.target.value)}
	                  className="w-full p-4 rounded-[1.5rem] bg-white/80 text-black mb-3 border-2 border-black/10 focus:outline-none focus:ring-2 focus:ring-[#67C587]/20"
	                  rows={2}
	                  disabled={loadingUpload}
	                />
	                <div className="mb-3 grid grid-cols-2 gap-2">
	                  <button
	                    type="button"
	                    onClick={() => setShowLinkField((prev) => !prev)}
	                    className="rounded-full border-2 default-accent-border bg-white/85 px-3 py-2 text-[12px] font-semibold text-black/65"
	                  >
	                    {showLinkField || dishLink ? "Dish link" : "Add link"}
	                  </button>
	                  <button
	                    type="button"
	                    onClick={() => setTagUserPickerOpen(true)}
	                    className="truncate rounded-full border-2 default-accent-border bg-white/85 px-3 py-2 text-[12px] font-semibold text-black/65"
	                    disabled={loadingUpload}
	                  >
	                    {storyTaggedUser ? `@${storyTaggedUser.replace(/^@+/, "")}` : language === "it" ? "Tagga utente" : "Tag user"}
	                  </button>
	                </div>
	                {showLinkField || dishLink ? (
	                  <input
	                    type="text"
	                    placeholder="https://..."
	                    value={dishLink}
	                    onChange={(e) => setDishLink(e.target.value)}
	                    inputMode="url"
	                    enterKeyHint="done"
	                    className="mb-4 w-full rounded-full border-2 default-accent-border bg-white px-4 py-3 text-base text-black focus:outline-none focus:ring-2 focus:ring-[#67C587]/20"
	                    disabled={loadingUpload}
	                    autoCapitalize="none"
	                    autoCorrect="off"
	                    spellCheck={false}
	                  />
	                ) : null}
                  </>
                )}
	              </>
	            ) : null}

            {uploadStep === 2 ? (
              <>
                <div className="mb-4">
	                  <h2 className={`text-[1.75rem] leading-none font-semibold ${darkMode ? "text-white" : "text-black"}`}>
                    {storyMode ? "Story details and tags" : "Description and tags"}
                  </h2>
                </div>
                <textarea
                  placeholder="Description"
                  value={dishDescription}
	                  onChange={(e) => setDishDescription(e.target.value)}
	                  className={`w-full p-4 rounded-[1.5rem] bg-white text-black mb-4 border-2 ${dishMode === DISH_MODE_RESTAURANT ? "restaurant-accent-border focus:ring-[#E64646]/20" : "default-accent-border focus:ring-[#FF7A59]/20"} focus:outline-none focus:ring-2`}
	                  rows={1}
	                  disabled={loadingUpload}
	                />
                {renderRestaurantCategoryField()}
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-medium text-black">Tag</p>
                  <p className="text-xs text-black/60">{dishTags.length}/6 · diversi dalla categoria</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {TAG_OPTIONS.map((tag) => {
                    const active = dishTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
	                        className={`px-3 py-1 rounded-full text-xs border-2 transition ${darkMode ? getDarkTagChipClass(tag, active) : `${dishMode === DISH_MODE_RESTAURANT ? "restaurant-accent-border" : ""} ${getTagChipClass(tag, active)}`}`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : null}

            {uploadStep === 3 ? (
              <>
                <div className="mb-4">
	                  <h2 className={`text-[1.75rem] leading-none font-semibold ${darkMode ? "text-white" : "text-black"}`}>
                    {storyMode ? "Review and publish" : "Review and upload"}
                  </h2>
                </div>
	                <div className={`rounded-[2rem] ${dishMode === DISH_MODE_RESTAURANT ? "restaurant-accent-border" : "default-accent-border"} ${darkMode ? (dishMode === DISH_MODE_RESTAURANT ? "bg-[#171717] text-white" : "bg-[linear-gradient(180deg,#3A2A08_0%,#171309_100%)] text-white") : dishMode === DISH_MODE_RESTAURANT ? "bg-[linear-gradient(180deg,#FFF3F3_0%,#FFF0E8_55%,#FFF8F1_100%)]" : "bg-[linear-gradient(180deg,#FFF1B8_0%,#FFE59A_52%,#FFF8DE_100%)]"} border-2 p-4 mb-5`}>
                  <div className="flex items-start gap-4">
                    <div className={`w-24 h-24 rounded-2xl overflow-hidden bg-black/5 shrink-0 border-2 ${dishMode === DISH_MODE_RESTAURANT ? "restaurant-accent-border" : "default-accent-border"}`}>
                      {preview ? (
                        dishImage?.type?.startsWith("video/") ? (
                          <video
                            src={preview}
                            className="w-full h-full object-cover"
                            autoPlay
                            muted
                            loop
                            playsInline
                            controls={false}
                          />
                        ) : (
                          <img src={preview} alt="Preview" className="w-full h-full object-cover" />
                        )
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-black/30">
                          <Camera size={24} />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-lg font-semibold truncate">{dishName || "Untitled dish"}</div>
                      {dishDescription ? (
	                        <div className={`mt-1 text-sm line-clamp-3 ${darkMode ? "text-white/65" : "text-black/60"}`}>{dishDescription}</div>
                      ) : null}
                      {storyTaggedUser.trim() ? (
                        <div className={`mt-2 inline-flex max-w-full items-center rounded-full border-2 ${dishMode === DISH_MODE_RESTAURANT ? "restaurant-accent-border" : "default-accent-border"} bg-[#FFF8EE] px-3 py-1 text-[11px] font-semibold text-[#8A5414]`}>
                          @{storyTaggedUser.trim().replace(/^@+/, "")}
                        </div>
                      ) : null}
                      {dishLink ? (
                        <div className={`mt-2 inline-flex max-w-full items-center rounded-full border-2 ${dishMode === DISH_MODE_RESTAURANT ? "restaurant-accent-border" : "default-accent-border"} bg-white/72 px-3 py-1 text-[11px] font-medium text-black/62`}>
                          <span className="truncate">{getNormalizedDishLink()}</span>
                        </div>
                      ) : null}
                      {dishTags.length ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {dishTags.slice(0, 4).map((tag) => (
	                            <span key={tag} className={`px-2.5 py-1 rounded-full text-[11px] border-2 ${darkMode ? getDarkTagChipClass(tag, true) : `${dishMode === DISH_MODE_RESTAURANT ? "restaurant-accent-border" : ""} ${getTagChipClass(tag, true)}`}`}>
                              {tag}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
                {!storyMode ? (
                  <button
                    type="button"
                    onClick={() => setDishIsPublic((value) => !value)}
                    disabled={loadingUpload}
                    className={`dish-public-toggle ${dishIsPublic ? "dish-public-toggle--active" : ""} mb-5 flex w-full items-center justify-between gap-4 px-4 py-3 text-left`}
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
                ) : null}
                <motion.button
                  whileTap={{ scale: 0.95 }}
                  onClick={openDishlistPicker}
                  className="dish-modal-primary-btn w-full rounded-full py-3 font-semibold transition"
                  disabled={loadingUpload}
                >
                  {loadingUpload ? (
                    <span className="inline-flex items-center justify-center gap-2">
                      <span className="dishlist-action-spinner" />
                      <span>{storyMode ? "Publishing..." : "Uploading..."}</span>
                    </span>
                  ) : (storyMode ? "Publish story" : "Upload dish")}
                </motion.button>
              </>
            ) : null}

            <div className="mt-4 flex items-center justify-between">
              {uploadStep > 0 ? (
                <button
                  type="button"
                  onClick={goToPreviousStep}
                    className="dish-modal-back-btn flex h-12 w-12 items-center justify-center rounded-full border-2"
                  disabled={loadingUpload}
                  aria-label="Previous step"
                >
                  <ArrowLeft size={20} />
                </button>
              ) : (
                <div />
              )}

              {uploadStep < 3 ? (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={goToNextStep}
                    className="dish-modal-next-btn flex h-14 w-14 items-center justify-center rounded-full transition"
                    disabled={loadingUpload}
                    aria-label="Continue"
                  >
                    <ArrowRight size={22} />
                  </button>
                </div>
              ) : null}
            </div>
          </motion.div>
          </div>
        ) : (
          renderGuidedComposer()
        )}
      </div>

      <input
        ref={libraryInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        onChange={(event) => handleImageFilesChange(event.target.files, { append: Boolean(dishMediaFiles.length) })}
        className="hidden"
        disabled={loadingUpload}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*,video/*"
        capture="environment"
        onChange={(event) => handleImageFilesChange(event.target.files, { append: Boolean(dishMediaFiles.length) })}
        className="hidden"
        disabled={loadingUpload}
      />

      <AnimatePresence>
        {tagUserPickerOpen ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[125] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
            onClick={() => setTagUserPickerOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className={`w-full max-w-md rounded-[1.75rem] border p-4 shadow-[0_24px_60px_rgba(0,0,0,0.24)] ${
                darkMode
                  ? "border-white/12 bg-[linear-gradient(180deg,rgba(28,28,26,0.98)_0%,rgba(13,13,12,0.98)_100%)] text-white"
                  : "border-black/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(248,244,236,0.98)_100%)] text-black"
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h3 className={`text-[1.35rem] font-semibold leading-none ${darkMode ? "text-white" : "text-black"}`}>
                    {language === "it" ? "Tagga un utente" : "Tag a user"}
                  </h3>
                  <p className={`mt-2 text-sm ${darkMode ? "text-white/56" : "text-black/58"}`}>
                    {language === "it" ? "Cerca per nome" : "Search by name"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTagUserPickerOpen(false)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full border ${
                    darkMode ? "border-white/12 bg-white/8 text-white/65" : "border-black/10 bg-white text-black/55"
                  }`}
                  aria-label="Close tag user picker"
                >
                  <X size={16} />
                </button>
              </div>
              <input
                type="text"
                placeholder={language === "it" ? "Cerca utenti..." : "Search users..."}
                value={tagUserSearch}
                onChange={(e) => setTagUserSearch(e.target.value)}
                className={`w-full rounded-[1rem] border px-4 py-3 text-base shadow-[0_10px_24px_rgba(0,0,0,0.05)] focus:outline-none focus:ring-2 ${
                  darkMode
                    ? "border-white/12 bg-white/8 text-white placeholder:text-white/32 focus:ring-white/18"
                    : "border-black/10 bg-white text-black placeholder:text-black/35 focus:ring-black/12"
                }`}
              />
              <div className="mt-3 max-h-[52dvh] space-y-2 overflow-y-auto pr-1">
                {tagUsersLoading ? (
                  <div className={`rounded-[1rem] px-4 py-5 text-sm ${darkMode ? "bg-white/8 text-white/56" : "bg-white/72 text-black/58"}`}>
                    {language === "it" ? "Caricamento..." : "Loading..."}
                  </div>
                ) : filteredTaggableUsers.length === 0 ? (
                  <div className={`rounded-[1rem] px-4 py-5 text-sm ${darkMode ? "bg-white/8 text-white/56" : "bg-white/72 text-black/58"}`}>
                    {language === "it" ? "Nessun utente trovato." : "No users found."}
                  </div>
                ) : (
                  filteredTaggableUsers.map((candidate) => (
                    <button
                      key={candidate.id}
                      type="button"
                      onClick={() => {
                        setStoryTaggedUser(candidate.displayName || "User");
                        setStoryTaggedUserId(candidate.id);
                        setTagUserPickerOpen(false);
                        setTagUserSearch("");
                      }}
                      className={`flex w-full items-center gap-3 rounded-[1.2rem] border px-3 py-3 text-left shadow-[0_10px_24px_rgba(0,0,0,0.05)] ${
                        darkMode ? "border-white/10 bg-white/8" : "border-black/8 bg-white"
                      }`}
                    >
                      <div className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full text-sm font-bold ${
                        darkMode ? "bg-white/12 text-white/72" : "bg-black/10 text-black/65"
                      }`}>
                        {candidate.photoURL ? (
                          <img src={candidate.photoURL} alt={candidate.displayName || "User"} className="h-full w-full object-cover" />
                        ) : (
                          (candidate.displayName?.[0] || "U").toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className={`truncate text-base font-semibold ${darkMode ? "text-white" : "text-black"}`}>{candidate.displayName || "User"}</div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        ) : null}
        {mediaPickerOpen ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[120] flex items-end justify-center bg-black/28 px-4 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-[2px]"
            onClick={() => setMediaPickerOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.98 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className={`w-full max-w-md rounded-[1.75rem] border-2 p-3 shadow-[0_24px_60px_rgba(0,0,0,0.18)] ${darkMode ? "border-white/12 bg-[#111111] text-white" : "border-black/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(248,244,236,0.98)_100%)] text-black"}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-2 pb-3 pt-1 text-center">
                <div className={`text-[1.05rem] font-semibold ${darkMode ? "text-white" : "text-black"}`}>{t("Add media")}</div>
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={openLibraryPicker}
	                  className={`flex w-full items-center justify-between rounded-[1.2rem] border-2 px-4 py-4 text-left shadow-[0_10px_24px_rgba(0,0,0,0.05)] ${darkMode ? "border-white/12 bg-[#1C1C1C] text-white" : "border-black/10 bg-white text-black"}`}
                >
                  <div>
	                    <div className={`text-[0.98rem] font-semibold ${darkMode ? "text-white" : "text-black"}`}>{t("Photo library")}</div>
	                    <div className={`mt-0.5 text-[0.8rem] ${darkMode ? "text-white/52" : "text-black/48"}`}>{t("Pick a photo or video")}</div>
                  </div>
	                  <Plus size={24} className={darkMode ? "text-white/65" : "text-black/55"} />
                </button>
                <button
                  type="button"
                  onClick={openCameraPicker}
	                  className={`flex w-full items-center justify-between rounded-[1.2rem] border-2 px-4 py-4 text-left shadow-[0_10px_24px_rgba(0,0,0,0.05)] ${darkMode ? "border-white/12 bg-[#1C1C1C] text-white" : "border-black/10 bg-white text-black"}`}
                >
                  <div>
	                    <div className={`text-[0.98rem] font-semibold ${darkMode ? "text-white" : "text-black"}`}>{t("Take photo")}</div>
	                    <div className={`mt-0.5 text-[0.8rem] ${darkMode ? "text-white/52" : "text-black/48"}`}>{t("Open the camera")}</div>
                  </div>
	                  <Camera size={24} className={darkMode ? "text-white/65" : "text-black/55"} />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setMediaPickerOpen(false)}
	                className={`mt-3 flex w-full items-center justify-center rounded-[1.2rem] border-2 px-4 py-3 text-[0.92rem] font-semibold ${darkMode ? "border-white/12 bg-[#1C1C1C] text-white/72" : "border-black/10 bg-white text-black/70"}`}
              >
                {t("Cancel")}
              </button>
            </motion.div>
          </motion.div>
        ) : null}
        {restaurantCategoryPickerOpen ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[125] flex items-end justify-center bg-black/58 px-4 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-[3px]"
            onClick={() => setRestaurantCategoryPickerOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 28, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.98 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="max-h-[72dvh] w-full max-w-md overflow-hidden rounded-[1.75rem] border-2 border-[#E64646]/55 bg-[#111] text-white shadow-[0_24px_70px_rgba(0,0,0,0.34)]"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                <div>
                  <div className="text-[1.05rem] font-bold">Categoria ristorante</div>
                  <div className="mt-0.5 text-xs font-medium text-white/45">Scegline una</div>
                </div>
                <button
                  type="button"
                  onClick={() => setRestaurantCategoryPickerOpen(false)}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-white/8 text-white/72"
                  aria-label="Close restaurant category picker"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="flex max-h-[calc(72dvh-5rem)] flex-wrap content-start gap-2 overflow-y-auto p-3">
                {RESTAURANT_CATEGORY_OPTIONS.map((category) => {
                  const Icon = category.icon;
                  const active = restaurantPrimaryCategory === category.id;
                  return (
                    <button
                      key={category.id}
                      type="button"
                      onClick={() => chooseRestaurantCategory(category.id)}
                      className={`flex h-11 items-center gap-2 rounded-full border-2 px-3.5 text-sm font-semibold transition active:scale-[0.985] ${category.chip} ${
                        active ? "ring-2 ring-white/70 ring-offset-2 ring-offset-[#111]" : "opacity-92"
                      }`}
                    >
                      <Icon className="h-6 w-6 shrink-0" />
                      <span>{category.label}</span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        ) : null}
        {showAuthPrompt && (
          <AuthPromptModal
            open={showAuthPrompt}
            onClose={() => {
              setShowAuthPrompt(false);
              router.replace("/");
            }}
          />
        )}
      </AnimatePresence>
      <DishlistPickerModal
        open={dishlistPickerOpen}
        onClose={() => setDishlistPickerOpen(false)}
        lists={dishlists}
        dishName={dishName || "dish"}
        loading={dishlistsLoading}
        mode="multiple"
        selectedIds={selectedDishlistIds}
        lockedIds={["all_dishes", "uploaded"]}
        dishData={{
          name: dishName,
          dishMode,
          recipeIngredientItems: dishRecipeIngredientItems,
          recipeIngredients: dishRecipeIngredients,
        }}
        storyOption
        storySelected={uploadToStory}
        onToggleStory={() => setUploadToStory((value) => !value)}
        publicDish={dishIsPublic}
        onTogglePublicDish={() => setDishIsPublic((value) => !value)}
        onToggle={(dishlist) =>
          setSelectedDishlistIds((prev) =>
            prev.includes(dishlist.id)
              ? prev.filter((id) => id !== dishlist.id)
              : [...prev, dishlist.id]
          )
        }
        onShoppingListAdd={async (dish) => {
          if (!user?.uid) return false;
          const ok = await addDishIngredientsToShoppingList(user.uid, dish);
          setToastVariant(ok ? "success" : "error");
          setToast(ok ? "Aggiunto alla lista della spesa" : "Lista spesa non aggiornata");
          setTimeout(() => setToast(""), 1200);
          return ok;
        }}
        onConfirm={handlePost}
        confirmLabel="Upload dish"
      />
      <StoryMealTagModal
        open={storyMealTagPickerOpen}
        onClose={() => {
          setStoryMealTagPickerOpen(false);
          if (!storyMode) setDishlistPickerOpen(true);
        }}
        onSelect={(tag) => handlePost(tag)}
        language={language}
        darkMode={darkMode}
      />
      {loadingUpload ? (
        <UploadBlockingOverlay label={language === "it" ? "Caricamento..." : storyMode ? "Publishing..." : "Uploading..."} />
      ) : null}
      <AppToast message={toast} variant={toastVariant} />
      {!showLegacyUploadFlow ? <BottomNav /> : null}
    </div>
  );
}

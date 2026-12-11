"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight, Eye, MapPin, MessageCircle, Trash2, Utensils, X } from "lucide-react";
import CommentsModal from "./CommentsModal";
import { addCommentToStory, deleteStoryCommentThread, getCommentsForStory, getUsersByIds } from "../app/lib/firebaseHelpers";
import { DEFAULT_DISH_IMAGE, getDishImageUrl, isDishVideo } from "../app/lib/dishImage";
import { dispatchPushEvent } from "../app/lib/pushClient";
import StoryViewsModal from "./StoryViewsModal";
import { getStoryMealTagLabel, getStoryMealTagOption } from "./StoryMealTagModal";
import { useLanguage } from "./LanguageProvider";
import { db } from "../app/lib/firebase";
import { doc, getDoc } from "firebase/firestore";

const STORY_DURATION_MS = 4500;
const STORY_HOLD_PAUSE_THRESHOLD_MS = 320;

const getUserDisplayName = (user, fallback = "User") =>
  String(
    user?.displayName ||
      user?.name ||
      user?.username ||
      user?.handle ||
      user?.fullName ||
      user?.email?.split?.("@")?.[0] ||
      fallback
  ).trim() || fallback;

const storyFaceVariants = {
  enter: (direction) => {
    if (!direction) return { opacity: 0.96 };
    const next = direction > 0;
    return {
      opacity: 1,
      x: next ? "100%" : "-100%",
      rotateY: next ? 90 : -90,
      scale: 1,
      transformOrigin: next ? "0% 50%" : "100% 50%",
    };
  },
  center: {
    opacity: 1,
    x: "0%",
    rotateY: 0,
    scale: 1,
    transformOrigin: "50% 50%",
  },
  exit: (direction) => {
    if (!direction) return { opacity: 0 };
    const next = direction > 0;
    return {
      opacity: 1,
      x: next ? "-100%" : "100%",
      rotateY: next ? -90 : 90,
      scale: 1,
      transformOrigin: next ? "100% 50%" : "0% 50%",
    };
  },
};

export default function StoryViewerModal({
  open,
  onClose,
  stories,
  storyGroups,
  ownerName,
  ownerPhotoURL,
  onViewed,
  canDelete = false,
  onDelete,
  initialGroupIndex = 0,
  currentUser = null,
}) {
  const router = useRouter();
  const { language, t } = useLanguage();
  const groups = useMemo(() => {
    if (Array.isArray(storyGroups) && storyGroups.length > 0) {
      return storyGroups
        .filter((group) => Array.isArray(group.stories) && group.stories.length > 0)
        .map((group) => ({
          ownerId: group.ownerId || group.userId || group.id || group.stories?.[0]?.owner || group.stories?.[0]?.ownerId || "",
          ownerName: getUserDisplayName(group, group.ownerName || "User"),
          ownerPhotoURL: group.ownerPhotoURL || group.photoURL || "",
          stories: group.stories,
        }));
    }

    const fallbackStories = Array.isArray(stories) ? stories : [];
    if (fallbackStories.length === 0) return [];
    return [
      {
        ownerId: fallbackStories[0]?.owner || fallbackStories[0]?.ownerId || currentUser?.uid || "",
        ownerName: ownerName || getUserDisplayName(currentUser, "User"),
        ownerPhotoURL: ownerPhotoURL || currentUser?.photoURL || "",
        stories: fallbackStories,
      },
    ];
  }, [currentUser, ownerName, ownerPhotoURL, stories, storyGroups]);

  const [groupIndex, setGroupIndex] = useState(initialGroupIndex);
  const [storyIndex, setStoryIndex] = useState(0);
  const [groupTurnDirection, setGroupTurnDirection] = useState(0);
  const [progressMs, setProgressMs] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const didAdvanceRef = useRef(false);
  const pressStartedAtRef = useRef(0);
  const tapZonePressRef = useRef(null);
  const storyShellPressRef = useRef(null);
  const storyDragCloseTriggeredRef = useRef(false);
  const holdPauseTimerRef = useRef(null);
  const holdPauseActivatedRef = useRef(false);
  const suppressTapUntilRef = useRef(0);
  const videoRef = useRef(null);
  const [storyDurationMs, setStoryDurationMs] = useState(STORY_DURATION_MS);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [comments, setComments] = useState([]);
  const [previewComment, setPreviewComment] = useState(null);
  const [newComment, setNewComment] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [viewsOpen, setViewsOpen] = useState(false);
  const [viewsLoading, setViewsLoading] = useState(false);
  const [viewers, setViewers] = useState([]);
  const [storyDishMeta, setStoryDishMeta] = useState(null);
  const rafProgressRef = useRef(0);
  useEffect(() => {
    if (!open) return;
    setGroupIndex(Math.min(initialGroupIndex, Math.max(groups.length - 1, 0)));
    setStoryIndex(0);
    setGroupTurnDirection(0);
    setProgressMs(0);
    setIsPaused(false);
  }, [open, initialGroupIndex, groups.length]);

  useEffect(() => {
    return () => {
      if (holdPauseTimerRef.current) {
        window.clearTimeout(holdPauseTimerRef.current);
        holdPauseTimerRef.current = null;
      }
    };
  }, []);

  const currentGroup = groups[groupIndex] || null;
  const currentStories = currentGroup?.stories || [];
  const currentStory = currentStories[storyIndex] || null;
  const currentStoryIsVideo = isDishVideo(currentStory);

  useEffect(() => {
    if (!open || !currentStory?.id) return;
    onViewed?.(currentStory, currentGroup);
  }, [open, currentStory?.id, groupIndex, onViewed, currentGroup]);

  useEffect(() => {
    if (!open || !currentStory?.id) return;
    setProgressMs(0);
    setIsPaused(false);
    didAdvanceRef.current = false;
    setStoryDurationMs(STORY_DURATION_MS);
  }, [open, currentStory?.id, groupIndex, storyIndex]);

  useEffect(() => {
    if (!open || !currentStory) return;
    setComments([]);
    setPreviewComment(null);
    setNewComment("");
    setReplyTo(null);
    setCommentsOpen(false);

    const storyDishId = currentStory.dishId || currentStory.id;
    if (!storyDishId) return;

    let cancelled = false;
    (async () => {
      const top = await getCommentsForStory(currentGroup?.ownerId || currentStory?.owner || "", currentStory.id, 1);
      if (!cancelled) setPreviewComment(top?.[0] || null);
    })();

    return () => {
      cancelled = true;
    };
  }, [open, currentStory?.id]);

  useEffect(() => {
    if (!open || !currentStory?.id || isPaused || commentsOpen || viewsOpen || currentStoryIsVideo) return;
    let frameId = 0;
    let previousTime = performance.now();

    const tick = (now) => {
      const delta = now - previousTime;
      previousTime = now;

      setProgressMs((prev) => {
        const next = Math.min(prev + delta, storyDurationMs);
        if (next >= storyDurationMs && !didAdvanceRef.current) {
          didAdvanceRef.current = true;
          window.setTimeout(() => {
            goNext();
          }, 0);
        }
        return next;
      });

      if (!didAdvanceRef.current) {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [open, currentStory?.id, groupIndex, storyIndex, isPaused, storyDurationMs, currentStoryIsVideo, commentsOpen, viewsOpen]);

  useEffect(() => {
    const video = videoRef.current;
    if (!open || !video || !currentStoryIsVideo) return;
    video.currentTime = 0;
    video.loop = false;
    video.playsInline = true;
    video.controls = false;
    video.muted = false;
    video.defaultMuted = false;

    const syncDuration = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        setStoryDurationMs(video.duration * 1000);
      }
    };

    const syncProgress = () => {
      setProgressMs(video.currentTime * 1000);
    };

    const tickProgress = () => {
      setProgressMs(video.currentTime * 1000);
      if (!video.paused && !video.ended) {
        rafProgressRef.current = window.requestAnimationFrame(tickProgress);
      }
    };

    const startProgressLoop = () => {
      window.cancelAnimationFrame(rafProgressRef.current);
      rafProgressRef.current = window.requestAnimationFrame(tickProgress);
    };

    const handleEnded = () => {
      if (!didAdvanceRef.current) {
        didAdvanceRef.current = true;
        goNext();
      }
    };

    video.addEventListener("loadedmetadata", syncDuration);
    video.addEventListener("durationchange", syncDuration);
    video.addEventListener("timeupdate", syncProgress);
    video.addEventListener("play", startProgressLoop);
    video.addEventListener("pause", syncProgress);
    video.addEventListener("ended", handleEnded);
    syncDuration();
    syncProgress();

    const withAudio = video.play?.();
    if (withAudio?.catch) {
      withAudio.catch(() => {
        video.muted = true;
        video.defaultMuted = true;
        const mutedPlay = video.play?.();
        if (mutedPlay?.catch) mutedPlay.catch(() => {});
      });
    }

    return () => {
      video.removeEventListener("loadedmetadata", syncDuration);
      video.removeEventListener("durationchange", syncDuration);
      video.removeEventListener("timeupdate", syncProgress);
      video.removeEventListener("play", startProgressLoop);
      video.removeEventListener("pause", syncProgress);
      video.removeEventListener("ended", handleEnded);
      window.cancelAnimationFrame(rafProgressRef.current);
      try {
        video.pause?.();
      } catch {}
    };
  }, [open, currentStory?.id, groupIndex, storyIndex, currentStoryIsVideo, commentsOpen, viewsOpen]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !currentStoryIsVideo) return;
    if (isPaused || commentsOpen || viewsOpen) {
      try {
        video.pause?.();
      } catch {}
      return;
    }
    const withAudio = video.play?.();
    if (withAudio?.catch) {
      withAudio.catch(() => {
        video.muted = true;
        video.defaultMuted = true;
        const mutedPlay = video.play?.();
        if (mutedPlay?.catch) mutedPlay.catch(() => {});
      });
    }
  }, [isPaused, currentStoryIsVideo, currentStory?.id, commentsOpen, viewsOpen]);

  const goNext = () => {
    if (Date.now() < suppressTapUntilRef.current) return;
    if (!currentGroup) return onClose?.();
    if (storyIndex < currentStories.length - 1) {
      setGroupTurnDirection(0);
      setStoryIndex((prev) => prev + 1);
      return;
    }
    if (groupIndex < groups.length - 1) {
      setGroupTurnDirection(1);
      setGroupIndex((prev) => prev + 1);
      setStoryIndex(0);
      return;
    }
    onClose?.();
  };

  // Left tap: start the current story over (top bar back to zero); a second quick tap goes back.
  const restartStory = () => {
    if (Date.now() < suppressTapUntilRef.current) return;
    didAdvanceRef.current = false;
    setProgressMs(0);
    const video = videoRef.current;
    if (currentStoryIsVideo && video) {
      try {
        video.currentTime = 0;
        void video.play?.();
      } catch {}
    }
  };

  const goPrev = () => {
    if (Date.now() < suppressTapUntilRef.current) return;
    if (!currentGroup) return;
    if (storyIndex > 0) {
      setGroupTurnDirection(0);
      setStoryIndex((prev) => prev - 1);
      return;
    }
    if (groupIndex > 0) {
      const previousGroup = groups[groupIndex - 1];
      setGroupTurnDirection(-1);
      setGroupIndex((prev) => prev - 1);
      setStoryIndex(Math.max((previousGroup?.stories?.length || 1) - 1, 0));
    }
  };

  const goNextGroup = () => {
    if (groupIndex < groups.length - 1) {
      setGroupTurnDirection(1);
      setGroupIndex((prev) => prev + 1);
      setStoryIndex(0);
      return;
    }
    onClose?.();
  };

  const goPrevGroup = () => {
    if (groupIndex > 0) {
      setGroupTurnDirection(-1);
      setGroupIndex((prev) => prev - 1);
      setStoryIndex(0);
      return;
    }
  };

  const handleDelete = async () => {
    if (!currentStory?.id || !onDelete) return;
    const shouldClose = await onDelete(currentStory, currentGroup);
    if (shouldClose) {
      onClose?.();
      return;
    }
    if (storyIndex >= Math.max(currentStories.length - 1, 1)) {
      setStoryIndex((prev) => Math.max(prev - 1, 0));
    }
  };

  const currentStoryDishId = currentStory?.dishId || currentStory?.id || null;
  const resolvedStoryName = storyDishMeta?.name || currentStory?.name || currentStory?.dishName || "Untitled dish";
  const resolvedRestaurant = storyDishMeta?.restaurant || currentStory?.restaurant || null;
  const storyMealTagOption = getStoryMealTagOption(currentStory?.storyMealTag || currentStory?.mealTag);
  const storyMealTagLabel = getStoryMealTagLabel(currentStory?.storyMealTag || currentStory?.mealTag, language, { showOther: false });

  useEffect(() => {
    let cancelled = false;
    if (!open || !currentStoryDishId) {
      setStoryDishMeta(null);
      return undefined;
    }
    (async () => {
      try {
        const snap = await getDoc(doc(db, "dishes", currentStoryDishId));
        if (!cancelled) {
          setStoryDishMeta(snap.exists() ? snap.data() || null : null);
        }
      } catch {
        if (!cancelled) setStoryDishMeta(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentStoryDishId, open]);

  if (!open || !currentStory) return null;

  const progressWidth = `${Math.min((progressMs / storyDurationMs) * 100, 100)}%`;

  const handlePressStart = (event) => {
    if (event.target.closest("[data-no-story-pause='true']")) return;
    pressStartedAtRef.current = Date.now();
    holdPauseActivatedRef.current = false;
    if (holdPauseTimerRef.current) window.clearTimeout(holdPauseTimerRef.current);
    holdPauseTimerRef.current = window.setTimeout(() => {
      holdPauseActivatedRef.current = true;
      setIsPaused(true);
    }, STORY_HOLD_PAUSE_THRESHOLD_MS);
  };

  const handlePressEnd = () => {
    if (holdPauseTimerRef.current) {
      window.clearTimeout(holdPauseTimerRef.current);
      holdPauseTimerRef.current = null;
    }
    if (holdPauseActivatedRef.current) {
      suppressTapUntilRef.current = Date.now() + 280;
    }
    pressStartedAtRef.current = 0;
    holdPauseActivatedRef.current = false;
    setIsPaused(false);
  };

  const handleTapZonePointerDown = (event) => {
    tapZonePressRef.current = {
      x: event.clientX,
      y: event.clientY,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {}
    handlePressStart(event);
    event.stopPropagation();
  };

  const handleTapZonePointerUp = (event, storyDirection) => {
    const start = tapZonePressRef.current;
    tapZonePressRef.current = null;
    const dx = start ? event.clientX - start.x : 0;
    const dy = start ? event.clientY - start.y : 0;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    const wasHold = holdPauseActivatedRef.current;

    event.stopPropagation();
    event.preventDefault();
    handlePressEnd();

    if (wasHold) return;
    if (absX > absY && absX > 70) {
      if (dx < 0) goNextGroup();
      else goPrevGroup();
      return;
    }
    if (dy > 120) {
      onClose?.();
      return;
    }
    if (Math.max(absX, absY) <= 24) {
      if (storyDirection > 0) goNext();
      else if (progressMs > 700) restartStory();
      else goPrev();
    }
  };

  const handleTapZonePointerCancel = () => {
    tapZonePressRef.current = null;
    handlePressEnd();
  };

  const openDish = () => {
    const storyDishId = currentStory.dishId || currentStory.id;
    if (!storyDishId) return;
    onClose?.();
    router.push(`/dish/${storyDishId}?source=public&mode=single`);
  };

  const loadComments = async () => {
    const storyOwnerId = currentGroup?.ownerId || currentStory?.owner || "";
    if (!storyOwnerId || !currentStory?.id) return;
    setCommentsLoading(true);
    try {
      const items = await getCommentsForStory(storyOwnerId, currentStory.id, 30);
      setComments(items);
    } finally {
      setCommentsLoading(false);
    }
  };

  const openComments = async (event) => {
    if (event) {
      event.stopPropagation();
      event.preventDefault();
    }
    setCommentsOpen(true);
    await loadComments();
  };

  const submitComment = async () => {
    const storyOwnerId = currentGroup?.ownerId || currentStory?.owner || "";
    if (!storyOwnerId || !currentStory?.id || !currentUser?.uid || commentSubmitting) return;
    const text = newComment.trim();
    if (!text) return;
    setCommentSubmitting(true);
    try {
      const ok = await addCommentToStory(storyOwnerId, currentStory.id, {
        userId: currentUser.uid,
        userName: currentUser.displayName || "User",
        userPhotoURL: currentUser.photoURL || "",
        text,
        parentId: replyTo?.id || null,
      });
      if (!ok) return;
      const recipients = Array.from(
        new Set(
          [String(currentStory?.owner || "").trim(), String(currentGroup?.ownerId || "").trim()].filter(Boolean)
        )
      ).filter((id) => id && id !== currentUser.uid);
      if (recipients.length) {
        void dispatchPushEvent("comment_posted", {
          actorId: currentUser.uid,
          recipientIds: recipients,
          dishId: currentStoryDishId,
          dishName: currentStory?.name || "",
          commentText: text,
          isStoryComment: true,
          storyOwnerId: currentGroup?.ownerId || currentStory?.owner || "",
        });
      }
      setNewComment("");
      setReplyTo(null);
      await loadComments();
      const top = await getCommentsForStory(storyOwnerId, currentStory.id, 1);
      setPreviewComment(top?.[0] || null);
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleDeleteComment = async (comment) => {
    const storyOwnerId = currentGroup?.ownerId || currentStory?.owner || "";
    if (!storyOwnerId || !currentStory?.id || !comment?.id || comment.userId !== currentUser?.uid) return;
    const ok = await deleteStoryCommentThread(storyOwnerId, currentStory.id, comment.id);
    if (!ok) return;
    await loadComments();
    const top = await getCommentsForStory(storyOwnerId, currentStory.id, 1);
    setPreviewComment(top?.[0] || null);
  };

  const openViews = async (event) => {
    if (event) {
      event.stopPropagation();
      event.preventDefault();
    }
    if (holdPauseTimerRef.current) {
      window.clearTimeout(holdPauseTimerRef.current);
      holdPauseTimerRef.current = null;
    }
    holdPauseActivatedRef.current = false;
    setIsPaused(true);
    setViewsOpen(true);
    const viewerIds = Array.isArray(currentStory?.viewedBy)
      ? currentStory.viewedBy.filter((id) => id && id !== currentGroup?.ownerId)
      : [];
    setViewsLoading(true);
    try {
      const users = await getUsersByIds(viewerIds);
      setViewers(users);
    } finally {
      setViewsLoading(false);
    }
  };

  const publishedAtLabel = (() => {
    const raw = currentStory.createdAt;
    let date = null;
    if (raw?.toDate) date = raw.toDate();
    else if (raw instanceof Date) date = raw;
    else if (typeof raw?.seconds === "number") date = new Date(raw.seconds * 1000);
    else if (typeof raw === "string" || typeof raw === "number") date = new Date(raw);
    if (!date || Number.isNaN(date.getTime())) return "";
    const diffMs = Date.now() - date.getTime();
    const diffHours = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60)));
    if (diffHours < 1) return t("Just now");
    if (diffHours < 24) return language === "it" ? `${diffHours} h fa` : `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    return language === "it" ? `${diffDays} g fa` : `${diffDays}d ago`;
  })();

  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-[120] bg-black flex items-center justify-center"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        <motion.div
          className="cv-story relative w-screen h-screen overflow-hidden bg-black"
          drag
          dragConstraints={{ top: 0, bottom: 900, left: 0, right: 0 }}
          dragElastic={0.02}
          onPointerDown={(event) => {
            if (!event.target.closest("[data-no-story-pause='true']")) {
              storyShellPressRef.current = { x: event.clientX, y: event.clientY };
              storyDragCloseTriggeredRef.current = false;
            }
            handlePressStart(event);
          }}
          onPointerUp={(event) => {
            const start = storyShellPressRef.current;
            storyShellPressRef.current = null;
            const dy = start ? event.clientY - start.y : 0;
            const dx = start ? event.clientX - start.x : 0;
            handlePressEnd();
            if (!storyDragCloseTriggeredRef.current && dy > 86 && Math.abs(dy) > Math.abs(dx) * 0.8) {
              storyDragCloseTriggeredRef.current = true;
              suppressTapUntilRef.current = Date.now() + 320;
              onClose?.();
            }
          }}
          onPointerCancel={() => {
            storyShellPressRef.current = null;
            storyDragCloseTriggeredRef.current = false;
            handlePressEnd();
          }}
          onDrag={(_, info) => {
            if (storyDragCloseTriggeredRef.current) return;
            if (info.offset.y > 92 && Math.abs(info.offset.y) > Math.abs(info.offset.x) * 0.75) {
              storyDragCloseTriggeredRef.current = true;
              suppressTapUntilRef.current = Date.now() + 320;
              onClose?.();
            }
          }}
          onDragEnd={(_, info) => {
            setIsPaused(false);
            if (storyDragCloseTriggeredRef.current) return;
            if (Math.abs(info.offset.x) > Math.abs(info.offset.y) && Math.abs(info.offset.x) > 70) {
              if (info.offset.x < 0) goNextGroup();
              else goPrevGroup();
              return;
            }
            if (info.offset.y > 86 || info.velocity.y > 520) {
              storyDragCloseTriggeredRef.current = true;
              suppressTapUntilRef.current = Date.now() + 320;
              onClose?.();
            }
          }}
          style={{ perspective: 1100, transformStyle: "preserve-3d", touchAction: "pan-y pan-x" }}
        >
          <AnimatePresence initial={false} custom={groupTurnDirection}>
            <motion.div
              key={`${currentGroup?.ownerId || "group"}-${currentStory?.id || "story"}`}
              className="absolute inset-0 origin-center"
              custom={groupTurnDirection}
              variants={storyFaceVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={groupTurnDirection ? { duration: 0.42, ease: [0.2, 0.82, 0.22, 1] } : { duration: 0.16, ease: "easeOut" }}
              style={{
                backfaceVisibility: "hidden",
                transformStyle: "preserve-3d",
                transformPerspective: 1100,
              }}
            >
              {isDishVideo(currentStory) ? (
                <video
                  ref={videoRef}
                  src={getDishImageUrl(currentStory)}
                  className="w-full h-full object-cover"
                  autoPlay
                  muted={false}
                  playsInline
                  preload="auto"
                  controls={false}
                  disablePictureInPicture
                />
              ) : (
                <img
                  src={getDishImageUrl(currentStory)}
                  alt={currentStory.name || "Story"}
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    e.currentTarget.src = DEFAULT_DISH_IMAGE;
                  }}
                />
              )}
              <div className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-black/60 via-black/25 to-transparent" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[58%] bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

          <div
            className="absolute left-3 right-3 z-40 flex gap-[3px]"
            style={{ top: "calc(var(--app-top-nav-offset) + 0.25rem)" }}
          >
            {currentStories.map((story, idx) => (
              <div key={story.id || idx} className="no-accent-border h-[2.5px] flex-1 overflow-hidden rounded-full" style={{ background: "rgba(255,255,255,0.3)" }}>
                {idx < storyIndex ? (
                  <div className="no-accent-border h-full w-full rounded-full" style={{ background: "#fff" }} />
                ) : idx === storyIndex ? (
                  <div className="no-accent-border h-full rounded-full" style={{ width: progressWidth, background: "#fff" }} />
                ) : null}
              </div>
            ))}
          </div>

          <div
            className="absolute left-3 right-2 z-40 flex items-center justify-between text-white"
            style={{ top: "calc(var(--app-top-nav-offset) + 0.95rem)" }}
          >
            <button
              type="button"
              data-no-story-pause="true"
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                if (!currentGroup?.ownerId) return;
                onClose?.();
                router.push(currentUser?.uid && currentUser.uid === currentGroup.ownerId ? "/profile" : `/profile/${currentGroup.ownerId}`);
              }}
              className="flex min-w-0 items-center gap-2.5 text-left"
            >
              <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-white/20 text-sm font-semibold flex items-center justify-center" style={{ boxShadow: "0 0 0 1.5px rgba(255,255,255,0.85)" }}>
                {currentGroup?.ownerPhotoURL ? (
                  <img src={currentGroup.ownerPhotoURL} alt={currentGroup.ownerName || "User"} className="w-full h-full object-cover" />
                ) : (
                  (currentGroup?.ownerName?.[0] || "U").toUpperCase()
                )}
              </div>
              <div className="flex min-w-0 items-baseline gap-2 [text-shadow:0_1px_6px_rgba(0,0,0,0.55)]">
                <span className="truncate text-[15px] font-semibold">{currentGroup?.ownerName || "User"}</span>
                {publishedAtLabel ? <span className="shrink-0 text-[13px] font-medium text-white/65">{publishedAtLabel}</span> : null}
              </div>
            </button>
            <div className="flex shrink-0 items-center gap-1">
              {canDelete ? (
                <button
                  type="button"
                  data-no-story-pause="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={openViews}
                  className="relative z-50 inline-flex h-10 items-center gap-1.5 px-2 text-white [filter:drop-shadow(0_1px_4px_rgba(0,0,0,0.6))]"
                  style={{ background: "transparent", border: 0, boxShadow: "none" }}
                  aria-label="Open story views"
                >
                  <Eye size={18} strokeWidth={2.2} />
                  <span className="text-[13px] font-semibold">{Math.max((currentStory?.viewedBy || []).length - 1, 0)}</span>
                </button>
              ) : null}
              {canDelete ? (
                <button
                  type="button"
                  data-no-story-pause="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    handleDelete();
                  }}
                  className="relative z-50 flex h-10 w-10 items-center justify-center text-white [filter:drop-shadow(0_1px_4px_rgba(0,0,0,0.6))]"
                  style={{ background: "transparent", border: 0, boxShadow: "none" }}
                  aria-label="Delete story"
                >
                  <Trash2 size={18} strokeWidth={2.2} />
                </button>
              ) : null}
              <button
                type="button"
                data-no-story-pause="true"
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onClose?.();
                }}
                className="relative z-50 flex h-10 w-10 items-center justify-center text-white [filter:drop-shadow(0_1px_4px_rgba(0,0,0,0.6))]"
                  style={{ background: "transparent", border: 0, boxShadow: "none" }}
                aria-label="Exit story"
              >
                <X size={24} strokeWidth={2.2} />
              </button>
            </div>
          </div>

          {storyMealTagLabel || currentStory.taggedUserName ? (
            <div
              className="absolute left-3 right-14 z-40 flex flex-wrap items-center gap-1.5 text-white"
              style={{ top: "calc(var(--app-top-nav-offset) + 3.55rem)", paddingLeft: "2.875rem" }}
            >
              {storyMealTagLabel ? (
                <span
                  className="inline-flex rounded-full border px-3 py-[3px] text-[13px] font-semibold"
                  style={{
                    backgroundColor: storyMealTagOption?.bg || "#102818",
                    borderColor: `${storyMealTagOption?.color || "#22C55E"}BF`,
                    color: storyMealTagOption?.text || "#BBF7D0",
                  }}
                >
                  {storyMealTagLabel}
                </span>
              ) : null}
              {currentStory.taggedUserName ? (
                <button
                  type="button"
                  data-no-story-pause="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    if (!currentStory.taggedUserId) return;
                    onClose?.();
                    router.push(currentUser?.uid && currentUser.uid === currentStory.taggedUserId ? "/profile" : `/profile/${currentStory.taggedUserId}`);
                  }}
                  className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white/90"
                  style={{ border: "1px solid rgba(255,255,255,0.24)", background: "rgba(0,0,0,0.42)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)" }}
                >
                  @{String(currentStory.taggedUserName).replace(/^@+/, "")}
                </button>
              ) : null}
            </div>
          ) : null}

          <div
            className="absolute left-0 z-10 w-1/3"
            style={{ top: "calc(var(--app-top-nav-offset) + 5.5rem)", bottom: "calc(env(safe-area-inset-bottom) + 13rem)" }}
          >
            <button
              type="button"
              className="w-full h-full"
              onPointerDown={(event) => handleTapZonePointerDown(event)}
              onPointerUp={(event) => handleTapZonePointerUp(event, -1)}
              onPointerCancel={handleTapZonePointerCancel}
              aria-label="Previous story"
            />
          </div>
          <div
            className="absolute right-0 z-10 w-2/3"
            style={{ top: "calc(var(--app-top-nav-offset) + 5.5rem)", bottom: "calc(env(safe-area-inset-bottom) + 13rem)" }}
          >
            <button
              type="button"
              className="w-full h-full"
              onPointerDown={(event) => handleTapZonePointerDown(event)}
              onPointerUp={(event) => handleTapZonePointerUp(event, 1)}
              onPointerCancel={handleTapZonePointerCancel}
              aria-label="Next story"
            />
          </div>

          <div className="absolute left-0 right-0 z-40 px-4 text-white" style={{ bottom: "calc(env(safe-area-inset-bottom) + 18px)" }}>
            {resolvedRestaurant?.name ? (
              <button
                type="button"
                data-no-story-pause="true"
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  if (!resolvedRestaurant?.placeId) return;
                  onClose?.();
                  router.push(`/map?placeId=${encodeURIComponent(resolvedRestaurant.placeId)}`);
                }}
                className="mb-2.5 inline-flex h-[34px] max-w-full items-center gap-2 rounded-full pl-1 pr-3 text-white"
                style={{ background: "rgba(15,15,17,0.55)", border: "1px solid rgba(255,255,255,0.18)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" }}
              >
                <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full" style={{ background: "#e64646", boxShadow: "0 2px 8px rgba(230,70,70,0.45)" }}>
                  <MapPin size={14} strokeWidth={2.6} className="text-white" />
                </span>
                <span className="truncate text-[14px] font-bold tracking-[-0.01em]">{resolvedRestaurant.name}</span>
                <ChevronRight size={15} strokeWidth={2.6} className="shrink-0 text-white/60" />
              </button>
            ) : null}
            <div className="cv-story-title line-clamp-3 text-[1.875rem] font-extrabold leading-[1.06] tracking-[-0.025em] [text-shadow:0_2px_14px_rgba(0,0,0,0.45)]">
              {resolvedStoryName}
            </div>
            {currentStory.description ? (
              <p className="mt-1.5 line-clamp-2 text-[14px] leading-snug text-white/80">
                {currentStory.description}
              </p>
            ) : null}
            {previewComment ? (
              <button
                type="button"
                data-no-story-pause="true"
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onClick={openComments}
                className="mt-2.5 flex max-w-full items-center gap-2 text-left"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/20 text-[9px] font-bold">
                  {previewComment.userPhotoURL ? (
                    <img src={previewComment.userPhotoURL} alt={previewComment.userName || "User"} className="h-full w-full object-cover" />
                  ) : (
                    (previewComment.userName?.[0] || "U").toUpperCase()
                  )}
                </span>
                <span className="min-w-0 truncate text-[13px] text-white/85">
                  <span className="font-semibold text-white">{previewComment.userName || "User"}</span>{" "}
                  {previewComment.text}
                </span>
              </button>
            ) : null}
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                data-no-story-pause="true"
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onClick={openComments}
                className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full px-4 text-left text-[14px] text-white/70"
                style={{ border: "1px solid rgba(255,255,255,0.32)", background: "rgba(0,0,0,0.22)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" }}
              >
                <MessageCircle size={17} strokeWidth={2.2} className="shrink-0 text-white/80" />
                <span className="truncate">{previewComment ? (language === "it" ? "Aggiungi un commento" : "Add a comment") : t("Be the first to comment")}</span>
              </button>
              <button
                type="button"
                data-no-story-pause="true"
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  openDish();
                }}
                className="flex h-11 shrink-0 items-center gap-1.5 rounded-full pl-3 pr-3.5 text-[14px] font-semibold text-white"
                style={{ border: "1px solid rgba(255,255,255,0.32)", background: "rgba(0,0,0,0.22)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" }}
              >
                <Utensils size={17} strokeWidth={2.3} />
                {language === "it" ? "Piatto" : "Dish"}
              </button>
            </div>
          </div>
            </motion.div>
          </AnimatePresence>
        </motion.div>
      </motion.div>
      <CommentsModal
        open={commentsOpen}
        onClose={() => setCommentsOpen(false)}
        title="Story comments"
        comments={comments}
        loading={commentsLoading}
        onDelete={handleDeleteComment}
        newComment={newComment}
        setNewComment={setNewComment}
        disabled={commentSubmitting}
        onSubmit={submitComment}
        currentUser={currentUser}
        replyTo={replyTo}
        setReplyTo={setReplyTo}
      />
      <StoryViewsModal
        open={viewsOpen}
        onClose={() => {
          setViewsOpen(false);
          setIsPaused(false);
        }}
        viewers={viewers}
        loading={viewsLoading}
      />
    </AnimatePresence>
  );
}

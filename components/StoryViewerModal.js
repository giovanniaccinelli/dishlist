"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Eye, Trash2, X } from "lucide-react";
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
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-black/30" />

          <div
            className="absolute left-4 right-4 z-40 flex gap-1"
            style={{ top: "calc(var(--app-top-nav-offset) + 0.2rem)" }}
          >
            {currentStories.map((story, idx) => (
              <div key={story.id || idx} className="story-progress-track no-accent-border h-1 flex-1 rounded-full overflow-hidden">
                {idx < storyIndex ? (
                  <div className="story-progress-fill no-accent-border h-full w-full rounded-full" />
                ) : idx === storyIndex ? (
                  <div className="story-progress-fill no-accent-border h-full rounded-full" style={{ width: progressWidth }} />
                ) : (
                  <div className="no-accent-border h-full w-0 rounded-full bg-transparent" />
                )}
              </div>
            ))}
          </div>

          <div
            className="absolute left-4 right-4 z-40 flex items-center justify-between text-white"
            style={{ top: "calc(var(--app-top-nav-offset) + 1.1rem)" }}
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
              className="flex min-w-0 items-center gap-3 text-left"
            >
              <div className="w-10 h-10 rounded-full overflow-hidden bg-white/20 flex items-center justify-center font-semibold">
                {currentGroup?.ownerPhotoURL ? (
                  <img src={currentGroup.ownerPhotoURL} alt={currentGroup.ownerName || "User"} className="w-full h-full object-cover" />
                ) : (
                  (currentGroup?.ownerName?.[0] || "U").toUpperCase()
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{currentGroup?.ownerName || "User"}</div>
                <div className="text-xs text-white/70 truncate">
                  {storyMealTagLabel ? (
                    <span
                      className="inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold normal-case tracking-0"
                      style={{
                        backgroundColor: storyMealTagOption?.bg || "#102818",
                        borderColor: `${storyMealTagOption?.color || "#22C55E"}BF`,
                        color: storyMealTagOption?.text || "#BBF7D0",
                      }}
                    >
                      {storyMealTagLabel}
                    </span>
                  ) : (
                    publishedAtLabel || (groups.length > 1 ? `${groupIndex + 1}/${groups.length}` : t("Story"))
                  )}
                </div>
              </div>
            </button>
              <div className="flex items-center gap-2">
              {canDelete ? (
                <button
                  type="button"
                  data-no-story-pause="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={openViews}
                  className="relative z-50 inline-flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-3 text-white"
                  aria-label="Open story views"
                >
                  <Eye size={15} />
                  <span className="text-xs font-semibold">{Math.max((currentStory?.viewedBy || []).length - 1, 0)}</span>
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
                  className="relative z-50 w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center"
                  aria-label="Delete story"
                >
                  <Trash2 size={17} />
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
                className="relative z-50 w-10 h-10 rounded-full bg-white/10 flex items-center justify-center"
                aria-label="Close story"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <div
            className="absolute left-0 bottom-24 z-10 w-1/3"
            style={{ top: "calc(var(--app-top-nav-offset) + 5.5rem)" }}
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
            className="absolute right-0 bottom-24 z-10 w-1/3"
            style={{ top: "calc(var(--app-top-nav-offset) + 5.5rem)" }}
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

          <div className="absolute bottom-24 left-0 right-0 z-40 p-5 text-white">
            <h2 className="text-2xl font-bold leading-tight">
              {resolvedStoryName}
            </h2>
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
                className="mt-2 inline-flex items-center rounded-full border border-white/18 bg-white/10 px-3 py-1 text-xs font-semibold text-white/90 backdrop-blur-sm"
              >
                {resolvedRestaurant.name}
              </button>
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
                className="mt-2 inline-flex items-center rounded-full border border-white/20 bg-white/12 px-3 py-1 text-[11px] font-semibold text-white/92 backdrop-blur-sm"
              >
                @{String(currentStory.taggedUserName).replace(/^@+/, "")}
              </button>
            ) : null}
            {currentStory.description ? (
              <p className="mt-2 text-sm text-white/80 line-clamp-3">
                {currentStory.description}
              </p>
            ) : null}
            <div className="mt-2">
              {previewComment ? (
                <button
                  type="button"
                  data-no-story-pause="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={openComments}
                  className="flex items-center gap-1.5 text-left text-xs text-white/88 underline-offset-2 hover:underline"
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/18 text-[9px] font-bold text-white/88">
                    {previewComment.userPhotoURL ? (
                      <img
                        src={previewComment.userPhotoURL}
                        alt={previewComment.userName || "User"}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      (previewComment.userName?.[0] || "U").toUpperCase()
                    )}
                  </span>
                  <span className="min-w-0 truncate text-[11px] text-white/88">
                    <span className="font-semibold text-white/88">{previewComment.userName || "User"}:</span>{" "}
                    {previewComment.text}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  data-no-story-pause="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={openComments}
                  className="text-left text-xs text-white/72"
                >
                  {t("Be the first to comment")}
                </button>
              )}
            </div>
            <div className="mt-4 flex justify-end">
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
                className="rounded-full bg-white/14 px-4 py-2 text-sm font-semibold text-white backdrop-blur-md border border-white/15"
              >
                {t("More")}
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

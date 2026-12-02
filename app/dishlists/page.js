"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "../lib/auth";
import BottomNav from "../../components/BottomNav";
import {
  FullScreenLoading,
  PeopleGridLoading,
  PeopleInlineLoading,
} from "../../components/AppLoadingState";
import StoryViewerModal from "../../components/StoryViewerModal";
import {
  collection,
  getDocs,
  updateDoc,
  doc,
  arrayUnion,
  arrayRemove,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import { getDishImageUrl } from "../lib/dishImage";
import { hasDishMedia } from "../lib/dishContent";
import { deleteFollowActivity, getActiveStoriesForUser, getAllDishesFromFirestore, getAllDishlistsForUser, getAvatarTone, getStoryPushStatsForUser, getUsersByContactHashes, markStoryViewed, normalizeProfilePhotoURL, recordFollowActivity } from "../lib/firebaseHelpers";
import { useUnreadDirects } from "../lib/useUnreadDirects";
import { CalendarDays, ChevronDown, ContactRound, Plus, Search, Send, UserCheck, UserPlus } from "lucide-react";
import { useLanguage } from "../../components/LanguageProvider";
import { useClaudeUIEnabled } from "../lib/claudeUI";
import { CV_GREEN, CV_RING, CircleButton, Divider, GroupedList, SectionHeader, cvTokens } from "../../components/claude/kit";
import { getGlobalTagShares, resolveRepresentativeTags } from "../lib/profileTags";
import { getSessionPageCache, setSessionPageCache } from "../lib/sessionPageCache";
import { getDarkTagChipClass, getTagChipClass } from "../lib/tags";
import { getNativeContactHashes } from "../lib/contactSync";

const PEOPLE_CACHE_KEY = "people:main";

function StoryStatIcon({ size = 10, className = "" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 24" fill="none" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="4.05" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="6.8" stroke="currentColor" strokeWidth="1.8" opacity="0.88" />
      <path d="M1.35 3.55V8.7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M0.2 3.55V6.2" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
      <path d="M2.5 3.55V6.2" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
      <path d="M1.35 8.7V19" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M23.6 3.55C20.95 4.92 19.65 7.02 19.65 9.68V12.08" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M23.6 3.55V19" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

const INITIAL_USERS_LIMIT = 10;

const getProfileDishCount = (user) => Number(user.profileDishCount ?? 0);
const getPeopleOrder = (user) => Number.isFinite(user?._peopleOrder) ? user._peopleOrder : null;

const sortUsersByProfileDishes = (usersList) =>
  usersList.slice().sort((a, b) => {
    const aOrder = getPeopleOrder(a);
    const bOrder = getPeopleOrder(b);
    if (aOrder !== null && bOrder !== null && aOrder !== bOrder) return aOrder - bOrder;

    const profileDishDelta = getProfileDishCount(b) - getProfileDishCount(a);
    if (profileDishDelta !== 0) return profileDishDelta;

    const storyDelta = (b.activeStories || []).length - (a.activeStories || []).length;
    if (storyDelta !== 0) return storyDelta;

    return (a.displayName || "").localeCompare(b.displayName || "");
  });

const shufflePeopleOrder = (usersList = []) =>
  usersList
    .map((item) => ({
      ...item,
      _peopleOrder: Math.random(),
    }))
    .sort((a, b) => getPeopleOrder(a) - getPeopleOrder(b));

const applyPeopleOrder = (usersList = [], orderById = new Map()) =>
  usersList
    .map((item) => ({
      ...item,
      _peopleOrder: orderById.get(item.id) ?? Math.random(),
    }))
    .sort((a, b) => getPeopleOrder(a) - getPeopleOrder(b));

const shuffleCachedPeopleForOpen = (cached) => {
  if (!cached) return null;
  const users = shufflePeopleOrder(cached.users || []);
  const orderById = new Map(users.map((item) => [item.id, getPeopleOrder(item)]));
  const allUsersPool = Array.isArray(cached.allUsersPool)
    ? applyPeopleOrder(cached.allUsersPool, orderById)
    : cached.allUsersPool;
  return {
    ...cached,
    users,
    allUsersPool,
  };
};

const mergeStoryStateByUser = (incomingList = [], existingList = []) => {
  const existingById = new Map((existingList || []).map((item) => [item.id, item]));
  return incomingList.map((item) => {
    const existing = existingById.get(item.id);
    const incomingStories = Array.isArray(item.activeStories) ? item.activeStories : [];
    const existingStories = Array.isArray(existing?.activeStories) ? existing.activeStories : [];
    return {
      ...item,
      _peopleOrder: Number.isFinite(existing?._peopleOrder) ? existing._peopleOrder : item._peopleOrder,
      activeStories: incomingStories.length ? incomingStories : existingStories,
      hasActiveStory: Boolean(item.hasActiveStory || existing?.hasActiveStory || incomingStories.length || existingStories.length),
    };
  });
};

export default function Dishlists() {
  const claudeUI = useClaudeUIEnabled();
  const { user, loading } = useAuth();
  const { t, darkMode } = useLanguage();
  const { hasUnread: hasUnreadDirects } = useUnreadDirects(user?.uid);
  const router = useRouter();
  const searchInputRef = useRef(null);
  const cachedPeople = useMemo(() => shuffleCachedPeopleForOpen(getSessionPageCache(PEOPLE_CACHE_KEY)?.value), []);
  const [users, setUsers] = useState(() => cachedPeople?.users || []);
  const [allUsersPool, setAllUsersPool] = useState(() => cachedPeople?.allUsersPool || null);
  const [search, setSearch] = useState("");
  const [loadingUsers, setLoadingUsers] = useState(() => !cachedPeople);
  const [searchLoading, setSearchLoading] = useState(false);
  const [loadingMoreUsers, setLoadingMoreUsers] = useState(false);
  const [hasMoreUsers, setHasMoreUsers] = useState(() => cachedPeople?.hasMoreUsers ?? true);
  const [visibleUsersLimit, setVisibleUsersLimit] = useState(() => cachedPeople?.visibleUsersLimit || INITIAL_USERS_LIMIT);
  const [storyGroups, setStoryGroups] = useState([]);
  const [storiesOpen, setStoriesOpen] = useState(false);
  const [storyGroupIndex, setStoryGroupIndex] = useState(0);
  const [storyActionOpen, setStoryActionOpen] = useState(false);
  const [contactSyncing, setContactSyncing] = useState(false);
  const [contactSyncMessage, setContactSyncMessage] = useState("");
  const [contactMatchedIds, setContactMatchedIds] = useState([]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("search") !== "1") return;
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(timer);
  }, []);

  const attachPreviewData = (usersList, allDishes, storyStatsByUser = new Map()) => {
    const dishById = new Map(allDishes.map((dish) => [dish.id, dish]));
    const uploadedByOwner = new Map();

    allDishes.forEach((dish) => {
      if (!dish?.owner) return;
      const current = uploadedByOwner.get(dish.owner) || [];
      current.push(dish);
      uploadedByOwner.set(dish.owner, current);
    });

    return usersList.map((u) => {
      const savedDishIds = Array.isArray(u.savedDishes) ? u.savedDishes : [];
      const toTryDishIds = Array.isArray(u.toTryDishes) ? u.toTryDishes : [];
      const uploadedDishes = uploadedByOwner.get(u.id) || [];
      const allProfileDishes = Array.from(
        new Map(
          [...savedDishIds, ...toTryDishIds]
            .map((dishId) => dishById.get(dishId))
            .concat(uploadedDishes)
            .filter((dish) => dish?.id)
            .map((dish) => [dish.id, dish])
        ).values()
      );
      const storyStats = storyStatsByUser.get(u.id) || {};
      const previewDishes = [];
      const seenDishIds = new Set();

      const pushPreviewDish = (dishData) => {
        const dishId = String(dishData?.id || "");
        if (!dishId || seenDishIds.has(dishId) || previewDishes.length >= 4) return;
        const hasMedia = hasDishMedia(dishData);
        seenDishIds.add(dishId);
        previewDishes.push({
          id: dishId,
          name: dishData?.name || "",
          imageUrl: hasMedia ? getDishImageUrl(dishData, "thumb") : "",
          hasMedia,
          dishMode: String(dishData?.dishMode || "").toLowerCase(),
          rating: Number(dishData?.rating || 0),
        });
      };

      Object.entries(storyStats)
        .sort(([, a], [, b]) => Number(b?.count || 0) - Number(a?.count || 0))
        .forEach(([dishId]) => pushPreviewDish(dishById.get(dishId)));

      [...savedDishIds, ...toTryDishIds].forEach((dishId) => pushPreviewDish(dishById.get(dishId)));
      uploadedDishes.forEach((dish) => pushPreviewDish(dish));

      return {
        ...u,
        previewDishes,
        previewImages: previewDishes.map((dish) => dish.imageUrl),
        representativeTags: resolveRepresentativeTags(u.representativeTags, allProfileDishes),
        representativeTagsOverride: u.representativeTags,
        activeStories: [],
        hasActiveStory: Boolean(u.hasActiveStory),
        profileDishCount: savedDishIds.length + toTryDishIds.length + uploadedDishes.length,
      };
    });
  };

  const enrichUsersWithStories = async (usersList) => {
    const storyUsers = usersList.filter((userItem) => userItem.hasActiveStory);
    if (!storyUsers.length) return usersList;

    const storyEntries = await Promise.all(
      storyUsers.map(async (userItem) => [
        userItem.id,
        await getActiveStoriesForUser(userItem.id),
      ])
    );

    const storiesByUserId = new Map(storyEntries);
    return usersList.map((userItem) => ({
      ...userItem,
      activeStories: storiesByUserId.get(userItem.id) || [],
    }));
  };

  const refineUsersWithCurrentAllDishes = async (usersList, storyStatsByUser = new Map()) => {
    const refinedEntries = await Promise.all(
      usersList.map(async (userItem) => {
        try {
          const dishlists = await getAllDishlistsForUser(userItem.id);
          const allDishesDishlist = dishlists.find((dishlist) => dishlist.id === "all_dishes");
          const storyStats = storyStatsByUser.get(userItem.id) || {};
          const previewDishes = [...(allDishesDishlist?.dishes || [])]
            .sort(
              (a, b) =>
                Number(storyStats[b.id]?.count || 0) - Number(storyStats[a.id]?.count || 0) ||
                Number(b?.saves || 0) - Number(a?.saves || 0)
            )
            .slice(0, 4)
            .map((dish) => ({
              id: dish.id,
              name: dish?.name || "",
              imageUrl: hasDishMedia(dish) ? getDishImageUrl(dish, "thumb") : "",
              hasMedia: hasDishMedia(dish),
              dishMode: String(dish?.dishMode || "").toLowerCase(),
              rating: Number(dish?.rating || 0),
            }))
            .filter((dish) => dish.id);

          return {
            ...userItem,
            previewDishes,
            previewImages: previewDishes.map((dish) => dish.imageUrl),
            tagSourceDishes: allDishesDishlist?.dishes || [],
            representativeTags: resolveRepresentativeTags(userItem.representativeTagsOverride, allDishesDishlist?.dishes || []),
            profileDishCount: Number(allDishesDishlist?.count || allDishesDishlist?.dishes?.length || 0),
            activeStories: userItem.activeStories || [],
            hasActiveStory: userItem.hasActiveStory,
          };
        } catch (error) {
          console.warn("Failed to refine current all-dishes preview:", userItem.id, error);
          return userItem;
        }
      })
    );

    // Second pass: now that every user's dishes are loaded, pick tags that are
    // distinctive for each person instead of the ones everybody has.
    const globalTagShares = getGlobalTagShares(refinedEntries.map((entry) => entry.tagSourceDishes || []));
    const withDistinctiveTags = refinedEntries.map(({ tagSourceDishes, ...entry }) =>
      tagSourceDishes
        ? {
            ...entry,
            representativeTags: resolveRepresentativeTags(entry.representativeTagsOverride, tagSourceDishes, undefined, globalTagShares),
          }
        : entry
    );

    return sortUsersByProfileDishes(withDistinctiveTags);
  };

  const fetchUsers = async () => {
    const cached = shuffleCachedPeopleForOpen(getSessionPageCache(PEOPLE_CACHE_KEY)?.value);
    if (cached) {
      setUsers(cached.users || []);
      setAllUsersPool(cached.allUsersPool || cached.users || []);
      setVisibleUsersLimit(cached.visibleUsersLimit || INITIAL_USERS_LIMIT);
      setHasMoreUsers(cached.hasMoreUsers ?? true);
      setLoadingUsers(false);
      return;
    }

    setLoadingUsers(true);
    try {
      const [snapshot, allDishes] = await Promise.all([
        getDocs(collection(db, "users")),
        getAllDishesFromFirestore(),
      ]);
      const usersList = snapshot.docs.map((docSnap) => ({
        ...docSnap.data(),
        photoURL: normalizeProfilePhotoURL(docSnap.data()?.photoURL || ""),
        id: docSnap.id,
      }));
      const fastPreviewUsers = attachPreviewData(usersList, allDishes);
      const fastSortedUsers = shufflePeopleOrder(fastPreviewUsers);
      setUsers(fastSortedUsers);
      setAllUsersPool(fastSortedUsers);
      setVisibleUsersLimit(INITIAL_USERS_LIMIT);
      setHasMoreUsers(fastSortedUsers.length > INITIAL_USERS_LIMIT);

      void Promise.all(
        usersList.map(async (userItem) => [userItem.id, await getStoryPushStatsForUser(userItem.id)])
      ).then(async (storyStatsEntries) => {
        const storyStatsByUser = new Map(storyStatsEntries);
        const withStoryPreview = attachPreviewData(usersList, allDishes, storyStatsByUser);
        const refinedUsers = await refineUsersWithCurrentAllDishes(withStoryPreview, storyStatsByUser);
        setUsers((prev) => sortUsersByProfileDishes(mergeStoryStateByUser(refinedUsers, prev)));
        setAllUsersPool((prev) => sortUsersByProfileDishes(mergeStoryStateByUser(refinedUsers, prev || [])));
      });

      void enrichUsersWithStories(fastSortedUsers).then((usersWithStories) => {
        const storiesById = new Map(usersWithStories.map((userItem) => [userItem.id, userItem.activeStories || []]));
        setUsers((prev) =>
          sortUsersByProfileDishes(
            prev.map((userItem) => ({
              ...userItem,
              activeStories: storiesById.get(userItem.id) || userItem.activeStories || [],
            }))
          )
        );
        setAllUsersPool((prev) =>
          sortUsersByProfileDishes(
            (prev || []).map((userItem) => ({
              ...userItem,
              activeStories: storiesById.get(userItem.id) || userItem.activeStories || [],
            }))
          )
        );
      });
    } finally {
      setLoadingUsers(false);
    }
  };

  const fetchAllUsersForSearch = async () => {
    if (allUsersPool) return;
    setSearchLoading(true);
    try {
      await fetchUsers();
    } finally {
      setSearchLoading(false);
    }
  };

  const loadMoreUsers = async () => {
    if (loadingMoreUsers || loadingUsers || search.trim()) return;
    setLoadingMoreUsers(true);
    window.setTimeout(() => {
      setVisibleUsersLimit((prev) => prev + INITIAL_USERS_LIMIT);
      setLoadingMoreUsers(false);
    }, 180);
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  useEffect(() => {
    if (loadingUsers || (!users.length && !allUsersPool?.length)) return;
    setSessionPageCache(PEOPLE_CACHE_KEY, {
      users,
      allUsersPool,
      visibleUsersLimit,
      hasMoreUsers,
    });
  }, [allUsersPool, hasMoreUsers, loadingUsers, users, visibleUsersLimit]);

  useEffect(() => {
    if (!search.trim()) return;
    fetchAllUsersForSearch();
  }, [search]);

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    const source = term ? allUsersPool || [] : allUsersPool || users;
    const matchedSet = new Set(contactMatchedIds);
    const filtered = term
      ? source.filter((u) => u.displayName?.toLowerCase().includes(term))
      : source;
    return sortUsersByProfileDishes(filtered).sort((a, b) => {
      const aMatched = matchedSet.has(a.id) || a._contactMatch ? 1 : 0;
      const bMatched = matchedSet.has(b.id) || b._contactMatch ? 1 : 0;
      if (aMatched !== bMatched) return bMatched - aMatched;
      return 0;
    });
  }, [users, allUsersPool, contactMatchedIds, search]);

  const syncContacts = async () => {
    if (!user?.uid || contactSyncing) return;
    setContactSyncing(true);
    setContactSyncMessage("");
    try {
      const hashes = await getNativeContactHashes();
      if (!hashes.length) {
        setContactSyncMessage("No contacts found.");
        return;
      }
      const matches = await getUsersByContactHashes(hashes, user.uid);
      const matchedIds = matches.map((match) => match.id).filter(Boolean);
      setContactMatchedIds(matchedIds);
      if (matches.length) {
        const mergeMatches = (list = []) => {
          const byId = new Map((Array.isArray(list) ? list : []).map((item) => [item.id, item]));
          matches.forEach((match) => {
            byId.set(match.id, { ...(byId.get(match.id) || {}), ...match, _contactMatch: true });
          });
          return Array.from(byId.values());
        };
        setUsers((prev) => mergeMatches(prev));
        setAllUsersPool((prev) => mergeMatches(prev || users));
      }
      setContactSyncMessage(matches.length ? `${matches.length} from contacts` : "No DishList contacts yet.");
    } catch (error) {
      setContactSyncMessage(error?.message || "Contact sync failed.");
    } finally {
      setContactSyncing(false);
    }
  };

  const visibleUsers = useMemo(() => {
    if (search.trim()) return filteredUsers;
    return filteredUsers.slice(0, visibleUsersLimit);
  }, [filteredUsers, search, visibleUsersLimit]);

  useEffect(() => {
    if (search.trim()) {
      setHasMoreUsers(false);
      return;
    }
    setHasMoreUsers(visibleUsersLimit < filteredUsers.length);
  }, [filteredUsers.length, search, visibleUsersLimit]);

  const visibleStoryGroups = useMemo(() => {
    const source = search.trim() ? filteredUsers : (allUsersPool || users);
    return (source || [])
      .filter((u) => (u.activeStories || []).length > 0)
      .sort((a, b) => {
        const aViewed = user?.uid ? (a.activeStories || []).every((story) => (story.viewedBy || []).includes(user.uid)) : false;
        const bViewed = user?.uid ? (b.activeStories || []).every((story) => (story.viewedBy || []).includes(user.uid)) : false;
        if (aViewed !== bViewed) return aViewed ? 1 : -1;
        return (a.displayName || "").localeCompare(b.displayName || "");
      })
      .map((u) => ({
        ownerId: u.id,
        ownerName: u.displayName || "User",
        ownerPhotoURL: normalizeProfilePhotoURL(u.photoURL || ""),
        stories: u.activeStories || [],
      }));
  }, [allUsersPool, filteredUsers, search, user?.uid, users]);

  const handleFollow = async (userId, alreadyFollowing) => {
    if (!user) return alert("Log in first");
    const targetRef = doc(db, "users", userId);
    const currentRef = doc(db, "users", user.uid);
    const followingSinceField = `followingSince.${userId}`;
    const followerSinceField = `followersSince.${user.uid}`;
    await updateDoc(targetRef, {
      followers: alreadyFollowing ? arrayRemove(user.uid) : arrayUnion(user.uid),
      [followerSinceField]: alreadyFollowing ? null : Date.now(),
    });
    await updateDoc(currentRef, {
      following: alreadyFollowing ? arrayRemove(userId) : arrayUnion(userId),
      [followingSinceField]: alreadyFollowing ? null : Date.now(),
    });
    if (alreadyFollowing) {
      await deleteFollowActivity(user.uid, userId);
    } else {
      await recordFollowActivity(user.uid, userId);
    }
    const updateList = (list) =>
      list.map((u) => {
        if (u.id !== userId) return u;
        const followers = Array.isArray(u.followers) ? u.followers : [];
        const nextFollowers = alreadyFollowing
          ? followers.filter((id) => id !== user.uid)
          : Array.from(new Set([...followers, user.uid]));
        return {
          ...u,
          followers: nextFollowers,
        };
      });
    setUsers((prev) => updateList(prev));
    setAllUsersPool((prev) => (Array.isArray(prev) ? updateList(prev) : prev));
  };

  const handleStoryViewed = async (story, group) => {
    if (!user?.uid || !group?.ownerId || !story?.id) return;
    await markStoryViewed(group.ownerId, story.id, user.uid);
    const patchList = (list) =>
      list.map((item) => {
        if (item.id !== group.ownerId) return item;
        return {
          ...item,
          activeStories: (item.activeStories || []).map((activeStory) =>
            activeStory.id === story.id
              ? {
                  ...activeStory,
                  viewedBy: Array.from(new Set([...(activeStory.viewedBy || []), user.uid])),
                }
              : activeStory
          ),
        };
      });
    setUsers((prev) => patchList(prev));
    setAllUsersPool((prev) => (Array.isArray(prev) ? patchList(prev) : prev));
  };

  if (loading) {
    return <FullScreenLoading title="Loading people" />;
  }

  return (
    <div className="bottom-nav-spacer h-[100dvh] overflow-y-auto overscroll-none bg-transparent px-4 pt-1 text-black relative">
      {claudeUI ? (() => {
        const tk = cvTokens(darkMode);
        const avatar = (photo, name, size, ring) => {
          const tone = getAvatarTone(name || "");
          return (
            <span style={{ width: size, height: size, borderRadius: 999, padding: ring ? 2.5 : 0, background: ring || "transparent", flex: "none", display: "block" }}>
              <span style={{ position: "relative", width: "100%", height: "100%", borderRadius: 999, border: ring ? `2.5px solid ${tk.bg}` : 0, boxSizing: "border-box", overflow: "hidden", display: "grid", placeItems: "center", background: tk.surface3, color: tone.text || tk.text, fontSize: size * 0.38, fontWeight: 800 }}>
                {photo ? <img src={photo} alt="" loading="lazy" decoding="async" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} /> : (name?.[0] || "U").toUpperCase()}
              </span>
            </span>
          );
        };
        return (
          <>
            <div className="app-top-nav -mx-4 px-4" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
              <h1 style={{ margin: 0, fontSize: 32, fontWeight: 800, letterSpacing: "-0.04em", color: tk.text }}>{t("People")}</h1>
              <CircleButton tk={tk} label="Open directs" href={user ? "/directs" : "/?auth=1"} as={Link} highlighted={hasUnreadDirects}>
                <Send size={19} />
              </CircleButton>
            </div>
            <label style={{ height: 48, borderRadius: 16, background: tk.surface, border: `1px solid ${tk.hairline}`, display: "flex", alignItems: "center", gap: 10, padding: "0 16px" }}>
              <Search size={18} color={tk.text3} />
              <input
                ref={searchInputRef}
                type="text"
                placeholder={t("Search users...")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="profile-search-input"
                style={{ flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent", color: tk.text, fontSize: 16, fontWeight: 500 }}
              />
            </label>

            {(visibleStoryGroups.length > 0 || user) ? (
              <div className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ display: "flex", gap: 14, overflowX: "auto", margin: "18px -16px 0 -16px", padding: "0 16px 2px 16px" }}>
                {user ? (
                  <button type="button" onClick={() => setStoryActionOpen(true)} className="no-accent-border" style={{ border: 0, background: "transparent", padding: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, width: 66, flex: "none" }}>
                    <span style={{ width: 62, height: 62, borderRadius: 999, border: `2px dashed ${CV_GREEN}99`, display: "grid", placeItems: "center", color: CV_GREEN }}>
                      <Plus size={24} strokeWidth={2.4} />
                    </span>
                    <span style={{ fontSize: 11.5, fontWeight: 600, color: tk.text2, maxWidth: 66, textAlign: "center", lineHeight: 1.15 }}>{t("What are you eating?")}</span>
                  </button>
                ) : null}
                {visibleStoryGroups.map((group, idx) => {
                  const viewedAll = user?.uid ? group.stories.every((story) => (story.viewedBy || []).includes(user.uid)) : false;
                  return (
                    <button
                      key={`story-${group.ownerId}`}
                      type="button"
                      onClick={() => {
                        setStoryGroups(visibleStoryGroups);
                        setStoryGroupIndex(idx);
                        setStoriesOpen(true);
                      }}
                      className="no-accent-border"
                      style={{ border: 0, background: "transparent", padding: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, width: 66, flex: "none" }}
                    >
                      {avatar(group.ownerPhotoURL, group.ownerName, 62, viewedAll ? tk.hairlineStrong : CV_RING)}
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: viewedAll ? tk.text3 : tk.text, maxWidth: 66, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{group.ownerName}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            {user ? (
              <div style={{ marginTop: 18, padding: 14, borderRadius: 20, background: "linear-gradient(150deg, #0d2f1d 0%, #0d1611 100%)", border: "1px solid rgba(43,211,107,0.3)", display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ width: 40, height: 40, borderRadius: 12, background: "rgba(43,211,107,0.2)", color: "#5be38f", display: "grid", placeItems: "center", flex: "none" }}>
                  <ContactRound size={20} strokeWidth={2.2} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 700, color: "#f5f5f7" }}>{t("Sync contacts")}</div>
                  {contactSyncMessage ? <div style={{ fontSize: 12.5, color: "rgba(200,255,220,0.65)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{contactSyncMessage}</div> : null}
                </div>
                <button type="button" onClick={syncContacts} disabled={contactSyncing} className="no-accent-border" style={{ height: 34, padding: "0 14px", borderRadius: 999, border: 0, background: CV_GREEN, color: "#04140a", fontSize: 13, fontWeight: 750, display: "flex", alignItems: "center", gap: 6, opacity: contactSyncing ? 0.6 : 1 }}>
                  {contactSyncing ? <span className="dishlist-action-spinner" /> : null}
                  {contactSyncing ? t("Syncing...") : t("Sync")}
                </button>
              </div>
            ) : null}

            <div style={{ marginTop: 22 }}>
              {loadingUsers ? (
                <PeopleGridLoading />
              ) : search.trim() && searchLoading ? (
                <PeopleGridLoading searching />
              ) : filteredUsers.length === 0 ? (
                <div style={{ padding: "40px 0", textAlign: "center", fontSize: 14, fontWeight: 600, color: tk.text3 }}>{t("No users found.")}</div>
              ) : (
                <>
                  {search.trim() ? <SectionHeader tk={tk} title={t("Results")} /> : null}
                  <GroupedList tk={tk}>
                    {visibleUsers.map((u, index) => {
                      const isMe = user?.uid === u.id;
                      const profileHref = isMe ? "/profile" : `/profile/${encodeURIComponent(u.id)}`;
                      const alreadyFollowing = u.followers?.includes(user?.uid);
                      const representativeTags = Array.isArray(u.representativeTags) ? u.representativeTags.slice(0, 3) : [];
                      const hasStories = (u.activeStories || []).length > 0;
                      const viewedAllStories = user?.uid && (u.activeStories || []).every((story) => (story.viewedBy || []).includes(user.uid));
                      return (
                        <div key={u.id}>
                          {index > 0 ? <Divider tk={tk} inset={76} /> : null}
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => router.push(profileHref)}
                            onKeyDown={(e) => {
                              if (e.key !== "Enter" && e.key !== " ") return;
                              e.preventDefault();
                              router.push(profileHref);
                            }}
                            style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", cursor: "pointer" }}
                          >
                            {avatar(u.photoURL, u.displayName, 50, hasStories ? (viewedAllStories ? tk.hairlineStrong : CV_RING) : null)}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 15, fontWeight: 700, color: tk.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.displayName || "User"}</div>
                              {representativeTags.length ? (
                                <div style={{ fontSize: 12.5, color: tk.text3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{representativeTags.map((tag) => t(tag)).join(" · ")}</div>
                              ) : null}
                            </div>
                            {!isMe ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  handleFollow(u.id, alreadyFollowing);
                                }}
                                className="no-accent-border"
                                style={alreadyFollowing
                                  ? { height: 34, padding: "0 14px", borderRadius: 999, border: `1px solid ${tk.hairlineStrong}`, background: "transparent", color: tk.text2, fontSize: 13, fontWeight: 650, flex: "none" }
                                  : { height: 34, padding: "0 16px", borderRadius: 999, border: 0, background: tk.invertBg, color: tk.invertText, fontSize: 13, fontWeight: 750, flex: "none" }}
                              >
                                {alreadyFollowing ? t("Following (button)") : t("Follow")}
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </GroupedList>
                  {!search.trim() && hasMoreUsers ? (
                    <div style={{ marginTop: 16, display: "flex", justifyContent: "center" }}>
                      {loadingMoreUsers ? (
                        <PeopleInlineLoading />
                      ) : (
                        <button type="button" onClick={loadMoreUsers} className="no-accent-border" style={{ height: 42, padding: "0 20px", borderRadius: 999, border: `1px solid ${tk.hairlineStrong}`, background: "transparent", color: tk.text, fontSize: 13.5, fontWeight: 650 }}>
                          {t("Load more")}
                        </button>
                      )}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </>
        );
      })() : (
        <>
      <div className="app-top-nav -mx-4 px-4 pb-1.5 mb-2 flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t("People")}</h1>
        <div className="flex items-center gap-2">
          <Link
            href={user ? "/directs" : "/?auth=1"}
            className="top-action-btn relative"
            aria-label="Open directs"
          >
            <Send size={18} />
            {hasUnreadDirects ? <span className="no-accent-border absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#E64646]" /> : null}
          </Link>
        </div>
      </div>
      <div className="relative mb-6">
        <input
          ref={searchInputRef}
          type="text"
          placeholder={t("Search users...")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-h-[2.75rem] w-full rounded-[0.95rem] border border-black/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.96)_0%,rgba(246,241,232,0.96)_100%)] py-2 pl-10 pr-3.5 text-[16px] text-black shadow-[0_10px_22px_rgba(0,0,0,0.055)] placeholder:text-black/38 focus:outline-none focus:ring-2 focus:ring-black/12"
        />
        <Search size={16} className="pointer-events-none absolute left-3.5 top-[1.375rem] -translate-y-1/2 text-black/40" />
        {user ? (
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={syncContacts}
              disabled={contactSyncing}
              className="no-accent-border inline-flex h-9 items-center gap-2 rounded-full bg-white/10 px-3 text-[12px] font-black text-white shadow-[0_8px_22px_rgba(0,0,0,0.20)] transition active:scale-[0.98] disabled:opacity-55"
            >
              {contactSyncing ? <span className="dishlist-action-spinner h-3.5 w-3.5" /> : <ContactRound size={14} strokeWidth={2.25} />}
              {contactSyncing ? t("Syncing...") : t("Sync contacts")}
            </button>
            {contactSyncMessage ? (
              <span className="min-w-0 truncate text-xs font-semibold text-white/52">{contactSyncMessage}</span>
            ) : null}
          </div>
        ) : null}
      </div>
      {(visibleStoryGroups.length > 0 || user) ? (
        <div className="mb-6">
          <div className="flex gap-3 overflow-x-auto pb-1">
            {user ? (
              <button
                type="button"
                onClick={() => setStoryActionOpen(true)}
                className="shrink-0 flex flex-col items-center gap-2"
              >
                <div className="no-accent-border w-16 h-16 rounded-full p-[3px] bg-[#2BD36B]">
                  <div className="no-accent-border w-full h-full rounded-full bg-[#F6F6F2] p-[2px]">
                    <div className="no-accent-border w-full h-full rounded-full bg-black/6 overflow-hidden flex items-center justify-center text-[#2BD36B]">
                      <StoryStatIcon size={28} className="shrink-0" />
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-medium text-black/75 max-w-16 text-center leading-[1.1]">
                  {t("What are you eating?")}
                </span>
              </button>
            ) : null}
            {visibleStoryGroups.map((group, idx) => {
              const viewedAll = user?.uid
                ? group.stories.every((story) => (story.viewedBy || []).includes(user.uid))
                : false;
              const ownerTone = getAvatarTone(group.ownerName || "");
              return (
                <button
                  key={`story-${group.ownerId}`}
                  type="button"
                  onClick={() => {
                    setStoryGroups(visibleStoryGroups);
                    setStoryGroupIndex(idx);
                    setStoriesOpen(true);
                  }}
                  className="shrink-0 flex flex-col items-center gap-2"
                >
                  <div className={`no-accent-border w-16 h-16 rounded-full p-[3px] ${viewedAll ? "bg-[#C6C6BF]" : "bg-[#2BD36B]"}`}>
                    <div className="no-accent-border w-full h-full rounded-full bg-[#F6F6F2] p-[2px]">
                        <div
                          className="no-accent-border w-full h-full rounded-full bg-black/10 overflow-hidden flex items-center justify-center text-lg font-bold"
                          style={group.ownerPhotoURL ? undefined : { backgroundColor: ownerTone.bg }}
                        >
                        {group.ownerPhotoURL ? (
                          <img
                            src={group.ownerPhotoURL}
                            alt={group.ownerName}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span style={{ color: ownerTone.text }}>{(group.ownerName?.[0] || "U").toUpperCase()}</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-black/75 max-w-16 truncate">
                    {group.ownerName}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {loadingUsers ? (
        <PeopleGridLoading />
      ) : search.trim() && searchLoading ? (
        <PeopleGridLoading searching />
      ) : filteredUsers.length === 0 ? (
        <div className="bg-[#f0f0ea] rounded-xl h-32 flex items-center justify-center text-gray-500">
          {t("No users found.")}
        </div>
      ) : (
        <div>
          {/*
            Previous people card note:
            "Two-column profile cards with avatar, follow button, and a 2x2 dish preview grid/no-image preview bar.
            Kept aside conceptually so the card layout can be restored from git if needed; current UI is intentionally row-based."
          */}
          <div className="flex flex-col gap-3">
            {visibleUsers.map((u) => {
              const isMe = user?.uid === u.id;
              const profileHref = isMe ? "/profile" : `/profile/${encodeURIComponent(u.id)}`;
              const alreadyFollowing = u.followers?.includes(user?.uid);
              const avatarTone = getAvatarTone(u.displayName || "");
              const representativeTags = Array.isArray(u.representativeTags) ? u.representativeTags.slice(0, 3) : [];
              const viewedAllStories =
                user?.uid && (u.activeStories || []).every((story) => (story.viewedBy || []).includes(user.uid));
              return (
                <div
                  role="button"
                  tabIndex={0}
                  key={u.id}
                  className={`cv-person-row no-accent-border flex w-full items-center gap-3 rounded-[1.35rem] p-3 text-left shadow-[0_14px_32px_rgba(0,0,0,0.12)] transition active:scale-[0.99] ${
                    darkMode ? "bg-[#111111] text-white" : "bg-white text-black"
                  }`}
                  onClick={() => router.push(profileHref)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    router.push(profileHref);
                  }}
                >
                  <div
                    className={`no-accent-border h-14 w-14 shrink-0 rounded-full p-[2px] ${
                      (u.activeStories || []).length ? (viewedAllStories ? "bg-[#C6C6BF]" : "bg-[#2BD36B]") : "bg-transparent"
                    }`}
                  >
                    <div className="no-accent-border h-full w-full rounded-full bg-[#F6F6F2] p-[2px]">
                      <div
                        className="no-accent-border flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-black/10 text-lg font-bold"
                        style={u.photoURL ? undefined : { backgroundColor: avatarTone.bg }}
                      >
                        {u.photoURL ? (
                          <img
                            src={u.photoURL}
                            alt="Profile"
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full rounded-full object-cover"
                          />
                        ) : (
                          <span style={{ color: avatarTone.text }}>{u.displayName?.[0] || "U"}</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[1rem] font-bold leading-tight">{u.displayName || "User"}</div>
                    {representativeTags.length ? (
                      <div className="mt-2 flex min-h-[1.45rem] gap-1.5 overflow-hidden [mask-image:linear-gradient(90deg,#000_85%,transparent)]">
                        {representativeTags.map((tag) => (
                          <span
                            key={`${u.id}-${tag}`}
                            className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-1 text-[10px] font-bold leading-none ${
                              darkMode ? getDarkTagChipClass(tag, true) : getTagChipClass(tag, true)
                            }`}
                          >
                            {t(tag)}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  {!isMe ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleFollow(u.id, alreadyFollowing);
                      }}
                      className={`people-follow-button no-accent-border inline-flex h-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-[0.78rem] border px-2.5 text-[10.5px] font-bold leading-none shadow-[0_7px_16px_rgba(0,0,0,0.08)] transition active:scale-[0.98] ${
                        darkMode
                          ? alreadyFollowing
                            ? "border-white/10 bg-white/[0.055] text-white/62 shadow-none"
                            : "border-[#2BD36B]/35 bg-[#142217] text-[#86E8A3]"
                          : alreadyFollowing
                            ? "border-black/8 bg-[#F4F1EA] text-black/52 shadow-none"
                            : "border-[#C9E8CF] bg-[#F0FAF2] text-[#177A3D]"
                      }`}
                    >
                      {alreadyFollowing ? <UserCheck size={12} strokeWidth={2.3} /> : <UserPlus size={12} strokeWidth={2.3} />}
                      {alreadyFollowing ? t("Following (button)") : t("Follow")}
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>

          {!search.trim() && hasMoreUsers && (
            <div className="mt-6 mb-3 flex justify-center">
              {loadingMoreUsers ? (
                <div className="w-full">
                  <PeopleInlineLoading />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={loadMoreUsers}
                  className={`no-accent-border inline-flex min-h-11 w-full max-w-[15rem] items-center justify-center gap-2 rounded-[1rem] border px-4 text-[13px] font-bold transition active:scale-[0.98] ${
                    darkMode
                      ? "border-white/10 bg-[#151515] text-white/78 shadow-[0_10px_22px_rgba(0,0,0,0.22)]"
                      : "border-black/8 bg-[#F7F4EC] text-black/62 shadow-[0_10px_22px_rgba(54,43,23,0.08)]"
                  }`}
                >
                  <ChevronDown size={15} strokeWidth={2.3} />
                  {t("Load more")}
                </button>
              )}
            </div>
          )}
        </div>
      )}

        </>
      )}
      <BottomNav />
      <StoryViewerModal
        open={storiesOpen}
        onClose={() => setStoriesOpen(false)}
        storyGroups={storyGroups}
        initialGroupIndex={storyGroupIndex}
        onViewed={handleStoryViewed}
        currentUser={user}
      />
      <AnimatePresence>
        {storyActionOpen && (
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
                        {[
                          { label: "Name", color: "#E64646" },
                          { label: "Details", color: "#F59E0B" },
                          { label: "Recipe", color: "#23C268" },
                          { label: "Story", color: "#111111" },
                        ].map((step) => (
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
                        <p className={`mt-4 text-base ${darkMode ? "text-white/62" : "text-black/78"}`}>{t("Choose an existing dish to share.")}</p>
                      </div>
                      <div className="size-16 rounded-[1.4rem] bg-[#F0A623] text-white flex items-center justify-center shadow-md border-[2px] border-[#F0A623]/55 shrink-0 aspect-square">
                        <Search size={28} />
                      </div>
                    </div>
                    <div className={`space-y-2 text-sm ${darkMode ? "text-white/58" : "text-black/65"}`}>
                      <p>{t("Pick from your uploaded dishes or Your Classics.")}</p>
                      <p>{t("Share it instantly to your story.")}</p>
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStoryActionOpen(false);
                    router.push("/profile?calendarEntry=1");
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
    </div>
  );
}

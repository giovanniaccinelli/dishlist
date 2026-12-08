"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "./auth";
import {
  getDishesFromFirestore,
  getDishesPage,
  getLeaderboardQuestions,
  getSavedDishesFromFirestore,
  getToTryDishesFromFirestore,
  getTrendingStoryDishes,
} from "./firebaseHelpers";
import { DEFAULT_DISH_IMAGE, getDishImageUrl } from "./dishImage";
import { hasDishMedia } from "./dishContent";
import { getSessionPageCache, setSessionPageCache } from "./sessionPageCache";

/* ---------------------------------------------------------------------------
   App-wide image warm-up queue.
   - "high" = what the current page needs right now (goes to the front).
   - "low"  = everything else, fetched only in idle time.
   Loaded images stay referenced here so the browser keeps them decoded.
   --------------------------------------------------------------------------- */

const warmed = new Map(); // url -> Image
const queued = new Set();
const highQueue = [];
const lowQueue = [];
let active = 0;
const MAX_ACTIVE_HIGH = 6;
const MAX_ACTIVE_LOW = 3;

function pump() {
  if (typeof window === "undefined") return;
  while (highQueue.length && active < MAX_ACTIVE_HIGH) start(highQueue.shift(), "high");
  if (highQueue.length) return; // current page first
  while (lowQueue.length && active < MAX_ACTIVE_LOW) start(lowQueue.shift(), "low");
}

function start(url, priority) {
  queued.delete(url);
  if (!url || warmed.has(url)) return;
  active += 1;
  const image = new Image();
  image.decoding = "async";
  try {
    image.fetchPriority = priority;
  } catch {}
  warmed.set(url, image);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    active -= 1;
    pump();
  };
  image.onload = () => {
    if (typeof image.decode === "function") image.decode().catch(() => {}).finally(finish);
    else finish();
  };
  image.onerror = () => {
    warmed.delete(url);
    finish();
  };
  image.src = url;
}

export function warmImages(urls = [], { priority = "low" } = {}) {
  if (typeof window === "undefined") return;
  const list = urls.filter((url) => url && url !== DEFAULT_DISH_IMAGE && !warmed.has(url));
  if (!list.length) return;
  if (priority === "high") {
    // Promote: newest high-priority request goes first, in the given order.
    const fresh = list.filter((url) => {
      const lowIndex = lowQueue.indexOf(url);
      if (lowIndex >= 0) lowQueue.splice(lowIndex, 1);
      const highIndex = highQueue.indexOf(url);
      if (highIndex >= 0) highQueue.splice(highIndex, 1);
      return true;
    });
    highQueue.unshift(...fresh);
    fresh.forEach((url) => queued.add(url));
  } else {
    list.forEach((url) => {
      if (queued.has(url)) return;
      queued.add(url);
      lowQueue.push(url);
    });
  }
  pump();
}

export function getDishThumbUrls(dishes = []) {
  const urls = [];
  (Array.isArray(dishes) ? dishes : []).forEach((dish) => {
    if (!dish || !hasDishMedia(dish)) return;
    urls.push(getDishImageUrl(dish, "thumb"));
  });
  return urls;
}

/* ---------------------------------------------------------------------------
   Explore data: one shared loader (page + background preloader), cached for
   the session and de-duplicated while in flight.
   --------------------------------------------------------------------------- */

export const EXPLORE_CACHE_KEY = "explore:main";
export const EXPLORE_PAGE_SIZE = 720;
let exploreInFlight = null;

export function loadExploreData() {
  const cached = getSessionPageCache(EXPLORE_CACHE_KEY)?.value;
  if (cached) return Promise.resolve(cached);
  if (exploreInFlight) return exploreInFlight;
  exploreInFlight = Promise.all([
    getDishesPage({ pageSize: EXPLORE_PAGE_SIZE, enrichOwners: false }).then((result) => result.items || []),
    getTrendingStoryDishes(20),
    getLeaderboardQuestions(8),
  ])
    .then(([all, trending, questions]) => {
      const value = {
        allDishes: all.filter((dish) => dish.isPublic !== false),
        trendingDishes: trending,
        leaderboardQuestions: questions,
      };
      setSessionPageCache(EXPLORE_CACHE_KEY, value);
      return value;
    })
    .finally(() => {
      exploreInFlight = null;
    });
  return exploreInFlight;
}

/* ---------------------------------------------------------------------------
   Background preloader: once the current page has had its head start, use
   idle time to load the other main pages' data and every image they show.
   --------------------------------------------------------------------------- */

function whenIdle(callback, timeout = 2500) {
  if (typeof window === "undefined") return () => {};
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(callback, { timeout });
    return () => window.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(callback, 300);
  return () => window.clearTimeout(id);
}

let started = false;
let userStartedFor = "";

export function AppBackgroundPreloader() {
  const router = useRouter();
  const { user } = useAuth() || {};
  const uid = user?.uid || "";

  useEffect(() => {
    if (started) return undefined;
    let cancelIdle = () => {};
    const timer = window.setTimeout(() => {
      cancelIdle = whenIdle(() => {
        if (started) return;
        started = true;
        ["/", "/explore", "/profile", "/map", "/dishlists"].forEach((route) => {
          try {
            router.prefetch(route);
          } catch {}
        });
        loadExploreData()
          .then((data) => {
            warmImages(getDishThumbUrls([...(data.trendingDishes || []), ...(data.allDishes || [])]), { priority: "low" });
          })
          .catch(() => {});
      });
    }, 2500);
    return () => {
      window.clearTimeout(timer);
      cancelIdle();
    };
  }, [router]);

  useEffect(() => {
    if (!uid || userStartedFor === uid) return undefined;
    let cancelIdle = () => {};
    const timer = window.setTimeout(() => {
      cancelIdle = whenIdle(() => {
        if (userStartedFor === uid) return;
        userStartedFor = uid;
        Promise.allSettled([
          getDishesFromFirestore(uid),
          getSavedDishesFromFirestore(uid),
          getToTryDishesFromFirestore(uid),
        ]).then((results) => {
          const dishes = results.flatMap((result) => (result.status === "fulfilled" && Array.isArray(result.value) ? result.value : []));
          warmImages(getDishThumbUrls(dishes), { priority: "low" });
        });
      });
    }, 3000);
    return () => {
      window.clearTimeout(timer);
      cancelIdle();
    };
  }, [uid]);

  return null;
}

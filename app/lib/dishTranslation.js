"use client";

import { useEffect, useState } from "react";
import { detectDishLanguageLocally, detectTextLanguage } from "./languageDetect";

// Session-wide translation of user-written dish text (Instagram-style):
// - the language check runs locally (instant, deterministic, no network);
// - the AI is only asked to translate, through a small queue (current card first,
//   then the next ones in the background) so bursts never hit the provider's rate limit;
// - finished translations are kept on the device, keyed to the exact text.

const SESSION_KEY = "dishlist:auto-translate-target";
const STORE_KEY = "dishlist:translations:v1";
const STORE_LIMIT = 400;
// The AI provider only accepts about one request at a time (measured: parallel bursts get 429s).
const CONCURRENCY = 1;

const listeners = new Set();
let version = 0;
function emit() {
  version += 1;
  listeners.forEach((listener) => listener(version));
}

export function useDishTranslationVersion() {
  const [value, setValue] = useState(version);
  useEffect(() => {
    const listener = (next) => setValue(next);
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, []);
  return value;
}

export function getAutoTranslateTarget() {
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(SESSION_KEY) || "";
  } catch {
    return "";
  }
}

export function setAutoTranslateTarget(target) {
  if (typeof window === "undefined") return;
  try {
    if (target) window.sessionStorage.setItem(SESSION_KEY, target);
    else window.sessionStorage.removeItem(SESSION_KEY);
  } catch {}
  emit();
}

// ---------- persistent store (device) ----------
let store = null;
function loadStore() {
  if (store) return store;
  store = new Map();
  if (typeof window === "undefined") return store;
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORE_KEY) || "[]");
    if (Array.isArray(raw)) raw.forEach(([key, value]) => store.set(key, value));
  } catch {}
  return store;
}
let saveTimer = null;
function saveStore() {
  if (typeof window === "undefined" || saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      const entries = Array.from(loadStore().entries()).slice(-STORE_LIMIT);
      window.localStorage.setItem(STORE_KEY, JSON.stringify(entries));
    } catch {}
  }, 400);
}
function hashText(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
}

// ---------- queue ----------
const queue = [];
let running = 0;
function enqueue(task) {
  const existing = queue.find((item) => item.key === task.key);
  if (existing) {
    existing.priority = Math.min(existing.priority, task.priority);
  } else {
    queue.push(task);
  }
  queue.sort((a, b) => a.priority - b.priority);
  pump();
}
let urgentRunning = 0;
function runTask(task, done) {
  Promise.resolve()
    .then(task.run)
    .catch(() => {})
    .finally(() => {
      done();
      pump();
    });
}
// Taps (priority < 0) start right away in their own lane; background work waits for them.
function pump() {
  for (let i = 0; i < queue.length; ) {
    if (queue[i].priority < 0) {
      const [task] = queue.splice(i, 1);
      urgentRunning += 1;
      runTask(task, () => {
        urgentRunning -= 1;
      });
    } else {
      i += 1;
    }
  }
  while (running < CONCURRENCY && urgentRunning === 0 && queue.length) {
    const task = queue.shift();
    running += 1;
    runTask(task, () => {
      running -= 1;
    });
  }
}

async function callTranslate(target, items) {
  const response = await fetch("/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ target, items }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || !Array.isArray(data.results)) throw new Error(data?.reason || `translate_failed_${response.status}`);
  return data.results;
}

// ---------- dishes ----------
function dishId(dish) {
  return String(dish?.id || dish?._key || "");
}

function dishFieldGroups(dish) {
  const quick = {};
  const recipe = {};
  const add = (bucket, key, value) => {
    const text = String(value ?? "").trim();
    if (text) bucket[key] = text;
  };
  add(quick, "name", dish?.name);
  add(quick, "description", dish?.description);
  (Array.isArray(dish?.mediaItems) ? dish.mediaItems : []).slice(0, 5).forEach((item, index) => {
    if (item?.name && String(item.name).trim() !== String(dish?.name || "").trim()) add(quick, `media${index}`, item.name);
  });
  add(recipe, "recipeIngredients", dish?.recipeIngredients);
  add(recipe, "recipeMethod", dish?.recipeMethod);
  (Array.isArray(dish?.recipeIngredientItems) ? dish.recipeIngredientItems : []).slice(0, 30).forEach((item, index) => add(recipe, `ing${index}`, item?.name));
  return { quick, recipe };
}

const partState = new Map(); // key -> "pending" | "done"

function partKey(target, dish, part, fields) {
  return `${target}:${dishId(dish)}:${part}:${hashText(JSON.stringify(fields))}`;
}

// True when the card is clearly written in the other language (instant, local).
export function dishNeedsTranslation(dish, target) {
  if (!dish || !target) return false;
  const source = detectDishLanguageLocally(dish);
  return Boolean(source && source !== target);
}

// Queue the card's translation. priority 0 = the card on screen, higher = upcoming cards.
export function requestDishTranslation(dish, target, priority = 0, { quickOnly = false } = {}) {
  if (!dish || !target || !dishNeedsTranslation(dish, target)) return;
  const id = dishId(dish);
  if (!id) return;
  const groups = dishFieldGroups(dish);
  const parts = [["quick", groups.quick, 0]];
  if (!quickOnly) parts.push(["recipe", groups.recipe, 0.5]);
  parts.forEach(([part, fields, offset]) => {
    if (!Object.keys(fields).length) return;
    const key = partKey(target, dish, part, fields);
    if (loadStore().has(key)) return;
    const queued = priority >= 0 ? queue.find((item) => item.key === key) : null;
    if (queued) {
      queued.priority = Math.min(queued.priority, priority + offset);
      queue.sort((a, b) => a.priority - b.priority);
      return;
    }
    const urgent = priority < 0;
    if (!urgent && partState.get(key) === "pending") return; // already being prepared
    partState.set(key, "pending");
    const shownKey = `${target}:${id}`;
    enqueue({
      key: urgent ? `${key}:urgent` : key,
      priority: priority + offset,
      run: async () => {
        // A tapped card keeps trying for as long as its translation is being shown.
        const maxAttempts = urgent ? 8 : 3;
        for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
          if (urgent && !shownDishes.has(shownKey)) break;
          if (loadStore().has(key)) {
            emit();
            return;
          }
          try {
            const [result] = await callTranslate(target, [{ id, fields }]);
            loadStore().set(key, result?.fields || {});
            partState.set(key, "done");
            saveStore();
            emit();
            return;
          } catch {
            if (attempt < maxAttempts) await new Promise((resolve) => setTimeout(resolve, Math.min(800 * attempt, 3000)));
          }
        }
        partState.delete(key); // will be retried when the card shows up again
        emit();
      },
    });
  });
}

// The dish with translated text laid over it (display only); `__original` is kept for saving.
export function applyDishTranslation(dish, target) {
  if (!dish || !target) return dish;
  const groups = dishFieldGroups(dish);
  const fields = {};
  ["quick", "recipe"].forEach((part) => {
    const partFields = groups[part];
    if (!Object.keys(partFields).length) return;
    const translated = loadStore().get(partKey(target, dish, part, partFields));
    if (translated) Object.assign(fields, translated);
  });
  if (!Object.keys(fields).length) return dish;
  const next = { ...dish, __original: dish.__original || dish, __translated: Boolean(fields.name || fields.description) };
  ["name", "description", "recipeIngredients", "recipeMethod"].forEach((key) => {
    if (fields[key]) next[key] = fields[key];
  });
  if (Array.isArray(dish.mediaItems)) {
    next.mediaItems = dish.mediaItems.map((item, index) => {
      if (fields[`media${index}`]) return { ...item, name: fields[`media${index}`] };
      if (fields.name && String(item?.name || "").trim() === String(dish.name || "").trim()) return { ...item, name: fields.name };
      return item;
    });
  }
  if (Array.isArray(dish.recipeIngredientItems)) {
    next.recipeIngredientItems = dish.recipeIngredientItems.map((item, index) => (fields[`ing${index}`] ? { ...item, name: fields[`ing${index}`] } : item));
  }
  return next;
}

// ---------- comments ----------
function commentKey(target, comment) {
  return `${target}:c:${comment?.id}:${hashText(String(comment?.text || ""))}`;
}

function queueCommentBatch(list, target, priority) {
  const todo = list.filter((comment) => {
    if (!comment?.id || !commentNeedsTranslation(comment, target)) return false;
    const key = commentKey(target, comment);
    return !loadStore().has(key) && (priority < 0 || partState.get(key) !== "pending");
  });
  if (!todo.length) {
    // Already queued ones: just move them up if asked with a higher priority.
    list.forEach((comment) => {
      const queued = queue.find((item) => item.commentIds?.includes(String(comment?.id)));
      if (queued) queued.priority = Math.min(queued.priority, priority);
    });
    queue.sort((a, b) => a.priority - b.priority);
    return;
  }
  todo.forEach((comment) => partState.set(commentKey(target, comment), "pending"));
  enqueue({
    key: `${target}:comments:${todo.map((comment) => comment.id).join(",")}`,
    commentIds: todo.map((comment) => String(comment.id)),
    priority,
    run: async () => {
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        try {
          const results = await callTranslate(
            target,
            todo.map((comment) => ({ id: String(comment.id), fields: { text: String(comment.text) } }))
          );
          const byId = new Map(results.map((entry) => [entry.id, entry]));
          todo.forEach((comment) => {
            const text = byId.get(String(comment.id))?.fields?.text || "";
            const key = commentKey(target, comment);
            if (text) loadStore().set(key, { text });
            partState.set(key, "done");
          });
          saveStore();
          emit();
          return;
        } catch {
          if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 700 * attempt));
        }
      }
      todo.forEach((comment) => partState.delete(commentKey(target, comment)));
      emit();
    },
  });
}

export function translateComments(comments = [], target) {
  if (target) queueCommentBatch(comments, target, 5);
}

export function applyCommentTranslations(comments = [], target) {
  if (!target) return comments;
  return comments.map((comment) => {
    const entry = loadStore().get(commentKey(target, comment));
    return entry?.text ? { ...comment, text: entry.text, __translated: true } : comment;
  });
}


// ---------- per dish / per comment, Instagram-style ----------
const shownDishes = new Set();
const shownComments = new Set();

export function isDishTranslationShown(dish, target) {
  return shownDishes.has(`${target}:${dishId(dish)}`);
}

export function isDishTranslationReady(dish, target) {
  const { quick } = dishFieldGroups(dish);
  return Object.keys(quick).length ? loadStore().has(partKey(target, dish, "quick", quick)) : false;
}

// Tap on "Translate" / "Show original" for one dish.
export function setDishTranslationShown(dish, target, shown) {
  const key = `${target}:${dishId(dish)}`;
  if (shown) {
    shownDishes.add(key);
    requestDishTranslation(dish, target, -1);
  } else {
    shownDishes.delete(key);
  }
  emit();
}

// Prepare upcoming cards in the background: their names + descriptions together in ONE request.
export function prefetchDishTranslations(dishes = [], target) {
  if (!target) return;
  const batch = [];
  dishes.forEach((dish) => {
    if (!dish || !dishNeedsTranslation(dish, target)) return;
    const { quick } = dishFieldGroups(dish);
    if (!Object.keys(quick).length) return;
    const key = partKey(target, dish, "quick", quick);
    if (loadStore().has(key) || partState.get(key) === "pending") return;
    batch.push({ key, id: dishId(dish), fields: quick });
  });
  if (!batch.length) return;
  batch.forEach((entry) => partState.set(entry.key, "pending"));
  enqueue({
    key: `batch:${batch.map((entry) => entry.key).join("|")}`,
    priority: 10,
    run: async () => {
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        try {
          const results = await callTranslate(target, batch.map((entry) => ({ id: entry.id, fields: entry.fields })));
          const byId = new Map(results.map((entry) => [entry.id, entry]));
          batch.forEach((entry) => {
            const fields = byId.get(entry.id)?.fields;
            if (fields && Object.keys(fields).length) {
              loadStore().set(entry.key, fields);
              partState.set(entry.key, "done");
            } else {
              partState.delete(entry.key);
            }
          });
          saveStore();
          emit();
          return;
        } catch {
          if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 900 * attempt));
        }
      }
      batch.forEach((entry) => partState.delete(entry.key));
    },
  });
}

export function commentNeedsTranslation(comment, target) {
  const text = String(comment?.text || "").trim();
  if (!text || !target) return false;
  const source = detectTextLanguage(text);
  return Boolean(source && source !== target);
}

export function isCommentTranslationShown(comment, target) {
  return shownComments.has(`${target}:${comment?.id}`);
}

export function getCommentTranslation(comment, target) {
  return loadStore().get(commentKey(target, comment))?.text || "";
}

export function isCommentTranslationPending(comment, target) {
  return partState.get(commentKey(target, comment)) === "pending";
}

export function toggleCommentTranslation(comment, target) {
  const key = `${target}:${comment?.id}`;
  if (shownComments.has(key)) {
    shownComments.delete(key);
  } else {
    shownComments.add(key);
    queueCommentBatch([comment], target, -1);
  }
  emit();
}

// Prepare all foreign comments of a dish when they load.
export function prefetchCommentTranslations(comments = [], target) {
  if (target) queueCommentBatch(comments, target, 4);
}

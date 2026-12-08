"use client";

import { useEffect, useState } from "react";

// Session-wide AI translation of user-written dish text.
// - detect: is this card written in another language than the app's?
// - once the user taps "translate", every following card (and its comments)
//   is translated for the rest of the session (sessionStorage).

const SESSION_KEY = "dishlist:auto-translate-target";
const detectCache = new Map(); // `${target}:${dishId}` -> { status, needs }
const dishCache = new Map(); // `${target}:${dishId}` -> { status, fields }
const commentCache = new Map(); // `${target}:${commentId}` -> { status, text }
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

function dishKey(dish) {
  return String(dish?.id || dish?._key || "");
}

export function getDishTextFields(dish) {
  const fields = {};
  const add = (key, value) => {
    const text = String(value ?? "").trim();
    if (text) fields[key] = text;
  };
  add("name", dish?.name);
  add("description", dish?.description);
  add("recipeIngredients", dish?.recipeIngredients);
  add("recipeMethod", dish?.recipeMethod);
  (Array.isArray(dish?.mediaItems) ? dish.mediaItems : []).slice(0, 5).forEach((item, index) => {
    if (item?.name && String(item.name).trim() !== String(dish?.name || "").trim()) add(`media${index}`, item.name);
  });
  (Array.isArray(dish?.recipeIngredientItems) ? dish.recipeIngredientItems : []).slice(0, 30).forEach((item, index) => {
    add(`ing${index}`, item?.name);
  });
  return fields;
}

async function callTranslate(target, items, detectOnly) {
  const response = await fetch("/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ target, items, detectOnly }),
  });
  const data = await response.json().catch(() => null);
  // A failed request must not be mistaken for "nothing to translate".
  if (!response.ok || !data || !Array.isArray(data.results)) {
    throw new Error(data?.reason || `translate_failed_${response.status}`);
  }
  return data.results;
}

// Does this card need translating into `target`? Cached; returns null while unknown.
export function getDishNeedsTranslation(dish, target) {
  const entry = detectCache.get(`${target}:${dishKey(dish)}`);
  return entry?.status === "done" ? entry.needs : null;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Checks whether a card is written in another language than `target`.
// Awaitable: resolves with true / false once known (null if it could not tell).
// Concurrent calls for the same card share one request; failures retry up to 3 times.
export function detectDishLanguage(dish, target) {
  const id = dishKey(dish);
  if (!id || !target) return Promise.resolve(null);
  const key = `${target}:${id}`;
  const existing = detectCache.get(key);
  if (existing?.status === "done") return Promise.resolve(existing.needs);
  if (existing?.status === "pending" && existing.promise) return existing.promise;

  const fields = getDishTextFields(dish);
  const sample = {};
  if (fields.name) sample.name = fields.name;
  if (fields.description) sample.description = fields.description.slice(0, 280);
  if (!Object.keys(sample).length) {
    detectCache.set(key, { status: "done", needs: false });
    return Promise.resolve(false);
  }

  const promise = (async () => {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const results = await callTranslate(target, [{ id, fields: sample }], true);
        const result = results.find((entry) => entry.id === id);
        if (!result) throw new Error("missing_result");
        const needs = Boolean(result.needsTranslation);
        detectCache.set(key, { status: "done", needs });
        emit();
        return needs;
      } catch {
        if (attempt < 3) await wait(1500 * attempt);
      }
    }
    detectCache.delete(key); // try again the next time this card shows up
    return null;
  })();
  detectCache.set(key, { status: "pending", promise });
  return promise;
}

export function getDishTranslationStatus(dish, target) {
  return dishCache.get(`${target}:${dishKey(dish)}`)?.status || "";
}

const isQuickField = (key) => key === "name" || key === "description" || key.startsWith("media");

export async function translateDish(dish, target) {
  const id = dishKey(dish);
  if (!id || !target) return;
  const key = `${target}:${id}`;
  const existing = dishCache.get(key);
  if (existing && existing.status !== "error") return;
  const attempts = (existing?.attempts || 0) + 1;
  if (attempts > 3) return;
  const fields = getDishTextFields(dish);
  if (!Object.keys(fields).length) {
    dishCache.set(key, { status: "done", fields: {} });
    return;
  }
  const quick = {};
  const recipe = {};
  Object.entries(fields).forEach(([field, value]) => {
    (isQuickField(field) ? quick : recipe)[field] = value;
  });
  const merged = { ...(existing?.fields || {}) };
  dishCache.set(key, { status: "pending", fields: merged, attempts });
  emit();

  // Two smaller requests in parallel: name/description first, the recipe alongside.
  const quickRequest = Object.keys(quick).length ? callTranslate(target, [{ id, fields: quick }], false) : Promise.resolve([]);
  const recipeRequest = Object.keys(recipe).length ? callTranslate(target, [{ id, fields: recipe }], false) : Promise.resolve([]);
  let failed = false;
  try {
    const [quickResult] = await quickRequest;
    if (quickResult?.needsTranslation) Object.assign(merged, quickResult.fields || {});
    dishCache.set(key, { status: "pending", fields: { ...merged }, attempts });
    emit();
  } catch {
    failed = true;
  }
  try {
    const [recipeResult] = await recipeRequest;
    if (recipeResult?.needsTranslation) Object.assign(merged, recipeResult.fields || {});
  } catch {
    failed = true;
  }
  if (failed) {
    dishCache.set(key, { status: "error", fields: { ...merged }, attempts });
    emit();
    setTimeout(() => void translateDish(dish, target), 2500 * attempts);
    return;
  }
  dishCache.set(key, { status: "done", fields: merged, attempts });
  emit();
}

// Returns the dish with translated text laid over it (display only).
// `__original` keeps the untouched dish for saving / sharing.
export function applyDishTranslation(dish, target) {
  if (!dish || !target) return dish;
  const entry = dishCache.get(`${target}:${dishKey(dish)}`);
  const fields = entry?.fields || null;
  if (!fields || !Object.keys(fields).length) return dish;
  const next = { ...dish, __original: dish.__original || dish, __translated: true };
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

export async function translateComments(comments = [], target) {
  if (!target) return;
  const todo = comments.filter((comment) => comment?.id && String(comment?.text || "").trim() && !commentCache.has(`${target}:${comment.id}`));
  if (!todo.length) return;
  todo.forEach((comment) => commentCache.set(`${target}:${comment.id}`, { status: "pending" }));
  try {
    const results = await callTranslate(
      target,
      todo.map((comment) => ({ id: String(comment.id), fields: { text: String(comment.text) } })),
      false
    );
    const byId = new Map(results.map((entry) => [entry.id, entry]));
    todo.forEach((comment) => {
      const entry = byId.get(String(comment.id));
      commentCache.set(`${target}:${comment.id}`, { status: "done", text: entry?.needsTranslation ? entry.fields?.text || "" : "" });
    });
    emit();
  } catch {
    // Forget the failed ones so the next opening of the comments retries them.
    todo.forEach((comment) => commentCache.delete(`${target}:${comment.id}`));
  }
}

export function applyCommentTranslations(comments = [], target) {
  if (!target) return comments;
  return comments.map((comment) => {
    const entry = commentCache.get(`${target}:${comment?.id}`);
    return entry?.status === "done" && entry.text ? { ...comment, text: entry.text, __translated: true } : comment;
  });
}

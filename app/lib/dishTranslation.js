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
  if (!response.ok) return [];
  const data = await response.json().catch(() => null);
  return Array.isArray(data?.results) ? data.results : [];
}

// Does this card need translating into `target`? Cached; returns null while unknown.
export function getDishNeedsTranslation(dish, target) {
  const entry = detectCache.get(`${target}:${dishKey(dish)}`);
  return entry?.status === "done" ? entry.needs : null;
}

export async function detectDishLanguage(dish, target) {
  const id = dishKey(dish);
  if (!id || !target) return;
  const key = `${target}:${id}`;
  if (detectCache.has(key)) return;
  const fields = getDishTextFields(dish);
  const sample = {};
  if (fields.name) sample.name = fields.name;
  if (fields.description) sample.description = fields.description.slice(0, 280);
  if (!Object.keys(sample).length) {
    detectCache.set(key, { status: "done", needs: false });
    return;
  }
  detectCache.set(key, { status: "pending" });
  try {
    const [result] = await callTranslate(target, [{ id, fields: sample }], true);
    detectCache.set(key, { status: "done", needs: Boolean(result?.needsTranslation) });
  } catch {
    detectCache.delete(key);
    return;
  }
  emit();
}

export function getDishTranslationStatus(dish, target) {
  return dishCache.get(`${target}:${dishKey(dish)}`)?.status || "";
}

export async function translateDish(dish, target) {
  const id = dishKey(dish);
  if (!id || !target) return;
  const key = `${target}:${id}`;
  const existing = dishCache.get(key);
  if (existing && existing.status !== "error") return;
  const fields = getDishTextFields(dish);
  if (!Object.keys(fields).length) {
    dishCache.set(key, { status: "done", fields: {} });
    return;
  }
  dishCache.set(key, { status: "pending", fields: {} });
  emit();
  try {
    const [result] = await callTranslate(target, [{ id, fields }], false);
    dishCache.set(key, { status: "done", fields: result?.needsTranslation ? result.fields || {} : {} });
  } catch {
    dishCache.set(key, { status: "error", fields: {} });
  }
  emit();
}

// Returns the dish with translated text laid over it (display only).
// `__original` keeps the untouched dish for saving / sharing.
export function applyDishTranslation(dish, target) {
  if (!dish || !target) return dish;
  const entry = dishCache.get(`${target}:${dishKey(dish)}`);
  const fields = entry?.status === "done" ? entry.fields : null;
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
  } catch {
    todo.forEach((comment) => commentCache.delete(`${target}:${comment.id}`));
  }
  emit();
}

export function applyCommentTranslations(comments = [], target) {
  if (!target) return comments;
  return comments.map((comment) => {
    const entry = commentCache.get(`${target}:${comment?.id}`);
    return entry?.status === "done" && entry.text ? { ...comment, text: entry.text, __translated: true } : comment;
  });
}

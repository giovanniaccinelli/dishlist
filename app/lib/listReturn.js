"use client";

// Coming back from a dish to the list it was opened from: land on the dish you were on,
// not at the top. The profile pages remember the list + scroll + tapped dish when a dish
// opens; the dish page notes every dish you swipe to; on return the list scrolls back and
// centres the last dish you looked at.

const LIST_KEY = "dishlist:list-return";
const DECK_KEY = "dishlist:list-return-deck";
const MAX_AGE_MS = 60 * 60 * 1000;

function read(key) {
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    if (value == null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function rememberListPosition(listId, scrollNode, dishId) {
  if (typeof window === "undefined" || !listId) return;
  write(LIST_KEY, { path: window.location.pathname, listId, scrollTop: scrollNode?.scrollTop || 0, dishId: dishId || "", at: Date.now() });
  write(DECK_KEY, null);
}

// Called by the dish page as the deck moves.
export function noteDeckDish(dishId) {
  if (typeof window === "undefined" || !dishId) return;
  write(DECK_KEY, { dishId, at: Date.now() });
}

// Returns true if it is restoring (the caller should then not reset to the top).
export function restoreListPosition(listId, scrollNode) {
  if (typeof window === "undefined" || !scrollNode || !listId) return false;
  const saved = read(LIST_KEY);
  if (!saved || saved.listId !== listId || saved.path !== window.location.pathname || Date.now() - (saved.at || 0) > MAX_AGE_MS) return false;
  write(LIST_KEY, null);
  const deck = read(DECK_KEY);
  write(DECK_KEY, null);
  const targetId = deck && deck.at >= saved.at ? deck.dishId : saved.dishId;
  scrollNode.scrollTop = saved.scrollTop || 0;
  let attempts = 0;
  const step = () => {
    attempts += 1;
    // The list may still be loading: keep the saved offset until there is room for it.
    if (scrollNode.scrollTop < (saved.scrollTop || 0) && scrollNode.scrollHeight > scrollNode.clientHeight) {
      scrollNode.scrollTop = saved.scrollTop || 0;
    }
    const selector = targetId ? `[data-list-dish-id="${String(targetId).replace(/["\\]/g, "")}"]` : "";
    const tile = selector ? scrollNode.querySelector(selector) : null;
    if (tile) {
      const box = tile.getBoundingClientRect();
      const frame = scrollNode.getBoundingClientRect();
      const visible = box.top >= frame.top + 60 && box.bottom <= frame.bottom - 90;
      if (!visible) scrollNode.scrollTop += box.top - frame.top - (frame.height - box.height) / 2;
      return;
    }
    if (attempts < 120) window.requestAnimationFrame(step);
  };
  window.requestAnimationFrame(step);
  return true;
}

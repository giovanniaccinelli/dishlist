"use client";

// Upload drafts live on the device (IndexedDB), photos included, so a dish can be
// started at the table with bad signal and finished later. Nothing here is public.

const DB_NAME = "dishlist-drafts";
const STORE = "drafts";
const DB_VERSION = 1;
const MAX_DRAFTS = 20;
export const DRAFTS_CHANGED_EVENT = "dishlist:drafts-changed";

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function run(mode, fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const store = tx.objectStore(STORE);
        let result;
        Promise.resolve(fn(store, (value) => { result = value; })).catch(reject);
        tx.oncomplete = () => {
          db.close();
          resolve(result);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      })
  );
}

function notifyChanged() {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(DRAFTS_CHANGED_EVENT));
  } catch {}
}

export function newDraftId() {
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function listDrafts(ownerId) {
  if (!ownerId) return [];
  try {
    const all = await run("readonly", (store, done) => {
      const request = store.getAll();
      request.onsuccess = () => done(request.result || []);
    });
    return (all || [])
      .filter((draft) => draft?.ownerId === ownerId)
      .sort((a, b) => Number(b.savedAt || 0) - Number(a.savedAt || 0));
  } catch {
    return [];
  }
}

export async function getDraft(id) {
  if (!id) return null;
  try {
    return await run("readonly", (store, done) => {
      const request = store.get(id);
      request.onsuccess = () => done(request.result || null);
    });
  } catch {
    return null;
  }
}

export async function saveDraft(draft) {
  if (!draft?.id || !draft?.ownerId) return false;
  try {
    await run("readwrite", (store) => {
      store.put({ ...draft, savedAt: Date.now() });
    });
    // Keep the newest MAX_DRAFTS per user.
    const drafts = await listDrafts(draft.ownerId);
    const extra = drafts.slice(MAX_DRAFTS);
    if (extra.length) {
      await run("readwrite", (store) => {
        extra.forEach((item) => store.delete(item.id));
      });
    }
    notifyChanged();
    return true;
  } catch (error) {
    console.warn("Failed to save draft:", error);
    return false;
  }
}

export async function deleteDraft(id) {
  if (!id) return false;
  try {
    await run("readwrite", (store) => {
      store.delete(id);
    });
    notifyChanged();
    return true;
  } catch {
    return false;
  }
}

export function timeAgo(ms, language = "it") {
  const diff = Math.max(0, Date.now() - Number(ms || 0));
  const minutes = Math.round(diff / 60000);
  const it = language !== "en";
  if (minutes < 1) return it ? "ora" : "now";
  if (minutes < 60) return it ? `${minutes} min fa` : `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return it ? `${hours} h fa` : `${hours} h ago`;
  const days = Math.round(hours / 24);
  return it ? `${days} ${days === 1 ? "giorno" : "giorni"} fa` : `${days} ${days === 1 ? "day" : "days"} ago`;
}

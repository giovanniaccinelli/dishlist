"use client";

import { useEffect, useState } from "react";

// "Claude version": an opt-in visual redesign layered on top of the existing UI.
// When enabled, <html> gets the `claude-ui` class and app/claude-ui.css takes over.
// When disabled, nothing changes: every rule in that stylesheet is scoped to the class.
export const CLAUDE_UI_STORAGE_KEY = "dishlist:claude-ui";
export const CLAUDE_UI_CHANGE_EVENT = "dishlist:claude-ui-change";
export const CLAUDE_UI_CLASS = "claude-ui";

// Runs before first paint (see app/layout.js) so there is no flash of the old design.
export const CLAUDE_UI_BOOT_SCRIPT = `try{if(localStorage.getItem("${CLAUDE_UI_STORAGE_KEY}")==="1")document.documentElement.classList.add("${CLAUDE_UI_CLASS}")}catch(e){}`;

export function isClaudeUIEnabled() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(CLAUDE_UI_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function applyClaudeUIClass(enabled) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle(CLAUDE_UI_CLASS, Boolean(enabled));
}

export function setClaudeUIEnabled(enabled) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CLAUDE_UI_STORAGE_KEY, enabled ? "1" : "0");
  } catch {}
  applyClaudeUIClass(enabled);
  window.dispatchEvent(new CustomEvent(CLAUDE_UI_CHANGE_EVENT, { detail: enabled ? "1" : "0" }));
}

export function useClaudeUIEnabled() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const sync = () => setEnabled(isClaudeUIEnabled());
    sync();
    window.addEventListener(CLAUDE_UI_CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CLAUDE_UI_CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return enabled;
}

// Keeps the <html> class in sync (e.g. after client navigation or a change in another tab).
export function ClaudeUIClassSync() {
  const enabled = useClaudeUIEnabled();
  useEffect(() => {
    applyClaudeUIClass(enabled);
  }, [enabled]);
  return null;
}

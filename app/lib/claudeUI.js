"use client";

import { useEffect, useState } from "react";

// "Claude version": an opt-in visual redesign layered on top of the existing UI.
// When enabled, <html> gets the `claude-ui` class and app/claude-ui.css takes over.
// When disabled, nothing changes: every rule in that stylesheet is scoped to the class.
export const CLAUDE_UI_STORAGE_KEY = "dishlist:claude-ui";
export const CLAUDE_UI_CHANGE_EVENT = "dishlist:claude-ui-change";
export const CLAUDE_UI_CLASS = "claude-ui";

// Runs before first paint (see app/layout.js) so there is no flash of the old design.
// Default ON: only an explicit "0" (the user switched it off in Settings) disables it.
export const CLAUDE_UI_BOOT_SCRIPT = `try{if(localStorage.getItem("${CLAUDE_UI_STORAGE_KEY}")!=="0")document.documentElement.classList.add("${CLAUDE_UI_CLASS}")}catch(e){document.documentElement.classList.add("${CLAUDE_UI_CLASS}")}`;

export function isClaudeUIEnabled() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(CLAUDE_UI_STORAGE_KEY) !== "0";
  } catch {
    return true;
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
  const [enabled, setEnabled] = useState(true);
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

// "Claude TikTok": the Claude version with TikTok-style card controls
// (vertical action buttons, mode pill top-right). Needs the Claude version on.
export const CLAUDE_STACK_STORAGE_KEY = "dishlist:claude-stack";
export const CLAUDE_STACK_CHANGE_EVENT = "dishlist:claude-stack-change";

export function isClaudeStackEnabled() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(CLAUDE_STACK_STORAGE_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setClaudeStackEnabled(enabled) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CLAUDE_STACK_STORAGE_KEY, enabled ? "1" : "0");
  } catch {}
  if (enabled) setClaudeUIEnabled(true);
  window.dispatchEvent(new CustomEvent(CLAUDE_STACK_CHANGE_EVENT, { detail: enabled ? "1" : "0" }));
}

// True only when both the Claude version and the TikTok layout are on.
export function useClaudeStackEnabled() {
  const claudeUI = useClaudeUIEnabled();
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    const sync = () => setEnabled(isClaudeStackEnabled());
    sync();
    window.addEventListener(CLAUDE_STACK_CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CLAUDE_STACK_CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return claudeUI && enabled;
}

// "Profilo nuovo": the own profile rethought from scratch (components/ProfileV2.js).
// Opt-in from Settings, default OFF; only works with the Claude version on.
export const PROFILE_V2_STORAGE_KEY = "dishlist:profile-v2";
export const PROFILE_V2_CHANGE_EVENT = "dishlist:profile-v2-change";

export function isProfileV2Enabled() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(PROFILE_V2_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setProfileV2Enabled(enabled) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PROFILE_V2_STORAGE_KEY, enabled ? "1" : "0");
  } catch {}
  window.dispatchEvent(new CustomEvent(PROFILE_V2_CHANGE_EVENT, { detail: enabled ? "1" : "0" }));
}

export function useProfileV2Enabled() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const sync = () => setEnabled(isProfileV2Enabled());
    sync();
    window.addEventListener(PROFILE_V2_CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(PROFILE_V2_CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return enabled;
}

// "Profilo v3": the classic profile (same lists and actions) with a new look (components/ProfileV3.js).
// Opt-in from Settings, default OFF; only works with the Claude version on. Wins over "Profilo nuovo".
export const PROFILE_V3_STORAGE_KEY = "dishlist:profile-v3";
export const PROFILE_V3_CHANGE_EVENT = "dishlist:profile-v3-change";

export function isProfileV3Enabled() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(PROFILE_V3_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setProfileV3Enabled(enabled) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PROFILE_V3_STORAGE_KEY, enabled ? "1" : "0");
  } catch {}
  window.dispatchEvent(new CustomEvent(PROFILE_V3_CHANGE_EVENT, { detail: enabled ? "1" : "0" }));
}

export function useProfileV3Enabled() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const sync = () => setEnabled(isProfileV3Enabled());
    sync();
    window.addEventListener(PROFILE_V3_CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(PROFILE_V3_CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return enabled;
}

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import FoodProfileFlow from "../../components/FoodProfileFlow";
import { useAuth } from "../lib/auth";
import { loadFoodProfile } from "../lib/foodProfile";

// Food profile, reachable any time from Settings. Shows the saved profile (with "Redo"),
// or the questionnaire if there isn't one yet.
export default function FoodProfilePage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [profile, setProfile] = useState(undefined);

  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    loadFoodProfile(user?.uid || "").then((value) => {
      if (!cancelled) setProfile(value || null);
    });
    return () => {
      cancelled = true;
    };
  }, [loading, user?.uid]);

  const leave = () => {
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.replace("/profile");
  };

  if (profile === undefined) return <div style={{ minHeight: "100dvh", background: "#0a0a0b" }} />;
  return <FoodProfileFlow initialProfile={profile} onDone={leave} onSkip={leave} context="settings" />;
}

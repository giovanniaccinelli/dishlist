"use client";

import { useEffect } from "react";
import { useAuth } from "../app/lib/auth";
import { syncFoodProfileAfterSignIn } from "../app/lib/foodProfile";

// After sign-in: upload a food profile answered as a guest and apply the follows /
// first-dish save chosen during onboarding.
export default function FoodProfileSync() {
  const { user } = useAuth();
  useEffect(() => {
    if (!user?.uid) return;
    syncFoodProfileAfterSignIn(user.uid).catch(() => {});
  }, [user?.uid]);
  return null;
}

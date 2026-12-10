"use client";

import { collection, getDocs, limit as limitResults, query, where } from "firebase/firestore";
import { db } from "./firebase";
import { loadGoogleMaps } from "./googleMapsClient";
import { getRestaurantDistanceMeters, normalizeRestaurant } from "./restaurants";

const LOCATION_ENABLED_KEY = "dishlist:location-enabled";
const FRESH_POSITION_MAX_AGE_MS = 10 * 60 * 1000;

function locationAllowedBySettings() {
  if (typeof window === "undefined") return false;
  try {
    return (window.localStorage.getItem(LOCATION_ENABLED_KEY) || window.sessionStorage.getItem(LOCATION_ENABLED_KEY)) !== "0";
  } catch {
    return true;
  }
}

async function getPermissionState() {
  try {
    if (!navigator.permissions?.query) return null;
    const result = await navigator.permissions.query({ name: "geolocation" });
    return result?.state || null;
  } catch {
    return null;
  }
}

// Where the user is right now (not the 30-day cached position used for the map),
// because "nearby restaurants" must mean the restaurant they're sitting in.
// Only shows the system prompt when allowPrompt is true (restaurant uploads).
export async function getFreshPosition({ allowPrompt = false, timeoutMs = 7000 } = {}) {
  if (typeof navigator === "undefined" || !navigator.geolocation || !locationAllowedBySettings()) return null;
  const permission = await getPermissionState();
  if (permission === "denied") return null;
  if (permission !== "granted" && !allowPrompt) return null;
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          lat: Number(position.coords.latitude),
          lng: Number(position.coords.longitude),
          accuracy: Number(position.coords.accuracy || 0),
          timestamp: Number(position.timestamp || Date.now()),
        }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: FRESH_POSITION_MAX_AGE_MS }
    );
  });
}

function formatDistance(meters) {
  if (!Number.isFinite(meters)) return "";
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  return `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km`;
}

// Closest restaurants/bars/cafes to a position (Google Places, same key as the picker).
export async function getNearbyRestaurants(position, max = 5) {
  if (!Number.isFinite(position?.lat) || !Number.isFinite(position?.lng)) return [];
  try {
    const google = await loadGoogleMaps();
    const service = new google.maps.places.PlacesService(document.createElement("div"));
    const center = new google.maps.LatLng(position.lat, position.lng);
    const results = await new Promise((resolve) => {
      service.nearbySearch(
        { location: center, rankBy: google.maps.places.RankBy.DISTANCE, type: "restaurant" },
        (places, status) => {
          resolve(status === google.maps.places.PlacesServiceStatus.OK && Array.isArray(places) ? places : []);
        }
      );
    });
    return results.slice(0, max).map((place) => {
      const lat = place.geometry?.location?.lat?.();
      const lng = place.geometry?.location?.lng?.();
      const meters = getRestaurantDistanceMeters({ lat: position.lat, lng: position.lng }, { lat, lng });
      return {
        placeId: place.place_id,
        name: place.name,
        subtitle: [formatDistance(meters), place.vicinity].filter(Boolean).join(" · "),
        source: "nearby",
        restaurant: null, // full details are fetched by the picker on tap
      };
    }).filter((item) => item.placeId && item.name);
  } catch (error) {
    console.warn("Nearby restaurants unavailable:", error?.message || error);
    return [];
  }
}

function createdAtMs(dish) {
  const value = dish?.createdAt;
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.seconds === "number") return value.seconds * 1000;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

// The restaurants the user posted from most recently, newest first, no duplicates.
export async function getRecentRestaurants(userId, max = 5) {
  if (!userId) return [];
  try {
    const snap = await getDocs(query(collection(db, "dishes"), where("owner", "==", userId), limitResults(150)));
    const dishes = snap.docs.map((doc) => doc.data() || {}).sort((a, b) => createdAtMs(b) - createdAtMs(a));
    const seen = new Set();
    const recents = [];
    for (const dish of dishes) {
      const restaurant = normalizeRestaurant(dish.restaurant);
      if (!restaurant || seen.has(restaurant.placeId)) continue;
      seen.add(restaurant.placeId);
      recents.push({
        placeId: restaurant.placeId,
        name: restaurant.name,
        subtitle: restaurant.city || restaurant.address || "",
        source: "recent",
        restaurant,
      });
      if (recents.length >= max) break;
    }
    return recents;
  } catch (error) {
    console.warn("Recent restaurants unavailable:", error?.message || error);
    return [];
  }
}

// Nearby first (where you are now), then recent ones not already listed.
export function mergeRestaurantSuggestions(nearby = [], recent = [], max = 7) {
  const seen = new Set();
  const merged = [];
  [...nearby, ...recent].forEach((item) => {
    if (!item?.placeId || seen.has(item.placeId) || merged.length >= max) return;
    seen.add(item.placeId);
    merged.push(item);
  });
  return merged;
}

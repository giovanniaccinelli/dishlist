"use client";

import { createElement, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarCheck, Check, Funnel, MapPin, Search, ShoppingBag, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { renderToStaticMarkup } from "react-dom/server";
import { loadGoogleMaps } from "../app/lib/googleMapsClient";
import { hasDishMedia } from "../app/lib/dishContent";
import { DEFAULT_DISH_IMAGE, getDishImageUrl } from "../app/lib/dishImage";
import { getFollowingForUser } from "../app/lib/firebaseHelpers";
import { getRestaurantDistanceMeters } from "../app/lib/restaurants";
import { useAuth } from "../app/lib/auth";
import DishRatingBadge from "./DishRatingBadge";
import { useLanguage } from "./LanguageProvider";
import { useClaudeUIEnabled } from "../app/lib/claudeUI";
import { setSessionPageCache } from "../app/lib/sessionPageCache";
import { RatingStars } from "./RatingStars";
import { TAG_OPTIONS } from "../app/lib/tags";
import { TAG_DECOR } from "../app/lib/tagDecor";
import { hapticSelection } from "../app/lib/haptics";
import { getRestaurantCategory, normalizeRestaurantCategoryId, RESTAURANT_CATEGORY_OPTIONS } from "../app/lib/restaurantCategories";

const clampSiny = (value) => Math.min(Math.max(value, -0.9999), 0.9999);

function projectLatLng({ lat, lng }, zoom) {
  const worldSize = 256 * Math.pow(2, zoom);
  const siny = clampSiny(Math.sin((lat * Math.PI) / 180));
  return {
    x: ((lng + 180) / 360) * worldSize,
    y: (0.5 - Math.log((1 + siny) / (1 - siny)) / (4 * Math.PI)) * worldSize,
  };
}

function unprojectLatLng({ x, y }, zoom) {
  const worldSize = 256 * Math.pow(2, zoom);
  const lng = (x / worldSize) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / worldSize;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lng };
}

function getOffsetCenter(group, zoom, verticalOffsetPx = 0) {
  if (!Number.isFinite(group?.lat) || !Number.isFinite(group?.lng)) return null;
  if (!verticalOffsetPx) return { lat: group.lat, lng: group.lng };
  const point = projectLatLng({ lat: group.lat, lng: group.lng }, zoom);
  return unprojectLatLng({ x: point.x, y: point.y + verticalOffsetPx }, zoom);
}

function easeOutCubic(value) {
  return 1 - Math.pow(1 - value, 3);
}

function getMapCenterLiteral(map) {
  const center = map?.getCenter?.();
  if (!center) return null;
  return { lat: center.lat(), lng: center.lng() };
}

function formatRestaurantPlaceLine(group = {}) {
  const explicitCity = String(group.city || group.locality || group.town || "").trim();
  const explicitCountry = String(group.country || group.countryName || "").trim();
  if (explicitCity && explicitCountry) return `${explicitCity}, ${explicitCountry}`;
  if (explicitCity) return explicitCity;

  const parts = String(group.address || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (!parts.length) return "Pinned restaurant";

  const country = explicitCountry || parts[parts.length - 1] || "";
  const cleanedParts = parts
    .slice(0, -1)
    .map((part) =>
      part
        .replace(/\b\d{3,}(?:[-\s]\d+)?\b/g, "")
        .replace(/\b[A-Z]{1,3}\d[A-Z\d]?\s*\d[A-Z]{2}\b/gi, "")
        .replace(/\b[A-Z]{2,3}\b/g, "")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter(Boolean);
  let city = cleanedParts[cleanedParts.length - 1] || "";
  if (city && /\d/.test(city)) city = "";
  if (!city && parts.length >= 3) {
    city = parts[parts.length - 3]
      .replace(/\b\d{3,}(?:[-\s]\d+)?\b/g, "")
      .replace(/\b[A-Z]{2,3}\b/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }
  if (/\b(st|street|road|rd|avenue|ave|boulevard|blvd|drive|dr|lane|ln|way|via|viale|piazza|p\.za|corso|rue|calle|av\.?)\b/i.test(city)) {
    city = "";
  }
  if (!city) return country || "Pinned restaurant";
  return country && country !== city ? `${city}, ${country}` : city;
}

function getRestaurantGoogleMapsUrl(group = {}) {
  const explicitUrl = String(group.googleMapsUrl || group.googleMapsURL || "").trim();
  if (explicitUrl) return explicitUrl;
  const placeId = String(group.placeId || "").trim();
  const name = String(group.name || "").trim();
  const address = String(group.address || "").trim();
  const lat = Number(group.lat);
  const lng = Number(group.lng);
  if (placeId) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name || address || "Restaurant")}&query_place_id=${encodeURIComponent(placeId)}`;
  }
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
  }
  if (name || address) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([name, address].filter(Boolean).join(", "))}`;
  }
  return "";
}

function getRestaurantReservationUrl(group = {}) {
  return String(group.reservationUrl || group.reserveUrl || group.bookingUrl || group.diningReservationUrl || "").trim();
}

function getRestaurantOrderUrl(group = {}) {
  return String(group.orderUrl || group.orderOnlineUrl || group.foodOrderingUrl || group.deliveryUrl || group.takeoutUrl || "").trim();
}

const TAG_ORDER_INDEX = new Map(TAG_OPTIONS.map((tag, index) => [tag, index]));
const RESTAURANT_CATEGORY_ORDER_INDEX = new Map(RESTAURANT_CATEGORY_OPTIONS.map((category, index) => [category.id, index]));
const USER_LOCATION_MAP_ZOOM = 7;
const RESTAURANT_TAG_PIN_THEME = {
  fit: { fill: "#1FA463", stroke: "#0B5A36" },
  "high protein": { fill: "#C66A22", stroke: "#70320F" },
  veg: { fill: "#278F68", stroke: "#0D5440" },
  vegan: { fill: "#21A55A", stroke: "#0B5C34" },
  light: { fill: "#2A9D97", stroke: "#135C58" },
  easy: { fill: "#F5B700", stroke: "#8A6700" },
  quick: { fill: "#219B8E", stroke: "#0D5952" },
  fancy: { fill: "#B94C86", stroke: "#672947" },
  comfort: { fill: "#BD8E24", stroke: "#67490D" },
  "carb heavy": { fill: "#C97828", stroke: "#6E3C0E" },
  "low carb": { fill: "#2179B8", stroke: "#12496F" },
  spicy: { fill: "#C83C35", stroke: "#691715" },
  "late night": { fill: "#5F64C8", stroke: "#303477" },
  cheat: { fill: "#C83E62", stroke: "#702137" },
  budget: { fill: "#779C2D", stroke: "#3E5512" },
  premium: { fill: "#B99A27", stroke: "#67530F" },
  summer: { fill: "#CC6D25", stroke: "#71370E" },
  winter: { fill: "#3C7CC8", stroke: "#214878" },
  gourmet: { fill: "#8D68D4", stroke: "#432B78" },
  "date night": { fill: "#A84AB8", stroke: "#5D2767" },
  pasta: { fill: "#D39A25", stroke: "#72500E" },
  italian: { fill: "#2C9E56", stroke: "#7A241D" },
  ethnic: { fill: "#2E79BC", stroke: "#184979" },
  seafood: { fill: "#1E99B4", stroke: "#0E5364" },
  aesthetic: { fill: "#C5579B", stroke: "#6F2E58" },
  fresh: { fill: "#259B70", stroke: "#0F5841" },
  asian: { fill: "#C84843", stroke: "#71201C" },
  fried: { fill: "#C66A22", stroke: "#70320F" },
  delivery: { fill: "#2E86BC", stroke: "#175172" },
  dessert: { fill: "#B94C86", stroke: "#672947" },
  american: { fill: "#456EC2", stroke: "#742120" },
  rice: { fill: "#C7A72F", stroke: "#6F5A12" },
  "fast food": { fill: "#C83E62", stroke: "#702137" },
};

function getRestaurantTagPinTheme(tag = "") {
  const category = getRestaurantCategory(tag);
  if (category) return { fill: category.fill, stroke: category.stroke };
  return RESTAURANT_TAG_PIN_THEME[String(tag || "").trim().toLowerCase()] || null;
}

function extractDecorColor(className = "") {
  const hexMatch = String(className).match(/text-\[(#[0-9A-Fa-f]{3,8})\]/);
  if (hexMatch?.[1]) return hexMatch[1];
  if (String(className).includes("text-black")) return "#111111";
  if (String(className).includes("text-white")) return "#FFFFFF";
  return "#111111";
}

function getDominantRestaurantTag(group = {}) {
  const categoryCounts = new Map();
  for (const dish of Array.isArray(group?.dishes) ? group.dishes : []) {
    const category = normalizeRestaurantCategoryId(dish?.restaurantPrimaryCategory || dish?.restaurantCategory);
    if (!category) continue;
    categoryCounts.set(category, (categoryCounts.get(category) || 0) + 1);
  }
  if (categoryCounts.size) {
    let winner = "";
    let winnerCount = -1;
    let winnerOrder = Number.POSITIVE_INFINITY;
    for (const [category, count] of categoryCounts.entries()) {
      const order = RESTAURANT_CATEGORY_ORDER_INDEX.get(category) ?? Number.POSITIVE_INFINITY;
      if (count > winnerCount || (count === winnerCount && order < winnerOrder)) {
        winner = category;
        winnerCount = count;
        winnerOrder = order;
      }
    }
    if (winner) return winner;
  }
  const counts = new Map();
  for (const dish of Array.isArray(group?.dishes) ? group.dishes : []) {
    const tags = Array.isArray(dish?.tags) ? dish.tags : [];
    for (const rawTag of tags) {
      const tag = String(rawTag || "").trim().toLowerCase();
      if (!TAG_ORDER_INDEX.has(tag)) continue;
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  let winner = "";
  let winnerCount = -1;
  let winnerOrder = Number.POSITIVE_INFINITY;
  for (const [tag, count] of counts.entries()) {
    const order = TAG_ORDER_INDEX.get(tag) ?? Number.POSITIVE_INFINITY;
    if (count > winnerCount || (count === winnerCount && order < winnerOrder)) {
      winner = tag;
      winnerCount = count;
      winnerOrder = order;
    }
  }
  return winner || "";
}

function groupMatchesRestaurantCategory(group = {}, categoryId = "") {
  const normalizedCategory = normalizeRestaurantCategoryId(categoryId);
  if (!normalizedCategory) return true;
  return (Array.isArray(group?.dishes) ? group.dishes : []).some((dish) => {
    const dishCategory = normalizeRestaurantCategoryId(dish?.restaurantPrimaryCategory || dish?.restaurantCategory);
    if (dishCategory) return dishCategory === normalizedCategory;
    return (Array.isArray(dish?.tags) ? dish.tags : []).some((tag) => normalizeRestaurantCategoryId(tag) === normalizedCategory);
  });
}

function getRestaurantTagIconMarkup(tag = "") {
  const normalizedTag = String(tag || "").trim().toLowerCase();
  const category = getRestaurantCategory(normalizedTag);
  const decor = category || TAG_DECOR[normalizedTag];
  const Icon = decor?.icon;
  if (!Icon) return null;
  const iconMarkup = renderToStaticMarkup(
    createElement(Icon, {
      className: "",
      strokeWidth: 1.95,
    })
  ).replace("<svg ", `<svg width="23" height="23" style="display:block;color:#111111" `);
  const iconColor = extractDecorColor(decor?.iconClass);
  if (!iconMarkup || iconMarkup.includes("undefined") || iconMarkup.includes("NaN")) return null;
  return iconMarkup.replace(`style="display:block;color:${iconColor};filter:drop-shadow(0 1px 1px rgba(0,0,0,0.28))" `, `style="display:block;color:#111111" `);
}

const getRestaurantPinSvgMarkup = (
  strokeColor = "white",
  fillColor = "#E64646",
  showDefaultSymbol = true
) => `
<svg width="46" height="54" viewBox="0 0 46 54" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M23 52C23 52 41 33.65 41 20.25C41 9.95 32.94 2.5 23 2.5C13.06 2.5 5 9.95 5 20.25C5 33.65 23 52 23 52Z" fill="${fillColor}"/>
  <path d="M23 52C23 52 41 33.65 41 20.25C41 9.95 32.94 2.5 23 2.5C13.06 2.5 5 9.95 5 20.25C5 33.65 23 52 23 52Z" stroke="${strokeColor}" stroke-width="2.35"/>
  ${showDefaultSymbol ? '<circle cx="23" cy="20.5" r="12.4" fill="#111111"/>' : ""}
  ${showDefaultSymbol ? `<g transform="translate(15.35 12.9) scale(0.66)" stroke="white" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 2v6"/>
    <path d="M5 2v6"/>
    <path d="M7 2v6"/>
    <path d="M3 8c0 1.1.9 2 2 2s2-.9 2-2"/>
    <path d="M5 10v12"/>
    <path d="M19 2c-2.8 1.6-4 4.1-4 7.5V13h4"/>
    <path d="M19 2v20"/>
  </g>` : ""}
</svg>`;

const getRestaurantPinSvg = (
  strokeColor = "white",
  fillColor = "#E64646",
  showDefaultSymbol = true
) => encodeURIComponent(getRestaurantPinSvgMarkup(strokeColor, fillColor, showDefaultSymbol));

function getRestaurantMarkerIcon(markerTone = "default", { showDefaultSymbol = true } = {}) {
  if (typeof window === "undefined" || !window.google?.maps) return undefined;
  const selected = markerTone === "selected";
  const strokeColor = selected ? "#F2C94C" : markerTone === "own" ? "#2BD36B" : markerTone === "followed" ? "#E4B43F" : "#3A1A1A";
  const fillColor = selected ? "#F2C94C" : markerTone === "own" ? "#12351F" : markerTone === "followed" ? "#332B10" : "#E64646";
  return {
    url: `data:image/svg+xml;charset=UTF-8,${getRestaurantPinSvg(strokeColor, fillColor, showDefaultSymbol)}`,
    scaledSize: new window.google.maps.Size(selected ? 40 : 36, selected ? 47 : 42),
    anchor: new window.google.maps.Point(selected ? 20 : 18, selected ? 47 : 42),
  };
}

function normalizeUserIds(values = []) {
  return new Set(
    (Array.isArray(values) ? values : [values])
      .flatMap((value) => {
        if (!value || typeof value !== "object") return [value];
        return [value.id, value.uid, value.userId, value.owner, value.ownerId, value.profileId];
      })
      .map((value) => String(value || "").trim())
      .filter(Boolean)
  );
}

function getMapUserIds(mapUser) {
  return [mapUser?.id, ...(Array.isArray(mapUser?.aliases) ? mapUser.aliases : [])]
    .map((value) => String(value || "").trim())
    .filter(Boolean);
}

function mapUserMatchesIdSet(mapUser, idSet) {
  return getMapUserIds(mapUser).some((id) => idSet.has(id));
}

function createFollowedAvatarOverlay({ map, position, users, onClick, lift = 44, claudePinSize = 0 }) {
  if (typeof window === "undefined" || !window.google?.maps || !users?.length) return null;
  const overlay = new window.google.maps.OverlayView();
  let node = null;

  overlay.onAdd = function onAdd() {
    node = document.createElement("button");
    node.type = "button";
    node.setAttribute("aria-label", "Open restaurant");
    node.style.position = "absolute";
    node.style.display = "flex";
    node.style.alignItems = "center";
    node.style.justifyContent = "center";
    node.style.gap = "0";
    node.style.padding = "0";
    node.style.border = "0";
    node.style.background = "transparent";
    node.style.cursor = "pointer";
    node.style.transform = claudePinSize
      ? `translate(${Math.round(claudePinSize * 0.2)}px, -${claudePinSize + 10}px)`
      : `translate(-50%, -100%) translateY(-${lift}px)`;
    node.style.zIndex = claudePinSize ? "40" : "4";
    node.addEventListener("click", onClick);

    users.slice(0, 3).forEach((user, index) => {
      const avatar = document.createElement(user.photoURL ? "img" : "span");
      avatar.style.width = "23px";
      avatar.style.height = "23px";
      avatar.style.borderRadius = "999px";
      avatar.style.border = "0";
      avatar.style.background = "#111111";
      avatar.style.color = "white";
      avatar.style.boxShadow = claudePinSize ? "0 0 0 1.5px #ffffff, 0 1px 3px rgba(0,0,0,0.25)" : "0 5px 12px rgba(0,0,0,0.24)";
      if (claudePinSize) {
        avatar.style.width = "16px";
        avatar.style.height = "16px";
        avatar.style.fontSize = "8px";
      }
      avatar.style.objectFit = "cover";
      avatar.style.display = "flex";
      avatar.style.alignItems = "center";
      avatar.style.justifyContent = "center";
      avatar.style.fontSize = "10px";
      avatar.style.fontWeight = "800";
      if (index > 0) avatar.style.marginLeft = claudePinSize ? "-5px" : "-7px";
      if (user.photoURL) {
        avatar.src = user.photoURL;
        avatar.alt = user.name || "User";
      } else {
        avatar.textContent = (user.name || "U").slice(0, 1).toUpperCase();
      }
      node.appendChild(avatar);
    });

    this.getPanes()?.overlayMouseTarget.appendChild(node);
  };

  overlay.draw = function draw() {
    if (!node) return;
    const projection = this.getProjection();
    if (!projection) return;
    const point = projection.fromLatLngToDivPixel(new window.google.maps.LatLng(position.lat, position.lng));
    if (!point) return;
    node.style.left = `${point.x}px`;
    node.style.top = `${point.y}px`;
  };

  overlay.onRemove = function onRemove() {
    if (node) {
      node.removeEventListener("click", onClick);
      node.remove();
      node = null;
    }
  };

  overlay.setMap(map);
  return overlay;
}

function createRestaurantPinOverlay({
  map,
  position,
  markerTone = "default",
  tagMarkup = null,
  tagTheme = null,
  title = "",
  selected = false,
  onClick,
  claude = false,
  photoUrl = "",
  savedPin = false,
}) {
  if (typeof window === "undefined" || !window.google?.maps) return null;
  const overlay = new window.google.maps.OverlayView();
  let node = null;
  let clickHandler = null;

  overlay.onAdd = function onAdd() {
    if (claude) {
      // Claude version: round photo pin with a coloured ring and a small tail.
      const size = selected ? 52 : 40;
      const ring = selected
        ? "#ffffff"
        : markerTone === "saved"
          ? "#38bdf8"
          : markerTone === "own"
            ? "#2bd36b"
            : markerTone === "followed"
              ? "#ffb020"
              : (tagTheme?.fill || "#e64646");
      node = document.createElement("button");
      node.type = "button";
      node.setAttribute("aria-label", title || "Open restaurant");
      if (title) node.title = title;
      Object.assign(node.style, {
        position: "absolute",
        width: `${size}px`,
        height: `${size + 8}px`,
        padding: "0",
        border: "0",
        background: "transparent",
        cursor: "pointer",
        transform: "translate(-50%, -100%)",
        zIndex: String(selected ? 30 : 12),
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
      });
      const bubble = document.createElement("div");
      Object.assign(bubble.style, {
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: "999px",
        padding: selected ? "3px" : "2.5px",
        background: ring,
        boxShadow: selected
          ? "0 0 0 4px rgba(255,255,255,0.28), 0 3px 8px rgba(0,0,0,0.3)"
          : "0 2px 5px rgba(0,0,0,0.28)",
        boxSizing: "border-box",
        pointerEvents: "none",
      });
      const inner = document.createElement("div");
      Object.assign(inner.style, {
        width: "100%",
        height: "100%",
        borderRadius: "999px",
        background: "#111114",
        backgroundSize: "cover",
        backgroundPosition: "center",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "#fff",
        overflow: "hidden",
      });
      if (photoUrl) {
        inner.style.backgroundImage = `url("${photoUrl.replace(/"/g, "%22")}")`;
      } else if (tagMarkup) {
        inner.innerHTML = tagMarkup.replace('width="23"', 'width="18"').replace('height="23"', 'height="18"').replace("color:#111111", "color:#ffffff");
      } else {
        inner.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>';
      }
      bubble.appendChild(inner);
      if (savedPin) {
        // Saved-only place (you saved a dish there, never posted from it): blue ring + bookmark badge.
        bubble.style.position = "relative";
        bubble.style.boxShadow = selected
          ? bubble.style.boxShadow
          : "0 0 0 3px rgba(56,189,248,0.28), 0 2px 6px rgba(0,0,0,0.3)";
        const badge = document.createElement("div");
        Object.assign(badge.style, {
          position: "absolute",
          top: "-5px",
          right: "-5px",
          width: "18px",
          height: "18px",
          borderRadius: "999px",
          background: "#38bdf8",
          border: "2px solid #0b0b0d",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxSizing: "border-box",
        });
        badge.innerHTML = '<svg width="9" height="9" viewBox="0 0 24 24" fill="#0b0b0d" stroke="#0b0b0d" stroke-width="2.4" stroke-linejoin="round"><path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>';
        bubble.appendChild(badge);
      }
      const tail = document.createElement("div");
      Object.assign(tail.style, {
        width: "0",
        height: "0",
        marginTop: "-2px",
        borderLeft: "6px solid transparent",
        borderRight: "6px solid transparent",
        borderTop: `8px solid ${ring}`,
        pointerEvents: "none",
      });
      node.appendChild(bubble);
      node.appendChild(tail);
      clickHandler = () => onClick?.();
      node.addEventListener("click", clickHandler);
      this.getPanes()?.overlayMouseTarget.appendChild(node);
      return;
    }
    const width = selected ? 40 : 36;
    const height = selected ? 47 : 42;
    const strokeColor =
      markerTone === "selected"
        ? (tagTheme?.stroke || "#D9A500")
        : markerTone === "own"
          ? "#2BD36B"
          : markerTone === "followed"
            ? "#F2C94C"
            : (tagTheme?.stroke || "white");
    const fillColor = tagTheme?.fill || (markerTone === "selected" ? "#F2C94C" : markerTone === "own" ? "#12351F" : markerTone === "followed" ? "#332B10" : "#E64646");
    const showDefaultSymbol = !tagMarkup;

    node = document.createElement("button");
    node.type = "button";
    node.setAttribute("aria-label", title || "Open restaurant");
    if (title) node.title = title;
    node.style.position = "absolute";
    node.style.width = `${width}px`;
    node.style.height = `${height}px`;
    node.style.display = "flex";
    node.style.alignItems = "center";
    node.style.justifyContent = "center";
    node.style.padding = "0";
    node.style.border = "0";
    node.style.background = "transparent";
    node.style.cursor = "pointer";
    node.style.transform = "translate(-50%, -100%)";
    node.style.zIndex = String(selected ? 30 : 12);

    const pin = document.createElement("div");
    pin.style.position = "relative";
    pin.style.width = `${width}px`;
    pin.style.height = `${height}px`;
    pin.style.filter = "drop-shadow(0 2px 2px rgba(0,0,0,0.24))";
    pin.style.pointerEvents = "none";
    pin.innerHTML = getRestaurantPinSvgMarkup(strokeColor, fillColor, showDefaultSymbol)
      .replace("<svg ", `<svg width="${width}" height="${height}" style="display:block" `);

    if (tagMarkup) {
      const iconSize = selected ? 18 : 16;
      const iconWrap = document.createElement("div");
      iconWrap.style.position = "absolute";
      iconWrap.style.left = "50%";
      iconWrap.style.top = selected ? "8px" : "7px";
      iconWrap.style.width = `${iconSize}px`;
      iconWrap.style.height = `${iconSize}px`;
      iconWrap.style.transform = "translate(-50%, 0)";
      iconWrap.style.display = "flex";
      iconWrap.style.alignItems = "center";
      iconWrap.style.justifyContent = "center";
      iconWrap.style.pointerEvents = "none";
      iconWrap.innerHTML = tagMarkup
        .replace('width="23"', `width="${iconSize}"`)
        .replace('height="23"', `height="${iconSize}"`);
      pin.appendChild(iconWrap);
    }

    node.appendChild(pin);
    clickHandler = () => onClick?.();
    node.addEventListener("click", clickHandler);
    this.getPanes()?.overlayMouseTarget.appendChild(node);
  };

  overlay.draw = function draw() {
    if (!node) return;
    const projection = this.getProjection();
    if (!projection) return;
    const point = projection.fromLatLngToDivPixel(new window.google.maps.LatLng(position.lat, position.lng));
    if (!point) return;
    node.style.left = `${point.x}px`;
    node.style.top = `${point.y}px`;
  };

  overlay.onRemove = function onRemove() {
    if (node) {
      if (clickHandler) node.removeEventListener("click", clickHandler);
      node.remove();
      node = null;
      clickHandler = null;
    }
  };

  overlay.setMap(map);
  return overlay;
}

function Avatar({ user }) {
  if (!user) return null;
  if (user.photoURL) {
    return (
      <img
        src={user.photoURL}
        alt={user.name || "User"}
        className="h-8 w-8 rounded-full object-cover border border-black/10"
      />
    );
  }
  return (
    <div className="flex h-8 w-8 items-center justify-center rounded-full border border-black/10 bg-[#F6F1E8] text-xs font-semibold text-black/65">
      {(user.name || "U").slice(0, 1).toUpperCase()}
    </div>
  );
}

export default function RestaurantMapView({
  groups = [],
  emptyTitle = "No restaurant dishes yet",
  emptyText = "Nothing pinned here yet.",
  dishHrefBuilder,
  onDishSelect,
  initialSelectedPlaceId = "",
  className = "",
  showSearch = true,
  embedded = false,
  onMapClick = null,
  currentLocation = null,
  enableFollowingFilter = false,
  enableSavedFilter = false,
  claudeFrame = false,
  claudeTopAction = null,
  hideAvatars = false,
}) {
  const router = useRouter();
  const claudeUI = useClaudeUIEnabled();
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const searchInputRef = useRef(null);
  const mapNodeRef = useRef(null);
  const mapRef = useRef(null);
  const sheetRef = useRef(null);
  const carouselTrackRef = useRef(null);
  const markersRef = useRef([]);
  const mapGestureUntilRef = useRef(0);
  const autocompleteServiceRef = useRef(null);
  const placesServiceRef = useRef(null);
  const requestRef = useRef(0);
  const centeredOnLocationRef = useRef("");
  const [mapState, setMapState] = useState("loading");
  const [selectedPlaceId, setSelectedPlaceId] = useState("");
  const [query, setQuery] = useState("");
  const [predictions, setPredictions] = useState([]);
  const [searchFocused, setSearchFocused] = useState(false);
  const [loadingPredictions, setLoadingPredictions] = useState(false);
  const [sheetDirection, setSheetDirection] = useState(0);
  const [followingIds, setFollowingIds] = useState([]);
  const [restaurantCardHeight, setRestaurantCardHeight] = useState(0);
  const [carouselStepPx, setCarouselStepPx] = useState(0);
  const [carouselAnchorPlaceId, setCarouselAnchorPlaceId] = useState("");
  const [carouselDragX, setCarouselDragX] = useState(0);
  const [carouselDragging, setCarouselDragging] = useState(false);
  const [restaurantFilter, setRestaurantFilter] = useState("all");
  const [categoryFilterOpen, setCategoryFilterOpen] = useState(false);
  const [restaurantCategoryFilter, setRestaurantCategoryFilter] = useState("");
  const swipeStartRef = useRef(null);
  const carouselTapRef = useRef(null);
  const carouselDragRef = useRef(null);
  const carouselPendingGroupRef = useRef(null);
  const carouselSilentResetRef = useRef(false);
  const cardSwipeHandledUntilRef = useRef(0);
  const cameraAnimationRef = useRef(0);
  const useRestaurantCarousel = !embedded;
  const followingIdSet = useMemo(() => normalizeUserIds(followingIds), [followingIds]);
  const ownIdSet = useMemo(() => normalizeUserIds([user?.uid, user?.id, user?.userId]), [user?.id, user?.uid, user?.userId]);
  const displayedGroups = useMemo(() => {
    const categoryFiltered = groups.filter((group) => groupMatchesRestaurantCategory(group, restaurantCategoryFilter));
    if (enableSavedFilter && restaurantFilter === "saved") return categoryFiltered.filter((group) => group.savedOnly);
    if (!enableFollowingFilter || restaurantFilter !== "following") return categoryFiltered;
    return categoryFiltered.filter((group) =>
      (group.users || []).some((groupUser) => mapUserMatchesIdSet(groupUser, followingIdSet))
    );
  }, [enableFollowingFilter, enableSavedFilter, followingIdSet, groups, restaurantCategoryFilter, restaurantFilter]);

  const animateMapCamera = (center, zoom, { duration = 520 } = {}) => {
    const map = mapRef.current;
    if (!map || !center || !Number.isFinite(center.lat) || !Number.isFinite(center.lng) || !Number.isFinite(zoom)) return;
    const startCenter = getMapCenterLiteral(map) || center;
    const startZoom = Number(map.getZoom?.() || zoom);
    const animationId = cameraAnimationRef.current + 1;
    cameraAnimationRef.current = animationId;
    const startedAt = performance.now();

    const step = (now) => {
      if (cameraAnimationRef.current !== animationId) return;
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = easeOutCubic(progress);
      const nextCenter = {
        lat: startCenter.lat + (center.lat - startCenter.lat) * eased,
        lng: startCenter.lng + (center.lng - startCenter.lng) * eased,
      };
      const nextZoom = startZoom + (zoom - startZoom) * eased;
      if (typeof map.moveCamera === "function") {
        map.moveCamera({ center: nextCenter, zoom: nextZoom });
      } else {
        map.setCenter(nextCenter);
        map.setZoom(nextZoom);
      }
      if (progress < 1) {
        window.requestAnimationFrame(step);
      } else {
        map.setCenter(center);
        map.setZoom(zoom);
      }
    };

    window.requestAnimationFrame(step);
  };

  const focusMapOnGroup = (group, { keepAboveSheet = false } = {}) => {
    if (!mapRef.current || !group || !Number.isFinite(group.lat) || !Number.isFinite(group.lng)) return;
    const currentZoom = mapRef.current.getZoom?.() || 0;
    const nextZoom = currentZoom < 14 ? 14 : currentZoom;
    if (!keepAboveSheet) {
      animateMapCamera({ lat: group.lat, lng: group.lng }, nextZoom);
      return;
    }
    const adjust = () => {
      const mapRect = mapNodeRef.current?.getBoundingClientRect?.();
      const sheetRect = sheetRef.current?.getBoundingClientRect?.();
      if (!mapRect?.height || !sheetRect?.height) {
        mapRef.current?.setCenter({ lat: group.lat, lng: group.lng });
        return;
      }
      const sheetTop = Math.max(0, sheetRect.top - mapRect.top);
      const desiredPinY = Math.max(embedded ? 34 : 56, sheetTop - (embedded ? 96 : 28));
      const verticalOffsetPx = Math.max(0, mapRect.height / 2 - desiredPinY);
      const center = getOffsetCenter(group, nextZoom, verticalOffsetPx) || { lat: group.lat, lng: group.lng };
      animateMapCamera(center, nextZoom);
    };
    window.requestAnimationFrame(adjust);
    window.setTimeout(adjust, 260);
  };

  const selectedGroup = useMemo(() => {
    if (selectedPlaceId === "__none__") return null;
    if (!selectedPlaceId) return null;
    return displayedGroups.find((group) => group.placeId === selectedPlaceId) || displayedGroups[0] || null;
  }, [displayedGroups, selectedPlaceId]);
  const carouselGroups = useMemo(() => {
    if (!useRestaurantCarousel || !displayedGroups.length) return displayedGroups;
    const anchor = displayedGroups.find((group) => group.placeId === carouselAnchorPlaceId) || selectedGroup || displayedGroups[0];
    return [...displayedGroups].sort((a, b) => {
      if (a.placeId === anchor.placeId) return -1;
      if (b.placeId === anchor.placeId) return 1;
      const distanceDiff = getRestaurantDistanceMeters(anchor, a) - getRestaurantDistanceMeters(anchor, b);
      if (distanceDiff !== 0) return distanceDiff;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
  }, [carouselAnchorPlaceId, displayedGroups, selectedGroup, useRestaurantCarousel]);
  const selectedGroupUsers = useMemo(() => {
    const users = Array.isArray(selectedGroup?.users) ? [...selectedGroup.users] : [];
    return users.sort((a, b) => {
      const aFollowed = mapUserMatchesIdSet(a, followingIdSet) ? 1 : 0;
      const bFollowed = mapUserMatchesIdSet(b, followingIdSet) ? 1 : 0;
      if (aFollowed !== bFollowed) return bFollowed - aFollowed;
      const aOwn = mapUserMatchesIdSet(a, ownIdSet) ? 1 : 0;
      const bOwn = mapUserMatchesIdSet(b, ownIdSet) ? 1 : 0;
      if (aOwn !== bOwn) return bOwn - aOwn;
      return String(a?.name || "").localeCompare(String(b?.name || ""));
    });
  }, [followingIdSet, ownIdSet, selectedGroup?.users]);
  const selectedGroupDishes = useMemo(() => {
    if (!selectedGroupUsers.length) return [];
    return selectedGroupUsers
      .flatMap((groupUser) =>
        (groupUser.dishes || []).map((dish) => ({
          dish,
          user: groupUser,
        }))
      )
      .filter((item) => item.dish?.id);
  }, [selectedGroupUsers]);
  const selectedDishUsers = useMemo(
    () => selectedGroupUsers.filter((groupUser) => (groupUser.dishes || []).some((dish) => dish?.id)),
    [selectedGroupUsers]
  );
  const selectedGroupRating = useMemo(() => {
    const ratings = selectedGroupDishes
      .map((item) => Math.max(0, Math.min(5, Number(item.dish?.rating) || 0)))
      .filter((rating) => rating > 0);
    return ratings.length ? Math.round((ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length) * 2) / 2 : 0;
  }, [selectedGroupDishes]);

  useEffect(() => {
    if (!initialSelectedPlaceId) return;
    setSelectedPlaceId(initialSelectedPlaceId);
    if (useRestaurantCarousel) setCarouselAnchorPlaceId(initialSelectedPlaceId);
  }, [initialSelectedPlaceId, useRestaurantCarousel]);

  useEffect(() => {
    if (!user?.uid) {
      setFollowingIds([]);
      return undefined;
    }
    let cancelled = false;
    getFollowingForUser(user.uid, { force: true })
      .then((ids) => {
        if (!cancelled) setFollowingIds(Array.isArray(ids) ? ids : []);
      })
      .catch((error) => {
        console.error("Failed to load following for restaurant map:", error);
        if (!cancelled) setFollowingIds([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  useEffect(() => {
    focusMapOnGroup(selectedGroup, { keepAboveSheet: true });
  }, [selectedDishUsers.length, selectedGroup?.placeId]);

  useEffect(() => {
    if (!useRestaurantCarousel || !sheetRef.current) return undefined;
    const updateHeight = () => {
      const activeCard = sheetRef.current?.querySelector?.("[data-restaurant-active-card='true']");
      const nextHeight = Math.round(activeCard?.getBoundingClientRect?.().height || 0);
      if (nextHeight > 0) setRestaurantCardHeight(nextHeight);
    };
    updateHeight();
    const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateHeight) : null;
    const activeCard = sheetRef.current.querySelector?.("[data-restaurant-active-card='true']");
    if (resizeObserver && activeCard) resizeObserver.observe(activeCard);
    const timeout = window.setTimeout(updateHeight, 120);
    return () => {
      window.clearTimeout(timeout);
      resizeObserver?.disconnect();
    };
  }, [selectedDishUsers.length, selectedGroup?.placeId, useRestaurantCarousel]);

  useEffect(() => {
    let mounted = true;
    loadGoogleMaps()
      .then((google) => {
        if (!mounted) return;
        autocompleteServiceRef.current = new google.maps.places.AutocompleteService();
        placesServiceRef.current = new google.maps.places.PlacesService(document.createElement("div"));
        setMapState("ready");
      })
      .catch((error) => {
        console.warn("Map unavailable:", error);
        if (!mounted) return;
        setMapState("error");
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (mapState !== "ready") return;
    if (!searchFocused) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setPredictions([]);
      setLoadingPredictions(false);
      return;
    }

    const localMatches = displayedGroups
      .filter((group) => group.name?.toLowerCase().includes(trimmed.toLowerCase()))
      .slice(0, 4)
      .map((group) => ({
        place_id: group.placeId,
        description: group.address || group.name,
        structured_formatting: {
          main_text: group.name,
          secondary_text: group.address || "Pinned restaurant",
        },
      }));

    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setLoadingPredictions(true);

    const timeoutId = window.setTimeout(() => {
      autocompleteServiceRef.current?.getPlacePredictions(
        { input: trimmed },
        (results, status) => {
          if (requestRef.current !== requestId) return;
          const googleResults =
            status === window.google?.maps?.places?.PlacesServiceStatus?.OK && Array.isArray(results)
              ? results
              : [];
          const seen = new Set();
          const merged = [
            ...localMatches.map((item) => ({
              ...item,
              _pinnedGroup: displayedGroups.find((group) => group.placeId === item.place_id) || null,
            })),
            ...googleResults,
          ].filter((item) => {
            const key = item.place_id || item.description;
            if (!key || seen.has(key)) return false;
            seen.add(key);
            return true;
          });
          setPredictions(merged.slice(0, 6));
          setLoadingPredictions(false);
        }
      );
    }, 150);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [displayedGroups, mapState, query, searchFocused]);

  useEffect(() => {
    if (mapState !== "ready") return;
    if (!mapNodeRef.current) return;
    if (mapRef.current) return;

    mapRef.current = new window.google.maps.Map(mapNodeRef.current, {
      center:
        Number.isFinite(currentLocation?.lat) && Number.isFinite(currentLocation?.lng)
          ? { lat: currentLocation.lat, lng: currentLocation.lng }
          : { lat: 45.4642, lng: 9.19 },
      zoom:
        Number.isFinite(currentLocation?.lat) && Number.isFinite(currentLocation?.lng)
          ? USER_LOCATION_MAP_ZOOM
          : 5,
      disableDefaultUI: true,
      gestureHandling: "greedy",
      clickableIcons: false,
      keyboardShortcuts: false,
      styles: [
        {
          featureType: "poi.business",
          stylers: [{ visibility: "off" }],
        },
      ],
    });
    mapRef.current.addListener("dragstart", () => {
      mapGestureUntilRef.current = Date.now() + 450;
    });
    mapRef.current.addListener("zoom_changed", () => {
      mapGestureUntilRef.current = Date.now() + 650;
    });
    if (typeof onMapClick === "function") {
      mapRef.current.addListener("click", () => {
        if (Date.now() < mapGestureUntilRef.current) return;
        onMapClick();
      });
    }
  }, [currentLocation?.lat, currentLocation?.lng, mapState, onMapClick]);

  useEffect(() => {
    if (!mapRef.current || mapState !== "ready") return;

    markersRef.current.forEach((marker) => marker.setMap(null));
    markersRef.current = [];

    if (!displayedGroups.length) {
      setSelectedPlaceId("__none__");
      if (Number.isFinite(currentLocation?.lat) && Number.isFinite(currentLocation?.lng)) {
        animateMapCamera({ lat: currentLocation.lat, lng: currentLocation.lng }, USER_LOCATION_MAP_ZOOM);
      }
      return;
    }
    const bounds = new window.google.maps.LatLngBounds();
    displayedGroups.forEach((group) => {
      const position = { lat: group.lat, lng: group.lng };
      const followedUsers = (group.users || []).filter((groupUser) => mapUserMatchesIdSet(groupUser, followingIdSet));
      const ownUsers = (group.users || []).filter((groupUser) => mapUserMatchesIdSet(groupUser, ownIdSet));
      const hasFollowedUser = followedUsers.length > 0;
      const hasOwnUser = ownUsers.length > 0;
      const markerUsers = [...ownUsers, ...followedUsers.filter((groupUser) => !mapUserMatchesIdSet(groupUser, ownIdSet))];
      const selected = selectedPlaceId === group.placeId;
      const dominantTag = getDominantRestaurantTag(group);
      const tagMarkup = dominantTag ? getRestaurantTagIconMarkup(dominantTag) : null;
      const tagTheme = dominantTag ? getRestaurantTagPinTheme(dominantTag) : null;
      const marker = createRestaurantPinOverlay({
        map: mapRef.current,
        position,
        title: group.name,
        markerTone: selected ? "selected" : group.savedOnly ? "saved" : hasOwnUser ? "own" : hasFollowedUser ? "followed" : "default",
        tagMarkup,
        tagTheme,
        selected,
        claude: claudeUI,
        savedPin: Boolean(group.savedOnly),
        photoUrl: claudeUI ? (() => {
          const all = [
            ...(Array.isArray(group.dishes) ? group.dishes : []),
            ...(group.users || []).flatMap((groupUser) => groupUser.dishes || []),
          ];
          const withMedia = all.find((dish) => dish && hasDishMedia(dish));
          return withMedia ? getDishImageUrl(withMedia, "thumb") : "";
        })() : "",
        onClick: () => {
          if (Date.now() < mapGestureUntilRef.current) return;
          mapGestureUntilRef.current = Date.now() + 120;
          if (useRestaurantCarousel) setCarouselAnchorPlaceId(group.placeId);
          setSelectedPlaceId(group.placeId);
        },
      });
      if (marker) markersRef.current.push(marker);
      if (markerUsers.length && !hideAvatars) {
        const overlay = createFollowedAvatarOverlay({
          map: mapRef.current,
          position,
          users: markerUsers,
          claudePinSize: claudeUI ? (selected ? 52 : 40) : 0,
          onClick: () => {
            if (Date.now() < mapGestureUntilRef.current) return;
            mapGestureUntilRef.current = Date.now() + 120;
            if (useRestaurantCarousel) setCarouselAnchorPlaceId(group.placeId);
            setSelectedPlaceId(group.placeId);
          },
        });
        if (overlay) markersRef.current.push(overlay);
      }
      bounds.extend(position);
    });

    setSelectedPlaceId((current) => {
      if (current === "__none__") return current;
      return current && displayedGroups.some((group) => group.placeId === current) ? current : "__none__";
    });

    const highlightedGroup =
      (initialSelectedPlaceId && displayedGroups.find((group) => group.placeId === initialSelectedPlaceId)) ||
      (selectedPlaceId && selectedPlaceId !== "__none__" && displayedGroups.find((group) => group.placeId === selectedPlaceId));

    if (highlightedGroup) {
      focusMapOnGroup(highlightedGroup, { keepAboveSheet: Boolean(selectedPlaceId && selectedPlaceId !== "__none__") });
      return;
    }

    if (selectedPlaceId === "__none__") return;

    if (displayedGroups.length === 1) {
      focusMapOnGroup(displayedGroups[0], { keepAboveSheet: Boolean(selectedPlaceId && selectedPlaceId !== "__none__") });
      return;
    }

    if (Number.isFinite(currentLocation?.lat) && Number.isFinite(currentLocation?.lng)) {
      mapRef.current.setCenter({ lat: currentLocation.lat, lng: currentLocation.lng });
      mapRef.current.setZoom(USER_LOCATION_MAP_ZOOM);
      return;
    }

    mapRef.current.setCenter({ lat: 45.4642, lng: 9.19 });
    mapRef.current.setZoom(5);
  }, [claudeUI, hideAvatars, currentLocation?.lat, currentLocation?.lng, displayedGroups, followingIdSet, initialSelectedPlaceId, mapState, ownIdSet, selectedPlaceId, useRestaurantCarousel]);

  // "Salvati" on: frame the saved places, wherever they are.
  useEffect(() => {
    if (!enableSavedFilter || restaurantFilter !== "saved") return;
    if (!mapRef.current || mapState !== "ready" || !window.google?.maps) return;
    const points = displayedGroups.filter((group) => Number.isFinite(group.lat) && Number.isFinite(group.lng));
    if (!points.length) return;
    if (points.length === 1) {
      animateMapCamera({ lat: points[0].lat, lng: points[0].lng }, 14, { duration: 420 });
      return;
    }
    const bounds = new window.google.maps.LatLngBounds();
    points.forEach((group) => bounds.extend({ lat: group.lat, lng: group.lng }));
    mapRef.current.fitBounds(bounds, { top: 130, right: 50, bottom: 60, left: 50 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enableSavedFilter, restaurantFilter, mapState]);

  useEffect(() => {
    if (!mapRef.current || mapState !== "ready") return;
    if (!Number.isFinite(currentLocation?.lat) || !Number.isFinite(currentLocation?.lng)) return;
    if (initialSelectedPlaceId || (selectedPlaceId && selectedPlaceId !== "__none__")) return;
    const locationKey = `${currentLocation.lat.toFixed(5)}:${currentLocation.lng.toFixed(5)}`;
    if (centeredOnLocationRef.current === locationKey) return;
    centeredOnLocationRef.current = locationKey;
    animateMapCamera({ lat: currentLocation.lat, lng: currentLocation.lng }, USER_LOCATION_MAP_ZOOM, { duration: 420 });
  }, [currentLocation?.lat, currentLocation?.lng, initialSelectedPlaceId, mapState, selectedPlaceId]);

  const openRestaurantPage = (targetGroup) => {
    if (!targetGroup?.placeId) return;
    setSessionPageCache(`restaurant:${targetGroup.placeId}`, targetGroup);
    router.push(`/restaurant/${encodeURIComponent(targetGroup.placeId)}`);
  };

  const openDish = (dish) => {
    if (!dish?.id) return;
    if (onDishSelect) {
      onDishSelect(dish);
      return;
    }
    const href = dishHrefBuilder ? dishHrefBuilder(dish) : `/dish/${dish.id}?source=public&mode=single`;
    router.push(href);
  };

  const selectedIndex = useMemo(
    () => Math.max(0, carouselGroups.findIndex((group) => group.placeId === selectedGroup?.placeId)),
    [carouselGroups, selectedGroup?.placeId]
  );
  const carouselWindowItems = useMemo(() => {
    if (!useRestaurantCarousel || !carouselGroups.length || !selectedGroup) return [];
    const count = carouselGroups.length;
    const offsets = count > 2 ? [-2, -1, 0, 1, 2] : count === 2 ? [-1, 0, 1] : [0];
    return offsets.map((offset, slotIndex) => {
      const index = (selectedIndex + offset + count) % count;
      const group = carouselGroups[index];
      return {
        group,
        offset,
        slotIndex,
        key: `${group.placeId}-${offset}-${slotIndex}`,
      };
    });
  }, [carouselGroups, selectedGroup, selectedIndex, useRestaurantCarousel]);
  const carouselCenterSlot = useMemo(
    () => Math.max(0, carouselWindowItems.findIndex((item) => item.offset === 0)),
    [carouselWindowItems]
  );

  const cycleRestaurant = (direction) => {
    if (!carouselGroups.length) return;
    const nextIndex = (selectedIndex + direction + carouselGroups.length) % carouselGroups.length;
    void hapticSelection();
    focusGroup(carouselGroups[nextIndex], direction, { preserveAnchor: true });
  };

  const settleCarouselToDirection = (direction) => {
    if (!carouselGroups.length) return;
    const nextIndex = (selectedIndex + direction + carouselGroups.length) % carouselGroups.length;
    const targetGroup = carouselGroups[nextIndex];
    if (!targetGroup) return;
    void hapticSelection();
    const step = carouselStepPx || carouselTrackRef.current?.firstElementChild?.getBoundingClientRect?.().width || 0;
    if (!step) {
      focusGroup(targetGroup, direction, { preserveAnchor: true });
      return;
    }
    carouselPendingGroupRef.current = { group: targetGroup, direction };
    setCarouselDragging(false);
    setCarouselDragX(direction > 0 ? -step : step);
  };

  const finishCarouselSettle = () => {
    const pending = carouselPendingGroupRef.current;
    if (!pending?.group) return;
    carouselPendingGroupRef.current = null;
    carouselSilentResetRef.current = true;
    setCarouselDragging(true);
    focusGroup(pending.group, pending.direction, { preserveAnchor: true });
    setCarouselDragX(0);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        carouselSilentResetRef.current = false;
        setCarouselDragging(false);
      });
    });
  };

  const dismissSearchKeyboard = () => {
    searchInputRef.current?.blur?.();
    if (typeof document !== "undefined" && document.activeElement === searchInputRef.current) {
      document.activeElement?.blur?.();
    }
    setSearchFocused(false);
  };

  const focusGroup = (group, direction = 0, { preserveAnchor = false } = {}) => {
    if (!group) return;
    setSheetDirection(direction);
    if (useRestaurantCarousel && !preserveAnchor) setCarouselAnchorPlaceId(group.placeId || "");
    setSelectedPlaceId(group.placeId || "");
    focusMapOnGroup(group, { keepAboveSheet: true });
    setQuery(group.name || "");
    setPredictions([]);
    dismissSearchKeyboard();
  };

  const handlePredictionSelect = (prediction) => {
    dismissSearchKeyboard();
    const matchingGroup = displayedGroups.find((group) => group.placeId === prediction?.place_id);
    if (matchingGroup) {
      focusGroup(matchingGroup);
      return;
    }
    if (!prediction?.place_id || !placesServiceRef.current) return;
    placesServiceRef.current.getDetails(
      {
        placeId: prediction.place_id,
        fields: ["place_id", "name", "geometry"],
      },
      (place, status) => {
        if (
          status !== window.google?.maps?.places?.PlacesServiceStatus?.OK ||
          !place?.geometry?.location ||
          !mapRef.current
        ) {
          return;
        }
        setSelectedPlaceId("__none__");
        setQuery(place.name || query);
        setPredictions([]);
        dismissSearchKeyboard();
        animateMapCamera({
          lat: place.geometry.location.lat(),
          lng: place.geometry.location.lng(),
        }, 14);
      }
    );
  };

  const showPredictions = searchFocused && query.trim().length > 0 && predictions.length > 0;

  const getGroupDishUsers = (group) =>
    (Array.isArray(group?.users) ? group.users : []).filter((groupUser) => (groupUser.dishes || []).some((dish) => dish?.id));

  const getSortedGroupUsers = (group) => {
    const users = Array.isArray(group?.users) ? [...group.users] : [];
    return users.sort((a, b) => {
      const aFollowed = mapUserMatchesIdSet(a, followingIdSet) ? 1 : 0;
      const bFollowed = mapUserMatchesIdSet(b, followingIdSet) ? 1 : 0;
      if (aFollowed !== bFollowed) return bFollowed - aFollowed;
      const aOwn = mapUserMatchesIdSet(a, ownIdSet) ? 1 : 0;
      const bOwn = mapUserMatchesIdSet(b, ownIdSet) ? 1 : 0;
      if (aOwn !== bOwn) return bOwn - aOwn;
      return String(a?.name || "").localeCompare(String(b?.name || ""));
    });
  };

  const getGroupDishes = (groupUsers) =>
    groupUsers
      .flatMap((groupUser) =>
        (groupUser.dishes || []).map((dish) => ({
          dish,
          user: groupUser,
        }))
      )
      .filter((item) => item.dish?.id);

  const getGroupRating = (group) => {
    const ratings = (Array.isArray(group?.users) ? group.users : [])
      .flatMap((groupUser) => groupUser.dishes || [])
      .map((dish) => Math.max(0, Math.min(5, Number(dish?.rating) || 0)))
      .filter((rating) => rating > 0);
    return ratings.length ? Math.round((ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length) * 2) / 2 : 0;
  };

  const carouselGapRem = 1;
  const getCarouselTrackX = (index) => `calc(-50% - ${index * 100}% - ${index * carouselGapRem}rem)`;
  const getCarouselTrackTransform = () => {
    if (carouselStepPx > 0) {
      return `translateX(calc(-50% - ${carouselCenterSlot * carouselStepPx}px + ${carouselDragX}px))`;
    }
    return `translateX(calc(${getCarouselTrackX(carouselCenterSlot)} + ${carouselDragX}px))`;
  };

  useLayoutEffect(() => {
    if (!useRestaurantCarousel || !carouselTrackRef.current) return undefined;
    const measureStep = () => {
      const track = carouselTrackRef.current;
      const firstCard = track?.firstElementChild;
      if (!track || !firstCard) return;
      const styles = window.getComputedStyle(track);
      const columnGap = Number.parseFloat(styles.columnGap || styles.gap || "0") || 0;
      const nextStep = Math.round(firstCard.getBoundingClientRect().width + columnGap);
      if (nextStep > 0) setCarouselStepPx(nextStep);
    };
    measureStep();
    const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measureStep) : null;
    if (resizeObserver) resizeObserver.observe(carouselTrackRef.current);
    window.addEventListener("resize", measureStep);
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", measureStep);
    };
  }, [carouselWindowItems.length, useRestaurantCarousel]);

  useEffect(() => {
    if (carouselSilentResetRef.current) return;
    setCarouselDragX(0);
    setCarouselDragging(false);
    carouselDragRef.current = null;
    carouselPendingGroupRef.current = null;
  }, [selectedGroup?.placeId]);

  const renderRestaurantPreviewCard = (group, direction, keyValue = group?.placeId) => {
    if (!group) return null;
    const dishUsers = getGroupDishUsers(group);
    return (
      <button
        key={keyValue}
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          swipeStartRef.current = null;
          cardSwipeHandledUntilRef.current = Date.now() + 160;
          settleCarouselToDirection(direction);
        }}
        className={`${claudeUI ? "cv-rest-card cv-rest-card--ghost " : ""}map-restaurant-card-solid flex w-full shrink-0 flex-col overflow-hidden rounded-[1.7rem] border-2 border-[#E64646]/65 px-4 py-4 text-left shadow-[0_12px_24px_rgba(0,0,0,0.11)] transition active:scale-[0.99]`}
        style={{
          height: restaurantCardHeight ? `${restaurantCardHeight}px` : undefined,
          opacity: 1,
          backgroundColor: "#ffffff",
        }}
        aria-label={direction < 0 ? "Previous restaurant" : "Next restaurant"}
      >
        <div className="min-w-0">
          <div className="truncate text-[1rem] font-semibold leading-tight text-black/64">{group.name}</div>
          <div className="mt-1 flex items-center gap-1">
            <RatingStars value={getGroupRating(group)} size="text-[0.95rem]" readOnly />
          </div>
          <div className="mt-1 truncate text-[11px] font-bold text-black/38">
            {dishUsers.length} {t(dishUsers.length === 1 ? "person count" : "people count")}
          </div>
        </div>
        <div className="mt-auto flex -space-x-2 pt-2">
          {dishUsers.slice(0, 3).map((dishUser) => (
            dishUser.photoURL ? (
              <img
                key={`${group.placeId}-${dishUser.id}-ghost`}
                src={dishUser.photoURL}
                alt=""
                className="h-8 w-8 rounded-full object-cover shadow-sm"
              />
            ) : (
              <span
                key={`${group.placeId}-${dishUser.id}-ghost`}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black text-[10px] font-black text-white shadow-sm"
              >
                {(dishUser.name || "U").slice(0, 1).toUpperCase()}
              </span>
            )
          ))}
        </div>
      </button>
    );
  };

  const renderActiveRestaurantCard = (group = selectedGroup, keyValue = group?.placeId) => {
    if (!group) return null;
    const cardUsers = group.placeId === selectedGroup?.placeId ? selectedGroupUsers : getSortedGroupUsers(group);
    const cardDishUsers = cardUsers.filter((groupUser) => (groupUser.dishes || []).some((dish) => dish?.id));
    const cardGroupDishes = group.placeId === selectedGroup?.placeId ? selectedGroupDishes : getGroupDishes(cardUsers);
    const cardRating = group.placeId === selectedGroup?.placeId
      ? selectedGroupRating
      : (() => {
          const ratings = cardGroupDishes
            .map((item) => Math.max(0, Math.min(5, Number(item.dish?.rating) || 0)))
            .filter((rating) => rating > 0);
          return ratings.length ? Math.round((ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length) * 2) / 2 : 0;
        })();
    const googleMapsUrl = getRestaurantGoogleMapsUrl(group);
    const reservationUrl = getRestaurantReservationUrl(group);
    const orderUrl = getRestaurantOrderUrl(group);

    if (claudeUI) {
      const dishItems = cardDishUsers.flatMap((dishUser) =>
        (dishUser.dishes || []).filter((dish) => dish?.id).map((dish) => ({ dish, dishUser }))
      );
      const coverItem = dishItems.find((item) => hasDishMedia(item.dish));
      const coverUrl = coverItem ? getDishImageUrl(coverItem.dish, "card") || getDishImageUrl(coverItem.dish, "thumb") : "";
      const names = cardDishUsers.map((dishUser) => String(dishUser.name || "User").split(" ")[0]);
      const whoLine = names.length === 0
        ? ""
        : names.length === 1
          ? names[0]
          : names.length === 2
            ? `${names[0]} ${language === "it" ? "e" : "and"} ${names[1]}`
            : `${names[0]} ${language === "it" ? `e altri ${names.length - 1}` : `and ${names.length - 1} others`}`;
      const leaderboardUsers = cardUsers.filter((mapUser) => mapUser.leaderboardAnswers?.[0]);
      const coverHeight = embedded ? 104 : 150;
      const tileW = embedded ? 104 : 124;
      const tileH = embedded ? 128 : 156;
      return (
        <motion.div
          key={keyValue}
          data-restaurant-active-card="true"
          initial={{ y: useRestaurantCarousel ? 0 : 18, opacity: useRestaurantCarousel ? 1 : 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 12, opacity: useRestaurantCarousel ? 1 : 0 }}
          transition={{ duration: 0.24, ease: "easeOut" }}
          className={`cv-rest-card2 no-accent-border ${useRestaurantCarousel ? "relative w-full shrink-0" : "relative w-full"} z-10 mx-auto flex min-h-0 flex-col overflow-hidden`}
          style={{
            touchAction: "pan-y",
            maxHeight: "100%",
            borderRadius: embedded ? 24 : 30,
            background: "#121215",
            border: "1.5px solid rgba(230,70,70,0.55)",
            boxShadow: "0 0 50px rgba(230,70,70,0.22), 0 30px 70px rgba(0,0,0,0.65)",
            color: "#f5f5f7",
          }}
        >
          <div style={{ position: "relative", height: coverHeight, flex: "none", background: coverUrl ? "#000" : "radial-gradient(120% 120% at 20% 0%, #5a1717 0%, #1a0b0b 70%)" }}>
            {coverUrl ? <img src={coverUrl} alt="" className="no-accent-border" onClick={() => openRestaurantPage(group)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", cursor: "pointer" }} /> : null}
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0.25) 0%, rgba(0,0,0,0) 35%, rgba(18,18,21,0.75) 75%, #121215 100%)" }} />
            <button
              type="button"
              onClick={() => setSelectedPlaceId("__none__")}
              aria-label="Close restaurant details"
              className="no-accent-border"
              style={{ position: "absolute", top: 10, right: 10, width: 34, height: 34, borderRadius: 999, display: "grid", placeItems: "center", background: "rgba(0,0,0,0.45)", border: "1px solid rgba(255,255,255,0.22)", color: "#fff", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" }}
            >
              <X size={16} />
            </button>
            <div style={{ position: "absolute", left: 16, right: 16, bottom: 8 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5, height: 24, padding: "0 10px", borderRadius: 999, background: "#e64646", color: "#fff", fontSize: 12.5, fontWeight: 750, maxWidth: "100%" }}>
                <MapPin size={11} strokeWidth={2.8} />
                {formatRestaurantPlaceLine(group).split(",")[0]}
              </span>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  openRestaurantPage(group);
                }}
                className="no-accent-border"
                style={{ display: "flex", alignItems: "center", gap: 6, maxWidth: "100%", marginTop: 6, padding: 0, border: 0, background: "transparent", textAlign: "left", fontSize: embedded ? 21 : 25, lineHeight: 1.05, fontWeight: 800, letterSpacing: "-0.035em", color: "#fff" }}
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{group.name}</span>
                <span aria-hidden="true" style={{ flex: "none", width: 24, height: 24, borderRadius: 999, display: "grid", placeItems: "center", background: "rgba(255,255,255,0.16)", fontSize: 15, lineHeight: 1 }}>›</span>
              </button>
            </div>
          </div>
          <div style={{ padding: "6px 16px 0", flex: "none" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "rgba(245,245,247,0.62)", minWidth: 0 }}>
              {cardRating > 0 ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#ffcc4d", fontWeight: 800 }}>★ {cardRating.toFixed(1)}</span>
              ) : null}
              {cardRating > 0 && formatRestaurantPlaceLine(group).includes(",") ? <span>·</span> : null}
              {formatRestaurantPlaceLine(group).includes(",") ? (
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{formatRestaurantPlaceLine(group).split(",").slice(1).join(",").trim()}</span>
              ) : null}
            </div>
            {cardDishUsers.length ? (
              <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ display: "flex" }}>
                  {cardDishUsers.slice(0, 4).map((dishUser, index) => (
                    dishUser.photoURL ? (
                      <img key={`${group.placeId}-${dishUser.id}-face`} src={dishUser.photoURL} alt="" className="no-accent-border" style={{ width: 24, height: 24, borderRadius: 999, objectFit: "cover", border: "2px solid #121215", marginLeft: index ? -8 : 0 }} />
                    ) : (
                      <span key={`${group.placeId}-${dishUser.id}-face`} style={{ width: 24, height: 24, borderRadius: 999, border: "2px solid #121215", marginLeft: index ? -8 : 0, background: "#2a2a2f", display: "grid", placeItems: "center", fontSize: 10, fontWeight: 800 }}>
                        {(dishUser.name || "U").slice(0, 1).toUpperCase()}
                      </span>
                    )
                  ))}
                </span>
                <span style={{ fontSize: 13, fontWeight: 600, color: "rgba(245,245,247,0.78)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {whoLine} · {dishItems.length} {t(dishItems.length === 1 ? "dish" : "dishes")}
                </span>
              </div>
            ) : null}
          </div>
          {dishItems.length ? (
            <div
              data-restaurant-card-scroll="true"
              className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              style={{ display: "flex", gap: 10, overflowX: "auto", padding: "12px 16px 16px", scrollSnapType: "x mandatory", scrollPaddingLeft: 16, WebkitOverflowScrolling: "touch", flex: "none" }}
              onPointerDown={(event) => {
                carouselTapRef.current = { x: event.clientX, y: event.clientY, moved: false };
              }}
              onPointerMove={(event) => {
                const start = carouselTapRef.current;
                if (!start || start.moved) return;
                if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 14) start.moved = true;
              }}
              onClickCapture={(event) => {
                if (!carouselTapRef.current?.moved) return;
                event.preventDefault();
                event.stopPropagation();
              }}
              onPointerUp={(event) => {
                if (carouselTapRef.current?.moved) event.stopPropagation();
                window.setTimeout(() => {
                  carouselTapRef.current = null;
                }, 0);
              }}
            >
              {dishItems.map(({ dish, dishUser }) => {
                const media = hasDishMedia(dish);
                return (
                  <button
                    key={`${group.placeId}-${dishUser.id}-${dish.id}-cv`}
                    type="button"
                    onClick={() => openDish(dish)}
                    className="no-accent-border"
                    style={{ position: "relative", flex: "none", width: tileW, height: tileH, borderRadius: 18, overflow: "hidden", scrollSnapAlign: "start", background: media ? "#000" : "linear-gradient(160deg,#3a1414 0%,#140909 100%)", border: "1.5px solid rgba(230,70,70,0.7)", boxShadow: "0 0 18px rgba(230,70,70,0.18)", padding: 0, textAlign: "left" }}
                  >
                    {media ? (
                      <img src={getDishImageUrl(dish, "thumb")} alt={dish.name || "Dish"} className="no-accent-border" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} onError={(event) => { event.currentTarget.src = DEFAULT_DISH_IMAGE; }} />
                    ) : null}
                    <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0) 40%, rgba(0,0,0,0.85) 100%)" }} />
                    <span style={{ position: "absolute", top: 7, left: 7 }}>
                      {dishUser.photoURL ? (
                        <img src={dishUser.photoURL} alt="" className="no-accent-border" style={{ width: 24, height: 24, borderRadius: 999, objectFit: "cover", border: "2px solid rgba(255,255,255,0.9)" }} />
                      ) : (
                        <span style={{ width: 24, height: 24, borderRadius: 999, border: "2px solid rgba(255,255,255,0.9)", background: "#111", color: "#fff", display: "grid", placeItems: "center", fontSize: 10, fontWeight: 800 }}>{(dishUser.name || "U").slice(0, 1).toUpperCase()}</span>
                      )}
                    </span>
                    {Number(dish.rating) > 0 ? (
                      <span style={{ position: "absolute", top: 8, right: 8, height: 20, padding: "0 6px", borderRadius: 999, background: "rgba(0,0,0,0.55)", color: "#ffcc4d", fontSize: 11, fontWeight: 800, display: "inline-flex", alignItems: "center" }}>★ {Number(dish.rating).toFixed(1)}</span>
                    ) : null}
                    <span style={{ position: "absolute", left: 9, right: 9, bottom: 8, color: "#fff", fontSize: 13, fontWeight: 750, lineHeight: 1.15, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                      {dish.name || "Untitled dish"}
                    </span>
                  </button>
                );
              })}
              {leaderboardUsers.map((mapUser) => (
                <button
                  key={`${group.placeId}-${mapUser.id}-lb-cv`}
                  type="button"
                  onClick={() => router.push(`/leaderboard/${mapUser.leaderboardAnswers[0].questionId}`)}
                  className="no-accent-border"
                  style={{ flex: "none", width: tileW + 30, height: tileH, borderRadius: 18, scrollSnapAlign: "start", padding: 12, textAlign: "left", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "radial-gradient(120% 90% at 0% 0%, rgba(230,70,70,0.35), #160b0b 70%)", border: "1.5px solid rgba(230,70,70,0.55)", color: "#fff" }}
                >
                  <span style={{ fontSize: 12, fontWeight: 700, color: "rgba(255,255,255,0.75)", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                    {mapUser.leaderboardAnswers[0].questionTitle || "Leaderboard"}
                  </span>
                  <span>
                    <span style={{ display: "block", fontSize: 14, fontWeight: 800, color: "#ffb4b4", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{mapUser.leaderboardAnswers[0].text || group.name}</span>
                    <span style={{ display: "inline-block", marginTop: 6, fontSize: 11, fontWeight: 800, color: "#ffd7d7" }}>{Math.max(0, Number(mapUser.leaderboardAnswers[0].voteCount || 0))} voti</span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div style={{ height: 16 }} />
          )}
        </motion.div>
      );
    }

    return (
    <motion.div
      key={keyValue}
      data-restaurant-active-card="true"
      custom={sheetDirection}
      initial={{
        x: useRestaurantCarousel ? 0 : sheetDirection > 0 ? 86 : sheetDirection < 0 ? -86 : 0,
        opacity: useRestaurantCarousel ? 1 : 0,
        scale: 1,
      }}
      animate={{ x: 0, opacity: 1, scale: 1 }}
      exit={{
        x: sheetDirection > 0 ? -86 : sheetDirection < 0 ? 86 : 0,
        opacity: useRestaurantCarousel ? 1 : 0,
        scale: 1,
      }}
      transition={useRestaurantCarousel ? { duration: 0.34, ease: [0.2, 0.76, 0.26, 1] } : { duration: 0.22, ease: "easeOut" }}
      drag={false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.22}
      dragMomentum={false}
      onDragEnd={(_, info) => {
        const offsetX = info.offset.x;
        const offsetY = info.offset.y;
        if (Math.abs(offsetX) > 24 && Math.abs(offsetX) > Math.abs(offsetY) * 0.5) {
          cardSwipeHandledUntilRef.current = Date.now() + 160;
          cycleRestaurant(offsetX < 0 ? 1 : -1);
        }
      }}
      className={`${claudeUI ? "cv-rest-card " : ""}map-restaurant-card-solid restaurant-accent-border ${
        useRestaurantCarousel ? "relative w-full shrink-0" : "relative w-full"
      } z-10 mx-auto flex min-h-0 flex-col overflow-hidden border-2 shadow-[0_18px_40px_rgba(0,0,0,0.14)] ${
        embedded
          ? "bottom-0 h-[min(17rem,calc(100%-6.2rem))] rounded-[1.35rem] p-3"
          : "bottom-0 max-h-[min(28rem,calc(100dvh-var(--app-top-nav-offset)-var(--app-bottom-nav-height)-1.5rem))] rounded-[1.7rem] p-4"
      }`}
      style={{ opacity: 1, touchAction: "pan-y" }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <MapPin size={15} className="shrink-0 text-[#E64646]" />
            {googleMapsUrl ? (
              <a
                href={googleMapsUrl}
                target="_blank"
                rel="noreferrer"
                className="truncate text-[1rem] font-semibold text-black"
                onClick={(event) => event.stopPropagation()}
              >
                {group.name}
              </a>
            ) : (
              <div className="truncate text-[1rem] font-semibold text-black">{group.name}</div>
            )}
          </div>
          <div className="mt-1 flex items-center gap-2">
            <RatingStars value={cardRating} size="text-[0.95rem]" readOnly />
            <span className="text-[11px] font-bold text-black/45">
              {cardDishUsers.length} {t(cardDishUsers.length === 1 ? "person count" : "people count")}
            </span>
          </div>
          <div className="mt-1 text-[0.82rem] font-semibold leading-5 text-black/66">{formatRestaurantPlaceLine(group)}</div>
          {(reservationUrl || orderUrl) ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {reservationUrl ? (
                <a
                  href={reservationUrl}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(event) => event.stopPropagation()}
                  className="restaurant-accent-border inline-flex h-9 items-center gap-1.5 rounded-full border-2 bg-[#E64646] px-3 text-[12px] font-black text-white shadow-[0_10px_22px_rgba(230,70,70,0.22)] transition active:scale-[0.98]"
                >
                  <CalendarCheck size={14} strokeWidth={2.35} />
                  {language === "it" ? "Prenota" : "Reserve"}
                </a>
              ) : null}
              {orderUrl ? (
                <a
                  href={orderUrl}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(event) => event.stopPropagation()}
                  className="no-accent-border inline-flex h-9 items-center gap-1.5 rounded-full border-2 border-[#2BD36B]/70 bg-[#12351F] px-3 text-[12px] font-black text-[#DDFBE6] shadow-[0_10px_22px_rgba(43,211,107,0.16)] transition active:scale-[0.98]"
                >
                  <ShoppingBag size={14} strokeWidth={2.35} />
                  {language === "it" ? "Ordina" : "Order"}
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => setSelectedPlaceId("__none__")}
          className="restaurant-accent-border flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 bg-black/5 text-black/55"
          aria-label="Close restaurant details"
        >
          <X size={15} />
        </button>
      </div>

      {cardDishUsers.length ? (
        <div
          data-restaurant-card-scroll="true"
          className="mt-3 flex min-h-0 flex-1 touch-pan-y flex-col gap-4 overflow-y-auto overscroll-y-contain pr-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{ WebkitOverflowScrolling: "touch" }}
        >
          {cardDishUsers.map((dishUser) => {
            const userDishes = (dishUser.dishes || []).filter((dish) => dish?.id);
            const noMediaDishes = userDishes.filter((dish) => !hasDishMedia(dish));
            const mediaDishes = userDishes.filter((dish) => hasDishMedia(dish));
            if (!userDishes.length) return null;
            return (
              <div key={`${group.placeId}-${dishUser.id}`} className="min-w-0">
                <button
                  type="button"
                  onClick={() => dishUser.id && router.push(`/profile/${encodeURIComponent(dishUser.id)}`)}
                  className="mb-2 flex min-w-0 items-center gap-2 text-left"
                >
                  <Avatar user={dishUser} />
                  <span className="min-w-0 flex-1 truncate text-[12px] font-black leading-none text-black">
                    {dishUser.name || "User"}
                  </span>
                </button>
                {noMediaDishes.length ? (
                  <div className="mb-2 space-y-1.5">
                    {noMediaDishes.map((dish) => (
                      <button
                        key={`${group.placeId}-${dishUser.id}-${dish.id}-text`}
                        type="button"
                        onClick={() => openDish(dish)}
                        className="block max-w-full truncate rounded-full bg-black/6 px-3 py-2 text-left text-[13px] font-black leading-none text-black"
                      >
                        {dish.name || "Untitled dish"}
                      </button>
                    ))}
                  </div>
                ) : null}
                {mediaDishes.length ? (
                  <div
                    className="flex max-w-full touch-pan-x snap-x snap-mandatory items-start gap-3 overflow-x-auto overscroll-x-contain pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                    style={{ WebkitOverflowScrolling: "touch", touchAction: "auto" }}
                    onPointerDown={(event) => {
                      carouselTapRef.current = { x: event.clientX, y: event.clientY, moved: false };
                    }}
                    onPointerMove={(event) => {
                      const start = carouselTapRef.current;
                      if (!start || start.moved) return;
                      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 14) {
                        start.moved = true;
                      }
                    }}
                    onClickCapture={(event) => {
                      if (!carouselTapRef.current?.moved) return;
                      event.preventDefault();
                      event.stopPropagation();
                    }}
                    onPointerUp={(event) => {
                      if (carouselTapRef.current?.moved) event.stopPropagation();
                      window.setTimeout(() => {
                        carouselTapRef.current = null;
                      }, 0);
                    }}
                    data-restaurant-card-scroll="true"
                  >
                    {mediaDishes.map((dish) => (
                      <button
                        key={`${group.placeId}-${dishUser.id}-${dish.id}`}
                        type="button"
                        onClick={() => openDish(dish)}
                        className={`restaurant-accent-border flex shrink-0 snap-start overflow-hidden border-2 text-left shadow-[0_10px_24px_rgba(0,0,0,0.08)] ${
                          embedded ? "h-32 w-32 rounded-[1rem]" : "h-40 w-40 rounded-[1.25rem]"
                        }`}
                      >
                        <div className="relative h-full w-full overflow-hidden">
                          <DishRatingBadge dish={dish} className="text-[10px]" />
                          <img
                            src={getDishImageUrl(dish, "thumb")}
                            alt={dish.name || "Dish"}
                            className="h-full w-full object-cover"
                            onError={(event) => {
                              event.currentTarget.src = DEFAULT_DISH_IMAGE;
                            }}
                          />
                          <div className="absolute inset-x-0 bottom-0 z-20 flex min-h-[58%] flex-col justify-end bg-gradient-to-t from-black via-black/86 via-58% to-transparent px-2.5 pb-2.5 pt-14 text-white pointer-events-none">
                            <div className="truncate text-sm font-bold drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                              {dish.name || "Untitled dish"}
                            </div>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {cardUsers.some((mapUser) => mapUser.leaderboardAnswers?.[0]) ? (
        <div className="mt-3 flex max-w-full touch-pan-x snap-x snap-mandatory gap-3 overflow-x-auto pb-1">
          {cardUsers.filter((mapUser) => mapUser.leaderboardAnswers?.[0]).map((mapUser) => (
            <div key={`${group.placeId}-${mapUser.id}-leaderboard`} className="w-40 shrink-0 snap-start">
                <button
                  type="button"
                  onClick={() => router.push(`/leaderboard/${mapUser.leaderboardAnswers[0].questionId}`)}
                  className="restaurant-accent-border min-h-[4.2rem] w-full rounded-[1.25rem] border-2 bg-[linear-gradient(145deg,#261010_0%,#3A1515_52%,#120909_100%)] px-3 py-3 text-left shadow-[0_12px_26px_rgba(0,0,0,0.22)] transition active:scale-[0.98]"
                >
                  <div className="line-clamp-2 text-[12px] font-bold leading-tight text-white/86">
                    {mapUser.leaderboardAnswers[0].questionTitle || "Leaderboard"}
                  </div>
                  <div className="mt-2 truncate text-[13px] font-bold text-[#FFB4B4]">
                    {mapUser.leaderboardAnswers[0].text || group.name}
                  </div>
                  <div className="mt-2 inline-flex items-center rounded-full border border-[#E64646]/35 bg-[#E64646]/18 px-2 py-1 text-[10px] font-black text-[#FFD7D7]">
                    {Math.max(0, Number(mapUser.leaderboardAnswers[0].voteCount || 0))} voti
                  </div>
                </button>
            </div>
          ))}
        </div>
      ) : null}
    </motion.div>
    );
  };

  return (
    <div className={claudeFrame ? `no-accent-border overflow-hidden ${className}` : embedded ? `h-full w-full overflow-hidden ${className}` : `cv-map-frame restaurant-accent-border min-h-[22rem] overflow-hidden rounded-[2rem] border-2 bg-[#F4EFE6] shadow-[0_24px_50px_rgba(0,0,0,0.10)] ${className}`} style={claudeFrame ? { background: "#15181c" } : undefined}>
      <div className="relative h-full min-h-0 overflow-hidden rounded-[inherit]">
        {showSearch ? (
        <div
          className="absolute inset-x-3 top-3 z-10"
          style={claudeFrame ? { top: "calc(var(--app-top-nav-offset) + 6px)", left: 14, right: 14, display: "flex", alignItems: "flex-start", gap: 8 } : undefined}
        >
          <div
            className={claudeUI ? "no-accent-border overflow-hidden" : "overflow-hidden rounded-[0.95rem] border border-white/60 bg-white/82 shadow-[0_8px_18px_rgba(0,0,0,0.075)] backdrop-blur-md"}
            style={claudeUI ? { ...(claudeFrame ? { flex: 1, minWidth: 0, minHeight: 50, display: "flex", flexDirection: "column", justifyContent: "center" } : {}), borderRadius: 25, background: "rgba(16,16,19,0.86)", border: "1px solid rgba(255,255,255,0.12)", boxShadow: "0 12px 30px rgba(0,0,0,0.45)", backdropFilter: "blur(18px)", WebkitBackdropFilter: "blur(18px)", color: "#f5f5f7" } : undefined}
          >
            <div className="cv-search-keep flex min-h-[2.65rem] items-center gap-2 px-3 py-1.5">
              <Search size={15} className="shrink-0 text-black/35" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 120)}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search restaurant"
                className={claudeUI ? "profile-search-input w-full bg-transparent text-[16px] focus:outline-none" : "w-full bg-transparent text-[16px] text-black placeholder:text-black/35 focus:outline-none"}
                style={claudeUI ? { color: "#f5f5f7", height: 34 } : undefined}
              />
              {query ? (
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    setQuery("");
                    setPredictions([]);
                  }}
                  className="restaurant-accent-border flex h-6 w-6 items-center justify-center rounded-full border bg-black/5 text-black/55"
                  aria-label="Clear restaurant search"
                >
                  <X size={13} />
                </button>
              ) : null}
            </div>
            {loadingPredictions ? (
              <div className="border-t border-black/6 px-3 py-2 text-xs text-black/45">Searching...</div>
            ) : null}
            {showPredictions ? (
              <div className="max-h-52 overflow-y-auto border-t border-black/6 bg-[#FFFCF7]">
                {predictions.map((prediction) => {
                  const pinnedUsers = prediction._pinnedGroup?.users?.slice(0, 3) || [];
                  return (
                    <button
                      key={prediction.place_id || prediction.description}
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => handlePredictionSelect(prediction)}
                      className="flex w-full items-start gap-2 border-b border-black/6 px-3 py-2.5 text-left last:border-b-0 hover:bg-black/[0.03]"
                    >
                      <MapPin size={14} className="mt-0.5 shrink-0 text-[#E64646]" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-black">
                          {prediction.structured_formatting?.main_text || prediction.description}
                        </div>
                        <div className="truncate text-xs text-black/45">
                          {prediction.structured_formatting?.secondary_text || prediction.description}
                        </div>
                      </div>
                      {pinnedUsers.length ? (
                        <div className="ml-auto flex shrink-0 items-center pt-0.5">
                          {pinnedUsers.map((mapUser, index) => (
                            mapUser.photoURL ? (
                              <img
                                key={`${prediction.place_id}-${mapUser.id}`}
                                src={mapUser.photoURL}
                                alt={mapUser.name || "User"}
                                className={`h-6 w-6 rounded-full object-cover shadow-sm ${index > 0 ? "-ml-2" : ""}`}
                              />
                            ) : (
                              <span
                                key={`${prediction.place_id}-${mapUser.id}`}
                                className={`flex h-6 w-6 items-center justify-center rounded-full bg-black text-[9px] font-black text-white shadow-sm ${index > 0 ? "-ml-2" : ""}`}
                              >
                                {(mapUser.name || "U").slice(0, 1).toUpperCase()}
                              </span>
                            )
                          ))}
                        </div>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
          {claudeFrame ? claudeTopAction : null}
        </div>
        ) : null}
        {claudeUI && (enableFollowingFilter || enableSavedFilter) && !showPredictions && !loadingPredictions ? (
          <div
            className="absolute z-[11] flex items-center gap-2"
            style={{ left: 14, right: 14, top: claudeFrame ? "calc(var(--app-top-nav-offset) + 66px)" : "4.2rem" }}
          >
            {[
              { key: "all", label: language === "it" ? "Tutti" : "All", active: restaurantFilter === "all", onClick: () => setRestaurantFilter("all") },
              enableFollowingFilter ? { key: "following", label: language === "it" ? "Seguiti" : "Following", active: restaurantFilter === "following", onClick: () => setRestaurantFilter("following") } : null,
              enableSavedFilter ? { key: "saved", label: language === "it" ? "Salvati" : "Saved", active: restaurantFilter === "saved", onClick: () => setRestaurantFilter(restaurantFilter === "saved" ? "all" : "saved"), dot: "#38bdf8" } : null,
            ].filter(Boolean).map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.onClick}
                className="no-accent-border"
                style={{ height: 36, padding: "0 15px", borderRadius: 999, display: "inline-flex", alignItems: "center", gap: 7, fontSize: 13.5, fontWeight: chip.active ? 750 : 600, background: chip.active ? (chip.dot || "#f5f5f7") : "rgba(16,16,19,0.86)", color: chip.active ? "#0a0a0b" : "#f5f5f7", WebkitTextFillColor: chip.active ? "#0a0a0b" : "#f5f5f7", border: chip.active ? "0" : `1px solid ${chip.dot ? `${chip.dot}88` : "rgba(255,255,255,0.14)"}`, boxShadow: chip.active && chip.dot ? `0 8px 22px rgba(0,0,0,0.35), 0 0 16px ${chip.dot}55` : "0 8px 22px rgba(0,0,0,0.35)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" }}
              >
                {chip.dot ? (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill={chip.active ? "#0a0a0b" : chip.dot} stroke={chip.active ? "#0a0a0b" : chip.dot} strokeWidth="2.4" strokeLinejoin="round" aria-hidden="true"><path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></svg>
                ) : null}
                {chip.label}
              </button>
            ))}
            {(() => {
              const activeCategory = restaurantCategoryFilter ? RESTAURANT_CATEGORY_OPTIONS.find((category) => category.id === restaurantCategoryFilter) : null;
              const ActiveIcon = activeCategory?.icon;
              const fill = activeCategory?.fill || "#e64646";
              if (!activeCategory) {
                return (
                  <button
                    type="button"
                    onClick={() => setCategoryFilterOpen(true)}
                    className="no-accent-border"
                    aria-label="Filter restaurant categories"
                    style={{ height: 36, padding: "0 14px", borderRadius: 999, fontSize: 13.5, fontWeight: 650, display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(16,16,19,0.86)", color: "#fff", WebkitTextFillColor: "#fff", border: "1px solid rgba(255,255,255,0.14)", boxShadow: "0 8px 22px rgba(0,0,0,0.35)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" }}
                  >
                    <Funnel size={14} strokeWidth={2.4} />
                    {language === "it" ? "Filtri" : "Filters"}
                  </button>
                );
              }
              return (
                <div
                  className="no-accent-border"
                  style={{ height: 36, borderRadius: 999, display: "inline-flex", alignItems: "center", background: "rgba(16,16,19,0.9)", border: `1.5px solid ${fill}`, boxShadow: `0 8px 22px rgba(0,0,0,0.35), 0 0 16px ${fill}40`, backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)", overflow: "hidden" }}
                >
                  <button
                    type="button"
                    onClick={() => setCategoryFilterOpen(true)}
                    className="no-accent-border"
                    aria-label="Filter restaurant categories"
                    style={{ height: "100%", padding: "0 4px 0 4px", display: "inline-flex", alignItems: "center", gap: 7, background: "transparent", border: 0, color: "#fff", WebkitTextFillColor: "#fff", fontSize: 13.5, fontWeight: 700 }}
                  >
                    <span style={{ width: 26, height: 26, borderRadius: 999, display: "grid", placeItems: "center", background: fill, color: "#0a0a0b", flex: "none" }}>
                      {ActiveIcon ? <ActiveIcon className="h-[15px] w-[15px]" /> : <Funnel size={13} strokeWidth={2.6} />}
                    </span>
                    {activeCategory.label}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestaurantCategoryFilter("")}
                    className="no-accent-border"
                    aria-label="Remove category filter"
                    style={{ height: "100%", padding: "0 11px 0 6px", display: "grid", placeItems: "center", background: "transparent", border: 0, color: "rgba(255,255,255,0.7)" }}
                  >
                    <X size={15} strokeWidth={2.6} />
                  </button>
                </div>
              );
            })()}
          </div>
        ) : null}
        {!claudeUI && enableFollowingFilter && !showPredictions && !loadingPredictions ? (
          <div className="absolute left-3 right-3 top-[4.2rem] z-[11] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setCategoryFilterOpen(true)}
              className="no-accent-border inline-flex h-8 items-center gap-1.5 rounded-full bg-[#050505]/90 px-3 text-[12px] font-semibold leading-none text-white shadow-[0_8px_22px_rgba(0,0,0,0.28)] backdrop-blur-md"
              aria-label="Filter restaurant categories"
            >
              <Funnel size={13} strokeWidth={2.4} />
              {restaurantCategoryFilter
                ? RESTAURANT_CATEGORY_OPTIONS.find((category) => category.id === restaurantCategoryFilter)?.label || "Filtro"
                : language === "it" ? "Filtro" : "Filter"}
            </button>
            <div className="no-accent-border inline-flex h-8 items-center gap-0.5 rounded-full bg-[#050505]/90 p-0.5 text-white shadow-[0_8px_22px_rgba(0,0,0,0.28)] backdrop-blur-md">
              <button
                type="button"
                onClick={() => setRestaurantFilter("all")}
                className={`no-accent-border inline-flex h-7 items-center rounded-full px-3 text-[12px] font-semibold leading-none transition-colors ${restaurantFilter === "all" ? "" : "text-white"}`}
                style={restaurantFilter === "all"
                  ? {
                      background: "linear-gradient(135deg,#12351F 0%,#0B2114 100%)",
                      boxShadow: "inset 0 0 0 1px rgba(43,211,107,0.55), 0 0 16px rgba(43,211,107,0.20)",
                      color: "#A7F3BE",
                      WebkitTextFillColor: "#A7F3BE",
                    }
                  : { color: "#FFFFFF", WebkitTextFillColor: "#FFFFFF" }}
              >
                {language === "it" ? "Tutti" : "All"}
              </button>
              <button
                type="button"
                onClick={() => setRestaurantFilter("following")}
                className={`no-accent-border inline-flex h-7 items-center rounded-full px-3 text-[12px] font-semibold leading-none transition-colors ${restaurantFilter === "following" ? "" : "text-white"}`}
                style={restaurantFilter === "following"
                  ? {
                      background: "linear-gradient(135deg,#12351F 0%,#0B2114 100%)",
                      boxShadow: "inset 0 0 0 1px rgba(43,211,107,0.55), 0 0 16px rgba(43,211,107,0.20)",
                      color: "#A7F3BE",
                      WebkitTextFillColor: "#A7F3BE",
                    }
                  : { color: "#FFFFFF", WebkitTextFillColor: "#FFFFFF" }}
              >
                {language === "it" ? "Seguiti" : "Following"}
              </button>
            </div>
          </div>
        ) : null}
        <AnimatePresence>
          {categoryFilterOpen && claudeUI ? (
            <motion.div
              key="cv-category-filter"
              className="absolute inset-0 z-[40] flex items-end"
              style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", padding: claudeFrame ? "0 8px calc(var(--app-bottom-nav-height) + 10px)" : "0 8px 8px" }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCategoryFilterOpen(false)}
            >
              <motion.div
                className="no-accent-border w-full"
                style={{ maxHeight: "min(30rem, 100%)", overflowY: "auto", borderRadius: 28, background: "#0d0d10", border: "1px solid rgba(255,255,255,0.12)", boxShadow: "0 30px 80px rgba(0,0,0,0.7)", padding: "10px 14px 14px", color: "#f5f5f7" }}
                initial={{ y: 40, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 30, opacity: 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 30 }}
                onClick={(event) => event.stopPropagation()}
              >
                <div style={{ width: 40, height: 5, borderRadius: 999, background: "rgba(255,255,255,0.2)", margin: "0 auto 12px" }} />
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 4px 12px" }}>
                  <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: "-0.04em" }}>{language === "it" ? "Categorie" : "Categories"}</div>
                  <button type="button" onClick={() => setCategoryFilterOpen(false)} aria-label="Close category filters" className="no-accent-border" style={{ width: 36, height: 36, borderRadius: 999, display: "grid", placeItems: "center", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7" }}>
                    <X size={16} />
                  </button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
                  {[{ id: "", label: language === "it" ? "Tutte" : "All", fill: "#f5f5f7", icon: null }, ...RESTAURANT_CATEGORY_OPTIONS].map((category) => {
                    const Icon = category.icon;
                    const active = (restaurantCategoryFilter || "") === category.id;
                    const color = category.fill || "#e64646";
                    return (
                      <button
                        key={category.id || "all"}
                        type="button"
                        onClick={() => {
                          setRestaurantCategoryFilter(category.id);
                          setCategoryFilterOpen(false);
                          if (category.id) setSelectedPlaceId("__none__");
                        }}
                        className="no-accent-border"
                        style={{ display: "flex", alignItems: "center", gap: 11, padding: "7px 12px 7px 7px", minHeight: 52, borderRadius: 16, textAlign: "left", background: active ? (Icon ? color : "#f5f5f7") : "#17171b", border: "0", boxShadow: active ? `0 6px 20px ${Icon ? color : "#ffffff"}38` : "inset 0 0 0 1px rgba(255,255,255,0.06)", color: active ? "#0a0a0b" : "#f5f5f7", WebkitTextFillColor: active ? "#0a0a0b" : "#f5f5f7" }}
                      >
                        <span style={{ width: 38, height: 38, borderRadius: 12, flex: "none", display: "grid", placeItems: "center", background: active ? "rgba(0,0,0,0.14)" : Icon ? `${color}24` : "rgba(255,255,255,0.08)", color: active ? "#0a0a0b" : Icon ? color : "#f5f5f7" }}>
                          {Icon ? <Icon className="h-5 w-5" /> : <span style={{ fontSize: 16, fontWeight: 900 }}>✱</span>}
                        </span>
                        <span style={{ flex: 1, minWidth: 0, fontSize: 14.5, fontWeight: active ? 800 : 650, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{category.label}</span>
                        {active ? <Check size={17} strokeWidth={3} style={{ flex: "none" }} /> : null}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            </motion.div>
          ) : null}
          {categoryFilterOpen && !claudeUI ? (
            <motion.div
              className="absolute inset-0 z-[40] bg-[#070907] p-3"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCategoryFilterOpen(false)}
            >
              <motion.div
                style={claudeFrame ? { top: "calc(var(--app-top-nav-offset) + 114px)" } : undefined}
                className="absolute left-3 right-3 top-[6.55rem] max-h-[min(24rem,calc(100%-8rem))] overflow-y-auto rounded-[1.25rem] border border-[#2BD36B]/22 bg-[#0D0D0D] p-3 text-white shadow-[0_18px_50px_rgba(0,0,0,0.36),0_0_28px_rgba(43,211,107,0.08)]"
                initial={{ y: -8, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -8, opacity: 0 }}
                onClick={(event) => event.stopPropagation()}
              >
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div className="text-sm font-black">{language === "it" ? "Categorie" : "Categories"}</div>
                  <button
                    type="button"
                    onClick={() => setCategoryFilterOpen(false)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white/8 text-white/65"
                    aria-label="Close category filters"
                  >
                    <X size={15} />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRestaurantCategoryFilter("");
                      setCategoryFilterOpen(false);
                    }}
                    className={`flex min-h-11 items-center gap-2 rounded-[0.95rem] border px-3 text-left text-sm font-bold ${
                      !restaurantCategoryFilter ? "border-[#2BD36B] bg-[#0D2117] text-[#A7F3BE] shadow-[inset_0_0_18px_rgba(43,211,107,0.18),0_0_18px_rgba(43,211,107,0.10)]" : "border-white/10 bg-white/6 text-white/72"
                    }`}
                  >
                    {language === "it" ? "Tutte" : "All"}
                  </button>
                  {RESTAURANT_CATEGORY_OPTIONS.map((category) => {
                    const Icon = category.icon;
                    const active = restaurantCategoryFilter === category.id;
                    return (
                      <button
                        key={category.id}
                        type="button"
                        onClick={() => {
                          setRestaurantCategoryFilter(category.id);
                          setCategoryFilterOpen(false);
                          setSelectedPlaceId("__none__");
                        }}
                        className={`flex min-h-11 items-center gap-2 rounded-[0.95rem] border px-3 text-left text-sm font-bold ${
                          active ? "text-white" : category.chip || "border-white/10 bg-white/8 text-white"
                        }`}
                        style={active ? {
                          borderColor: category.fill,
                          background: `linear-gradient(135deg,${category.stroke} 0%,#101010 100%)`,
                          boxShadow: `inset 0 0 18px ${category.fill}44, 0 0 18px ${category.fill}22`,
                        } : undefined}
                      >
                        {Icon ? <Icon className="h-5 w-5 shrink-0" /> : null}
                        <span className="min-w-0 truncate">{category.label}</span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {mapState === "ready" ? (
          <div ref={mapNodeRef} className="h-full w-full" />
        ) : (
          <div className="flex h-full items-center justify-center px-6 text-center">
            <div>
              <div className="text-lg font-semibold text-black">
                {mapState === "error" ? "Map unavailable" : emptyTitle}
              </div>
              <div className="mt-2 text-sm leading-6 text-black/55">
                {mapState === "error" ? "Google Maps could not be loaded right now." : emptyText}
              </div>
            </div>
          </div>
        )}

        {selectedGroup && mapState === "ready" ? (
          <div
            ref={sheetRef}
            data-card-toggle-surface={embedded ? "true" : undefined}
            className={`absolute inset-x-3 z-10 overflow-visible ${embedded ? "bottom-[5.6rem]" : "bottom-3"}`}
            style={claudeFrame ? { bottom: "calc(var(--app-bottom-nav-height) + 14px)" } : undefined}
            onClick={(event) => {
              if (!embedded || typeof onMapClick !== "function") return;
              if (event.target?.closest?.("button, a, input, textarea, select, [role='button']")) return;
              onMapClick();
            }}
          >
            <div
              className={`relative mx-auto w-full overflow-visible ${
                embedded
                  ? ""
                  : claudeFrame
                    ? "h-[min(27rem,calc(100dvh-var(--app-bottom-nav-height)-var(--app-top-nav-offset)-9rem))]"
                    : "h-[min(28rem,calc(100dvh-var(--app-top-nav-offset)-var(--app-bottom-nav-height)-1.5rem))]"
              }`}
            >
              {useRestaurantCarousel ? (
                <div
                  ref={carouselTrackRef}
                  className="absolute bottom-0 left-1/2 flex w-[86%] max-w-[27rem] items-end gap-4"
                  onPointerDown={(event) => {
                    if (event.target?.closest?.("button, a, input, textarea, select, [role='button']")) return;
                    carouselDragRef.current = { x: event.clientX, y: event.clientY, active: false };
                    setCarouselDragging(true);
                    setCarouselDragX(0);
                    event.currentTarget.setPointerCapture?.(event.pointerId);
                  }}
                  onPointerMove={(event) => {
                    const start = carouselDragRef.current;
                    if (!start) return;
                    const dx = event.clientX - start.x;
                    const dy = event.clientY - start.y;
                    if (!start.active && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
                    if (!start.active && Math.abs(dy) > Math.abs(dx) * 1.3) {
                      carouselDragRef.current = null;
                      setCarouselDragging(false);
                      setCarouselDragX(0);
                      return;
                    }
                    start.active = true;
                    event.preventDefault();
                    setCarouselDragX(Math.max(-220, Math.min(220, dx)));
                  }}
                  onPointerUp={(event) => {
                    const start = carouselDragRef.current;
                    carouselDragRef.current = null;
                    setCarouselDragging(false);
                    if (start?.active) {
                      const dx = event.clientX - start.x;
                      const dy = event.clientY - start.y;
                      if (Math.abs(dx) > 28 && Math.abs(dx) > Math.abs(dy) * 0.55) {
                        const direction = dx < 0 ? 1 : -1;
                        cardSwipeHandledUntilRef.current = Date.now() + 160;
                        settleCarouselToDirection(direction);
                        return;
                      }
                    }
                    setCarouselDragX(0);
                  }}
                  onPointerCancel={() => {
                    carouselDragRef.current = null;
                    setCarouselDragging(false);
                    setCarouselDragX(0);
                  }}
                  style={{
                    transform: getCarouselTrackTransform(),
                    transition: carouselDragging ? "none" : "transform 380ms cubic-bezier(0.18, 0.82, 0.24, 1)",
                    touchAction: "pan-y",
                  }}
                  onTransitionEnd={(event) => {
                    if (event.propertyName !== "transform") return;
                    finishCarouselSettle();
                  }}
                >
                  {carouselWindowItems.map(({ group, offset, key }) => (
                    renderActiveRestaurantCard(group, key)
                  ))}
                </div>
              ) : (
                <AnimatePresence initial={false} mode="wait" custom={sheetDirection}>
                  {renderActiveRestaurantCard()}
                </AnimatePresence>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

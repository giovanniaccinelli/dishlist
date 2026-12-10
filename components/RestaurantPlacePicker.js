"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MapPin, Search, X } from "lucide-react";
import { loadGoogleMaps } from "../app/lib/googleMapsClient";
import { normalizeRestaurant } from "../app/lib/restaurants";

function buildRestaurantFromPlace(place) {
  return normalizeRestaurant({
    placeId: place.place_id,
    name: place.name,
    address: place.formatted_address,
    addressComponents: place.address_components,
    lat: place.geometry?.location?.lat?.(),
    lng: place.geometry?.location?.lng?.(),
    reservationUrl: place.reservationUrl || place.reservation_url || place.bookingUrl || place.booking_url,
    orderUrl: place.orderUrl || place.order_url || place.foodOrderingUrl || place.food_ordering_url,
    googleMapsUrl:
      place.url ||
      `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(place.place_id || "")}`,
  });
}

export default function RestaurantPlacePicker({
  value = null,
  onChange,
  onQueryChange,
  label = "Restaurant (optional)",
  placeholder = "Search restaurant",
  className = "",
  accent = "default",
  // Optional one-tap shortcuts shown while nothing is typed/selected:
  // [{ placeId, name, subtitle, source: "nearby" | "recent", restaurant? }]
  suggestions = [],
  suggestionsTitle = "",
  onSuggestionPicked,
}) {
  const isRestaurantAccent = accent === "restaurant";
  const borderClass = isRestaurantAccent ? "restaurant-accent-border" : "default-accent-border";
  const focusClass = isRestaurantAccent ? "focus:ring-[#E64646]/20" : "focus:ring-black/10";
  const [query, setQuery] = useState(value?.name || "");
  const [predictions, setPredictions] = useState([]);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [loadingPredictions, setLoadingPredictions] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const autocompleteServiceRef = useRef(null);
  const placesServiceRef = useRef(null);
  const requestRef = useRef(0);

  useEffect(() => {
    setQuery(value?.name || "");
  }, [value?.name]);

  useEffect(() => {
    let mounted = true;
    loadGoogleMaps()
      .then((google) => {
        if (!mounted) return;
        autocompleteServiceRef.current = new google.maps.places.AutocompleteService();
        placesServiceRef.current = new google.maps.places.PlacesService(document.createElement("div"));
        setReady(true);
        setLoadError("");
      })
      .catch((error) => {
        if (!mounted) return;
        console.warn("Restaurant picker unavailable:", error);
        setReady(false);
        setLoadError("Restaurant search unavailable");
      });

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (!isFocused) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setPredictions([]);
      setLoadingPredictions(false);
      return;
    }

    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setLoadingPredictions(true);

    const timeoutId = window.setTimeout(() => {
      autocompleteServiceRef.current?.getPlacePredictions(
        {
          input: trimmed,
          types: ["establishment"],
        },
        (results, status) => {
          if (requestRef.current !== requestId) return;
          setLoadingPredictions(false);
          if (
            status !== window.google?.maps?.places?.PlacesServiceStatus?.OK ||
            !Array.isArray(results)
          ) {
            setPredictions([]);
            return;
          }
          setPredictions(results.slice(0, 6));
        }
      );
    }, 180);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [isFocused, query, ready]);

  const showPredictions = useMemo(
    () => ready && isFocused && query.trim().length > 0 && predictions.length > 0,
    [isFocused, predictions.length, query, ready]
  );

  const handleSelectPrediction = (prediction) => {
    if (!prediction?.place_id || !placesServiceRef.current) return;
    setDetailsLoading(true);
    placesServiceRef.current.getDetails(
      {
        placeId: prediction.place_id,
        fields: ["place_id", "name", "formatted_address", "address_components", "geometry", "url"],
      },
      (place, status) => {
        setDetailsLoading(false);
        if (
          status !== window.google?.maps?.places?.PlacesServiceStatus?.OK ||
          !place
        ) {
          return;
        }
        const restaurant = buildRestaurantFromPlace(place);
        if (!restaurant) return;
        setQuery(restaurant.name);
        onQueryChange?.(restaurant.name);
        setPredictions([]);
        setIsFocused(false);
        onChange?.(restaurant);
      }
    );
  };

  const handleSelectSuggestion = (suggestion) => {
    if (!suggestion?.placeId) return;
    onSuggestionPicked?.(suggestion);
    if (suggestion.restaurant) {
      setQuery(suggestion.restaurant.name);
      onQueryChange?.(suggestion.restaurant.name);
      setPredictions([]);
      setIsFocused(false);
      onChange?.(suggestion.restaurant);
      return;
    }
    handleSelectPrediction({ place_id: suggestion.placeId });
  };

  const showSuggestions = !value && !query.trim() && Array.isArray(suggestions) && suggestions.length > 0;

  const handleClear = () => {
    setQuery("");
    setPredictions([]);
    onQueryChange?.("");
    onChange?.(null);
  };

  return (
    <div className={`space-y-2 ${className}`}>
      {label || value?.googleMapsUrl ? (
        <div className="flex items-center justify-between gap-3">
          {label ? <label className="text-sm font-medium text-black/72">{label}</label> : <div />}
          {value?.googleMapsUrl ? (
            <a
              href={value.googleMapsUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-[#E64646]"
            >
              Open in Maps
            </a>
          ) : null}
        </div>
      ) : null}

      <div className={`rounded-[1.35rem] border-2 ${borderClass} bg-white/90 p-3 shadow-[0_10px_24px_rgba(0,0,0,0.04)]`}>
        <div className="flex items-center gap-2">
          <Search size={16} className="text-black/35" />
          <input
            type="text"
            value={query}
            onFocus={() => setIsFocused(true)}
            onBlur={() => {
              window.setTimeout(() => setIsFocused(false), 120);
            }}
            onChange={(event) => {
              const nextValue = event.target.value;
              setQuery(nextValue);
              onQueryChange?.(nextValue);
              if (value?.placeId && nextValue.trim() !== value.name) {
                onChange?.(null);
              }
            }}
            placeholder={placeholder}
            className={`w-full bg-transparent text-[16px] text-black placeholder:text-black/35 focus:outline-none ${focusClass}`}
          />
          {query ? (
            <button
              type="button"
              onClick={handleClear}
              className={`flex h-7 w-7 items-center justify-center rounded-full border-2 ${borderClass} bg-black/5 text-black/55`}
              aria-label="Clear restaurant"
            >
              <X size={14} />
            </button>
          ) : null}
        </div>

        {value ? (
          <div className={`mt-3 rounded-[1rem] border-2 ${borderClass} bg-[#FFF7EB] px-3 py-2.5`}>
            <div className="flex items-start gap-2">
              <MapPin size={15} className="mt-0.5 shrink-0 text-[#E64646]" />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-black">{value.name}</div>
                <div className="mt-0.5 text-xs leading-5 text-black/55">{value.address || "Restaurant selected"}</div>
              </div>
            </div>
          </div>
        ) : null}

        {!ready && !loadError ? (
          <div className="mt-3 text-xs text-black/45">Loading restaurant search...</div>
        ) : null}
        {loadError ? (
          <div className="mt-3 text-xs text-black/45">{loadError}</div>
        ) : null}
        {loadingPredictions ? (
          <div className="mt-3 text-xs text-black/45">Searching...</div>
        ) : null}
        {detailsLoading ? (
          <div className="mt-3 text-xs text-black/45">Loading restaurant details...</div>
        ) : null}
        {showSuggestions ? (
          <div className="mt-3">
            {suggestionsTitle ? (
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-black/45">{suggestionsTitle}</div>
            ) : null}
            <div className={`overflow-hidden rounded-[1rem] border-2 ${borderClass} bg-[#FFFCF7]`}>
              {suggestions.map((suggestion) => (
                <button
                  key={`${suggestion.source || "s"}-${suggestion.placeId}`}
                  type="button"
                  onMouseDown={(event) => {
                    event.preventDefault();
                  }}
                  onClick={() => handleSelectSuggestion(suggestion)}
                  className={`flex w-full items-start gap-2 border-b border-black/6 px-3 py-2.5 text-left last:border-b-0 hover:bg-black/[0.03] ${borderClass}`}
                >
                  <MapPin size={14} className="mt-0.5 shrink-0 text-[#E64646]" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-black">{suggestion.name}</div>
                    {suggestion.subtitle ? <div className="truncate text-xs text-black/45">{suggestion.subtitle}</div> : null}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {showPredictions ? (
          <div className={`mt-3 overflow-hidden rounded-[1rem] border-2 ${borderClass} bg-[#FFFCF7]`}>
            {predictions.map((prediction) => (
              <button
                key={prediction.place_id}
                type="button"
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => handleSelectPrediction(prediction)}
                className={`flex w-full items-start gap-2 border-b border-black/6 px-3 py-2.5 text-left last:border-b-0 hover:bg-black/[0.03] ${borderClass}`}
              >
                <MapPin size={14} className="mt-0.5 shrink-0 text-[#E64646]" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-black">
                    {prediction.structured_formatting?.main_text || prediction.description}
                  </div>
                  <div className="truncate text-xs text-black/45">
                    {prediction.structured_formatting?.secondary_text || prediction.description}
                  </div>
                </div>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

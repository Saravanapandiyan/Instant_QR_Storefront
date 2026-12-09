import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Navigation, Loader2, Search, ShieldCheck, Maximize2, X, Check } from 'lucide-react';

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

interface BranchLocationPickerProps {
  address: string;
  onAddressChange: (address: string) => void;
  latitude: number | null;
  longitude: number | null;
  onCoordinatesChange: (lat: number, lng: number) => void;
  orderRadiusMeters: number;
  onRadiusChange: (radius: number) => void;
  geofenceEnabled: boolean;
  onGeofenceEnabledChange: (enabled: boolean) => void;
  addressError?: string;
  locationError?: string;
}

const RADIUS_PRESETS = [50, 100, 200, 500];

/** The theme's primary colour (light/dark aware), for the map pin and the order radius */
const brandColor = () =>
  getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim() || '#0F766E';

const createBranchPinIcon = () =>
  L.divIcon({
    className: 'custom-branch-pin',
    html: `<div style="width:26px;height:26px;border-radius:9999px;background:${brandColor()};border:3px solid #ffffff;box-shadow:0 4px 12px rgba(0,0,0,0.35);"></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });

export const BranchLocationPicker: React.FC<BranchLocationPickerProps> = ({
  address,
  onAddressChange,
  latitude,
  longitude,
  onCoordinatesChange,
  orderRadiusMeters,
  onRadiusChange,
  geofenceEnabled,
  onGeofenceEnabledChange,
  addressError,
  locationError,
}) => {
  const [suggestions, setSuggestions] = useState<NominatimResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [radiusText, setRadiusText] = useState<string>(String(orderRadiusMeters || 100));
  const [isFullMapOpen, setIsFullMapOpen] = useState(false);

  const addressWrapperRef = useRef<HTMLDivElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);

  // Fullscreen map refs
  const fullMapContainerRef = useRef<HTMLDivElement | null>(null);
  const fullMapRef = useRef<L.Map | null>(null);
  const fullMarkerRef = useRef<L.Marker | null>(null);
  const fullCircleRef = useRef<L.Circle | null>(null);

  // Only trigger Nominatim autocomplete when user actively types in the input
  const isUserTypingRef = useRef(false);

  useEffect(() => {
    setRadiusText(String(orderRadiusMeters || 100));
  }, [orderRadiusMeters]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (addressWrapperRef.current && !addressWrapperRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced OpenStreetMap Nominatim search ONLY when user types
  useEffect(() => {
    if (!isUserTypingRef.current) {
      return;
    }

    const query = address.trim();
    if (query.length < 3) {
      setSuggestions([]);
      setShowDropdown(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(query)}`,
          { headers: { Accept: 'application/json' } },
        );
        if (res.ok && isUserTypingRef.current) {
          const data: NominatimResult[] = await res.json();
          setSuggestions(data);
          setShowDropdown(data.length > 0);
        }
      } catch {
        // Ignore network errors during autocomplete
      } finally {
        setIsSearching(false);
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [address]);

  const reverseGeocode = async (lat: number, lng: number) => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`,
        { headers: { Accept: 'application/json' } },
      );
      if (res.ok) {
        const data = await res.json();
        if (data?.display_name) {
          isUserTypingRef.current = false;
          setShowDropdown(false);
          setSuggestions([]);
          onAddressChange(data.display_name);
        }
      }
    } catch {
      // Non-fatal if reverse geocode fails
    }
  };

  // Initialize inline Leaflet mini-map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const initialLat = latitude ?? 9.9252;
    const initialLng = longitude ?? 78.1198;

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLng],
      zoom: latitude != null && longitude != null ? 16 : 12,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([initialLat, initialLng], {
      draggable: true,
      icon: createBranchPinIcon(),
    }).addTo(map);

    const circle = L.circle([initialLat, initialLng], {
      radius: orderRadiusMeters || 100,
      color: brandColor(),
      fillColor: brandColor(),
      fillOpacity: 0.14,
      weight: 2,
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      setShowDropdown(false);
      onCoordinatesChange(pos.lat, pos.lng);
      circle.setLatLng(pos);
      reverseGeocode(pos.lat, pos.lng);
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      setShowDropdown(false);
      marker.setLatLng([lat, lng]);
      circle.setLatLng([lat, lng]);
      onCoordinatesChange(lat, lng);
      reverseGeocode(lat, lng);
    });

    mapRef.current = map;
    markerRef.current = marker;
    circleRef.current = circle;

    setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
  }, []);

  // Sync inline map marker/circle when coordinates or radius change
  useEffect(() => {
    if (!mapRef.current || !markerRef.current || !circleRef.current) return;
    if (latitude != null && longitude != null) {
      markerRef.current.setLatLng([latitude, longitude]);
      circleRef.current.setLatLng([latitude, longitude]);
      mapRef.current.setView([latitude, longitude], Math.max(mapRef.current.getZoom(), 16));
    }
    circleRef.current.setRadius(orderRadiusMeters || 100);
  }, [latitude, longitude, orderRadiusMeters]);

  // Initialize Fullscreen Map Modal when opened
  useEffect(() => {
    if (!isFullMapOpen || !fullMapContainerRef.current) return;

    const initialLat = latitude ?? 9.9252;
    const initialLng = longitude ?? 78.1198;

    const fullMap = L.map(fullMapContainerRef.current, {
      center: [initialLat, initialLng],
      zoom: latitude != null && longitude != null ? 17 : 13,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(fullMap);

    const marker = L.marker([initialLat, initialLng], {
      draggable: true,
      icon: createBranchPinIcon(),
    }).addTo(fullMap);

    const circle = L.circle([initialLat, initialLng], {
      radius: orderRadiusMeters || 100,
      color: brandColor(),
      fillColor: brandColor(),
      fillOpacity: 0.14,
      weight: 2,
    }).addTo(fullMap);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      onCoordinatesChange(pos.lat, pos.lng);
      circle.setLatLng(pos);
      reverseGeocode(pos.lat, pos.lng);
    });

    fullMap.on('click', (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      marker.setLatLng([lat, lng]);
      circle.setLatLng([lat, lng]);
      onCoordinatesChange(lat, lng);
      reverseGeocode(lat, lng);
    });

    fullMapRef.current = fullMap;
    fullMarkerRef.current = marker;
    fullCircleRef.current = circle;

    setTimeout(() => {
      fullMap.invalidateSize();
    }, 100);

    return () => {
      fullMap.remove();
      fullMapRef.current = null;
      fullMarkerRef.current = null;
      fullCircleRef.current = null;
    };
  }, [isFullMapOpen]);

  // Sync fullscreen map marker/circle when coordinates or radius change while open
  useEffect(() => {
    if (!isFullMapOpen || !fullMapRef.current || !fullMarkerRef.current || !fullCircleRef.current) {
      return;
    }
    if (latitude != null && longitude != null) {
      fullMarkerRef.current.setLatLng([latitude, longitude]);
      fullCircleRef.current.setLatLng([latitude, longitude]);
      fullMapRef.current.panTo([latitude, longitude]);
    }
    fullCircleRef.current.setRadius(orderRadiusMeters || 100);
  }, [isFullMapOpen, latitude, longitude, orderRadiusMeters]);

  const handleSelectSuggestion = (item: NominatimResult) => {
    const lat = parseFloat(item.lat);
    const lng = parseFloat(item.lon);
    isUserTypingRef.current = false;
    setShowDropdown(false);
    setSuggestions([]);
    onAddressChange(item.display_name);
    onCoordinatesChange(lat, lng);
    setGeoMessage(null);
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGeoMessage('Geolocation is not supported by your browser.');
      return;
    }
    isUserTypingRef.current = false;
    setShowDropdown(false);
    setSuggestions([]);
    setIsLocating(true);
    setGeoMessage(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        onCoordinatesChange(lat, lng);
        await reverseGeocode(lat, lng);
        setIsLocating(false);
      },
      (err) => {
        setIsLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoMessage('Location permission denied. Please allow location access or search/click on the map.');
        } else {
          setGeoMessage('Unable to fetch current location. Please search your address or click on the map.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  return (
    <div className="space-y-3">
      {/* Address Input + Use Current Location */}
      <div ref={addressWrapperRef} className="flex flex-col gap-1.5 w-full text-left relative">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-medium text-text">
            Physical Address <span className="text-danger">*</span>
          </label>
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={isLocating}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline cursor-pointer disabled:opacity-50"
          >
            {isLocating ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Navigation className="w-3 h-3" />
            )}
            <span>{isLocating ? 'Locating...' : 'Use Current Location'}</span>
          </button>
        </div>

        <div className="relative">
          <MapPin
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
          />
          <input
            type="text"
            value={address}
            onChange={(e) => {
              isUserTypingRef.current = true;
              onAddressChange(e.target.value);
              setGeoMessage(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setShowDropdown(false);
              }
            }}
            placeholder="Type address to search or click Use Current Location..."
            className={`w-full h-[44px] pl-9 pr-9 rounded-[8px] border bg-surface text-text text-xs focus:outline-none focus:ring-2 transition-colors ${
              addressError
                ? 'border-danger focus:border-danger focus:ring-danger/20'
                : 'border-border focus:border-primary focus:ring-primary/20'
            }`}
          />
          {isSearching && (
            <Search className="w-3.5 h-3.5 animate-pulse text-primary absolute right-3 top-1/2 -translate-y-1/2" />
          )}

          {/* Autocomplete Suggestions Dropdown */}
          {showDropdown && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1 z-[1000] rounded-xl border border-border bg-surface shadow-xl max-h-48 overflow-y-auto divide-y divide-border">
              {suggestions.map((item) => (
                <button
                  key={item.place_id}
                  type="button"
                  onClick={() => handleSelectSuggestion(item)}
                  className="w-full text-left px-3 py-2.5 text-xs hover:bg-surface-2 transition-colors flex items-start gap-2 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                  <span className="text-text leading-snug">{item.display_name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {addressError && <span className="text-xs text-danger">{addressError}</span>}
        {geoMessage && <span className="text-xs text-amber-500 font-medium">{geoMessage}</span>}
      </div>

      {/* Interactive Mini-Map with Fullview button */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
          <span>Tap map or drag pin to set store location</span>
          {latitude != null && longitude != null ? (
            <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">
              {latitude.toFixed(5)}, {longitude.toFixed(5)}
            </span>
          ) : (
            <span className="text-amber-500 font-semibold shrink-0">Pin not set yet</span>
          )}
        </div>

        <div className="relative">
          <div
            ref={mapContainerRef}
            className="w-full h-44 rounded-xl border border-border overflow-hidden z-0"
          />
          <button
            type="button"
            onClick={() => {
              setShowDropdown(false);
              setIsFullMapOpen(true);
            }}
            className="absolute top-2.5 right-2.5 z-[400] px-2.5 py-1.5 rounded-lg bg-surface/95 hover:bg-surface text-text border border-border shadow-md text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Open Fullscreen Map"
          >
            <Maximize2 className="w-3.5 h-3.5 text-primary" />
            <span>Full Map</span>
          </button>
        </div>

        {locationError && <span className="text-xs text-danger block">{locationError}</span>}
      </div>

      {/* Geofence Radius & Toggle */}
      <div className="p-3 rounded-xl border border-border bg-surface-2/50 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-text">In-Store Location Check</p>
              <p className="text-[10px] text-muted">
                Require customers to be inside radius when placing orders
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onGeofenceEnabledChange(!geofenceEnabled)}
            className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
              geofenceEnabled ? 'bg-primary' : 'bg-border'
            }`}
            aria-label="Toggle in-store location check"
          >
            <div
              className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                geofenceEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {geofenceEnabled && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-border/60">
            <div className="flex items-center gap-2">
              <label className="text-[11px] font-semibold text-text whitespace-nowrap">
                Radius (meters):
              </label>
              <input
                type="number"
                min={10}
                max={5000}
                inputMode="numeric"
                value={radiusText}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '' || /^\d+$/.test(val)) {
                    setRadiusText(val);
                    const parsed = parseInt(val, 10);
                    if (!Number.isNaN(parsed) && parsed >= 10 && parsed <= 5000) {
                      onRadiusChange(parsed);
                    }
                  }
                }}
                onBlur={() => {
                  const parsed = parseInt(radiusText, 10);
                  const clamped = Number.isNaN(parsed)
                    ? 100
                    : Math.min(5000, Math.max(10, parsed));
                  setRadiusText(String(clamped));
                  onRadiusChange(clamped);
                }}
                className="w-20 px-2.5 py-1 rounded-lg border border-border bg-surface text-text text-xs font-bold focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {RADIUS_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setRadiusText(String(preset));
                    onRadiusChange(preset);
                  }}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                    orderRadiusMeters === preset
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface text-muted border-border hover:text-text'
                  }`}
                >
                  {preset}m
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Fullscreen Map Modal */}
      {isFullMapOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] bg-black/75 flex items-center justify-center p-3 sm:p-6"
            onClick={() => setIsFullMapOpen(false)}
          >
            <div
              className="w-full max-w-4xl h-[85vh] bg-surface border border-border rounded-2xl shadow-2xl flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Fullscreen Map Header */}
              <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0 bg-surface-2/40">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-text truncate">
                    Pin Exact Store Location
                  </h3>
                  <p className="text-[11px] text-muted truncate">
                    Scroll to zoom, click or drag the orange pin to your store entrance
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleUseCurrentLocation}
                    disabled={isLocating}
                    className="px-2.5 py-1.5 rounded-lg border border-border bg-surface hover:border-primary/50 text-xs font-bold text-text flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isLocating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                    ) : (
                      <Navigation className="w-3.5 h-3.5 text-primary" />
                    )}
                    <span className="hidden sm:inline">
                      {isLocating ? 'Locating...' : 'Use Current Location'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsFullMapOpen(false)}
                    className="p-1.5 rounded-lg text-muted hover:text-text hover:bg-surface-2 cursor-pointer"
                    aria-label="Close full map"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Fullscreen Map Canvas */}
              <div ref={fullMapContainerRef} className="flex-1 min-h-0 w-full z-0" />

              {/* Fullscreen Map Footer */}
              <div className="px-4 py-3 border-t border-border bg-surface flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-text truncate">
                    {address || 'Click on the map to select an address'}
                  </p>
                  {latitude != null && longitude != null && (
                    <p className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                      Lat: {latitude.toFixed(6)}, Lng: {longitude.toFixed(6)} • Radius: {orderRadiusMeters}m
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setIsFullMapOpen(false)}
                  className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-on-primary text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Check className="w-4 h-4" />
                  <span>Confirm Location</span>
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};

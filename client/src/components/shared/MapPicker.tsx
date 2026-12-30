import L from 'leaflet';
import { ChevronDown, ChevronUp, Loader2, LocateFixed, Maximize2, Minimize2, Navigation, Route } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import {
  calculateBearing,
  fetchRouteSummary,
  haversineDistanceKm,
  type RouteSummary,
} from '@/utils/geocoding';

const pickupIcon = L.divIcon({
  className: '',
  html: `<div style="filter:drop-shadow(0 3px 6px rgba(20,33,61,0.35));display:flex;align-items:center;justify-content:center;">
    <svg width="32" height="40" viewBox="0 0 32 40" fill="none" aria-hidden="true">
      <path d="M16 1C7.716 1 1 7.716 1 16c0 10.5 15 23 15 23s15-12.5 15-23C31 7.716 24.284 1 16 1Z" fill="#14213D" stroke="#FFFFFF" stroke-width="2"/>
      <circle cx="16" cy="15.5" r="5.5" fill="#1E7F4F" stroke="#FFFFFF" stroke-width="2"/>
    </svg>
  </div>`,
  iconSize: [32, 40],
  iconAnchor: [16, 39],
  popupAnchor: [0, -36],
});

const secondaryIcon = L.divIcon({
  className: '',
  html: `<div style="filter:drop-shadow(0 3px 6px rgba(20,33,61,0.3));display:flex;align-items:center;justify-content:center;">
    <svg width="28" height="36" viewBox="0 0 32 40" fill="none" aria-hidden="true">
      <path d="M16 1C7.716 1 1 7.716 1 16c0 10.5 15 23 15 23s15-12.5 15-23C31 7.716 24.284 1 16 1Z" fill="#F4B400" stroke="#14213D" stroke-width="2.2"/>
      <circle cx="16" cy="15.5" r="4.5" fill="#14213D"/>
    </svg>
  </div>`,
  iconSize: [28, 36],
  iconAnchor: [14, 35],
  popupAnchor: [0, -32],
});

function createDirectionArrowIcon(degrees: number) {
  return L.divIcon({
    className: '',
    html: `<div style="width:24px;height:24px;border-radius:9999px;background:#FFFFFF;border:2px solid #14213D;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(20,33,61,0.25);transform:rotate(${degrees}deg);">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="#14213D" aria-hidden="true">
        <path d="M12 2L19 20L12 16L5 20L12 2Z" />
      </svg>
    </div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

function LocationClickHandler({ onChange }: { onChange: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onChange(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    },
  });
  return null;
}

function MapViewportUpdater({
  lat,
  lng,
  secondaryPoint,
  isFullscreen,
  fullscreenControlsOpen,
}: {
  lat: number;
  lng: number;
  secondaryPoint?: { lat: number; lng: number } | null;
  isFullscreen: boolean;
  fullscreenControlsOpen: boolean;
}) {
  const map = useMap();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      map.invalidateSize();
      if (secondaryPoint) {
        const dist = haversineDistanceKm({ lat, lng }, secondaryPoint);
        if (dist >= 0.05) {
          const bounds = L.latLngBounds([
            [lat, lng],
            [secondaryPoint.lat, secondaryPoint.lng],
          ]);
          map.fitBounds(bounds, { padding: [52, 52], maxZoom: 14, animate: true });
          return;
        }
      }
      map.setView([lat, lng], Math.max(map.getZoom(), 13), { animate: true });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [map, lat, lng, secondaryPoint, isFullscreen, fullscreenControlsOpen]);

  return null;
}

export function MapPicker({
  lat,
  lng,
  onChange,
  onLocateCurrent,
  isLocating = false,
  showRoute = true,
  secondaryPoint,
  primaryLabel = 'Pickup',
  secondaryLabel = 'Drop',
  primaryDetails,
  secondaryDetails,
  fullscreenControls,
  heightClass = 'h-60',
}: {
  lat: number;
  lng: number;
  onChange?: (lat: number, lng: number) => void;
  onLocateCurrent?: () => void;
  isLocating?: boolean;
  showRoute?: boolean;
  secondaryPoint?: { lat: number; lng: number } | null;
  primaryLabel?: string;
  secondaryLabel?: string;
  primaryDetails?: string;
  secondaryDetails?: string;
  fullscreenControls?: ReactNode;
  heightClass?: string;
}) {
  const [internalLocating, setInternalLocating] = useState(false);
  const [locateError, setLocateError] = useState('');
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenControlsOpen, setFullscreenControlsOpen] = useState(true);
  const pushedHistoryRef = useRef(false);

  const openFullscreen = useCallback(() => {
    if (!pushedHistoryRef.current) {
      window.history.pushState(
        { ...(window.history.state as Record<string, unknown> | null), mapFullscreen: true },
        '',
      );
      pushedHistoryRef.current = true;
    }
    setFullscreenControlsOpen(true);
    setIsFullscreen(true);
  }, []);

  const closeFullscreen = useCallback(() => {
    if (pushedHistoryRef.current) {
      pushedHistoryRef.current = false;
      window.history.back();
    } else {
      setIsFullscreen(false);
    }
  }, []);

  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeFullscreen();
      }
    };
    const handlePopState = () => {
      pushedHistoryRef.current = false;
      setIsFullscreen(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('popstate', handlePopState);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isFullscreen, closeFullscreen]);

  const secondaryLat = secondaryPoint?.lat;
  const secondaryLng = secondaryPoint?.lng;

  useEffect(() => {
    if (!showRoute || secondaryLat === undefined || secondaryLng === undefined) {
      setRouteSummary(null);
      return;
    }

    const from = { lat, lng };
    const to = { lat: secondaryLat, lng: secondaryLng };
    const straightKm = haversineDistanceKm(from, to);
    const { degrees, cardinal } = calculateBearing(from, to);

    setRouteSummary({
      coordinates: [
        [from.lat, from.lng],
        [to.lat, to.lng],
      ],
      distanceKm: straightKm,
      durationMinutes: null,
      bearingDegrees: degrees,
      directionLabel: `${cardinal} (${degrees}°)`,
      isRoadRoute: false,
    });

    const controller = new AbortController();
    fetchRouteSummary(from, to, controller.signal).then((summary) => {
      if (!controller.signal.aborted) {
        setRouteSummary(summary);
      }
    });

    return () => controller.abort();
  }, [lat, lng, secondaryLat, secondaryLng, showRoute]);

  const midpoint = useMemo<[number, number] | null>(() => {
    if (!routeSummary || routeSummary.coordinates.length < 2) return null;
    const midIdx = Math.floor(routeSummary.coordinates.length / 2);
    return routeSummary.coordinates[midIdx] || null;
  }, [routeSummary]);

  const arrowIcon = useMemo(() => {
    if (!routeSummary) return null;
    return createDirectionArrowIcon(routeSummary.bearingDegrees);
  }, [routeSummary]);

  const handleLocateClick = () => {
    setLocateError('');
    if (onLocateCurrent) {
      onLocateCurrent();
      return;
    }
    if (!onChange) return;
    if (!navigator.geolocation) {
      setLocateError('Geolocation not supported by this browser.');
      return;
    }
    setInternalLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setInternalLocating(false);
        onChange(Number(pos.coords.latitude.toFixed(6)), Number(pos.coords.longitude.toFixed(6)));
      },
      () => {
        setInternalLocating(false);
        setLocateError('Location permission denied.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  const locatingNow = isLocating || internalLocating;
  const canLocate = Boolean(onLocateCurrent || onChange);

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex h-screen w-screen flex-col bg-white'
          : `relative w-full overflow-hidden rounded-[8px] border border-slate-200 ${heightClass}`
      }
    >
      {isFullscreen ? (
        <div
          key="fs-toolbar"
          className="relative z-[600] shrink-0 border-b border-slate-200 bg-white px-3 py-2.5 shadow-sm sm:px-5"
        >
          <div className="mx-auto max-w-[1200px] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-[#14213D]">Full Screen Map</span>
                {fullscreenControls && (
                  <button
                    type="button"
                    onClick={() => setFullscreenControlsOpen((prev) => !prev)}
                    className="inline-flex items-center gap-1 rounded-[6px] border border-slate-200 bg-[#F6F7F9] px-2 py-1 text-xs font-semibold text-[#14213D] hover:bg-slate-200"
                  >
                    {fullscreenControlsOpen ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" />
                        Hide Search
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" />
                        Edit Pickup &amp; Drop
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {canLocate && (
                  <button
                    type="button"
                    onClick={handleLocateClick}
                    disabled={locatingNow}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border border-slate-200 bg-[#F6F7F9] px-2.5 py-1.5 text-xs font-semibold text-[#14213D] transition hover:bg-[#F4B400] disabled:opacity-60"
                  >
                    {locatingNow ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <LocateFixed className="h-3.5 w-3.5" />
                    )}
                    <span>{locatingNow ? 'Locating...' : 'Current Location'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeFullscreen}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] bg-[#14213D] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#14213D]/90"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>Exit Full Screen</span>
                </button>
              </div>
            </div>

            {fullscreenControls && fullscreenControlsOpen && (
              <div className="pt-0.5">{fullscreenControls}</div>
            )}
          </div>
        </div>
      ) : null}

      <div
        key="map-canvas"
        className={isFullscreen ? 'relative z-10 min-h-0 flex-1 w-full' : 'relative h-full w-full'}
      >
        <MapContainer center={[lat, lng]} zoom={12} attributionControl={false} className="h-full w-full">
          <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <MapViewportUpdater
            lat={lat}
            lng={lng}
            secondaryPoint={secondaryPoint}
            isFullscreen={isFullscreen}
            fullscreenControlsOpen={fullscreenControlsOpen}
          />

          {showRoute && routeSummary && (
            <Polyline
              positions={routeSummary.coordinates}
              pathOptions={{
                color: '#14213D',
                weight: routeSummary.isRoadRoute ? 4 : 3,
                opacity: 0.9,
                dashArray: routeSummary.isRoadRoute ? undefined : '6 6',
              }}
            />
          )}

          <Marker
            position={[lat, lng]}
            icon={pickupIcon}
            draggable={Boolean(onChange)}
            eventHandlers={
              onChange
                ? {
                    dragend: (e) => {
                      const pos = e.target.getLatLng();
                      onChange(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
                    },
                  }
                : undefined
            }
          >
            <Popup>
              <div className="space-y-0.5 text-xs">
                <p className="font-bold text-[#14213D]">{primaryLabel}</p>
                {primaryDetails && <p className="text-slate-600">{primaryDetails}</p>}
              </div>
            </Popup>
          </Marker>

          {secondaryPoint && (
            <Marker position={[secondaryPoint.lat, secondaryPoint.lng]} icon={secondaryIcon}>
              <Popup>
                <div className="space-y-0.5 text-xs">
                  <p className="font-bold text-[#14213D]">{secondaryLabel}</p>
                  {secondaryDetails && <p className="text-slate-600">{secondaryDetails}</p>}
                </div>
              </Popup>
            </Marker>
          )}

          {showRoute && routeSummary && midpoint && arrowIcon && routeSummary.distanceKm >= 0.2 && (
            <Marker position={midpoint} icon={arrowIcon} interactive={false} />
          )}

          {onChange && <LocationClickHandler onChange={onChange} />}
        </MapContainer>

        {!isFullscreen && (
          <div className="absolute right-2.5 top-2.5 z-[400] flex items-center gap-2">
            {canLocate && (
              <button
                type="button"
                onClick={handleLocateClick}
                disabled={locatingNow}
                title="Use current location"
                aria-label="Use current location"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-[#14213D] shadow-sm backdrop-blur transition hover:bg-[#F4B400] disabled:opacity-60"
              >
                {locatingNow ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <LocateFixed className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">{locatingNow ? 'Locating...' : 'Current Location'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={openFullscreen}
              title="Full screen preview"
              aria-label="Full screen preview"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-[#14213D] shadow-sm backdrop-blur transition hover:bg-[#14213D] hover:text-white"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Full Screen</span>
            </button>
          </div>
        )}

        {locateError && (
          <div className="absolute right-2.5 top-14 z-[400] rounded-[6px] border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-medium text-[#B3261E] shadow-sm">
            {locateError}
          </div>
        )}

        {showRoute && routeSummary && secondaryPoint && (
          <div
            className={
              isFullscreen
                ? 'pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 z-[400] flex flex-col items-stretch gap-1.5'
                : 'pointer-events-none absolute bottom-2 left-2 right-2 z-[400] flex flex-col items-start gap-1.5 sm:bottom-2.5 sm:left-2.5 sm:right-2.5 sm:items-stretch'
            }
          >
            <div
              className={
                isFullscreen
                  ? 'pointer-events-auto w-full rounded-[8px] border border-slate-200 bg-white/95 px-3 py-2 text-xs text-[#14213D] shadow-sm backdrop-blur'
                  : 'pointer-events-auto w-fit max-w-full rounded-[8px] border border-slate-200 bg-white/95 px-2 py-1 text-[11px] text-[#14213D] shadow-sm backdrop-blur sm:w-full sm:px-3 sm:py-2 sm:text-xs'
              }
            >
              <div className="flex items-center justify-between gap-1.5 sm:flex-wrap sm:gap-x-2 sm:gap-y-1">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Route className="h-3.5 w-3.5 text-[#1E7F4F] sm:h-4 sm:w-4" />
                  <span className={isFullscreen ? 'inline' : 'hidden sm:inline'}>
                    {primaryLabel} → {secondaryLabel}
                  </span>
                </span>
                <div className="flex items-center gap-1.5 sm:flex-wrap sm:gap-2">
                  <span className="tabular-nums font-bold">{routeSummary.distanceKm} km</span>
                  {routeSummary.durationMinutes !== null && (
                    <>
                      <span className="text-slate-300">•</span>
                      <span className="tabular-nums text-slate-600">~{routeSummary.durationMinutes} min</span>
                    </>
                  )}
                  <span className="text-slate-300">•</span>
                  <span className="inline-flex items-center gap-1 rounded bg-[#F6F7F9] px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 sm:text-[11px]">
                    <Navigation
                      className="h-2.5 w-2.5 text-[#14213D] sm:h-3 sm:w-3"
                      style={{ transform: `rotate(${routeSummary.bearingDegrees - 45}deg)` }}
                    />
                    <span className={isFullscreen ? 'hidden' : 'sm:hidden'}>
                      {routeSummary.directionLabel.split(' ')[0]}
                    </span>
                    <span className={isFullscreen ? 'inline' : 'hidden sm:inline'}>
                      {routeSummary.directionLabel}
                    </span>
                  </span>
                </div>
              </div>
              {(primaryDetails || secondaryDetails) && (
                <div
                  className={
                    isFullscreen
                      ? 'mt-1 grid gap-1 border-t border-slate-100 pt-1 text-[11px] text-slate-600 sm:grid-cols-2'
                      : 'mt-1 hidden gap-1 border-t border-slate-100 pt-1 text-[11px] text-slate-600 sm:grid sm:grid-cols-2'
                  }
                >
                  {primaryDetails && (
                    <p className="flex items-center gap-1.5 truncate" title={primaryDetails}>
                      <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-[#14213D] bg-[#1E7F4F]" />
                      <span className="truncate">
                        <span className="font-semibold text-[#14213D]">{primaryLabel}:</span> {primaryDetails}
                      </span>
                    </p>
                  )}
                  {secondaryDetails && (
                    <p className="flex items-center gap-1.5 truncate" title={secondaryDetails}>
                      <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-[#14213D] bg-[#F4B400]" />
                      <span className="truncate">
                        <span className="font-semibold text-[#14213D]">{secondaryLabel}:</span> {secondaryDetails}
                      </span>
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

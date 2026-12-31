import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  Compass,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { LocationPickerMap } from '@/components/customer/LocationPickerMap';
import { NotificationBell } from '@/components/shared/NotificationBell';
import { useToast } from '@/context/ToastContext';
import { useLiveUserLocation } from '@/hooks/useLiveUserLocation';
import { api } from '@/services/api';
import {
  autocompleteMapLocations,
  calculateMapDrivingRoute,
  reverseGeocodeMapPoint,
} from '@/services/maps.api';
import type { SavedPlace } from '@/types/api.types';
import type {
  CorrectionType,
  DiscoveryTripMode,
  MapAutocompleteItem,
  MapCoordinates,
  RideBookingDraft,
} from '@/types/map.types';
import { hasValidCoords, isSameRideLocation, loadRideDraft, saveRideDraft } from '@/utils/ride-draft';

type ActiveField = 'pickup' | 'destination';
type ViewMode = 'search' | 'map';

export function PlanYourRidePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { userLocation } = useLiveUserLocation(true);
  const { showToast } = useToast();

  const initialDraft = useMemo(() => {
    const routeState = (location.state as Partial<RideBookingDraft> | null) ?? null;
    const paramTrip = searchParams.get('tripType');
    const resolvedTripType: DiscoveryTripMode =
      paramTrip === 'Round-Trip' || routeState?.tripType === 'Round-Trip'
        ? 'Round-Trip'
        : paramTrip === 'Hourly' || routeState?.tripType === 'Hourly'
          ? 'Hourly'
          : paramTrip === 'One-Way' || routeState?.tripType === 'One-Way'
            ? 'One-Way'
            : loadRideDraft(routeState).tripType;
    return {
      ...loadRideDraft(routeState),
      tripType: resolvedTripType,
    };
  }, [location.state, searchParams]);

  const [tripType, setTripType] = useState<DiscoveryTripMode>(initialDraft.tripType);
  const [expectedHours, setExpectedHours] = useState<number>(initialDraft.expectedHours || 4);
  const [pickupQuery, setPickupQuery] = useState(
    initialDraft.pickupAddress || initialDraft.pickupArea || initialDraft.pickupCity || '',
  );
  const [dropQuery, setDropQuery] = useState(
    initialDraft.destinationAddress ||
      initialDraft.destinationArea ||
      initialDraft.destinationCity ||
      '',
  );

  const [pickupMeta, setPickupMeta] = useState({
    city: initialDraft.pickupCity,
    pincode: initialDraft.pickupPincode,
    area: initialDraft.pickupArea,
    district: initialDraft.pickupDistrict,
    placeId: initialDraft.pickupPlaceId,
    coords: initialDraft.pickupCoordinates as MapCoordinates | null,
  });

  const [dropMeta, setDropMeta] = useState({
    city: initialDraft.destinationCity,
    pincode: initialDraft.destinationPincode,
    area: initialDraft.destinationArea,
    district: initialDraft.destinationDistrict,
    placeId: initialDraft.destinationPlaceId,
    coords: initialDraft.destinationCoordinates as MapCoordinates | null,
    category: initialDraft.category,
  });

  const bothReadyOnLoad =
    hasValidCoords(initialDraft.pickupCoordinates) &&
    hasValidCoords(initialDraft.destinationCoordinates);

  const [activeField, setActiveField] = useState<ActiveField>(
    hasValidCoords(initialDraft.pickupCoordinates) && !hasValidCoords(initialDraft.destinationCoordinates)
      ? 'destination'
      : 'pickup',
  );
  const [viewMode, setViewMode] = useState<ViewMode>(bothReadyOnLoad ? 'map' : 'search');
  const [centerPinMode, setCenterPinMode] = useState<'route' | ActiveField>('route');

  const pickupInputRef = useRef<HTMLInputElement>(null);
  const dropInputRef = useRef<HTMLInputElement>(null);
  const userTypedPickupRef = useRef(false);
  const mountedRef = useRef(true);

  // Autocomplete panel state
  const [results, setResults] = useState<MapAutocompleteItem[]>([]);
  const [loadingResults, setLoadingResults] = useState(false);
  const [backendUnavailable, setBackendUnavailable] = useState(false);
  const [correctionInfo, setCorrectionInfo] = useState<{
    originalQuery: string;
    correctedQuery: string;
    correctionApplied: boolean;
    correctionType: CorrectionType;
  }>({
    originalQuery: '',
    correctedQuery: '',
    correctionApplied: false,
    correctionType: null,
  });
  const [page, setPage] = useState(1);
  const [totalResults, setTotalResults] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [forceExact, setForceExact] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // Route preview state
  const [routeState, setRouteState] = useState<{
    status: 'idle' | 'loading' | 'ready' | 'unavailable';
    distanceKm: number | null;
    durationMinutes: number | null;
    geometry: [number, number][] | null;
  }>({
    status: 'idle',
    distanceKm: initialDraft.routeDistanceKm,
    durationMinutes: initialDraft.routeDurationMin,
    geometry: null,
  });

  const reverseAbortRef = useRef<AbortController | null>(null);

  // Local configured / saved service places
  const { data: savedPlaces = [] } = useQuery({
    queryKey: ['customer-saved-places'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: SavedPlace[] }>('/customers/saved-places');
      return res.data.data;
    },
  });

  const localConfiguredItems = useMemo<MapAutocompleteItem[]>(
    () =>
      savedPlaces.map((p) => ({
        placeId: `saved-${p._id}`,
        title: p.label,
        category: 'Saved Place',
        address: p.address,
        area: p.label,
        city: 'Kolkata',
        district: '',
        state: 'West Bengal',
        country: 'India',
        pincode: p.address.match(/\b(\d{6})\b/)?.[1] ?? '',
        lat: p.location.coordinates[1],
        lng: p.location.coordinates[0],
        source: 'configured',
        matchType: 'exact',
      })),
    [savedPlaces],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      reverseAbortRef.current?.abort();
    };
  }, []);

  // Persist draft whenever state updates
  useEffect(() => {
    saveRideDraft({
      tripType,
      pickupCity: pickupMeta.city,
      pickupPincode: pickupMeta.pincode,
      pickupArea: pickupMeta.area,
      pickupDistrict: pickupMeta.district,
      pickupAddress: pickupQuery,
      pickupPlaceId: pickupMeta.placeId,
      pickupCoordinates: pickupMeta.coords,
      destinationCity: dropMeta.city,
      destinationPincode: dropMeta.pincode,
      destinationArea: dropMeta.area,
      destinationDistrict: dropMeta.district,
      destinationAddress: dropQuery,
      destinationPlaceId: dropMeta.placeId,
      destinationCoordinates: dropMeta.coords,
      routeDistanceKm: routeState.distanceKm,
      routeDurationMin: routeState.durationMinutes,
      travelDate: initialDraft.travelDate,
      travelTime: initialDraft.travelTime,
      expectedHours,
      category: dropMeta.category,
    });
  }, [
    tripType,
    expectedHours,
    pickupMeta,
    pickupQuery,
    dropMeta,
    dropQuery,
    routeState.distanceKm,
    routeState.durationMinutes,
    initialDraft.travelDate,
    initialDraft.travelTime,
  ]);

  // Focus appropriate input on initial search view
  useEffect(() => {
    if (bothReadyOnLoad) return;
    if (hasValidCoords(initialDraft.pickupCoordinates)) {
      dropInputRef.current?.focus();
    } else {
      pickupInputRef.current?.focus();
    }
    // Focus once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyGpsCoordsAsPickup = useCallback(
    async (lat: number, lng: number, quiet: boolean) => {
      try {
        const rev = await reverseGeocodeMapPoint(lat, lng);
        if (!mountedRef.current || (quiet && userTypedPickupRef.current)) return;
        setPickupQuery(rev.formattedAddress);
        setPickupMeta({
          city: rev.city || rev.locality,
          pincode: rev.pincode,
          area: rev.locality || rev.city,
          district: rev.district,
          placeId: `gps-${lat}-${lng}`,
          coords: { lat, lng },
        });
        if (!quiet) {
          showToast(
            rev.pincode ? `GPS Pickup detected (PIN ${rev.pincode})` : 'GPS Pickup detected.',
            'success',
          );
          if (hasValidCoords(dropMeta.coords)) {
            setCenterPinMode('route');
            setViewMode('map');
          } else {
            setActiveField('destination');
            window.setTimeout(() => dropInputRef.current?.focus(), 40);
          }
        }
      } catch {
        if (!mountedRef.current || (quiet && userTypedPickupRef.current)) return;
        setPickupQuery(`Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
        setPickupMeta((prev) => ({
          ...prev,
          placeId: `gps-${lat}-${lng}`,
          coords: { lat, lng },
        }));
      } finally {
        if (mountedRef.current) setGpsLoading(false);
      }
    },
    [dropMeta.coords, showToast],
  );

  const detectPickupGps = useCallback(
    async (quiet: boolean) => {
      if (userLocation && !quiet) {
        setGpsLoading(true);
        await applyGpsCoordsAsPickup(userLocation.lat, userLocation.lng, false);
        return;
      }
      if (!navigator.geolocation) {
        if (!quiet) showToast('Geolocation is not supported by your browser.', 'error');
        return;
      }
      setGpsLoading(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (quiet && userTypedPickupRef.current) {
            if (mountedRef.current) setGpsLoading(false);
            return;
          }
          const lat = Number(pos.coords.latitude.toFixed(6));
          const lng = Number(pos.coords.longitude.toFixed(6));
          void applyGpsCoordsAsPickup(lat, lng, quiet);
        },
        () => {
          if (!mountedRef.current) return;
          setGpsLoading(false);
          if (!quiet) {
            showToast('Unable to detect GPS location. Search or pick on map.', 'error');
          }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
      );
    },
    [applyGpsCoordsAsPickup, showToast, userLocation],
  );

  // Silent initial auto-GPS when Pickup is completely empty
  useEffect(() => {
    if (!pickupQuery.trim() && !hasValidCoords(pickupMeta.coords)) {
      void detectPickupGps(true);
    }
    // Mount check only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeQuery = activeField === 'pickup' ? pickupQuery : dropQuery;

  // Autocomplete search pipeline (380ms debounce, AbortController)
  useEffect(() => {
    if (viewMode !== 'search') return;
    const trimmed = activeQuery.trim();
    setBackendUnavailable(false);

    if (trimmed.length < 3) {
      const lower = trimmed.toLowerCase();
      const pinMatch = trimmed.match(/\b(\d{6})\b/);
      const filteredLocal = localConfiguredItems
        .filter((item) => {
          if (!lower) return true;
          const hay = `${item.title} ${item.address} ${item.pincode}`.toLowerCase();
          return hay.includes(lower) || (pinMatch && item.pincode === pinMatch[1]);
        })
        .slice(0, 6);

      setResults(filteredLocal);
      setTotalResults(filteredLocal.length);
      setHasMore(false);
      setPage(1);
      setCorrectionInfo({
        originalQuery: trimmed,
        correctedQuery: trimmed,
        correctionApplied: false,
        correctionType: null,
      });
      setLoadingResults(false);
      return;
    }

    const controller = new AbortController();
    setLoadingResults(true);

    const timer = window.setTimeout(async () => {
      try {
        const res = await autocompleteMapLocations(
          {
            text: trimmed,
            role: activeField === 'pickup' ? 'pickup' : 'destination',
            page: 1,
            limit: 20,
            exact: forceExact,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;

        // Prepend matching local saved places if not already present
        const lower = trimmed.toLowerCase();
        const matchingSaved = localConfiguredItems.filter((item) =>
          `${item.title} ${item.address} ${item.pincode}`.toLowerCase().includes(lower),
        );
        const merged = [
          ...matchingSaved,
          ...res.results.filter(
            (r) => !matchingSaved.some((s) => s.placeId === r.placeId),
          ),
        ];

        setResults(merged);
        setTotalResults(res.total + matchingSaved.length);
        setHasMore(res.hasMore);
        setPage(1);
        setCorrectionInfo({
          originalQuery: res.originalQuery,
          correctedQuery: res.correctedQuery,
          correctionApplied: res.correctionApplied,
          correctionType: res.correctionType,
        });
      } catch {
        if (!controller.signal.aborted) {
          setBackendUnavailable(true);
          setResults([]);
          setHasMore(false);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingResults(false);
        }
      }
    }, 380);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [activeQuery, activeField, viewMode, forceExact, localConfiguredItems]);

  const handleLoadMore = async () => {
    const nextPage = page + 1;
    setLoadingResults(true);
    try {
      const res = await autocompleteMapLocations({
        text: activeQuery.trim(),
        role: activeField === 'pickup' ? 'pickup' : 'destination',
        page: nextPage,
        limit: 20,
        exact: forceExact,
      });
      setResults((prev) => {
        const seen = new Set(prev.map((item) => item.placeId));
        return [...prev, ...res.results.filter((item) => !seen.has(item.placeId))];
      });
      setPage(nextPage);
      setHasMore(res.hasMore);
    } catch {
      showToast('Unable to load additional places.', 'error');
    } finally {
      setLoadingResults(false);
    }
  };

  const applySuggestion = (item: MapAutocompleteItem) => {
    const fallbackCoords =
      hasValidCoords({ lat: item.lat, lng: item.lng })
        ? { lat: item.lat, lng: item.lng }
        : { lat: 22.5726, lng: 88.3639 };

    if (activeField === 'pickup') {
      setPickupQuery(item.address || item.title);
      const nextPickupCoords = fallbackCoords;
      setPickupMeta({
        city: item.city || item.title,
        pincode: item.pincode,
        area: item.area || item.title,
        district: item.district,
        placeId: item.placeId,
        coords: nextPickupCoords,
      });
      if (hasValidCoords(dropMeta.coords)) {
        setCenterPinMode('route');
        setViewMode('map');
      } else {
        setActiveField('destination');
        window.setTimeout(() => dropInputRef.current?.focus(), 40);
      }
    } else {
      setDropQuery(item.address || item.title);
      const nextDropCoords = fallbackCoords;
      setDropMeta({
        city: item.city || item.title,
        pincode: item.pincode,
        area: item.area || item.title,
        district: item.district,
        placeId: item.placeId,
        coords: nextDropCoords,
        category: item.category,
      });
      if (hasValidCoords(pickupMeta.coords)) {
        setCenterPinMode('route');
        setViewMode('map');
      } else {
        setActiveField('pickup');
        window.setTimeout(() => pickupInputRef.current?.focus(), 40);
      }
    }
    setForceExact(false);
  };

  const handleFieldTextChange = (side: ActiveField, text: string) => {
    if (side === 'pickup') {
      userTypedPickupRef.current = true;
      setPickupQuery(text);
    } else {
      setDropQuery(text);
    }
    setActiveField(side);
    setForceExact(false);
    setViewMode('search');

    // Immediate match if local configured location matches typed text or extracted 6-digit PIN
    const pin = text.match(/\b(\d{6})\b/)?.[1];
    if (pin) {
      const localPinMatch = localConfiguredItems.find((item) => item.pincode === pin);
      if (localPinMatch) {
        if (side === 'pickup') {
          setPickupMeta((prev) => ({ ...prev, pincode: localPinMatch.pincode }));
        } else {
          setDropMeta((prev) => ({ ...prev, pincode: localPinMatch.pincode }));
        }
      }
    }
  };

  const handleSwap = () => {
    const prevPickupQ = pickupQuery;
    const prevPickupM = pickupMeta;

    setPickupQuery(dropQuery);
    setPickupMeta({
      city: dropMeta.city,
      pincode: dropMeta.pincode,
      area: dropMeta.area,
      district: dropMeta.district,
      placeId: dropMeta.placeId,
      coords: dropMeta.coords,
    });

    setDropQuery(prevPickupQ);
    setDropMeta({
      city: prevPickupM.city,
      pincode: prevPickupM.pincode,
      area: prevPickupM.area,
      district: prevPickupM.district,
      placeId: prevPickupM.placeId,
      coords: prevPickupM.coords,
      category: dropMeta.category,
    });
  };

  const sameLocation = isSameRideLocation(
    pickupMeta.placeId,
    pickupMeta.coords,
    dropMeta.placeId,
    dropMeta.coords,
  );

  // Live OSRM driving route calculation
  useEffect(() => {
    if (!hasValidCoords(pickupMeta.coords) || !hasValidCoords(dropMeta.coords) || sameLocation) {
      setRouteState({
        status: 'idle',
        distanceKm: null,
        durationMinutes: null,
        geometry: null,
      });
      return;
    }

    const controller = new AbortController();
    setRouteState((prev) => ({ ...prev, status: 'loading' }));

    calculateMapDrivingRoute(pickupMeta.coords, dropMeta.coords, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setRouteState({
          status: 'ready',
          distanceKm: res.distanceKm,
          durationMinutes: res.durationMinutes,
          geometry: res.geometry,
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setRouteState({
          status: 'unavailable',
          distanceKm: null,
          durationMinutes: null,
          geometry: null,
        });
      });

    return () => controller.abort();
  }, [pickupMeta.coords, dropMeta.coords, sameLocation]);

  const handleMapCenterChanged = useCallback(
    async (lat: number, lng: number) => {
      if (centerPinMode === 'route') return;
      reverseAbortRef.current?.abort();
      const controller = new AbortController();
      reverseAbortRef.current = controller;

      if (centerPinMode === 'pickup') {
        setPickupMeta((prev) => ({
          ...prev,
          placeId: `pin-${lat}-${lng}`,
          coords: { lat, lng },
        }));
      } else {
        setDropMeta((prev) => ({
          ...prev,
          placeId: `pin-${lat}-${lng}`,
          coords: { lat, lng },
        }));
      }

      try {
        const rev = await reverseGeocodeMapPoint(lat, lng, controller.signal);
        if (controller.signal.aborted || !mountedRef.current) return;
        if (centerPinMode === 'pickup') {
          setPickupQuery(rev.formattedAddress);
          setPickupMeta({
            city: rev.city || rev.locality,
            pincode: rev.pincode,
            area: rev.locality || rev.city,
            district: rev.district,
            placeId: `pin-${lat}-${lng}`,
            coords: { lat, lng },
          });
        } else {
          setDropQuery(rev.formattedAddress);
          setDropMeta((prev) => ({
            ...prev,
            city: rev.city || rev.locality,
            pincode: rev.pincode,
            area: rev.locality || rev.city,
            district: rev.district,
            placeId: `pin-${lat}-${lng}`,
            coords: { lat, lng },
          }));
        }
      } catch {
        // Ignore aborted reverse geocodes
      }
    },
    [centerPinMode],
  );

  const canConfirm =
    Boolean(pickupQuery.trim()) &&
    Boolean(dropQuery.trim()) &&
    hasValidCoords(pickupMeta.coords) &&
    hasValidCoords(dropMeta.coords) &&
    !sameLocation;

  const handleConfirm = async () => {
    if (!canConfirm || confirming) return;
    setConfirming(true);
    try {
      let nextPickupMeta = { ...pickupMeta };
      let nextDropMeta = { ...dropMeta };
      let nextPickupQuery = pickupQuery;
      let nextDropQuery = dropQuery;

      if (!nextPickupMeta.pincode && pickupQuery.trim().length >= 3) {
        try {
          const auto = await autocompleteMapLocations({
            text: pickupQuery.trim(),
            role: 'pickup',
            page: 1,
            limit: 5,
          });
          if (auto.results.length === 1 && auto.results[0].pincode) {
            const match = auto.results[0];
            nextPickupQuery = match.address;
            nextPickupMeta = {
              ...nextPickupMeta,
              pincode: match.pincode,
              city: match.city || nextPickupMeta.city,
              area: match.area || nextPickupMeta.area,
              district: match.district || nextPickupMeta.district,
            };
          }
        } catch {
          // Non-fatal
        }
      }

      if (!nextDropMeta.pincode && dropQuery.trim().length >= 3) {
        try {
          const auto = await autocompleteMapLocations({
            text: dropQuery.trim(),
            role: 'destination',
            page: 1,
            limit: 5,
          });
          if (auto.results.length === 1 && auto.results[0].pincode) {
            const match = auto.results[0];
            nextDropQuery = match.address;
            nextDropMeta = {
              ...nextDropMeta,
              pincode: match.pincode,
              city: match.city || nextDropMeta.city,
              area: match.area || nextDropMeta.area,
              district: match.district || nextDropMeta.district,
            };
          }
        } catch {
          // Non-fatal
        }
      }

      const finalPickupCoords = nextPickupMeta.coords ?? { lat: 22.5726, lng: 88.3639 };
      const finalDropCoords = nextDropMeta.coords ?? { lat: 22.579, lng: 88.434 };

      const payload: RideBookingDraft = {
        tripType,
        pickupCity: nextPickupMeta.city || nextPickupQuery,
        pickupPincode: nextPickupMeta.pincode,
        pickupArea: nextPickupMeta.area || nextPickupMeta.city || nextPickupQuery,
        pickupDistrict: nextPickupMeta.district,
        pickupAddress: nextPickupQuery,
        pickupPlaceId: nextPickupMeta.placeId,
        pickupCoordinates: finalPickupCoords,
        destinationCity: nextDropMeta.city || nextDropQuery,
        destinationPincode: nextDropMeta.pincode,
        destinationArea: nextDropMeta.area || nextDropMeta.city || nextDropQuery,
        destinationDistrict: nextDropMeta.district,
        destinationAddress: nextDropQuery,
        destinationPlaceId: nextDropMeta.placeId,
        destinationCoordinates: finalDropCoords,
        routeDistanceKm: routeState.distanceKm,
        routeDurationMin: routeState.durationMinutes,
        travelDate: initialDraft.travelDate,
        travelTime: initialDraft.travelTime,
        expectedHours,
        category: nextDropMeta.category,
      };

      saveRideDraft(payload);
      navigate('/customer/select-car', {
        state: {
          tripType: payload.tripType,
          pickupCity: payload.pickupCity,
          pickupPincode: payload.pickupPincode,
          pickupArea: payload.pickupArea,
          pickupDistrict: payload.pickupDistrict,
          pickupAddress: payload.pickupAddress,
          pickupCoordinates: payload.pickupCoordinates,
          destinationCity: payload.destinationCity,
          destinationPincode: payload.destinationPincode,
          destinationArea: payload.destinationArea,
          destinationDistrict: payload.destinationDistrict,
          destinationAddress: payload.destinationAddress,
          destinationCoordinates: payload.destinationCoordinates,
          routeDistanceKm: payload.routeDistanceKm,
          routeDurationMin: payload.routeDurationMin,
          travelDate: payload.travelDate,
          travelTime: payload.travelTime,
          expectedHours: payload.expectedHours,
          category: payload.category,
        },
      });
    } finally {
      if (mountedRef.current) setConfirming(false);
    }
  };

  return (
    <div
      className="mx-auto flex h-[100dvh] w-full max-w-md flex-col bg-[#F6F7F9] md:max-w-[580px] md:shadow-lg"
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      {/* Compact Brand Header */}
      <header className="flex shrink-0 items-center justify-between border-b border-[#14213D] bg-[#14213D] px-3 py-2.5 text-white">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/customer/search')}
            aria-label="Back to home map"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-sm font-bold leading-tight">Plan Your Ride</h1>
            <p className="text-[11px] text-white/75">Set pickup &amp; drop to book a driver</p>
          </div>
        </div>

        <div className="rounded-[8px] bg-white text-[#14213D]">
          <NotificationBell />
        </div>
      </header>

      {/* Sticky Top Pickup & Drop Card */}
      <div className="shrink-0 border-b border-slate-200 bg-white px-3 py-2.5 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="grid flex-1 grid-cols-3 gap-1 rounded-[8px] border border-slate-200 bg-[#F6F7F9] p-0.5 text-[11px] font-semibold">
            {(['One-Way', 'Round-Trip', 'Hourly'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTripType(mode)}
                className={`h-7 rounded-[6px] px-2 transition ${
                  tripType === mode
                    ? 'bg-[#14213D] text-white shadow-sm'
                    : 'text-[#14213D] hover:bg-white/70'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          {tripType === 'Hourly' && (
            <div className="flex items-center gap-1 rounded-[8px] border border-slate-200 bg-[#F6F7F9] px-2 py-0.5">
              <span className="text-[10px] font-semibold uppercase text-slate-500">Hrs</span>
              <input
                type="number"
                aria-label="Expected hours"
                min={1}
                max={72}
                value={expectedHours}
                onChange={(e) => setExpectedHours(Math.max(1, Math.min(72, Number(e.target.value) || 2)))}
                className="h-6 w-11 rounded bg-white text-center text-xs font-bold text-[#14213D] outline-none"
              />
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          {/* Left Visual Connector */}
          <div className="flex flex-col items-center py-2">
            <span className="h-3 w-3 rounded-full border-2 border-white bg-[#1E7F4F] shadow" />
            <span className="my-1 h-7 border-l-2 border-dashed border-slate-300" />
            <span className="h-3 w-3 rounded-[2px] border-2 border-white bg-[#E11D48] shadow" />
          </div>

          {/* Stacked Inputs */}
          <div className="min-w-0 flex-1 space-y-2">
            <div className="relative">
              <input
                ref={pickupInputRef}
                type="text"
                value={pickupQuery}
                onFocus={() => {
                  setActiveField('pickup');
                  setViewMode('search');
                }}
                onChange={(e) => handleFieldTextChange('pickup', e.target.value)}
                placeholder="Search pickup city, area or PIN..."
                className={`h-10 w-full rounded-[8px] border bg-[#F6F7F9] pl-3 pr-16 text-xs font-medium text-[#14213D] outline-none transition ${
                  activeField === 'pickup' && viewMode === 'search'
                    ? 'border-[#14213D] bg-white ring-2 ring-[#14213D]/15'
                    : 'border-slate-200'
                }`}
              />
              <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-1">
                {pickupQuery && (
                  <button
                    type="button"
                    aria-label="Clear pickup"
                    onClick={() => {
                      userTypedPickupRef.current = true;
                      setPickupQuery('');
                      setPickupMeta({
                        city: '',
                        pincode: '',
                        area: '',
                        district: '',
                        placeId: undefined,
                        coords: null,
                      });
                      setActiveField('pickup');
                      setViewMode('search');
                    }}
                    className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void detectPickupGps(false)}
                  disabled={gpsLoading}
                  aria-label="Detect pickup GPS"
                  title="Use current GPS"
                  className="rounded-[6px] bg-white p-1.5 text-[#14213D] shadow-sm hover:bg-[#F4B400]/20 disabled:opacity-50"
                >
                  {gpsLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1E7F4F]" />
                  ) : (
                    <LocateFixed className="h-3.5 w-3.5 text-[#1E7F4F]" />
                  )}
                </button>
              </div>
            </div>

            <div className="relative">
              <input
                ref={dropInputRef}
                type="text"
                value={dropQuery}
                onFocus={() => {
                  setActiveField('destination');
                  setViewMode('search');
                }}
                onChange={(e) => handleFieldTextChange('destination', e.target.value)}
                placeholder="Where do you want to drop?"
                className={`h-10 w-full rounded-[8px] border bg-[#F6F7F9] pl-3 pr-9 text-xs font-medium text-[#14213D] outline-none transition ${
                  activeField === 'destination' && viewMode === 'search'
                    ? 'border-[#14213D] bg-white ring-2 ring-[#14213D]/15'
                    : 'border-slate-200'
                }`}
              />
              {dropQuery && (
                <button
                  type="button"
                  aria-label="Clear drop"
                  onClick={() => {
                    setDropQuery('');
                    setDropMeta({
                      city: '',
                      pincode: '',
                      area: '',
                      district: '',
                      placeId: undefined,
                      coords: null,
                      category: undefined,
                    });
                    setActiveField('destination');
                    setViewMode('search');
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Swap Button on the Right */}
          <button
            type="button"
            onClick={handleSwap}
            aria-label="Swap pickup and drop"
            title="Swap pickup and drop"
            className="flex h-10 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[#F4B400]/45 bg-[#F4B400]/15 text-[#D99B00] shadow-sm transition hover:bg-[#F4B400]/25 active:scale-95"
          >
            <ArrowUpDown className="h-4 w-4" strokeWidth={2.4} />
          </button>
        </div>

        {/* Interactive Map Mode Toggle + Route Preview + Same-location Guard */}
        <div className="mt-2.5 space-y-1.5">
          {hasValidCoords(pickupMeta.coords) && hasValidCoords(dropMeta.coords) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setCenterPinMode('route');
                    setViewMode('map');
                  }}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    viewMode === 'map' && centerPinMode === 'route'
                      ? 'bg-[#14213D] text-white'
                      : 'border border-slate-200 bg-[#F6F7F9] text-[#14213D]'
                  }`}
                >
                  View Route
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCenterPinMode('pickup');
                    setViewMode('map');
                  }}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    viewMode === 'map' && centerPinMode === 'pickup'
                      ? 'bg-[#1E7F4F] text-white'
                      : 'border border-slate-200 bg-[#F6F7F9] text-[#14213D]'
                  }`}
                >
                  Adjust Pickup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCenterPinMode('destination');
                    setViewMode('map');
                  }}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    viewMode === 'map' && centerPinMode === 'destination'
                      ? 'bg-[#E11D48] text-white'
                      : 'border border-slate-200 bg-[#F6F7F9] text-[#14213D]'
                  }`}
                >
                  Adjust Drop
                </button>
              </div>
              {viewMode === 'map' && (
                <button
                  type="button"
                  onClick={() => setViewMode('search')}
                  className="text-[11px] font-semibold text-[#14213D] underline"
                >
                  Search list
                </button>
              )}
            </div>
          )}

          {sameLocation && (
            <div className="flex items-center gap-1.5 rounded-[8px] border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-[#B3261E]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Pickup and drop locations cannot be the same.
            </div>
          )}

          {!sameLocation && routeState.status === 'loading' && (
            <div className="flex items-center gap-1.5 rounded-[8px] bg-[#F6F7F9] px-2.5 py-1.5 text-xs text-slate-600">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#14213D]" />
              Calculating driving route...
            </div>
          )}

          {!sameLocation && routeState.status === 'ready' && routeState.distanceKm !== null && (
            <div className="flex items-center gap-1.5 rounded-[8px] bg-[#1E7F4F]/10 px-2.5 py-1.5 text-xs font-semibold text-[#1E7F4F]">
              <Compass className="h-3.5 w-3.5 shrink-0" />
              <span>
                Driving route — {routeState.distanceKm} km · {routeState.durationMinutes} min
              </span>
            </div>
          )}

          {!sameLocation && routeState.status === 'unavailable' && (
            <div className="rounded-[8px] bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800">
              No driving route available between these locations.
            </div>
          )}
        </div>
      </div>

      {/* Scrollable Middle Panel (Search Results List OR Interactive Map) */}
      <div className="relative min-h-0 flex-1 overflow-y-auto bg-white">
        {viewMode === 'map' ? (
          <LocationPickerMap
            centerPinMode={centerPinMode}
            pickupCoordinates={pickupMeta.coords}
            destinationCoordinates={dropMeta.coords}
            userLocation={userLocation}
            routeGeometry={routeState.geometry}
            onCenterChanged={(lat, lng) => {
              void handleMapCenterChanged(lat, lng);
            }}
          />
        ) : (
          <div className="divide-y divide-slate-100">
            <div className="flex items-center justify-between bg-[#F6F7F9] px-4 py-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wide text-[#14213D]">
                  {activeField === 'pickup'
                    ? 'Select Pickup Location'
                    : 'Select Drop Location'}
                </span>
                {loadingResults && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#14213D]" />}
              </div>
              {hasValidCoords(pickupMeta.coords) && hasValidCoords(dropMeta.coords) && (
                <button
                  type="button"
                  onClick={() => {
                    setCenterPinMode('route');
                    setViewMode('map');
                  }}
                  className="text-xs font-semibold text-[#14213D] underline"
                >
                  View route on map
                </button>
              )}
            </div>

            {activeField === 'pickup' && (
              <button
                type="button"
                onClick={() => void detectPickupGps(false)}
                disabled={gpsLoading}
                className="flex w-full items-center gap-3 bg-blue-50/50 px-4 py-3 text-left transition hover:bg-blue-50 active:bg-blue-100/60"
              >
                <span className="relative flex h-6 w-6 shrink-0 items-center justify-center">
                  <span className="jcs-blue-dot-ring absolute inset-0 rounded-full bg-blue-400/50" />
                  <span className="relative h-3 w-3 rounded-full border-2 border-white bg-[#2563EB] shadow-sm" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#14213D]">Use my current location</p>
                  <p className="truncate text-xs text-slate-500">
                    {userLocation
                      ? `Live GPS (${userLocation.lat.toFixed(4)}, ${userLocation.lng.toFixed(4)})`
                      : 'Detect live device GPS & PIN'}
                  </p>
                </div>
                <LocateFixed className={`h-4 w-4 shrink-0 text-[#2563EB] ${gpsLoading ? 'animate-spin' : ''}`} />
              </button>
            )}

            {correctionInfo.correctionApplied && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F4B400]/15 px-4 py-2 text-xs text-[#14213D]">
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-[#D99B00]" />
                  Showing results for{' '}
                  <strong className="font-bold">{correctionInfo.correctedQuery}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setForceExact(true)}
                  className="font-semibold underline"
                >
                  Search &quot;{correctionInfo.originalQuery}&quot; instead
                </button>
              </div>
            )}

            {backendUnavailable ? (
              <div className="px-4 py-10 text-center">
                <p className="text-sm font-semibold text-[#B3261E]">
                  Location search is temporarily unavailable
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Check your connection or adjust coordinates on the map.
                </p>
              </div>
            ) : results.length === 0 && !loadingResults ? (
              <div className="px-4 py-10 text-center">
                <Search className="mx-auto h-8 w-8 text-slate-300" />
                <p className="mt-2 text-sm font-semibold text-[#14213D]">
                  {activeQuery.trim().length < 3
                    ? 'Start typing a town, landmark, or 6-digit PIN'
                    : 'No matching places found'}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {activeQuery.trim().length < 3
                    ? 'Type at least 3 characters or enter a 6-digit PIN code.'
                    : 'Try another spelling, nearby town, or PIN code.'}
                </p>
              </div>
            ) : (
              <>
                {results.map((item) => (
                  <button
                    key={item.placeId}
                    type="button"
                    onClick={() => applySuggestion(item)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-50 active:bg-slate-100"
                  >
                    <MapPin
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        item.source === 'configured' ? 'text-blue-600' : 'text-[#1E7F4F]'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-[#14213D]">
                          {item.title}
                        </span>
                        {item.category && (
                          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            {item.category}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                        {item.address}
                      </p>
                    </div>
                  </button>
                ))}

                {hasMore && (
                  <div className="p-3 text-center">
                    <button
                      type="button"
                      disabled={loadingResults}
                      onClick={() => void handleLoadMore()}
                      className="rounded-[8px] border border-slate-200 bg-[#F6F7F9] px-4 py-2 text-xs font-semibold text-[#14213D] hover:bg-slate-200/70 disabled:opacity-50"
                    >
                      {loadingResults
                        ? 'Loading...'
                        : `Load more places (${Math.max(1, totalResults - results.length)} more)`}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Sticky Bottom CTA */}
      <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3">
        <button
          type="button"
          disabled={!canConfirm || confirming}
          onClick={() => void handleConfirm()}
          className="flex min-h-[46px] w-full items-center justify-center rounded-[8px] bg-[#F4B400] px-4 text-sm font-bold text-[#14213D] shadow-sm transition hover:bg-[#e5a800] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {confirming ? 'Finding Drivers...' : 'Confirm Location & View Drivers'}
        </button>
      </div>
    </div>
  );
}

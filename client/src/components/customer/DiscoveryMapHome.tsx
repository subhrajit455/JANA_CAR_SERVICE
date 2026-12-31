import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Bell,
  Bookmark,
  Car,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  FileText,
  Home,
  LocateFixed,
  LogOut,
  MapPin,
  Menu,
  Navigation,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { DiscoveryMapCanvas } from '@/components/customer/DiscoveryMapCanvas';
import { Avatar, StatusBadge } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useLiveUserLocation } from '@/hooks/useLiveUserLocation';
import { useNotifications } from '@/hooks/useNotifications';
import { api, getPrivateUploadUrl } from '@/services/api';
import { reverseGeocodeMapPoint } from '@/services/maps.api';
import type { Booking, NearbyDriver, TripType } from '@/types/api.types';
import type { DiscoveryTripMode, RideBookingDraft } from '@/types/map.types';
import { formatDateTime } from '@/utils/format';
import { hasValidCoords, loadRideDraft, saveRideDraft } from '@/utils/ride-draft';

const ACTIVE_BOOKING_STATUSES = ['CONFIRMED', 'ACCEPTED', 'STARTED', 'ENDED'];
const DEFAULT_DISCOVERY_COORDS = { lat: 22.5726, lng: 88.3639 };

export function DiscoveryMapHome() {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: notifData } = useNotifications(Boolean(user));
  const unreadCount = notifData?.unreadCount ?? 0;

  const [draft, setDraft] = useState<RideBookingDraft>(() =>
    loadRideDraft(location.state as Partial<RideBookingDraft> | null),
  );
  const [detectingGps, setDetectingGps] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const { userLocation } = useLiveUserLocation(true);
  const dragStartYRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const discoveryCenter = useMemo(
    () =>
      hasValidCoords(draft.pickupCoordinates)
        ? draft.pickupCoordinates!
        : userLocation
          ? { lat: userLocation.lat, lng: userLocation.lng }
          : DEFAULT_DISCOVERY_COORDS,
    [draft.pickupCoordinates, userLocation],
  );

  const apiTripType: TripType =
    draft.tripType === 'Round-Trip'
      ? 'round'
      : draft.tripType === 'Hourly'
        ? 'hourly'
        : 'single';

  const { data: nearbyDrivers = [], isLoading: loadingDrivers } = useQuery({
    queryKey: [
      'home-nearby-drivers',
      Number(discoveryCenter.lat.toFixed(3)),
      Number(discoveryCenter.lng.toFixed(3)),
      apiTripType,
    ],
    enabled: Boolean(user),
    queryFn: async () => {
      const startTime = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      const res = await api.get<{ success: boolean; data: NearbyDriver[] }>(
        '/customers/search-drivers',
        {
          params: {
            lat: discoveryCenter.lat,
            lng: discoveryCenter.lng,
            tripType: apiTripType,
            startTime,
            expectedHours: apiTripType === 'hourly' ? draft.expectedHours || 4 : apiTripType === 'round' ? 4 : 2,
            sortBy: 'nearest',
          },
        },
      );
      return res.data.data;
    },
    refetchInterval: 30000,
  });

  const { data: customerBookings = [] } = useQuery({
    queryKey: ['customer-bookings'],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Booking[] }>('/bookings');
      return res.data.data;
    },
    refetchInterval: 10000,
  });

  const activeBooking = useMemo(
    () => customerBookings.find((b) => ACTIVE_BOOKING_STATUSES.includes(b.status)) ?? null,
    [customerBookings],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const applyCoordinatesAsPickup = useCallback(
    async (lat: number, lng: number, quiet: boolean) => {
      try {
        const rev = await reverseGeocodeMapPoint(lat, lng);
        if (!mountedRef.current) return;
        setDraft((prev) => {
          const next: RideBookingDraft = {
            ...prev,
            pickupArea: rev.locality || rev.city || prev.pickupArea,
            pickupCity: rev.city || rev.locality || prev.pickupCity,
            pickupDistrict: rev.district || prev.pickupDistrict,
            pickupPincode: rev.pincode || prev.pickupPincode,
            pickupAddress: rev.formattedAddress,
            pickupCoordinates: { lat, lng },
          };
          saveRideDraft(next);
          return next;
        });
        setRecenterSignal((n) => n + 1);
        if (!quiet) {
          showToast(
            rev.pincode ? `Pickup set (${rev.pincode})` : 'Current location detected.',
            'success',
          );
        }
      } catch {
        if (!mountedRef.current) return;
        setDraft((prev) => {
          const next: RideBookingDraft = {
            ...prev,
            pickupAddress: `Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
            pickupCoordinates: { lat, lng },
          };
          saveRideDraft(next);
          return next;
        });
        setRecenterSignal((n) => n + 1);
      } finally {
        if (mountedRef.current) setDetectingGps(false);
      }
    },
    [showToast],
  );

  const detectCurrentLocation = useCallback(
    async (quiet: boolean) => {
      if (userLocation) {
        setDetectingGps(true);
        await applyCoordinatesAsPickup(userLocation.lat, userLocation.lng, quiet);
        return;
      }
      if (!navigator.geolocation) {
        if (!quiet) showToast('Geolocation is not supported by your browser.', 'error');
        return;
      }
      setDetectingGps(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = Number(pos.coords.latitude.toFixed(6));
          const lng = Number(pos.coords.longitude.toFixed(6));
          void applyCoordinatesAsPickup(lat, lng, quiet);
        },
        () => {
          if (!mountedRef.current) return;
          setDetectingGps(false);
          if (!quiet) {
            showToast('Unable to access GPS location. Please select pickup manually.', 'error');
          }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
      );
    },
    [applyCoordinatesAsPickup, showToast, userLocation],
  );

  // Quiet initial pickup detection if nothing persisted yet
  useEffect(() => {
    if (!hasValidCoords(draft.pickupCoordinates) && !draft.pickupAddress) {
      void detectCurrentLocation(true);
    }
    // Run once on mount if empty
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goToPlanRide = (mode: DiscoveryTripMode) => {
    const nextDraft: RideBookingDraft = { ...draft, tripType: mode };
    setDraft(nextDraft);
    saveRideDraft(nextDraft);
    navigate(`/customer/plan-ride?tripType=${encodeURIComponent(mode)}`, {
      state: {
        tripType: nextDraft.tripType,
        pickupCity: nextDraft.pickupCity,
        pickupPincode: nextDraft.pickupPincode,
        pickupArea: nextDraft.pickupArea,
        pickupDistrict: nextDraft.pickupDistrict,
        pickupAddress: nextDraft.pickupAddress,
        pickupPlaceId: nextDraft.pickupPlaceId,
        pickupCoordinates: nextDraft.pickupCoordinates,
        destinationCity: nextDraft.destinationCity,
        destinationPincode: nextDraft.destinationPincode,
        destinationArea: nextDraft.destinationArea,
        destinationDistrict: nextDraft.destinationDistrict,
        destinationAddress: nextDraft.destinationAddress,
        destinationPlaceId: nextDraft.destinationPlaceId,
        destinationCoordinates: nextDraft.destinationCoordinates,
        travelDate: nextDraft.travelDate,
        travelTime: nextDraft.travelTime,
        expectedHours: nextDraft.expectedHours,
      },
    });
  };

  const pickupLabel = detectingGps
    ? 'Detecting current location...'
    : draft.pickupArea || draft.pickupCity
      ? [draft.pickupArea, draft.pickupCity].filter((v, idx, a) => Boolean(v) && a.indexOf(v) === idx).join(', ')
      : draft.pickupAddress || 'Select pickup location';

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/login');
  };

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#F6F7F9]">
      {/* Map Background Layer */}
      <div className="relative flex-1 min-h-0">
        <DiscoveryMapCanvas
          pickupCoordinates={draft.pickupCoordinates}
          destinationCoordinates={draft.destinationCoordinates}
          userLocation={userLocation}
          nearbyDrivers={nearbyDrivers}
          recenterSignal={recenterSignal}
        />

        {/* Floating Top Pickup Pill */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 z-[500] px-3 pt-3"
          style={{ paddingTop: 'calc(0.75rem + env(safe-area-inset-top))' }}
        >
          <div className="pointer-events-auto mx-auto flex max-w-md items-center gap-1 rounded-full border border-slate-200/90 bg-white px-2 py-1.5 shadow-lg">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#14213D] hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => goToPlanRide(draft.tripType)}
              className="flex min-w-0 flex-1 items-center gap-1.5 rounded-full px-2 py-1.5 text-left hover:bg-slate-50"
            >
              <span className="min-w-0 truncate text-xs font-semibold text-[#14213D]">
                {pickupLabel}
              </span>
              {draft.pickupPincode &&
                !detectingGps &&
                !pickupLabel.includes(draft.pickupPincode) && (
                  <span className="shrink-0 text-[11px] font-medium text-slate-500">
                    · {draft.pickupPincode}
                  </span>
                )}
            </button>

            <button
              type="button"
              onClick={() => void detectCurrentLocation(false)}
              disabled={detectingGps}
              aria-label="Detect current location"
              title="Detect current location"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1E7F4F]/10 text-[#1E7F4F] hover:bg-[#1E7F4F]/20 disabled:opacity-60"
            >
              <LocateFixed className={`h-4 w-4 ${detectingGps ? 'animate-spin' : ''}`} />
            </button>

            <Link
              to="/customer/notifications"
              aria-label="Notifications"
              className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#14213D] hover:bg-slate-100"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B3261E] px-1 text-[9px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </Link>
          </div>
        </div>

        {/* Circular bottom-left GPS re-center button */}
        <button
          type="button"
          onClick={() => {
            setRecenterSignal((n) => n + 1);
            void detectCurrentLocation(false);
          }}
          aria-label="Re-center map on current location"
          className="absolute bottom-7 left-3 z-[500] flex h-11 w-11 items-center justify-center rounded-full border border-[#14213D]/15 bg-white text-[#14213D] shadow-md transition hover:bg-[#F4B400] active:scale-95"
        >
          <Navigation
            className={`h-5 w-5 fill-[#14213D] text-[#14213D] ${detectingGps ? 'animate-pulse fill-[#1E7F4F] text-[#1E7F4F]' : ''}`}
          />
        </button>

        {/* Bottom-right live verified drivers pill */}
        <button
          type="button"
          onClick={() => {
            if (
              hasValidCoords(draft.pickupCoordinates) &&
              hasValidCoords(draft.destinationCoordinates)
            ) {
              navigate('/customer/select-car', { state: draft });
            } else {
              goToPlanRide(draft.tripType);
            }
          }}
          className="absolute bottom-7 right-3 z-[500] flex items-center gap-2 rounded-full border border-[#14213D]/15 bg-white/95 px-3 py-2 text-xs font-bold text-[#14213D] shadow-md backdrop-blur-sm transition hover:bg-[#F4B400] active:scale-95"
        >
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              nearbyDrivers.length > 0 ? 'animate-pulse bg-[#1E7F4F]' : 'bg-slate-400'
            }`}
          />
          <span>
            {loadingDrivers
              ? 'Finding drivers...'
              : nearbyDrivers.length === 1
                ? '1 driver nearby'
                : `${nearbyDrivers.length} drivers nearby`}
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
        </button>
      </div>

      {/* Overlapping Draggable Bottom Sheet */}
      <div
        className="relative z-[510] -mt-4 overflow-hidden rounded-t-[20px] bg-white shadow-[0_-8px_24px_rgba(20,33,61,0.16)] transition-all duration-200"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div
          onPointerDown={(e) => {
            dragStartYRef.current = e.clientY;
          }}
          onPointerUp={(e) => {
            if (dragStartYRef.current === null) return;
            const deltaY = e.clientY - dragStartYRef.current;
            dragStartYRef.current = null;
            if (deltaY < -28) setSheetExpanded(true);
            else if (deltaY > 28) setSheetExpanded(false);
          }}
          className="cursor-grab bg-[#14213D] px-4 pb-2.5 pt-2 text-white active:cursor-grabbing"
        >
          <div className="mx-auto mb-1.5 h-1 w-10 rounded-full bg-white/30" />
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold leading-tight">Welcome to Jana Car Service</p>
              <p className="text-[11px] text-white/75">Hire a verified driver for your car</p>
            </div>
            <button
              type="button"
              onClick={() => setSheetExpanded((prev) => !prev)}
              aria-label={sheetExpanded ? 'Collapse sheet' : 'Expand sheet'}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              {sheetExpanded ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronUp className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        <div className="max-h-[56dvh] space-y-2.5 overflow-y-auto px-3.5 pb-2.5 pt-3">
          {activeBooking && (
            <Link
              to={`/customer/bookings/${activeBooking._id}`}
              className="flex items-center justify-between gap-2.5 rounded-[12px] border border-[#14213D]/15 bg-[#EFF3FB]/70 p-2.5 text-left transition hover:border-[#14213D] active:scale-[0.99]"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Avatar
                  src={getPrivateUploadUrl(activeBooking.driver?.photoPath)}
                  name={activeBooking.driver?.name || 'Driver'}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-xs font-bold text-[#14213D]">
                      {activeBooking.driver?.name || 'Driver Assigned'}
                    </p>
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#1E7F4F]" />
                  </div>
                  <p className="truncate text-[10px] font-medium text-slate-600">
                    {activeBooking.bookingCode} · {formatDateTime(activeBooking.startTime)}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <StatusBadge status={activeBooking.status} />
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </div>
            </Link>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => goToPlanRide('One-Way')}
              className="group relative flex flex-col justify-between overflow-hidden rounded-[14px] border border-[#14213D]/15 bg-gradient-to-br from-[#EFF3FB] via-white to-[#F4B400]/20 p-3 text-left shadow-sm transition hover:border-[#14213D] active:scale-[0.99]"
            >
              <div className="flex h-16 w-full items-center justify-center rounded-[10px] bg-white/70 px-1">
                <img
                  src="/images/one-way-card.jpg"
                  alt="One-Way chauffeur ride"
                  className="pointer-events-none h-14 w-full object-contain mix-blend-multiply transition-transform duration-200 group-hover:scale-105"
                />
              </div>
              <div className="mt-2">
                <div className="flex items-center justify-between gap-1">
                  <p className="text-[14px] font-bold text-[#14213D]">One-Way</p>
                  <ArrowRight className="h-3.5 w-3.5 text-[#14213D]/60 transition-transform group-hover:translate-x-0.5" />
                </div>
                <p className="mt-0.5 text-[11px] leading-tight text-slate-600">
                  One-side driver drop-off
                </p>
                <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#14213D] px-2.5 py-0.5 text-[10px] font-bold text-[#F4B400]">
                  Book driver &gt;
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => goToPlanRide('Round-Trip')}
              className="group relative flex flex-col justify-between overflow-hidden rounded-[14px] border border-[#F4B400]/45 bg-gradient-to-br from-[#FFF9E6] via-white to-[#14213D]/10 p-3 text-left shadow-sm transition hover:border-[#14213D] active:scale-[0.99]"
            >
              <div className="flex h-16 w-full items-center justify-center rounded-[10px] bg-white/70 px-1">
                <img
                  src="/images/round-trip-card.svg"
                  alt="Round-Trip return driver"
                  className="pointer-events-none h-14 w-full object-contain transition-transform duration-200 group-hover:scale-105"
                />
              </div>
              <div className="mt-2">
                <div className="flex items-center justify-between gap-1">
                  <p className="text-[14px] font-bold text-[#14213D]">Round-Trip</p>
                  <ArrowRight className="h-3.5 w-3.5 text-[#14213D]/60 transition-transform group-hover:translate-x-0.5" />
                </div>
                <p className="mt-0.5 text-[11px] leading-tight text-slate-600">
                  Two-way return driver
                </p>
                <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#F4B400] px-2.5 py-0.5 text-[10px] font-bold text-[#14213D]">
                  Book driver &gt;
                </span>
              </div>
            </button>
          </div>

          <button
            type="button"
            onClick={() => goToPlanRide('Hourly')}
            className="group flex w-full items-center justify-between gap-3 overflow-hidden rounded-[14px] border border-[#1E7F4F]/25 bg-gradient-to-r from-[#ECFDF5] via-white to-[#14213D]/10 px-3.5 py-2.5 text-left shadow-sm transition hover:border-[#1E7F4F] active:scale-[0.99]"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="text-[14px] font-bold text-[#14213D]">Hourly</p>
                <ArrowRight className="h-3.5 w-3.5 text-[#1E7F4F] transition-transform group-hover:translate-x-0.5" />
              </div>
              <p className="mt-0.5 text-[11px] leading-tight text-slate-600">
                Flexible multi-stop driver
              </p>
              <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#1E7F4F] px-2.5 py-0.5 text-[10px] font-bold text-white">
                Book driver &gt;
              </span>
            </div>
            <img
              src="/images/hourly-card.svg"
              alt="Hourly multi-stop driver"
              className="pointer-events-none h-14 w-28 shrink-0 object-contain transition-transform duration-200 group-hover:scale-105"
            />
          </button>

          {sheetExpanded && (
            <button
              type="button"
              onClick={() => goToPlanRide(draft.tripType)}
              className="flex w-full items-center justify-between rounded-[10px] border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-left text-xs text-[#14213D]"
            >
              <span className="truncate font-medium">
                {draft.destinationAddress
                  ? `${pickupLabel} → ${draft.destinationArea || draft.destinationCity || draft.destinationAddress}`
                  : `Pickup: ${pickupLabel}`}
              </span>
              <span className="ml-2 shrink-0 font-bold underline">Edit</span>
            </button>
          )}
        </div>

        {/* Consistent 5-Item Mobile Navigation Bar matching AppLayout */}
        <nav className="flex items-stretch justify-around gap-1 border-t border-slate-200 bg-white/95 px-2 py-1.5 backdrop-blur-sm">
          {[
            {
              to: '/customer/search',
              label: 'Home',
              icon: <Home className="h-5 w-5" />,
              active: true,
            },
            {
              to: '/customer/bookings',
              label: 'Bookings',
              icon: <ClipboardList className="h-5 w-5" />,
              active: false,
            },
            {
              to: '/customer/cars',
              label: 'My Cars',
              icon: <Car className="h-5 w-5" />,
              active: false,
            },
            {
              to: '/customer/places',
              label: 'Places',
              icon: <Bookmark className="h-5 w-5" />,
              active: false,
            },
            {
              to: '/customer/profile',
              label: 'Profile',
              icon: <User className="h-5 w-5" />,
              active: false,
            },
          ].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`flex min-h-[48px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[12px] px-1 py-1.5 text-[10px] transition-colors sm:text-[11px] ${
                item.active
                  ? 'bg-[#14213D]/[0.07] font-bold text-[#14213D]'
                  : 'font-medium text-slate-400 hover:bg-slate-50 hover:text-[#14213D]'
              }`}
            >
              <span>{item.icon}</span>
              <span className="max-w-full truncate">{item.label}</span>
            </Link>
          ))}
        </nav>
      </div>

      {/* Left Account / Navigation Drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-[700] flex">
          <div
            className="fixed inset-0 bg-[#14213D]/55 backdrop-blur-[2px]"
            onClick={() => setMenuOpen(false)}
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Account menu"
            className="relative z-10 flex h-full w-[82vw] max-w-[310px] flex-col overflow-hidden rounded-r-[24px] bg-[#F6F7F9] text-[#14213D] shadow-2xl"
          >
            {/* Brand + Profile Hero Header */}
            <div className="bg-gradient-to-br from-[#14213D] via-[#172748] to-[#1d315a] px-4 pb-4 pt-4 text-white">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/images/jana-logo.jpg"
                    alt="Jana Car Service"
                    className="h-8 w-8 rounded-[8px] border border-white/20 object-cover"
                  />
                  <div>
                    <p className="text-sm font-bold leading-tight text-white">Jana Car Service</p>
                    <p className="text-[9px] font-semibold uppercase tracking-wider text-[#F4B400]">
                      Verified Chauffeurs
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Close menu"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <Link
                to="/customer/profile"
                onClick={() => setMenuOpen(false)}
                className="mt-4 flex items-center justify-between gap-3 rounded-[14px] border border-white/15 bg-white/10 p-3 transition hover:bg-white/15"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={user?.name} size="md" className="border-white/25" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-white">{user?.name}</p>
                    <p className="truncate text-xs text-white/75">{user?.phone || user?.email}</p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-white/70" />
              </Link>
            </div>

            {/* Menu List */}
            <nav className="flex-1 space-y-3 overflow-y-auto p-3.5">
              <div className="divide-y divide-slate-100 overflow-hidden rounded-[14px] border border-slate-200/90 bg-white shadow-2xs">
                {[
                  {
                    to: '/customer/plan-ride',
                    label: 'Plan a Ride',
                    icon: <MapPin className="h-4 w-4 text-[#14213D]" />,
                    iconBg: 'bg-[#F4B400]/25',
                  },
                  {
                    to: '/customer/bookings',
                    label: 'My Bookings',
                    icon: <ClipboardList className="h-4 w-4 text-[#14213D]" />,
                    iconBg: 'bg-[#F6F7F9]',
                  },
                  {
                    to: '/customer/cars',
                    label: 'My Cars',
                    icon: <Car className="h-4 w-4 text-[#14213D]" />,
                    iconBg: 'bg-[#F6F7F9]',
                  },
                  {
                    to: '/customer/places',
                    label: 'Saved Places',
                    icon: <Bookmark className="h-4 w-4 text-[#14213D]" />,
                    iconBg: 'bg-[#F6F7F9]',
                  },
                  {
                    to: '/customer/notifications',
                    label: 'Notifications',
                    icon: <Bell className="h-4 w-4 text-[#14213D]" />,
                    iconBg: 'bg-[#F6F7F9]',
                    badge: unreadCount > 0 ? unreadCount : undefined,
                  },
                  {
                    to: '/customer/profile',
                    label: 'Account & Profile',
                    icon: <User className="h-4 w-4 text-[#14213D]" />,
                    iconBg: 'bg-[#F6F7F9]',
                  },
                ].map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-[50px] items-center justify-between gap-3 px-3 py-2.5 text-sm font-semibold text-[#14213D] transition hover:bg-slate-50"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] ${item.iconBg}`}
                      >
                        {item.icon}
                      </span>
                      <span>{item.label}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {item.badge !== undefined && (
                        <span className="rounded-full bg-[#F4B400] px-2 py-0.5 text-[10px] font-bold text-[#14213D]">
                          {item.badge}
                        </span>
                      )}
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </div>
                  </Link>
                ))}
              </div>

              <Link
                to="/terms"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center justify-between gap-3 rounded-[14px] border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-2xs transition hover:text-[#14213D]"
              >
                <span className="flex items-center gap-2.5">
                  <FileText className="h-4 w-4 text-slate-400" />
                  Terms &amp; Cancellation Policy
                </span>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </Link>
            </nav>

            {/* Footer Sign Out */}
            <div
              className="border-t border-slate-200 bg-white p-3.5"
              style={{ paddingBottom: 'calc(0.875rem + env(safe-area-inset-bottom))' }}
            >
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] border border-[#B3261E]/25 bg-[#B3261E]/5 px-4 text-sm font-bold text-[#B3261E] transition hover:bg-[#B3261E]/10"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

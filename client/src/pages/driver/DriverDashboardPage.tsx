import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronRight,
  Clock,
  LocateFixed,
  MapPin,
  Navigation,
  Phone,
  Radio,
  ShieldCheck,
  Star,
  Wallet,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPicker } from '@/components/shared/MapPicker';
import { Pagination } from '@/components/ui/Pagination';
import {
  Avatar,
  BottomSheet,
  Button,
  Card,
  ErrorAlert,
  Input,
  LoadingSpinner,
  NumberPlate,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { usePagination } from '@/hooks/usePagination';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { Booking, DriverProfile, User } from '@/types/api.types';
import { buildGoogleMapsDirectionsUrl, formatDateTime, formatInr } from '@/utils/format';

function metersBetweenCoords(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function CountdownText({ deadline }: { deadline?: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!deadline) return null;
  const diffSec = Math.max(0, Math.floor((new Date(deadline).getTime() - now) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return (
    <span className="rounded-full bg-[#F4B400] px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#14213D]">
      {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')} left
    </span>
  );
}

function DriverTripElapsedBadge({
  actualStartTime,
  tripType,
  bookedHours,
}: {
  actualStartTime: string;
  tripType: Booking['tripType'];
  bookedHours: number;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const elapsedSec = Math.max(0, Math.floor((now - new Date(actualStartTime).getTime()) / 1000));
  const hrs = Math.floor(elapsedSec / 3600);
  const mins = Math.floor((elapsedSec % 3600) / 60);
  const secs = elapsedSec % 60;
  const formatted = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#1E7F4F]/25 bg-[#ECFDF5] px-3 py-2 text-xs">
      <div className="flex items-center gap-1.5 font-semibold text-[#1E7F4F]">
        <Clock className="h-3.5 w-3.5 shrink-0" />
        <span>
          {tripType === 'hourly'
            ? `Hourly Timer (${bookedHours}h min • dynamic extra hours)`
            : 'In Progress • Fixed route fare'}
        </span>
      </div>
      <span className="rounded-full bg-[#14213D] px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#F4B400]">
        {formatted}
      </span>
    </div>
  );
}

export function DriverDashboardPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [tripTab, setTripTab] = useState<'active' | 'history'>('active');
  const [rejectTarget, setRejectTarget] = useState<Booking | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [otpTarget, setOtpTarget] = useState<Booking | null>(null);
  const [otpValue, setOtpValue] = useState('');
  const [collectTarget, setCollectTarget] = useState<Booking | null>(null);
  const [cashOtpSent, setCashOtpSent] = useState(false);
  const [cashOtpDemo, setCashOtpDemo] = useState('');
  const [cashOtpInput, setCashOtpInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [showLiveMap, setShowLiveMap] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [lastGpsSyncAt, setLastGpsSyncAt] = useState<number | null>(null);
  const [nowSecTick, setNowSecTick] = useState(() => Date.now());

  const lastSentLocationRef = useRef<{ lat: number; lng: number; sentAt: number } | null>(null);
  const pingInFlightRef = useRef(false);

  const { data: driverData, isLoading: loadingProfile } = useQuery({
    queryKey: ['driver-profile'],
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: { user: User; profile: DriverProfile };
      }>('/drivers/profile');
      return res.data.data;
    },
  });

  const { data: bookings = [], isLoading: loadingBookings } = useQuery({
    queryKey: ['driver-bookings'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Booking[] }>('/bookings');
      return res.data.data;
    },
    refetchInterval: 10000,
  });

  useEffect(() => {
    const id = setInterval(() => setNowSecTick(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  const refreshBookings = () => {
    void queryClient.invalidateQueries({ queryKey: ['driver-bookings'] });
    void queryClient.invalidateQueries({ queryKey: ['driver-ledger'] });
  };

  const toggleOnlineMutation = useMutation({
    mutationFn: async (payload: { isOnline: boolean; lat?: number; lng?: number }) => {
      await api.patch('/drivers/availability', payload);
    },
    onSuccess: (_res, vars) => {
      setErrorMsg('');
      setShowLocationModal(false);
      const isLocationUpdate = vars.lat !== undefined && vars.lng !== undefined;
      showToast(
        isLocationUpdate
          ? 'Location updated.'
          : vars.isOnline
            ? 'You are now online.'
            : 'You are now offline.',
        isLocationUpdate || vars.isOnline ? 'success' : 'info',
      );
      void queryClient.invalidateQueries({ queryKey: ['driver-profile'] });
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  const acceptMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.post(`/bookings/${id}/accept`);
    },
    onSuccess: () => {
      setErrorMsg('');
      showToast('Booking accepted!', 'success');
      refreshBookings();
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  const rejectMutation = useMutation({
    mutationFn: async () => {
      if (!rejectTarget) return;
      await api.post(`/bookings/${rejectTarget._id}/reject`, { reason: rejectReason });
    },
    onSuccess: () => {
      setRejectTarget(null);
      setRejectReason('');
      setErrorMsg('');
      showToast('Booking declined. Advance refunded to customer.', 'info');
      refreshBookings();
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  const arrivingMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.post(`/bookings/${id}/arriving`);
    },
    onSuccess: () => {
      showToast('Customer notified that you are arriving.', 'success');
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  const liveLocMutation = useMutation({
    mutationFn: async ({ id, lat, lng }: { id: string; lat: number; lng: number }) => {
      await api.patch('/drivers/location', { bookingId: id, lat, lng });
    },
    onSuccess: (_res, vars) => {
      lastSentLocationRef.current = { lat: vars.lat, lng: vars.lng, sentAt: Date.now() };
      setLastGpsSyncAt(Date.now());
      showToast('Live location updated.', 'success');
      refreshBookings();
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  const startTripMutation = useMutation({
    mutationFn: async () => {
      if (!otpTarget) return;
      await api.post(`/bookings/${otpTarget._id}/start`, { otp: otpValue });
    },
    onSuccess: () => {
      setOtpTarget(null);
      setOtpValue('');
      setErrorMsg('');
      showToast('Trip started! Journey timer is active.', 'success');
      refreshBookings();
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  const endTripMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.post<{ success: boolean; data: Booking }>(`/bookings/${id}/end`);
      return res.data.data;
    },
    onSuccess: (ended) => {
      setErrorMsg('');
      showToast('Trip ended. Collect remaining balance.', 'info');
      refreshBookings();
      setCashOtpSent(false);
      setCashOtpDemo('');
      setCashOtpInput('');
      setCollectTarget(ended);
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  const confirmQrMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.post(`/bookings/${id}/qr/confirm`);
    },
    onSuccess: () => {
      setCollectTarget(null);
      showToast('UPI QR payment confirmed!', 'success');
      refreshBookings();
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  const initiateCashMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.post<{
        success: boolean;
        data: { sent: boolean; demoOtp?: string };
      }>(`/bookings/${id}/cash/initiate`);
      return res.data.data;
    },
    onSuccess: (res) => {
      setCashOtpSent(true);
      setCashOtpDemo(res.demoOtp ?? '');
      showToast('Cash OTP sent to customer.', 'success');
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  const confirmCashMutation = useMutation({
    mutationFn: async () => {
      if (!collectTarget) return;
      await api.post(`/bookings/${collectTarget._id}/cash/confirm`, { otp: cashOtpInput });
    },
    onSuccess: () => {
      setCollectTarget(null);
      setCashOtpSent(false);
      setCashOtpInput('');
      showToast('Cash payment confirmed!', 'success');
      refreshBookings();
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  const activeLiveBookingId = bookings.find((b) =>
    ['ACCEPTED', 'STARTED'].includes(b.status),
  )?._id;
  const isDriverOnline = Boolean(driverData?.profile.isOnline);

  const getDeviceCoordinates = (): Promise<{ lat: number; lng: number } | null> =>
    new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        resolve(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
          }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 },
      );
    });

  const handleSyncGpsPin = async () => {
    setGpsLoading(true);
    const gps = await getDeviceCoordinates();
    setGpsLoading(false);
    if (!gps) {
      showToast('Device GPS unavailable. Adjust pin manually.', 'info');
      setShowLocationModal(true);
      return;
    }
    setCoords(gps);
    lastSentLocationRef.current = { lat: gps.lat, lng: gps.lng, sentAt: Date.now() };
    setLastGpsSyncAt(Date.now());
    toggleOnlineMutation.mutate({
      isOnline: driverData?.profile.isOnline ?? false,
      lat: gps.lat,
      lng: gps.lng,
    });
  };

  const handlePingTripGps = async (bookingId: string, fallbackLat: number, fallbackLng: number) => {
    setGpsLoading(true);
    const gps = await getDeviceCoordinates();
    setGpsLoading(false);
    const target = gps ?? { lat: fallbackLat, lng: fallbackLng };
    setCoords(target);
    liveLocMutation.mutate({ id: bookingId, lat: target.lat, lng: target.lng });
  };

  // Smart movement-filtered background GPS sync (batched server-side via PATCH /drivers/location)
  useEffect(() => {
    if (!isDriverOnline && !activeLiveBookingId) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;

    const intervalMs = activeLiveBookingId ? 15000 : 30000;

    const sendSmartPing = () => {
      if (pingInFlightRef.current) return;
      if (
        !activeLiveBookingId &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = Number(pos.coords.latitude.toFixed(6));
          const lng = Number(pos.coords.longitude.toFixed(6));
          const last = lastSentLocationRef.current;
          const now = Date.now();
          if (last) {
            const movedMeters = metersBetweenCoords(last, { lat, lng });
            const elapsedMs = now - last.sentAt;
            if (movedMeters < 50 && elapsedMs < 120000) {
              return;
            }
          }

          pingInFlightRef.current = true;
          void api
            .patch('/drivers/location', {
              lat,
              lng,
              ...(activeLiveBookingId ? { bookingId: activeLiveBookingId } : {}),
            })
            .then(() => {
              lastSentLocationRef.current = { lat, lng, sentAt: Date.now() };
              setCoords({ lat, lng });
              setLastGpsSyncAt(Date.now());
            })
            .catch(() => undefined)
            .finally(() => {
              pingInFlightRef.current = false;
            });
        },
        () => undefined,
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 },
      );
    };

    sendSmartPing();
    const timer = setInterval(sendSmartPing, intervalMs);
    return () => clearInterval(timer);
  }, [isDriverOnline, activeLiveBookingId]);

  const historyTrips = bookings.filter((b) =>
    ['PAID', 'SETTLED', 'CANCELLED', 'REJECTED', 'REFUNDED'].includes(b.status),
  );
  const {
    page: histPage,
    setPage: setHistPage,
    pageSize: histPageSize,
    totalItems: histTotal,
    totalPages: histTotalPages,
    paginatedItems: paginatedHistory,
  } = usePagination(historyTrips, 6);

  if (loadingProfile || loadingBookings) {
    return <LoadingSpinner label="Loading driver home..." />;
  }

  const profile = driverData?.profile;
  const driverUser = driverData?.user;
  const currentLat = coords?.lat ?? profile?.location?.coordinates?.[1] ?? 22.5726;
  const currentLng = coords?.lng ?? profile?.location?.coordinates?.[0] ?? 88.3639;

  const todayKey = new Date().toISOString().slice(0, 10);
  const todaysTrips = bookings.filter((b) => b.startTime.slice(0, 10) === todayKey);
  const todaysEarningsPaise = todaysTrips
    .filter((b) => ['PAID', 'SETTLED'].includes(b.status))
    .reduce((sum, b) => sum + b.driverChargePaise + b.extraChargePaise, 0);

  const incomingRequests = bookings.filter((b) => b.status === 'CONFIRMED');
  const activeTrips = bookings.filter((b) => ['ACCEPTED', 'STARTED', 'ENDED'].includes(b.status));

  const lastGpsAgeSec = lastGpsSyncAt
    ? Math.max(0, Math.floor((nowSecTick - lastGpsSyncAt) / 1000))
    : null;

  return (
    <div className="mx-auto max-w-3xl space-y-3.5 pb-6">
      {/* Crisp White Duty & Driver Header Card */}
      <Card className="overflow-hidden rounded-[16px] border-slate-200/90 p-0 shadow-xs">
        <div
          className={`space-y-3 border-b px-4 py-3.5 ${
            profile?.isOnline
              ? 'border-[#1E7F4F]/20 bg-[#ECFDF5]/65'
              : 'border-slate-100 bg-slate-50/80'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar
                name={driverUser?.name}
                src={getPrivateUploadUrl(profile?.photoPath)}
                size="md"
                className="ring-2 ring-[#F4B400]/45"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="truncate text-[15px] font-bold leading-tight text-[#14213D]">
                    {driverUser?.name ?? 'Driver Partner'}
                  </h1>
                  {profile?.status === 'approved' && (
                    <ShieldCheck className="h-4 w-4 shrink-0 text-[#1E7F4F]" />
                  )}
                </div>
                <p className="mt-0.5 truncate text-[11px] font-medium text-slate-600">
                  {profile?.isOnline
                    ? lastGpsAgeSec !== null
                      ? `GPS synced ${lastGpsAgeSec}s ago`
                      : 'Live GPS active'
                    : 'GPS paused while offline'}
                </p>
              </div>
            </div>

            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                profile?.isOnline
                  ? 'bg-[#1E7F4F]/15 text-[#1E7F4F]'
                  : 'bg-slate-200/80 text-slate-600'
              }`}
            >
              {profile?.isOnline ? 'On Duty' : 'Off Duty'}
            </span>
          </div>

          {/* Unmistakable Two-State Online / Offline Switch */}
          <div className="flex items-center justify-between gap-3 rounded-[12px] border border-slate-200/80 bg-white px-3 py-2 shadow-2xs">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#14213D]">
                {profile?.isOnline ? 'Receiving Trip Requests' : 'Duty Status: Offline'}
              </p>
              <p className="text-[11px] text-slate-500">
                {profile?.isOnline
                  ? 'Tap Offline to pause incoming bookings'
                  : 'Tap Online to start receiving trips'}
              </p>
            </div>

            <div
              role="group"
              aria-label="Driver availability"
              className="inline-grid shrink-0 grid-cols-2 rounded-full border border-slate-200 bg-slate-100 p-0.5"
            >
              <button
                type="button"
                aria-pressed={!profile?.isOnline}
                disabled={profile?.status !== 'approved' || toggleOnlineMutation.isPending}
                onClick={() => {
                  if (profile?.isOnline) {
                    toggleOnlineMutation.mutate({ isOnline: false });
                  }
                }}
                className={`min-h-[34px] rounded-full px-3 text-xs font-bold transition disabled:opacity-50 ${
                  !profile?.isOnline
                    ? 'bg-[#B3261E] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-[#14213D]'
                }`}
              >
                Offline
              </button>
              <button
                type="button"
                aria-pressed={Boolean(profile?.isOnline)}
                disabled={profile?.status !== 'approved' || toggleOnlineMutation.isPending}
                onClick={() => {
                  if (!profile?.isOnline) {
                    toggleOnlineMutation.mutate({ isOnline: true });
                  }
                }}
                className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-full px-3 text-xs font-bold transition disabled:opacity-50 ${
                  profile?.isOnline
                    ? 'bg-[#1E7F4F] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-[#14213D]'
                }`}
              >
                {profile?.isOnline && (
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                )}
                Online
              </button>
            </div>
          </div>
        </div>

        {/* Light Clean 3-Stat Bar */}
        <div className="grid grid-cols-3 divide-x divide-slate-100 bg-white py-3 text-center">
          <div className="px-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Today Trips
            </p>
            <p className="mt-0.5 text-base font-bold tabular-nums text-[#14213D]">
              {todaysTrips.length}
            </p>
          </div>
          <Link to="/driver/ledger" className="px-2 transition hover:bg-slate-50">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Today Earned
            </p>
            <p className="mt-0.5 text-base font-bold tabular-nums text-[#1E7F4F]">
              {formatInr(todaysEarningsPaise)}
            </p>
          </Link>
          <div className="px-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Rating
            </p>
            <p className="mt-0.5 inline-flex items-center justify-center gap-1 text-base font-bold tabular-nums text-[#14213D]">
              <Star className="h-3.5 w-3.5 fill-[#F4B400] text-[#F4B400]" />
              {profile && profile.ratingCount > 0 ? profile.ratingAvg.toFixed(1) : 'New'}
            </p>
          </div>
        </div>

        {/* Compact GPS & Quick Controls Toolbar */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-[#F6F7F9]/75 px-3 py-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={gpsLoading || toggleOnlineMutation.isPending}
              onClick={() => void handleSyncGpsPin()}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-[8px] border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-[#14213D] shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
            >
              <LocateFixed className="h-3.5 w-3.5 text-[#1E7F4F]" />
              {gpsLoading ? 'Syncing...' : 'Sync GPS'}
            </button>
            <button
              type="button"
              onClick={() => {
                setCoords({ lat: currentLat, lng: currentLng });
                setShowLocationModal(true);
              }}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-[8px] border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-[#14213D] shadow-2xs transition hover:bg-slate-50"
            >
              <MapPin className="h-3.5 w-3.5 text-[#14213D]" />
              Set Pin
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowLiveMap((prev) => !prev)}
            className={`inline-flex min-h-[32px] items-center gap-1 rounded-[8px] px-2.5 text-[11px] font-bold transition ${
              showLiveMap
                ? 'bg-[#14213D] text-white'
                : 'border border-slate-200 bg-white text-[#14213D] hover:bg-slate-50'
            }`}
          >
            {showLiveMap ? 'Hide Map' : 'View Map'}
          </button>
        </div>

        {showLiveMap && (
          <div className="space-y-1.5 border-t border-slate-200 bg-white p-2.5">
            <MapPicker
              lat={currentLat}
              lng={currentLng}
              heightClass="h-44"
              onChange={(lat, lng) => {
                setCoords({ lat, lng });
                toggleOnlineMutation.mutate({
                  isOnline: profile?.isOnline ?? false,
                  lat,
                  lng,
                });
              }}
            />
            <p className="px-1 text-[11px] text-slate-500">
              Current standby coordinates: {currentLat.toFixed(4)}, {currentLng.toFixed(4)}
            </p>
          </div>
        )}
      </Card>

      {profile?.status !== 'approved' && (
        <div className="flex items-center justify-between gap-3 rounded-[12px] border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900">
          <div>
            <p className="font-bold capitalize">Account Status: {profile?.status}</p>
            <p className="mt-0.5 text-xs">
              {profile?.status === 'pending' && 'Your documents are under admin review.'}
              {profile?.status === 'rejected' &&
                `Rejected: ${profile.rejectionReason ?? 'See profile'}`}
              {profile?.status === 'deactivated' &&
                'Your account is currently deactivated by admin.'}
            </p>
          </div>
          <Link to="/driver/status" className="shrink-0 text-xs font-bold underline">
            Status
          </Link>
        </div>
      )}

      {errorMsg && <ErrorAlert message={errorMsg} />}

      {/* Priority Incoming Booking Requests */}
      {incomingRequests.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              New Requests ({incomingRequests.length})
            </h2>
            <span className="rounded-full bg-[#B3261E]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#B3261E]">
              Action Required
            </span>
          </div>
          {incomingRequests.map((b) => {
            const cust = typeof b.customerId === 'object' ? b.customerId : null;
            return (
              <Card
                key={b._id}
                className="space-y-3 rounded-[16px] border-2 border-[#F4B400] bg-white p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-[#14213D]">
                      {b.bookingCode}
                    </span>
                    <CountdownText deadline={b.responseDeadlineAt} />
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Your Earning
                    </p>
                    <p className="text-lg font-bold tabular-nums text-[#1E7F4F]">
                      {formatInr(b.driverChargePaise)}
                    </p>
                  </div>
                </div>

                <div className="flex items-stretch gap-2.5 rounded-[12px] bg-[#F6F7F9] p-3 text-xs">
                  <div className="flex flex-col items-center py-1">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#1E7F4F]" />
                    <span className="my-1 flex-1 border-l-2 border-dashed border-slate-300" />
                    <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#E11D48]" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-400">Pickup</p>
                      <p className="truncate font-semibold text-[#14213D]">{b.pickupAddress}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-400">Drop</p>
                      <p className="truncate font-semibold text-[#14213D]">{b.dropAddress}</p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="rounded bg-[#14213D]/10 px-2 py-0.5 text-[10px] font-bold uppercase text-[#14213D]">
                      {b.tripType}
                      {b.distanceKm && b.distanceKm > 0 ? ` · ${b.distanceKm} km` : ''}
                    </span>
                    <span>{formatDateTime(b.startTime)}</span>
                  </span>
                  <span className="font-medium text-[#14213D]">
                    {cust?.name} · {b.carId?.make} {b.carId?.modelName}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="min-h-[44px] rounded-[12px] border-red-200 font-bold text-[#B3261E] hover:bg-red-50"
                    onClick={() => setRejectTarget(b)}
                  >
                    Decline
                  </Button>
                  <Button
                    size="sm"
                    className="min-h-[44px] rounded-[12px] font-bold"
                    disabled={acceptMutation.isPending}
                    onClick={() => acceptMutation.mutate(b._id)}
                  >
                    Accept Trip
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Segmented Trip Switcher */}
      <div className="grid grid-cols-2 gap-1.5 rounded-[12px] border border-slate-200 bg-white p-1 shadow-2xs">
        <button
          type="button"
          onClick={() => setTripTab('active')}
          className={`min-h-[40px] rounded-[9px] text-xs font-bold transition ${
            tripTab === 'active'
              ? 'bg-[#F4B400] text-[#14213D] shadow-2xs'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Active Trips ({activeTrips.length})
        </button>
        <button
          type="button"
          onClick={() => setTripTab('history')}
          className={`min-h-[40px] rounded-[9px] text-xs font-bold transition ${
            tripTab === 'history'
              ? 'bg-[#F4B400] text-[#14213D] shadow-2xs'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Trip History ({historyTrips.length})
        </button>
      </div>

      {tripTab === 'active' ? (
        <div className="space-y-3">
          {activeTrips.length === 0 ? (
            <Card className="space-y-3 rounded-[16px] border-slate-200/90 p-5 text-center shadow-xs">
              <div
                className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full ${
                  profile?.isOnline
                    ? 'bg-[#ECFDF5] text-[#1E7F4F]'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                <Radio className={`h-5 w-5 ${profile?.isOnline ? 'animate-pulse' : ''}`} />
              </div>
              <div>
                <p className="text-sm font-bold text-[#14213D]">
                  {profile?.isOnline
                    ? 'Listening for nearby trip requests'
                    : 'You are currently Offline'}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {profile?.isOnline
                    ? 'Incoming confirmed rides will pop up here and on WhatsApp / notifications.'
                    : 'Switch Online above to receive booking requests from nearby car owners.'}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Link
                  to="/driver/profile?tab=rates"
                  className="flex min-h-[40px] items-center justify-between rounded-[10px] border border-slate-200 bg-[#F6F7F9] px-3 text-xs font-semibold text-[#14213D] transition hover:bg-slate-100"
                >
                  <span className="flex items-center gap-1.5">
                    <Wallet className="h-3.5 w-3.5 text-[#14213D]" />
                    My Rates
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                </Link>
                <Link
                  to="/driver/ledger"
                  className="flex min-h-[40px] items-center justify-between rounded-[10px] border border-slate-200 bg-[#F6F7F9] px-3 text-xs font-semibold text-[#14213D] transition hover:bg-slate-100"
                >
                  <span>Wallet</span>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                </Link>
              </div>
            </Card>
          ) : (
            activeTrips.map((b) => {
              const cust = typeof b.customerId === 'object' ? b.customerId : null;
              const pickupLat = b.pickupLocation.coordinates[1];
              const pickupLng = b.pickupLocation.coordinates[0];
              const dropLat = b.dropLocation.coordinates[1];
              const dropLng = b.dropLocation.coordinates[0];
              const navUrl =
                b.status === 'ACCEPTED'
                  ? buildGoogleMapsDirectionsUrl({
                      pickupAddress: b.pickupAddress,
                      pickupLat,
                      pickupLng,
                    })
                  : buildGoogleMapsDirectionsUrl({
                      pickupAddress: b.pickupAddress,
                      pickupLat,
                      pickupLng,
                      dropAddress: b.dropAddress,
                      dropLat,
                      dropLng,
                    });
              return (
                <Card
                  key={b._id}
                  className="space-y-3 rounded-[16px] border-slate-200/90 p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#14213D]">
                        {b.bookingCode}
                      </span>
                      <StatusBadge status={b.status} />
                    </div>
                    {b.carId && <NumberPlate value={b.carId.registrationNumber} />}
                  </div>

                  {b.status === 'STARTED' && b.actualStartTime && (
                    <DriverTripElapsedBadge
                      actualStartTime={b.actualStartTime}
                      tripType={b.tripType}
                      bookedHours={b.bookedHours}
                    />
                  )}

                  <div className="flex items-stretch gap-2.5 rounded-[12px] bg-[#F6F7F9] p-3 text-xs">
                    <div className="flex flex-col items-center py-1">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#1E7F4F]" />
                      <span className="my-1 flex-1 border-l-2 border-dashed border-slate-300" />
                      <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#E11D48]" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="truncate font-semibold text-[#14213D]">{b.pickupAddress}</p>
                      <p className="truncate font-semibold text-[#14213D]">{b.dropAddress}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-slate-100 bg-slate-50/80 p-3 text-xs">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar name={cust?.name ?? 'Customer'} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate font-bold text-[#14213D]">{cust?.name}</p>
                        <p className="text-[11px] font-medium text-slate-500">
                          Your Earning:{' '}
                          <span className="font-bold text-[#1E7F4F]">
                            {formatInr(b.driverChargePaise + b.extraChargePaise)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      {cust?.phone && (
                        <a
                          href={`tel:${cust.phone}`}
                          aria-label="Call Customer"
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] bg-[#1E7F4F] px-3 text-xs font-bold text-white shadow-2xs"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          Call
                        </a>
                      )}
                      <div className="text-right">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                          Collect
                        </p>
                        <p className="text-base font-bold tabular-nums text-[#14213D]">
                          {formatInr(b.balancePaise)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {b.extraHours > 0 && (
                    <p className="text-xs font-semibold text-[#B3261E]">
                      Includes {b.extraHours}h overtime ({formatInr(b.extraChargePaise)})
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <a href={navUrl} target="_blank" rel="noreferrer" className="contents">
                      <Button
                        size="sm"
                        variant="outline"
                        type="button"
                        className="min-h-[44px] rounded-[10px]"
                      >
                        <Navigation className="h-4 w-4" />
                        Navigate
                      </Button>
                    </a>

                    {(b.status === 'ACCEPTED' || b.status === 'STARTED') && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-[44px] rounded-[10px]"
                        disabled={gpsLoading || liveLocMutation.isPending}
                        onClick={() => void handlePingTripGps(b._id, currentLat, currentLng)}
                      >
                        <LocateFixed className="h-4 w-4" />
                        Sync GPS
                      </Button>
                    )}

                    {b.status === 'ACCEPTED' && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="min-h-[44px] rounded-[10px]"
                          onClick={() => arrivingMutation.mutate(b._id)}
                        >
                          I&apos;m Arriving
                        </Button>
                        <Button
                          size="sm"
                          className="min-h-[44px] rounded-[10px] font-bold"
                          onClick={() => setOtpTarget(b)}
                        >
                          Enter Start OTP
                        </Button>
                      </>
                    )}

                    {b.status === 'STARTED' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="col-span-2 min-h-[44px] rounded-[10px] font-bold"
                        disabled={endTripMutation.isPending}
                        onClick={() => endTripMutation.mutate(b._id)}
                      >
                        End Trip
                      </Button>
                    )}

                    {b.status === 'ENDED' && (
                      <Button
                        size="sm"
                        className="min-h-[44px] rounded-[10px] font-bold"
                        onClick={() => {
                          setCashOtpSent(false);
                          setCashOtpDemo('');
                          setCashOtpInput('');
                          setCollectTarget(b);
                        }}
                      >
                        Collect ({formatInr(b.balancePaise)})
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })
          )}
        </div>
      ) : historyTrips.length === 0 ? (
        <Card className="rounded-[16px] border-slate-200/90 p-5 text-center text-xs text-slate-500 shadow-xs">
          No completed or past trips yet.
        </Card>
      ) : (
        <div className="space-y-2.5">
          {paginatedHistory.map((b) => (
            <Link
              key={b._id}
              to={`/driver/trips/${b._id}`}
              state={{ returnTo: '/driver/dashboard' }}
              className="block"
            >
              <Card className="space-y-2 rounded-[14px] border-slate-200/90 p-3.5 text-xs shadow-xs transition hover:border-[#14213D]/35">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#14213D]">
                      {b.bookingCode}
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                      {b.tripType}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge status={b.status} />
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  </div>
                </div>
                <p className="truncate font-medium text-[#14213D]">
                  {b.pickupAddress} → {b.dropAddress}
                </p>
                <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                  <span className="text-slate-500">{formatDateTime(b.startTime)}</span>
                  <span className="text-sm font-bold tabular-nums text-[#1E7F4F]">
                    {formatInr(b.driverChargePaise + b.extraChargePaise)}
                  </span>
                </div>
              </Card>
            </Link>
          ))}
          <Pagination
            page={histPage}
            totalPages={histTotalPages}
            totalItems={histTotal}
            pageSize={histPageSize}
            onPageChange={setHistPage}
          />
        </div>
      )}

      {/* Reject BottomSheet */}
      <BottomSheet
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Decline Trip Request"
      >
        <div className="space-y-4">
          <Input
            label="Reason"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Not available on this route"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={rejectReason.trim().length < 3 || rejectMutation.isPending}
              onClick={() => rejectMutation.mutate()}
            >
              Confirm Decline
            </Button>
          </div>
        </div>
      </BottomSheet>

      {/* Start OTP BottomSheet */}
      <BottomSheet
        open={Boolean(otpTarget)}
        onClose={() => setOtpTarget(null)}
        title="Start Journey with OTP"
      >
        <div className="space-y-4">
          {errorMsg && <ErrorAlert message={errorMsg} />}
          <p className="text-xs text-slate-600">
            Enter the customer&apos;s 6-digit Start OTP to start the trip clock.
          </p>
          <Input
            label="Customer 6-Digit Start OTP"
            maxLength={6}
            inputMode="numeric"
            value={otpValue}
            onChange={(e) => setOtpValue(e.target.value.replace(/\D/g, ''))}
            placeholder="123456"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOtpTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={otpValue.length !== 6 || startTripMutation.isPending}
              onClick={() => startTripMutation.mutate()}
            >
              Verify &amp; Start Journey
            </Button>
          </div>
        </div>
      </BottomSheet>

      {/* Collect Balance BottomSheet */}
      <BottomSheet
        open={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        title={`Collect Balance — ${collectTarget?.bookingCode ?? ''}`}
      >
        {collectTarget && (
          <div className="space-y-4">
            {errorMsg && <ErrorAlert message={errorMsg} />}
            <div className="rounded-[12px] bg-[#F6F7F9] p-3.5 text-center">
              <p className="text-xs text-slate-600">Balance to Collect from Customer</p>
              <p className="text-2xl font-bold tabular-nums text-[#14213D]">
                {formatInr(collectTarget.balancePaise)}
              </p>
              {collectTarget.extraHours > 0 && (
                <p className="text-xs text-[#B3261E]">
                  Includes {collectTarget.extraHours} extra hour(s) (
                  {formatInr(collectTarget.extraChargePaise)})
                </p>
              )}
            </div>

            <div className="space-y-3 rounded-[12px] border border-slate-200 p-4 text-center">
              <p className="text-sm font-semibold text-[#14213D]">
                Option 1: Customer Pays via UPI QR
              </p>
              <div className="flex justify-center">
                <QRCodeSVG
                  value={`upi://pay?pa=${collectTarget.driverUpiId ?? profile?.upiId ?? 'driver@okaxis'}&pn=${encodeURIComponent(
                    driverUser?.name ?? 'Driver',
                  )}&am=${(collectTarget.balancePaise / 100).toFixed(2)}&cu=INR&tn=${collectTarget.bookingCode}`}
                  size={150}
                />
              </div>
              <Button
                className="min-h-[44px] w-full"
                disabled={confirmQrMutation.isPending}
                onClick={() => confirmQrMutation.mutate(collectTarget._id)}
              >
                Confirm UPI QR Received
              </Button>
            </div>

            <div className="space-y-3 rounded-[12px] border border-slate-200 p-4">
              <p className="text-sm font-semibold text-[#14213D]">
                Option 2: Cash Received (OTP Verified)
              </p>
              {!cashOtpSent ? (
                <Button
                  variant="secondary"
                  className="min-h-[44px] w-full"
                  disabled={initiateCashMutation.isPending}
                  onClick={() => initiateCashMutation.mutate(collectTarget._id)}
                >
                  Cash Received — Send OTP to Customer
                </Button>
              ) : (
                <div className="space-y-3">
                  {cashOtpDemo && (
                    <div className="flex items-center justify-between rounded bg-[#F6F7F9] px-3 py-2 text-xs">
                      <span>Demo Cash OTP:</span>
                      <NumberPlate value={cashOtpDemo} variant="otp" />
                    </div>
                  )}
                  <Input
                    label="Enter 6-Digit Cash OTP from Customer"
                    maxLength={6}
                    inputMode="numeric"
                    value={cashOtpInput}
                    onChange={(e) => setCashOtpInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="654321"
                  />
                  <Button
                    variant="secondary"
                    className="min-h-[44px] w-full"
                    disabled={cashOtpInput.length !== 6 || confirmCashMutation.isPending}
                    onClick={() => confirmCashMutation.mutate()}
                  >
                    Verify Cash OTP &amp; Complete
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Location BottomSheet */}
      <BottomSheet
        open={showLocationModal}
        onClose={() => setShowLocationModal(false)}
        title="Update Current Location"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            Tap the map to set your standby pin ({currentLat.toFixed(4)}, {currentLng.toFixed(4)}).
          </p>
          <MapPicker
            lat={currentLat}
            lng={currentLng}
            onChange={(lat, lng) => setCoords({ lat, lng })}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShowLocationModal(false)}>
              Cancel
            </Button>
            <Button
              onClick={() =>
                toggleOnlineMutation.mutate({
                  isOnline: profile?.isOnline ?? false,
                  lat: currentLat,
                  lng: currentLng,
                })
              }
            >
              Save Location
            </Button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}

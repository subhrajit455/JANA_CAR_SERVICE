import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LocateFixed, Navigation, Phone, ShieldCheck, Wallet } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPicker } from '@/components/shared/MapPicker';
import { Pagination } from '@/components/ui/Pagination';
import {
  BottomSheet,
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
  NumberPlate,
  PageHeader,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { usePagination } from '@/hooks/usePagination';
import { api, extractApiError } from '@/services/api';
import type { Booking, DriverProfile, User } from '@/types/api.types';
import { formatDateTime, formatInr } from '@/utils/format';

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
    <span className="rounded bg-[#F4B400] px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-[#14213D]">
      {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')} left
    </span>
  );
}

export function DriverDashboardPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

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
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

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

  const refreshBookings = () => {
    void queryClient.invalidateQueries({ queryKey: ['driver-bookings'] });
    void queryClient.invalidateQueries({ queryKey: ['driver-ledger'] });
  };

  const toggleOnlineMutation = useMutation({
    mutationFn: async (payload: { isOnline: boolean; lat?: number; lng?: number }) => {
      await api.patch('/drivers/availability', payload);
    },
    onSuccess: () => {
      setErrorMsg('');
      setShowLocationModal(false);
      showToast('Availability updated.', 'success');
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
      await api.patch(`/bookings/${id}/location`, { lat, lng });
    },
    onSuccess: () => {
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
      showToast('Trip started!', 'success');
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

  useEffect(() => {
    if (!activeLiveBookingId || typeof navigator === 'undefined' || !navigator.geolocation) {
      return;
    }
    const timer = setInterval(() => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          void api
            .patch(`/bookings/${activeLiveBookingId}/location`, {
              lat: Number(pos.coords.latitude.toFixed(6)),
              lng: Number(pos.coords.longitude.toFixed(6)),
            })
            .catch(() => undefined);
        },
        () => undefined,
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 },
      );
    }, 20000);
    return () => clearInterval(timer);
  }, [activeLiveBookingId]);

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
  const currentLat = coords?.lat ?? profile?.location?.coordinates?.[1] ?? 22.5726;
  const currentLng = coords?.lng ?? profile?.location?.coordinates?.[0] ?? 88.3639;

  const todayKey = new Date().toISOString().slice(0, 10);
  const todaysTrips = bookings.filter((b) => b.startTime.slice(0, 10) === todayKey);
  const todaysEarningsPaise = todaysTrips
    .filter((b) => ['PAID', 'SETTLED'].includes(b.status))
    .reduce((sum, b) => sum + b.driverChargePaise + b.extraChargePaise, 0);

  const incomingRequests = bookings.filter((b) => b.status === 'CONFIRMED');
  const activeTrips = bookings.filter((b) => ['ACCEPTED', 'STARTED', 'ENDED'].includes(b.status));

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        title="Driver Home"
        subtitle="Manage online availability, incoming requests, live trips, and balance collection."
        action={
          <div className="flex gap-2">
            <Link to="/driver/profile">
              <Button size="sm" variant="outline">
                <Wallet className="h-4 w-4" />
                Trip Charges
              </Button>
            </Link>
            <Link to="/driver/status">
              <Button size="sm" variant="outline">
                <ShieldCheck className="h-4 w-4" />
                Status
              </Button>
            </Link>
          </div>
        }
      />

      {profile?.status !== 'approved' && (
        <div className="rounded-[12px] border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold capitalize">Account Status: {profile?.status}</p>
          <p className="mt-0.5 text-xs">
            {profile?.status === 'pending' && 'Your application is under admin review.'}
            {profile?.status === 'rejected' && `Rejected: ${profile.rejectionReason ?? 'See profile'}`}
            {profile?.status === 'deactivated' && 'Your account is currently deactivated by admin.'}
          </p>
        </div>
      )}

      {/* Online switch & today's KPIs */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="flex flex-col justify-between gap-3 rounded-[12px] border-slate-200/90 p-4 shadow-xs sm:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-500">Availability</p>
              <p className="text-base font-bold text-[#14213D]">
                {profile?.isOnline ? 'Online' : 'Offline'}
              </p>
            </div>
            <span
              className={`h-3 w-3 rounded-full ${
                profile?.isOnline ? 'bg-[#1E7F4F] ring-4 ring-[#1E7F4F]/20' : 'bg-slate-300'
              }`}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              className="flex-1"
              variant={profile?.isOnline ? 'danger' : 'primary'}
              disabled={profile?.status !== 'approved' || toggleOnlineMutation.isPending}
              onClick={() => toggleOnlineMutation.mutate({ isOnline: !profile?.isOnline })}
            >
              {profile?.isOnline ? 'Go Offline' : 'Go Online'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={gpsLoading || toggleOnlineMutation.isPending}
              onClick={() => void handleSyncGpsPin()}
              title="Sync device GPS"
            >
              <LocateFixed className="h-3.5 w-3.5" />
              {gpsLoading ? '...' : 'GPS'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setCoords({ lat: currentLat, lng: currentLng });
                setShowLocationModal(true);
              }}
            >
              Pin
            </Button>
          </div>
        </Card>

        <Card className="rounded-[12px] border-slate-200/90 p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Today&apos;s Trips</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#14213D]">
            {todaysTrips.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Single: {formatInr(profile?.singleTripChargePaise)} • Round:{' '}
            {formatInr(profile?.roundTripChargePaise)}
          </p>
        </Card>

        <Card className="rounded-[12px] border-slate-200/90 p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Today&apos;s Earnings</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#1E7F4F]">
            {formatInr(todaysEarningsPaise)}
          </p>
          <Link to="/driver/ledger" className="mt-1 inline-block text-xs font-semibold text-[#14213D] underline">
            View Earnings &amp; Settlements
          </Link>
        </Card>
      </div>

      {errorMsg && <ErrorAlert message={errorMsg} />}

      {/* Incoming Request Alerts */}
      {incomingRequests.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-lg font-bold text-[#14213D]">
            New Booking Requests ({incomingRequests.length})
          </h2>
          {incomingRequests.map((b) => {
            const cust = typeof b.customerId === 'object' ? b.customerId : null;
            return (
              <Card key={b._id} className="space-y-3 rounded-[12px] border-[#F4B400] p-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-[#14213D]">
                      {b.bookingCode}
                    </span>
                    <CountdownText deadline={b.responseDeadlineAt} />
                  </div>
                  <span className="text-base font-bold tabular-nums text-[#1E7F4F]">
                    Earn {formatInr(b.driverChargePaise)}
                  </span>
                </div>
                <div className="flex items-stretch gap-2.5 rounded-[10px] bg-[#F6F7F9] p-3 text-xs">
                  <div className="flex flex-col items-center py-1">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#1E7F4F]" />
                    <span className="my-1 flex-1 border-l-2 border-dashed border-slate-300" />
                    <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#E11D48]" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="truncate font-medium text-[#14213D]">{b.pickupAddress}</p>
                    <p className="truncate font-medium text-[#14213D]">{b.dropAddress}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    <strong className="uppercase text-[#14213D]">{b.tripType}</strong> •{' '}
                    {formatDateTime(b.startTime)}
                  </span>
                  <span>
                    {cust?.name} • {b.carId?.make} {b.carId?.modelName} ({b.carId?.transmission})
                  </span>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    className="flex-1"
                    disabled={acceptMutation.isPending}
                    onClick={() => acceptMutation.mutate(b._id)}
                  >
                    Accept Trip
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => setRejectTarget(b)}>
                    Reject
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Active Trips */}
      <div className="space-y-3">
        <h2 className="text-lg font-bold text-[#14213D]">Active Trips ({activeTrips.length})</h2>
        {activeTrips.length === 0 ? (
          <EmptyState
            title="No active trips"
            description="Accepted and ongoing trips appear here with navigation and OTP controls."
          />
        ) : (
          activeTrips.map((b) => {
            const cust = typeof b.customerId === 'object' ? b.customerId : null;
            const pickupLat = b.pickupLocation.coordinates[1];
            const pickupLng = b.pickupLocation.coordinates[0];
            const navUrl = `https://www.google.com/maps/dir/?api=1&destination=${pickupLat},${pickupLng}`;
            return (
              <Card key={b._id} className="space-y-3 rounded-[12px] border-slate-200/90 p-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-[#14213D]">
                      {b.bookingCode}
                    </span>
                    <StatusBadge status={b.status} />
                  </div>
                  {b.carId && <NumberPlate value={b.carId.registrationNumber} />}
                </div>

                <div className="flex items-stretch gap-2.5 rounded-[10px] bg-[#F6F7F9] p-3 text-xs">
                  <div className="flex flex-col items-center py-1">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#1E7F4F]" />
                    <span className="my-1 flex-1 border-l-2 border-dashed border-slate-300" />
                    <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#E11D48]" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="truncate font-medium text-[#14213D]">{b.pickupAddress}</p>
                    <p className="truncate font-medium text-[#14213D]">{b.dropAddress}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-semibold text-[#14213D]">{cust?.name}</p>
                    {cust?.phone && (
                      <a
                        href={`tel:${cust.phone}`}
                        className="inline-flex items-center gap-1 font-medium text-[#1E7F4F] underline-offset-2 hover:underline"
                      >
                        <Phone className="h-3 w-3" />
                        {cust.phone}
                      </a>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-slate-500">Balance to Collect</p>
                    <p className="text-lg font-bold tabular-nums text-[#14213D]">
                      {formatInr(b.balancePaise)}
                    </p>
                    {b.extraHours > 0 && (
                      <p className="text-xs text-[#B3261E]">
                        Includes {b.extraHours}h extra ({formatInr(b.extraChargePaise)})
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <a href={navUrl} target="_blank" rel="noreferrer">
                    <Button size="sm" variant="outline" type="button">
                      <Navigation className="h-4 w-4" />
                      Navigate
                    </Button>
                  </a>

                  {b.status === 'ACCEPTED' && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => arrivingMutation.mutate(b._id)}
                      >
                        I&apos;m Arriving
                      </Button>
                      <Button size="sm" onClick={() => setOtpTarget(b)}>
                        Enter Start OTP
                      </Button>
                    </>
                  )}

                  {(b.status === 'ACCEPTED' || b.status === 'STARTED') && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={gpsLoading || liveLocMutation.isPending}
                      onClick={() => void handlePingTripGps(b._id, currentLat, currentLng)}
                    >
                      <LocateFixed className="h-4 w-4" />
                      Update GPS
                    </Button>
                  )}

                  {b.status === 'STARTED' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={endTripMutation.isPending}
                      onClick={() => endTripMutation.mutate(b._id)}
                    >
                      End Trip
                    </Button>
                  )}

                  {b.status === 'ENDED' && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setCashOtpSent(false);
                        setCashOtpDemo('');
                        setCashOtpInput('');
                        setCollectTarget(b);
                      }}
                    >
                      Collect Balance ({formatInr(b.balancePaise)})
                    </Button>
                  )}
                </div>
              </Card>
            );
          })
        )}
      </div>

      {/* Trip History */}
      {historyTrips.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-lg font-bold text-[#14213D]">
            Trip History ({historyTrips.length})
          </h2>
          <div className="space-y-2">
            {paginatedHistory.map((b) => (
              <Card
                key={b._id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border-slate-200/90 p-3.5 text-xs shadow-xs"
              >
                <div className="min-w-0">
                  <span className="font-mono font-bold text-[#14213D]">{b.bookingCode}</span>
                  <p className="truncate text-slate-500">
                    {formatDateTime(b.startTime)} • {b.pickupAddress}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold tabular-nums text-[#14213D]">
                    {formatInr(b.driverChargePaise + b.extraChargePaise)}
                  </span>
                  <StatusBadge status={b.status} />
                </div>
              </Card>
            ))}
          </div>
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
        title="Reject Request"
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
              Confirm Reject
            </Button>
          </div>
        </div>
      </BottomSheet>

      {/* Start OTP BottomSheet */}
      <BottomSheet
        open={Boolean(otpTarget)}
        onClose={() => setOtpTarget(null)}
        title="Start Trip with OTP"
      >
        <div className="space-y-4">
          {errorMsg && <ErrorAlert message={errorMsg} />}
          <Input
            label="Customer 6-Digit Start OTP"
            maxLength={6}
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
              Verify &amp; Start Trip
            </Button>
          </div>
        </div>
      </BottomSheet>

      {/* Collect Balance BottomSheet (UPI QR or Cash OTP) */}
      <BottomSheet
        open={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        title={`Collect Balance — ${collectTarget?.bookingCode ?? ''}`}
      >
        {collectTarget && (
          <div className="space-y-4">
            {errorMsg && <ErrorAlert message={errorMsg} />}
            <div className="rounded-[8px] bg-[#F6F7F9] p-3 text-center">
              <p className="text-xs text-slate-600">Balance Due</p>
              <p className="text-2xl font-bold tabular-nums text-[#14213D]">
                {formatInr(collectTarget.balancePaise)}
              </p>
              {collectTarget.extraHours > 0 && (
                <p className="text-xs text-[#B3261E]">
                  Includes {collectTarget.extraHours} extra hour(s) ({formatInr(collectTarget.extraChargePaise)})
                </p>
              )}
            </div>

            {/* Option 1: Driver UPI QR */}
            <div className="space-y-3 rounded-[8px] border border-slate-200 p-4 text-center">
              <p className="text-sm font-semibold text-[#14213D]">Option 1: Customer Pays via UPI QR</p>
              <div className="flex justify-center">
                <QRCodeSVG
                  value={`upi://pay?pa=${collectTarget.driverUpiId ?? profile?.upiId ?? 'driver@okaxis'}&pn=${encodeURIComponent(
                    driverData?.user.name ?? 'Driver',
                  )}&am=${(collectTarget.balancePaise / 100).toFixed(2)}&cu=INR&tn=${collectTarget.bookingCode}`}
                  size={150}
                />
              </div>
              <Button
                className="w-full"
                disabled={confirmQrMutation.isPending}
                onClick={() => confirmQrMutation.mutate(collectTarget._id)}
              >
                Confirm UPI QR Received
              </Button>
            </div>

            {/* Option 2: Cash with Customer OTP */}
            <div className="space-y-3 rounded-[8px] border border-slate-200 p-4">
              <p className="text-sm font-semibold text-[#14213D]">Option 2: Cash Received (OTP Verified)</p>
              {!cashOtpSent ? (
                <Button
                  variant="secondary"
                  className="w-full"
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
                    value={cashOtpInput}
                    onChange={(e) => setCashOtpInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="654321"
                  />
                  <Button
                    variant="secondary"
                    className="w-full"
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
            Click map to update coordinates ({currentLat}, {currentLng}).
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

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigation } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPicker } from '@/components/shared/MapPicker';
import { Pagination } from '@/components/ui/Pagination';
import {
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
  Modal,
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
    <div className="space-y-5">
      <PageHeader
        title="Driver Home"
        subtitle="Manage online status, incoming alerts, active trips, and balance collection."
        action={
          <Link to="/driver/status">
            <Button size="sm" variant="outline">
              Application Status
            </Button>
          </Link>
        }
      />

      {profile?.status !== 'approved' && (
        <div className="rounded-[8px] border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold capitalize">Account Status: {profile?.status}</p>
          <p className="mt-0.5 text-xs">
            {profile?.status === 'pending' && 'Your application is under admin review.'}
            {profile?.status === 'rejected' && `Rejected: ${profile.rejectionReason ?? 'See profile'}`}
            {profile?.status === 'deactivated' && 'Your account is currently deactivated by admin.'}
          </p>
        </div>
      )}

      {/* Online switch & today's KPIs */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="flex flex-col justify-between gap-3 sm:col-span-1">
          <div>
            <p className="text-xs font-medium text-slate-500">Availability</p>
            <p className="text-base font-bold text-[#14213D]">
              {profile?.isOnline ? 'Online & Receiving Trips' : 'Offline'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={profile?.isOnline ? 'danger' : 'primary'}
              disabled={profile?.status !== 'approved' || toggleOnlineMutation.isPending}
              onClick={() => toggleOnlineMutation.mutate({ isOnline: !profile?.isOnline })}
            >
              {profile?.isOnline ? 'Go Offline' : 'Go Online'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setCoords({ lat: currentLat, lng: currentLng });
                setShowLocationModal(true);
              }}
            >
              Set Pin
            </Button>
          </div>
        </Card>

        <Card>
          <p className="text-xs font-medium text-slate-500">Today&apos;s Trips</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#14213D]">
            {todaysTrips.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Single: {formatInr(profile?.singleTripChargePaise)} • Round:{' '}
            {formatInr(profile?.roundTripChargePaise)}
          </p>
        </Card>

        <Card>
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
              <Card key={b._id} className="space-y-3 border-[#F4B400]">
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
                <div className="text-xs text-slate-700 space-y-1">
                  <p>
                    <span className="font-semibold">Trip:</span>{' '}
                    <span className="uppercase">{b.tripType}</span> • {formatDateTime(b.startTime)}
                  </p>
                  <p>
                    <span className="font-semibold">Route:</span> {b.pickupAddress} → {b.dropAddress}
                  </p>
                  <p>
                    <span className="font-semibold">Customer &amp; Car:</span> {cust?.name} •{' '}
                    {b.carId?.make} {b.carId?.modelName} ({b.carId?.transmission})
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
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
              <Card key={b._id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-[#14213D]">
                      {b.bookingCode}
                    </span>
                    <StatusBadge status={b.status} />
                  </div>
                  {b.carId && <NumberPlate value={b.carId.registrationNumber} />}
                </div>

                <div className="grid gap-2 text-xs sm:grid-cols-2">
                  <div className="space-y-1">
                    <p className="font-semibold text-[#14213D]">
                      {cust?.name} ({cust?.phone})
                    </p>
                    <p className="text-slate-600">Pickup: {b.pickupAddress}</p>
                    <p className="text-slate-600">Drop: {b.dropAddress}</p>
                  </div>
                  <div className="sm:text-right">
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
                      onClick={() =>
                        liveLocMutation.mutate({
                          id: b._id,
                          lat: Number((currentLat + 0.001).toFixed(6)),
                          lng: Number((currentLng + 0.001).toFixed(6)),
                        })
                      }
                    >
                      Ping Live Location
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
              <Card key={b._id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono font-bold text-[#14213D]">{b.bookingCode}</span>
                  <span className="ml-2 text-slate-500">
                    {formatDateTime(b.startTime)} • {b.pickupAddress}
                  </span>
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

      {/* Reject Modal */}
      <Modal open={Boolean(rejectTarget)} onClose={() => setRejectTarget(null)} title="Reject Request">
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
      </Modal>

      {/* Start OTP Modal */}
      <Modal open={Boolean(otpTarget)} onClose={() => setOtpTarget(null)} title="Start Trip with OTP">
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
      </Modal>

      {/* Collect Balance Modal (UPI QR or Cash OTP) */}
      <Modal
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
      </Modal>

      {/* Location Modal */}
      <Modal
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
      </Modal>
    </div>
  );
}

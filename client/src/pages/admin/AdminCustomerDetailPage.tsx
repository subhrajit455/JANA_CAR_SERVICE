import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Calendar,
  Car as CarIcon,
  ClipboardList,
  CreditCard,
  ExternalLink,
  Mail,
  MapPin,
  Phone,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  LoadingSpinner,
  Modal,
  NumberPlate,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { Booking, Car, Payment, User } from '@/types/api.types';
import { formatDate, formatDateTime, formatInr } from '@/utils/format';

type CustomerTabKey = 'overview' | 'bookings' | 'payments';

export function AdminCustomerDetailPage() {
  const { customerId } = useParams<{ customerId: string }>();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [tab, setTab] = useState<CustomerTabKey>('overview');
  const [detailBooking, setDetailBooking] = useState<Booking | null>(null);
  const [detailPayment, setDetailPayment] = useState<Payment | null>(null);
  const [actionErr, setActionErr] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-customer-details', customerId],
    enabled: Boolean(customerId),
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: {
          user: User;
          profile: { defaultAddress?: string; photoPath?: string } | null;
          cars: Car[];
          bookings: Booking[];
          payments: Payment[];
        };
      }>(`/admin/customers/${customerId}`);
      return res.data.data;
    },
  });

  const toggleBlock = useMutation({
    mutationFn: async (block: boolean) => {
      await api.post(`/admin/customers/${customerId}/${block ? 'block' : 'unblock'}`);
    },
    onSuccess: () => {
      showToast('Customer status updated.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-customer-details', customerId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-customers'] });
    },
  });

  const refreshCustomerDetail = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-customer-details', customerId] });
    void queryClient.invalidateQueries({ queryKey: ['admin-payments'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
  };

  const verifyPaymentMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.post(`/payments/${id}/verify`);
    },
    onSuccess: () => {
      setActionErr('');
      setDetailPayment(null);
      showToast('Advance payment verified and booking confirmed.', 'success');
      refreshCustomerDetail();
    },
    onError: (e) => setActionErr(extractApiError(e)),
  });

  const retryRefundMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.post(`/payments/${id}/retry-refund`);
    },
    onSuccess: () => {
      setActionErr('');
      setDetailPayment(null);
      showToast('Refund processed via gateway.', 'success');
      refreshCustomerDetail();
    },
    onError: (e) => setActionErr(extractApiError(e)),
  });

  const refundDoneMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.post(`/payments/${id}/refund-done`);
    },
    onSuccess: () => {
      setActionErr('');
      setDetailPayment(null);
      showToast('Refund marked as completed.', 'success');
      refreshCustomerDetail();
    },
    onError: (e) => setActionErr(extractApiError(e)),
  });

  if (isLoading) return <LoadingSpinner label="Loading customer details..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;
  if (!data) return null;

  const { user, profile, cars, bookings, payments } = data;

  const completedCount = bookings.filter((b) => ['PAID', 'SETTLED'].includes(b.status)).length;
  const totalSpentPaise = payments
    .filter((p) => p.status === 'paid' && p.type !== 'refund')
    .reduce((sum, p) => sum + p.amountPaise, 0);

  const buildMapsUrl = (b: Booking) => {
    const pCoords = b.pickupLocation?.coordinates;
    const dCoords = b.dropLocation?.coordinates;
    const origin =
      pCoords?.length === 2 ? `${pCoords[1]},${pCoords[0]}` : b.pickupAddress;
    const dest =
      dCoords?.length === 2 ? `${dCoords[1]},${dCoords[0]}` : b.dropAddress;
    return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(dest)}`;
  };

  const bookingColumns: ColumnDef<Booking>[] = [
    {
      key: 'code',
      header: 'Booking',
      render: (b) => (
        <div>
          <span className="font-mono text-xs font-bold text-[#14213D]">{b.bookingCode}</span>
          <p className="text-[11px] uppercase text-slate-500">
            {b.tripType}
            {b.distanceKm ? ` • ${b.distanceKm} km` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'driver',
      header: 'Driver',
      render: (b) => {
        const drv = typeof b.driverId === 'object' ? b.driverId : null;
        return <span className="text-xs font-medium text-[#14213D]">{drv?.name ?? '—'}</span>;
      },
    },
    {
      key: 'date',
      header: 'Pickup',
      render: (b) => <span className="text-xs text-slate-600">{formatDateTime(b.startTime)}</span>,
    },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      render: (b) => (
        <span className="font-semibold tabular-nums">
          {formatInr(b.totalPaise + b.extraChargePaise)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (b) => <StatusBadge status={b.status} />,
    },
    {
      key: 'actions',
      header: 'Details',
      align: 'right',
      render: (b) => (
        <Button size="sm" variant="outline" onClick={() => setDetailBooking(b)}>
          Details
        </Button>
      ),
    },
  ];

  const paymentColumns: ColumnDef<Payment>[] = [
    {
      key: 'ref',
      header: 'Reference & Booking',
      render: (p) => {
        const linkedBooking = typeof p.bookingId === 'object' ? p.bookingId : null;
        return (
          <div>
            <p className="font-mono text-xs font-bold text-[#14213D]">{p.transactionRef}</p>
            {linkedBooking && (
              <p className="text-[11px] font-medium text-slate-500">
                {linkedBooking.bookingCode} • {linkedBooking.status}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: 'type',
      header: 'Type / Mode',
      render: (p) => (
        <span className="text-xs font-medium uppercase text-slate-600">
          {p.type} • {p.mode.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      key: 'date',
      header: 'Date',
      render: (p) => <span className="text-xs text-slate-600">{formatDateTime(p.createdAt)}</span>,
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (p) => <span className="font-bold tabular-nums">{formatInr(p.amountPaise)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (p) => <StatusBadge status={p.status} />,
    },
    {
      key: 'actions',
      header: 'Details',
      align: 'right',
      render: (p) => (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setActionErr('');
            setDetailPayment(p);
          }}
        >
          Details
        </Button>
      ),
    },
  ];

  const tabs: Array<{ key: CustomerTabKey; label: string; icon: React.ReactNode }> = [
    { key: 'overview', label: `Overview & Cars (${cars.length})`, icon: <CarIcon className="h-4 w-4" /> },
    { key: 'bookings', label: `Bookings (${bookings.length})`, icon: <ClipboardList className="h-4 w-4" /> },
    { key: 'payments', label: `Payments (${payments.length})`, icon: <CreditCard className="h-4 w-4" /> },
  ];

  return (
    <div className="space-y-5 pb-8">
      {/* Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <div className="flex items-center gap-2">
          <Link
            to="/admin/customers"
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 py-1 font-semibold text-[#14213D] shadow-2xs transition hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Customers
          </Link>
          <span>/</span>
          <span className="font-bold text-[#14213D]">{user.name}</span>
        </div>
        <span className="rounded-full bg-slate-200/70 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-600">
          ID: {customerId?.slice(-8)}
        </span>
      </div>

      {/* Executive Light Hero Profile Card */}
      <Card className="overflow-hidden rounded-[18px] border-slate-200/90 p-0 shadow-xs">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#14213D] via-[#F4B400] to-[#1E7F4F]" />
        <div className="p-4 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-start gap-4 sm:items-center">
              <Avatar
                name={user.name}
                src={getPrivateUploadUrl(profile?.photoPath)}
                size="lg"
                className="h-16 w-16 shrink-0 ring-2 ring-[#F4B400]/60 shadow-xs"
              />
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-xl font-extrabold tracking-tight text-[#14213D] sm:text-2xl">
                    {user.name}
                  </h1>
                  <StatusBadge status={user.isBlocked ? 'rejected' : 'approved'} />
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <a
                    href={`tel:${user.phone}`}
                    className="inline-flex items-center gap-1.5 rounded-[8px] border border-slate-200 bg-[#F6F7F9] px-2.5 py-1 font-semibold text-[#14213D] transition hover:bg-slate-200/70"
                  >
                    <Phone className="h-3.5 w-3.5 text-[#1E7F4F]" />
                    {user.phone}
                  </a>
                  <a
                    href={`mailto:${user.email}`}
                    className="inline-flex items-center gap-1.5 rounded-[8px] border border-slate-200 bg-[#F6F7F9] px-2.5 py-1 font-medium text-slate-700 transition hover:bg-slate-200/70"
                  >
                    <Mail className="h-3.5 w-3.5 text-slate-500" />
                    {user.email}
                  </a>
                  {profile?.defaultAddress && (
                    <span className="inline-flex items-center gap-1 px-1 text-slate-600">
                      <MapPin className="h-3.5 w-3.5 text-[#14213D]" />
                      {profile.defaultAddress}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 px-1 text-slate-500">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" />
                    Joined {formatDate(user.createdAt)}
                  </span>
                </div>
              </div>
            </div>

            <Button
              size="sm"
              variant={user.isBlocked ? 'primary' : 'danger'}
              disabled={toggleBlock.isPending}
              onClick={() => toggleBlock.mutate(!user.isBlocked)}
            >
              {user.isBlocked ? 'Unblock Customer' : 'Block Customer'}
            </Button>
          </div>
        </div>

        {/* 4-column KPI Strip */}
        <div className="grid grid-cols-2 divide-x divide-y divide-slate-100 border-t border-slate-100 bg-[#F8FAFC] lg:grid-cols-4 lg:divide-y-0">
          <div className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Confirmed Bookings
            </p>
            <p className="mt-1 text-xl font-extrabold tabular-nums text-[#14213D]">
              {bookings.length}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Completed Trips
            </p>
            <p className="mt-1 text-xl font-extrabold tabular-nums text-[#1E7F4F]">
              {completedCount}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Total Paid
            </p>
            <p className="mt-1 text-xl font-extrabold tabular-nums text-[#14213D]">
              {formatInr(totalSpentPaise)}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Registered Cars
            </p>
            <p className="mt-1 text-xl font-extrabold tabular-nums text-[#14213D]">
              {cars.length}
            </p>
          </div>
        </div>
      </Card>

      {/* Pill Navigation Tabs */}
      <div className="flex gap-1.5 overflow-x-auto rounded-[14px] border border-slate-200/90 bg-white p-1.5 shadow-2xs">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-[10px] px-3.5 py-2 text-xs font-bold transition-colors sm:text-sm ${
              tab === t.key
                ? 'bg-[#14213D] text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#14213D]'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Overview & Registered Cars */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <Card className="rounded-[16px] border-slate-200/90 p-5">
            <h2 className="mb-3 text-base font-bold text-[#14213D]">Customer Summary</h2>
            <dl className="grid gap-3 text-xs sm:grid-cols-3">
              <div className="rounded-[12px] border border-slate-100 bg-[#F6F7F9] p-3">
                <dt className="text-[11px] font-semibold uppercase text-slate-500">Account Status</dt>
                <dd className="mt-1 font-bold text-[#14213D]">
                  {user.isBlocked ? 'Blocked from booking' : 'Active'}
                </dd>
              </div>
              <div className="rounded-[12px] border border-slate-100 bg-[#F6F7F9] p-3">
                <dt className="text-[11px] font-semibold uppercase text-slate-500">Default Pickup</dt>
                <dd className="mt-1 font-semibold text-[#14213D]">
                  {profile?.defaultAddress || 'Not specified'}
                </dd>
              </div>
              <div className="rounded-[12px] border border-slate-100 bg-[#F6F7F9] p-3">
                <dt className="text-[11px] font-semibold uppercase text-slate-500">Latest Booking</dt>
                <dd className="mt-1 font-semibold text-[#14213D]">
                  {bookings[0]
                    ? `${bookings[0].bookingCode} (${bookings[0].status})`
                    : 'No bookings yet'}
                </dd>
              </div>
            </dl>
          </Card>

          <div className="space-y-3">
            <h2 className="text-base font-bold text-[#14213D]">Registered Cars ({cars.length})</h2>
            {cars.length === 0 ? (
              <EmptyState title="No cars" description="Customer has not registered any cars." />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {cars.map((car) => {
                  const carPhotos =
                    car.photoPaths && car.photoPaths.length > 0
                      ? car.photoPaths
                      : car.photoPath
                        ? [car.photoPath]
                        : [];
                  return (
                    <Card
                      key={car._id}
                      className="overflow-hidden rounded-[16px] border-slate-200/90 p-0 shadow-xs"
                    >
                      {carPhotos[0] ? (
                        <div className="relative h-36 bg-slate-100">
                          <img
                            src={getPrivateUploadUrl(carPhotos[0])}
                            alt={`${car.make} ${car.modelName}`}
                            className="h-full w-full object-cover"
                          />
                          {carPhotos.length > 1 && (
                            <span className="absolute right-2 top-2 rounded-full bg-[#14213D]/80 px-2 py-0.5 text-[10px] font-bold text-white">
                              {carPhotos.length} photos
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="flex h-28 items-center justify-center bg-[#F6F7F9] text-slate-300">
                          <CarIcon className="h-10 w-10" />
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 p-4">
                        <div className="min-w-0">
                          <p className="truncate font-bold text-[#14213D]">
                            {car.make} {car.modelName}
                          </p>
                          <p className="mt-0.5 text-xs capitalize text-slate-500">
                            {car.fuel} • {car.transmission}
                          </p>
                        </div>
                        <NumberPlate value={car.registrationNumber} />
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Bookings */}
      {tab === 'bookings' && (
        <div className="space-y-3">
          {bookings.length === 0 ? (
            <EmptyState title="No bookings" description="No confirmed bookings by this customer yet." />
          ) : (
            <DataTable
              data={bookings}
              columns={bookingColumns}
              keyExtractor={(b) => b._id}
              mobileCardRender={(b) => {
                const drv = typeof b.driverId === 'object' ? b.driverId : null;
                return (
                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-[#14213D]">
                        {b.bookingCode} • {b.tripType.toUpperCase()}
                      </span>
                      <StatusBadge status={b.status} />
                    </div>
                    <p className="font-medium text-slate-700">Driver: {drv?.name ?? '—'}</p>
                    <p className="line-clamp-1 text-slate-500">
                      {b.pickupAddress} → {b.dropAddress}
                    </p>
                    <div className="flex items-center justify-between rounded-[10px] bg-[#F6F7F9] px-3 py-2">
                      <span className="text-slate-500">{formatDateTime(b.startTime)}</span>
                      <span className="font-bold tabular-nums text-[#14213D]">
                        {formatInr(b.totalPaise + b.extraChargePaise)}
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      onClick={() => setDetailBooking(b)}
                    >
                      Inspect Booking
                    </Button>
                  </div>
                );
              }}
            />
          )}
        </div>
      )}

      {/* Tab 3: Payments */}
      {tab === 'payments' && (
        <div className="space-y-3">
          {payments.length === 0 ? (
            <EmptyState title="No payments" description="No payment transactions yet." />
          ) : (
            <DataTable
              data={payments}
              columns={paymentColumns}
              keyExtractor={(p) => p._id}
              mobileCardRender={(p) => {
                const linkedBooking = typeof p.bookingId === 'object' ? p.bookingId : null;
                return (
                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono font-bold text-[#14213D]">{p.transactionRef}</p>
                        {linkedBooking && (
                          <p className="text-[11px] text-slate-500">
                            {linkedBooking.bookingCode} • {linkedBooking.status}
                          </p>
                        )}
                      </div>
                      <StatusBadge status={p.status} />
                    </div>
                    <p className="uppercase text-slate-500">
                      {p.type} • {p.mode.replace(/_/g, ' ')}
                    </p>
                    <div className="flex items-center justify-between rounded-[10px] bg-[#F6F7F9] px-3 py-2">
                      <span className="text-slate-500">{formatDateTime(p.createdAt)}</span>
                      <span className="font-bold tabular-nums text-[#14213D]">
                        {formatInr(p.amountPaise)}
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      onClick={() => {
                        setActionErr('');
                        setDetailPayment(p);
                      }}
                    >
                      Payment Details
                    </Button>
                  </div>
                );
              }}
            />
          )}
        </div>
      )}

      {/* Booking Inspection Modal */}
      <Modal
        open={Boolean(detailBooking)}
        onClose={() => setDetailBooking(null)}
        title={`Booking ${detailBooking?.bookingCode ?? ''}`}
      >
        {detailBooking && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <StatusBadge status={detailBooking.status} />
              <span className="font-semibold uppercase text-slate-500">
                {detailBooking.tripType} trip
                {detailBooking.distanceKm ? ` • ${detailBooking.distanceKm} km` : ''}
              </span>
            </div>

            <div className="space-y-1.5 rounded-[10px] bg-[#F6F7F9] p-3">
              <p>
                <span className="font-semibold">Pickup:</span> {detailBooking.pickupAddress}
              </p>
              <p>
                <span className="font-semibold">Drop:</span> {detailBooking.dropAddress}
              </p>
              <p>
                <span className="font-semibold">Start:</span> {formatDateTime(detailBooking.startTime)}
              </p>
              <a
                href={buildMapsUrl(detailBooking)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 pt-1 font-bold text-[#14213D] underline"
              >
                <MapPin className="h-3.5 w-3.5 text-[#1E7F4F]" />
                View Route in Google Maps
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <div className="space-y-1 rounded-[10px] border border-slate-200 p-3 tabular-nums">
              <div className="flex justify-between">
                <span>Driver Charge</span>
                <span>{formatInr(detailBooking.driverChargePaise)}</span>
              </div>
              <div className="flex justify-between">
                <span>Markup</span>
                <span>{formatInr(detailBooking.markupPaise ?? 0)}</span>
              </div>
              <div className="flex justify-between">
                <span>Extra Hours ({detailBooking.extraHours}h)</span>
                <span>{formatInr(detailBooking.extraChargePaise)}</span>
              </div>
              <div className="flex justify-between">
                <span>Advance Paid</span>
                <span>{formatInr(detailBooking.advancePaise)}</span>
              </div>
              <div className="flex justify-between border-t pt-1 font-bold text-[#14213D]">
                <span>Balance</span>
                <span>{formatInr(detailBooking.balancePaise)}</span>
              </div>
            </div>

            <div className="flex justify-end">
              <Button size="sm" variant="outline" onClick={() => setDetailBooking(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Payment Details Modal */}
      <Modal
        open={Boolean(detailPayment)}
        onClose={() => setDetailPayment(null)}
        title={`Payment Details — ${detailPayment?.transactionRef ?? ''}`}
      >
        {detailPayment && (() => {
          const paymentBooking =
            typeof detailPayment.bookingId === 'object' ? detailPayment.bookingId : null;
          return (
            <div className="space-y-4 text-xs">
              {actionErr && <ErrorAlert message={actionErr} />}

              <div className="flex items-center justify-between rounded-[12px] bg-[#F6F7F9] p-3.5">
                <div>
                  <p className="text-[11px] font-semibold uppercase text-slate-500">
                    {detailPayment.type} • {detailPayment.mode.replace(/_/g, ' ')}
                  </p>
                  <p className="mt-0.5 text-xl font-extrabold tabular-nums text-[#14213D]">
                    {formatInr(detailPayment.amountPaise)}
                  </p>
                </div>
                <StatusBadge status={detailPayment.status} />
              </div>

              <dl className="grid grid-cols-2 gap-3">
                <div className="rounded-[10px] border border-slate-200 p-2.5">
                  <dt className="text-[11px] text-slate-500">Booking</dt>
                  <dd className="font-mono font-bold text-[#14213D]">
                    {paymentBooking?.bookingCode ?? '—'}{' '}
                    {paymentBooking?.status ? `(${paymentBooking.status})` : ''}
                  </dd>
                </div>
                <div className="rounded-[10px] border border-slate-200 p-2.5">
                  <dt className="text-[11px] text-slate-500">Created At</dt>
                  <dd className="font-semibold text-[#14213D]">
                    {formatDateTime(detailPayment.createdAt)}
                  </dd>
                </div>
                <div className="rounded-[10px] border border-slate-200 p-2.5">
                  <dt className="text-[11px] text-slate-500">Transaction Reference</dt>
                  <dd className="break-all font-mono font-semibold text-[#14213D]">
                    {detailPayment.transactionRef}
                  </dd>
                </div>
                <div className="rounded-[10px] border border-slate-200 p-2.5">
                  <dt className="text-[11px] text-slate-500">Payment Mode</dt>
                  <dd className="font-semibold uppercase text-[#14213D]">
                    {detailPayment.mode.replace(/_/g, ' ')}
                  </dd>
                </div>
                {detailPayment.providerOrderId && (
                  <div className="rounded-[10px] border border-slate-200 p-2.5">
                    <dt className="text-[11px] text-slate-500">Provider Order ID</dt>
                    <dd className="break-all font-mono text-[#14213D]">
                      {detailPayment.providerOrderId}
                    </dd>
                  </div>
                )}
                {detailPayment.providerPaymentId && (
                  <div className="rounded-[10px] border border-slate-200 p-2.5">
                    <dt className="text-[11px] text-slate-500">Provider Payment ID</dt>
                    <dd className="break-all font-mono text-[#14213D]">
                      {detailPayment.providerPaymentId}
                    </dd>
                  </div>
                )}
                {detailPayment.providerRefundId && (
                  <div className="rounded-[10px] border border-slate-200 p-2.5">
                    <dt className="text-[11px] text-slate-500">Provider Refund ID</dt>
                    <dd className="break-all font-mono text-[#14213D]">
                      {detailPayment.providerRefundId}
                    </dd>
                  </div>
                )}
                {detailPayment.webhookEventId && (
                  <div className="rounded-[10px] border border-slate-200 p-2.5">
                    <dt className="text-[11px] text-slate-500">Webhook / Event ID</dt>
                    <dd className="break-all font-mono text-[#14213D]">
                      {detailPayment.webhookEventId}
                    </dd>
                  </div>
                )}
                {detailPayment.verifiedAt && (
                  <div className="rounded-[10px] border border-slate-200 p-2.5">
                    <dt className="text-[11px] text-slate-500">Verified At</dt>
                    <dd className="font-semibold text-[#14213D]">
                      {formatDateTime(detailPayment.verifiedAt)}
                      {detailPayment.verifiedBy?.name ? ` (${detailPayment.verifiedBy.name})` : ''}
                    </dd>
                  </div>
                )}
                {detailPayment.refundMarkedAt && (
                  <div className="rounded-[10px] border border-slate-200 p-2.5">
                    <dt className="text-[11px] text-slate-500">Refund Processed At</dt>
                    <dd className="font-semibold text-[#14213D]">
                      {formatDateTime(detailPayment.refundMarkedAt)}
                      {detailPayment.refundMarkedBy?.name
                        ? ` (${detailPayment.refundMarkedBy.name})`
                        : ''}
                    </dd>
                  </div>
                )}
              </dl>

              {paymentBooking?.pickupAddress && (
                <div className="rounded-[10px] bg-[#F6F7F9] p-3">
                  <p className="font-bold text-[#14213D]">
                    Trip Route ({paymentBooking.tripType?.toUpperCase()})
                  </p>
                  <p className="mt-0.5 text-slate-600">
                    {paymentBooking.pickupAddress} → {paymentBooking.dropAddress}
                  </p>
                  {paymentBooking.startTime && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Pickup: {formatDateTime(paymentBooking.startTime)}
                    </p>
                  )}
                </div>
              )}

              {detailPayment.failureReason && (
                <ErrorAlert message={`Failure Reason: ${detailPayment.failureReason}`} />
              )}

              <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
                {detailPayment.type === 'advance' &&
                  (detailPayment.status === 'pending' || detailPayment.status === 'failed') &&
                  detailPayment.providerOrderId && (
                    <Button
                      size="sm"
                      disabled={verifyPaymentMutation.isPending}
                      onClick={() => verifyPaymentMutation.mutate(detailPayment._id)}
                    >
                      {verifyPaymentMutation.isPending ? 'Verifying...' : 'Verify & Confirm Order'}
                    </Button>
                  )}
                {detailPayment.status === 'refund_pending' && (
                  <>
                    <Button
                      size="sm"
                      disabled={retryRefundMutation.isPending}
                      onClick={() => retryRefundMutation.mutate(detailPayment._id)}
                    >
                      {retryRefundMutation.isPending ? 'Retrying...' : 'Retry Gateway Refund'}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={refundDoneMutation.isPending}
                      onClick={() => refundDoneMutation.mutate(detailPayment._id)}
                    >
                      Mark Refunded Manually
                    </Button>
                  </>
                )}
                <Button size="sm" variant="outline" onClick={() => setDetailPayment(null)}>
                  Close
                </Button>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}

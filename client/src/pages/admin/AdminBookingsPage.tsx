import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, ExternalLink, FileText, History, MapPin, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import {
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  Stepper,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError } from '@/services/api';
import type {
  AdminBookingDetails,
  AdminBookingLedgerPayload,
  AdminBookingPaymentsPayload,
  Booking,
  BookingStatus,
} from '@/types/api.types';
import { formatDate, formatDateTime, formatInr } from '@/utils/format';

const TIMELINE_STEPS = ['Confirmed', 'Accepted', 'Started', 'Ended', 'Paid', 'Settled'];

const ADMIN_ALLOWED_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  PENDING_PAYMENT: ['CANCELLED'],
  CONFIRMED: ['REJECTED', 'CANCELLED', 'REFUNDED'],
  ACCEPTED: ['CANCELLED', 'REFUNDED'],
  STARTED: ['ENDED'],
  ENDED: ['PAID'],
  PAID: ['SETTLED'],
  SETTLED: [],
  CANCELLED: ['REFUNDED'],
  REJECTED: ['REFUNDED'],
  REFUNDED: [],
};

type BookingModalTab = 'overview' | 'payments' | 'ledger';

function getTimelineIdx(status: BookingStatus): number {
  const map: Record<string, number> = {
    CONFIRMED: 0,
    ACCEPTED: 1,
    STARTED: 2,
    ENDED: 3,
    PAID: 4,
    SETTLED: 5,
  };
  return map[status] ?? -1;
}

export function AdminBookingsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const status = searchParams.get('status') || 'all';
  const setStatus = (next: string) => {
    if (next === 'all') setSearchParams({}, { replace: true });
    else setSearchParams({ status: next }, { replace: true });
  };

  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [modalTab, setModalTab] = useState<BookingModalTab>('overview');
  const [nextStatus, setNextStatus] = useState<BookingStatus | ''>('');
  const [statusReason, setStatusReason] = useState('');
  const [balanceMode, setBalanceMode] = useState<'qr' | 'cash'>('qr');
  const [modalErr, setModalErr] = useState('');

  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');

  const { data: bookings = [], isLoading, error } = useQuery({
    queryKey: ['admin-bookings', status, from, to, search],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Booking[] }>('/admin/bookings', {
        params: {
          status,
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
          ...(search.trim() ? { search: search.trim() } : {}),
        },
      });
      return res.data.data;
    },
  });

  const detailQuery = useQuery({
    queryKey: ['admin-booking-detail', selectedBookingId],
    enabled: Boolean(selectedBookingId),
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: AdminBookingDetails }>(
        `/admin/bookings/${selectedBookingId}`,
      );
      return res.data.data;
    },
  });

  const paymentsQuery = useQuery({
    queryKey: ['admin-booking-payments', selectedBookingId],
    enabled: Boolean(selectedBookingId) && modalTab === 'payments',
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: AdminBookingPaymentsPayload }>(
        `/admin/bookings/${selectedBookingId}/payments`,
      );
      return res.data.data;
    },
  });

  const ledgerQuery = useQuery({
    queryKey: ['admin-booking-ledger', selectedBookingId],
    enabled: Boolean(selectedBookingId) && modalTab === 'ledger',
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: AdminBookingLedgerPayload }>(
        `/admin/bookings/${selectedBookingId}/ledger`,
      );
      return res.data.data;
    },
  });

  useEffect(() => {
    setNextStatus('');
    setStatusReason('');
    setBalanceMode('qr');
    setModalErr('');
  }, [selectedBookingId, detailQuery.data?.status]);

  const invalidateBookingQueries = (bookingId?: string | null) => {
    void queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
    if (bookingId) {
      void queryClient.invalidateQueries({ queryKey: ['admin-booking-detail', bookingId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-booking-payments', bookingId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-booking-ledger', bookingId] });
    }
  };

  const statusUpdateMutation = useMutation({
    mutationFn: async () => {
      if (!selectedBookingId || !nextStatus) return;
      await api.patch(`/admin/bookings/${selectedBookingId}/status`, {
        status: nextStatus,
        ...(statusReason.trim() ? { reason: statusReason.trim() } : {}),
        ...(nextStatus === 'PAID' ? { balanceMode } : {}),
      });
    },
    onSuccess: () => {
      setModalErr('');
      setStatusReason('');
      setNextStatus('');
      showToast('Booking status updated.', 'success');
      invalidateBookingQueries(selectedBookingId);
    },
    onError: (e) => setModalErr(extractApiError(e)),
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      if (!cancelTarget) return;
      await api.post(`/admin/bookings/${cancelTarget._id}/cancel`, { reason: reason.trim() });
    },
    onSuccess: () => {
      const cancelledId = cancelTarget?._id;
      setCancelTarget(null);
      setReason('');
      setErr('');
      setModalErr('');
      showToast('Booking cancelled and refund processed.', 'info');
      invalidateBookingQueries(cancelledId);
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (e) => {
      const message = extractApiError(e);
      setErr(message);
      setModalErr(message);
    },
  });

  const openDetails = (bookingId: string) => {
    setSelectedBookingId(bookingId);
    setModalTab('overview');
    setModalErr('');
  };

  const closeDetails = () => {
    setSelectedBookingId(null);
    setModalTab('overview');
    setModalErr('');
  };

  if (isLoading) return <LoadingSpinner label="Loading bookings..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;

  const buildMapsUrl = (b: Booking) => {
    const pCoords = b.pickupLocation?.coordinates;
    const dCoords = b.dropLocation?.coordinates;
    const origin =
      pCoords?.length === 2 ? `${pCoords[1]},${pCoords[0]}` : b.pickupAddress;
    const dest =
      dCoords?.length === 2 ? `${dCoords[1]},${dCoords[0]}` : b.dropAddress;
    return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(dest)}`;
  };

  const detailBooking = detailQuery.data;
  const allowedNextStatuses = detailBooking
    ? ADMIN_ALLOWED_TRANSITIONS[detailBooking.status]
    : [];
  const reasonRequired =
    nextStatus === 'CANCELLED' || nextStatus === 'REJECTED' || nextStatus === 'REFUNDED';

  const columns: ColumnDef<Booking>[] = [
    {
      key: 'code',
      header: 'Booking',
      render: (b) => (
        <div>
          <p className="font-mono text-xs font-bold text-[#14213D]">{b.bookingCode}</p>
          <p className="text-[11px] uppercase text-slate-500">
            {b.tripType}
            {b.distanceKm ? ` • ${b.distanceKm} km` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'parties',
      header: 'Customer / Driver',
      render: (b) => {
        const cust = typeof b.customerId === 'object' ? b.customerId : null;
        const drv = typeof b.driverId === 'object' ? b.driverId : null;
        return (
          <div className="text-xs">
            <p className="font-medium text-[#14213D]">{cust?.name ?? 'Customer'}</p>
            <p className="text-slate-500">Driver: {drv?.name ?? 'Driver'}</p>
          </div>
        );
      },
    },
    {
      key: 'time',
      header: 'Pickup Time',
      render: (b) => <span className="text-xs text-slate-600">{formatDateTime(b.startTime)}</span>,
    },
    {
      key: 'total',
      header: 'Total / Markup',
      align: 'right',
      render: (b) => (
        <div className="text-xs tabular-nums">
          <p className="font-bold text-[#14213D]">{formatInr(b.totalPaise + b.extraChargePaise)}</p>
          <p className="text-slate-500">Markup: {formatInr(b.markupPaise ?? 0)}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (b) => <StatusBadge status={b.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (b) => (
        <Button size="sm" variant="outline" onClick={() => openDetails(b._id)}>
          Details
        </Button>
      ),
    },
  ];

  const detailCustomer =
    detailBooking && typeof detailBooking.customerId === 'object' ? detailBooking.customerId : null;
  const detailDriver =
    detailBooking && typeof detailBooking.driverId === 'object' ? detailBooking.driverId : null;

  const modalTabs: Array<{ key: BookingModalTab; label: string; icon: React.ReactNode }> = [
    { key: 'overview', label: 'Details & Status', icon: <FileText className="h-3.5 w-3.5" /> },
    { key: 'payments', label: 'Payments', icon: <CreditCard className="h-3.5 w-3.5" /> },
    { key: 'ledger', label: 'Ledger', icon: <Wallet className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="All Bookings"
        subtitle="Inspect full booking records, manage permitted statuses, review payments & ledger, or process cancellations."
      />
      {err && <ErrorAlert message={err} />}

      <Card className="grid gap-3 rounded-[16px] border-slate-200/90 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          label="Search Code / Party / Address"
          placeholder="JCS-..., name, phone..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">All</option>
          <option value="PENDING_PAYMENT">Pending Payment</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="ACCEPTED">Accepted</option>
          <option value="STARTED">Started</option>
          <option value="ENDED">Ended</option>
          <option value="PAID">Paid</option>
          <option value="SETTLED">Settled</option>
          <option value="CANCELLED">Cancelled</option>
          <option value="REJECTED">Rejected</option>
          <option value="REFUNDED">Refunded</option>
        </Select>
        <Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </Card>

      {bookings.length === 0 ? (
        <EmptyState title="No bookings found" description="Adjust filters to see bookings." />
      ) : (
        <DataTable
          data={bookings}
          columns={columns}
          keyExtractor={(b) => b._id}
          mobileCardRender={(b) => {
            const cust = typeof b.customerId === 'object' ? b.customerId : null;
            const drv = typeof b.driverId === 'object' ? b.driverId : null;
            return (
              <div className="space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono font-bold text-[#14213D]">{b.bookingCode}</p>
                    <p className="text-[11px] uppercase text-slate-500">
                      {b.tripType}
                      {b.distanceKm ? ` • ${b.distanceKm} km` : ''}
                    </p>
                  </div>
                  <StatusBadge status={b.status} />
                </div>

                <div className="space-y-1 text-slate-600">
                  <p className="font-medium text-[#14213D]">
                    {cust?.name ?? 'Customer'} → Driver: {drv?.name ?? 'Driver'}
                  </p>
                  <p className="line-clamp-1">
                    {b.pickupAddress} → {b.dropAddress}
                  </p>
                </div>

                <div className="flex items-center justify-between rounded-[10px] bg-[#F6F7F9] px-3 py-2 tabular-nums">
                  <span className="text-slate-500">{formatDateTime(b.startTime)}</span>
                  <span className="font-bold text-[#14213D]">
                    {formatInr(b.totalPaise + b.extraChargePaise)}
                  </span>
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => openDetails(b._id)}
                >
                  Inspect Booking
                </Button>
              </div>
            );
          }}
        />
      )}

      {/* Complete Admin Booking Detail Modal */}
      <Modal
        open={Boolean(selectedBookingId)}
        onClose={closeDetails}
        title={`Booking ${detailBooking?.bookingCode ?? ''}`}
      >
        <div className="space-y-4 text-xs">
          {/* Sub-tabs */}
          <div className="flex gap-1 overflow-x-auto rounded-[8px] border border-slate-200 bg-[#F6F7F9] p-1">
            {modalTabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setModalTab(t.key)}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] px-3 py-1.5 text-xs font-semibold transition-colors ${
                  modalTab === t.key
                    ? 'bg-[#14213D] text-white'
                    : 'text-slate-600 hover:bg-white hover:text-[#14213D]'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          {modalErr && <ErrorAlert message={modalErr} />}

          {/* Tab 1: Complete Booking Details + Admin Status Control */}
          {modalTab === 'overview' && (
            <>
              {detailQuery.isLoading ? (
                <LoadingSpinner label="Loading booking details..." />
              ) : detailQuery.error ? (
                <ErrorAlert message={extractApiError(detailQuery.error)} />
              ) : (
                detailBooking && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge status={detailBooking.status} />
                      <span className="font-semibold uppercase text-slate-500">
                        {detailBooking.tripType} trip
                        {detailBooking.distanceKm ? ` • ${detailBooking.distanceKm} km` : ''}
                      </span>
                    </div>

                    {getTimelineIdx(detailBooking.status) >= 0 && (
                      <Stepper
                        steps={TIMELINE_STEPS}
                        currentStep={getTimelineIdx(detailBooking.status)}
                      />
                    )}

                    <div className="grid gap-2 rounded-[8px] bg-[#F6F7F9] p-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <p className="font-semibold text-[#14213D]">Trip Info</p>
                        <p>
                          <span className="font-medium">Pickup:</span> {detailBooking.pickupAddress}
                        </p>
                        <p>
                          <span className="font-medium">Drop:</span> {detailBooking.dropAddress}
                        </p>
                        <p>
                          <span className="font-medium">Start:</span>{' '}
                          {formatDateTime(detailBooking.startTime)}
                        </p>
                        {detailBooking.otpCode && (
                          <p>
                            <span className="font-medium">Trip OTP:</span>{' '}
                            <span className="font-mono font-bold text-[#14213D]">
                              {detailBooking.otpCode}
                            </span>
                          </p>
                        )}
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
                      <div className="space-y-1">
                        <p className="font-semibold text-[#14213D]">Parties &amp; Vehicle</p>
                        <p>
                          <span className="font-medium">Customer:</span>{' '}
                          {detailCustomer ? (
                            <Link
                              to={`/admin/customers/${detailCustomer._id}`}
                              className="font-bold text-[#14213D] underline"
                              onClick={closeDetails}
                            >
                              {detailCustomer.name}
                            </Link>
                          ) : (
                            '—'
                          )}
                          {detailCustomer?.phone ? ` (${detailCustomer.phone})` : ''}
                        </p>
                        <p>
                          <span className="font-medium">Driver:</span>{' '}
                          {detailDriver ? (
                            <Link
                              to={`/admin/drivers/${detailDriver._id}`}
                              className="font-bold text-[#14213D] underline"
                              onClick={closeDetails}
                            >
                              {detailDriver.name}
                            </Link>
                          ) : (
                            '—'
                          )}
                          {detailDriver?.phone ? ` (${detailDriver.phone})` : ''}
                        </p>
                        <p>
                          <span className="font-medium">Car:</span>{' '}
                          {detailBooking.carId?.make} {detailBooking.carId?.modelName} (
                          {detailBooking.carId?.registrationNumber})
                        </p>
                        {detailBooking.driverProfile?.upiId && (
                          <p>
                            <span className="font-medium">Driver UPI:</span>{' '}
                            <span className="font-mono">{detailBooking.driverProfile.upiId}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    {(detailBooking.cancellationReason || detailBooking.rejectionReason) && (
                      <div className="rounded-[8px] border border-[#B3261E]/30 bg-[#B3261E]/10 p-3 text-[#B3261E]">
                        <p className="font-semibold">
                          {detailBooking.rejectionReason ? 'Rejection Reason' : 'Cancellation Details'}
                          {detailBooking.cancelledBy ? ` (${detailBooking.cancelledBy})` : ''}
                        </p>
                        <p className="mt-0.5">
                          {detailBooking.cancellationReason ?? detailBooking.rejectionReason}
                        </p>
                        {detailBooking.refundAmountPaise > 0 && (
                          <p className="mt-1 font-semibold">
                            Refunded: {formatInr(detailBooking.refundAmountPaise)}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Administrative Status Update */}
                    {allowedNextStatuses.length > 0 && (
                      <div className="space-y-2.5 rounded-[8px] border border-slate-200 p-3">
                        <p className="font-semibold text-[#14213D]">Update Booking Status</p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <Select
                            label="Target Status"
                            value={nextStatus}
                            onChange={(e) => setNextStatus(e.target.value as BookingStatus | '')}
                          >
                            <option value="">Select next status...</option>
                            {allowedNextStatuses.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </Select>
                          {nextStatus === 'PAID' && (
                            <Select
                              label="Balance Mode"
                              value={balanceMode}
                              onChange={(e) => setBalanceMode(e.target.value as 'qr' | 'cash')}
                            >
                              <option value="qr">UPI QR</option>
                              <option value="cash">Cash</option>
                            </Select>
                          )}
                        </div>
                        {nextStatus && (
                          <Input
                            label={reasonRequired ? 'Reason (Required)' : 'Reason (Optional)'}
                            value={statusReason}
                            onChange={(e) => setStatusReason(e.target.value)}
                            placeholder="Explain administrative action..."
                          />
                        )}
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            disabled={
                              !nextStatus ||
                              (reasonRequired && statusReason.trim().length < 3) ||
                              statusUpdateMutation.isPending
                            }
                            onClick={() => statusUpdateMutation.mutate()}
                          >
                            {statusUpdateMutation.isPending ? 'Updating...' : 'Apply Status Update'}
                          </Button>
                          {['PENDING_PAYMENT', 'CONFIRMED', 'ACCEPTED'].includes(
                            detailBooking.status,
                          ) && (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => setCancelTarget(detailBooking)}
                            >
                              Cancel Booking
                            </Button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Audit History */}
                    {detailBooking.auditLogs && detailBooking.auditLogs.length > 0 && (
                      <div className="space-y-2 rounded-[8px] border border-slate-200 p-3">
                        <p className="flex items-center gap-1.5 font-semibold text-[#14213D]">
                          <History className="h-3.5 w-3.5" />
                          Admin Audit Logs ({detailBooking.auditLogs.length})
                        </p>
                        <div className="divide-y divide-slate-100">
                          {detailBooking.auditLogs.map((log) => (
                            <div key={log._id} className="py-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-bold text-[#14213D]">
                                  {log.action}
                                </span>
                                <span className="text-[11px] text-slate-500">
                                  {log.adminId?.name ?? 'Admin'} • {formatDateTime(log.createdAt)}
                                </span>
                              </div>
                              {log.details && (
                                <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                                  {JSON.stringify(log.details)}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )
              )}
            </>
          )}

          {/* Tab 2: Booking Payments */}
          {modalTab === 'payments' && (
            <>
              {paymentsQuery.isLoading ? (
                <LoadingSpinner label="Loading booking payments..." />
              ) : paymentsQuery.error ? (
                <ErrorAlert message={extractApiError(paymentsQuery.error)} />
              ) : (
                paymentsQuery.data && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div className="rounded-[8px] bg-[#F6F7F9] p-2.5">
                        <p className="text-[11px] text-slate-500">Advance Paid</p>
                        <p className="font-bold tabular-nums text-[#14213D]">
                          {formatInr(paymentsQuery.data.summary.advancePaidPaise)}
                        </p>
                      </div>
                      <div className="rounded-[8px] bg-[#F6F7F9] p-2.5">
                        <p className="text-[11px] text-slate-500">Balance Paid</p>
                        <p className="font-bold tabular-nums text-[#14213D]">
                          {formatInr(paymentsQuery.data.summary.balancePaidPaise)}
                        </p>
                      </div>
                      <div className="rounded-[8px] bg-[#F6F7F9] p-2.5">
                        <p className="text-[11px] text-slate-500">Refunded</p>
                        <p className="font-bold tabular-nums text-[#B3261E]">
                          {formatInr(paymentsQuery.data.summary.refundedPaise)}
                        </p>
                      </div>
                      <div className="rounded-[8px] bg-[#F6F7F9] p-2.5">
                        <p className="text-[11px] text-slate-500">Net Collected</p>
                        <p className="font-bold tabular-nums text-[#1E7F4F]">
                          {formatInr(paymentsQuery.data.summary.netCollectedPaise)}
                        </p>
                      </div>
                    </div>

                    {paymentsQuery.data.payments.length === 0 ? (
                      <EmptyState
                        title="No payments recorded"
                        description="Payment transactions for this booking will appear here."
                      />
                    ) : (
                      <div className="divide-y divide-slate-100 rounded-[8px] border border-slate-200">
                        {paymentsQuery.data.payments.map((p) => (
                          <div
                            key={p._id}
                            className="flex flex-wrap items-center justify-between gap-2 p-3"
                          >
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold uppercase text-[#14213D]">
                                  {p.type}
                                </span>
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-600">
                                  {p.mode.replace(/_/g, ' ')}
                                </span>
                                <StatusBadge status={p.status} />
                              </div>
                              <p className="font-mono text-[11px] text-slate-500">
                                Ref: {p.transactionRef} • {formatDateTime(p.createdAt)}
                              </p>
                              {(p.verifiedBy || p.refundMarkedBy) && (
                                <p className="text-[11px] text-slate-500">
                                  {p.verifiedBy ? `Verified by: ${p.verifiedBy.name}` : ''}
                                  {p.verifiedBy && p.refundMarkedBy ? ' • ' : ''}
                                  {p.refundMarkedBy
                                    ? `Refund marked by: ${p.refundMarkedBy.name}`
                                    : ''}
                                </p>
                              )}
                            </div>
                            <span className="text-sm font-bold tabular-nums text-[#14213D]">
                              {formatInr(p.amountPaise)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              )}
            </>
          )}

          {/* Tab 3: Booking Ledger & Settlement */}
          {modalTab === 'ledger' && (
            <>
              {ledgerQuery.isLoading ? (
                <LoadingSpinner label="Loading booking ledger..." />
              ) : ledgerQuery.error ? (
                <ErrorAlert message={extractApiError(ledgerQuery.error)} />
              ) : (
                ledgerQuery.data && (
                  <div className="space-y-3">
                    <div className="space-y-1 rounded-[8px] border border-slate-200 p-3 tabular-nums">
                      <p className="mb-1.5 font-semibold text-[#14213D]">Financial Breakdown</p>
                      <div className="flex justify-between">
                        <span>Driver Charge ({ledgerQuery.data.financials.bookedHours}h)</span>
                        <span>{formatInr(ledgerQuery.data.financials.driverChargePaise)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Platform Markup</span>
                        <span>{formatInr(ledgerQuery.data.financials.markupPaise)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Extra Hours ({ledgerQuery.data.financials.extraHours}h)</span>
                        <span>{formatInr(ledgerQuery.data.financials.extraChargePaise)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Advance ({ledgerQuery.data.financials.advancePercent}%)</span>
                        <span>{formatInr(ledgerQuery.data.financials.advancePaise)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-[#14213D]">
                        <span>
                          Balance{' '}
                          {ledgerQuery.data.financials.balanceMode
                            ? `(${ledgerQuery.data.financials.balanceMode.toUpperCase()})`
                            : ''}
                        </span>
                        <span>{formatInr(ledgerQuery.data.financials.balancePaise)}</span>
                      </div>
                      {ledgerQuery.data.financials.refundAmountPaise > 0 && (
                        <div className="flex justify-between text-[#B3261E]">
                          <span>Refunded</span>
                          <span>{formatInr(ledgerQuery.data.financials.refundAmountPaise)}</span>
                        </div>
                      )}
                      <div className="flex justify-between border-t pt-1 font-bold">
                        <span>Settlement Amount Due</span>
                        <span>{formatInr(ledgerQuery.data.financials.amountDuePaise)}</span>
                      </div>
                    </div>

                    {ledgerQuery.data.ledgerEntry ? (
                      <div className="space-y-1.5 rounded-[8px] bg-[#F6F7F9] p-3">
                        <div className="flex items-center justify-between">
                          <p className="font-semibold text-[#14213D]">Ledger Entry</p>
                          <StatusBadge
                            status={ledgerQuery.data.ledgerEntry.settled ? 'SETTLED' : 'PAID'}
                          />
                        </div>
                        <p>{ledgerQuery.data.ledgerEntry.description}</p>
                        <p className="font-bold tabular-nums text-[#14213D]">
                          Amount Due: {ledgerQuery.data.ledgerEntry.amountDuePaise >= 0 ? '+' : ''}
                          {formatInr(ledgerQuery.data.ledgerEntry.amountDuePaise)}
                        </p>
                      </div>
                    ) : (
                      <p className="rounded-[8px] bg-[#F6F7F9] p-3 text-slate-600">
                        No ledger entry created yet (generated when balance payment is confirmed).
                      </p>
                    )}

                    {ledgerQuery.data.settlement && (
                      <div className="space-y-1 rounded-[8px] border border-[#1E7F4F]/30 bg-[#1E7F4F]/10 p-3">
                        <p className="font-semibold text-[#1E7F4F]">Settlement Linked</p>
                        <p>
                          <span className="font-medium">Direction:</span>{' '}
                          {ledgerQuery.data.settlement.direction === 'admin_to_driver'
                            ? 'Admin → Driver'
                            : 'Driver → Admin'}
                        </p>
                        <p>
                          <span className="font-medium">Amount:</span>{' '}
                          {formatInr(ledgerQuery.data.settlement.amountPaise)} (
                          {ledgerQuery.data.settlement.mode.toUpperCase()})
                        </p>
                        <p className="font-mono">
                          Ref: {ledgerQuery.data.settlement.reference} •{' '}
                          {formatDate(ledgerQuery.data.settlement.settledDate)}
                        </p>
                      </div>
                    )}
                  </div>
                )
              )}
            </>
          )}
        </div>
      </Modal>

      <Modal open={Boolean(cancelTarget)} onClose={() => setCancelTarget(null)} title="Cancel Booking">
        <div className="space-y-4">
          <Input
            label="Cancellation Reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Customer requested cancellation / operational issue"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCancelTarget(null)}>
              Close
            </Button>
            <Button
              variant="danger"
              disabled={reason.trim().length < 3 || cancelMutation.isPending}
              onClick={() => cancelMutation.mutate()}
            >
              {cancelMutation.isPending ? 'Cancelling...' : 'Confirm Cancel'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

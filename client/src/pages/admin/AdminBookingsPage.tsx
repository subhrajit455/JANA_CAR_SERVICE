import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, MapPin } from 'lucide-react';
import { useState } from 'react';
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
import type { Booking } from '@/types/api.types';
import { formatDateTime, formatInr } from '@/utils/format';

const TIMELINE_STEPS = ['Confirmed', 'Accepted', 'Started', 'Ended', 'Paid', 'Settled'];

function getTimelineIdx(status: Booking['status']): number {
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
  const [detailBooking, setDetailBooking] = useState<Booking | null>(null);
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

  const cancelMutation = useMutation({
    mutationFn: async () => {
      if (!cancelTarget) return;
      await api.post(`/bookings/${cancelTarget._id}/cancel`, { reason });
    },
    onSuccess: () => {
      setCancelTarget(null);
      setDetailBooking(null);
      setReason('');
      setErr('');
      showToast('Booking cancelled and refund processed.', 'info');
      void queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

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
        <Button size="sm" variant="outline" onClick={() => setDetailBooking(b)}>
          Details
        </Button>
      ),
    },
  ];

  const detailCustomer =
    detailBooking && typeof detailBooking.customerId === 'object' ? detailBooking.customerId : null;
  const detailDriver =
    detailBooking && typeof detailBooking.driverId === 'object' ? detailBooking.driverId : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="All Bookings"
        subtitle="Search rides, filter by status or date, review fare & distance breakdown, or handle cancellation requests."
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
                  onClick={() => setDetailBooking(b)}
                >
                  Inspect Booking
                </Button>
              </div>
            );
          }}
        />
      )}

      {/* Detail + Timeline Modal */}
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

            {getTimelineIdx(detailBooking.status) >= 0 && (
              <Stepper steps={TIMELINE_STEPS} currentStep={getTimelineIdx(detailBooking.status)} />
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-[8px] border border-slate-200 p-2.5">
                <p className="text-[11px] text-slate-500">Customer</p>
                {detailCustomer ? (
                  <Link
                    to={`/admin/customers/${detailCustomer._id}`}
                    className="font-bold text-[#14213D] underline"
                    onClick={() => setDetailBooking(null)}
                  >
                    {detailCustomer.name}
                  </Link>
                ) : (
                  <p className="font-semibold text-[#14213D]">—</p>
                )}
                {detailCustomer?.phone && (
                  <p className="text-[11px] text-slate-500">{detailCustomer.phone}</p>
                )}
              </div>
              <div className="rounded-[8px] border border-slate-200 p-2.5">
                <p className="text-[11px] text-slate-500">Driver</p>
                {detailDriver ? (
                  <Link
                    to={`/admin/drivers/${detailDriver._id}`}
                    className="font-bold text-[#14213D] underline"
                    onClick={() => setDetailBooking(null)}
                  >
                    {detailDriver.name}
                  </Link>
                ) : (
                  <p className="font-semibold text-[#14213D]">—</p>
                )}
                {detailDriver?.phone && (
                  <p className="text-[11px] text-slate-500">{detailDriver.phone}</p>
                )}
              </div>
            </div>

            <div className="space-y-1.5 rounded-[8px] bg-[#F6F7F9] p-3">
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

            <div className="space-y-1 rounded-[8px] border border-slate-200 p-3 tabular-nums">
              <div className="flex justify-between">
                <span>
                  Driver Charge
                  {detailBooking.perKmRatePaise
                    ? ` (incl. ${formatInr(detailBooking.perKmRatePaise)}/km)`
                    : ''}
                </span>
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
              <div className="flex justify-between font-bold text-[#14213D]">
                <span>Balance</span>
                <span>{formatInr(detailBooking.balancePaise)}</span>
              </div>
              <div className="flex justify-between border-t pt-1 font-bold">
                <span>Settlement Amount Due</span>
                <span>{formatInr(detailBooking.amountDuePaise ?? 0)}</span>
              </div>
            </div>

            {(detailBooking.cancellationReason || detailBooking.rejectionReason) && (
              <div className="rounded-[8px] border border-red-200 bg-red-50 p-3 text-[#B3261E]">
                <p className="font-bold">
                  {detailBooking.rejectionReason ? 'Rejection Reason' : 'Cancellation Details'}
                  {detailBooking.cancelledBy ? ` (${detailBooking.cancelledBy})` : ''}
                </p>
                <p className="mt-0.5">
                  {detailBooking.cancellationReason || detailBooking.rejectionReason}
                </p>
                {detailBooking.refundAmountPaise > 0 && (
                  <p className="mt-1 font-semibold">
                    Refunded: {formatInr(detailBooking.refundAmountPaise)}
                  </p>
                )}
              </div>
            )}

            {['PENDING_PAYMENT', 'CONFIRMED', 'ACCEPTED'].includes(detailBooking.status) && (
              <Button
                size="sm"
                variant="danger"
                className="w-full sm:w-auto"
                onClick={() => setCancelTarget(detailBooking)}
              >
                Cancel Booking &amp; Refund Advance
              </Button>
            )}
          </div>
        )}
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
              Confirm Cancel
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

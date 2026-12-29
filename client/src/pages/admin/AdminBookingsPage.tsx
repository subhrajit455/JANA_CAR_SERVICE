import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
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
  const [status, setStatus] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [detailBooking, setDetailBooking] = useState<Booking | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');

  const { data: bookings = [], isLoading, error } = useQuery({
    queryKey: ['admin-bookings', status, from, to],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Booking[] }>('/admin/bookings', {
        params: {
          status,
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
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
      showToast('Booking cancelled.', 'info');
      void queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  if (isLoading) return <LoadingSpinner label="Loading bookings..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;

  const columns: ColumnDef<Booking>[] = [
    {
      key: 'code',
      header: 'Booking',
      render: (b) => (
        <div>
          <p className="font-mono text-xs font-bold text-[#14213D]">{b.bookingCode}</p>
          <p className="text-[11px] uppercase text-slate-500">{b.tripType}</p>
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
            <p className="font-medium text-[#14213D]">{cust?.name}</p>
            <p className="text-slate-500">Driver: {drv?.name}</p>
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
          <p className="text-slate-500">Markup: {formatInr(b.markupPaise)}</p>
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

  return (
    <div className="space-y-4">
      <PageHeader title="All Bookings" subtitle="Filter trips, view status timelines, or cancel bookings." />
      {err && <ErrorAlert message={err} />}

      <Card className="flex flex-wrap items-end gap-3">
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
        <DataTable data={bookings} columns={columns} keyExtractor={(b) => b._id} />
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
              </span>
            </div>

            {getTimelineIdx(detailBooking.status) >= 0 && (
              <Stepper steps={TIMELINE_STEPS} currentStep={getTimelineIdx(detailBooking.status)} />
            )}

            <div className="rounded-[8px] bg-[#F6F7F9] p-3 space-y-1">
              <p>
                <span className="font-semibold">Pickup:</span> {detailBooking.pickupAddress}
              </p>
              <p>
                <span className="font-semibold">Drop:</span> {detailBooking.dropAddress}
              </p>
              <p>
                <span className="font-semibold">Start:</span> {formatDateTime(detailBooking.startTime)}
              </p>
            </div>

            <div className="rounded-[8px] border border-slate-200 p-3 space-y-1 tabular-nums">
              <div className="flex justify-between">
                <span>Driver Charge</span>
                <span>{formatInr(detailBooking.driverChargePaise)}</span>
              </div>
              <div className="flex justify-between">
                <span>Markup</span>
                <span>{formatInr(detailBooking.markupPaise)}</span>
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
                <span>{formatInr(detailBooking.amountDuePaise)}</span>
              </div>
            </div>

            {['PENDING_PAYMENT', 'CONFIRMED', 'ACCEPTED'].includes(detailBooking.status) && (
              <Button
                size="sm"
                variant="danger"
                onClick={() => setCancelTarget(detailBooking)}
              >
                Cancel Booking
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
            placeholder="Operational issue"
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

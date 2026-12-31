import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import {
  Avatar,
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
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError } from '@/services/api';
import type { Payment } from '@/types/api.types';
import { formatDateTime, formatInr } from '@/utils/format';

export function AdminPaymentsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const status = searchParams.get('status') || 'all';
  const setStatus = (next: string) => {
    if (next === 'all') setSearchParams({}, { replace: true });
    else setSearchParams({ status: next }, { replace: true });
  };
  const [search, setSearch] = useState('');
  const [detailPayment, setDetailPayment] = useState<Payment | null>(null);
  const [err, setErr] = useState('');

  const { data: payments = [], isLoading, error } = useQuery({
    queryKey: ['admin-payments', 'all'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Payment[] }>('/admin/payments');
      return res.data.data;
    },
  });

  const refundDoneMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.post(`/payments/${id}/refund-done`);
    },
    onSuccess: () => {
      setErr('');
      setDetailPayment(null);
      showToast('Refund marked as completed.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-payments'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const retryRefundMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.post(`/payments/${id}/retry-refund`);
    },
    onSuccess: () => {
      setErr('');
      setDetailPayment(null);
      showToast('Refund processed via gateway.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-payments'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const verifyOrderMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.post(`/payments/${id}/verify`);
    },
    onSuccess: () => {
      setErr('');
      setDetailPayment(null);
      showToast('Advance payment verified and booking confirmed.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-payments'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  if (isLoading) return <LoadingSpinner label="Loading payments..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;

  const paidTotalPaise = payments
    .filter((p) => p.status === 'paid' && p.type !== 'refund')
    .reduce((sum, p) => sum + p.amountPaise, 0);
  const failedCount = payments.filter((p) => p.status === 'failed').length;
  const refundedPaise = payments
    .filter((p) => p.type === 'refund' && p.status === 'refunded')
    .reduce((sum, p) => sum + p.amountPaise, 0);
  const refundPendingCount = payments.filter((p) => p.status === 'refund_pending').length;

  const q = search.trim().toLowerCase();
  const filtered = payments.filter((p) => {
    const matchesStatus = status === 'all' || p.status === status;
    const b = typeof p.bookingId === 'object' ? p.bookingId : null;
    const c = typeof p.customerId === 'object' ? p.customerId : null;
    const matchesSearch =
      !q ||
      p.transactionRef.toLowerCase().includes(q) ||
      (b?.bookingCode ?? '').toLowerCase().includes(q) ||
      (c?.name ?? '').toLowerCase().includes(q) ||
      (p.providerOrderId ?? '').toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const columns: ColumnDef<Payment>[] = [
    {
      key: 'booking',
      header: 'Booking',
      render: (p) => {
        const b = typeof p.bookingId === 'object' ? p.bookingId : null;
        return (
          <div>
            <span className="font-mono text-xs font-bold text-[#14213D]">
              {b?.bookingCode ?? '—'}
            </span>
            {b?.tripType && (
              <p className="text-[11px] uppercase text-slate-500">{b.tripType}</p>
            )}
          </div>
        );
      },
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (p) => {
        const c = typeof p.customerId === 'object' ? p.customerId : null;
        return (
          <div className="flex items-center gap-2">
            <Avatar name={c?.name} size="sm" />
            <div>
              <p className="text-xs font-semibold text-[#14213D]">{c?.name ?? '—'}</p>
              <p className="text-[11px] text-slate-500">{c?.phone ?? ''}</p>
            </div>
          </div>
        );
      },
    },
    {
      key: 'type',
      header: 'Type / Mode',
      render: (p) => (
        <span className="text-xs font-medium uppercase text-slate-700">
          {p.type} • {p.mode.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      key: 'ref',
      header: 'Reference',
      render: (p) => (
        <div>
          <p className="font-mono text-xs text-[#14213D]">{p.transactionRef}</p>
          <p className="text-[11px] text-slate-400">{formatDateTime(p.createdAt)}</p>
        </div>
      ),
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
      key: 'action',
      header: 'Action',
      align: 'right',
      render: (p) => (
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={() => setDetailPayment(p)}>
            Details
          </Button>
          {p.status === 'refund_pending' && (
            <Button
              size="sm"
              variant="secondary"
              disabled={refundDoneMutation.isPending}
              onClick={() => refundDoneMutation.mutate(p._id)}
            >
              Mark Refunded
            </Button>
          )}
        </div>
      ),
    },
  ];

  const detailBooking =
    detailPayment && typeof detailPayment.bookingId === 'object' ? detailPayment.bookingId : null;
  const detailCustomer =
    detailPayment && typeof detailPayment.customerId === 'object' ? detailPayment.customerId : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Payments & Refunds"
        subtitle="Inspect Razorpay advances, driver balance payments, failed transactions, and refunds."
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <p className="text-xs font-medium text-slate-500">Total Transactions</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#14213D]">{payments.length}</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500">Paid Volume</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#1E7F4F]">
            {formatInr(paidTotalPaise)}
          </p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500">Failed Payments</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#B3261E]">{failedCount}</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500">Refunds Completed</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#14213D]">
            {formatInr(refundedPaise)}
            {refundPendingCount > 0 && (
              <span className="ml-1 text-xs font-normal text-amber-700">
                ({refundPendingCount} pending)
              </span>
            )}
          </p>
        </Card>
      </div>

      <Card className="flex flex-wrap items-center justify-between gap-3">
        <Input
          placeholder="Search booking code, customer, or ref..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full sm:w-72"
        />
        <Select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="paid">Paid</option>
          <option value="failed">Failed</option>
          <option value="refund_pending">Refund Pending</option>
          <option value="refunded">Refunded</option>
        </Select>
      </Card>

      {err && <ErrorAlert message={err} />}

      {filtered.length === 0 ? (
        <EmptyState title="No payments found" description="No payment records match this filter." />
      ) : (
        <DataTable
          data={filtered}
          columns={columns}
          keyExtractor={(p) => p._id}
          mobileCardRender={(p) => {
            const b = typeof p.bookingId === 'object' ? p.bookingId : null;
            const c = typeof p.customerId === 'object' ? p.customerId : null;
            return (
              <div className="space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono font-bold text-[#14213D]">
                      {b?.bookingCode ?? '—'} • {p.type.toUpperCase()}
                    </p>
                    <p className="text-slate-500">{c?.name ?? 'Customer'}</p>
                  </div>
                  <StatusBadge status={p.status} />
                </div>

                <div className="flex items-center justify-between rounded-[10px] bg-[#F6F7F9] px-3 py-2">
                  <div>
                    <p className="font-mono text-[11px] text-slate-600">{p.transactionRef}</p>
                    <p className="text-[10px] text-slate-400">{formatDateTime(p.createdAt)}</p>
                  </div>
                  <span className="text-sm font-extrabold tabular-nums text-[#14213D]">
                    {formatInr(p.amountPaise)}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1"
                    onClick={() => setDetailPayment(p)}
                  >
                    Details
                  </Button>
                  {p.status === 'refund_pending' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="flex-1"
                      disabled={retryRefundMutation.isPending}
                      onClick={() => retryRefundMutation.mutate(p._id)}
                    >
                      Retry Refund
                    </Button>
                  )}
                </div>
              </div>
            );
          }}
        />
      )}

      {/* Payment Details Modal */}
      <Modal
        open={Boolean(detailPayment)}
        onClose={() => setDetailPayment(null)}
        title={`Payment Details — ${detailPayment?.transactionRef ?? ''}`}
      >
        {detailPayment && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between rounded-[8px] bg-[#F6F7F9] p-3">
              <div>
                <p className="text-[11px] uppercase text-slate-500">
                  {detailPayment.type} • {detailPayment.mode.replace(/_/g, ' ')}
                </p>
                <p className="text-xl font-bold tabular-nums text-[#14213D]">
                  {formatInr(detailPayment.amountPaise)}
                </p>
              </div>
              <StatusBadge status={detailPayment.status} />
            </div>

            <dl className="grid grid-cols-2 gap-3">
              <div className="rounded-[8px] border border-slate-200 p-2.5">
                <dt className="text-[11px] text-slate-500">Booking</dt>
                <dd className="font-mono font-bold text-[#14213D]">
                  {detailBooking?.bookingCode ?? '—'} ({detailBooking?.status ?? '—'})
                </dd>
              </div>
              <div className="rounded-[8px] border border-slate-200 p-2.5">
                <dt className="text-[11px] text-slate-500">Customer</dt>
                <dd className="font-semibold text-[#14213D]">
                  {detailCustomer ? (
                    <Link
                      to={`/admin/customers/${detailCustomer._id}`}
                      className="underline"
                      onClick={() => setDetailPayment(null)}
                    >
                      {detailCustomer.name}
                    </Link>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div className="rounded-[8px] border border-slate-200 p-2.5">
                <dt className="text-[11px] text-slate-500">Transaction Reference</dt>
                <dd className="font-mono font-semibold text-[#14213D]">
                  {detailPayment.transactionRef}
                </dd>
              </div>
              <div className="rounded-[8px] border border-slate-200 p-2.5">
                <dt className="text-[11px] text-slate-500">Created At</dt>
                <dd className="font-semibold text-[#14213D]">
                  {formatDateTime(detailPayment.createdAt)}
                </dd>
              </div>
              {detailPayment.providerOrderId && (
                <div className="rounded-[8px] border border-slate-200 p-2.5">
                  <dt className="text-[11px] text-slate-500">Provider Order ID</dt>
                  <dd className="break-all font-mono text-[#14213D]">
                    {detailPayment.providerOrderId}
                  </dd>
                </div>
              )}
              {detailPayment.providerPaymentId && (
                <div className="rounded-[8px] border border-slate-200 p-2.5">
                  <dt className="text-[11px] text-slate-500">Provider Payment ID</dt>
                  <dd className="break-all font-mono text-[#14213D]">
                    {detailPayment.providerPaymentId}
                  </dd>
                </div>
              )}
              {detailPayment.providerRefundId && (
                <div className="rounded-[8px] border border-slate-200 p-2.5">
                  <dt className="text-[11px] text-slate-500">Provider Refund ID</dt>
                  <dd className="break-all font-mono text-[#14213D]">
                    {detailPayment.providerRefundId}
                  </dd>
                </div>
              )}
              {detailPayment.upiId && (
                <div className="rounded-[8px] border border-slate-200 p-2.5">
                  <dt className="text-[11px] text-slate-500">Driver UPI ID</dt>
                  <dd className="font-mono font-semibold text-[#14213D]">{detailPayment.upiId}</dd>
                </div>
              )}
            </dl>

            {detailBooking?.pickupAddress && (
              <div className="rounded-[8px] bg-[#F6F7F9] p-3">
                <p className="font-semibold text-[#14213D]">Trip Route</p>
                <p className="mt-0.5 text-slate-600">
                  {detailBooking.pickupAddress} → {detailBooking.dropAddress}
                </p>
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
                    disabled={verifyOrderMutation.isPending}
                    onClick={() => verifyOrderMutation.mutate(detailPayment._id)}
                  >
                    {verifyOrderMutation.isPending ? 'Verifying...' : 'Verify & Confirm Order'}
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
        )}
      </Modal>
    </div>
  );
}

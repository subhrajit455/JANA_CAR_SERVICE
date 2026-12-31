import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  ChevronRight,
  Download,
  IndianRupee,
  Landmark,
  Smartphone,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import { Pagination } from '@/components/ui/Pagination';
import {
  BottomSheet,
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { usePagination } from '@/hooks/usePagination';
import { API_BASE_URL, api, extractApiError } from '@/services/api';
import type {
  DriverProfile,
  LedgerEntry,
  PayoutRequest,
  Settlement,
  User,
} from '@/types/api.types';
import { formatDate, formatDateTime, formatInr } from '@/utils/format';

interface DriverLedgerResponse {
  entries: LedgerEntry[];
  settlements: Settlement[];
  payoutRequests: PayoutRequest[];
  receivableFromAdminPaise: number;
  payableToAdminPaise: number;
  netDuePaise: number;
}

export function DriverLedgerPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<'trips' | 'payouts' | 'settlements'>('trips');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [method, setMethod] = useState<'upi' | 'bank'>('upi');
  const [amountRupees, setAmountRupees] = useState('');
  const [note, setNote] = useState('');
  const [payoutError, setPayoutError] = useState('');

  const { data: driverData } = useQuery({
    queryKey: ['driver-profile'],
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: { user: User; profile: DriverProfile };
      }>('/drivers/profile');
      return res.data.data;
    },
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['driver-ledger', from, to],
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: DriverLedgerResponse;
      }>('/drivers/ledger', {
        params: { ...(from ? { from } : {}), ...(to ? { to } : {}) },
      });
      return res.data.data;
    },
  });

  const entries = useMemo(() => data?.entries ?? [], [data?.entries]);
  const settlements = data?.settlements ?? [];
  const payoutRequests = useMemo(() => data?.payoutRequests ?? [], [data?.payoutRequests]);
  const receivablePaise = data?.receivableFromAdminPaise ?? 0;
  const payablePaise = data?.payableToAdminPaise ?? 0;
  const netDuePaise = data?.netDuePaise ?? 0;
  const totalEarnedPaise = useMemo(
    () => entries.reduce((sum, e) => sum + e.driverChargePaise + e.extraChargePaise, 0),
    [entries],
  );

  const pendingRequestedPaise = useMemo(
    () =>
      payoutRequests
        .filter((r) => r.status === 'pending')
        .reduce((sum, r) => sum + r.amountPaise, 0),
    [payoutRequests],
  );
  const availableToRequestPaise = Math.max(0, netDuePaise - pendingRequestedPaise);

  const profile = driverData?.profile;
  const hasUpi = Boolean(profile?.upiId);
  const hasBank = Boolean(profile?.bankDetails?.accountNumberMasked);

  const openPayoutSheet = () => {
    setPayoutError('');
    setMethod(hasUpi ? 'upi' : 'bank');
    setAmountRupees(
      availableToRequestPaise > 0 ? (availableToRequestPaise / 100).toFixed(2) : '',
    );
    setNote('');
    setPayoutOpen(true);
  };

  const payoutMutation = useMutation({
    mutationFn: async () => {
      await api.post('/drivers/payout-requests', {
        amountRupees: Number(amountRupees),
        method,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
    },
    onSuccess: () => {
      setPayoutOpen(false);
      setPayoutError('');
      setActiveTab('payouts');
      showToast('Payout request sent to Admin!', 'success');
      void queryClient.invalidateQueries({ queryKey: ['driver-ledger'] });
    },
    onError: (err) => setPayoutError(extractApiError(err)),
  });

  const downloadCsv = () => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    window.open(`${API_BASE_URL}/drivers/ledger/export?${params.toString()}`, '_blank');
  };

  const {
    page: entryPage,
    setPage: setEntryPage,
    pageSize: entryPageSize,
    totalItems: entryTotal,
    totalPages: entryTotalPages,
    paginatedItems: paginatedEntries,
  } = usePagination(entries, 8);

  const {
    page: settlePage,
    setPage: setSettlePage,
    pageSize: settlePageSize,
    totalItems: settleTotal,
    totalPages: settleTotalPages,
    paginatedItems: paginatedSettlements,
  } = usePagination(settlements, 5);

  if (isLoading) return <LoadingSpinner label="Loading wallet & earnings..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;

  const columns: ColumnDef<LedgerEntry>[] = [
    {
      key: 'date',
      header: 'Date',
      render: (e) => <span className="text-xs text-slate-600">{formatDateTime(e.createdAt)}</span>,
    },
    {
      key: 'booking',
      header: 'Trip',
      render: (e) => (
        <span className="font-mono text-xs font-semibold text-[#14213D]">
          {e.bookingId && typeof e.bookingId === 'object' ? e.bookingId.bookingCode : '—'}
        </span>
      ),
    },
    {
      key: 'earning',
      header: 'Your Earning',
      align: 'right',
      render: (e) => (
        <span className="font-semibold tabular-nums text-[#14213D]">
          {formatInr(e.driverChargePaise + e.extraChargePaise)}
        </span>
      ),
    },
    {
      key: 'bucket',
      header: 'Admin Balance',
      align: 'right',
      render: (e) =>
        e.amountDuePaise >= 0 ? (
          <span className="font-semibold tabular-nums text-[#1E7F4F]">
            From Admin +{formatInr(e.amountDuePaise)}
          </span>
        ) : (
          <span className="font-semibold tabular-nums text-[#B3261E]">
            To Admin {formatInr(Math.abs(e.amountDuePaise))}
          </span>
        ),
    },
    {
      key: 'settled',
      header: 'Status',
      render: (e) => <StatusBadge status={e.settled ? 'SETTLED' : 'PAID'} />,
    },
    {
      key: 'details',
      header: '',
      align: 'right',
      render: (e) => {
        const targetId =
          e.bookingId && typeof e.bookingId === 'object'
            ? e.bookingId._id
            : typeof e.bookingId === 'string'
              ? e.bookingId
              : null;
        return targetId ? (
          <Link
            to={`/driver/trips/${targetId}`}
            state={{ returnTo: '/driver/ledger' }}
            className="inline-flex items-center gap-1 rounded-[8px] border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#14213D] hover:bg-slate-50"
          >
            Details
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        ) : null;
      },
    },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-3.5 pb-6">
      {/* Crisp White Wallet Overview Card */}
      <Card className="overflow-hidden rounded-[16px] border-slate-200/90 p-0 shadow-xs">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3.5">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Net Settlement Balance
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <h1
                className={`text-2xl font-bold tabular-nums leading-none ${
                  netDuePaise > 0
                    ? 'text-[#1E7F4F]'
                    : netDuePaise < 0
                      ? 'text-[#B3261E]'
                      : 'text-[#14213D]'
                }`}
              >
                {formatInr(Math.abs(netDuePaise))}
              </h1>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  netDuePaise > 0
                    ? 'bg-[#ECFDF5] text-[#1E7F4F]'
                    : netDuePaise < 0
                      ? 'bg-[#FEF2F2] text-[#B3261E]'
                      : 'bg-slate-100 text-slate-600'
                }`}
              >
                {netDuePaise > 0
                  ? 'Receivable'
                  : netDuePaise < 0
                    ? 'Payable to Admin'
                    : 'All Settled'}
              </span>
            </div>
            {pendingRequestedPaise > 0 && (
              <p className="mt-1 text-[11px] font-medium text-amber-700">
                Pending payout: {formatInr(pendingRequestedPaise)}
              </p>
            )}
          </div>

          {availableToRequestPaise > 0 ? (
            <Button
              size="sm"
              className="min-h-[38px] shrink-0 rounded-full px-3.5 text-xs font-bold shadow-2xs"
              onClick={openPayoutSheet}
            >
              <IndianRupee className="h-3.5 w-3.5" />
              Request Payout
            </Button>
          ) : (
            <div className="shrink-0 text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Trip Earnings
              </p>
              <p className="mt-0.5 text-base font-bold tabular-nums text-[#14213D]">
                {formatInr(totalEarnedPaise)}
              </p>
            </div>
          )}
        </div>

        {/* Two Separate Wallet Buckets */}
        <div className="grid grid-cols-2 gap-2.5 p-3.5">
          <div className="rounded-[12px] border border-[#1E7F4F]/20 bg-[#ECFDF5]/70 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#1E7F4F]">From Admin</span>
              <ArrowDownLeft className="h-3.5 w-3.5 text-[#1E7F4F]" />
            </div>
            <p className="mt-1 text-lg font-bold tabular-nums text-[#1E7F4F]">
              {formatInr(receivablePaise)}
            </p>
            <p className="text-[10px] text-slate-600">Owed to you</p>
          </div>

          <div className="rounded-[12px] border border-[#B3261E]/20 bg-[#FEF2F2]/70 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#B3261E]">To Admin</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#B3261E]" />
            </div>
            <p className="mt-1 text-lg font-bold tabular-nums text-[#B3261E]">
              {formatInr(payablePaise)}
            </p>
            <p className="text-[10px] text-slate-600">Cash/UPI share due</p>
          </div>
        </div>

        <Link
          to="/driver/profile?tab=bank"
          className="flex items-center justify-between border-t border-slate-100 bg-[#F6F7F9]/75 px-4 py-2.5 text-xs font-semibold text-[#14213D] transition hover:bg-slate-100"
        >
          <span className="flex items-center gap-2 truncate">
            <Landmark className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span className="truncate">
              {hasBank
                ? `Bank: ${profile?.bankDetails?.bankName} (${profile?.bankDetails?.accountNumberMasked})`
                : hasUpi
                  ? `UPI: ${profile?.upiId} · Add Bank Account`
                  : 'Add Bank Account & UPI for Payouts'}
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
        </Link>
      </Card>

      {/* Segmented Activity Switcher */}
      <div className="grid grid-cols-3 gap-1.5 rounded-[12px] border border-slate-200 bg-white p-1 shadow-2xs">
        {(
          [
            { key: 'trips', label: `Trips (${entries.length})` },
            { key: 'payouts', label: `Payouts (${payoutRequests.length})` },
            { key: 'settlements', label: `Settled (${settlements.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`min-h-[40px] rounded-[9px] px-2 text-xs font-bold transition ${
              activeTab === tab.key
                ? 'bg-[#F4B400] text-[#14213D] shadow-2xs'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'trips' && (
        <div className="space-y-3">
          {/* Compact 1-Row Toolbar + Collapsible Date Filter */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Trip Ledger ({entries.length})
                </h2>
                {(from || to) && (
                  <button
                    type="button"
                    onClick={() => {
                      setFrom('');
                      setTo('');
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-[#14213D]/10 px-2 py-0.5 text-[10px] font-bold text-[#14213D]"
                  >
                    Filtered <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFiltersOpen((prev) => !prev)}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-[9px] border px-2.5 text-xs font-semibold transition ${
                    filtersOpen || from || to
                      ? 'border-[#14213D] bg-[#14213D] text-white'
                      : 'border-slate-200 bg-white text-[#14213D] shadow-2xs hover:bg-slate-50'
                  }`}
                >
                  <Calendar className="h-3.5 w-3.5" />
                  <span>Dates</span>
                </button>
                <button
                  type="button"
                  onClick={downloadCsv}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[9px] border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#14213D] shadow-2xs transition hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>CSV</span>
                </button>
              </div>
            </div>

            {filtersOpen && (
              <Card className="grid grid-cols-2 gap-2.5 rounded-[12px] border-slate-200/90 p-3 shadow-xs">
                <Input
                  label="From"
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                />
                <Input
                  label="To"
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                />
              </Card>
            )}
          </div>

          {entries.length === 0 ? (
            <EmptyState
              title="No trip ledger entries"
              description="Completed trips and their earning adjustments appear here."
            />
          ) : (
            <>
              <div className="space-y-2.5 md:hidden">
                {paginatedEntries.map((e) => {
                  const bookingObj =
                    e.bookingId && typeof e.bookingId === 'object' ? e.bookingId : null;
                  const targetId =
                    bookingObj?._id ?? (typeof e.bookingId === 'string' ? e.bookingId : null);
                  const code = bookingObj?.bookingCode ?? '—';
                  const tripType = bookingObj?.tripType;
                  const cardBody = (
                    <Card className="space-y-2.5 rounded-[14px] border-slate-200/90 p-3.5 shadow-xs transition hover:border-[#14213D]/35">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-[#14213D]">
                              {code}
                            </span>
                            {tripType && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                                {tripType}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {formatDateTime(e.createdAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge status={e.settled ? 'SETTLED' : 'PAID'} />
                          {targetId && <ChevronRight className="h-4 w-4 text-slate-400" />}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 divide-x divide-slate-200 rounded-[10px] bg-[#F6F7F9] py-2 text-center text-xs">
                        <div className="px-2">
                          <p className="text-[10px] font-semibold uppercase text-slate-500">
                            Your Earning
                          </p>
                          <p className="mt-0.5 text-sm font-bold tabular-nums text-[#14213D]">
                            {formatInr(e.driverChargePaise + e.extraChargePaise)}
                          </p>
                        </div>
                        <div className="px-2">
                          <p className="text-[10px] font-semibold uppercase text-slate-500">
                            {e.amountDuePaise >= 0 ? 'From Admin' : 'Pay to Admin'}
                          </p>
                          <p
                            className={`mt-0.5 text-sm font-bold tabular-nums ${
                              e.amountDuePaise >= 0 ? 'text-[#1E7F4F]' : 'text-[#B3261E]'
                            }`}
                          >
                            {e.amountDuePaise >= 0 ? '+' : ''}
                            {formatInr(Math.abs(e.amountDuePaise))}
                          </p>
                        </div>
                      </div>
                    </Card>
                  );
                  return targetId ? (
                    <Link
                      key={e._id}
                      to={`/driver/trips/${targetId}`}
                      state={{ returnTo: '/driver/ledger' }}
                      className="block"
                    >
                      {cardBody}
                    </Link>
                  ) : (
                    <div key={e._id}>{cardBody}</div>
                  );
                })}
              </div>

              <div className="hidden md:block">
                <DataTable
                  data={paginatedEntries}
                  columns={columns}
                  keyExtractor={(e) => e._id}
                />
              </div>

              <Pagination
                page={entryPage}
                totalPages={entryTotalPages}
                totalItems={entryTotal}
                pageSize={entryPageSize}
                onPageChange={setEntryPage}
              />
            </>
          )}
        </div>
      )}

      {activeTab === 'payouts' && (
        <div className="space-y-2.5">
          {payoutRequests.length === 0 ? (
            <EmptyState
              title="No payout requests yet"
              description={
                availableToRequestPaise > 0
                  ? 'Tap Request Payout above to withdraw your receivable balance to Bank or UPI.'
                  : 'Payout requests appear here when you have receivable balance from Admin.'
              }
            />
          ) : (
            payoutRequests.map((req) => (
              <Card
                key={req._id}
                className="flex flex-wrap items-center justify-between gap-2.5 rounded-[14px] border-slate-200/90 p-3.5 text-xs shadow-xs"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#F6F7F9] text-[#14213D]">
                    {req.method === 'bank' ? (
                      <Landmark className="h-4 w-4" />
                    ) : (
                      <Smartphone className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-bold text-[#14213D]">
                      {req.method.toUpperCase()} · {req.destinationLabel}
                    </p>
                    <p className="text-slate-500">
                      {formatDateTime(req.createdAt)}
                      {req.note ? ` • ${req.note}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  <span className="text-sm font-bold tabular-nums text-[#14213D]">
                    {formatInr(req.amountPaise)}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      req.status === 'processed'
                        ? 'bg-[#1E7F4F]/15 text-[#1E7F4F]'
                        : req.status === 'cancelled'
                          ? 'bg-slate-200 text-slate-600'
                          : 'bg-[#F4B400]/25 text-[#14213D]'
                    }`}
                  >
                    {req.status}
                  </span>
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {activeTab === 'settlements' && (
        <div className="space-y-2.5">
          {settlements.length === 0 ? (
            <EmptyState
              title="No settlements recorded yet"
              description="Completed settlements between you and Jana Admin appear here."
            />
          ) : (
            <>
              {paginatedSettlements.map((s) => (
                <Card
                  key={s._id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border-slate-200/90 p-3.5 text-xs shadow-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-[#14213D]">
                      {s.direction === 'admin_to_driver' ? 'Admin Paid You' : 'You Paid Admin'} •{' '}
                      <span className="uppercase">{s.mode.replace(/_/g, ' ')}</span>
                    </p>
                    <p className="mt-0.5 text-slate-500">
                      Ref: <span className="font-mono">{s.reference}</span> •{' '}
                      {formatDate(s.settledDate)}
                      {s.note ? ` • ${s.note}` : ''}
                    </p>
                  </div>
                  <span className="text-sm font-bold tabular-nums text-[#14213D]">
                    {formatInr(s.amountPaise)}
                  </span>
                </Card>
              ))}
              <Pagination
                page={settlePage}
                totalPages={settleTotalPages}
                totalItems={settleTotal}
                pageSize={settlePageSize}
                onPageChange={setSettlePage}
              />
            </>
          )}
        </div>
      )}

      {/* Request Payout BottomSheet */}
      <BottomSheet
        open={payoutOpen}
        onClose={() => setPayoutOpen(false)}
        title="Request Payout from Admin"
      >
        <div className="space-y-4">
          {payoutError && <ErrorAlert message={payoutError} />}

          <div className="rounded-[12px] bg-[#ECFDF5] p-3.5 text-center">
            <p className="text-xs font-medium text-[#1E7F4F]">Available to Request</p>
            <p className="text-xl font-bold tabular-nums text-[#1E7F4F]">
              {formatInr(availableToRequestPaise)}
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#14213D]">Select Payout Method</p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setMethod('upi')}
                className={`flex min-h-[58px] flex-col items-start justify-center rounded-[12px] border p-3 text-left text-xs transition ${
                  method === 'upi'
                    ? 'border-[#14213D] bg-[#F4B400]/15 font-bold text-[#14213D]'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                <span className="flex items-center gap-1.5 font-bold">
                  <Smartphone className="h-3.5 w-3.5" />
                  UPI Handle
                </span>
                <span className="mt-0.5 w-full truncate text-[11px] font-normal">
                  {hasUpi ? profile?.upiId : 'Not saved'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setMethod('bank')}
                className={`flex min-h-[58px] flex-col items-start justify-center rounded-[12px] border p-3 text-left text-xs transition ${
                  method === 'bank'
                    ? 'border-[#14213D] bg-[#F4B400]/15 font-bold text-[#14213D]'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                <span className="flex items-center gap-1.5 font-bold">
                  <Landmark className="h-3.5 w-3.5" />
                  Bank Transfer
                </span>
                <span className="mt-0.5 w-full truncate text-[11px] font-normal">
                  {hasBank
                    ? `${profile?.bankDetails?.bankName} (${profile?.bankDetails?.accountNumberMasked})`
                    : 'Not saved'}
                </span>
              </button>
            </div>
            {((method === 'upi' && !hasUpi) || (method === 'bank' && !hasBank)) && (
              <p className="text-xs text-[#B3261E]">
                Please save your {method === 'upi' ? 'UPI ID' : 'Bank Account'} in{' '}
                <Link to="/driver/profile?tab=bank" className="font-bold underline">
                  Profile → Bank &amp; UPI
                </Link>{' '}
                first.
              </p>
            )}
          </div>

          <Input
            label="Amount (₹)"
            type="number"
            min={1}
            max={Math.floor(availableToRequestPaise / 100) || 1}
            value={amountRupees}
            onChange={(e) => setAmountRupees(e.target.value)}
          />

          <Input
            label="Note (Optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Weekly settlement request"
          />

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPayoutOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={
                payoutMutation.isPending ||
                !amountRupees ||
                Number(amountRupees) <= 0 ||
                (method === 'upi' && !hasUpi) ||
                (method === 'bank' && !hasBank)
              }
              onClick={() => payoutMutation.mutate()}
            >
              {payoutMutation.isPending ? 'Sending...' : 'Submit Request'}
            </Button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}

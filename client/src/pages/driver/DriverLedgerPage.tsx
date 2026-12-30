import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import { Pagination } from '@/components/ui/Pagination';
import {
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
  PageHeader,
  StatusBadge,
} from '@/components/ui/Primitives';
import { usePagination } from '@/hooks/usePagination';
import { API_BASE_URL, api, extractApiError } from '@/services/api';
import type { LedgerEntry, Settlement } from '@/types/api.types';
import { formatDate, formatDateTime, formatInr } from '@/utils/format';

export function DriverLedgerPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['driver-ledger', from, to],
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: { entries: LedgerEntry[]; settlements: Settlement[]; netDuePaise: number };
      }>('/drivers/ledger', {
        params: { ...(from ? { from } : {}), ...(to ? { to } : {}) },
      });
      return res.data.data;
    },
  });

  const downloadCsv = () => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    window.open(`${API_BASE_URL}/drivers/ledger/export?${params.toString()}`, '_blank');
  };

  const entries = data?.entries ?? [];
  const settlements = data?.settlements ?? [];
  const netDue = data?.netDuePaise ?? 0;

  const {
    page: settlePage,
    setPage: setSettlePage,
    pageSize: settlePageSize,
    totalItems: settleTotal,
    totalPages: settleTotalPages,
    paginatedItems: paginatedSettlements,
  } = usePagination(settlements, 5);

  if (isLoading) return <LoadingSpinner label="Loading ledger..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;

  const columns: ColumnDef<LedgerEntry>[] = [
    {
      key: 'date',
      header: 'Date',
      render: (e) => <span className="text-xs text-slate-600">{formatDateTime(e.createdAt)}</span>,
    },
    {
      key: 'booking',
      header: 'Booking',
      render: (e) => (
        <span className="font-mono text-xs font-semibold">
          {e.bookingId && typeof e.bookingId === 'object' ? e.bookingId.bookingCode : '—'}
        </span>
      ),
    },
    {
      key: 'charge',
      header: 'Driver Charge',
      align: 'right',
      render: (e) => (
        <span className="tabular-nums">{formatInr(e.driverChargePaise + e.extraChargePaise)}</span>
      ),
    },
    {
      key: 'advance',
      header: 'Advance',
      align: 'right',
      render: (e) => <span className="tabular-nums">{formatInr(e.advancePaise)}</span>,
    },
    {
      key: 'markup',
      header: 'Markup',
      align: 'right',
      render: (e) => <span className="tabular-nums">{formatInr(e.markupPaise)}</span>,
    },
    {
      key: 'due',
      header: 'Amount Due',
      align: 'right',
      render: (e) => (
        <span
          className={`font-semibold tabular-nums ${
            e.amountDuePaise >= 0 ? 'text-[#1E7F4F]' : 'text-[#B3261E]'
          }`}
        >
          {e.amountDuePaise >= 0 ? '+' : ''}
          {formatInr(e.amountDuePaise)}
        </span>
      ),
    },
    {
      key: 'settled',
      header: 'Status',
      render: (e) => <StatusBadge status={e.settled ? 'SETTLED' : 'PAID'} />,
    },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        title="Earnings & Settlements"
        subtitle="Positive net due means Jana Admin owes you; negative means you owe Jana Admin."
        action={
          <Card
            className={`rounded-[12px] px-5 py-3 shadow-xs ${
              netDue >= 0
                ? 'border-[#1E7F4F]/30 bg-[#1E7F4F]/5'
                : 'border-[#B3261E]/30 bg-[#B3261E]/5'
            }`}
          >
            <p className="text-xs font-semibold text-slate-600">
              {netDue >= 0 ? 'Admin Owes You' : 'You Owe Admin'}
            </p>
            <p
              className={`text-xl font-bold tabular-nums ${
                netDue >= 0 ? 'text-[#1E7F4F]' : 'text-[#B3261E]'
              }`}
            >
              {formatInr(Math.abs(netDue))}
            </p>
          </Card>
        }
      />

      <Card className="flex flex-wrap items-end justify-between gap-3 rounded-[12px] border-slate-200/90 p-4 shadow-xs">
        <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto">
          <Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <Button variant="outline" className="w-full sm:w-auto" onClick={downloadCsv}>
          <Download className="h-4 w-4" />
          Download CSV
        </Button>
      </Card>

      {entries.length === 0 ? (
        <EmptyState
          title="No ledger entries"
          description="Paid trips and settlements will appear here."
        />
      ) : (
        <>
          {/* Mobile-friendly ledger cards */}
          <div className="space-y-2.5 md:hidden">
            {entries.map((e) => (
              <Card
                key={e._id}
                className="space-y-2.5 rounded-[12px] border-slate-200/90 p-3.5 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-bold text-[#14213D]">
                      {e.bookingId && typeof e.bookingId === 'object'
                        ? e.bookingId.bookingCode
                        : '—'}
                    </span>
                    <p className="text-[11px] text-slate-500">{formatDateTime(e.createdAt)}</p>
                  </div>
                  <StatusBadge status={e.settled ? 'SETTLED' : 'PAID'} />
                </div>
                <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-[8px] bg-[#F6F7F9] py-2 text-center text-xs">
                  <div>
                    <p className="text-[10px] uppercase text-slate-500">Charge</p>
                    <p className="font-semibold tabular-nums text-[#14213D]">
                      {formatInr(e.driverChargePaise + e.extraChargePaise)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-slate-500">Advance</p>
                    <p className="font-semibold tabular-nums text-[#14213D]">
                      {formatInr(e.advancePaise)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-slate-500">Amount Due</p>
                    <p
                      className={`font-bold tabular-nums ${
                        e.amountDuePaise >= 0 ? 'text-[#1E7F4F]' : 'text-[#B3261E]'
                      }`}
                    >
                      {e.amountDuePaise >= 0 ? '+' : ''}
                      {formatInr(e.amountDuePaise)}
                    </p>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          <div className="hidden md:block">
            <DataTable data={entries} columns={columns} keyExtractor={(e) => e._id} />
          </div>
        </>
      )}

      {settlements.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-lg font-bold text-[#14213D]">Settlement History</h2>
          <div className="space-y-2">
            {paginatedSettlements.map((s) => (
              <Card
                key={s._id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border-slate-200/90 p-3.5 text-xs shadow-xs"
              >
                <div>
                  <p className="font-semibold text-[#14213D]">
                    {s.direction === 'admin_to_driver' ? 'Admin Paid Driver' : 'Driver Paid Admin'} •{' '}
                    <span className="uppercase">{s.mode.replace(/_/g, ' ')}</span>
                  </p>
                  <p className="text-slate-500">
                    Ref: <span className="font-mono">{s.reference}</span> • {formatDate(s.settledDate)}
                    {s.note ? ` • ${s.note}` : ''}
                  </p>
                </div>
                <span className="text-sm font-bold tabular-nums text-[#14213D]">
                  {formatInr(s.amountPaise)}
                </span>
              </Card>
            ))}
          </div>
          <Pagination
            page={settlePage}
            totalPages={settleTotalPages}
            totalItems={settleTotal}
            pageSize={settlePageSize}
            onPageChange={setSettlePage}
          />
        </div>
      )}
    </div>
  );
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import {
  Avatar,
  Button,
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
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { DriverProfile, LedgerEntry, Settlement, User } from '@/types/api.types';
import { formatDate, formatDateTime, formatInr } from '@/utils/format';

interface AdminDriverRow extends DriverProfile {
  user: User;
  driverId: string;
  netDuePaise: number;
}

export function AdminSettlementsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [selectedDriver, setSelectedDriver] = useState<AdminDriverRow | null>(null);
  const [detailSettlement, setDetailSettlement] = useState<Settlement | null>(null);
  const [direction, setDirection] = useState<'admin_to_driver' | 'driver_to_admin'>('admin_to_driver');
  const [amountRupees, setAmountRupees] = useState('');
  const [mode, setMode] = useState<'upi' | 'bank_transfer' | 'cash' | 'adjustment'>('upi');
  const [reference, setReference] = useState('');
  const [settledDate, setSettledDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  const { data: drivers = [], isLoading: loadingDrivers } = useQuery({
    queryKey: ['admin-drivers', 'all'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: AdminDriverRow[] }>('/admin/drivers');
      return res.data.data;
    },
  });

  const { data: settlements = [], isLoading: loadingSettlements } = useQuery({
    queryKey: ['admin-settlements'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Settlement[] }>('/admin/settlements');
      return res.data.data;
    },
  });

  const { data: driverLedger } = useQuery({
    queryKey: ['admin-driver-ledger', selectedDriver?.driverId],
    enabled: Boolean(selectedDriver),
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: { entries: LedgerEntry[]; netDuePaise: number };
      }>(`/admin/drivers/${selectedDriver!.driverId}/ledger`);
      return res.data.data;
    },
  });

  const settleMutation = useMutation({
    mutationFn: async () => {
      if (!selectedDriver) return;
      await api.post('/admin/settlements', {
        driverId: selectedDriver.driverId,
        direction,
        amountRupees: Number(amountRupees),
        mode,
        reference,
        settledDate: new Date(settledDate).toISOString(),
        note: note || undefined,
      });
    },
    onSuccess: () => {
      setSelectedDriver(null);
      setReference('');
      setNote('');
      setErr('');
      showToast('Settlement recorded!', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-drivers'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-settlements'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const openDriverSettle = (d: AdminDriverRow) => {
    setSelectedDriver(d);
    setDirection(d.netDuePaise >= 0 ? 'admin_to_driver' : 'driver_to_admin');
    setAmountRupees(String(Math.abs(d.netDuePaise / 100) || 0));
    setReference(`SETTLE-${Date.now().toString().slice(-6)}`);
    setErr('');
  };

  if (loadingDrivers || loadingSettlements) {
    return <LoadingSpinner label="Loading ledger & settlements..." />;
  }

  const driverColumns: ColumnDef<AdminDriverRow>[] = [
    {
      key: 'driver',
      header: 'Driver',
      render: (d) => (
        <Link to={`/admin/drivers/${d.driverId}`} className="flex items-center gap-2.5 group">
          <Avatar name={d.user?.name} src={getPrivateUploadUrl(d.photoPath)} size="sm" />
          <div>
            <p className="font-semibold text-[#14213D] group-hover:underline">{d.user?.name}</p>
            <p className="text-xs text-slate-500">{d.upiId}</p>
          </div>
        </Link>
      ),
    },
    {
      key: 'direction',
      header: 'Direction',
      render: (d) =>
        d.netDuePaise === 0 ? (
          <span className="text-xs text-slate-500">All Settled</span>
        ) : d.netDuePaise > 0 ? (
          <span className="text-xs font-semibold text-[#1E7F4F]">Admin pays Driver</span>
        ) : (
          <span className="text-xs font-semibold text-[#B3261E]">Driver pays Admin</span>
        ),
    },
    {
      key: 'due',
      header: 'Amount Due',
      align: 'right',
      render: (d) => (
        <span
          className={`font-bold tabular-nums ${
            d.netDuePaise > 0
              ? 'text-[#1E7F4F]'
              : d.netDuePaise < 0
                ? 'text-[#B3261E]'
                : 'text-slate-500'
          }`}
        >
          {formatInr(Math.abs(d.netDuePaise))}
        </span>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      render: (d) => (
        <div className="flex justify-end gap-2">
          <Link to={`/admin/drivers/${d.driverId}`}>
            <Button size="sm" variant="outline">
              Details
            </Button>
          </Link>
          <Button
            size="sm"
            variant={d.netDuePaise !== 0 ? 'primary' : 'outline'}
            onClick={() => openDriverSettle(d)}
          >
            {d.netDuePaise !== 0 ? 'Settle Now' : 'View Ledger'}
          </Button>
        </div>
      ),
    },
  ];

  const settlementColumns: ColumnDef<Settlement>[] = [
    {
      key: 'date',
      header: 'Date',
      render: (s) => <span className="text-xs text-slate-600">{formatDate(s.settledDate)}</span>,
    },
    {
      key: 'driver',
      header: 'Driver',
      render: (s) => {
        const drv = typeof s.driverId === 'object' ? s.driverId : null;
        return <span className="font-semibold text-[#14213D]">{drv?.name ?? 'Driver'}</span>;
      },
    },
    {
      key: 'direction',
      header: 'Direction',
      render: (s) => (
        <span className="text-xs font-medium">
          {s.direction === 'admin_to_driver' ? 'Admin → Driver' : 'Driver → Admin'}
        </span>
      ),
    },
    {
      key: 'mode',
      header: 'Mode / Ref',
      render: (s) => (
        <span className="text-xs uppercase text-slate-600">
          {s.mode.replace(/_/g, ' ')} • <span className="font-mono">{s.reference}</span>
        </span>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (s) => <span className="font-bold tabular-nums">{formatInr(s.amountPaise)}</span>,
    },
    {
      key: 'action',
      header: 'Details',
      align: 'right',
      render: (s) => (
        <Button size="sm" variant="outline" onClick={() => setDetailSettlement(s)}>
          Details
        </Button>
      ),
    },
  ];

  const detailDrv =
    detailSettlement && typeof detailSettlement.driverId === 'object'
      ? detailSettlement.driverId
      : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ledger & Settlements"
        subtitle="Track net amount due per driver (advance - markup) and record bidirectional settlements."
      />

      <DataTable data={drivers} columns={driverColumns} keyExtractor={(d) => d._id} />

      <div className="space-y-3">
        <h2 className="text-lg font-bold text-[#14213D]">Settlement History</h2>
        {settlements.length === 0 ? (
          <EmptyState title="No settlements recorded" description="Recorded payouts and collections appear here." />
        ) : (
          <DataTable data={settlements} columns={settlementColumns} keyExtractor={(s) => s._id} />
        )}
      </div>

      {/* Driver Ledger & Settle Modal */}
      <Modal
        open={Boolean(selectedDriver)}
        onClose={() => setSelectedDriver(null)}
        title={`Ledger & Settle — ${selectedDriver?.user?.name ?? ''}`}
      >
        {selectedDriver && (
          <div className="space-y-4">
            {err && <ErrorAlert message={err} />}
            <div className="rounded-[8px] bg-[#F6F7F9] p-3 text-sm font-bold tabular-nums text-[#14213D]">
              Net Due: {formatInr(driverLedger?.netDuePaise ?? selectedDriver.netDuePaise)}{' '}
              <span className="text-xs font-normal text-slate-600">
                ({(driverLedger?.netDuePaise ?? 0) >= 0 ? 'Admin pays Driver' : 'Driver pays Admin'})
              </span>
            </div>

            {(driverLedger?.netDuePaise ?? 0) !== 0 && (
              <div className="space-y-3 rounded-[8px] border border-slate-200 p-3">
                <div className="grid grid-cols-2 gap-2">
                  <Select
                    label="Direction"
                    value={direction}
                    onChange={(e) => setDirection(e.target.value as 'admin_to_driver' | 'driver_to_admin')}
                  >
                    <option value="admin_to_driver">Admin → Driver</option>
                    <option value="driver_to_admin">Driver → Admin</option>
                  </Select>
                  <Input
                    label="Amount (₹)"
                    type="number"
                    value={amountRupees}
                    onChange={(e) => setAmountRupees(e.target.value)}
                  />
                  <Select
                    label="Mode"
                    value={mode}
                    onChange={(e) =>
                      setMode(e.target.value as 'upi' | 'bank_transfer' | 'cash' | 'adjustment')
                    }
                  >
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="cash">Cash</option>
                    <option value="adjustment">Adjustment</option>
                  </Select>
                  <Input
                    label="Date"
                    type="date"
                    value={settledDate}
                    onChange={(e) => setSettledDate(e.target.value)}
                  />
                </div>
                <Input
                  label="Reference"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
                <Input
                  label="Note (optional)"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <Button
                  className="w-full"
                  disabled={!amountRupees || !reference || settleMutation.isPending}
                  onClick={() => settleMutation.mutate()}
                >
                  {settleMutation.isPending ? 'Recording...' : 'Record Settlement'}
                </Button>
              </div>
            )}

            <div className="max-h-52 divide-y divide-slate-100 overflow-y-auto border-t pt-2 text-xs">
              {(driverLedger?.entries ?? []).map((e) => (
                <div key={e._id} className="flex items-center justify-between py-2">
                  <div>
                    <p className="font-medium text-[#14213D]">{e.description}</p>
                    <p className="text-slate-400">{formatDateTime(e.createdAt)}</p>
                  </div>
                  <div className="text-right">
                    <p
                      className={`font-bold tabular-nums ${
                        e.amountDuePaise >= 0 ? 'text-[#1E7F4F]' : 'text-[#B3261E]'
                      }`}
                    >
                      {e.amountDuePaise >= 0 ? '+' : ''}
                      {formatInr(e.amountDuePaise)}
                    </p>
                    <StatusBadge status={e.settled ? 'SETTLED' : 'PAID'} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Settlement Details Modal */}
      <Modal
        open={Boolean(detailSettlement)}
        onClose={() => setDetailSettlement(null)}
        title={`Settlement Details — ${detailSettlement?.reference ?? ''}`}
      >
        {detailSettlement && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between rounded-[8px] bg-[#F6F7F9] p-3">
              <div>
                <p className="text-[11px] uppercase text-slate-500">
                  {detailSettlement.direction === 'admin_to_driver'
                    ? 'Admin → Driver'
                    : 'Driver → Admin'}{' '}
                  • {detailSettlement.mode.replace(/_/g, ' ')}
                </p>
                <p className="text-xl font-bold tabular-nums text-[#14213D]">
                  {formatInr(detailSettlement.amountPaise)}
                </p>
              </div>
              <StatusBadge status="SETTLED" />
            </div>

            <dl className="grid grid-cols-2 gap-3">
              <div className="rounded-[8px] border border-slate-200 p-2.5">
                <dt className="text-[11px] text-slate-500">Driver</dt>
                <dd className="font-semibold text-[#14213D]">
                  {detailDrv ? (
                    <Link
                      to={`/admin/drivers/${detailDrv._id}`}
                      className="underline"
                      onClick={() => setDetailSettlement(null)}
                    >
                      {detailDrv.name}
                    </Link>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div className="rounded-[8px] border border-slate-200 p-2.5">
                <dt className="text-[11px] text-slate-500">Reference</dt>
                <dd className="font-mono font-semibold text-[#14213D]">
                  {detailSettlement.reference}
                </dd>
              </div>
              <div className="rounded-[8px] border border-slate-200 p-2.5">
                <dt className="text-[11px] text-slate-500">Settled Date</dt>
                <dd className="font-semibold text-[#14213D]">
                  {formatDate(detailSettlement.settledDate)}
                </dd>
              </div>
              <div className="rounded-[8px] border border-slate-200 p-2.5">
                <dt className="text-[11px] text-slate-500">Recorded By</dt>
                <dd className="font-semibold text-[#14213D]">
                  {detailSettlement.createdBy?.name ?? 'Admin'}
                </dd>
              </div>
            </dl>

            {detailSettlement.note && (
              <div className="rounded-[8px] bg-[#F6F7F9] p-3">
                <p className="font-semibold text-[#14213D]">Note</p>
                <p className="mt-0.5 text-slate-600">{detailSettlement.note}</p>
              </div>
            )}

            {detailSettlement.ledgerIds && detailSettlement.ledgerIds.length > 0 && (
              <div className="space-y-2">
                <p className="font-semibold text-[#14213D]">
                  Settled Bookings ({detailSettlement.ledgerIds.length})
                </p>
                <div className="max-h-44 divide-y divide-slate-100 overflow-y-auto rounded-[8px] border border-slate-200 px-3">
                  {detailSettlement.ledgerIds.map((l) => {
                    const bCode =
                      l.bookingId && typeof l.bookingId === 'object'
                        ? l.bookingId.bookingCode
                        : '—';
                    return (
                      <div key={l._id} className="flex justify-between py-2">
                        <div>
                          <p className="font-mono font-bold text-[#14213D]">{bCode}</p>
                          <p className="text-[11px] text-slate-500">{l.description}</p>
                        </div>
                        <span className="font-semibold tabular-nums">
                          {l.amountDuePaise >= 0 ? '+' : ''}
                          {formatInr(l.amountDuePaise)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex justify-end border-t border-slate-100 pt-3">
              <Button size="sm" variant="outline" onClick={() => setDetailSettlement(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

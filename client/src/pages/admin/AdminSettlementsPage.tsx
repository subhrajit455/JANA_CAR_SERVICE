import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Landmark, Wallet } from 'lucide-react';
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
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type {
  AdminPayoutRequest,
  DriverProfile,
  LedgerEntry,
  Settlement,
  User,
} from '@/types/api.types';
import { formatDate, formatDateTime, formatInr } from '@/utils/format';

interface AdminDriverRow extends DriverProfile {
  user: User;
  driverId: string;
  netDuePaise: number;
  receivableFromAdminPaise?: number;
  payableToAdminPaise?: number;
}

type SettlementsTab = 'drivers' | 'payouts' | 'history';

export function AdminSettlementsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramTab = searchParams.get('tab');
  const activeTab: SettlementsTab =
    paramTab === 'payouts' || paramTab === 'history' ? paramTab : 'drivers';

  const setActiveTab = (t: SettlementsTab) => {
    setErr('');
    if (t === 'drivers') setSearchParams({}, { replace: true });
    else setSearchParams({ tab: t }, { replace: true });
  };

  const [driverFilter, setDriverFilter] = useState<'all' | 'unsettled' | 'admin_to_driver' | 'driver_to_admin'>('unsettled');
  const [driverSearch, setDriverSearch] = useState('');
  const [payoutStatusFilter, setPayoutStatusFilter] = useState<'all' | 'pending' | 'processed' | 'cancelled'>('pending');

  const [selectedDriver, setSelectedDriver] = useState<AdminDriverRow | null>(null);
  const [detailSettlement, setDetailSettlement] = useState<Settlement | null>(null);
  const [direction, setDirection] = useState<'admin_to_driver' | 'driver_to_admin'>('admin_to_driver');
  const [amountRupees, setAmountRupees] = useState('');
  const [mode, setMode] = useState<'upi' | 'bank_transfer' | 'cash' | 'adjustment'>('upi');
  const [reference, setReference] = useState('');
  const [settledDate, setSettledDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');

  const [processTarget, setProcessTarget] = useState<AdminPayoutRequest | null>(null);
  const [processMode, setProcessMode] = useState<'upi' | 'bank_transfer' | 'cash' | 'adjustment'>('upi');
  const [processAmount, setProcessAmount] = useState('');
  const [processRef, setProcessRef] = useState('');
  const [processDate, setProcessDate] = useState(new Date().toISOString().slice(0, 10));
  const [processNote, setProcessNote] = useState('');

  const [rejectTarget, setRejectTarget] = useState<AdminPayoutRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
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

  const { data: payoutRequests = [], isLoading: loadingPayouts } = useQuery({
    queryKey: ['admin-payout-requests', 'all'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: AdminPayoutRequest[] }>(
        '/admin/payout-requests',
      );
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

  const invalidateAllSettlementQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-drivers'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-settlements'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-payout-requests'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
  };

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
      invalidateAllSettlementQueries();
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const processPayoutMutation = useMutation({
    mutationFn: async () => {
      if (!processTarget) return;
      await api.post(`/admin/payout-requests/${processTarget._id}/process`, {
        mode: processMode,
        amountRupees: Number(processAmount),
        reference: processRef,
        settledDate: new Date(processDate).toISOString(),
        note: processNote || undefined,
      });
    },
    onSuccess: () => {
      setProcessTarget(null);
      setProcessRef('');
      setProcessNote('');
      setErr('');
      showToast('Payout request settled and driver notified.', 'success');
      invalidateAllSettlementQueries();
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const rejectPayoutMutation = useMutation({
    mutationFn: async () => {
      if (!rejectTarget) return;
      await api.post(`/admin/payout-requests/${rejectTarget._id}/reject`, {
        reason: rejectReason,
      });
    },
    onSuccess: () => {
      setRejectTarget(null);
      setRejectReason('');
      setErr('');
      showToast('Payout request declined.', 'info');
      invalidateAllSettlementQueries();
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const openDriverSettle = (d: AdminDriverRow) => {
    setSelectedDriver(d);
    setDirection(d.netDuePaise >= 0 ? 'admin_to_driver' : 'driver_to_admin');
    setAmountRupees(String(Math.abs(d.netDuePaise / 100) || 0));
    setMode(d.netDuePaise >= 0 && d.bankDetails?.accountNumberMasked ? 'bank_transfer' : 'upi');
    setReference(`SETTLE-${Date.now().toString().slice(-6)}`);
    setErr('');
  };

  const openProcessPayout = (req: AdminPayoutRequest) => {
    setProcessTarget(req);
    setProcessMode(req.method === 'bank' ? 'bank_transfer' : 'upi');
    const due = req.currentNetDuePaise > 0 ? req.currentNetDuePaise : req.amountPaise;
    setProcessAmount(String((due / 100).toFixed(2)));
    setProcessRef(`PAY-${Date.now().toString().slice(-6)}`);
    setProcessNote(`Payout request (${req.destinationLabel})`);
    setErr('');
  };

  if (loadingDrivers || loadingSettlements || loadingPayouts) {
    return <LoadingSpinner label="Loading ledger, payout requests & settlements..." />;
  }

  const adminOwesTotalPaise = drivers.reduce(
    (sum, d) => sum + (d.netDuePaise > 0 ? d.netDuePaise : 0),
    0,
  );
  const driversOweTotalPaise = drivers.reduce(
    (sum, d) => sum + (d.netDuePaise < 0 ? Math.abs(d.netDuePaise) : 0),
    0,
  );
  const pendingPayoutCount = payoutRequests.filter((r) => r.status === 'pending').length;

  const q = driverSearch.trim().toLowerCase();
  const filteredDrivers = drivers.filter((d) => {
    const matchesBucket =
      driverFilter === 'all' ||
      (driverFilter === 'unsettled' && d.netDuePaise !== 0) ||
      (driverFilter === 'admin_to_driver' && d.netDuePaise > 0) ||
      (driverFilter === 'driver_to_admin' && d.netDuePaise < 0);
    const matchesQuery =
      !q ||
      d.user?.name.toLowerCase().includes(q) ||
      d.user?.phone.includes(q) ||
      d.upiId.toLowerCase().includes(q);
    return matchesBucket && matchesQuery;
  });

  const filteredPayouts = payoutRequests.filter(
    (r) => payoutStatusFilter === 'all' || r.status === payoutStatusFilter,
  );

  const driverColumns: ColumnDef<AdminDriverRow>[] = [
    {
      key: 'driver',
      header: 'Driver',
      render: (d) => (
        <Link to={`/admin/drivers/${d.driverId}`} className="flex items-center gap-2.5 group">
          <Avatar name={d.user?.name} src={getPrivateUploadUrl(d.photoPath)} size="sm" />
          <div>
            <p className="font-semibold text-[#14213D] group-hover:underline">{d.user?.name}</p>
            <p className="text-xs text-slate-500">
              {d.upiId}
              {d.bankDetails?.accountNumberMasked ? ` • ${d.bankDetails.accountNumberMasked}` : ''}
            </p>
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
          <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-xs font-semibold text-[#1E7F4F]">
            Admin pays Driver
          </span>
        ) : (
          <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-[#B3261E]">
            Driver pays Admin
          </span>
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
              Profile
            </Button>
          </Link>
          <Button
            size="sm"
            variant={d.netDuePaise !== 0 ? 'primary' : 'outline'}
            onClick={() => openDriverSettle(d)}
          >
            {d.netDuePaise !== 0 ? 'Settle Now' : 'Ledger'}
          </Button>
        </div>
      ),
    },
  ];

  const payoutColumns: ColumnDef<AdminPayoutRequest>[] = [
    {
      key: 'driver',
      header: 'Driver',
      render: (r) => (
        <Link to={`/admin/drivers/${r.driverProfileId}`} className="flex items-center gap-2.5 group">
          <Avatar name={r.driverUser?.name} src={getPrivateUploadUrl(r.photoPath)} size="sm" />
          <div>
            <p className="font-semibold text-[#14213D] group-hover:underline">
              {r.driverUser?.name ?? 'Driver'}
            </p>
            <p className="text-xs text-slate-500">{r.driverUser?.phone ?? ''}</p>
          </div>
        </Link>
      ),
    },
    {
      key: 'destination',
      header: 'Destination',
      render: (r) => (
        <div className="text-xs">
          <p className="font-bold uppercase text-[#14213D]">{r.method}</p>
          <p className="font-mono text-slate-600">{r.destinationLabel}</p>
        </div>
      ),
    },
    {
      key: 'requested',
      header: 'Requested / Live Due',
      align: 'right',
      render: (r) => (
        <div className="text-xs tabular-nums">
          <p className="font-bold text-[#14213D]">{formatInr(r.amountPaise)}</p>
          <p className="text-[11px] text-slate-500">Live: {formatInr(r.currentNetDuePaise)}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <StatusBadge
          status={
            r.status === 'processed' ? 'SETTLED' : r.status === 'cancelled' ? 'CANCELLED' : 'PENDING_PAYMENT'
          }
        />
      ),
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      render: (r) =>
        r.status === 'pending' ? (
          <div className="flex justify-end gap-2">
            <Button size="sm" onClick={() => openProcessPayout(r)}>
              Process &amp; Settle
            </Button>
            <Button size="sm" variant="danger" onClick={() => { setRejectTarget(r); setRejectReason(''); setErr(''); }}>
              Reject
            </Button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">{formatDateTime(r.createdAt)}</span>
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
    <div className="space-y-5">
      <PageHeader
        title="Ledger, Payouts & Settlements"
        subtitle="Manage driver settlement dues, process UPI/bank payout requests, and audit completed transfers."
      />

      {/* Summary KPIs */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="rounded-[14px] border-slate-200/90 p-4">
          <p className="text-xs font-medium text-slate-500">Payable to Drivers (Admin → Driver)</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-[#1E7F4F]">
            {formatInr(adminOwesTotalPaise)}
          </p>
        </Card>
        <Card className="rounded-[14px] border-slate-200/90 p-4">
          <p className="text-xs font-medium text-slate-500">Receivable from Drivers (Driver → Admin)</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-[#B3261E]">
            {formatInr(driversOweTotalPaise)}
          </p>
        </Card>
        <Card className="rounded-[14px] border-slate-200/90 p-4">
          <p className="text-xs font-medium text-slate-500">Pending Payout Requests</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-amber-700">
            {pendingPayoutCount}
          </p>
        </Card>
      </div>

      {/* Tab Navigation */}
      <div className="flex gap-1 overflow-x-auto rounded-[12px] border border-slate-200 bg-white p-1">
        <button
          type="button"
          onClick={() => setActiveTab('drivers')}
          className={`inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-[8px] px-4 py-1.5 text-xs font-bold transition sm:text-sm ${
            activeTab === 'drivers' ? 'bg-[#14213D] text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Wallet className="h-4 w-4" />
          Driver Balances
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('payouts')}
          className={`inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-[8px] px-4 py-1.5 text-xs font-bold transition sm:text-sm ${
            activeTab === 'payouts' ? 'bg-[#14213D] text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Landmark className="h-4 w-4" />
          Payout Requests
          {pendingPayoutCount > 0 && (
            <span className="rounded-full bg-[#F4B400] px-2 py-0.5 text-[10px] font-extrabold text-[#14213D]">
              {pendingPayoutCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-[8px] px-4 py-1.5 text-xs font-bold transition sm:text-sm ${
            activeTab === 'history' ? 'bg-[#14213D] text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Settlement History ({settlements.length})
        </button>
      </div>

      {/* Tab 1: Driver Balances */}
      {activeTab === 'drivers' && (
        <div className="space-y-4">
          <Card className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border-slate-200/90 p-3.5">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { key: 'unsettled', label: 'Needs Settlement' },
                  { key: 'admin_to_driver', label: 'Admin → Driver' },
                  { key: 'driver_to_admin', label: 'Driver → Admin' },
                  { key: 'all', label: 'All Drivers' },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setDriverFilter(f.key)}
                  className={`min-h-[36px] rounded-[8px] px-3 py-1 text-xs font-semibold transition ${
                    driverFilter === f.key
                      ? 'bg-[#14213D] text-white'
                      : 'bg-[#F6F7F9] text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <Input
              placeholder="Search name, phone, UPI..."
              value={driverSearch}
              onChange={(e) => setDriverSearch(e.target.value)}
              className="w-full sm:w-64"
            />
          </Card>

          {filteredDrivers.length === 0 ? (
            <EmptyState
              title="No matching driver balances"
              description="Switch filters or search to view settled drivers."
            />
          ) : (
            <DataTable
              data={filteredDrivers}
              columns={driverColumns}
              keyExtractor={(d) => d._id}
              mobileCardRender={(d) => (
                <div className="space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <Link to={`/admin/drivers/${d.driverId}`} className="flex items-center gap-2.5">
                      <Avatar name={d.user?.name} src={getPrivateUploadUrl(d.photoPath)} size="sm" />
                      <div>
                        <p className="font-bold text-[#14213D]">{d.user?.name}</p>
                        <p className="font-mono text-[11px] text-slate-500">{d.upiId}</p>
                      </div>
                    </Link>
                    <span
                      className={`text-sm font-extrabold tabular-nums ${
                        d.netDuePaise > 0
                          ? 'text-[#1E7F4F]'
                          : d.netDuePaise < 0
                            ? 'text-[#B3261E]'
                            : 'text-slate-500'
                      }`}
                    >
                      {formatInr(Math.abs(d.netDuePaise))}
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded-[10px] bg-[#F6F7F9] px-3 py-2">
                    <span className="font-semibold text-slate-600">
                      {d.netDuePaise === 0
                        ? 'All Settled'
                        : d.netDuePaise > 0
                          ? 'Admin pays Driver'
                          : 'Driver pays Admin'}
                    </span>
                    {d.bankDetails?.accountNumberMasked && (
                      <span className="font-mono text-[11px] text-slate-500">
                        {d.bankDetails.bankName} ({d.bankDetails.accountNumberMasked})
                      </span>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <Link to={`/admin/drivers/${d.driverId}`} className="flex-1">
                      <Button size="sm" variant="outline" className="w-full">
                        Profile
                      </Button>
                    </Link>
                    <Button
                      size="sm"
                      className="flex-1"
                      variant={d.netDuePaise !== 0 ? 'primary' : 'outline'}
                      onClick={() => openDriverSettle(d)}
                    >
                      {d.netDuePaise !== 0 ? 'Settle Now' : 'View Ledger'}
                    </Button>
                  </div>
                </div>
              )}
            />
          )}
        </div>
      )}

      {/* Tab 2: Payout Requests */}
      {activeTab === 'payouts' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {(['pending', 'processed', 'cancelled', 'all'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setPayoutStatusFilter(s)}
                className={`min-h-[36px] rounded-[8px] px-3 py-1 text-xs font-semibold capitalize transition ${
                  payoutStatusFilter === s
                    ? 'bg-[#14213D] text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          {filteredPayouts.length === 0 ? (
            <EmptyState
              title="No payout requests"
              description="Driver UPI and bank withdrawal requests appear here."
            />
          ) : (
            <DataTable
              data={filteredPayouts}
              columns={payoutColumns}
              keyExtractor={(r) => r._id}
              mobileCardRender={(r) => (
                <div className="space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <Link to={`/admin/drivers/${r.driverProfileId}`} className="flex items-center gap-2.5">
                      <Avatar name={r.driverUser?.name} src={getPrivateUploadUrl(r.photoPath)} size="sm" />
                      <div>
                        <p className="font-bold text-[#14213D]">{r.driverUser?.name ?? 'Driver'}</p>
                        <p className="text-slate-500">{r.driverUser?.phone}</p>
                      </div>
                    </Link>
                    <StatusBadge
                      status={
                        r.status === 'processed'
                          ? 'SETTLED'
                          : r.status === 'cancelled'
                            ? 'CANCELLED'
                            : 'PENDING_PAYMENT'
                      }
                    />
                  </div>

                  <div className="rounded-[10px] bg-[#F6F7F9] p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold uppercase text-[#14213D]">{r.method} Payout</span>
                      <span className="text-sm font-extrabold tabular-nums text-[#14213D]">
                        {formatInr(r.amountPaise)}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-slate-600">{r.destinationLabel}</p>
                    <p className="text-[11px] text-slate-500">
                      Current Unsettled Due: <strong>{formatInr(r.currentNetDuePaise)}</strong>
                    </p>
                    {r.note && <p className="text-[11px] text-slate-500">Note: {r.note}</p>}
                  </div>

                  {r.status === 'pending' && (
                    <div className="flex gap-2">
                      <Button size="sm" className="flex-1" onClick={() => openProcessPayout(r)}>
                        Process &amp; Settle
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        className="flex-1"
                        onClick={() => {
                          setRejectTarget(r);
                          setRejectReason('');
                          setErr('');
                        }}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              )}
            />
          )}
        </div>
      )}

      {/* Tab 3: Settlement History */}
      {activeTab === 'history' && (
        <div className="space-y-3">
          {settlements.length === 0 ? (
            <EmptyState
              title="No settlements recorded"
              description="Recorded payouts and collections appear here."
            />
          ) : (
            <DataTable
              data={settlements}
              columns={settlementColumns}
              keyExtractor={(s) => s._id}
              mobileCardRender={(s) => {
                const drv = typeof s.driverId === 'object' ? s.driverId : null;
                return (
                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-[#14213D]">{drv?.name ?? 'Driver'}</p>
                        <p className="text-slate-500">
                          {s.direction === 'admin_to_driver' ? 'Admin → Driver' : 'Driver → Admin'} •{' '}
                          {formatDate(s.settledDate)}
                        </p>
                      </div>
                      <span className="text-sm font-extrabold tabular-nums text-[#14213D]">
                        {formatInr(s.amountPaise)}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] uppercase text-slate-600">
                      {s.mode.replace(/_/g, ' ')} • {s.reference}
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      onClick={() => setDetailSettlement(s)}
                    >
                      View Details
                    </Button>
                  </div>
                );
              }}
            />
          )}
        </div>
      )}

      {/* Driver Ledger & Settle Modal */}
      <Modal
        open={Boolean(selectedDriver)}
        onClose={() => setSelectedDriver(null)}
        title={`Ledger & Settle — ${selectedDriver?.user?.name ?? ''}`}
      >
        {selectedDriver && (
          <div className="space-y-4">
            {err && <ErrorAlert message={err} />}
            <div className="rounded-[10px] bg-[#F6F7F9] p-3 text-xs space-y-1">
              <p className="text-sm font-bold tabular-nums text-[#14213D]">
                Net Due: {formatInr(driverLedger?.netDuePaise ?? selectedDriver.netDuePaise)}{' '}
                <span className="text-xs font-normal text-slate-600">
                  ({(driverLedger?.netDuePaise ?? selectedDriver.netDuePaise) >= 0 ? 'Admin pays Driver' : 'Driver pays Admin'})
                </span>
              </p>
              <p className="text-slate-600">
                UPI: <span className="font-mono font-semibold text-[#14213D]">{selectedDriver.upiId}</span>
              </p>
              {selectedDriver.bankDetails?.accountNumberMasked && (
                <p className="text-slate-600">
                  Bank: <strong>{selectedDriver.bankDetails.bankName}</strong> •{' '}
                  <span className="font-mono font-semibold text-[#14213D]">
                    {selectedDriver.bankDetails.accountNumberMasked}
                  </span>{' '}
                  ({selectedDriver.bankDetails.ifscCode})
                </p>
              )}
            </div>

            {(driverLedger?.netDuePaise ?? selectedDriver.netDuePaise) !== 0 && (
              <div className="space-y-3 rounded-[10px] border border-slate-200 p-3">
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
                  label="Reference / UTR"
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

      {/* Process Payout Request Modal */}
      <Modal
        open={Boolean(processTarget)}
        onClose={() => setProcessTarget(null)}
        title={`Process Payout — ${processTarget?.driverUser?.name ?? ''}`}
      >
        {processTarget && (
          <div className="space-y-4 text-xs">
            {err && <ErrorAlert message={err} />}
            <div className="rounded-[10px] bg-[#F6F7F9] p-3 space-y-1">
              <p className="font-bold text-[#14213D]">
                Destination ({processTarget.method.toUpperCase()}):{' '}
                <span className="font-mono">{processTarget.destinationLabel}</span>
              </p>
              {processTarget.bankDetails?.accountHolderName && (
                <p className="text-slate-600">
                  Holder: {processTarget.bankDetails.accountHolderName}
                </p>
              )}
              <p className="text-slate-600">
                Requested: <strong>{formatInr(processTarget.amountPaise)}</strong> • Live Due:{' '}
                <strong className="text-[#1E7F4F]">{formatInr(processTarget.currentNetDuePaise)}</strong>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Select
                label="Payment Mode"
                value={processMode}
                onChange={(e) =>
                  setProcessMode(e.target.value as 'upi' | 'bank_transfer' | 'cash' | 'adjustment')
                }
              >
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cash">Cash</option>
                <option value="adjustment">Adjustment</option>
              </Select>
              <Input
                label="Settle Amount (₹)"
                type="number"
                value={processAmount}
                onChange={(e) => setProcessAmount(e.target.value)}
              />
              <Input
                label="UTR / Reference No."
                value={processRef}
                onChange={(e) => setProcessRef(e.target.value)}
              />
              <Input
                label="Settled Date"
                type="date"
                value={processDate}
                onChange={(e) => setProcessDate(e.target.value)}
              />
            </div>
            <Input
              label="Note (optional)"
              value={processNote}
              onChange={(e) => setProcessNote(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setProcessTarget(null)}>
                Cancel
              </Button>
              <Button
                disabled={!processRef.trim() || !processAmount || processPayoutMutation.isPending}
                onClick={() => processPayoutMutation.mutate()}
              >
                {processPayoutMutation.isPending ? 'Processing...' : 'Confirm Payout & Settle'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Reject Payout Request Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Reject Payout Request"
      >
        <div className="space-y-4">
          {err && <ErrorAlert message={err} />}
          <Input
            label="Rejection Reason"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Invalid UPI or bank details"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={rejectReason.trim().length < 3 || rejectPayoutMutation.isPending}
              onClick={() => rejectPayoutMutation.mutate()}
            >
              Confirm Reject
            </Button>
          </div>
        </div>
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

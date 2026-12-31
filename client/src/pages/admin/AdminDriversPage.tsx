import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  MapPin,
  Plus,
  Search,
  Star,
  Users,
  Wallet,
} from 'lucide-react';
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
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { DriverProfile, User } from '@/types/api.types';
import { formatInr } from '@/utils/format';

interface AdminDriverRow extends DriverProfile {
  user: User;
  driverId: string;
  netDuePaise: number;
}

function LicencePill({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-slate-200 bg-[#F6F7F9] px-2 py-0.5 font-mono text-[11px] font-bold tracking-wide text-[#14213D]">
      <span className="rounded bg-[#14213D] px-1.5 py-0.5 font-sans text-[9px] font-extrabold leading-none text-[#F4B400]">
        DL
      </span>
      <span>{value}</span>
    </span>
  );
}

export function AdminDriversPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlStatus = searchParams.get('status');
  const statusFilter =
    urlStatus === 'pending' ||
    urlStatus === 'approved' ||
    urlStatus === 'rejected' ||
    urlStatus === 'deactivated'
      ? urlStatus
      : 'all';
  const setStatusFilter = (next: string) => {
    if (next === 'all') setSearchParams({}, { replace: true });
    else setSearchParams({ status: next }, { replace: true });
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [tempPassword, setTempPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [newDriver, setNewDriver] = useState({
    name: '',
    email: '',
    phone: '',
    dob: '1992-05-15',
    aadhaarNumber: '999988887777',
    panNumber: 'DEMOQ1234R',
    licenceNumber: 'WB01DEMO202601',
    licenceExpiry: '2030-12-31',
    house: '10',
    street: 'Park Street',
    area: 'Park Street',
    city: 'Kolkata',
    district: 'Kolkata',
    state: 'West Bengal',
    pinCode: '700016',
    lat: 22.555,
    lng: 88.352,
    upiId: 'driver@okaxis',
    singleTripChargeRupees: 500,
    roundTripChargeRupees: 900,
    perKmRateRupees: 0,
    hourlyRateRupees: 250,
  });

  const { data: drivers = [], isLoading, error } = useQuery({
    queryKey: ['admin-drivers', 'all'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: AdminDriverRow[] }>('/admin/drivers');
      return res.data.data;
    },
  });

  const approveMutation = useMutation({
    mutationFn: async (driverId: string) => {
      await api.post(`/admin/drivers/${driverId}/approve`);
    },
    onSuccess: () => {
      setErrorMsg('');
      showToast('Driver approved.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-drivers'] });
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post<{
        success: boolean;
        data: { driverId: string; temporaryPassword: string };
      }>('/admin/drivers', newDriver);
      return res.data.data;
    },
    onSuccess: (res) => {
      setTempPassword(res.temporaryPassword);
      setErrorMsg('');
      showToast('Driver created!', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-drivers'] });
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  if (isLoading) return <LoadingSpinner label="Loading drivers..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;

  const approvedCount = drivers.filter((d) => d.status === 'approved').length;
  const onlineCount = drivers.filter((d) => d.status === 'approved' && d.isOnline).length;
  const pendingCount = drivers.filter((d) => d.status === 'pending').length;
  const rejectedCount = drivers.filter((d) => d.status === 'rejected').length;
  const deactivatedCount = drivers.filter((d) => d.status === 'deactivated').length;
  const totalNetDuePaise = drivers.reduce((sum, d) => sum + d.netDuePaise, 0);

  const q = searchQuery.trim().toLowerCase();
  const filteredDrivers = drivers.filter((d) => {
    const matchesStatus = statusFilter === 'all' || d.status === statusFilter;
    const matchesQuery =
      !q ||
      d.user?.name.toLowerCase().includes(q) ||
      d.user?.phone.includes(q) ||
      d.user?.email.toLowerCase().includes(q) ||
      d.address?.area.toLowerCase().includes(q) ||
      d.address?.city.toLowerCase().includes(q) ||
      d.licenceNumber.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  const columns: ColumnDef<AdminDriverRow>[] = [
    {
      key: 'driver',
      header: 'Driver',
      render: (d) => (
        <Link to={`/admin/drivers/${d.driverId}`} className="group flex items-center gap-3">
          <div className="relative shrink-0">
            <Avatar name={d.user?.name} src={getPrivateUploadUrl(d.photoPath)} size="sm" />
            {d.status === 'approved' && (
              <span
                title={d.isOnline ? 'Online' : 'Offline'}
                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${
                  d.isOnline ? 'bg-[#1E7F4F]' : 'bg-slate-300'
                }`}
              />
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate font-bold text-[#14213D] group-hover:underline">
              {d.user?.name}
            </p>
            <p className="text-xs text-slate-500">{d.user?.phone}</p>
          </div>
        </Link>
      ),
    },
    {
      key: 'licence',
      header: 'Driving Licence & Area',
      render: (d) => (
        <div className="space-y-1">
          <LicencePill value={d.licenceNumber} />
          <p className="flex items-center gap-1 text-xs text-slate-500">
            <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
            <span>
              {d.address?.area}, {d.address?.city}
            </span>
          </p>
        </div>
      ),
    },
    {
      key: 'rating',
      header: 'Rating',
      render: (d) => (
        <span className="inline-flex items-center gap-1 rounded-[8px] border border-slate-200/80 bg-[#F8FAFC] px-2 py-0.5 text-xs font-bold text-[#14213D]">
          <Star className="h-3 w-3 fill-[#F4B400] text-[#F4B400]" />
          {d.ratingAvg > 0 ? d.ratingAvg.toFixed(1) : 'New'}
          <span className="font-normal text-slate-400">({d.ratingCount})</span>
        </span>
      ),
    },
    {
      key: 'rates',
      header: 'Charges',
      align: 'right',
      render: (d) => (
        <div className="text-xs tabular-nums">
          <p className="font-bold text-[#14213D]">
            {formatInr(d.singleTripChargePaise)} <span className="text-slate-300">/</span>{' '}
            {formatInr(d.roundTripChargePaise)}
          </p>
          <p className="text-[11px] text-slate-500">
            {d.perKmRatePaise ? `${formatInr(d.perKmRatePaise)}/km` : '₹0/km'} •{' '}
            {d.hourlyRatePaise ? `${formatInr(d.hourlyRatePaise)}/hr` : 'Default/hr'}
          </p>
        </div>
      ),
    },
    {
      key: 'due',
      header: 'Net Balance',
      align: 'right',
      render: (d) => (
        <span
          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
            d.netDuePaise > 0
              ? 'bg-[#ECFDF5] text-[#1E7F4F]'
              : d.netDuePaise < 0
                ? 'bg-red-50 text-[#B3261E]'
                : 'bg-slate-100 text-slate-500'
          }`}
        >
          {d.netDuePaise > 0 ? '+' : ''}
          {formatInr(d.netDuePaise)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (d) => <StatusBadge status={d.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (d) => (
        <div className="flex justify-end gap-2">
          <Link to={`/admin/drivers/${d.driverId}`}>
            <Button size="sm" variant="outline">
              Inspect
            </Button>
          </Link>
          {d.status === 'pending' && (
            <Button
              size="sm"
              disabled={approveMutation.isPending}
              onClick={() => approveMutation.mutate(d.driverId)}
            >
              Approve
            </Button>
          )}
        </div>
      ),
    },
  ];

  const statusTabs = [
    { key: 'all', label: 'All', count: drivers.length },
    { key: 'pending', label: 'Pending', count: pendingCount },
    { key: 'approved', label: 'Approved', count: approvedCount },
    { key: 'rejected', label: 'Rejected', count: rejectedCount },
    { key: 'deactivated', label: 'Deactivated', count: deactivatedCount },
  ] as const;

  return (
    <div className="space-y-5 pb-6">
      <PageHeader
        title="Drivers & KYC Directory"
        subtitle="Manage driver onboarding, inspect KYC documents, set pricing rates, and monitor settlements."
        action={
          <Button
            className="gap-1.5 rounded-[12px] font-bold"
            onClick={() => {
              setTempPassword('');
              setErrorMsg('');
              setShowCreate(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add Driver
          </Button>
        }
      />

      {/* Fleet Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="rounded-[16px] border-slate-200/90 p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Total Fleet</p>
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#EEF2FF] text-[#14213D]">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-[#14213D]">
            {drivers.length}
          </p>
        </Card>

        <Link to="/admin/live-drivers" className="block">
          <Card className="h-full rounded-[16px] border-slate-200/90 p-4 transition hover:border-[#1E7F4F]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">Approved &amp; Online</p>
              <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#ECFDF5] text-[#1E7F4F]">
                <CheckCircle2 className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-[#1E7F4F]">
              {approvedCount}{' '}
              <span className="text-xs font-semibold text-slate-500">({onlineCount} online)</span>
            </p>
          </Card>
        </Link>

        <button type="button" onClick={() => setStatusFilter('pending')} className="text-left">
          <Card className="h-full rounded-[16px] border-slate-200/90 p-4 transition hover:border-amber-300">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">Pending KYC Review</p>
              <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#FFF8E1] text-[#B45309]">
                <Clock className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-amber-700">
              {pendingCount}
            </p>
          </Card>
        </button>

        <Card className="rounded-[16px] border-slate-200/90 p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Net Fleet Balance</p>
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-slate-100 text-[#14213D]">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p
            className={`mt-1.5 text-2xl font-extrabold tabular-nums ${
              totalNetDuePaise > 0
                ? 'text-[#1E7F4F]'
                : totalNetDuePaise < 0
                  ? 'text-[#B3261E]'
                  : 'text-[#14213D]'
            }`}
          >
            {totalNetDuePaise > 0 ? '+' : ''}
            {formatInr(totalNetDuePaise)}
          </p>
        </Card>
      </div>

      {/* Filter Pills + Search Bar */}
      <Card className="flex flex-col gap-3 rounded-[16px] border-slate-200/90 p-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {statusTabs.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setStatusFilter(s.key)}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-[10px] px-3 py-1 text-xs font-bold transition-colors ${
                statusFilter === s.key
                  ? 'bg-[#14213D] text-white shadow-2xs'
                  : 'bg-[#F6F7F9] text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              <span>{s.label}</span>
              <span
                className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold leading-none tabular-nums ${
                  statusFilter === s.key
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200/80 text-slate-700'
                }`}
              >
                {s.count}
              </span>
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search name, phone, area, or DL..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="min-h-[40px] w-full rounded-[10px] border border-slate-200 bg-[#F6F7F9] pl-9 pr-3 text-sm text-[#14213D] placeholder:text-slate-400 focus:border-[#14213D] focus:bg-white focus:outline-none"
          />
        </div>
      </Card>

      {errorMsg && <ErrorAlert message={errorMsg} />}

      {filteredDrivers.length === 0 ? (
        <EmptyState
          title="No drivers found"
          description="Try clearing your search or choosing another status filter."
        />
      ) : (
        <DataTable
          data={filteredDrivers}
          columns={columns}
          keyExtractor={(d) => d._id}
          mobileCardRender={(d) => (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <Link to={`/admin/drivers/${d.driverId}`} className="flex min-w-0 items-center gap-2.5">
                  <div className="relative shrink-0">
                    <Avatar name={d.user?.name} src={getPrivateUploadUrl(d.photoPath)} size="sm" />
                    {d.status === 'approved' && (
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${
                          d.isOnline ? 'bg-[#1E7F4F]' : 'bg-slate-300'
                        }`}
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-bold text-[#14213D]">{d.user?.name}</p>
                    <p className="text-xs text-slate-500">{d.user?.phone}</p>
                  </div>
                </Link>
                <StatusBadge status={d.status} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <LicencePill value={d.licenceNumber} />
                <span className="inline-flex items-center gap-1 rounded-[8px] border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 font-bold text-[#14213D]">
                  <Star className="h-3 w-3 fill-[#F4B400] text-[#F4B400]" />
                  {d.ratingAvg > 0 ? d.ratingAvg.toFixed(1) : 'New'} ({d.ratingCount})
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-[10px] bg-[#F6F7F9] p-2.5 text-xs tabular-nums">
                <div>
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Base &amp; Per-KM</p>
                  <p className="font-bold text-[#14213D]">
                    {formatInr(d.singleTripChargePaise)} / {formatInr(d.roundTripChargePaise)}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {d.perKmRatePaise ? `${formatInr(d.perKmRatePaise)}/km` : '₹0/km'} •{' '}
                    {d.hourlyRatePaise ? `${formatInr(d.hourlyRatePaise)}/hr` : 'Default/hr'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Net Balance</p>
                  <p
                    className={`font-extrabold ${
                      d.netDuePaise > 0
                        ? 'text-[#1E7F4F]'
                        : d.netDuePaise < 0
                          ? 'text-[#B3261E]'
                          : 'text-slate-600'
                    }`}
                  >
                    {d.netDuePaise > 0 ? '+' : ''}
                    {formatInr(d.netDuePaise)}
                  </p>
                  <p className="text-[10px] text-slate-500">{d.address?.area}</p>
                </div>
              </div>

              <div className="flex gap-2">
                <Link to={`/admin/drivers/${d.driverId}`} className="flex-1">
                  <Button size="sm" variant="outline" className="w-full">
                    Inspect
                  </Button>
                </Link>
                {d.status === 'pending' && (
                  <Button
                    size="sm"
                    className="flex-1"
                    disabled={approveMutation.isPending}
                    onClick={() => approveMutation.mutate(d.driverId)}
                  >
                    Approve
                  </Button>
                )}
              </div>
            </div>
          )}
        />
      )}

      {/* Create Driver Modal */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Create Driver Account">
        {tempPassword ? (
          <div className="space-y-4">
            <div className="rounded-[12px] border border-[#1E7F4F]/30 bg-[#ECFDF5] p-4 text-sm text-[#1E7F4F]">
              <p className="font-bold">Driver created and approved!</p>
              <p className="mt-1">
                Temporary Password (shown once):{' '}
                <span className="font-mono font-extrabold text-[#14213D]">{tempPassword}</span>
              </p>
            </div>
            <Button onClick={() => setShowCreate(false)}>Done</Button>
          </div>
        ) : (
          <div className="space-y-4">
            {errorMsg && <ErrorAlert message={errorMsg} />}

            <div className="space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Identity &amp; Contact
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <Input
                  label="Full Name"
                  value={newDriver.name}
                  onChange={(e) => setNewDriver((p) => ({ ...p, name: e.target.value }))}
                />
                <Input
                  label="Phone"
                  value={newDriver.phone}
                  onChange={(e) => setNewDriver((p) => ({ ...p, phone: e.target.value }))}
                />
                <Input
                  label="Email"
                  value={newDriver.email}
                  onChange={(e) => setNewDriver((p) => ({ ...p, email: e.target.value }))}
                />
                <Input
                  label="UPI ID"
                  value={newDriver.upiId}
                  onChange={(e) => setNewDriver((p) => ({ ...p, upiId: e.target.value }))}
                />
                <Input
                  label="Driving Licence No."
                  value={newDriver.licenceNumber}
                  onChange={(e) => setNewDriver((p) => ({ ...p, licenceNumber: e.target.value }))}
                />
                <Input
                  label="City / Area"
                  value={newDriver.area}
                  onChange={(e) =>
                    setNewDriver((p) => ({ ...p, area: e.target.value, city: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className="space-y-2.5 border-t border-slate-100 pt-3">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Initial Pricing
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <Input
                  label="One-Way Base (₹)"
                  type="number"
                  value={newDriver.singleTripChargeRupees}
                  onChange={(e) =>
                    setNewDriver((p) => ({ ...p, singleTripChargeRupees: Number(e.target.value) }))
                  }
                />
                <Input
                  label="Round-Trip Base (₹)"
                  type="number"
                  value={newDriver.roundTripChargeRupees}
                  onChange={(e) =>
                    setNewDriver((p) => ({ ...p, roundTripChargeRupees: Number(e.target.value) }))
                  }
                />
                <Input
                  label="Per-KM Rate (₹)"
                  type="number"
                  min={0}
                  value={newDriver.perKmRateRupees}
                  onChange={(e) =>
                    setNewDriver((p) => ({ ...p, perKmRateRupees: Number(e.target.value) }))
                  }
                />
                <Input
                  label="Hourly Rate (₹)"
                  type="number"
                  min={0}
                  value={newDriver.hourlyRateRupees}
                  onChange={(e) =>
                    setNewDriver((p) => ({ ...p, hourlyRateRupees: Number(e.target.value) }))
                  }
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setShowCreate(false)}>
                Cancel
              </Button>
              <Button disabled={createMutation.isPending} onClick={() => createMutation.mutate()}>
                {createMutation.isPending ? 'Creating...' : 'Create Driver'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

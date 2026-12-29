import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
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
  NumberPlate,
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

export function AdminDriversPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [statusFilter, setStatusFilter] = useState('all');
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
      d.licenceNumber.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  const columns: ColumnDef<AdminDriverRow>[] = [
    {
      key: 'driver',
      header: 'Driver',
      render: (d) => (
        <Link to={`/admin/drivers/${d.driverId}`} className="flex items-center gap-3 group">
          <Avatar name={d.user?.name} src={getPrivateUploadUrl(d.photoPath)} size="sm" />
          <div>
            <div className="flex items-center gap-1.5">
              <p className="font-semibold text-[#14213D] group-hover:underline">{d.user?.name}</p>
              {d.status === 'approved' && d.isOnline && (
                <span className="h-2 w-2 rounded-full bg-[#1E7F4F]" title="Online" />
              )}
            </div>
            <p className="text-xs text-slate-500">{d.user?.phone}</p>
          </div>
        </Link>
      ),
    },
    {
      key: 'licence',
      header: 'Licence & Area',
      render: (d) => (
        <div className="space-y-1">
          <NumberPlate value={d.licenceNumber} />
          <p className="text-xs text-slate-500">
            {d.address?.area}, {d.address?.city}
          </p>
        </div>
      ),
    },
    {
      key: 'rating',
      header: 'Rating',
      render: (d) => (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#14213D]">
          <Star className="h-3.5 w-3.5 fill-[#F4B400] text-[#F4B400]" />
          {d.ratingAvg > 0 ? d.ratingAvg.toFixed(1) : 'New'} ({d.ratingCount})
        </span>
      ),
    },
    {
      key: 'rates',
      header: 'Single / Round',
      align: 'right',
      render: (d) => (
        <span className="text-xs tabular-nums font-medium text-[#14213D]">
          {formatInr(d.singleTripChargePaise)} / {formatInr(d.roundTripChargePaise)}
        </span>
      ),
    },
    {
      key: 'due',
      header: 'Net Due',
      align: 'right',
      render: (d) => (
        <span
          className={`font-semibold tabular-nums ${
            d.netDuePaise > 0
              ? 'text-[#1E7F4F]'
              : d.netDuePaise < 0
                ? 'text-[#B3261E]'
                : 'text-slate-600'
          }`}
        >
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
              View Details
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

  return (
    <div className="space-y-5">
      <PageHeader
        title="Drivers & KYC Directory"
        subtitle="Manage driver applications, inspect documents, configure charges, and track net settlements."
        action={
          <Button
            onClick={() => {
              setTempPassword('');
              setErrorMsg('');
              setShowCreate(true);
            }}
          >
            Create Driver
          </Button>
        }
      />

      {/* Fleet Summary KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <p className="text-xs font-medium text-slate-500">Total Drivers</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#14213D]">{drivers.length}</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500">Approved / Online</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#1E7F4F]">
            {approvedCount}{' '}
            <span className="text-xs font-normal text-slate-500">({onlineCount} online now)</span>
          </p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500">Pending KYC Review</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700">{pendingCount}</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500">Total Net Unsettled</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#14213D]">
            {formatInr(totalNetDuePaise)}
          </p>
        </Card>
      </div>

      {/* Filter Pills + Search */}
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'pending', 'approved', 'rejected', 'deactivated'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`min-h-[36px] rounded-[6px] px-3 py-1 text-xs font-semibold capitalize transition-colors ${
                statusFilter === s
                  ? 'bg-[#14213D] text-white'
                  : 'bg-[#F6F7F9] text-slate-600 hover:bg-slate-200'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
        <Input
          placeholder="Search name, phone, area, or licence..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full sm:w-72"
        />
      </Card>

      {errorMsg && <ErrorAlert message={errorMsg} />}

      {filteredDrivers.length === 0 ? (
        <EmptyState
          title="No drivers found"
          description="Try clearing your search or choosing another status filter."
        />
      ) : (
        <DataTable data={filteredDrivers} columns={columns} keyExtractor={(d) => d._id} />
      )}

      {/* Create Driver Modal */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Create Driver Account">
        {tempPassword ? (
          <div className="space-y-4">
            <div className="rounded-[8px] border border-[#1E7F4F]/30 bg-[#1E7F4F]/10 p-4 text-sm text-[#1E7F4F]">
              <p className="font-semibold">Driver created and approved!</p>
              <p className="mt-1">
                Temporary Password (shown once):{' '}
                <span className="font-mono font-bold text-[#14213D]">{tempPassword}</span>
              </p>
            </div>
            <Button onClick={() => setShowCreate(false)}>Done</Button>
          </div>
        ) : (
          <div className="space-y-3">
            {errorMsg && <ErrorAlert message={errorMsg} />}
            <div className="grid grid-cols-2 gap-2">
              <Input
                label="Name"
                value={newDriver.name}
                onChange={(e) => setNewDriver((p) => ({ ...p, name: e.target.value }))}
              />
              <Input
                label="Email"
                value={newDriver.email}
                onChange={(e) => setNewDriver((p) => ({ ...p, email: e.target.value }))}
              />
              <Input
                label="Phone"
                value={newDriver.phone}
                onChange={(e) => setNewDriver((p) => ({ ...p, phone: e.target.value }))}
              />
              <Input
                label="UPI ID"
                value={newDriver.upiId}
                onChange={(e) => setNewDriver((p) => ({ ...p, upiId: e.target.value }))}
              />
              <Input
                label="Licence No."
                value={newDriver.licenceNumber}
                onChange={(e) => setNewDriver((p) => ({ ...p, licenceNumber: e.target.value }))}
              />
              <Input
                label="Single Trip (₹)"
                type="number"
                value={newDriver.singleTripChargeRupees}
                onChange={(e) =>
                  setNewDriver((p) => ({ ...p, singleTripChargeRupees: Number(e.target.value) }))
                }
              />
              <Input
                label="Round Trip (₹)"
                type="number"
                value={newDriver.roundTripChargeRupees}
                onChange={(e) =>
                  setNewDriver((p) => ({ ...p, roundTripChargeRupees: Number(e.target.value) }))
                }
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setShowCreate(false)}>
                Cancel
              </Button>
              <Button disabled={createMutation.isPending} onClick={() => createMutation.mutate()}>
                Create Driver
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

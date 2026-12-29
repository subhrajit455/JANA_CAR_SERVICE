import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  CreditCard,
  FileCheck2,
  History,
  Mail,
  MapPin,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Star,
  Wallet,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DocumentPreviewCard } from '@/components/shared/DocumentPreviewCard';
import { MapPicker } from '@/components/shared/MapPicker';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import { Pagination } from '@/components/ui/Pagination';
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
  Select,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { usePagination } from '@/hooks/usePagination';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type {
  Booking,
  DriverProfile,
  LedgerEntry,
  Settlement,
  User,
} from '@/types/api.types';
import { formatDate, formatDateTime, formatInr } from '@/utils/format';

interface DriverDetailPayload {
  user: User;
  profile: DriverProfile;
  netDuePaise: number;
  bookings: Booking[];
  ledgerEntries: LedgerEntry[];
  settlements: Settlement[];
  reviews: Array<{
    _id: string;
    rating: number;
    comment?: string;
    createdAt: string;
    customerId?: { name: string };
    bookingId?: { bookingCode: string };
  }>;
  auditLogs: Array<{
    _id: string;
    action: string;
    targetType: string;
    details?: Record<string, unknown>;
    adminId?: { name: string; email: string };
    createdAt: string;
  }>;
}

type TabKey = 'overview' | 'documents' | 'trips' | 'ledger' | 'history';

export function AdminDriverDetailPage() {
  const { driverId } = useParams<{ driverId: string }>();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [tab, setTab] = useState<TabKey>('overview');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Editable admin driver fields
  const [upiId, setUpiId] = useState('');
  const [singleRupees, setSingleRupees] = useState('');
  const [roundRupees, setRoundRupees] = useState('');
  const [licenceExpiry, setLicenceExpiry] = useState('');

  // Settlement form
  const [direction, setDirection] = useState<'admin_to_driver' | 'driver_to_admin'>('admin_to_driver');
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMode, setSettleMode] = useState<'upi' | 'bank_transfer' | 'cash' | 'adjustment'>('upi');
  const [settleRef, setSettleRef] = useState('');
  const [settleDate, setSettleDate] = useState(new Date().toISOString().slice(0, 10));
  const [settleNote, setSettleNote] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-driver-detail', driverId],
    enabled: Boolean(driverId),
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: DriverDetailPayload }>(
        `/admin/drivers/${driverId}`,
      );
      return res.data.data;
    },
  });

  useEffect(() => {
    if (data) {
      setUpiId(data.profile.upiId);
      setSingleRupees(String(data.profile.singleTripChargePaise / 100));
      setRoundRupees(String(data.profile.roundTripChargePaise / 100));
      setLicenceExpiry(data.profile.licenceExpiry.slice(0, 10));
      setDirection(data.netDuePaise >= 0 ? 'admin_to_driver' : 'driver_to_admin');
      setSettleAmount(String(Math.abs(data.netDuePaise / 100) || ''));
    }
  }, [data]);

  const settlementsList = data?.settlements ?? [];
  const auditLogsList = data?.auditLogs ?? [];

  const {
    page: settlePage,
    setPage: setSettlePage,
    pageSize: settlePageSize,
    totalItems: settleTotal,
    totalPages: settleTotalPages,
    paginatedItems: paginatedSettlements,
  } = usePagination(settlementsList, 5);

  const {
    page: auditPage,
    setPage: setAuditPage,
    pageSize: auditPageSize,
    totalItems: auditTotal,
    totalPages: auditTotalPages,
    paginatedItems: paginatedAuditLogs,
  } = usePagination(auditLogsList, 10);

  const refreshDetail = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-driver-detail', driverId] });
    void queryClient.invalidateQueries({ queryKey: ['admin-drivers'] });
  };

  const statusActionMutation = useMutation({
    mutationFn: async (action: 'approve' | 'activate' | 'deactivate') => {
      await api.post(`/admin/drivers/${driverId}/${action}`);
    },
    onSuccess: () => {
      setErrorMsg('');
      showToast('Driver status updated.', 'success');
      refreshDetail();
    },
    onError: (e) => setErrorMsg(extractApiError(e)),
  });

  const rejectMutation = useMutation({
    mutationFn: async () => {
      await api.post(`/admin/drivers/${driverId}/reject`, { reason: rejectReason });
    },
    onSuccess: () => {
      setRejectOpen(false);
      setRejectReason('');
      setErrorMsg('');
      showToast('Driver application rejected.', 'info');
      refreshDetail();
    },
    onError: (e) => setErrorMsg(extractApiError(e)),
  });

  const updateDriverMutation = useMutation({
    mutationFn: async () => {
      await api.patch(`/admin/drivers/${driverId}`, {
        upiId,
        singleTripChargeRupees: Number(singleRupees),
        roundTripChargeRupees: Number(roundRupees),
        licenceExpiry,
      });
    },
    onSuccess: () => {
      setErrorMsg('');
      showToast('Driver details & charges updated.', 'success');
      refreshDetail();
    },
    onError: (e) => setErrorMsg(extractApiError(e)),
  });

  const settleMutation = useMutation({
    mutationFn: async () => {
      await api.post('/admin/settlements', {
        driverId,
        direction,
        amountRupees: Number(settleAmount),
        mode: settleMode,
        reference: settleRef,
        settledDate: new Date(settleDate).toISOString(),
        note: settleNote || undefined,
      });
    },
    onSuccess: () => {
      setSettleRef('');
      setSettleNote('');
      setErrorMsg('');
      showToast('Settlement recorded!', 'success');
      refreshDetail();
    },
    onError: (e) => setErrorMsg(extractApiError(e)),
  });

  if (isLoading) return <LoadingSpinner label="Loading driver profile..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;
  if (!data) return null;

  const { user, profile, netDuePaise, bookings, ledgerEntries, settlements, reviews, auditLogs } =
    data;

  // Derived operational metrics
  const completedBookings = bookings.filter((b) => ['PAID', 'SETTLED'].includes(b.status));
  const cancelledBookings = bookings.filter((b) =>
    ['CANCELLED', 'REJECTED', 'REFUNDED'].includes(b.status),
  );
  const totalEarningsPaise = completedBookings.reduce(
    (sum, b) => sum + b.driverChargePaise + b.extraChargePaise,
    0,
  );
  const totalSettledPaise = settlements.reduce((sum, s) => sum + s.amountPaise, 0);
  const licenceDaysLeft = Math.ceil(
    (new Date(profile.licenceExpiry).getTime() - Date.now()) / (1000 * 60 * 60 * 24),
  );
  const docsUploadedCount = [
    profile.documents?.aadhaarDocPath,
    profile.documents?.panDocPath,
    profile.documents?.licenceDocPath,
  ].filter(Boolean).length;

  const bookingColumns: ColumnDef<Booking>[] = [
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
      key: 'customer',
      header: 'Customer / Car',
      render: (b) => {
        const cust = typeof b.customerId === 'object' ? b.customerId : null;
        return (
          <div className="text-xs">
            <p className="font-medium text-[#14213D]">{cust?.name ?? 'Customer'}</p>
            <p className="text-slate-500">
              {b.carId?.make} {b.carId?.modelName}
            </p>
          </div>
        );
      },
    },
    {
      key: 'route',
      header: 'Route',
      render: (b) => (
        <p className="max-w-[220px] truncate text-xs text-slate-600">
          {b.pickupAddress} → {b.dropAddress}
        </p>
      ),
    },
    {
      key: 'date',
      header: 'Pickup',
      render: (b) => <span className="text-xs text-slate-600">{formatDateTime(b.startTime)}</span>,
    },
    {
      key: 'charge',
      header: 'Driver Charge',
      align: 'right',
      render: (b) => (
        <span className="font-semibold tabular-nums">
          {formatInr(b.driverChargePaise + b.extraChargePaise)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (b) => <StatusBadge status={b.status} />,
    },
  ];

  const ledgerColumns: ColumnDef<LedgerEntry>[] = [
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
      header: 'Charge + Extra',
      align: 'right',
      render: (e) => (
        <span className="tabular-nums">{formatInr(e.driverChargePaise + e.extraChargePaise)}</span>
      ),
    },
    {
      key: 'advance',
      header: 'Advance / Markup',
      align: 'right',
      render: (e) => (
        <span className="text-xs tabular-nums">
          {formatInr(e.advancePaise)} / {formatInr(e.markupPaise)}
        </span>
      ),
    },
    {
      key: 'due',
      header: 'Amount Due',
      align: 'right',
      render: (e) => (
        <span
          className={`font-bold tabular-nums ${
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

  const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'overview', label: 'Overview & KYC', icon: <ShieldCheck className="h-4 w-4" /> },
    { key: 'documents', label: 'Documents (4)', icon: <FileCheck2 className="h-4 w-4" /> },
    { key: 'trips', label: `Trips & Reviews (${bookings.length})`, icon: <Car className="h-4 w-4" /> },
    { key: 'ledger', label: `Ledger (${ledgerEntries.length})`, icon: <Wallet className="h-4 w-4" /> },
    { key: 'history', label: `Audit History (${auditLogs.length})`, icon: <History className="h-4 w-4" /> },
  ];

  return (
    <div className="space-y-5">
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <div className="flex items-center gap-2">
          <Link
            to="/admin/drivers"
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-[#14213D] hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Drivers
          </Link>
          <span>/</span>
          <span className="font-semibold text-[#14213D]">{user.name}</span>
        </div>
        <span className="font-mono text-[11px] text-slate-400">ID: {driverId}</span>
      </div>

      {errorMsg && <ErrorAlert message={errorMsg} />}

      {/* Professional Profile Hero Banner */}
      <Card className="overflow-hidden p-0">
        <div className="bg-[#14213D] px-5 py-4 text-white">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <Avatar
                name={user.name}
                src={getPrivateUploadUrl(profile.photoPath)}
                size="lg"
                className="border-2 border-[#F4B400]"
              />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-bold text-white sm:text-2xl">{user.name}</h1>
                  <StatusBadge status={profile.status} />
                  {profile.status === 'approved' && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        profile.isOnline
                          ? 'bg-[#1E7F4F] text-white'
                          : 'bg-white/15 text-white/80'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          profile.isOnline ? 'bg-emerald-300' : 'bg-slate-400'
                        }`}
                      />
                      {profile.isOnline ? 'Online' : 'Offline'}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/80">
                  <a href={`tel:${user.phone}`} className="inline-flex items-center gap-1 hover:text-white">
                    <Phone className="h-3.5 w-3.5 text-[#F4B400]" />
                    {user.phone}
                  </a>
                  <a href={`mailto:${user.email}`} className="inline-flex items-center gap-1 hover:text-white">
                    <Mail className="h-3.5 w-3.5 text-[#F4B400]" />
                    {user.email}
                  </a>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-[#F4B400]" />
                    {profile.address.area}, {profile.address.city}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-[#F4B400]" />
                    Joined {formatDate(user.createdAt)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {profile.status === 'pending' && (
                <>
                  <Button
                    size="sm"
                    disabled={statusActionMutation.isPending}
                    onClick={() => statusActionMutation.mutate('approve')}
                  >
                    Approve Driver
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => setRejectOpen(true)}>
                    Reject
                  </Button>
                </>
              )}
              {profile.status === 'approved' && (
                <Button
                  size="sm"
                  variant="danger"
                  disabled={statusActionMutation.isPending}
                  onClick={() => statusActionMutation.mutate('deactivate')}
                >
                  Block / Deactivate
                </Button>
              )}
              {(profile.status === 'deactivated' || profile.status === 'rejected') && (
                <Button
                  size="sm"
                  disabled={statusActionMutation.isPending}
                  onClick={() => statusActionMutation.mutate('activate')}
                >
                  Activate Driver
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* 4-column KPI strip inside hero */}
        <div className="grid divide-y divide-slate-100 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">Trips &amp; Completion</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-[#14213D]">
              {bookings.length}{' '}
              <span className="text-xs font-normal text-slate-500">
                ({completedBookings.length} paid • {cancelledBookings.length} closed)
              </span>
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">Total Trip Earnings</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-[#14213D]">
              {formatInr(totalEarningsPaise)}
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              Settled: {formatInr(totalSettledPaise)}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">Net Settlement Balance</p>
            <p
              className={`mt-1 text-xl font-bold tabular-nums ${
                netDuePaise > 0
                  ? 'text-[#1E7F4F]'
                  : netDuePaise < 0
                    ? 'text-[#B3261E]'
                    : 'text-[#14213D]'
              }`}
            >
              {formatInr(Math.abs(netDuePaise))}
            </p>
            <p className="text-[11px] text-slate-500">
              {netDuePaise > 0
                ? 'Admin owes Driver'
                : netDuePaise < 0
                  ? 'Driver owes Admin'
                  : 'All settled'}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">Rating &amp; Compliance</p>
            <div className="mt-1 flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xl font-bold tabular-nums text-[#14213D]">
                <Star className="h-4 w-4 fill-[#F4B400] text-[#F4B400]" />
                {profile.ratingAvg > 0 ? profile.ratingAvg.toFixed(1) : 'New'}
              </span>
              <span className="text-xs text-slate-500">({profile.ratingCount} reviews)</span>
            </div>
            <p className="text-[11px] text-slate-500">
              {docsUploadedCount}/3 KYC Docs • Licence{' '}
              {licenceDaysLeft > 0 ? `valid (${licenceDaysLeft}d)` : 'expired'}
            </p>
          </div>
        </div>
      </Card>

      {/* Navigation Tabs */}
      <div className="flex gap-1 overflow-x-auto rounded-[8px] border border-slate-200 bg-white p-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-[6px] px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              tab === t.key
                ? 'bg-[#14213D] text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#14213D]'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Overview & KYC */}
      {tab === 'overview' && (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            <Card className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-base font-bold text-[#14213D]">Personal &amp; KYC Identity</h2>
                <NumberPlate value={profile.licenceNumber} />
              </div>

              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-[8px] bg-[#F6F7F9] p-3">
                  <dt className="text-[11px] font-medium uppercase text-slate-500">Date of Birth</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-[#14213D]">
                    {formatDate(profile.dob)}
                  </dd>
                </div>
                <div className="rounded-[8px] bg-[#F6F7F9] p-3">
                  <dt className="text-[11px] font-medium uppercase text-slate-500">Aadhaar (Masked)</dt>
                  <dd className="mt-0.5 font-mono text-sm font-semibold text-[#14213D]">
                    {profile.aadhaarMasked}
                  </dd>
                </div>
                <div className="rounded-[8px] bg-[#F6F7F9] p-3">
                  <dt className="text-[11px] font-medium uppercase text-slate-500">PAN (Masked)</dt>
                  <dd className="mt-0.5 font-mono text-sm font-semibold text-[#14213D]">
                    {profile.panMasked}
                  </dd>
                </div>
                <div className="rounded-[8px] bg-[#F6F7F9] p-3">
                  <dt className="text-[11px] font-medium uppercase text-slate-500">Licence Expiry</dt>
                  <dd
                    className={`mt-0.5 text-sm font-semibold ${
                      licenceDaysLeft > 30 ? 'text-[#1E7F4F]' : 'text-[#B3261E]'
                    }`}
                  >
                    {formatDate(profile.licenceExpiry)}
                  </dd>
                </div>
                <div className="rounded-[8px] bg-[#F6F7F9] p-3">
                  <dt className="text-[11px] font-medium uppercase text-slate-500">Payout UPI ID</dt>
                  <dd className="mt-0.5 font-mono text-sm font-semibold text-[#14213D]">
                    {profile.upiId}
                  </dd>
                </div>
                <div className="rounded-[8px] bg-[#F6F7F9] p-3">
                  <dt className="text-[11px] font-medium uppercase text-slate-500">Password State</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-[#14213D]">
                    {user.mustChangePassword ? 'Temp Password Active' : 'Driver Configured'}
                  </dd>
                </div>
              </dl>

              {profile.rejectionReason && (
                <div className="flex items-start gap-2 rounded-[8px] border border-[#B3261E]/30 bg-[#B3261E]/10 p-3 text-xs text-[#B3261E]">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">Rejection Reason</p>
                    <p>{profile.rejectionReason}</p>
                  </div>
                </div>
              )}
            </Card>

            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#14213D]">Residential Address &amp; Map</h2>
                <span className="font-mono text-xs text-slate-500">
                  {profile.location.coordinates[1].toFixed(4)},{' '}
                  {profile.location.coordinates[0].toFixed(4)}
                </span>
              </div>
              <p className="text-sm text-slate-700">
                {profile.address.house}, {profile.address.street}, {profile.address.area},{' '}
                {profile.address.city}, {profile.address.district}, {profile.address.state} —{' '}
                <span className="font-mono font-semibold text-[#14213D]">
                  {profile.address.pinCode}
                </span>
              </p>
              <MapPicker
                lat={profile.location.coordinates[1]}
                lng={profile.location.coordinates[0]}
                primaryLabel={user.name}
                heightClass="h-60"
              />
            </Card>
          </div>

          {/* Right Rail: Compliance Checklist + Admin Rate Editor */}
          <div className="space-y-5">
            <Card className="space-y-3">
              <h2 className="text-base font-bold text-[#14213D]">Verification Checklist</h2>
              <ul className="space-y-2.5 text-xs">
                <li className="flex items-center justify-between">
                  <span className="text-slate-600">Account Approval</span>
                  <StatusBadge status={profile.status} />
                </li>
                <li className="flex items-center justify-between">
                  <span className="text-slate-600">Aadhaar &amp; PAN Masked</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#1E7F4F]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Encrypted
                  </span>
                </li>
                <li className="flex items-center justify-between">
                  <span className="text-slate-600">KYC Files Uploaded</span>
                  <span className="font-semibold text-[#14213D]">{docsUploadedCount} / 3</span>
                </li>
                <li className="flex items-center justify-between">
                  <span className="text-slate-600">Driving Licence</span>
                  <span
                    className={`font-semibold ${
                      licenceDaysLeft > 0 ? 'text-[#1E7F4F]' : 'text-[#B3261E]'
                    }`}
                  >
                    {licenceDaysLeft > 0 ? 'Valid' : 'Expired'}
                  </span>
                </li>
              </ul>
              <Button
                size="sm"
                variant="outline"
                className="w-full"
                onClick={() => setTab('documents')}
              >
                Preview All 4 Documents
              </Button>
            </Card>

            <Card className="space-y-4">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-[#14213D]" />
                <h2 className="text-base font-bold text-[#14213D]">Trip Charges &amp; UPI</h2>
              </div>
              <p className="text-xs text-slate-500">
                Changes are logged in Update History. Confirmed bookings stay price-locked.
              </p>
              <div className="space-y-3">
                <Input label="UPI ID" value={upiId} onChange={(e) => setUpiId(e.target.value)} />
                <Input
                  label="Licence Expiry"
                  type="date"
                  value={licenceExpiry}
                  onChange={(e) => setLicenceExpiry(e.target.value)}
                />
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    label="Single Trip (₹)"
                    type="number"
                    value={singleRupees}
                    onChange={(e) => setSingleRupees(e.target.value)}
                  />
                  <Input
                    label="Round Trip (₹)"
                    type="number"
                    value={roundRupees}
                    onChange={(e) => setRoundRupees(e.target.value)}
                  />
                </div>
              </div>
              <Button
                className="w-full"
                disabled={updateDriverMutation.isPending}
                onClick={() => updateDriverMutation.mutate()}
              >
                {updateDriverMutation.isPending ? 'Saving...' : 'Save Rate & KYC Changes'}
              </Button>
            </Card>

            {auditLogs[0] && (
              <Card className="space-y-2 bg-[#F6F7F9]">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#14213D]">
                  <Clock className="h-3.5 w-3.5" />
                  Latest Admin Activity
                </p>
                <p className="font-mono text-xs font-bold text-[#14213D]">
                  {auditLogs[0].action}
                </p>
                <p className="text-[11px] text-slate-500">
                  {auditLogs[0].adminId?.name ?? 'Admin'} • {formatDateTime(auditLogs[0].createdAt)}
                </p>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Documents Preview */}
      {tab === 'documents' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <DocumentPreviewCard
            title="Driver Photo"
            subtitle={user.name}
            filename={profile.photoPath}
          />
          <DocumentPreviewCard
            title="Aadhaar Document"
            subtitle={profile.aadhaarMasked}
            filename={profile.documents.aadhaarDocPath}
          />
          <DocumentPreviewCard
            title="PAN Document"
            subtitle={profile.panMasked}
            filename={profile.documents.panDocPath}
          />
          <DocumentPreviewCard
            title="Driving Licence"
            subtitle={`${profile.licenceNumber} (Exp ${formatDate(profile.licenceExpiry)})`}
            filename={profile.documents.licenceDocPath}
          />
        </div>
      )}

      {/* Tab 3: Trips & Reviews */}
      {tab === 'trips' && (
        <div className="space-y-5">
          {bookings.length === 0 ? (
            <EmptyState title="No trips yet" description="Trips assigned to this driver appear here." />
          ) : (
            <DataTable data={bookings} columns={bookingColumns} keyExtractor={(b) => b._id} />
          )}

          <Card className="space-y-3">
            <h2 className="text-base font-bold text-[#14213D]">Customer Reviews ({reviews.length})</h2>
            {reviews.length === 0 ? (
              <p className="text-xs text-slate-500">No reviews submitted yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {reviews.map((r) => (
                  <div key={r._id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#14213D]">
                        {r.customerId?.name ?? 'Customer'} ({r.bookingId?.bookingCode ?? ''})
                      </span>
                      <span className="font-bold text-[#14213D]">{r.rating}/5 ★</span>
                    </div>
                    {r.comment && <p className="mt-1 text-slate-600">{r.comment}</p>}
                    <p className="mt-0.5 text-[11px] text-slate-400">{formatDateTime(r.createdAt)}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Tab 4: Ledger & Settlements */}
      {tab === 'ledger' && (
        <div className="space-y-5">
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="space-y-1">
              <p className="text-xs font-medium text-slate-500">Current Net Due</p>
              <p
                className={`text-2xl font-bold tabular-nums ${
                  netDuePaise > 0
                    ? 'text-[#1E7F4F]'
                    : netDuePaise < 0
                      ? 'text-[#B3261E]'
                      : 'text-[#14213D]'
                }`}
              >
                {formatInr(Math.abs(netDuePaise))}
              </p>
              <p className="text-xs text-slate-600">
                {netDuePaise > 0
                  ? 'Admin owes Driver'
                  : netDuePaise < 0
                    ? 'Driver owes Admin'
                    : 'All entries settled'}
              </p>
            </Card>

            <Card className="space-y-3 lg:col-span-2">
              <h2 className="text-sm font-bold text-[#14213D]">
                Record Settlement / Ledger Adjustment
              </h2>
              <div className="grid gap-2 sm:grid-cols-3">
                <Select
                  label="Direction"
                  value={direction}
                  onChange={(e) =>
                    setDirection(e.target.value as 'admin_to_driver' | 'driver_to_admin')
                  }
                >
                  <option value="admin_to_driver">Admin → Driver</option>
                  <option value="driver_to_admin">Driver → Admin</option>
                </Select>
                <Input
                  label="Amount (₹)"
                  type="number"
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                />
                <Select
                  label="Mode"
                  value={settleMode}
                  onChange={(e) =>
                    setSettleMode(e.target.value as 'upi' | 'bank_transfer' | 'cash' | 'adjustment')
                  }
                >
                  <option value="upi">UPI</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="cash">Cash</option>
                  <option value="adjustment">Adjustment</option>
                </Select>
                <Input
                  label="Reference"
                  placeholder="UTR / Ref No."
                  value={settleRef}
                  onChange={(e) => setSettleRef(e.target.value)}
                />
                <Input
                  label="Date"
                  type="date"
                  value={settleDate}
                  onChange={(e) => setSettleDate(e.target.value)}
                />
                <Input
                  label="Note"
                  placeholder="Optional note"
                  value={settleNote}
                  onChange={(e) => setSettleNote(e.target.value)}
                />
              </div>
              <Button
                size="sm"
                disabled={netDuePaise === 0 || !settleAmount || !settleRef || settleMutation.isPending}
                onClick={() => settleMutation.mutate()}
              >
                {settleMutation.isPending ? 'Recording...' : 'Record Settlement'}
              </Button>
            </Card>
          </div>

          {ledgerEntries.length === 0 ? (
            <EmptyState title="No ledger entries" description="Paid trips generate ledger rows here." />
          ) : (
            <DataTable data={ledgerEntries} columns={ledgerColumns} keyExtractor={(e) => e._id} />
          )}

          {settlements.length > 0 && (
            <Card className="space-y-3">
              <h2 className="text-base font-bold text-[#14213D]">Settlement History</h2>
              <div className="divide-y divide-slate-100 text-xs">
                {paginatedSettlements.map((s) => (
                  <div key={s._id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-semibold text-[#14213D]">
                        {s.direction === 'admin_to_driver' ? 'Admin → Driver' : 'Driver → Admin'} •{' '}
                        <span className="uppercase">{s.mode.replace(/_/g, ' ')}</span>
                      </p>
                      <p className="text-slate-500">
                        Ref: <span className="font-mono">{s.reference}</span> •{' '}
                        {formatDate(s.settledDate)}
                        {s.note ? ` • ${s.note}` : ''}
                      </p>
                    </div>
                    <span className="text-sm font-bold tabular-nums text-[#14213D]">
                      {formatInr(s.amountPaise)}
                    </span>
                  </div>
                ))}
              </div>
              <Pagination
                page={settlePage}
                totalPages={settleTotalPages}
                totalItems={settleTotal}
                pageSize={settlePageSize}
                onPageChange={setSettlePage}
              />
            </Card>
          )}
        </div>
      )}

      {/* Tab 5: Update History (Audit Log) */}
      {tab === 'history' && (
        <Card className="space-y-3">
          <h2 className="text-base font-bold text-[#14213D]">Driver Update &amp; Audit History</h2>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500">No admin actions recorded yet for this driver.</p>
          ) : (
            <>
              <div className="divide-y divide-slate-100 text-xs">
                {paginatedAuditLogs.map((log) => (
                  <div key={log._id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                    <div className="space-y-1">
                      <span className="inline-block rounded bg-[#F6F7F9] px-2 py-0.5 font-mono font-bold text-[#14213D]">
                        {log.action}
                      </span>
                      {log.details && (
                        <p className="font-mono text-[11px] text-slate-600">
                          {JSON.stringify(log.details)}
                        </p>
                      )}
                    </div>
                    <div className="text-right text-slate-500">
                      <p className="font-medium text-[#14213D]">{log.adminId?.name ?? 'Admin'}</p>
                      <p>{formatDateTime(log.createdAt)}</p>
                    </div>
                  </div>
                ))}
              </div>
              <Pagination
                page={auditPage}
                totalPages={auditTotalPages}
                totalItems={auditTotal}
                pageSize={auditPageSize}
                onPageChange={setAuditPage}
              />
            </>
          )}
        </Card>
      )}

      <Modal open={rejectOpen} onClose={() => setRejectOpen(false)} title="Reject Driver Application">
        <div className="space-y-4">
          <Input
            label="Rejection Reason"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Blurry driving licence image"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRejectOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={rejectReason.trim().length < 3 || rejectMutation.isPending}
              onClick={() => rejectMutation.mutate()}
            >
              Confirm Reject
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

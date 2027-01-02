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
  IndianRupee,
  Landmark,
  Mail,
  MapPin,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Star,
  TrendingUp,
  Wallet,
  XCircle,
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
  Select,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { usePagination } from '@/hooks/usePagination';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type {
  AdminDriverBookingsPayload,
  AdminDriverDocument,
  AdminDriverDocumentsPayload,
  AdminDriverEarningsPayload,
  AdminDriverPaymentsPayload,
  Booking,
  DocumentVerificationStatus,
  DriverDocumentKey,
  DriverProfile,
  LedgerEntry,
  Payment,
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

type TabKey = 'overview' | 'documents' | 'trips' | 'payments' | 'earnings' | 'ledger' | 'history';

function formatUniqueAddress(address: DriverProfile['address']): string {
  const parts = [
    address.house,
    address.street,
    address.area,
    address.city,
    address.district,
    address.state,
  ]
    .map((p) => (p ?? '').trim())
    .filter(Boolean);

  const unique: string[] = [];
  for (const part of parts) {
    if (!unique.some((u) => u.toLowerCase() === part.toLowerCase())) {
      unique.push(part);
    }
  }
  return address.pinCode ? `${unique.join(', ')} — ${address.pinCode}` : unique.join(', ');
}

function formatAuditPairs(details?: Record<string, unknown>): Array<[string, string]> {
  if (!details) return [];
  return Object.entries(details)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .slice(0, 6)
    .map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)]);
}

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
  const [perKmRupees, setPerKmRupees] = useState('');
  const [hourlyRupees, setHourlyRupees] = useState('');
  const [licenceExpiry, setLicenceExpiry] = useState('');

  // Settlement form
  const [direction, setDirection] = useState<'admin_to_driver' | 'driver_to_admin'>('admin_to_driver');
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMode, setSettleMode] = useState<'upi' | 'bank_transfer' | 'cash' | 'adjustment'>('upi');
  const [settleRef, setSettleRef] = useState('');
  const [settleDate, setSettleDate] = useState(new Date().toISOString().slice(0, 10));
  const [settleNote, setSettleNote] = useState('');

  // Tab filter states for dedicated admin driver endpoints
  const [tripStatusFilter, setTripStatusFilter] = useState('all');
  const [tripFrom, setTripFrom] = useState('');
  const [tripTo, setTripTo] = useState('');
  const [payStatusFilter, setPayStatusFilter] = useState('all');
  const [payTypeFilter, setPayTypeFilter] = useState('all');
  const [payFrom, setPayFrom] = useState('');
  const [payTo, setPayTo] = useState('');
  const [earnFrom, setEarnFrom] = useState('');
  const [earnTo, setEarnTo] = useState('');

  // Document rejection modal
  const [rejectDocTarget, setRejectDocTarget] = useState<AdminDriverDocument | null>(null);
  const [docRejectReason, setDocRejectReason] = useState('');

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

  const driverBookingsQuery = useQuery({
    queryKey: ['admin-driver-bookings', driverId, tripStatusFilter, tripFrom, tripTo],
    enabled: Boolean(driverId) && tab === 'trips',
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: AdminDriverBookingsPayload }>(
        `/admin/drivers/${driverId}/bookings`,
        {
          params: {
            status: tripStatusFilter,
            ...(tripFrom ? { from: tripFrom } : {}),
            ...(tripTo ? { to: tripTo } : {}),
          },
        },
      );
      return res.data.data;
    },
  });

  const driverPaymentsQuery = useQuery({
    queryKey: ['admin-driver-payments', driverId, payStatusFilter, payTypeFilter, payFrom, payTo],
    enabled: Boolean(driverId) && tab === 'payments',
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: AdminDriverPaymentsPayload }>(
        `/admin/drivers/${driverId}/payments`,
        {
          params: {
            status: payStatusFilter,
            type: payTypeFilter,
            ...(payFrom ? { from: payFrom } : {}),
            ...(payTo ? { to: payTo } : {}),
          },
        },
      );
      return res.data.data;
    },
  });

  const driverDocumentsQuery = useQuery({
    queryKey: ['admin-driver-documents', driverId],
    enabled: Boolean(driverId) && tab === 'documents',
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: AdminDriverDocumentsPayload }>(
        `/admin/drivers/${driverId}/documents`,
      );
      return res.data.data;
    },
  });

  const driverEarningsQuery = useQuery({
    queryKey: ['admin-driver-earnings', driverId, earnFrom, earnTo],
    enabled: Boolean(driverId) && tab === 'earnings',
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: AdminDriverEarningsPayload }>(
        `/admin/drivers/${driverId}/earnings`,
        {
          params: {
            ...(earnFrom ? { from: earnFrom } : {}),
            ...(earnTo ? { to: earnTo } : {}),
          },
        },
      );
      return res.data.data;
    },
  });

  useEffect(() => {
    if (data) {
      setUpiId(data.profile.upiId);
      setSingleRupees(String(data.profile.singleTripChargePaise / 100));
      setRoundRupees(String(data.profile.roundTripChargePaise / 100));
      setPerKmRupees(String((data.profile.perKmRatePaise ?? 0) / 100));
      setHourlyRupees(
        data.profile.hourlyRatePaise ? String(data.profile.hourlyRatePaise / 100) : '',
      );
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
    void queryClient.invalidateQueries({ queryKey: ['admin-driver-bookings', driverId] });
    void queryClient.invalidateQueries({ queryKey: ['admin-driver-payments', driverId] });
    void queryClient.invalidateQueries({ queryKey: ['admin-driver-documents', driverId] });
    void queryClient.invalidateQueries({ queryKey: ['admin-driver-earnings', driverId] });
    void queryClient.invalidateQueries({ queryKey: ['admin-drivers'] });
  };

  const updateDocumentMutation = useMutation({
    mutationFn: async (params: {
      documentId: DriverDocumentKey;
      status: DocumentVerificationStatus;
      rejectionReason?: string;
    }) => {
      await api.patch(`/admin/drivers/${driverId}/documents/${params.documentId}`, {
        status: params.status,
        ...(params.rejectionReason ? { rejectionReason: params.rejectionReason } : {}),
      });
    },
    onSuccess: (_res, vars) => {
      setRejectDocTarget(null);
      setDocRejectReason('');
      setErrorMsg('');
      showToast(
        `${vars.documentId.toUpperCase()} marked ${vars.status}.`,
        vars.status === 'rejected' ? 'info' : 'success',
      );
      refreshDetail();
    },
    onError: (e) => setErrorMsg(extractApiError(e)),
  });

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
        perKmRateRupees: Number(perKmRupees || 0),
        ...(hourlyRupees.trim()
          ? { hourlyRateRupees: Number(hourlyRupees) }
          : { hourlyRateRupees: 0 }),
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
          {formatInr(e.advancePaise)} / {formatInr(e.markupPaise ?? 0)}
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

  const paymentColumns: ColumnDef<Payment>[] = [
    {
      key: 'date',
      header: 'Date',
      render: (p) => <span className="text-xs text-slate-600">{formatDateTime(p.createdAt)}</span>,
    },
    {
      key: 'booking',
      header: 'Booking',
      render: (p) => (
        <span className="font-mono text-xs font-semibold text-[#14213D]">
          {typeof p.bookingId === 'object' ? p.bookingId.bookingCode : '—'}
        </span>
      ),
    },
    {
      key: 'type',
      header: 'Type / Mode',
      render: (p) => (
        <div className="text-xs">
          <p className="font-semibold uppercase text-[#14213D]">{p.type}</p>
          <p className="uppercase text-slate-500">{p.mode.replace(/_/g, ' ')}</p>
        </div>
      ),
    },
    {
      key: 'ref',
      header: 'Reference',
      render: (p) => <span className="font-mono text-xs text-slate-600">{p.transactionRef}</span>,
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (p) => (
        <span className="font-bold tabular-nums text-[#14213D]">{formatInr(p.amountPaise)}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (p) => <StatusBadge status={p.status} />,
    },
  ];

  const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'overview', label: 'Overview & KYC', icon: <ShieldCheck className="h-4 w-4" /> },
    { key: 'documents', label: 'Documents (4)', icon: <FileCheck2 className="h-4 w-4" /> },
    { key: 'trips', label: `Trips & Reviews (${bookings.length})`, icon: <Car className="h-4 w-4" /> },
    { key: 'payments', label: 'Payments', icon: <IndianRupee className="h-4 w-4" /> },
    { key: 'earnings', label: 'Earnings', icon: <TrendingUp className="h-4 w-4" /> },
    { key: 'ledger', label: `Ledger (${ledgerEntries.length})`, icon: <Wallet className="h-4 w-4" /> },
    { key: 'history', label: `Audit History (${auditLogs.length})`, icon: <History className="h-4 w-4" /> },
  ];

  return (
    <div className="space-y-5 pb-8">
      {/* Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <div className="flex items-center gap-2">
          <Link
            to="/admin/drivers"
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 py-1 font-semibold text-[#14213D] shadow-2xs transition hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Drivers
          </Link>
          <span>/</span>
          <span className="font-bold text-[#14213D]">{user.name}</span>
        </div>
        <span className="rounded-full bg-slate-200/70 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-600">
          ID: {driverId?.slice(-8)}
        </span>
      </div>

      {errorMsg && <ErrorAlert message={errorMsg} />}

      {/* Executive Light Hero Profile Card */}
      <Card className="overflow-hidden rounded-[18px] border-slate-200/90 p-0 shadow-xs">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#14213D] via-[#F4B400] to-[#1E7F4F]" />
        <div className="p-4 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-start gap-4 sm:items-center">
              <div className="relative shrink-0">
                <Avatar
                  name={user.name}
                  src={getPrivateUploadUrl(profile.photoPath)}
                  size="lg"
                  className="h-16 w-16 ring-2 ring-[#F4B400]/60 shadow-xs"
                />
                {profile.status === 'approved' && (
                  <span
                    title={profile.isOnline ? 'Online now' : 'Offline'}
                    className={`absolute bottom-0 right-0 h-4 w-4 rounded-full border-2 border-white ${
                      profile.isOnline ? 'bg-[#1E7F4F]' : 'bg-slate-400'
                    }`}
                  />
                )}
              </div>

              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-xl font-extrabold tracking-tight text-[#14213D] sm:text-2xl">
                    {user.name}
                  </h1>
                  <StatusBadge status={profile.status} />
                  {profile.status === 'approved' && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        profile.isOnline
                          ? 'border border-[#1E7F4F]/20 bg-[#ECFDF5] text-[#1E7F4F]'
                          : 'border border-slate-200 bg-slate-100 text-slate-600'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          profile.isOnline ? 'bg-[#1E7F4F]' : 'bg-slate-400'
                        }`}
                      />
                      {profile.isOnline ? 'Online Now' : 'Offline'}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <a
                    href={`tel:${user.phone}`}
                    className="inline-flex items-center gap-1.5 rounded-[8px] border border-slate-200 bg-[#F6F7F9] px-2.5 py-1 font-semibold text-[#14213D] transition hover:bg-slate-200/70"
                  >
                    <Phone className="h-3.5 w-3.5 text-[#1E7F4F]" />
                    {user.phone}
                  </a>
                  <a
                    href={`mailto:${user.email}`}
                    className="inline-flex items-center gap-1.5 rounded-[8px] border border-slate-200 bg-[#F6F7F9] px-2.5 py-1 font-medium text-slate-700 transition hover:bg-slate-200/70"
                  >
                    <Mail className="h-3.5 w-3.5 text-slate-500" />
                    {user.email}
                  </a>
                  <span className="inline-flex items-center gap-1 px-1 text-slate-500">
                    <MapPin className="h-3.5 w-3.5 text-[#14213D]" />
                    {profile.address.area}, {profile.address.city}
                  </span>
                  <span className="inline-flex items-center gap-1 px-1 text-slate-500">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" />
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

        {/* 4-column KPI strip */}
        <div className="grid grid-cols-2 divide-x divide-y divide-slate-100 border-t border-slate-100 bg-[#F8FAFC] lg:grid-cols-4 lg:divide-y-0">
          <div className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Trips &amp; Completion
            </p>
            <p className="mt-1 text-xl font-extrabold tabular-nums text-[#14213D]">
              {bookings.length}{' '}
              <span className="text-xs font-medium text-slate-500">
                ({completedBookings.length} paid • {cancelledBookings.length} closed)
              </span>
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Trip Earnings
            </p>
            <p className="mt-1 text-xl font-extrabold tabular-nums text-[#14213D]">
              {formatInr(totalEarningsPaise)}
            </p>
            <p className="text-[11px] font-medium tabular-nums text-slate-500">
              Settled: {formatInr(totalSettledPaise)}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Net Settlement Due
            </p>
            <p
              className={`mt-1 text-xl font-extrabold tabular-nums ${
                netDuePaise > 0
                  ? 'text-[#1E7F4F]'
                  : netDuePaise < 0
                    ? 'text-[#B3261E]'
                    : 'text-[#14213D]'
              }`}
            >
              {formatInr(Math.abs(netDuePaise))}
            </p>
            <p className="text-[11px] font-medium text-slate-500">
              {netDuePaise > 0
                ? 'Admin owes Driver'
                : netDuePaise < 0
                  ? 'Driver owes Admin'
                  : 'All settled'}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Rating &amp; Licence
            </p>
            <div className="mt-1 flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xl font-extrabold tabular-nums text-[#14213D]">
                <Star className="h-4 w-4 fill-[#F4B400] text-[#F4B400]" />
                {profile.ratingAvg > 0 ? profile.ratingAvg.toFixed(1) : 'New'}
              </span>
              <span className="text-xs text-slate-500">({profile.ratingCount})</span>
            </div>
            <p className="text-[11px] font-medium text-slate-500">
              {docsUploadedCount}/3 KYC Docs •{' '}
              <span className={licenceDaysLeft > 0 ? 'text-[#1E7F4F]' : 'text-[#B3261E]'}>
                {licenceDaysLeft > 0 ? `Valid (${licenceDaysLeft}d)` : 'Expired'}
              </span>
            </p>
          </div>
        </div>
      </Card>

      {/* Pill Navigation Tabs */}
      <div className="flex gap-1.5 overflow-x-auto rounded-[14px] border border-slate-200/90 bg-white p-1.5 shadow-2xs">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-[10px] px-3.5 py-2 text-xs font-bold transition-colors sm:text-sm ${
              tab === t.key
                ? 'bg-[#14213D] text-white shadow-2xs'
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
            <Card className="space-y-4 rounded-[16px] border-slate-200/90 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h2 className="text-base font-bold text-[#14213D]">Personal &amp; KYC Identity</h2>
                <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-slate-200 bg-[#F6F7F9] px-2.5 py-1 font-mono text-xs font-bold text-[#14213D]">
                  <span className="rounded bg-[#14213D] px-1.5 py-0.5 font-sans text-[10px] font-extrabold text-[#F4B400]">
                    DL
                  </span>
                  {profile.licenceNumber}
                </span>
              </div>

              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-[12px] border border-slate-100 bg-[#F6F7F9] p-3">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Date of Birth
                  </dt>
                  <dd className="mt-1 text-sm font-bold text-[#14213D]">
                    {formatDate(profile.dob)}
                  </dd>
                </div>
                <div className="rounded-[12px] border border-slate-100 bg-[#F6F7F9] p-3">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Aadhaar (Masked)
                  </dt>
                  <dd className="mt-1 font-mono text-sm font-bold text-[#14213D]">
                    {profile.aadhaarMasked}
                  </dd>
                </div>
                <div className="rounded-[12px] border border-slate-100 bg-[#F6F7F9] p-3">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    PAN (Masked)
                  </dt>
                  <dd className="mt-1 font-mono text-sm font-bold text-[#14213D]">
                    {profile.panMasked}
                  </dd>
                </div>
                <div className="rounded-[12px] border border-slate-100 bg-[#F6F7F9] p-3">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Licence Expiry
                  </dt>
                  <dd
                    className={`mt-1 text-sm font-bold ${
                      licenceDaysLeft > 30 ? 'text-[#1E7F4F]' : 'text-[#B3261E]'
                    }`}
                  >
                    {formatDate(profile.licenceExpiry)}
                  </dd>
                </div>
                <div className="rounded-[12px] border border-slate-100 bg-[#F6F7F9] p-3">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Payout UPI ID
                  </dt>
                  <dd className="mt-1 truncate font-mono text-sm font-bold text-[#14213D]">
                    {profile.upiId}
                  </dd>
                </div>
                <div className="rounded-[12px] border border-slate-100 bg-[#F6F7F9] p-3">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Password State
                  </dt>
                  <dd className="mt-1 text-sm font-bold text-[#14213D]">
                    {user.mustChangePassword ? 'Temp Password' : 'Configured'}
                  </dd>
                </div>
              </dl>

              {profile.rejectionReason && (
                <div className="flex items-start gap-2 rounded-[12px] border border-[#B3261E]/30 bg-[#B3261E]/10 p-3 text-xs text-[#B3261E]">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-bold">Rejection Reason</p>
                    <p>{profile.rejectionReason}</p>
                  </div>
                </div>
              )}
            </Card>

            {/* Saved Bank Account Card */}
            <Card className="space-y-3 rounded-[16px] border-slate-200/90 p-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-[#1E7F4F]" />
                  <h2 className="text-base font-bold text-[#14213D]">Bank Account &amp; Payout Destination</h2>
                </div>
                <span className="font-mono text-xs font-semibold text-slate-500">{profile.upiId}</span>
              </div>

              {profile.bankDetails?.accountNumberMasked ? (
                <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                  <div className="rounded-[12px] border border-slate-100 bg-[#F6F7F9] p-3">
                    <dt className="text-[11px] font-semibold uppercase text-slate-500">Holder Name</dt>
                    <dd className="mt-1 font-bold text-[#14213D]">
                      {profile.bankDetails.accountHolderName}
                    </dd>
                  </div>
                  <div className="rounded-[12px] border border-slate-100 bg-[#F6F7F9] p-3">
                    <dt className="text-[11px] font-semibold uppercase text-slate-500">Bank</dt>
                    <dd className="mt-1 font-bold text-[#14213D]">{profile.bankDetails.bankName}</dd>
                  </div>
                  <div className="rounded-[12px] border border-slate-100 bg-[#F6F7F9] p-3">
                    <dt className="text-[11px] font-semibold uppercase text-slate-500">Account No.</dt>
                    <dd className="mt-1 font-mono font-bold text-[#14213D]">
                      {profile.bankDetails.accountNumberMasked}
                    </dd>
                  </div>
                  <div className="rounded-[12px] border border-slate-100 bg-[#F6F7F9] p-3">
                    <dt className="text-[11px] font-semibold uppercase text-slate-500">IFSC Code</dt>
                    <dd className="mt-1 font-mono font-bold text-[#14213D]">
                      {profile.bankDetails.ifscCode}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="rounded-[12px] border border-dashed border-slate-200 bg-[#F6F7F9] p-3.5 text-xs text-slate-600">
                  No bank account added by driver yet. UPI settlements go to{' '}
                  <span className="font-mono font-bold text-[#14213D]">{profile.upiId}</span>.
                </p>
              )}
            </Card>

            <Card className="space-y-3 rounded-[16px] border-slate-200/90 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#14213D]">Residential Address &amp; Live Base</h2>
                <span className="rounded-full bg-[#F6F7F9] px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-500">
                  {profile.location.coordinates[1].toFixed(4)},{' '}
                  {profile.location.coordinates[0].toFixed(4)}
                </span>
              </div>
              <p className="text-sm font-medium text-slate-700">
                {formatUniqueAddress(profile.address)}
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
            <Card className="space-y-3 rounded-[16px] border-slate-200/90 p-5">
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
                  <span className="font-bold text-[#14213D]">{docsUploadedCount} / 3</span>
                </li>
                <li className="flex items-center justify-between">
                  <span className="text-slate-600">Driving Licence</span>
                  <span
                    className={`font-bold ${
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
                className="w-full rounded-[10px]"
                onClick={() => setTab('documents')}
              >
                Preview All 4 Documents
              </Button>
            </Card>

            <Card className="space-y-4 rounded-[16px] border-slate-200/90 p-5">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-[#14213D]" />
                <h2 className="text-base font-bold text-[#14213D]">Pricing, UPI &amp; Expiry</h2>
              </div>
              <p className="text-xs text-slate-500">
                Changes are audit-logged. Existing confirmed bookings stay price-locked.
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
                    label="One-Way Base (₹)"
                    type="number"
                    min={0}
                    value={singleRupees}
                    onChange={(e) => setSingleRupees(e.target.value)}
                  />
                  <Input
                    label="Round-Trip Base (₹)"
                    type="number"
                    min={0}
                    value={roundRupees}
                    onChange={(e) => setRoundRupees(e.target.value)}
                  />
                  <Input
                    label="Per-KM Rate (₹/km)"
                    type="number"
                    min={0}
                    value={perKmRupees}
                    onChange={(e) => setPerKmRupees(e.target.value)}
                  />
                  <Input
                    label="Hourly (₹/hr)"
                    type="number"
                    min={0}
                    placeholder="Default"
                    value={hourlyRupees}
                    onChange={(e) => setHourlyRupees(e.target.value)}
                  />
                </div>
              </div>
              <Button
                className="min-h-[44px] w-full rounded-[12px] font-bold"
                disabled={updateDriverMutation.isPending}
                onClick={() => updateDriverMutation.mutate()}
              >
                {updateDriverMutation.isPending ? 'Saving...' : 'Save Rate & KYC Changes'}
              </Button>
            </Card>

            {auditLogs[0] && (
              <Card className="space-y-2 rounded-[16px] border-slate-200/90 bg-[#F8FAFC] p-4">
                <p className="flex items-center gap-1.5 text-xs font-bold text-[#14213D]">
                  <Clock className="h-3.5 w-3.5 text-slate-500" />
                  Latest Admin Activity
                </p>
                <p className="font-mono text-xs font-bold text-[#14213D]">{auditLogs[0].action}</p>
                <p className="text-[11px] text-slate-500">
                  {auditLogs[0].adminId?.name ?? 'Admin'} • {formatDateTime(auditLogs[0].createdAt)}
                </p>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Documents Preview & Verification */}
      {tab === 'documents' && (
        <>
          {driverDocumentsQuery.isLoading ? (
            <LoadingSpinner label="Loading driver documents..." />
          ) : driverDocumentsQuery.error ? (
            <ErrorAlert message={extractApiError(driverDocumentsQuery.error)} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {(driverDocumentsQuery.data?.documents ?? []).map((doc) => {
                const subtitleParts: string[] = [];
                if (doc.meta.aadhaarMasked) subtitleParts.push(doc.meta.aadhaarMasked);
                if (doc.meta.panMasked) subtitleParts.push(doc.meta.panMasked);
                if (doc.meta.licenceNumber) subtitleParts.push(doc.meta.licenceNumber);
                if (doc.meta.licenceExpiry) {
                  subtitleParts.push(`Exp ${formatDate(doc.meta.licenceExpiry)}`);
                }
                if (doc.documentId === 'photo') subtitleParts.push(user.name);
                const reviewerName =
                  doc.reviewedBy && typeof doc.reviewedBy === 'object'
                    ? doc.reviewedBy.name
                    : null;

                return (
                  <div key={doc.documentId} className="flex flex-col gap-2">
                    <DocumentPreviewCard
                      title={doc.label}
                      subtitle={subtitleParts.join(' • ')}
                      filename={doc.filename}
                    />
                    <Card className="space-y-2 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-600">Verification</span>
                        <StatusBadge status={doc.status} />
                      </div>
                      {doc.rejectionReason && (
                        <p className="rounded bg-[#B3261E]/10 px-2 py-1 text-[11px] text-[#B3261E]">
                          {doc.rejectionReason}
                        </p>
                      )}
                      {doc.reviewedAt && (
                        <p className="text-[11px] text-slate-500">
                          {reviewerName ? `${reviewerName} • ` : ''}
                          {formatDateTime(doc.reviewedAt)}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {doc.status !== 'verified' && (
                          <Button
                            size="sm"
                            className="flex-1"
                            disabled={updateDocumentMutation.isPending}
                            onClick={() =>
                              updateDocumentMutation.mutate({
                                documentId: doc.documentId,
                                status: 'verified',
                              })
                            }
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Verify
                          </Button>
                        )}
                        {doc.status !== 'rejected' && (
                          <Button
                            size="sm"
                            variant="danger"
                            className="flex-1"
                            disabled={updateDocumentMutation.isPending}
                            onClick={() => {
                              setRejectDocTarget(doc);
                              setDocRejectReason('');
                            }}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject
                          </Button>
                        )}
                        {doc.status !== 'pending' && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="w-full"
                            disabled={updateDocumentMutation.isPending}
                            onClick={() =>
                              updateDocumentMutation.mutate({
                                documentId: doc.documentId,
                                status: 'pending',
                              })
                            }
                          >
                            Reset Pending
                          </Button>
                        )}
                      </div>
                    </Card>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Tab 3: Trips & Reviews */}
      {tab === 'trips' && (
        <div className="space-y-5">
          <Card className="flex flex-wrap items-end gap-3">
            <Select
              label="Status"
              value={tripStatusFilter}
              onChange={(e) => setTripStatusFilter(e.target.value)}
            >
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
            <Input
              label="From"
              type="date"
              value={tripFrom}
              onChange={(e) => setTripFrom(e.target.value)}
            />
            <Input
              label="To"
              type="date"
              value={tripTo}
              onChange={(e) => setTripTo(e.target.value)}
            />
          </Card>

          {driverBookingsQuery.isLoading ? (
            <LoadingSpinner label="Loading driver bookings..." />
          ) : driverBookingsQuery.error ? (
            <ErrorAlert message={extractApiError(driverBookingsQuery.error)} />
          ) : (driverBookingsQuery.data?.bookings ?? []).length === 0 ? (
            <EmptyState
              title="No matching trips"
              description="Adjust filters or wait for trips assigned to this driver."
            />
          ) : (
            <DataTable
              data={driverBookingsQuery.data?.bookings ?? []}
              columns={bookingColumns}
              keyExtractor={(b) => b._id}
              mobileCardRender={(b) => {
                const cust = typeof b.customerId === 'object' ? b.customerId : null;
                return (
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-[#14213D]">
                        {b.bookingCode} • {b.tripType.toUpperCase()}
                      </span>
                      <StatusBadge status={b.status} />
                    </div>
                    <p className="font-medium text-slate-700">{cust?.name ?? 'Customer'}</p>
                    <p className="line-clamp-1 text-slate-500">
                      {b.pickupAddress} → {b.dropAddress}
                    </p>
                    <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                      <span className="text-slate-500">{formatDateTime(b.startTime)}</span>
                      <span className="font-bold tabular-nums text-[#14213D]">
                        {formatInr(b.driverChargePaise + b.extraChargePaise)}
                      </span>
                    </div>
                  </div>
                );
              }}
            />
          )}

          <Card className="space-y-3 rounded-[16px] border-slate-200/90 p-5">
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
                      <span className="inline-flex items-center gap-1 font-bold text-[#14213D]">
                        <Star className="h-3.5 w-3.5 fill-[#F4B400] text-[#F4B400]" />
                        {r.rating}/5
                      </span>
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

      {/* Tab 4: Driver Payments */}
      {tab === 'payments' && (
        <div className="space-y-5">
          <Card className="flex flex-wrap items-end gap-3">
            <Select
              label="Status"
              value={payStatusFilter}
              onChange={(e) => setPayStatusFilter(e.target.value)}
            >
              <option value="all">All</option>
              <option value="pending">Pending</option>
              <option value="paid">Paid</option>
              <option value="failed">Failed</option>
              <option value="refund_pending">Refund Pending</option>
              <option value="refunded">Refunded</option>
            </Select>
            <Select
              label="Type"
              value={payTypeFilter}
              onChange={(e) => setPayTypeFilter(e.target.value)}
            >
              <option value="all">All</option>
              <option value="advance">Advance</option>
              <option value="balance">Balance</option>
              <option value="refund">Refund</option>
            </Select>
            <Input
              label="From"
              type="date"
              value={payFrom}
              onChange={(e) => setPayFrom(e.target.value)}
            />
            <Input
              label="To"
              type="date"
              value={payTo}
              onChange={(e) => setPayTo(e.target.value)}
            />
          </Card>

          {driverPaymentsQuery.isLoading ? (
            <LoadingSpinner label="Loading driver payments..." />
          ) : driverPaymentsQuery.error ? (
            <ErrorAlert message={extractApiError(driverPaymentsQuery.error)} />
          ) : (
            driverPaymentsQuery.data && (
              <>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Card className="p-4">
                    <p className="text-xs text-slate-500">Advance Paid</p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-[#14213D]">
                      {formatInr(driverPaymentsQuery.data.summary.advancePaidPaise)}
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-slate-500">Balance Paid</p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-[#14213D]">
                      {formatInr(driverPaymentsQuery.data.summary.balancePaidPaise)}
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-slate-500">Refunded</p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-[#B3261E]">
                      {formatInr(driverPaymentsQuery.data.summary.refundedPaise)}
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-slate-500">Net Collected</p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-[#1E7F4F]">
                      {formatInr(driverPaymentsQuery.data.summary.netCollectedPaise)}
                    </p>
                  </Card>
                </div>

                {driverPaymentsQuery.data.payments.length === 0 ? (
                  <EmptyState
                    title="No payments found"
                    description="Adjust filters to view payment records for this driver's trips."
                  />
                ) : (
                  <DataTable
                    data={driverPaymentsQuery.data.payments}
                    columns={paymentColumns}
                    keyExtractor={(p) => p._id}
                  />
                )}
              </>
            )
          )}
        </div>
      )}

      {/* Tab 5: Driver Earnings Summary */}
      {tab === 'earnings' && (
        <div className="space-y-5">
          <Card className="flex flex-wrap items-end gap-3">
            <Input
              label="From"
              type="date"
              value={earnFrom}
              onChange={(e) => setEarnFrom(e.target.value)}
            />
            <Input
              label="To"
              type="date"
              value={earnTo}
              onChange={(e) => setEarnTo(e.target.value)}
            />
          </Card>

          {driverEarningsQuery.isLoading ? (
            <LoadingSpinner label="Loading earnings summary..." />
          ) : driverEarningsQuery.error ? (
            <ErrorAlert message={extractApiError(driverEarningsQuery.error)} />
          ) : (
            driverEarningsQuery.data && (
              <>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Card className="p-4">
                    <p className="text-xs text-slate-500">Gross Driver Earnings</p>
                    <p className="mt-1 text-xl font-bold tabular-nums text-[#14213D]">
                      {formatInr(driverEarningsQuery.data.earnings.grossDriverEarningsPaise)}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      Base: {formatInr(driverEarningsQuery.data.earnings.driverChargePaise)} •
                      Extra: {formatInr(driverEarningsQuery.data.earnings.extraChargePaise)}
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-slate-500">Platform Markup</p>
                    <p className="mt-1 text-xl font-bold tabular-nums text-[#14213D]">
                      {formatInr(driverEarningsQuery.data.earnings.platformMarkupPaise)}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      Customer Total:{' '}
                      {formatInr(driverEarningsQuery.data.earnings.totalCustomerPaidPaise)}
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-slate-500">Trips Summary</p>
                    <p className="mt-1 text-xl font-bold tabular-nums text-[#14213D]">
                      {driverEarningsQuery.data.tripCounts.completedTrips}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        / {driverEarningsQuery.data.tripCounts.totalTrips} completed
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {driverEarningsQuery.data.tripCounts.activeTrips} active •{' '}
                      {driverEarningsQuery.data.tripCounts.cancelledTrips} cancelled
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-slate-500">Settlement Summary</p>
                    <p className="mt-1 text-xl font-bold tabular-nums text-[#1E7F4F]">
                      {formatInr(driverEarningsQuery.data.ledgerSummary.adminToDriverSettledPaise)}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      Unsettled Due:{' '}
                      {formatInr(driverEarningsQuery.data.ledgerSummary.unsettledNetDuePaise)}
                    </p>
                  </Card>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <Card className="space-y-3">
                    <h3 className="text-sm font-bold text-[#14213D]">Earnings by Trip Type</h3>
                    {driverEarningsQuery.data.byTripType.length === 0 ? (
                      <p className="text-xs text-slate-500">No completed trips in range.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 text-xs">
                        {driverEarningsQuery.data.byTripType.map((row) => (
                          <div key={row.tripType} className="flex items-center justify-between py-2">
                            <span className="font-semibold uppercase text-[#14213D]">
                              {row.tripType} ({row.trips})
                            </span>
                            <span className="font-bold tabular-nums text-[#14213D]">
                              {formatInr(row.grossDriverEarningsPaise)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>

                  <Card className="space-y-3">
                    <h3 className="text-sm font-bold text-[#14213D]">Monthly Breakdown</h3>
                    {driverEarningsQuery.data.monthlyBreakdown.length === 0 ? (
                      <p className="text-xs text-slate-500">No completed trips in range.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 text-xs">
                        {driverEarningsQuery.data.monthlyBreakdown.map((m) => (
                          <div key={m.month} className="flex items-center justify-between py-2">
                            <span className="font-mono font-semibold text-[#14213D]">
                              {m.month} ({m.trips} trips)
                            </span>
                            <span className="font-bold tabular-nums text-[#14213D]">
                              {formatInr(m.grossDriverEarningsPaise)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                </div>
              </>
            )
          )}
        </div>
      )}

      {/* Tab 4: Ledger & Settlements */}
      {tab === 'ledger' && (
        <div className="space-y-5">
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="space-y-1.5 rounded-[16px] border-slate-200/90 p-5">
              <p className="text-xs font-medium text-slate-500">Current Net Due</p>
              <p
                className={`text-2xl font-extrabold tabular-nums ${
                  netDuePaise > 0
                    ? 'text-[#1E7F4F]'
                    : netDuePaise < 0
                      ? 'text-[#B3261E]'
                      : 'text-[#14213D]'
                }`}
              >
                {formatInr(Math.abs(netDuePaise))}
              </p>
              <p className="text-xs font-medium text-slate-600">
                {netDuePaise > 0
                  ? 'Admin owes Driver'
                  : netDuePaise < 0
                    ? 'Driver owes Admin'
                    : 'All entries settled'}
              </p>
            </Card>

            <Card className="space-y-3 rounded-[16px] border-slate-200/90 p-5 lg:col-span-2">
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
            <DataTable
              data={ledgerEntries}
              columns={ledgerColumns}
              keyExtractor={(e) => e._id}
              mobileCardRender={(e) => (
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#14213D]">
                      {e.bookingId && typeof e.bookingId === 'object' ? e.bookingId.bookingCode : '—'}
                    </span>
                    <StatusBadge status={e.settled ? 'SETTLED' : 'PAID'} />
                  </div>
                  <p className="text-slate-600">{e.description}</p>
                  <div className="flex items-center justify-between border-t border-slate-100 pt-2 tabular-nums">
                    <span className="text-slate-500">
                      Adv {formatInr(e.advancePaise)} / Mkp {formatInr(e.markupPaise ?? 0)}
                    </span>
                    <span
                      className={`font-bold ${
                        e.amountDuePaise >= 0 ? 'text-[#1E7F4F]' : 'text-[#B3261E]'
                      }`}
                    >
                      {e.amountDuePaise >= 0 ? '+' : ''}
                      {formatInr(e.amountDuePaise)}
                    </span>
                  </div>
                </div>
              )}
            />
          )}

          {settlements.length > 0 && (
            <Card className="space-y-3 rounded-[16px] border-slate-200/90 p-5">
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
        <Card className="space-y-3 rounded-[16px] border-slate-200/90 p-5">
          <h2 className="text-base font-bold text-[#14213D]">Driver Update &amp; Audit History</h2>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500">No admin actions recorded yet for this driver.</p>
          ) : (
            <>
              <div className="divide-y divide-slate-100 text-xs">
                {paginatedAuditLogs.map((log) => {
                  const pairs = formatAuditPairs(log.details);
                  return (
                    <div key={log._id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                      <div className="space-y-1.5">
                        <span className="inline-block rounded-[8px] border border-slate-200 bg-[#F6F7F9] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#14213D]">
                          {log.action.replace(/_/g, ' ')}
                        </span>
                        {pairs.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {pairs.map(([k, v]) => (
                              <span
                                key={k}
                                className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700"
                              >
                                <span className="font-semibold text-slate-500">{k}:</span> {v}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="text-right text-slate-500">
                        <p className="font-semibold text-[#14213D]">{log.adminId?.name ?? 'Admin'}</p>
                        <p className="text-[11px]">{formatDateTime(log.createdAt)}</p>
                      </div>
                    </div>
                  );
                })}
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

      <Modal
        open={Boolean(rejectDocTarget)}
        onClose={() => setRejectDocTarget(null)}
        title={`Reject ${rejectDocTarget?.label ?? 'Document'}`}
      >
        <div className="space-y-4">
          <Input
            label="Rejection Reason"
            value={docRejectReason}
            onChange={(e) => setDocRejectReason(e.target.value)}
            placeholder="Document image is blurry or cropped"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRejectDocTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={docRejectReason.trim().length < 3 || updateDocumentMutation.isPending}
              onClick={() => {
                if (!rejectDocTarget) return;
                updateDocumentMutation.mutate({
                  documentId: rejectDocTarget.documentId,
                  status: 'rejected',
                  rejectionReason: docRejectReason.trim(),
                });
              }}
            >
              {updateDocumentMutation.isPending ? 'Saving...' : 'Confirm Reject'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

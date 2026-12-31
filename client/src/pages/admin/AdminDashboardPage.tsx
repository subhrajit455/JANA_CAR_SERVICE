import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Car,
  ClipboardList,
  CreditCard,
  IndianRupee,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Card,
  ErrorAlert,
  LoadingSpinner,
  PageHeader,
  StatusBadge,
} from '@/components/ui/Primitives';
import { api, extractApiError } from '@/services/api';
import type { DashboardStats } from '@/types/api.types';
import { formatInr } from '@/utils/format';

export function AdminDashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: DashboardStats }>('/admin/dashboard');
      return res.data.data;
    },
  });

  if (isLoading) return <LoadingSpinner label="Loading dashboard..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;
  if (!data) return null;

  const dailyChartData = data.dailyRevenue.map((d) => ({
    date: d.date.slice(5),
    gross: Number((d.grossPaise / 100).toFixed(2)),
    markup: Number((d.markupPaise / 100).toFixed(2)),
  }));

  const monthlyChartData = data.monthlyRevenue.map((m) => ({
    month: m.month,
    gross: Number((m.grossPaise / 100).toFixed(2)),
    markup: Number((m.markupPaise / 100).toFixed(2)),
  }));

  const pendingPayouts = data.pendingPayoutRequests ?? 0;
  const refundPending = data.refundPendingCount ?? 0;
  const adminOwes = data.adminPayableToDriverPaise ?? 0;
  const driversOwe = data.driverPayableToAdminPaise ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Admin Dashboard"
        subtitle="Live bookings, markup revenue, payout requests, KYC queue, and settlement position."
      />

      {/* Actionable Attention Strip */}
      {(data.pendingApprovals > 0 || pendingPayouts > 0 || refundPending > 0 || data.failedPayments > 0) && (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {data.pendingApprovals > 0 && (
            <Link
              to="/admin/drivers?status=pending"
              className="flex items-center justify-between gap-3 rounded-[14px] border border-amber-300 bg-[#FFF8E1] px-4 py-3 text-xs transition hover:border-amber-400"
            >
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-4.5 w-4.5 shrink-0 text-[#B45309]" />
                <div>
                  <p className="font-bold text-[#14213D]">KYC Reviews Pending</p>
                  <p className="text-[11px] text-amber-800">{data.pendingApprovals} waiting approval</p>
                </div>
              </div>
              <span className="font-extrabold tabular-nums text-[#14213D]">{data.pendingApprovals} →</span>
            </Link>
          )}
          {pendingPayouts > 0 && (
            <Link
              to="/admin/settlements?tab=payouts"
              className="flex items-center justify-between gap-3 rounded-[14px] border border-emerald-200 bg-[#ECFDF5] px-4 py-3 text-xs transition hover:border-emerald-300"
            >
              <div className="flex items-center gap-2.5">
                <Wallet className="h-4.5 w-4.5 shrink-0 text-[#1E7F4F]" />
                <div>
                  <p className="font-bold text-[#14213D]">Payout Requests</p>
                  <p className="text-[11px] text-[#1E7F4F]">{pendingPayouts} drivers waiting</p>
                </div>
              </div>
              <span className="font-extrabold tabular-nums text-[#1E7F4F]">{pendingPayouts} →</span>
            </Link>
          )}
          {refundPending > 0 && (
            <Link
              to="/admin/payments?status=refund_pending"
              className="flex items-center justify-between gap-3 rounded-[14px] border border-amber-300 bg-amber-50 px-4 py-3 text-xs transition hover:border-amber-400"
            >
              <div className="flex items-center gap-2.5">
                <CreditCard className="h-4.5 w-4.5 shrink-0 text-amber-700" />
                <div>
                  <p className="font-bold text-[#14213D]">Refunds Pending</p>
                  <p className="text-[11px] text-amber-800">{refundPending} require retry/mark</p>
                </div>
              </div>
              <span className="font-extrabold tabular-nums text-[#14213D]">{refundPending} →</span>
            </Link>
          )}
          {data.failedPayments > 0 && (
            <Link
              to="/admin/payments?status=failed"
              className="flex items-center justify-between gap-3 rounded-[14px] border border-red-200 bg-red-50 px-4 py-3 text-xs transition hover:border-red-300"
            >
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-4.5 w-4.5 shrink-0 text-[#B3261E]" />
                <div>
                  <p className="font-bold text-[#14213D]">Failed Payments</p>
                  <p className="text-[11px] text-[#B3261E]">{data.failedPayments} failed attempts</p>
                </div>
              </div>
              <span className="font-extrabold tabular-nums text-[#B3261E]">{data.failedPayments} →</span>
            </Link>
          )}
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Link to="/admin/bookings" className="block">
          <Card className="h-full rounded-[14px] border-slate-200/90 p-4 transition hover:border-slate-300">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">Total Bookings</p>
              <ClipboardList className="h-4 w-4 text-slate-400" />
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-[#14213D]">
              {data.totalBookings}
            </p>
          </Card>
        </Link>

        <Link to="/admin/payments" className="block">
          <Card className="h-full rounded-[14px] border-slate-200/90 p-4 transition hover:border-slate-300">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">Gross Collection</p>
              <IndianRupee className="h-4 w-4 text-slate-400" />
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-[#14213D]">
              {formatInr(data.grossCollectionPaise)}
            </p>
          </Card>
        </Link>

        <Card className="rounded-[14px] border-slate-200/90 p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Platform Markup</p>
            <TrendingUp className="h-4 w-4 text-[#1E7F4F]" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-[#1E7F4F]">
            {formatInr(data.platformMarkupPaise)}
          </p>
        </Card>

        <Link to="/admin/settlements" className="block">
          <Card className="h-full rounded-[14px] border-slate-200/90 p-4 transition hover:border-slate-300">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">Net Settlement</p>
              <Wallet className="h-4 w-4 text-slate-400" />
            </div>
            <p
              className={`mt-1.5 text-2xl font-extrabold tabular-nums ${
                data.netSettlementDuePaise > 0
                  ? 'text-[#1E7F4F]'
                  : data.netSettlementDuePaise < 0
                    ? 'text-[#B3261E]'
                    : 'text-[#14213D]'
              }`}
            >
              {formatInr(data.netSettlementDuePaise)}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] font-semibold">
              <span className="inline-flex items-center gap-0.5 text-[#1E7F4F]">
                <ArrowUpRight className="h-3 w-3" />
                Pay: {formatInr(adminOwes)}
              </span>
              <span className="inline-flex items-center gap-0.5 text-[#B3261E]">
                <ArrowDownLeft className="h-3 w-3" />
                Due: {formatInr(driversOwe)}
              </span>
            </div>
          </Card>
        </Link>

        <Link to="/admin/live-drivers" className="block">
          <Card className="h-full rounded-[14px] border-slate-200/90 p-4 transition hover:border-[#1E7F4F]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">Live Fleet Drivers</p>
              <Car className="h-4 w-4 text-[#1E7F4F]" />
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-[#14213D]">
              {data.activeDrivers}{' '}
              <span className="text-xs font-normal text-slate-500">/ {data.totalDrivers}</span>
            </p>
          </Card>
        </Link>

        <Link to="/admin/customers" className="block">
          <Card className="h-full rounded-[14px] border-slate-200/90 p-4 transition hover:border-slate-300">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">Customers</p>
              <Users className="h-4 w-4 text-slate-400" />
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-[#14213D]">
              {data.totalCustomers}
            </p>
          </Card>
        </Link>

        <Link to="/admin/settlements?tab=payouts" className="block">
          <Card className="h-full rounded-[14px] border-slate-200/90 p-4 transition hover:border-slate-300">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">Payout Queue</p>
              <Wallet className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-amber-700">
              {pendingPayouts}
            </p>
          </Card>
        </Link>

        <Link to="/admin/drivers?status=pending" className="block">
          <Card className="h-full rounded-[14px] border-slate-200/90 p-4 transition hover:border-slate-300">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">KYC Queue</p>
              <ShieldCheck className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-amber-700">
              {data.pendingApprovals}
            </p>
          </Card>
        </Link>
      </div>

      {/* Bookings by Status (clickable shortcuts) */}
      <Card className="rounded-[16px] border-slate-200/90 p-4">
        <h2 className="mb-3 text-sm font-bold text-[#14213D]">Bookings by Status</h2>
        <div className="flex flex-wrap gap-2">
          {data.bookingsByStatus.map((s) => (
            <Link
              key={s.status}
              to={`/admin/bookings?status=${s.status}`}
              className="flex items-center gap-2 rounded-[10px] border border-slate-200 bg-[#F6F7F9] px-3 py-1.5 text-xs transition hover:border-[#14213D]"
            >
              <StatusBadge status={s.status} />
              <span className="font-bold tabular-nums text-[#14213D]">{s.count}</span>
            </Link>
          ))}
        </div>
      </Card>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="rounded-[16px] border-slate-200/90 p-4">
          <h2 className="mb-4 text-sm font-bold text-[#14213D]">Daily Revenue (₹)</h2>
          <div className="h-60 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyChartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip />
                <Bar dataKey="gross" name="Gross (₹)" fill="#14213D" radius={[4, 4, 0, 0]} />
                <Bar dataKey="markup" name="Markup (₹)" fill="#F4B400" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="rounded-[16px] border-slate-200/90 p-4">
          <h2 className="mb-4 text-sm font-bold text-[#14213D]">Monthly Revenue (₹)</h2>
          <div className="h-60 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip />
                <Bar dataKey="gross" name="Gross (₹)" fill="#14213D" radius={[4, 4, 0, 0]} />
                <Bar dataKey="markup" name="Markup (₹)" fill="#1E7F4F" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </div>
  );
}

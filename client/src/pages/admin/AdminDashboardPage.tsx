import { useQuery } from '@tanstack/react-query';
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin Dashboard"
        subtitle="Live platform metrics, pending approvals, failed payments, and revenue charts."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <p className="text-xs font-medium text-slate-500">Total Bookings</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#14213D]">
            {data.totalBookings}
          </p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500">Gross Collection</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#14213D]">
            {formatInr(data.grossCollectionPaise)}
          </p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500">Platform Markup (Paid)</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#1E7F4F]">
            {formatInr(data.platformMarkupPaise)}
          </p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500">Net Settlement Due</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#14213D]">
            {formatInr(data.netSettlementDuePaise)}
          </p>
        </Card>
        <Link to="/admin/drivers" className="block">
          <Card className="hover:border-[#14213D] transition-colors">
            <p className="text-xs font-medium text-slate-500">Pending Driver Approvals</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700">
              {data.pendingApprovals}
            </p>
          </Card>
        </Link>
        <Link to="/admin/payments" className="block">
          <Card className="hover:border-[#14213D] transition-colors">
            <p className="text-xs font-medium text-slate-500">Failed Payments</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[#B3261E]">
              {data.failedPayments}
            </p>
          </Card>
        </Link>
        <Card>
          <p className="text-xs font-medium text-slate-500">Active Approved Drivers</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#14213D]">
            {data.activeDrivers}{' '}
            <span className="text-sm font-normal text-slate-500">/ {data.totalDrivers}</span>
          </p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500">Registered Customers</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#14213D]">
            {data.totalCustomers}
          </p>
        </Card>
      </div>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-[#14213D]">Bookings by Status</h2>
        <div className="flex flex-wrap gap-3">
          {data.bookingsByStatus.map((s) => (
            <div
              key={s.status}
              className="flex items-center gap-2 rounded-[8px] border border-slate-200 bg-[#F6F7F9] px-3 py-2 text-xs"
            >
              <StatusBadge status={s.status} />
              <span className="font-bold tabular-nums text-[#14213D]">{s.count}</span>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 text-sm font-semibold text-[#14213D]">Daily Revenue (₹)</h2>
          <div className="h-64">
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

        <Card>
          <h2 className="mb-4 text-sm font-semibold text-[#14213D]">Monthly Revenue (₹)</h2>
          <div className="h-64">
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

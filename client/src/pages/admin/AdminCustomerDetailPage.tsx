import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Calendar, Mail, MapPin, Phone } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  LoadingSpinner,
  NumberPlate,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { Booking, Car, Payment, User } from '@/types/api.types';
import { formatDate, formatDateTime, formatInr } from '@/utils/format';

export function AdminCustomerDetailPage() {
  const { customerId } = useParams<{ customerId: string }>();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-customer-details', customerId],
    enabled: Boolean(customerId),
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: {
          user: User;
          profile: { defaultAddress?: string } | null;
          cars: Car[];
          bookings: Booking[];
          payments: Payment[];
        };
      }>(`/admin/customers/${customerId}`);
      return res.data.data;
    },
  });

  const toggleBlock = useMutation({
    mutationFn: async (block: boolean) => {
      await api.post(`/admin/customers/${customerId}/${block ? 'block' : 'unblock'}`);
    },
    onSuccess: () => {
      showToast('Customer status updated.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-customer-details', customerId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-customers'] });
    },
  });

  if (isLoading) return <LoadingSpinner label="Loading customer details..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;
  if (!data) return null;

  const { user, profile, cars, bookings, payments } = data;

  const completedCount = bookings.filter((b) => ['PAID', 'SETTLED'].includes(b.status)).length;
  const totalSpentPaise = payments
    .filter((p) => p.status === 'paid' && p.type !== 'refund')
    .reduce((sum, p) => sum + p.amountPaise, 0);

  const bookingColumns: ColumnDef<Booking>[] = [
    {
      key: 'code',
      header: 'Booking',
      render: (b) => (
        <div>
          <span className="font-mono text-xs font-bold text-[#14213D]">{b.bookingCode}</span>
          <p className="text-[11px] uppercase text-slate-500">{b.tripType}</p>
        </div>
      ),
    },
    {
      key: 'driver',
      header: 'Driver',
      render: (b) => {
        const drv = typeof b.driverId === 'object' ? b.driverId : null;
        return <span className="text-xs font-medium text-[#14213D]">{drv?.name ?? '—'}</span>;
      },
    },
    {
      key: 'date',
      header: 'Pickup',
      render: (b) => <span className="text-xs text-slate-600">{formatDateTime(b.startTime)}</span>,
    },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      render: (b) => <span className="font-semibold tabular-nums">{formatInr(b.totalPaise)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (b) => <StatusBadge status={b.status} />,
    },
  ];

  const paymentColumns: ColumnDef<Payment>[] = [
    {
      key: 'ref',
      header: 'Reference',
      render: (p) => <span className="font-mono text-xs">{p.transactionRef}</span>,
    },
    {
      key: 'type',
      header: 'Type / Mode',
      render: (p) => (
        <span className="text-xs uppercase">
          {p.type} • {p.mode}
        </span>
      ),
    },
    {
      key: 'date',
      header: 'Date',
      render: (p) => <span className="text-xs text-slate-600">{formatDateTime(p.createdAt)}</span>,
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (p) => <span className="font-bold tabular-nums">{formatInr(p.amountPaise)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (p) => <StatusBadge status={p.status} />,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link
          to="/admin/customers"
          className="inline-flex items-center gap-1.5 rounded-[6px] border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-[#14213D] hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All Customers
        </Link>
        <span>/</span>
        <span className="font-semibold text-[#14213D]">{user.name}</span>
      </div>

      {/* Hero Banner */}
      <Card className="overflow-hidden p-0">
        <div className="bg-[#14213D] px-5 py-4 text-white">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <Avatar name={user.name} size="lg" className="border-2 border-[#F4B400]" />
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-bold text-white sm:text-2xl">{user.name}</h1>
                  <StatusBadge status={user.isBlocked ? 'rejected' : 'approved'} />
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/80">
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5 text-[#F4B400]" />
                    {user.phone}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Mail className="h-3.5 w-3.5 text-[#F4B400]" />
                    {user.email}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-[#F4B400]" />
                    Joined {formatDate(user.createdAt)}
                  </span>
                  {profile?.defaultAddress && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-[#F4B400]" />
                      {profile.defaultAddress}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <Button
              size="sm"
              variant={user.isBlocked ? 'primary' : 'danger'}
              disabled={toggleBlock.isPending}
              onClick={() => toggleBlock.mutate(!user.isBlocked)}
            >
              {user.isBlocked ? 'Unblock Customer' : 'Block Customer'}
            </Button>
          </div>
        </div>

        <div className="grid divide-y divide-slate-100 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">Total Bookings</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-[#14213D]">{bookings.length}</p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">Completed Trips</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-[#1E7F4F]">{completedCount}</p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">Total Paid</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-[#14213D]">
              {formatInr(totalSpentPaise)}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">Registered Cars</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-[#14213D]">{cars.length}</p>
          </div>
        </div>
      </Card>

      <div className="space-y-3">
        <h2 className="text-lg font-bold text-[#14213D]">Registered Cars ({cars.length})</h2>
        {cars.length === 0 ? (
          <EmptyState title="No cars" description="Customer has not registered any cars." />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cars.map((car) => (
              <Card key={car._id} className="space-y-2">
                {car.photoPath && (
                  <img
                    src={getPrivateUploadUrl(car.photoPath)}
                    alt={`${car.make} ${car.modelName}`}
                    className="h-28 w-full rounded-[8px] border object-cover"
                  />
                )}
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-[#14213D]">
                      {car.make} {car.modelName}
                    </p>
                    <p className="text-xs capitalize text-slate-500">
                      {car.fuel} • {car.transmission}
                    </p>
                  </div>
                  <NumberPlate value={car.registrationNumber} />
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-bold text-[#14213D]">Bookings ({bookings.length})</h2>
        {bookings.length === 0 ? (
          <EmptyState title="No bookings" description="No bookings created by this customer." />
        ) : (
          <DataTable data={bookings} columns={bookingColumns} keyExtractor={(b) => b._id} />
        )}
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-bold text-[#14213D]">Payments ({payments.length})</h2>
        {payments.length === 0 ? (
          <EmptyState title="No payments" description="No payment transactions yet." />
        ) : (
          <DataTable data={payments} columns={paymentColumns} keyExtractor={(p) => p._id} />
        )}
      </div>
    </div>
  );
}

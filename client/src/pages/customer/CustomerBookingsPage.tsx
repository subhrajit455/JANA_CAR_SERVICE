import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Pagination } from '@/components/ui/Pagination';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  LoadingSpinner,
  NumberPlate,
  PageHeader,
  StatusBadge,
} from '@/components/ui/Primitives';
import { usePagination } from '@/hooks/usePagination';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { Booking } from '@/types/api.types';
import { formatDateTime, formatInr } from '@/utils/format';

export function CustomerBookingsPage() {
  const { data: bookings = [], isLoading, error } = useQuery({
    queryKey: ['customer-bookings'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Booking[] }>('/bookings');
      return res.data.data;
    },
    refetchInterval: 10000,
  });

  const {
    page,
    setPage,
    pageSize,
    setPageSize,
    totalItems,
    totalPages,
    paginatedItems: paginatedBookings,
  } = usePagination(bookings, 6);

  if (isLoading) return <LoadingSpinner label="Loading bookings..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;

  return (
    <div className="space-y-4">
      <PageHeader
        title="My Bookings"
        subtitle="Track active rides, OTPs, payments, and past trips."
        action={
          <Link to="/customer/search">
            <Button size="sm">Book Driver</Button>
          </Link>
        }
      />

      {bookings.length === 0 ? (
        <EmptyState
          title="No bookings yet"
          description="Search nearby drivers to book your first trip."
          action={
            <Link to="/customer/search">
              <Button>Find a Driver</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {paginatedBookings.map((b) => (
            <Card key={b._id} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-[#14213D]">
                    {b.bookingCode}
                  </span>
                  <span className="rounded bg-[#F6F7F9] px-2 py-0.5 text-xs font-semibold uppercase text-slate-600">
                    {b.tripType}
                  </span>
                </div>
                <StatusBadge status={b.status} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                <div className="flex items-center gap-3">
                  <Avatar
                    name={b.driver?.name}
                    src={getPrivateUploadUrl(b.driver?.photoPath)}
                    size="sm"
                  />
                  <div className="space-y-1">
                    <p className="font-semibold text-[#14213D]">
                      Driver: {b.driver?.name}
                    </p>
                    <p className="text-xs text-slate-600">
                      {formatDateTime(b.startTime)} • {b.pickupAddress} → {b.dropAddress}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {b.otpCode && ['CONFIRMED', 'ACCEPTED', 'STARTED'].includes(b.status) && (
                    <NumberPlate value={b.otpCode} variant="otp" label="Start OTP" />
                  )}
                  <div className="text-right">
                    <p className="text-xs text-slate-500">Total</p>
                    <p className="font-bold tabular-nums text-[#14213D]">
                      {formatInr(b.totalPaise + b.extraChargePaise)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex justify-end border-t border-slate-100 pt-2">
                <Link to={`/customer/bookings/${b._id}`}>
                  <Button size="sm" variant={b.status === 'PENDING_PAYMENT' || b.status === 'ENDED' ? 'primary' : 'outline'}>
                    {b.status === 'PENDING_PAYMENT'
                      ? 'Pay Advance'
                      : b.status === 'ENDED'
                        ? 'Pay Balance'
                        : 'View Live / Details'}
                  </Button>
                </Link>
              </div>
            </Card>
          ))}

          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      )}
    </div>
  );
}

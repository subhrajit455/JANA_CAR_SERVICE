import { useQuery } from '@tanstack/react-query';
import { ChevronRight, KeyRound, Plus, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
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
  StatusBadge,
} from '@/components/ui/Primitives';
import { usePagination } from '@/hooks/usePagination';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { Booking } from '@/types/api.types';
import { formatDateTime, formatInr } from '@/utils/format';

type BookingFilter = 'all' | 'active' | 'completed';

const ACTIVE_STATUSES = ['PENDING_PAYMENT', 'CONFIRMED', 'ACCEPTED', 'STARTED', 'ENDED'];

export function CustomerBookingsPage() {
  const [filter, setFilter] = useState<BookingFilter>('all');

  const { data: bookings = [], isLoading, error } = useQuery({
    queryKey: ['customer-bookings'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Booking[] }>('/bookings');
      return res.data.data;
    },
    refetchInterval: 10000,
  });

  const filteredBookings = useMemo(() => {
    if (filter === 'active') {
      return bookings.filter((b) => ACTIVE_STATUSES.includes(b.status));
    }
    if (filter === 'completed') {
      return bookings.filter((b) => !ACTIVE_STATUSES.includes(b.status));
    }
    return bookings;
  }, [bookings, filter]);

  const {
    page,
    setPage,
    pageSize,
    setPageSize,
    totalItems,
    totalPages,
    paginatedItems: paginatedBookings,
  } = usePagination(filteredBookings, 5);

  if (isLoading) return <LoadingSpinner label="Loading bookings..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;

  const activeCount = bookings.filter((b) => ACTIVE_STATUSES.includes(b.status)).length;
  const pastCount = bookings.length - activeCount;

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      {/* Compact Header matching My Cars & Saved Places */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-[#14213D] sm:text-2xl">My Bookings</h1>
            <span className="rounded-full bg-[#14213D]/10 px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#14213D]">
              {bookings.length}
            </span>
          </div>
          <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">
            Track active rides, start OTPs, payments, and completed trips.
          </p>
        </div>

        <Link to="/customer/search" className="shrink-0">
          <Button size="sm" className="min-h-[38px] gap-1.5 rounded-[10px] px-3.5 font-bold">
            <Plus className="h-4 w-4" />
            Book Driver
          </Button>
        </Link>
      </div>

      {/* Filter Pills */}
      {bookings.length > 0 && (
        <div className="grid grid-cols-3 gap-1.5 rounded-[10px] border border-slate-200 bg-white p-1">
          {(
            [
              { key: 'all', label: `All (${bookings.length})` },
              { key: 'active', label: `Active (${activeCount})` },
              { key: 'completed', label: `Past (${pastCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setFilter(tab.key);
                setPage(1);
              }}
              className={`min-h-[36px] rounded-[8px] px-2 text-xs font-semibold transition ${
                filter === tab.key
                  ? 'bg-[#14213D] text-white'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-[#14213D]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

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
      ) : filteredBookings.length === 0 ? (
        <EmptyState
          title="No trips in this filter"
          description="Switch tabs above to view your other bookings."
        />
      ) : (
        <div className="space-y-3.5">
          {paginatedBookings.map((b) => {
            const actionNeeded = b.status === 'PENDING_PAYMENT' || b.status === 'ENDED';
            const showOtp = Boolean(
              b.otpCode && ['CONFIRMED', 'ACCEPTED', 'STARTED'].includes(b.status),
            );
            return (
              <Link
                key={b._id}
                to={`/customer/bookings/${b._id}`}
                className="block rounded-[14px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14213D]"
              >
                <Card className="space-y-3 rounded-[14px] border-slate-200/90 p-4 shadow-xs transition hover:border-[#14213D]/35 hover:shadow-sm">
                {/* Row 1: Booking code + Trip type on left, Status on right */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <span className="font-mono font-bold text-[#14213D]">{b.bookingCode}</span>
                    <span>•</span>
                    <span className="font-semibold uppercase tracking-wide">{b.tripType}</span>
                  </div>
                  <StatusBadge status={b.status} />
                </div>

                {/* Row 2: Driver info + Date on left, Fare on right */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar
                      name={b.driver?.name}
                      src={getPrivateUploadUrl(b.driver?.photoPath)}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <p className="truncate text-sm font-bold text-[#14213D]">
                          {b.driver?.name}
                        </p>
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#1E7F4F]" />
                      </div>
                      <p className="text-xs text-slate-500">{formatDateTime(b.startTime)}</p>
                    </div>
                  </div>

                  <p className="shrink-0 text-base font-bold tabular-nums text-[#14213D]">
                    {formatInr(b.totalPaise + b.extraChargePaise)}
                  </p>
                </div>

                {/* Row 3: Clean Route Spine */}
                <div className="flex items-stretch gap-2.5 rounded-[10px] bg-[#F6F7F9] px-3 py-2.5">
                  <div className="flex flex-col items-center py-1">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#1E7F4F]" />
                    <span className="my-1 flex-1 border-l-2 border-dashed border-slate-300" />
                    <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#E11D48]" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2 text-[13px] leading-snug">
                    <p className="line-clamp-2 font-medium text-[#14213D] sm:line-clamp-1">
                      {b.pickupAddress}
                    </p>
                    <p className="line-clamp-2 font-medium text-[#14213D] sm:line-clamp-1">
                      {b.dropAddress}
                    </p>
                  </div>
                </div>

                {/* Optional active Start OTP Strip */}
                {showOtp && b.otpCode && (
                  <div className="flex items-center justify-between gap-2 rounded-[10px] border border-[#F4B400]/60 bg-[#F4B400]/10 px-3 py-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-[#14213D]">
                      <KeyRound className="h-3.5 w-3.5" />
                      Start Trip OTP
                    </span>
                    <NumberPlate value={b.otpCode} variant="otp" />
                  </div>
                )}

                {/* Row 4: Car badge + Action */}
                <div className="flex items-center justify-between gap-2.5 border-t border-slate-100 pt-2.5">
                  <div className="min-w-0">
                    {b.carId && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <NumberPlate value={b.carId.registrationNumber} />
                        <span className="hidden text-xs text-slate-500 sm:inline">
                          {b.carId.make} {b.carId.modelName}
                        </span>
                      </div>
                    )}
                  </div>

                  <span
                    className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
                      actionNeeded
                        ? 'bg-[#F4B400] text-[#14213D]'
                        : 'border border-slate-300 bg-white text-[#14213D]'
                    }`}
                  >
                    {b.status === 'PENDING_PAYMENT'
                      ? 'Pay Advance'
                      : b.status === 'ENDED'
                        ? 'Pay Balance'
                        : 'Track Trip'}
                    <ChevronRight className="h-4 w-4" />
                  </span>
                </div>
              </Card>
              </Link>
            );
          })}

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

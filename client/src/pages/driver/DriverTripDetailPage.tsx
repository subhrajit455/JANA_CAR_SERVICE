import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Clock,
  Compass,
  Navigation,
  Phone,
  Star,
  Wallet,
} from 'lucide-react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { MapPicker } from '@/components/shared/MapPicker';
import {
  Avatar,
  Button,
  Card,
  ErrorAlert,
  LoadingSpinner,
  NumberPlate,
  StatusBadge,
  Stepper,
} from '@/components/ui/Primitives';
import { api, extractApiError } from '@/services/api';
import type { Booking } from '@/types/api.types';
import { buildGoogleMapsDirectionsUrl, formatDateTime, formatInr } from '@/utils/format';

const DRIVER_TRIP_STEPS = ['Accepted', 'Started', 'Ended', 'Paid', 'Settled'];

function getDriverTimelineIndex(status: Booking['status']): number {
  if (status === 'ACCEPTED') return 1;
  if (status === 'STARTED') return 2;
  if (status === 'ENDED') return 3;
  if (status === 'PAID') return 4;
  if (status === 'SETTLED') return DRIVER_TRIP_STEPS.length;
  return -1;
}

function formatDurationMinutes(start?: string, end?: string): string | null {
  if (!start || !end) return null;
  const diffMin = Math.max(1, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000));
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hrs === 0) return `${mins} min`;
  return mins === 0 ? `${hrs}h` : `${hrs}h ${mins}m`;
}

export function DriverTripDetailPage() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const location = useLocation();
  const navigate = useNavigate();

  const navState = (location.state as { returnTo?: string } | null) ?? null;

  const { data: booking, isLoading, error } = useQuery({
    queryKey: ['driver-trip-detail', bookingId],
    enabled: Boolean(bookingId),
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Booking }>(`/bookings/${bookingId}`);
      return res.data.data;
    },
  });

  const handleBack = () => {
    if (navState?.returnTo) {
      navigate(navState.returnTo);
      return;
    }
    navigate('/driver/ledger');
  };

  if (isLoading) return <LoadingSpinner label="Loading trip details..." />;
  if (error) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Button size="sm" variant="outline" onClick={handleBack}>
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>
        <ErrorAlert message={extractApiError(error)} />
      </div>
    );
  }
  if (!booking) return null;

  const cust = typeof booking.customerId === 'object' ? booking.customerId : null;
  const timelineIdx = getDriverTimelineIndex(booking.status);
  const totalEarningPaise = booking.driverChargePaise + booking.extraChargePaise;
  const amountDuePaise = booking.amountDuePaise ?? 0;
  const actualDuration = formatDurationMinutes(booking.actualStartTime, booking.actualEndTime);

  const pickupLat = booking.pickupLocation.coordinates[1];
  const pickupLng = booking.pickupLocation.coordinates[0];
  const dropLat = booking.dropLocation.coordinates[1];
  const dropLng = booking.dropLocation.coordinates[0];
  const navUrl = buildGoogleMapsDirectionsUrl({
    pickupAddress: booking.pickupAddress,
    pickupLat,
    pickupLng,
    dropAddress: booking.dropAddress,
    dropLat,
    dropLng,
  });

  const canCallCustomer =
    Boolean(cust?.phone) && ['ACCEPTED', 'STARTED', 'ENDED'].includes(booking.status);

  return (
    <div className="mx-auto max-w-3xl space-y-3.5 pb-6">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Go back"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-slate-200 bg-white text-[#14213D] shadow-2xs transition hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate font-mono text-lg font-bold leading-tight text-[#14213D]">
              {booking.bookingCode}
            </h1>
            <p className="truncate text-xs text-slate-500">
              <span className="font-semibold uppercase">{booking.tripType}</span> •{' '}
              {formatDateTime(booking.startTime)}
            </p>
          </div>
        </div>
        <StatusBadge status={booking.status} />
      </div>

      {/* Car & Progress Timeline */}
      <Card className="space-y-4 rounded-[16px] border-slate-200/90 p-4 shadow-xs">
        {booking.carId && (
          <div
            className={`flex items-center justify-between gap-2 ${
              timelineIdx >= 0 ? 'border-b border-slate-100 pb-3' : ''
            }`}
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[#14213D]">
                {booking.carId.make} {booking.carId.modelName}
              </p>
              <p className="text-xs capitalize text-slate-500">
                {booking.carId.fuel} • {booking.carId.transmission}
              </p>
            </div>
            <NumberPlate value={booking.carId.registrationNumber} />
          </div>
        )}

        {timelineIdx >= 0 && <Stepper steps={DRIVER_TRIP_STEPS} currentStep={timelineIdx} />}
      </Card>

      {/* Driver-Only Earning & Settlement Breakdown (No Markup Shown) */}
      <Card className="space-y-3 rounded-[16px] border-slate-200/90 p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[#14213D]" />
            <h2 className="text-sm font-bold text-[#14213D]">Your Earning &amp; Settlement</h2>
          </div>
          {booking.balanceMode && (
            <span className="rounded-full bg-[#F6F7F9] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#14213D]">
              Balance via {booking.balanceMode === 'qr' ? 'UPI QR' : 'Cash OTP'}
            </span>
          )}
        </div>

        <div className="divide-y divide-slate-100 rounded-[12px] border border-slate-100 bg-[#F6F7F9]/75 px-3.5 text-xs">
          <div className="flex items-center justify-between py-2.5">
            <span className="text-slate-600">
              Base / Route Earning
              {booking.distanceKm && booking.distanceKm > 0 ? ` (${booking.distanceKm} km)` : ''}
            </span>
            <span className="font-semibold tabular-nums text-[#14213D]">
              {formatInr(booking.driverChargePaise)}
            </span>
          </div>

          {booking.extraChargePaise > 0 && (
            <div className="flex items-center justify-between py-2.5">
              <span className="text-slate-600">
                Extra Hours ({booking.extraHours}h)
              </span>
              <span className="font-semibold tabular-nums text-[#14213D]">
                +{formatInr(booking.extraChargePaise)}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between py-2.5">
            <span className="font-bold text-[#14213D]">Total Trip Earning</span>
            <span className="text-sm font-bold tabular-nums text-[#1E7F4F]">
              {formatInr(totalEarningPaise)}
            </span>
          </div>

          <div className="flex items-center justify-between py-2.5">
            <span className="text-slate-600">Customer Balance Collected</span>
            <span className="font-semibold tabular-nums text-[#14213D]">
              {formatInr(booking.balancePaise)}
            </span>
          </div>

          <div className="flex items-center justify-between py-2.5">
            <span className="font-bold text-[#14213D]">
              {amountDuePaise >= 0 ? 'Receivable from Admin' : 'Payable to Admin'}
            </span>
            <span
              className={`text-sm font-bold tabular-nums ${
                amountDuePaise >= 0 ? 'text-[#1E7F4F]' : 'text-[#B3261E]'
              }`}
            >
              {amountDuePaise >= 0 ? '+' : ''}
              {formatInr(Math.abs(amountDuePaise))}
            </span>
          </div>
        </div>
      </Card>

      {/* Customer & Timing Details */}
      <Card className="space-y-3 rounded-[16px] border-slate-200/90 p-4 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar name={cust?.name ?? 'Customer'} size="md" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[#14213D]">
                {cust?.name ?? 'Customer'}
              </p>
              <p className="text-xs text-slate-500">
                Booked {booking.bookedHours}h{actualDuration ? ` · Actual ${actualDuration}` : ''}
              </p>
            </div>
          </div>

          {canCallCustomer && cust?.phone && (
            <a
              href={`tel:${cust.phone}`}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-[10px] bg-[#1E7F4F] px-3 text-xs font-bold text-white shadow-2xs"
            >
              <Phone className="h-3.5 w-3.5" />
              Call
            </a>
          )}
        </div>

        {(booking.actualStartTime || booking.actualEndTime) && (
          <div className="grid grid-cols-2 gap-2 rounded-[10px] bg-[#F6F7F9] p-2.5 text-xs">
            <div>
              <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                <Clock className="h-3 w-3" />
                Started At
              </p>
              <p className="mt-0.5 font-semibold text-[#14213D]">
                {booking.actualStartTime ? formatDateTime(booking.actualStartTime) : '—'}
              </p>
            </div>
            <div>
              <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                <Clock className="h-3 w-3" />
                Ended At
              </p>
              <p className="mt-0.5 font-semibold text-[#14213D]">
                {booking.actualEndTime ? formatDateTime(booking.actualEndTime) : '—'}
              </p>
            </div>
          </div>
        )}
      </Card>

      {/* Route & Map Card */}
      <Card className="space-y-3 rounded-[16px] border-slate-200/90 p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Compass className="h-4 w-4 text-[#14213D]" />
            <h2 className="text-sm font-bold text-[#14213D]">Route &amp; Map</h2>
          </div>
          <a
            href={navUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-[8px] border border-slate-200 bg-[#F6F7F9] px-2.5 py-1 text-xs font-semibold text-[#14213D] hover:bg-slate-100"
          >
            <Navigation className="h-3.5 w-3.5" />
            Directions
          </a>
        </div>

        <div className="flex items-stretch gap-2.5 rounded-[12px] bg-[#F6F7F9] p-3 text-xs">
          <div className="flex flex-col items-center py-1">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#1E7F4F]" />
            <span className="my-1 flex-1 border-l-2 border-dashed border-slate-300" />
            <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#E11D48]" />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <p className="text-[10px] font-bold uppercase text-slate-400">Pickup</p>
              <p className="font-semibold text-[#14213D]">{booking.pickupAddress}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase text-slate-400">Drop</p>
              <p className="font-semibold text-[#14213D]">{booking.dropAddress}</p>
            </div>
          </div>
        </div>

        <MapPicker
          lat={pickupLat}
          lng={pickupLng}
          secondaryPoint={{ lat: dropLat, lng: dropLng }}
          primaryLabel="Pickup"
          secondaryLabel="Drop"
          heightClass="h-52"
        />
      </Card>

      {/* Customer Review (if submitted) */}
      {booking.review && (
        <Card className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border-[#1E7F4F]/25 bg-[#ECFDF5]/60 p-4 shadow-xs">
          <div>
            <p className="text-xs font-bold text-[#14213D]">Customer Rating</p>
            {booking.review.comment && (
              <p className="mt-0.5 text-xs text-slate-700">&ldquo;{booking.review.comment}&rdquo;</p>
            )}
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-bold text-[#14213D]">
            <Star className="h-3.5 w-3.5 fill-[#F4B400] text-[#F4B400]" />
            {booking.review.rating} / 5
          </span>
        </Card>
      )}
    </div>
  );
}

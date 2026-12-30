import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarCheck,
  CheckCircle2,
  Clock,
  MapPin,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { NotificationBell } from '@/components/shared/NotificationBell';
import {
  Avatar,
  Button,
  Card,
  ErrorAlert,
  PriceBreakdown,
  Skeleton,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { Car, NearbyDriver, TripType } from '@/types/api.types';
import type { RideBookingDraft } from '@/types/map.types';
import { formatDate, formatInr } from '@/utils/format';
import { isFutureDateTime, loadRideDraft } from '@/utils/ride-draft';

interface PublicDriverDetails {
  driverId: string;
  name: string;
  photoPath: string;
  ratingAvg: number;
  ratingCount: number;
  completedTripsCount: number;
  area: string;
  city: string;
  district: string;
  isOnline: boolean;
  licenceVerified: boolean;
  memberSince: string;
  singleTripTotalPaise: number;
  roundTripTotalPaise: number;
  hourlyMinTotalPaise: number;
  minimumHours: number;
  advancePercent: number;
  recentReviews: Array<{
    _id: string;
    rating: number;
    comment: string;
    createdAt: string;
    customerName: string;
  }>;
}

interface DriverDetailLocationState {
  driver?: NearbyDriver;
  rideState?: RideBookingDraft;
  date?: string;
  time?: string;
  expectedHours?: number;
  selectedCarId?: string;
  tripTypeOverride?: TripType;
  pickupAddress?: string;
  dropAddress?: string;
  pickupCoords?: { lat: number; lng: number };
  dropCoords?: { lat: number; lng: number };
  returnTo?: string;
}

export function CustomerDriverDetailPage() {
  const { driverId } = useParams<{ driverId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();
  const navState = (location.state as DriverDetailLocationState | null) ?? null;
  const fallbackDraft = loadRideDraft();

  const [bookingError, setBookingError] = useState('');

  const { data: details, isLoading, error } = useQuery({
    queryKey: ['customer-driver-detail', driverId],
    enabled: Boolean(driverId),
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: PublicDriverDetails }>(
        `/customers/drivers/${driverId}`,
      );
      return res.data.data;
    },
  });

  const { data: cars = [] } = useQuery({
    queryKey: ['customer-cars'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Car[] }>('/customers/cars');
      return res.data.data;
    },
  });

  const activeCarId = navState?.selectedCarId || cars[0]?._id || '';
  const quotedDriver = navState?.driver;
  const activeDate = navState?.date || navState?.rideState?.travelDate || fallbackDraft.travelDate;
  const activeTime = navState?.time || navState?.rideState?.travelTime || fallbackDraft.travelTime;
  const activeHours = navState?.expectedHours || navState?.rideState?.expectedHours || fallbackDraft.expectedHours || 4;
  const apiTripType: TripType =
    navState?.tripTypeOverride ??
    (navState?.rideState?.tripType === 'Round-Trip'
      ? 'round'
      : navState?.rideState?.tripType === 'Hourly'
        ? 'hourly'
        : 'single');

  const pickupLabel =
    navState?.pickupAddress ||
    navState?.rideState?.pickupAddress ||
    fallbackDraft.pickupAddress ||
    'Selected Pickup';
  const dropLabel =
    navState?.dropAddress ||
    navState?.rideState?.destinationAddress ||
    fallbackDraft.destinationAddress ||
    'Selected Drop';
  const pickupCoords =
    navState?.pickupCoords ||
    navState?.rideState?.pickupCoordinates ||
    fallbackDraft.pickupCoordinates;
  const dropCoords =
    navState?.dropCoords ||
    navState?.rideState?.destinationCoordinates ||
    fallbackDraft.destinationCoordinates;

  const canBookDirectly = Boolean(
    quotedDriver &&
      activeCarId &&
      pickupCoords &&
      dropCoords &&
      isFutureDateTime(activeDate, activeTime, 1),
  );

  const createBookingMutation = useMutation({
    mutationFn: async () => {
      if (!driverId || !activeCarId || !pickupCoords || !dropCoords) {
        throw new Error('Select a car and pickup/drop location to continue.');
      }
      const res = await api.post<{ success: boolean; data: { _id: string } }>('/bookings', {
        driverId,
        carId: activeCarId,
        tripType: apiTripType,
        pickupAddress: pickupLabel,
        lat: pickupCoords.lat,
        lng: pickupCoords.lng,
        dropAddress: dropLabel,
        dropLat: dropCoords.lat,
        dropLng: dropCoords.lng,
        startTime: new Date(`${activeDate}T${activeTime}:00`).toISOString(),
        expectedHours: apiTripType === 'hourly' ? activeHours : apiTripType === 'round' ? 4 : 2,
      });
      return res.data.data;
    },
    onSuccess: (created) => {
      showToast('Booking created. Complete advance payment to confirm.', 'success');
      navigate(`/customer/bookings/${created._id}`);
    },
    onError: (err) => setBookingError(extractApiError(err)),
  });

  const handleBack = () => {
    if (navState?.returnTo) {
      navigate(navState.returnTo, { state: navState.rideState });
    } else {
      navigate(-1);
    }
  };

  return (
    <div
      className="mx-auto min-h-[100dvh] w-full max-w-md bg-[#F6F7F9] pb-8 md:max-w-[580px] md:shadow-lg"
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))',
      }}
    >
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#14213D] bg-[#14213D] px-3 py-2.5 text-white">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Go back"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-sm font-bold leading-tight">Driver Profile</h1>
            <p className="text-[11px] text-white/75">Verified Jana partner details</p>
          </div>
        </div>
        <div className="rounded-[8px] bg-white text-[#14213D]">
          <NotificationBell />
        </div>
      </header>

      <div className="space-y-3.5 p-3 sm:p-4">
        {error && <ErrorAlert message={extractApiError(error)} />}

        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-36 rounded-[12px]" />
            <Skeleton className="h-28 rounded-[12px]" />
            <Skeleton className="h-40 rounded-[12px]" />
          </div>
        ) : details ? (
          <>
            {/* Driver Identity & Stats */}
            <Card className="rounded-[12px] border-slate-200/90 p-4 shadow-sm">
              <div className="flex items-start gap-3">
                <Avatar
                  name={details.name}
                  src={getPrivateUploadUrl(details.photoPath)}
                  size="lg"
                  className="ring-2 ring-[#F4B400]/40"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <h2 className="text-base font-bold text-[#14213D]">{details.name}</h2>
                      <ShieldCheck
                        className="h-4 w-4 shrink-0 text-[#1E7F4F]"
                        aria-label="Verified Driver"
                      />
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        details.isOnline
                          ? 'bg-[#1E7F4F]/15 text-[#1E7F4F]'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {details.isOnline ? 'Online' : 'Offline'}
                    </span>
                  </div>

                  <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-600">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#14213D]" />
                    <span>
                      {details.area}, {details.city}
                      {quotedDriver ? ` · ${quotedDriver.distanceKm} km away` : ''}
                    </span>
                  </p>

                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#F4B400]/15 px-2 py-0.5 font-bold text-[#14213D]">
                      <Star className="h-3.5 w-3.5 fill-[#F4B400] text-[#F4B400]" />
                      {details.ratingAvg > 0 ? details.ratingAvg.toFixed(1) : 'New'} ({details.ratingCount})
                    </span>
                    {details.licenceVerified && (
                      <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#1E7F4F]/10 px-2 py-0.5 font-semibold text-[#1E7F4F]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Licence Active
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-3 divide-x divide-slate-200 rounded-[10px] border border-slate-200/80 bg-[#F6F7F9] py-2 text-center">
                <div className="px-2">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Trips</p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums text-[#14213D]">
                    {details.completedTripsCount}
                  </p>
                </div>
                <div className="px-2">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Member</p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums text-[#14213D]">
                    {new Date(details.memberSince).getFullYear()}
                  </p>
                </div>
                <div className="px-2">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Zone</p>
                  <p className="mt-0.5 truncate text-xs font-bold text-[#14213D]">
                    {details.city}
                  </p>
                </div>
              </div>

              <p className="mt-2.5 text-[11px] text-slate-500">
                Contact number is shared privately after advance booking confirmation.
              </p>
            </Card>

            {/* Quoted Fare for Selected Ride (when navigated from search/select-car) */}
            {quotedDriver && (
              <Card className="space-y-2.5 rounded-[12px] border-slate-200/90 p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#14213D]">Your Trip Quote</h3>
                  <span className="rounded-full bg-[#14213D]/10 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[#14213D]">
                    {apiTripType === 'single'
                      ? 'One-Way'
                      : apiTripType === 'round'
                        ? 'Round-Trip'
                        : `Hourly (${activeHours}h)`}
                  </span>
                </div>

                {bookingError && <ErrorAlert message={bookingError} />}

                <PriceBreakdown
                  totalPaise={quotedDriver.totalPaise}
                  advancePaise={quotedDriver.advancePaise}
                  balancePaise={quotedDriver.balancePaise}
                />

                {!activeCarId ? (
                  <div className="rounded-[8px] border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                    Add your car before booking.{' '}
                    <Link to="/customer/cars" className="font-bold underline">
                      Add Car
                    </Link>
                  </div>
                ) : (
                  <Button
                    type="button"
                    disabled={!canBookDirectly || createBookingMutation.isPending}
                    onClick={() => createBookingMutation.mutate()}
                    className="min-h-[42px] w-full rounded-[10px] font-bold"
                  >
                    {createBookingMutation.isPending
                      ? 'Creating Booking...'
                      : 'Book This Driver & Pay Advance'}
                  </Button>
                )}
              </Card>
            )}

            {/* Driver Standard Rates */}
            <Card className="space-y-2.5 rounded-[12px] border-slate-200/90 p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#14213D]">Standard Trip Fares</h3>
                <span className="text-[11px] text-slate-500">
                  {details.advancePercent}% advance at booking
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-[8px] border border-slate-200 bg-[#F6F7F9] p-2.5 text-center">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">One-Way</p>
                  <p className="mt-1 text-xs font-bold tabular-nums text-[#14213D]">
                    {formatInr(details.singleTripTotalPaise)}
                  </p>
                </div>
                <div className="rounded-[8px] border border-slate-200 bg-[#F6F7F9] p-2.5 text-center">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Round-Trip</p>
                  <p className="mt-1 text-xs font-bold tabular-nums text-[#14213D]">
                    {formatInr(details.roundTripTotalPaise)}
                  </p>
                </div>
                <div className="rounded-[8px] border border-slate-200 bg-[#F6F7F9] p-2.5 text-center">
                  <p className="inline-flex items-center gap-0.5 text-[10px] font-semibold uppercase text-slate-500">
                    <Clock className="h-2.5 w-2.5" />
                    {details.minimumHours}h Min
                  </p>
                  <p className="mt-1 text-xs font-bold tabular-nums text-[#14213D]">
                    {formatInr(details.hourlyMinTotalPaise)}
                  </p>
                </div>
              </div>
            </Card>

            {/* Recent Reviews */}
            <Card className="space-y-2.5 rounded-[12px] border-slate-200/90 p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#14213D]">Recent Customer Reviews</h3>
                <CalendarCheck className="h-4 w-4 text-slate-400" />
              </div>

              {details.recentReviews.length === 0 ? (
                <p className="py-3 text-center text-xs text-slate-500">
                  No written reviews yet for this driver.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {details.recentReviews.map((review) => (
                    <div key={review._id} className="space-y-1 py-2.5 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#14213D]">
                          {review.customerName}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-xs font-bold text-[#14213D]">
                          <Star className="h-3 w-3 fill-[#F4B400] text-[#F4B400]" />
                          {review.rating.toFixed(1)}
                        </span>
                      </div>
                      {review.comment && (
                        <p className="text-xs text-slate-600">{review.comment}</p>
                      )}
                      <p className="text-[10px] text-slate-400">{formatDate(review.createdAt)}</p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </>
        ) : null}
      </div>
    </div>
  );
}

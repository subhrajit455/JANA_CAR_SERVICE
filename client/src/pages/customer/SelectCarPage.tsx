import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Compass,
  MapPin,
  ShieldCheck,
  SlidersHorizontal,
  Star,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { NotificationBell } from '@/components/shared/NotificationBell';
import {
  Avatar,
  BottomSheet,
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  Input,
  Modal,
  NumberPlate,
  PriceBreakdown,
  Select,
  Skeleton,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { Car, NearbyDriver, TripType } from '@/types/api.types';
import type { RideBookingDraft } from '@/types/map.types';
import { formatInr } from '@/utils/format';
import {
  formatLocalDate,
  formatLocalTime,
  getDefaultFutureSchedule,
  hasValidCoords,
  isFutureDateTime,
  loadRideDraft,
  saveRideDraft,
} from '@/utils/ride-draft';

export function SelectCarPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();

  const rideState = useMemo(
    () => loadRideDraft(location.state as Partial<RideBookingDraft> | null),
    [location.state],
  );

  const initialSchedule = getDefaultFutureSchedule(60);
  const [date, setDate] = useState(rideState.travelDate || initialSchedule.date);
  const [time, setTime] = useState(rideState.travelTime || initialSchedule.time);
  const [expectedHours, setExpectedHours] = useState<number>(rideState.expectedHours || 4);
  const [selectedCarId, setSelectedCarId] = useState('');
  const [sortBy, setSortBy] = useState<'best_match' | 'nearest' | 'cheapest'>('nearest');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [maxTotalRupees, setMaxTotalRupees] = useState<number | ''>('');
  const [maxDistanceKm, setMaxDistanceKm] = useState<number | ''>('');
  const [minRating, setMinRating] = useState<number | ''>('');
  const [reviewDriver, setReviewDriver] = useState<NearbyDriver | null>(null);
  const [bookingError, setBookingError] = useState('');
  const [activeSlide, setActiveSlide] = useState(0);
  const carouselRef = useRef<HTMLDivElement>(null);

  const now = new Date();
  const minDate = formatLocalDate(now);
  const minTimeForToday = formatLocalTime(new Date(now.getTime() + 5 * 60 * 1000));
  const isDateTimeInFuture = isFutureDateTime(date, time, 1);

  const apiTripType: TripType =
    rideState.tripType === 'Round-Trip'
      ? 'round'
      : rideState.tripType === 'Hourly'
        ? 'hourly'
        : 'single';
  const pickupLat = rideState.pickupCoordinates?.lat ?? 22.5726;
  const pickupLng = rideState.pickupCoordinates?.lng ?? 88.3639;
  const dropLat = rideState.destinationCoordinates?.lat ?? 22.579;
  const dropLng = rideState.destinationCoordinates?.lng ?? 88.434;

  const pickupLabel =
    rideState.pickupAddress ||
    [rideState.pickupArea, rideState.pickupCity, rideState.pickupPincode]
      .filter(Boolean)
      .join(', ') ||
    'Selected Pickup';

  const dropLabel =
    rideState.destinationAddress ||
    [rideState.destinationArea, rideState.destinationCity, rideState.destinationPincode]
      .filter(Boolean)
      .join(', ') ||
    'Selected Drop';

  useEffect(() => {
    saveRideDraft({
      ...rideState,
      travelDate: date,
      travelTime: time,
      expectedHours,
    });
  }, [rideState, date, time, expectedHours]);

  const { data: cars = [] } = useQuery({
    queryKey: ['customer-cars'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Car[] }>('/customers/cars');
      return res.data.data;
    },
  });

  const activeCarId = selectedCarId || cars[0]?._id || '';
  const selectedCar = cars.find((c) => c._id === activeCarId);
  const startIso = isDateTimeInFuture
    ? new Date(`${date}T${time}:00`).toISOString()
    : new Date(Date.now() + 60 * 60 * 1000).toISOString();

  const activeFilterCount =
    (maxTotalRupees !== '' ? 1 : 0) +
    (maxDistanceKm !== '' ? 1 : 0) +
    (minRating !== '' ? 1 : 0);

  const {
    data: drivers = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: [
      'select-car-drivers',
      pickupLat,
      pickupLng,
      dropLat,
      dropLng,
      apiTripType,
      expectedHours,
      startIso,
      sortBy,
      maxTotalRupees,
      maxDistanceKm,
      minRating,
    ],
    enabled: hasValidCoords(rideState.pickupCoordinates) && isDateTimeInFuture,
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: NearbyDriver[] }>(
        '/customers/search-drivers',
        {
          params: {
            lat: pickupLat,
            lng: pickupLng,
            ...(hasValidCoords(rideState.destinationCoordinates)
              ? { dropLat, dropLng }
              : {}),
            tripType: apiTripType,
            startTime: startIso,
            expectedHours: apiTripType === 'hourly' ? expectedHours : apiTripType === 'round' ? 4 : 2,
            sortBy,
            ...(maxTotalRupees !== '' ? { maxTotalRupees } : {}),
            ...(maxDistanceKm !== '' ? { maxDistanceKm } : {}),
            ...(minRating !== '' ? { minRating } : {}),
          },
        },
      );
      return res.data.data;
    },
  });

  useEffect(() => {
    setActiveSlide(0);
    if (carouselRef.current) {
      carouselRef.current.scrollTo({ left: 0, behavior: 'auto' });
    }
  }, [drivers.length, sortBy]);

  const handleDateChange = (nextDate: string) => {
    if (nextDate && nextDate < minDate) {
      showToast('Pickup date must be today or a future date.', 'error');
      setDate(minDate);
      return;
    }
    setDate(nextDate);
    if (nextDate === minDate && time && !isFutureDateTime(nextDate, time, 1)) {
      setTime(minTimeForToday);
    }
  };

  const handleTimeChange = (nextTime: string) => {
    setTime(nextTime);
    if (date === minDate && nextTime && !isFutureDateTime(date, nextTime, 1)) {
      showToast('Please select a future pickup time.', 'error');
    }
  };

  const scrollToSlide = (index: number) => {
    const container = carouselRef.current;
    if (!container) return;
    const clamped = Math.max(0, Math.min(drivers.length - 1, index));
    const child = container.children[clamped] as HTMLElement | undefined;
    if (child) {
      container.scrollTo({
        left: child.offsetLeft - container.offsetLeft,
        behavior: 'smooth',
      });
    }
    setActiveSlide(clamped);
  };

  const handleCarouselScroll = () => {
    const container = carouselRef.current;
    if (!container || container.children.length === 0) return;
    const center = container.scrollLeft + container.clientWidth / 2;
    let closestIdx = 0;
    let minDistance = Infinity;
    Array.from(container.children).forEach((child, idx) => {
      const el = child as HTMLElement;
      const elCenter = el.offsetLeft - container.offsetLeft + el.clientWidth / 2;
      const dist = Math.abs(center - elCenter);
      if (dist < minDistance) {
        minDistance = dist;
        closestIdx = idx;
      }
    });
    setActiveSlide(closestIdx);
  };

  const createBookingMutation = useMutation({
    mutationFn: async (driverId: string) => {
      if (!activeCarId) throw new Error('Please add a car first before booking.');
      if (!isFutureDateTime(date, time, 1)) {
        throw new Error('Pickup date and time must be in the future.');
      }
      const res = await api.post<{ success: boolean; data: { _id: string } }>('/bookings', {
        driverId,
        carId: activeCarId,
        tripType: apiTripType,
        pickupAddress: pickupLabel,
        lat: pickupLat,
        lng: pickupLng,
        dropAddress: dropLabel,
        dropLat,
        dropLng,
        startTime: new Date(`${date}T${time}:00`).toISOString(),
        expectedHours: apiTripType === 'hourly' ? expectedHours : apiTripType === 'round' ? 4 : 2,
      });
      return res.data.data;
    },
    onSuccess: (created) => {
      setReviewDriver(null);
      navigate(`/customer/bookings/${created._id}`, {
        state: {
          returnTo: '/customer/select-car',
          returnState: rideState,
        },
      });
    },
    onError: (err) => setBookingError(extractApiError(err)),
  });

  return (
    <div
      className="mx-auto min-h-[100dvh] w-full max-w-md overflow-x-hidden bg-[#F6F7F9] pb-8 md:max-w-[580px] md:shadow-lg"
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))',
      }}
    >
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#14213D] bg-[#14213D] px-3 py-2.5 text-white">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/customer/plan-ride', { state: rideState })}
            aria-label="Back to plan your ride"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-sm font-bold leading-tight">Confirm Car &amp; Driver</h1>
            <p className="text-[11px] text-white/75">
              {rideState.tripType}
              {apiTripType === 'hourly' ? ` (${expectedHours}h)` : ''} trip
            </p>
          </div>
        </div>
        <div className="rounded-[8px] bg-white text-[#14213D]">
          <NotificationBell />
        </div>
      </header>

      <div className="space-y-3.5 p-3 sm:p-4">
        {/* Route Summary */}
        <Card className="rounded-[12px] border-slate-200/90 p-3.5 shadow-sm">
          <div className="flex items-stretch gap-2.5">
            <div className="flex flex-col items-center py-1">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#1E7F4F]" />
              <span className="my-1 flex-1 border-l-2 border-dashed border-slate-300" />
              <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#E11D48]" />
            </div>
            <div className="min-w-0 flex-1 space-y-2 text-xs">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Pickup
                </p>
                <p className="truncate font-medium text-[#14213D]">{pickupLabel}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Drop
                </p>
                <p className="truncate font-medium text-[#14213D]">{dropLabel}</p>
              </div>
            </div>
          </div>
          {rideState.routeDistanceKm !== null && (
            <div className="mt-2.5 flex items-center gap-1.5 rounded-[8px] bg-[#1E7F4F]/10 px-2.5 py-1.5 text-xs font-semibold text-[#1E7F4F]">
              <Compass className="h-3.5 w-3.5 shrink-0" />
              <span>
                {rideState.routeDistanceKm} km · {rideState.routeDurationMin} min driving route
              </span>
            </div>
          )}
        </Card>

        {/* Schedule & Car Selection */}
        <Card className="space-y-2.5 rounded-[12px] border-slate-200/90 p-3.5 shadow-sm">
          <div className="grid grid-cols-2 gap-2">
            <Input
              label="Date"
              type="date"
              min={minDate}
              value={date}
              onChange={(e) => handleDateChange(e.target.value)}
              className="h-9 min-h-0 px-2.5 py-1 text-xs"
            />
            <Input
              label="Start Time"
              type="time"
              min={date === minDate ? minTimeForToday : undefined}
              value={time}
              onChange={(e) => handleTimeChange(e.target.value)}
              className="h-9 min-h-0 px-2.5 py-1 text-xs"
            />
          </div>

          {!isDateTimeInFuture && (
            <p className="text-xs font-medium text-[#B3261E]">
              Pickup date and time must be in the future.
            </p>
          )}

          {cars.length === 0 ? (
            <div className="space-y-2">
              {apiTripType === 'hourly' && (
                <Input
                  label="Hours"
                  type="number"
                  min={1}
                  max={72}
                  value={expectedHours}
                  onChange={(e) => setExpectedHours(Math.max(1, Number(e.target.value) || 2))}
                  className="h-9 min-h-0 px-2.5 py-1 text-xs"
                />
              )}
              <div className="rounded-[8px] border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                Add your car first to book a driver.{' '}
                <Link to="/customer/cars" className="font-bold underline">
                  Add Car
                </Link>
              </div>
            </div>
          ) : (
            <div
              className={
                apiTripType === 'hourly' ? 'grid grid-cols-[72px_1fr] gap-2' : ''
              }
            >
              {apiTripType === 'hourly' && (
                <Input
                  label="Hours"
                  type="number"
                  min={1}
                  max={72}
                  value={expectedHours}
                  onChange={(e) => setExpectedHours(Math.max(1, Number(e.target.value) || 2))}
                  className="h-9 min-h-0 px-2.5 py-1 text-xs"
                />
              )}
              <Select
                label="Your Car"
                value={activeCarId}
                onChange={(e) => setSelectedCarId(e.target.value)}
                className="h-9 min-h-0 truncate px-2.5 py-1 text-xs"
              >
                {cars.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.make} {c.modelName} ({c.registrationNumber})
                  </option>
                ))}
              </Select>
            </div>
          )}
        </Card>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <h2 className="whitespace-nowrap text-sm font-bold text-[#14213D]">
            Available Drivers ({drivers.length})
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFiltersOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#14213D] shadow-xs hover:bg-slate-50"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#F4B400] text-[10px] font-bold text-[#14213D]">
                  {activeFilterCount}
                </span>
              )}
            </button>
            <select
              aria-label="Sort drivers"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'best_match' | 'nearest' | 'cheapest')}
              className="h-8 shrink-0 rounded-[8px] border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#14213D] shadow-xs"
            >
              <option value="nearest">Nearest</option>
              <option value="cheapest">Cheapest</option>
              <option value="best_match">Best Match</option>
            </select>
          </div>
        </div>

        {drivers[0]?.expandedSearch && (
          <div className="rounded-[10px] border border-[#F4B400]/50 bg-[#FFF9E6] px-3 py-2 text-xs font-medium text-[#14213D]">
            No drivers available nearby — showing closest drivers within{' '}
            <span className="font-bold">{drivers[0].appliedRadiusKm ?? 50} km</span>.
          </div>
        )}

        {error && <ErrorAlert message={extractApiError(error)} />}

        {!isDateTimeInFuture ? (
          <EmptyState
            title="Select a future pickup time"
            description="Choose today with a future time or pick an upcoming date to view available drivers."
          />
        ) : isLoading ? (
          <Skeleton className="h-44 w-full rounded-[12px]" />
        ) : drivers.length === 0 ? (
          <EmptyState
            title="No drivers available nearby"
            description="Try changing pickup location or start time."
          />
        ) : (
          <div className="space-y-2.5">
            <div
              ref={carouselRef}
              onScroll={handleCarouselScroll}
              className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {drivers.map((d) => (
                <div
                  key={d.driverId}
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    navigate(`/customer/drivers/${d.driverId}`, {
                      state: {
                        driver: d,
                        rideState,
                        date,
                        time,
                        expectedHours,
                        selectedCarId: activeCarId,
                        returnTo: '/customer/select-car',
                      },
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      navigate(`/customer/drivers/${d.driverId}`, {
                        state: {
                          driver: d,
                          rideState,
                          date,
                          time,
                          expectedHours,
                          selectedCarId: activeCarId,
                          returnTo: '/customer/select-car',
                        },
                      });
                    }
                  }}
                  className={`shrink-0 cursor-pointer snap-center rounded-[12px] border border-slate-200/90 bg-white p-3.5 shadow-sm transition hover:border-[#14213D]/40 focus:outline-none focus:ring-2 focus:ring-[#14213D]/25 space-y-3 ${
                    drivers.length === 1 ? 'w-full' : 'w-[90%] sm:w-[82%]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar
                        name={d.name}
                        src={getPrivateUploadUrl(d.photoPath)}
                        size="md"
                        className="ring-2 ring-[#F4B400]/35"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <h3 className="truncate text-[15px] font-bold text-[#14213D]">
                            {d.name}
                          </h3>
                          <ShieldCheck
                            className="h-4 w-4 shrink-0 text-[#1E7F4F]"
                            aria-label="Verified Driver"
                          />
                        </div>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-600">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#14213D]" />
                          <span className="truncate">
                            {d.area} · {d.distanceKm} km away
                          </span>
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex shrink-0 items-center gap-1 rounded-[6px] bg-[#F4B400]/15 px-2 py-0.5 text-xs font-bold text-[#14213D]">
                      <Star className="h-3.5 w-3.5 fill-[#F4B400] text-[#F4B400]" />
                      {d.ratingAvg > 0 ? d.ratingAvg.toFixed(1) : 'New'}
                      <span className="font-normal text-slate-500">({d.ratingCount})</span>
                    </span>
                  </div>

                  <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-[10px] border border-slate-200/80 bg-[#F6F7F9] py-2 text-center">
                    <div className="px-1.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Total
                      </p>
                      <p className="mt-0.5 text-xs font-bold tabular-nums text-[#14213D]">
                        {formatInr(d.totalPaise)}
                      </p>
                    </div>
                    <div className="px-1.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Advance
                      </p>
                      <p className="mt-0.5 text-xs font-bold tabular-nums text-[#1E7F4F]">
                        {formatInr(d.advancePaise)}
                      </p>
                    </div>
                    <div className="px-1.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Balance
                      </p>
                      <p className="mt-0.5 text-xs font-bold tabular-nums text-[#14213D]">
                        {formatInr(d.balancePaise)}
                      </p>
                    </div>
                  </div>

                  <p className="text-[11px] font-medium text-slate-500">
                    {apiTripType === 'hourly'
                      ? `${d.billedHours}h minimum • Dynamic extra hours from Start OTP`
                      : d.billableKm && d.billableKm > 0
                        ? `${d.billableKm} km route fare • Fixed price, no extra charge`
                        : 'Fixed route price • No extra charge'}
                  </p>

                  <Button
                    type="button"
                    size="sm"
                    className="min-h-[40px] w-full rounded-[10px] font-bold"
                    disabled={!activeCarId || !isDateTimeInFuture}
                    onClick={(e) => {
                      e.stopPropagation();
                      setBookingError('');
                      setReviewDriver(d);
                    }}
                  >
                    Select &amp; Book
                  </Button>
                </div>
              ))}
            </div>

            {drivers.length > 1 && (
              <div className="flex items-center justify-center gap-3 pt-0.5">
                <button
                  type="button"
                  onClick={() => scrollToSlide(activeSlide - 1)}
                  disabled={activeSlide === 0}
                  aria-label="Previous driver"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-[#14213D] shadow-xs transition hover:bg-slate-50 disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <div className="flex items-center gap-1.5">
                  {drivers.map((d, idx) => (
                    <button
                      key={d.driverId}
                      type="button"
                      aria-label={`View driver ${idx + 1}`}
                      onClick={() => scrollToSlide(idx)}
                      className={`h-2 rounded-full transition-all ${
                        idx === activeSlide ? 'w-5 bg-[#14213D]' : 'w-2 bg-slate-300'
                      }`}
                    />
                  ))}
                  <span className="ml-1.5 whitespace-nowrap text-[11px] font-semibold tabular-nums text-slate-500">
                    {activeSlide + 1} / {drivers.length}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => scrollToSlide(activeSlide + 1)}
                  disabled={activeSlide >= drivers.length - 1}
                  aria-label="Next driver"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-[#14213D] shadow-xs transition hover:bg-slate-50 disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <BottomSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Filter Drivers"
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Maximum Trip Total
            </p>
            <div className="grid grid-cols-4 gap-2">
              {[
                { label: 'Any', value: '' as const },
                { label: '≤ ₹800', value: 800 },
                { label: '≤ ₹1,200', value: 1200 },
                { label: '≤ ₹2,000', value: 2000 },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setMaxTotalRupees(opt.value)}
                  className={`min-h-[40px] rounded-[8px] border px-2 text-xs font-semibold transition ${
                    maxTotalRupees === opt.value
                      ? 'border-[#14213D] bg-[#14213D] text-white'
                      : 'border-slate-200 bg-white text-[#14213D]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Maximum Distance
            </p>
            <div className="grid grid-cols-4 gap-2">
              {[
                { label: 'Any', value: '' as const },
                { label: '≤ 3 km', value: 3 },
                { label: '≤ 5 km', value: 5 },
                { label: '≤ 10 km', value: 10 },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setMaxDistanceKm(opt.value)}
                  className={`min-h-[40px] rounded-[8px] border px-2 text-xs font-semibold transition ${
                    maxDistanceKm === opt.value
                      ? 'border-[#14213D] bg-[#14213D] text-white'
                      : 'border-slate-200 bg-white text-[#14213D]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Minimum Rating
            </p>
            <div className="grid grid-cols-4 gap-2">
              {[
                { label: 'Any', value: '' as const },
                { label: '3.5+ ★', value: 3.5 },
                { label: '4.0+ ★', value: 4.0 },
                { label: '4.5+ ★', value: 4.5 },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setMinRating(opt.value)}
                  className={`min-h-[40px] rounded-[8px] border px-2 text-xs font-semibold transition ${
                    minRating === opt.value
                      ? 'border-[#14213D] bg-[#14213D] text-white'
                      : 'border-slate-200 bg-white text-[#14213D]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-2 pt-2">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => {
                setMaxTotalRupees('');
                setMaxDistanceKm('');
                setMinRating('');
              }}
            >
              Reset
            </Button>
            <Button className="flex-1" onClick={() => setFiltersOpen(false)}>
              Apply ({drivers.length})
            </Button>
          </div>
        </div>
      </BottomSheet>

      <Modal
        open={Boolean(reviewDriver)}
        onClose={() => setReviewDriver(null)}
        title="Confirm Booking & Advance"
      >
        {reviewDriver && (
          <div className="space-y-4">
            {bookingError && <ErrorAlert message={bookingError} />}
            <div className="flex items-center justify-between gap-3 rounded-[8px] bg-[#F6F7F9] p-3">
              <div>
                <p className="font-semibold text-[#14213D]">{reviewDriver.name}</p>
                <p className="text-xs text-slate-600">
                  {rideState.tripType}
                  {apiTripType === 'hourly' ? ` (${expectedHours}h)` : ''} •{' '}
                  {reviewDriver.distanceKm} km away
                </p>
              </div>
              {selectedCar && <NumberPlate value={selectedCar.registrationNumber} />}
            </div>

            <PriceBreakdown
              totalPaise={reviewDriver.totalPaise}
              advancePaise={reviewDriver.advancePaise}
              balancePaise={reviewDriver.balancePaise}
            />

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setReviewDriver(null)}>
                Cancel
              </Button>
              <Button
                disabled={!isDateTimeInFuture || createBookingMutation.isPending}
                onClick={() => createBookingMutation.mutate(reviewDriver.driverId)}
              >
                {createBookingMutation.isPending ? 'Creating...' : 'Proceed to Pay Advance'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowUpDown, Filter, Loader2, LocateFixed, MapPin, Star } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DiscoveryMapHome } from '@/components/customer/DiscoveryMapHome';
import { LocationAutocompleteInput } from '@/components/shared/LocationAutocompleteInput';
import { MapPicker } from '@/components/shared/MapPicker';
import { Pagination } from '@/components/ui/Pagination';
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
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { usePagination } from '@/hooks/usePagination';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { Car, NearbyDriver, SavedPlace, TripType } from '@/types/api.types';
import { formatInr } from '@/utils/format';
import { resolveFirstPlaceMatch, reverseGeocodePoint } from '@/utils/geocoding';
import {
  formatLocalDate,
  formatLocalTime,
  isFutureDateTime,
} from '@/utils/ride-draft';

export function SearchDriversPage() {
  const isMobile = useMediaQuery('(max-width: 767px)');
  if (isMobile) {
    return <DiscoveryMapHome />;
  }
  return <DesktopSearchDriversPage />;
}

function DesktopSearchDriversPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const defaultDate = new Date(Date.now() + 2 * 60 * 60 * 1000);

  const [tripType, setTripType] = useState<TripType>('hourly');
  const [mapMode, setMapMode] = useState<'pickup' | 'drop'>('pickup');
  const [pickupCoords, setPickupCoords] = useState({ lat: 22.5726, lng: 88.3639 });
  const [dropCoords, setDropCoords] = useState({ lat: 22.579, lng: 88.434 });
  const [pickupAddress, setPickupAddress] = useState('Park Street, Kolkata');
  const [dropAddress, setDropAddress] = useState('Salt Lake Sector V, Kolkata');
  const [isLocating, setIsLocating] = useState(false);
  const [isResolvingSearch, setIsResolvingSearch] = useState(false);
  const resolvedPickupRef = useRef('Park Street, Kolkata');
  const resolvedDropRef = useRef('Salt Lake Sector V, Kolkata');
  const [date, setDate] = useState(formatLocalDate(defaultDate));
  const [time, setTime] = useState(formatLocalTime(defaultDate));
  const minDate = formatLocalDate(new Date());
  const minTimeForToday = formatLocalTime(new Date(Date.now() + 5 * 60 * 1000));
  const isDateTimeInFuture = isFutureDateTime(date, time, 1);
  const [expectedHours, setExpectedHours] = useState(4);
  const [selectedCarId, setSelectedCarId] = useState('');

  // Filters
  const [sortBy, setSortBy] = useState<'best_match' | 'nearest' | 'cheapest'>('nearest');
  const [maxTotalRupees, setMaxTotalRupees] = useState('');
  const [maxDistanceKm, setMaxDistanceKm] = useState('');
  const [minRating, setMinRating] = useState('');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  // Driver review modal before booking
  const [reviewDriver, setReviewDriver] = useState<NearbyDriver | null>(null);
  const [bookingError, setBookingError] = useState('');

  const { data: cars = [] } = useQuery({
    queryKey: ['customer-cars'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Car[] }>('/customers/cars');
      return res.data.data;
    },
  });

  const { data: savedPlaces = [] } = useQuery({
    queryKey: ['customer-saved-places'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: SavedPlace[] }>('/customers/saved-places');
      return res.data.data;
    },
  });

  const activeCarId = selectedCarId || cars[0]?._id || '';
  const selectedCar = cars.find((c) => c._id === activeCarId);
  const startIso = isDateTimeInFuture
    ? new Date(`${date}T${time}:00`).toISOString()
    : new Date(Date.now() + 60 * 60 * 1000).toISOString();

  const {
    data: drivers = [],
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: [
      'search-drivers',
      pickupCoords.lat,
      pickupCoords.lng,
      dropCoords.lat,
      dropCoords.lng,
      tripType,
      startIso,
      expectedHours,
      sortBy,
      maxTotalRupees,
      maxDistanceKm,
      minRating,
    ],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: NearbyDriver[] }>(
        '/customers/search-drivers',
        {
          params: {
            lat: pickupCoords.lat,
            lng: pickupCoords.lng,
            dropLat: dropCoords.lat,
            dropLng: dropCoords.lng,
            tripType,
            startTime: startIso,
            expectedHours: tripType === 'hourly' ? expectedHours : 2,
            sortBy,
            ...(maxTotalRupees ? { maxTotalRupees: Number(maxTotalRupees) } : {}),
            ...(maxDistanceKm ? { maxDistanceKm: Number(maxDistanceKm) } : {}),
            ...(minRating ? { minRating: Number(minRating) } : {}),
          },
        },
      );
      return res.data.data;
    },
  });

  const {
    page,
    setPage,
    pageSize,
    totalItems,
    totalPages,
    paginatedItems: paginatedDrivers,
  } = usePagination(drivers, 6);

  const createBookingMutation = useMutation({
    mutationFn: async (driverId: string) => {
      if (!activeCarId) throw new Error('Please add a car first before booking.');
      const res = await api.post<{ success: boolean; data: { _id: string } }>('/bookings', {
        driverId,
        carId: activeCarId,
        tripType,
        pickupAddress,
        lat: pickupCoords.lat,
        lng: pickupCoords.lng,
        dropAddress,
        dropLat: dropCoords.lat,
        dropLng: dropCoords.lng,
        startTime: startIso,
        expectedHours: tripType === 'hourly' ? expectedHours : 2,
      });
      return res.data.data;
    },
    onSuccess: (created) => {
      setReviewDriver(null);
      navigate(`/customer/bookings/${created._id}`, {
        state: {
          returnTo: '/customer/search',
        },
      });
    },
    onError: (err) => setBookingError(extractApiError(err)),
  });

  const applySavedPlace = (placeId: string, target: 'pickup' | 'drop') => {
    const found = savedPlaces.find((p) => p._id === placeId);
    if (!found) return;
    const coords = { lat: found.location.coordinates[1], lng: found.location.coordinates[0] };
    if (target === 'pickup') {
      resolvedPickupRef.current = found.address;
      setPickupAddress(found.address);
      setPickupCoords(coords);
    } else {
      resolvedDropRef.current = found.address;
      setDropAddress(found.address);
      setDropCoords(coords);
    }
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      showToast('Geolocation is not supported in your browser.', 'error');
      return;
    }
    setIsLocating(true);
    setMapMode('pickup');
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        setPickupCoords({ lat, lng });
        const label = await reverseGeocodePoint(lat, lng);
        resolvedPickupRef.current = label;
        setPickupAddress(label);
        setIsLocating(false);
        showToast('Pickup set to your current location.', 'success');
      },
      () => {
        setIsLocating(false);
        showToast(
          'Unable to detect current location. Allow location permission or search a place.',
          'error',
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  const handleMapPinChange = async (lat: number, lng: number) => {
    if (mapMode === 'pickup') {
      setPickupCoords({ lat, lng });
      const label = await reverseGeocodePoint(lat, lng);
      resolvedPickupRef.current = label;
      setPickupAddress(label);
    } else {
      setDropCoords({ lat, lng });
      const label = await reverseGeocodePoint(lat, lng);
      resolvedDropRef.current = label;
      setDropAddress(label);
    }
  };

  const handleCommitAddress = async (target: 'pickup' | 'drop', rawValue: string) => {
    const trimmed = rawValue.trim();
    if (trimmed.length < 2) return;
    if (target === 'pickup' && trimmed === resolvedPickupRef.current) return;
    if (target === 'drop' && trimmed === resolvedDropRef.current) return;

    const match = await resolveFirstPlaceMatch(trimmed);
    if (!match) return;

    if (target === 'pickup') {
      resolvedPickupRef.current = match.address;
      setPickupAddress(match.address);
      setPickupCoords({ lat: match.lat, lng: match.lng });
    } else {
      resolvedDropRef.current = match.address;
      setDropAddress(match.address);
      setDropCoords({ lat: match.lat, lng: match.lng });
    }
  };

  const handleSwapLocations = () => {
    const prevPickupAddr = pickupAddress;
    const prevPickupCoords = pickupCoords;
    const prevResolvedPickup = resolvedPickupRef.current;

    resolvedPickupRef.current = resolvedDropRef.current;
    resolvedDropRef.current = prevResolvedPickup;
    setPickupAddress(dropAddress);
    setPickupCoords(dropCoords);
    setDropAddress(prevPickupAddr);
    setDropCoords(prevPickupCoords);
  };

  const handleSearchDrivers = async () => {
    setIsResolvingSearch(true);
    try {
      let pickupUpdated = false;
      if (pickupAddress.trim() && pickupAddress.trim() !== resolvedPickupRef.current) {
        const match = await resolveFirstPlaceMatch(pickupAddress);
        if (match) {
          resolvedPickupRef.current = match.address;
          setPickupAddress(match.address);
          setPickupCoords({ lat: match.lat, lng: match.lng });
          pickupUpdated = true;
        }
      }
      if (dropAddress.trim() && dropAddress.trim() !== resolvedDropRef.current) {
        const match = await resolveFirstPlaceMatch(dropAddress);
        if (match) {
          resolvedDropRef.current = match.address;
          setDropAddress(match.address);
          setDropCoords({ lat: match.lat, lng: match.lng });
        }
      }
      if (!pickupUpdated) {
        await refetch();
      }
    } finally {
      setIsResolvingSearch(false);
    }
  };

  const pinModeSelector = (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
        Tap map to set:
      </span>
      <div className="flex gap-1 rounded-[8px] bg-[#F6F7F9] p-1">
        <button
          type="button"
          onClick={() => setMapMode('pickup')}
          className={`rounded-[6px] px-3 py-1 text-xs font-semibold ${
            mapMode === 'pickup' ? 'bg-[#14213D] text-white' : 'text-slate-600'
          }`}
        >
          Pickup Pin
        </button>
        <button
          type="button"
          onClick={() => setMapMode('drop')}
          className={`rounded-[6px] px-3 py-1 text-xs font-semibold ${
            mapMode === 'drop' ? 'bg-[#F4B400] text-[#14213D]' : 'text-slate-600'
          }`}
        >
          Drop Pin
        </button>
      </div>
    </div>
  );

  const pickupLocationField = (
    <LocationAutocompleteInput
      label="Pickup Address"
      value={pickupAddress}
      placeholder="Search place or PIN code (e.g. Barasat 700124)"
      savedPlaces={savedPlaces}
      onChangeText={setPickupAddress}
      onSelectPlace={(place) => {
        resolvedPickupRef.current = place.address;
        setPickupAddress(place.address);
        setPickupCoords({ lat: place.lat, lng: place.lng });
        setMapMode('pickup');
      }}
      onCommitUnselected={(val) => {
        void handleCommitAddress('pickup', val);
      }}
      headerExtra={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={isLocating}
            className="inline-flex items-center gap-1 rounded-[6px] border border-slate-200 bg-[#F6F7F9] px-2 py-1 text-xs font-semibold text-[#14213D] transition hover:bg-[#F4B400] disabled:opacity-60"
          >
            {isLocating ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <LocateFixed className="h-3 w-3" />
            )}
            <span className="sm:hidden">{isLocating ? '...' : 'Current'}</span>
            <span className="hidden sm:inline">
              {isLocating ? 'Locating...' : 'Current Location'}
            </span>
          </button>
          {savedPlaces.length > 0 && (
            <select
              aria-label="Use saved pickup place"
              value=""
              onChange={(e) => applySavedPlace(e.target.value, 'pickup')}
              className="rounded-[6px] border border-slate-200 bg-[#F6F7F9] px-2 py-1 text-xs font-medium text-[#14213D]"
            >
              <option value="">Saved...</option>
              {savedPlaces.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.label}
                </option>
              ))}
            </select>
          )}
        </div>
      }
    />
  );

  const dropLocationField = (
    <LocationAutocompleteInput
      label="Drop Address"
      value={dropAddress}
      placeholder="Search drop place or PIN code (e.g. Howrah 711101)"
      savedPlaces={savedPlaces}
      onChangeText={setDropAddress}
      onSelectPlace={(place) => {
        resolvedDropRef.current = place.address;
        setDropAddress(place.address);
        setDropCoords({ lat: place.lat, lng: place.lng });
        setMapMode('drop');
      }}
      onCommitUnselected={(val) => {
        void handleCommitAddress('drop', val);
      }}
      headerExtra={
        savedPlaces.length > 0 ? (
          <select
            aria-label="Use saved drop place"
            value=""
            onChange={(e) => applySavedPlace(e.target.value, 'drop')}
            className="rounded-[6px] border border-slate-200 bg-[#F6F7F9] px-2 py-1 text-xs font-medium text-[#14213D]"
          >
            <option value="">Saved...</option>
            {savedPlaces.map((p) => (
              <option key={p._id} value={p._id}>
                {p.label}
              </option>
            ))}
          </select>
        ) : undefined
      }
    />
  );

  const fullscreenMapControls = (
    <div className="space-y-2">
      <div className="flex flex-col gap-2 md:flex-row md:items-end">
        <div className="min-w-0 flex-1">{pickupLocationField}</div>
        <div className="flex justify-center md:pb-0">
          <button
            type="button"
            onClick={handleSwapLocations}
            title="Swap Pickup & Drop"
            aria-label="Swap Pickup & Drop"
            className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-[8px] border border-[#F4B400]/40 bg-[#F4B400]/15 px-3 py-1.5 text-xs font-semibold text-[#14213D] shadow-sm transition hover:bg-[#F4B400]/25 active:scale-[0.98] md:w-[44px] md:px-0"
          >
            <ArrowUpDown className="h-5 w-5 text-[#D99B00]" strokeWidth={2.4} />
            <span className="md:hidden">Swap Pickup &amp; Drop</span>
          </button>
        </div>
        <div className="min-w-0 flex-1">{dropLocationField}</div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {pinModeSelector}
      </div>
    </div>
  );

  const filterControls = (
    <div className="grid gap-3 sm:grid-cols-4">
      <Select
        label="Sort By"
        value={sortBy}
        onChange={(e) => setSortBy(e.target.value as 'best_match' | 'nearest' | 'cheapest')}
      >
        <option value="best_match">Best Match</option>
        <option value="nearest">Nearest</option>
        <option value="cheapest">Cheapest</option>
      </Select>
      <Input
        label="Max Total (₹)"
        type="number"
        placeholder="e.g. 1500"
        value={maxTotalRupees}
        onChange={(e) => setMaxTotalRupees(e.target.value)}
      />
      <Input
        label="Max Distance (km)"
        type="number"
        placeholder="e.g. 10"
        value={maxDistanceKm}
        onChange={(e) => setMaxDistanceKm(e.target.value)}
      />
      <Select
        label="Min Rating"
        value={minRating}
        onChange={(e) => setMinRating(e.target.value)}
      >
        <option value="">Any rating</option>
        <option value="4">4.0 ★ &amp; up</option>
        <option value="4.5">4.5 ★ &amp; up</option>
      </Select>
    </div>
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      <Card className="-mx-3 -mt-3 rounded-none border-x-0 border-t-0 p-3 sm:mx-0 sm:mt-0 sm:rounded-[8px] sm:border sm:p-5">
        {/* Map is above the form on mobile (order-1), beside it on desktop (lg:order-2) */}
        <div className="grid gap-3 lg:grid-cols-2 lg:items-stretch lg:gap-5">
          <div className="order-1 flex flex-col gap-1.5 lg:order-2 lg:h-full">
            {pinModeSelector}
            <MapPicker
              lat={pickupCoords.lat}
              lng={pickupCoords.lng}
              secondaryPoint={dropCoords}
              primaryLabel="Pickup"
              secondaryLabel="Drop"
              primaryDetails={pickupAddress}
              secondaryDetails={dropAddress}
              fullscreenControls={fullscreenMapControls}
              heightClass="h-[210px] sm:h-[280px] lg:h-full lg:min-h-[400px] lg:flex-1"
              onLocateCurrent={handleUseCurrentLocation}
              isLocating={isLocating}
              onChange={(lat, lng) => {
                void handleMapPinChange(lat, lng);
              }}
            />
          </div>

          <div className="order-2 space-y-2.5 lg:order-1">
            <div className="flex items-center justify-between gap-3">
              <label className="shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-600">
                Trip Type
              </label>
              <div className="grid max-w-[250px] flex-1 grid-cols-3 gap-1 rounded-[8px] border border-slate-200 bg-[#F6F7F9] p-0.5">
                {(['single', 'round', 'hourly'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTripType(t)}
                    className={`h-7 rounded-[6px] text-xs font-semibold capitalize transition-colors ${
                      tripType === t
                        ? 'bg-[#14213D] text-white shadow-sm'
                        : 'text-[#14213D] hover:bg-white/70'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1 space-y-2">
                {pickupLocationField}
                {dropLocationField}
              </div>
              <button
                type="button"
                onClick={handleSwapLocations}
                title="Swap Pickup & Drop"
                aria-label="Swap Pickup & Drop"
                className="mt-4 flex h-10 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[#F4B400]/40 bg-[#F4B400]/15 text-[#D99B00] shadow-sm transition hover:bg-[#F4B400]/25 active:scale-95 sm:h-11 sm:w-10"
              >
                <ArrowUpDown className="h-4 w-4 sm:h-5 sm:w-5" strokeWidth={2.4} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:gap-3">
              <Input
                label="Date"
                type="date"
                min={minDate}
                value={date}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  if (nextDate && nextDate < minDate) {
                    showToast('Pickup date must be today or in the future.', 'error');
                    setDate(minDate);
                    return;
                  }
                  setDate(nextDate);
                  if (nextDate === minDate && time && !isFutureDateTime(nextDate, time, 1)) {
                    setTime(minTimeForToday);
                  }
                }}
                className="h-9 min-h-0 px-2.5 py-1 text-xs sm:h-10 sm:px-3 sm:text-sm"
              />
              <Input
                label="Start Time"
                type="time"
                min={date === minDate ? minTimeForToday : undefined}
                value={time}
                onChange={(e) => {
                  const nextTime = e.target.value;
                  setTime(nextTime);
                  if (date === minDate && nextTime && !isFutureDateTime(date, nextTime, 1)) {
                    showToast('Please pick a future start time.', 'error');
                  }
                }}
                className="h-9 min-h-0 px-2.5 py-1 text-xs sm:h-10 sm:px-3 sm:text-sm"
              />
            </div>

            {!isDateTimeInFuture && (
              <p className="text-xs font-medium text-[#B3261E]">
                Pickup date and time must be in the future.
              </p>
            )}

            {cars.length === 0 ? (
              <div className="space-y-2">
                {tripType === 'hourly' && (
                  <Input
                    label="Hours"
                    type="number"
                    min={1}
                    max={72}
                    value={expectedHours}
                    onChange={(e) => setExpectedHours(Number(e.target.value) || 2)}
                    className="h-9 min-h-0 px-2.5 py-1 text-xs sm:h-10 sm:px-3 sm:text-sm"
                  />
                )}
                <div className="rounded-[8px] border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                  Add a car first to request a driver.{' '}
                  <Link to="/customer/cars" className="font-bold underline">
                    Add Car
                  </Link>
                </div>
              </div>
            ) : (
              <div
                className={
                  tripType === 'hourly'
                    ? 'grid grid-cols-[78px_1fr] gap-2 sm:grid-cols-[96px_1fr] sm:gap-3'
                    : ''
                }
              >
                {tripType === 'hourly' && (
                  <Input
                    label="Hours"
                    type="number"
                    min={1}
                    max={72}
                    value={expectedHours}
                    onChange={(e) => setExpectedHours(Number(e.target.value) || 2)}
                    className="h-9 min-h-0 px-2.5 py-1 text-xs sm:h-10 sm:px-3 sm:text-sm"
                  />
                )}
                <Select
                  label="Your Car"
                  value={activeCarId}
                  onChange={(e) => setSelectedCarId(e.target.value)}
                  className="h-9 min-h-0 px-2.5 py-1 text-xs sm:h-10 sm:px-3 sm:text-sm"
                >
                  {cars.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.make} {c.modelName} ({c.registrationNumber}) — {c.transmission}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div className="pt-0.5">
              <Button
                type="button"
                disabled={isResolvingSearch || !isDateTimeInFuture}
                onClick={() => void handleSearchDrivers()}
                className="min-h-[40px] w-full py-2 text-sm"
              >
                {isResolvingSearch ? 'Finding Location...' : 'Find Available Drivers'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Filters bar: desktop inline, mobile bottom-sheet trigger */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-[#14213D]">
          Available Drivers ({drivers.length})
        </h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="md:hidden"
          onClick={() => setFilterSheetOpen(true)}
        >
          <Filter className="h-4 w-4" />
          Filters &amp; Sort
        </Button>
      </div>

      <Card className="hidden p-3.5 md:block">{filterControls}</Card>

      <BottomSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title="Filter & Sort Drivers"
      >
        <div className="space-y-4">
          {filterControls}
          <Button className="w-full" onClick={() => setFilterSheetOpen(false)}>
            Apply Filters
          </Button>
        </div>
      </BottomSheet>

      {error && <ErrorAlert message={extractApiError(error)} />}

      {isLoading ? (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-44" />
          ))}
        </div>
      ) : drivers.length === 0 ? (
        <EmptyState
          title="No drivers available nearby"
          description="Try widening your max distance filter or changing the start time."
        />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {paginatedDrivers.map((d) => (
              <div
                key={d.driverId}
                role="button"
                tabIndex={0}
                onClick={() =>
                  navigate(`/customer/drivers/${d.driverId}`, {
                    state: {
                      driver: d,
                      date,
                      time,
                      expectedHours,
                      selectedCarId: activeCarId,
                      tripTypeOverride: tripType,
                      pickupAddress,
                      dropAddress,
                      pickupCoords,
                      dropCoords,
                      returnTo: '/customer/search',
                    },
                  })
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    navigate(`/customer/drivers/${d.driverId}`, {
                      state: {
                        driver: d,
                        date,
                        time,
                        expectedHours,
                        selectedCarId: activeCarId,
                        tripTypeOverride: tripType,
                        pickupAddress,
                        dropAddress,
                        pickupCoords,
                        dropCoords,
                        returnTo: '/customer/search',
                      },
                    });
                  }
                }}
                className="flex cursor-pointer flex-col justify-between space-y-2.5 rounded-[8px] border border-slate-200 bg-white p-3.5 transition hover:border-[#14213D]/40 focus:outline-none focus:ring-2 focus:ring-[#14213D]/25 sm:p-4"
              >
                <div className="flex items-center gap-2.5">
                  <Avatar name={d.name} src={getPrivateUploadUrl(d.photoPath)} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate text-sm font-semibold text-[#14213D]">{d.name}</h3>
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#14213D]">
                        <Star className="h-3.5 w-3.5 fill-[#F4B400] text-[#F4B400]" />
                        {d.ratingAvg > 0 ? d.ratingAvg.toFixed(1) : 'New'} ({d.ratingCount})
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p className="flex min-w-0 items-center gap-1 truncate text-xs text-slate-600">
                        <MapPin className="h-3 w-3 shrink-0 text-[#14213D]" />
                        <span className="truncate">
                          {d.area}, {d.city} • {d.distanceKm} km
                        </span>
                      </p>
                      <StatusBadge status="approved" />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-[8px] border border-slate-200 bg-[#F6F7F9] py-1.5 text-center">
                  <div className="px-1">
                    <p className="text-[10px] font-medium uppercase text-slate-500">Total</p>
                    <p className="text-xs font-bold tabular-nums text-[#14213D]">
                      {formatInr(d.totalPaise)}
                    </p>
                  </div>
                  <div className="px-1">
                    <p className="text-[10px] font-medium uppercase text-slate-500">Advance</p>
                    <p className="text-xs font-bold tabular-nums text-[#1E7F4F]">
                      {formatInr(d.advancePaise)}
                    </p>
                  </div>
                  <div className="px-1">
                    <p className="text-[10px] font-medium uppercase text-slate-500">Balance</p>
                    <p className="text-xs font-bold tabular-nums text-[#14213D]">
                      {formatInr(d.balancePaise)}
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  size="sm"
                  className="w-full"
                  disabled={!activeCarId}
                  onClick={(e) => {
                    e.stopPropagation();
                    setBookingError('');
                    setReviewDriver(d);
                  }}
                >
                  Select &amp; Review
                </Button>
              </div>
            ))}
          </div>
          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </div>
      )}

      {/* Driver selection & review modal */}
      <Modal
        open={Boolean(reviewDriver)}
        onClose={() => setReviewDriver(null)}
        title="Review Booking & Price"
      >
        {reviewDriver && (
          <div className="space-y-4">
            {bookingError && <ErrorAlert message={bookingError} />}
            <div className="flex items-center justify-between gap-3 rounded-[8px] bg-[#F6F7F9] p-3">
              <div>
                <p className="font-semibold text-[#14213D]">{reviewDriver.name}</p>
                <p className="text-xs capitalize text-slate-600">
                  {tripType} trip {tripType === 'hourly' ? `(${reviewDriver.billedHours}h)` : ''} •{' '}
                  {reviewDriver.distanceKm} km away
                </p>
              </div>
              {selectedCar && <NumberPlate value={selectedCar.registrationNumber} />}
            </div>

            <div className="space-y-1 text-xs text-slate-600">
              <p>
                <span className="font-semibold text-[#14213D]">Pickup:</span> {pickupAddress}
              </p>
              <p>
                <span className="font-semibold text-[#14213D]">Drop:</span> {dropAddress}
              </p>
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
                disabled={createBookingMutation.isPending}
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

import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowUpDown, Filter, Loader2, LocateFixed, MapPin, Star } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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
  PageHeader,
  PriceBreakdown,
  Select,
  Skeleton,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { usePagination } from '@/hooks/usePagination';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { Car, NearbyDriver, SavedPlace, TripType } from '@/types/api.types';
import { resolveFirstPlaceMatch, reverseGeocodePoint } from '@/utils/geocoding';

export function SearchDriversPage() {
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
  const [date, setDate] = useState(defaultDate.toISOString().slice(0, 10));
  const [time, setTime] = useState(defaultDate.toTimeString().slice(0, 5));
  const [expectedHours, setExpectedHours] = useState(4);
  const [selectedCarId, setSelectedCarId] = useState('');

  // Filters
  const [sortBy, setSortBy] = useState<'best_match' | 'nearest' | 'cheapest'>('best_match');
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
  const startIso = new Date(`${date}T${time}:00`).toISOString();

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
      showToast('Booking created. Complete advance payment to confirm.', 'success');
      navigate(`/customer/bookings/${created._id}`);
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
        <div className="flex items-center gap-3">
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
            {isLocating ? 'Locating...' : 'Current Location'}
          </button>
          {savedPlaces.length > 0 && (
            <select
              aria-label="Use saved pickup place"
              value=""
              onChange={(e) => applySavedPlace(e.target.value, 'pickup')}
              className="rounded text-xs font-medium text-[#14213D] underline"
            >
              <option value="">Saved places...</option>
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
            className="rounded text-xs font-medium text-[#14213D] underline"
          >
            <option value="">Saved places...</option>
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
    <div className="space-y-5 pb-14 md:pb-0">
      <PageHeader
        title="Book a Verified Driver"
        subtitle="Pick trip type, pickup & drop locations, and your car."
      />

      <Card>
        {/* Map is above the form on mobile (order-1), beside it on desktop (lg:order-2) */}
        <div className="grid gap-5 lg:grid-cols-2 lg:items-stretch">
          <div className="order-1 flex flex-col gap-2 lg:order-2 lg:h-full">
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
              heightClass="h-80 flex-1 lg:min-h-[455px]"
              onLocateCurrent={handleUseCurrentLocation}
              isLocating={isLocating}
              onChange={(lat, lng) => {
                void handleMapPinChange(lat, lng);
              }}
            />
          </div>

          <div className="order-2 space-y-3 lg:order-1">
            <div>
              <label className="mb-1 block text-sm font-medium text-[#14213D]">Trip Type</label>
              <div className="grid grid-cols-3 gap-2">
                {(['single', 'round', 'hourly'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTripType(t)}
                    className={`min-h-[44px] rounded-[8px] border text-sm font-semibold capitalize transition-colors ${
                      tripType === t
                        ? 'border-[#14213D] bg-[#14213D] text-white'
                        : 'border-slate-300 bg-white text-[#14213D]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {pickupLocationField}

            <div className="flex justify-center">
              <button
                type="button"
                onClick={handleSwapLocations}
                title="Swap Pickup & Drop"
                aria-label="Swap Pickup & Drop"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border border-[#F4B400]/40 bg-[#F4B400]/15 px-3.5 py-1 text-xs font-semibold text-[#14213D] shadow-sm transition hover:bg-[#F4B400]/25 active:scale-[0.98]"
              >
                <ArrowUpDown className="h-5 w-5 text-[#D99B00]" strokeWidth={2.4} />
                <span>Swap Pickup &amp; Drop</span>
              </button>
            </div>

            {dropLocationField}

            <div className="grid grid-cols-2 gap-3">
              <Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              <Input label="Start Time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>

            {tripType === 'hourly' && (
              <Input
                label="Hours"
                type="number"
                min={1}
                max={72}
                value={expectedHours}
                onChange={(e) => setExpectedHours(Number(e.target.value) || 2)}
              />
            )}

            {cars.length === 0 ? (
              <div className="rounded-[8px] border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                Add a car first to request a driver.{' '}
                <Link to="/customer/cars" className="font-bold underline">
                  Add Car
                </Link>
              </div>
            ) : (
              <Select
                label="Your Car"
                value={activeCarId}
                onChange={(e) => setSelectedCarId(e.target.value)}
              >
                {cars.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.make} {c.modelName} ({c.registrationNumber}) — {c.transmission}
                  </option>
                ))}
              </Select>
            )}

            <div className="hidden pt-1 md:block">
              <Button
                type="button"
                disabled={isResolvingSearch}
                onClick={() => void handleSearchDrivers()}
                className="w-full"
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

      <Card className="hidden md:block">{filterControls}</Card>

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
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-56" />
          ))}
        </div>
      ) : drivers.length === 0 ? (
        <EmptyState
          title="No drivers available nearby"
          description="Try widening your max distance filter or changing the start time."
        />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {paginatedDrivers.map((d) => (
              <Card key={d.driverId} className="flex flex-col justify-between space-y-4">
                <div className="flex items-start gap-3">
                  <Avatar name={d.name} src={getPrivateUploadUrl(d.photoPath)} size="lg" />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-semibold text-[#14213D]">{d.name}</h3>
                    <p className="flex items-center gap-1 text-xs text-slate-600">
                      <MapPin className="h-3.5 w-3.5 text-[#14213D]" />
                      {d.area}, {d.city} • {d.distanceKm} km
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#14213D]">
                        <Star className="h-3.5 w-3.5 fill-[#F4B400] text-[#F4B400]" />
                        {d.ratingAvg > 0 ? d.ratingAvg.toFixed(1) : 'New'} ({d.ratingCount})
                      </span>
                      <StatusBadge status="approved" />
                    </div>
                  </div>
                </div>

                <PriceBreakdown
                  totalPaise={d.totalPaise}
                  advancePaise={d.advancePaise}
                  balancePaise={d.balancePaise}
                />

                <Button
                  type="button"
                  className="w-full"
                  disabled={!activeCarId}
                  onClick={() => {
                    setBookingError('');
                    setReviewDriver(d);
                  }}
                >
                  Select &amp; Review
                </Button>
              </Card>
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

      {/* Sticky main action on mobile */}
      <div className="fixed bottom-16 left-0 right-0 z-20 border-t border-slate-200 bg-white px-4 py-2 md:hidden">
        <Button
          type="button"
          className="w-full"
          disabled={isResolvingSearch}
          onClick={() => void handleSearchDrivers()}
        >
          {isResolvingSearch ? 'Finding Location...' : 'Search Drivers'}
        </Button>
      </div>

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

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, Home, MapPin, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LocationAutocompleteInput } from '@/components/shared/LocationAutocompleteInput';
import { MapPicker } from '@/components/shared/MapPicker';
import { Pagination } from '@/components/ui/Pagination';
import {
  BottomSheet,
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { usePagination } from '@/hooks/usePagination';
import { api, extractApiError } from '@/services/api';
import { reverseGeocodeMapPoint } from '@/services/maps.api';
import type { SavedPlace } from '@/types/api.types';

const LABEL_PRESETS = ['Home', 'Office', 'Airport', 'Station'];

export function CustomerSavedPlacesPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [address, setAddress] = useState('');
  const [coords, setCoords] = useState({ lat: 22.5726, lng: 88.3639 });
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [err, setErr] = useState('');
  const geocodeAbortRef = useRef<AbortController | null>(null);

  const resolveAddressForCoords = useCallback(async (lat: number, lng: number) => {
    geocodeAbortRef.current?.abort();
    const controller = new AbortController();
    geocodeAbortRef.current = controller;
    setResolvingAddress(true);
    try {
      const geo = await reverseGeocodeMapPoint(lat, lng, controller.signal);
      if (controller.signal.aborted) return;
      const resolved =
        geo.formattedAddress ||
        [geo.locality, geo.city, geo.district, geo.pincode].filter(Boolean).join(', ');
      if (resolved) {
        setAddress(resolved);
      }
    } catch {
      // Keep manual address input editable if reverse-geocode is unavailable
    } finally {
      if (!controller.signal.aborted) {
        setResolvingAddress(false);
      }
    }
  }, []);

  const handlePinChange = useCallback(
    (nextLat: number, nextLng: number) => {
      setCoords({ lat: nextLat, lng: nextLng });
      void resolveAddressForCoords(nextLat, nextLng);
    },
    [resolveAddressForCoords],
  );

  useEffect(() => {
    if (open && !address.trim()) {
      void resolveAddressForCoords(coords.lat, coords.lng);
    }
    return () => {
      if (!open) geocodeAbortRef.current?.abort();
    };
    // Only populate initial pin address when opening with an empty field
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const { data: places = [], isLoading, error } = useQuery({
    queryKey: ['customer-saved-places'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: SavedPlace[] }>('/customers/saved-places');
      return res.data.data;
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      await api.post('/customers/saved-places', {
        label,
        address,
        lat: coords.lat,
        lng: coords.lng,
      });
    },
    onSuccess: () => {
      setOpen(false);
      setLabel('');
      setAddress('');
      setErr('');
      showToast('Saved place added.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['customer-saved-places'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/customers/saved-places/${id}`);
    },
    onSuccess: () => {
      showToast('Saved place removed.', 'info');
      void queryClient.invalidateQueries({ queryKey: ['customer-saved-places'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const {
    page,
    setPage,
    pageSize,
    totalItems,
    totalPages,
    paginatedItems: paginatedPlaces,
  } = usePagination(places, 6);

  if (isLoading) return <LoadingSpinner label="Loading saved places..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;

  const renderPlaceIcon = (placeLabel: string) => {
    const normalized = placeLabel.trim().toLowerCase();
    if (normalized.includes('home')) return <Home className="h-4 w-4 text-[#14213D]" />;
    if (normalized.includes('office') || normalized.includes('work')) {
      return <Briefcase className="h-4 w-4 text-[#14213D]" />;
    }
    return <MapPin className="h-4 w-4 text-[#14213D]" />;
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-6">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-[#14213D] sm:text-2xl">Saved Places</h1>
            <span className="rounded-full bg-[#14213D]/10 px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#14213D]">
              {places.length}
            </span>
          </div>
          <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">
            Save Home, Office, or frequent stops for faster pickup and drop entry.
          </p>
        </div>

        <Button
          size="sm"
          onClick={() => setOpen(true)}
          className="min-h-[38px] shrink-0 gap-1.5 rounded-[10px] px-3.5 font-bold"
        >
          <Plus className="h-4 w-4" />
          Add Place
        </Button>
      </div>

      {err && <ErrorAlert message={err} />}

      {places.length === 0 ? (
        <EmptyState
          title="No saved places yet"
          description="Add Home or Office to pick locations faster."
          action={<Button onClick={() => setOpen(true)}>Add Place</Button>}
        />
      ) : (
        <div className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {paginatedPlaces.map((p) => (
              <Card
                key={p._id}
                className="flex items-center justify-between gap-3 rounded-[14px] border-slate-200/90 p-3.5 shadow-xs"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#F4B400]/20">
                    {renderPlaceIcon(p.label)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#14213D]">{p.label}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-slate-600">
                      {p.address}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${p.label}`}
                  onClick={() => deleteMutation.mutate(p._id)}
                  disabled={deleteMutation.isPending}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-slate-200 text-[#B3261E] transition hover:bg-[#B3261E]/10 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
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

      <BottomSheet open={open} onClose={() => setOpen(false)} title="Add Saved Place">
        <div className="space-y-3">
          {err && <ErrorAlert message={err} />}
          <div className="flex flex-wrap gap-1.5">
            {LABEL_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setLabel(preset)}
                className={`rounded-[6px] border px-2.5 py-1 text-xs font-semibold ${
                  label === preset
                    ? 'border-[#14213D] bg-[#14213D] text-white'
                    : 'border-slate-200 bg-[#F6F7F9] text-[#14213D]'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <Input
            label="Label"
            placeholder="Home, Office, Airport..."
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <LocationAutocompleteInput
            label="Full Address"
            value={address}
            placeholder="Search street, area, city, PIN or tap map"
            onChangeText={setAddress}
            onSelectPlace={(place) => {
              geocodeAbortRef.current?.abort();
              setResolvingAddress(false);
              setAddress(place.address);
              setCoords({ lat: place.lat, lng: place.lng });
            }}
          />
          <p className="text-xs font-medium text-slate-600">
            {resolvingAddress
              ? 'Finding place name for selected pin...'
              : `Tap, drag pin, or use GPS (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`}
          </p>
          <MapPicker
            lat={coords.lat}
            lng={coords.lng}
            onChange={handlePinChange}
            heightClass="h-48"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={label.trim().length < 2 || address.trim().length < 3 || createMutation.isPending}
              onClick={() => createMutation.mutate()}
            >
              {createMutation.isPending ? 'Saving...' : 'Save Place'}
            </Button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin } from 'lucide-react';
import { useState } from 'react';
import { MapPicker } from '@/components/shared/MapPicker';
import { Pagination } from '@/components/ui/Pagination';
import {
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
  Modal,
  PageHeader,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { usePagination } from '@/hooks/usePagination';
import { api, extractApiError } from '@/services/api';
import type { SavedPlace } from '@/types/api.types';

export function CustomerSavedPlacesPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [address, setAddress] = useState('');
  const [coords, setCoords] = useState({ lat: 22.5726, lng: 88.3639 });
  const [err, setErr] = useState('');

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

  return (
    <div className="space-y-4">
      <PageHeader
        title="Saved Places"
        subtitle="Quickly select Home, Office, or frequent pickup/drop locations when booking."
        action={<Button onClick={() => setOpen(true)}>Add Place</Button>}
      />

      {err && <ErrorAlert message={err} />}

      {places.length === 0 ? (
        <EmptyState
          title="No saved places yet"
          description="Save Home or Work for one-tap pickup & drop entry."
          action={<Button onClick={() => setOpen(true)}>Add Saved Place</Button>}
        />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {paginatedPlaces.map((p) => (
              <Card key={p._id} className="flex flex-col justify-between space-y-3">
                <div>
                  <p className="flex items-center gap-1.5 font-semibold text-[#14213D]">
                    <MapPin className="h-4 w-4 text-[#F4B400]" />
                    {p.label}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">{p.address}</p>
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => deleteMutation.mutate(p._id)}
                  disabled={deleteMutation.isPending}
                >
                  Delete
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

      <Modal open={open} onClose={() => setOpen(false)} title="Add Saved Place">
        <div className="space-y-3">
          {err && <ErrorAlert message={err} />}
          <Input
            label="Label (e.g. Home, Office)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <Input
            label="Full Address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
          <p className="text-xs font-medium text-slate-600">
            Click map to pin ({coords.lat}, {coords.lng})
          </p>
          <MapPicker
            lat={coords.lat}
            lng={coords.lng}
            onChange={(lat, lng) => setCoords({ lat, lng })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={createMutation.isPending} onClick={() => createMutation.mutate()}>
              Save Place
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

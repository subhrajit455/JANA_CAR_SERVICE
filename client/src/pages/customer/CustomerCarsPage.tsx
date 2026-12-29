import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pagination } from '@/components/ui/Pagination';
import {
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
  Modal,
  NumberPlate,
  PageHeader,
  Select,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { usePagination } from '@/hooks/usePagination';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { Car } from '@/types/api.types';

export function CustomerCarsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Car | null>(null);
  const [photo, setPhoto] = useState<File | undefined>();
  const [form, setForm] = useState({
    make: '',
    modelName: '',
    registrationNumber: '',
    fuel: 'petrol' as Car['fuel'],
    transmission: 'manual' as Car['transmission'],
  });
  const [errorMsg, setErrorMsg] = useState('');

  const { data: cars = [], isLoading, error } = useQuery({
    queryKey: ['customer-cars'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Car[] }>('/customers/cars');
      return res.data.data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append('make', form.make);
      fd.append('modelName', form.modelName);
      fd.append('registrationNumber', form.registrationNumber.toUpperCase());
      fd.append('fuel', form.fuel);
      fd.append('transmission', form.transmission);
      if (photo) fd.append('photo', photo);

      if (editing) {
        await api.put(`/customers/cars/${editing._id}`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      } else {
        await api.post('/customers/cars', fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }
    },
    onSuccess: () => {
      setOpen(false);
      setEditing(null);
      setPhoto(undefined);
      setErrorMsg('');
      showToast('Car saved.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['customer-cars'] });
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (carId: string) => {
      await api.delete(`/customers/cars/${carId}`);
    },
    onSuccess: () => {
      showToast('Car deleted.', 'info');
      void queryClient.invalidateQueries({ queryKey: ['customer-cars'] });
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  const openAdd = () => {
    setEditing(null);
    setPhoto(undefined);
    setForm({ make: '', modelName: '', registrationNumber: '', fuel: 'petrol', transmission: 'manual' });
    setErrorMsg('');
    setOpen(true);
  };

  const openEdit = (car: Car) => {
    setEditing(car);
    setPhoto(undefined);
    setForm({
      make: car.make,
      modelName: car.modelName,
      registrationNumber: car.registrationNumber,
      fuel: car.fuel,
      transmission: car.transmission,
    });
    setErrorMsg('');
    setOpen(true);
  };

  const {
    page,
    setPage,
    pageSize,
    totalItems,
    totalPages,
    paginatedItems: paginatedCars,
  } = usePagination(cars, 6);

  if (isLoading) return <LoadingSpinner label="Loading your cars..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;

  return (
    <div className="space-y-4">
      <PageHeader
        title="My Cars"
        subtitle="Manage your vehicles and upload a photo so drivers recognize your car."
        action={<Button onClick={openAdd}>Add Car</Button>}
      />

      {errorMsg && <ErrorAlert message={errorMsg} />}

      {cars.length === 0 ? (
        <EmptyState
          title="No cars registered"
          description="Add your car details so drivers know what vehicle they will drive."
          action={<Button onClick={openAdd}>Add Your First Car</Button>}
        />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {paginatedCars.map((car) => (
              <Card key={car._id} className="space-y-3">
                {car.photoPath && (
                  <img
                    src={getPrivateUploadUrl(car.photoPath)}
                    alt={`${car.make} ${car.modelName}`}
                    className="h-32 w-full rounded-[8px] border border-slate-200 bg-slate-100 object-cover"
                  />
                )}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-[#14213D]">
                      {car.make} {car.modelName}
                    </h3>
                    <div className="mt-1 flex gap-2 text-xs capitalize text-slate-600">
                      <span className="rounded bg-[#F6F7F9] px-2 py-0.5">{car.fuel}</span>
                      <span className="rounded bg-[#F6F7F9] px-2 py-0.5">{car.transmission}</span>
                    </div>
                  </div>
                  <NumberPlate value={car.registrationNumber} />
                </div>

                <div className="flex gap-2 pt-1">
                  <Button size="sm" variant="outline" onClick={() => openEdit(car)}>
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => deleteMutation.mutate(car._id)}
                    disabled={deleteMutation.isPending}
                  >
                    Delete
                  </Button>
                </div>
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

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'Edit Car' : 'Add Car'}>
        <div className="space-y-3">
          {errorMsg && <ErrorAlert message={errorMsg} />}
          <Input
            label="Make"
            placeholder="Maruti Suzuki"
            value={form.make}
            onChange={(e) => setForm((p) => ({ ...p, make: e.target.value }))}
          />
          <Input
            label="Model"
            placeholder="Swift"
            value={form.modelName}
            onChange={(e) => setForm((p) => ({ ...p, modelName: e.target.value }))}
          />
          <Input
            label="Registration Number"
            placeholder="WB02AB1234"
            value={form.registrationNumber}
            onChange={(e) =>
              setForm((p) => ({ ...p, registrationNumber: e.target.value.toUpperCase() }))
            }
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Fuel"
              value={form.fuel}
              onChange={(e) => setForm((p) => ({ ...p, fuel: e.target.value as Car['fuel'] }))}
            >
              <option value="petrol">Petrol</option>
              <option value="diesel">Diesel</option>
              <option value="cng">CNG</option>
              <option value="electric">Electric</option>
              <option value="hybrid">Hybrid</option>
            </Select>
            <Select
              label="Transmission"
              value={form.transmission}
              onChange={(e) =>
                setForm((p) => ({ ...p, transmission: e.target.value as Car['transmission'] }))
              }
            >
              <option value="manual">Manual</option>
              <option value="automatic">Automatic</option>
            </Select>
          </div>
          <Input
            label="Car Photo (Optional)"
            type="file"
            accept="image/*"
            onChange={(e) => setPhoto(e.target.files?.[0])}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
              {saveMutation.isPending ? 'Saving...' : 'Save Car'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

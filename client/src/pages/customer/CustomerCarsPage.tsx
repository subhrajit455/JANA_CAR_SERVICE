import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Camera,
  CarFront,
  ChevronLeft,
  ChevronRight,
  Expand,
  Fuel,
  Pencil,
  Plus,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pagination } from '@/components/ui/Pagination';
import {
  BottomSheet,
  Button,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
  Modal,
  NumberPlate,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { usePagination } from '@/hooks/usePagination';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { Car } from '@/types/api.types';

const MAX_CAR_PHOTOS = 3;

function getCarPhotoList(car: Car): string[] {
  const combined = [
    ...(car.photoPaths ?? []),
    ...(car.photoPath ? [car.photoPath] : []),
  ];
  return Array.from(new Set(combined.filter(Boolean))).slice(0, MAX_CAR_PHOTOS);
}

function CarPhotoSlider({
  photos,
  alt,
  pauseAuto,
  onExpand,
  onAddPhoto,
  onImageError,
}: {
  photos: string[];
  alt: string;
  pauseAuto: boolean;
  onExpand: (index: number) => void;
  onAddPhoto: () => void;
  onImageError: (filename: string) => void;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const safeIndex = photos.length > 0 ? activeIndex % photos.length : 0;

  useEffect(() => {
    if (photos.length <= 1 || hovered || pauseAuto) return;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % photos.length);
    }, 3500);
    return () => window.clearInterval(id);
  }, [photos.length, hovered, pauseAuto]);

  const goPrev = () => {
    if (photos.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + photos.length) % photos.length);
  };

  const goNext = () => {
    if (photos.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % photos.length);
  };

  return (
    <div
      className="group relative h-48 w-full overflow-hidden bg-slate-100 sm:h-44"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null || photos.length <= 1) return;
        const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
        const delta = touchStartX.current - endX;
        touchStartX.current = null;
        if (Math.abs(delta) > 35) {
          if (delta > 0) goNext();
          else goPrev();
        }
      }}
    >
      {photos.length === 0 ? (
        <button
          type="button"
          onClick={onAddPhoto}
          className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#F6F7F9] to-slate-200/70 text-slate-500 transition hover:text-[#14213D]"
        >
          <CarFront className="h-10 w-10 text-[#14213D]/45" />
          <span className="text-[11px] font-semibold">Tap to add car photos</span>
        </button>
      ) : (
        <>
          {/* Horizontal Sliding Track */}
          <div
            className="flex h-full w-full transition-transform duration-500 ease-out"
            style={{ transform: `translateX(-${safeIndex * 100}%)` }}
          >
            {photos.map((filename) => (
              <img
                key={filename}
                src={getPrivateUploadUrl(filename)}
                alt={alt}
                onClick={() => onExpand(safeIndex)}
                onError={() => onImageError(filename)}
                className="h-full w-full shrink-0 cursor-pointer object-cover object-center"
              />
            ))}
          </div>

          {/* Top-Left Photo Count Badge */}
          {photos.length > 1 && (
            <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-[#14213D]/75 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-white backdrop-blur-xs">
              {safeIndex + 1} / {photos.length}
            </span>
          )}

          {/* Top-Right Expand Button */}
          <button
            type="button"
            onClick={() => onExpand(safeIndex)}
            aria-label={`View full photo of ${alt}`}
            className="absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-[#14213D]/75 text-white backdrop-blur-xs transition hover:bg-[#14213D]"
          >
            <Expand className="h-3.5 w-3.5" />
          </button>

          {/* Prev / Next Infinite Controls */}
          {photos.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goPrev();
                }}
                aria-label="Previous photo"
                className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#14213D] shadow-sm transition hover:bg-[#F4B400] sm:opacity-0 sm:group-hover:opacity-100"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goNext();
                }}
                aria-label="Next photo"
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#14213D] shadow-sm transition hover:bg-[#F4B400] sm:opacity-0 sm:group-hover:opacity-100"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              {/* Clickable Slide Indicator Dots */}
              <div className="absolute bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-[#14213D]/65 px-2.5 py-1 backdrop-blur-xs">
                {photos.map((filename, idx) => (
                  <button
                    key={filename}
                    type="button"
                    aria-label={`Photo ${idx + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveIndex(idx);
                    }}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === safeIndex ? 'w-4 bg-[#F4B400]' : 'w-1.5 bg-white/60 hover:bg-white'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

export function CustomerCarsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Car | null>(null);
  const [keptPhotoPaths, setKeptPhotoPaths] = useState<string[]>([]);
  const [newPhotos, setNewPhotos] = useState<File[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<{ car: Car; index: number } | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState({
    make: '',
    modelName: '',
    registrationNumber: '',
    fuel: 'petrol' as Car['fuel'],
    transmission: 'manual' as Car['transmission'],
  });
  const [errorMsg, setErrorMsg] = useState('');

  const newPhotoPreviewUrls = useMemo(
    () => newPhotos.map((file) => ({ file, url: URL.createObjectURL(file) })),
    [newPhotos],
  );

  useEffect(() => {
    return () => {
      newPhotoPreviewUrls.forEach((item) => URL.revokeObjectURL(item.url));
    };
  }, [newPhotoPreviewUrls]);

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
      if (editing) {
        fd.append('existingPhotoPaths', JSON.stringify(keptPhotoPaths));
      }
      for (const file of newPhotos) {
        fd.append('photos', file);
      }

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
      setKeptPhotoPaths([]);
      setNewPhotos([]);
      setErrorMsg('');
      showToast('Vehicle saved.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['customer-cars'] });
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (carId: string) => {
      await api.delete(`/customers/cars/${carId}`);
    },
    onSuccess: () => {
      setConfirmDeleteId(null);
      showToast('Vehicle removed.', 'info');
      void queryClient.invalidateQueries({ queryKey: ['customer-cars'] });
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  const openAdd = () => {
    setEditing(null);
    setKeptPhotoPaths([]);
    setNewPhotos([]);
    setForm({
      make: '',
      modelName: '',
      registrationNumber: '',
      fuel: 'petrol',
      transmission: 'manual',
    });
    setErrorMsg('');
    setOpen(true);
  };

  const openEdit = (car: Car) => {
    setEditing(car);
    setKeptPhotoPaths(getCarPhotoList(car));
    setNewPhotos([]);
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

  const handleSelectFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remainingSlots = Math.max(0, MAX_CAR_PHOTOS - (keptPhotoPaths.length + newPhotos.length));
    if (remainingSlots <= 0) {
      showToast(`Maximum ${MAX_CAR_PHOTOS} photos allowed per car.`, 'info');
      return;
    }
    const picked = Array.from(files).slice(0, remainingSlots);
    setNewPhotos((prev) => [...prev, ...picked]);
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

  const totalSelectedPhotos = keptPhotoPaths.length + newPhotos.length;
  const previewPhotos = previewState
    ? getCarPhotoList(previewState.car).filter((p) => !failedImages[p])
    : [];
  const activePreviewIdx =
    previewState && previewPhotos.length > 0 ? previewState.index % previewPhotos.length : 0;

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-6">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-[#14213D] sm:text-2xl">My Cars</h1>
            <span className="rounded-full bg-[#14213D]/10 px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#14213D]">
              {cars.length}
            </span>
          </div>
          <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">
            Manage your vehicles and upload multiple photos so drivers recognize your car.
          </p>
        </div>

        <Button
          size="sm"
          onClick={openAdd}
          className="min-h-[38px] shrink-0 gap-1.5 rounded-[10px] px-3.5 font-bold"
        >
          <Plus className="h-4 w-4" />
          Add Car
        </Button>
      </div>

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
            {paginatedCars.map((car) => {
              const carPhotos = getCarPhotoList(car).filter((p) => !failedImages[p]);
              const isConfirmingDelete = confirmDeleteId === car._id;

              return (
                <div
                  key={car._id}
                  className="flex flex-col justify-between overflow-hidden rounded-[16px] border border-slate-200/90 bg-white shadow-xs transition hover:border-[#14213D]/35 hover:shadow-sm"
                >
                  {/* Clean Unobstructed Infinite Photo Slider */}
                  <CarPhotoSlider
                    photos={carPhotos}
                    alt={`${car.make} ${car.modelName}`}
                    pauseAuto={open || Boolean(previewState)}
                    onExpand={(idx) => setPreviewState({ car, index: idx })}
                    onAddPhoto={() => openEdit(car)}
                    onImageError={(filename) =>
                      setFailedImages((prev) => ({ ...prev, [filename]: true }))
                    }
                  />

                  {/* Structured Card Body */}
                  <div className="flex flex-1 flex-col justify-between space-y-3 p-4">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2.5">
                        <h3 className="min-w-0 truncate text-base font-bold leading-snug text-[#14213D]">
                          {car.make} {car.modelName}
                        </h3>
                        <div className="shrink-0">
                          <NumberPlate value={car.registrationNumber} />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold capitalize text-slate-600">
                        <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-slate-200/80 bg-[#F6F7F9] px-2.5 py-1">
                          <Fuel className="h-3.5 w-3.5 text-[#14213D]" />
                          {car.fuel}
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-slate-200/80 bg-[#F6F7F9] px-2.5 py-1">
                          <Settings2 className="h-3.5 w-3.5 text-[#14213D]" />
                          {car.transmission}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                      {isConfirmingDelete ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-9 flex-1 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={deleteMutation.isPending}
                            onClick={() => deleteMutation.mutate(car._id)}
                            className="h-9 flex-1 rounded-[10px] bg-[#B3261E] px-3 text-xs font-semibold text-white hover:bg-[#991b1b] disabled:opacity-60"
                          >
                            Confirm Delete
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openEdit(car)}
                            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] border border-slate-200 bg-[#F6F7F9] px-3 text-xs font-semibold text-[#14213D] transition hover:bg-slate-200/70"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit Details
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(car._id)}
                            aria-label={`Delete ${car.make} ${car.modelName}`}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-slate-200 text-[#B3261E] transition hover:bg-[#B3261E]/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {totalPages > 1 && (
            <Pagination
              page={page}
              totalPages={totalPages}
              totalItems={totalItems}
              pageSize={pageSize}
              onPageChange={setPage}
            />
          )}
        </div>
      )}

      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'Edit Vehicle Details' : 'Add New Vehicle'}
      >
        <div className="space-y-4">
          {errorMsg && <ErrorAlert message={errorMsg} />}

          {/* Multi-Photo Gallery Manager */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#14213D]">
                Vehicle Photos ({totalSelectedPhotos}/{MAX_CAR_PHOTOS})
              </span>
              <span className="text-slate-500">Slide order starts from Cover</span>
            </div>

            <div className="flex flex-wrap gap-2.5">
              {keptPhotoPaths.map((filename, idx) => (
                <div
                  key={filename}
                  className="relative h-16 w-20 overflow-hidden rounded-[10px] border border-slate-200 bg-[#F6F7F9]"
                >
                  <img
                    src={getPrivateUploadUrl(filename)}
                    alt={`Vehicle ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  {idx === 0 && (
                    <span className="absolute bottom-1 left-1 rounded bg-[#14213D]/85 px-1.5 py-0.5 text-[9px] font-bold text-[#F4B400]">
                      Cover
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label="Remove existing photo"
                    onClick={() =>
                      setKeptPhotoPaths((prev) => prev.filter((item) => item !== filename))
                    }
                    className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#14213D]/85 text-white hover:bg-[#B3261E]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}

              {newPhotoPreviewUrls.map((item, idx) => (
                <div
                  key={`${item.file.name}-${idx}`}
                  className="relative h-16 w-20 overflow-hidden rounded-[10px] border border-[#F4B400] bg-[#F6F7F9]"
                >
                  <img
                    src={item.url}
                    alt={item.file.name}
                    className="h-full w-full object-cover"
                  />
                  {keptPhotoPaths.length === 0 && idx === 0 && (
                    <span className="absolute bottom-1 left-1 rounded bg-[#14213D]/85 px-1.5 py-0.5 text-[9px] font-bold text-[#F4B400]">
                      Cover
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove ${item.file.name}`}
                    onClick={() =>
                      setNewPhotos((prev) => prev.filter((_, fileIdx) => fileIdx !== idx))
                    }
                    className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#14213D]/85 text-white hover:bg-[#B3261E]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}

              {totalSelectedPhotos < MAX_CAR_PHOTOS && (
                <label className="flex h-16 w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-[10px] border border-dashed border-slate-300 bg-[#F6F7F9] text-slate-600 transition hover:border-[#14213D] hover:text-[#14213D]">
                  <Camera className="h-4 w-4" />
                  <span className="text-[10px] font-bold">Add Photos</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      handleSelectFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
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
          </div>

          <Input
            label="Registration Number"
            placeholder="WB02AB1234"
            className="font-mono font-bold tracking-wider uppercase"
            value={form.registrationNumber}
            onChange={(e) =>
              setForm((p) => ({ ...p, registrationNumber: e.target.value.toUpperCase() }))
            }
          />

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#14213D]">Transmission</p>
            <div className="grid grid-cols-2 gap-2">
              {(['manual', 'automatic'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, transmission: t }))}
                  className={`min-h-[40px] rounded-[10px] border text-xs font-bold capitalize transition ${
                    form.transmission === t
                      ? 'border-[#14213D] bg-[#14213D] text-white'
                      : 'border-slate-200 bg-white text-[#14213D] hover:bg-slate-50'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#14213D]">Fuel Type</p>
            <div className="flex flex-wrap gap-1.5">
              {(['petrol', 'diesel', 'cng', 'electric', 'hybrid'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, fuel: f }))}
                  className={`min-h-[36px] rounded-[8px] border px-3 text-xs font-semibold uppercase transition ${
                    form.fuel === f
                      ? 'border-[#14213D] bg-[#14213D] text-white'
                      : 'border-slate-200 bg-[#F6F7F9] text-[#14213D] hover:bg-slate-200/70'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-2.5 pt-2">
            <Button variant="outline" className="flex-1" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              className="flex-1"
              disabled={
                !form.make.trim() ||
                !form.modelName.trim() ||
                !form.registrationNumber.trim() ||
                saveMutation.isPending
              }
              onClick={() => saveMutation.mutate()}
            >
              {saveMutation.isPending ? 'Saving...' : 'Save Vehicle'}
            </Button>
          </div>
        </div>
      </BottomSheet>

      {/* Lightbox Infinite Slider Modal */}
      <Modal
        open={Boolean(previewState)}
        onClose={() => setPreviewState(null)}
        title={
          previewState
            ? `${previewState.car.make} ${previewState.car.modelName}`
            : 'Vehicle Photos'
        }
      >
        {previewState && previewPhotos.length > 0 && (
          <div className="space-y-3">
            <div className="relative overflow-hidden rounded-[12px] border border-slate-200 bg-[#F6F7F9]">
              <img
                src={getPrivateUploadUrl(previewPhotos[activePreviewIdx])}
                alt={`${previewState.car.make} ${previewState.car.modelName} ${activePreviewIdx + 1}`}
                className="max-h-[60vh] w-full object-contain"
              />
              {previewPhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous vehicle photo"
                    onClick={() =>
                      setPreviewState((prev) =>
                        prev
                          ? {
                              ...prev,
                              index:
                                (prev.index - 1 + previewPhotos.length) %
                                previewPhotos.length,
                            }
                          : null,
                      )
                    }
                    className="absolute left-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#14213D] shadow-sm hover:bg-[#F4B400]"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next vehicle photo"
                    onClick={() =>
                      setPreviewState((prev) =>
                        prev
                          ? {
                              ...prev,
                              index: (prev.index + 1) % previewPhotos.length,
                            }
                          : null,
                      )
                    }
                    className="absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#14213D] shadow-sm hover:bg-[#F4B400]"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                  <span className="absolute bottom-2.5 left-1/2 -translate-x-1/2 rounded-full bg-[#14213D]/80 px-3 py-0.5 text-xs font-bold tabular-nums text-white">
                    {activePreviewIdx + 1} / {previewPhotos.length}
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center justify-between">
              <NumberPlate value={previewState.car.registrationNumber} />
              <span className="text-xs font-semibold capitalize text-slate-600">
                {previewState.car.fuel} • {previewState.car.transmission}
              </span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

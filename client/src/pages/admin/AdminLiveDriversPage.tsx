import { useQuery } from '@tanstack/react-query';
import L from 'leaflet';
import {
  Car,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  Navigation,
  Phone,
  Radio,
  RefreshCw,
  Search,
  Star,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  LoadingSpinner,
  PageHeader,
  StatusBadge,
} from '@/components/ui/Primitives';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { BookingStatus, TripType } from '@/types/api.types';
import { formatDateTime, formatInr } from '@/utils/format';

type LiveActivityState = 'available' | 'on_trip' | 'offline';
type LiveFilter = 'active' | 'available' | 'on_trip' | 'offline' | 'all';

interface LiveDriverRow {
  _id: string;
  driverId: string;
  user: {
    _id: string;
    name: string;
    email: string;
    phone: string;
  };
  photoPath: string;
  licenceNumber: string;
  address: {
    area: string;
    city: string;
    state: string;
  };
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
  upiId: string;
  isOnline: boolean;
  ratingAvg: number;
  ratingCount: number;
  singleTripChargePaise: number;
  roundTripChargePaise: number;
  perKmRatePaise?: number;
  hourlyRatePaise?: number;
  netDuePaise: number;
  updatedAt: string;
  activityState: LiveActivityState;
  activeBooking: {
    _id: string;
    bookingCode: string;
    status: BookingStatus;
    tripType: TripType;
    pickupAddress: string;
    dropAddress: string;
    startTime: string;
    liveLocation?: {
      type: 'Point';
      coordinates: [number, number];
    };
    liveLocationUpdatedAt?: string;
    customerId?: { _id: string; name: string; phone?: string };
    carId?: { make: string; modelName: string; registrationNumber: string };
  } | null;
}

interface LiveDriversResponse {
  summary: {
    totalApproved: number;
    onlineCount: number;
    availableCount: number;
    onTripCount: number;
    offlineCount: number;
  };
  drivers: LiveDriverRow[];
}

function getDriverCoords(driver: LiveDriverRow): [number, number] | null {
  const coords =
    driver.activeBooking?.liveLocation?.coordinates ?? driver.location?.coordinates;
  if (
    !coords ||
    coords.length !== 2 ||
    !Number.isFinite(coords[0]) ||
    !Number.isFinite(coords[1])
  ) {
    return null;
  }
  return [coords[1], coords[0]]; // [lat, lng]
}

function createDriverPinIcon(state: LiveActivityState, selected: boolean) {
  const bg =
    state === 'on_trip' ? '#F4B400' : state === 'available' ? '#1E7F4F' : '#B3261E';
  const stroke = selected ? '#14213D' : '#FFFFFF';
  const inner = state === 'on_trip' ? '#14213D' : '#FFFFFF';
  const size = selected ? 38 : 30;
  return L.divIcon({
    className: '',
    html: `<div style="filter:drop-shadow(0 3px 6px rgba(20,33,61,0.35));display:flex;align-items:center;justify-content:center;">
      <svg width="${size}" height="${Math.round(size * 1.25)}" viewBox="0 0 32 40" fill="none" aria-hidden="true">
        <path d="M16 1C7.716 1 1 7.716 1 16c0 10.5 15 23 15 23s15-12.5 15-23C31 7.716 24.284 1 16 1Z" fill="${bg}" stroke="${stroke}" stroke-width="${selected ? 3 : 2}"/>
        <circle cx="16" cy="15.5" r="5" fill="${inner}"/>
      </svg>
    </div>`,
    iconSize: [size, Math.round(size * 1.25)],
    iconAnchor: [Math.round(size / 2), Math.round(size * 1.22)],
    popupAnchor: [0, -Math.round(size * 1.1)],
  });
}

function isMapReady(map: L.Map | null): map is L.Map {
  if (!map) return false;
  const internal = map as unknown as {
    _loaded?: boolean;
    _mapPane?: HTMLElement;
    _container?: HTMLElement & { _leaflet_id?: number };
  };
  return Boolean(internal._loaded && internal._mapPane && internal._container?._leaflet_id);
}

function LiveFleetMap({
  drivers,
  selectedDriverId,
  onSelectDriver,
  isFullscreen = false,
}: {
  drivers: LiveDriverRow[];
  selectedDriverId: string | null;
  onSelectDriver: (id: string) => void;
  isFullscreen?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const fittedRef = useRef(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [22.5726, 88.3639],
      zoom: 12,
      maxZoom: 18,
      zoomControl: true,
    });

    const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    let fallbackApplied = false;
    tileLayer.on('tileerror', () => {
      if (fallbackApplied || !isMapReady(mapRef.current)) return;
      fallbackApplied = true;
      tileLayer.setUrl(
        'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
      );
      tileLayer.redraw();
    });

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const initTimer = window.setTimeout(() => {
      if (isMapReady(mapRef.current)) {
        mapRef.current.invalidateSize({ animate: false });
      }
    }, 100);

    const ro = new ResizeObserver(() => {
      if (isMapReady(mapRef.current)) {
        mapRef.current.invalidateSize({ animate: false });
      }
    });
    ro.observe(el);

    return () => {
      window.clearTimeout(initTimer);
      ro.disconnect();
      if (mapRef.current) {
        mapRef.current.stop();
        mapRef.current.off();
        mapRef.current.remove();
        mapRef.current = null;
      }
      layerGroupRef.current = null;
      fittedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!isMapReady(map) || !group) return;

    group.clearLayers();
    const boundsPts: L.LatLngExpression[] = [];

    for (const d of drivers) {
      const pos = getDriverCoords(d);
      if (!pos) continue;
      boundsPts.push(pos);

      const isSelected = selectedDriverId === d.driverId;
      const marker = L.marker(pos, {
        icon: createDriverPinIcon(d.activityState, isSelected),
        zIndexOffset: isSelected ? 600 : d.activityState === 'on_trip' ? 300 : 100,
      });

      const statusText =
        d.activityState === 'on_trip'
          ? `On Trip (${d.activeBooking?.bookingCode ?? ''})`
          : d.activityState === 'available'
            ? 'Online & Available'
            : 'Offline';

      marker.bindPopup(
        `<div style="font-size:12px;min-width:160px;">
          <strong style="color:#14213D;">${d.user.name}</strong><br/>
          <span style="color:#475569;">${statusText}</span><br/>
          <span style="color:#64748B;">${d.address.area}, ${d.address.city}</span>
        </div>`,
      );
      marker.on('click', () => onSelectDriver(d.driverId));
      marker.addTo(group);

      if (isSelected) {
        map.setView(pos, Math.max(map.getZoom(), 14), { animate: true });
        marker.openPopup();
      }
    }

    if (!selectedDriverId && !fittedRef.current && boundsPts.length > 0) {
      if (boundsPts.length === 1) {
        map.setView(boundsPts[0]!, 13, { animate: false });
      } else {
        map.fitBounds(L.latLngBounds(boundsPts), { padding: [40, 40], maxZoom: 14 });
      }
      fittedRef.current = true;
    }
  }, [drivers, selectedDriverId, onSelectDriver]);

  return (
    <div className={isFullscreen ? 'relative min-h-0 w-full flex-1' : 'relative h-72 w-full sm:h-80'}>
      <div
        ref={containerRef}
        className="h-full w-full rounded-[14px] border border-slate-200 bg-slate-100"
      />
    </div>
  );
}

export function AdminLiveDriversPage() {
  const [filter, setFilter] = useState<LiveFilter>('active');
  const [search, setSearch] = useState('');
  const [showMap, setShowMap] = useState(true);
  const [mapFullscreen, setMapFullscreen] = useState(false);
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);

  useEffect(() => {
    if (!mapFullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMapFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mapFullscreen]);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['admin-live-drivers'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: LiveDriversResponse }>(
        '/admin/live-drivers',
      );
      return res.data.data;
    },
    refetchInterval: 15000,
  });

  const filteredDrivers = useMemo(() => {
    const list = data?.drivers ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((d) => {
      const matchesFilter =
        filter === 'all' ||
        (filter === 'active' && (d.isOnline || d.activityState === 'on_trip')) ||
        d.activityState === filter;
      const matchesQuery =
        !q ||
        d.user.name.toLowerCase().includes(q) ||
        d.user.phone.includes(q) ||
        d.licenceNumber.toLowerCase().includes(q) ||
        d.address.area.toLowerCase().includes(q) ||
        d.address.city.toLowerCase().includes(q) ||
        (d.activeBooking?.bookingCode ?? '').toLowerCase().includes(q);
      return matchesFilter && matchesQuery;
    });
  }, [data?.drivers, filter, search]);

  if (isLoading) return <LoadingSpinner label="Loading active drivers..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;
  if (!data) return null;

  const { summary } = data;
  const activeCount = summary.availableCount + summary.onTripCount;

  return (
    <div className="space-y-5 pb-6">
      <PageHeader
        title="Active Drivers Monitor"
        subtitle="Live online drivers, active trips, and real-time GPS coverage across the fleet."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowMap((prev) => !prev)}
              className="gap-1.5"
            >
              <MapIcon className="h-4 w-4" />
              {showMap ? 'Hide Map' : 'Show Map'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={isFetching}
              onClick={() => void refetch()}
              className="gap-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        }
      />

      {/* Interactive Status Filter KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setFilter('active');
            setSelectedDriverId(null);
          }}
          className="text-left"
        >
          <Card
            className={`h-full rounded-[16px] p-4 transition ${
              filter === 'active'
                ? 'border-[#14213D] bg-[#14213D]/[0.03] ring-1 ring-[#14213D]'
                : 'border-slate-200/90 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">Total Active</p>
              <Radio className="h-4 w-4 text-[#1E7F4F]" />
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-[#14213D]">
              {activeCount}
            </p>
            <p className="text-[11px] text-slate-500">Online or currently on trip</p>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => {
            setFilter('available');
            setSelectedDriverId(null);
          }}
          className="text-left"
        >
          <Card
            className={`h-full rounded-[16px] p-4 transition ${
              filter === 'available'
                ? 'border-[#1E7F4F] bg-[#ECFDF5]/60 ring-1 ring-[#1E7F4F]'
                : 'border-slate-200/90 hover:border-emerald-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">Online &amp; Available</p>
              <span className="h-2.5 w-2.5 rounded-full bg-[#1E7F4F]" />
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-[#1E7F4F]">
              {summary.availableCount}
            </p>
            <p className="text-[11px] text-slate-500">Ready for booking now</p>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => {
            setFilter('on_trip');
            setSelectedDriverId(null);
          }}
          className="text-left"
        >
          <Card
            className={`h-full rounded-[16px] p-4 transition ${
              filter === 'on_trip'
                ? 'border-[#F4B400] bg-[#FFF8E1] ring-1 ring-[#F4B400]'
                : 'border-slate-200/90 hover:border-amber-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">On Active Trip</p>
              <Car className="h-4 w-4 text-[#B45309]" />
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-[#14213D]">
              {summary.onTripCount}
            </p>
            <p className="text-[11px] text-slate-500">Confirmed / Accepted / Started</p>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => {
            setFilter('offline');
            setSelectedDriverId(null);
          }}
          className="text-left"
        >
          <Card
            className={`h-full rounded-[16px] p-4 transition ${
              filter === 'offline'
                ? 'border-[#B3261E] bg-red-50/70 ring-1 ring-[#B3261E]'
                : 'border-slate-200/90 hover:border-red-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">Approved Offline</p>
              <span className="h-2.5 w-2.5 rounded-full bg-[#B3261E]" />
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-[#B3261E]">
              {summary.offlineCount}
            </p>
            <p className="text-[11px] text-slate-500">Out of {summary.totalApproved} approved</p>
          </Card>
        </button>
      </div>

      {/* Live Fleet Map (inline card or full-screen overlay) */}
      {showMap && (
        <div
          className={
            mapFullscreen
              ? '!m-0 fixed inset-0 z-[60] flex h-[100dvh] w-screen flex-col gap-3 bg-white p-3 sm:p-5'
              : 'space-y-3 rounded-[16px] border border-slate-200/90 bg-white p-4 shadow-2xs'
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-bold text-[#14213D]">Live Fleet Map</span>
              <span className="inline-flex items-center gap-1.5 text-slate-600">
                <span className="h-2.5 w-2.5 rounded-full bg-[#1E7F4F]" /> Available
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-600">
                <span className="h-2.5 w-2.5 rounded-full bg-[#F4B400]" /> On Trip
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-[#B3261E]">
                <span className="h-2.5 w-2.5 rounded-full bg-[#B3261E]" /> Offline
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {mapFullscreen && (
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { key: 'active', label: `Active (${activeCount})` },
                      { key: 'available', label: `Available (${summary.availableCount})` },
                      { key: 'on_trip', label: `On Trip (${summary.onTripCount})` },
                      { key: 'offline', label: `Offline (${summary.offlineCount})` },
                      { key: 'all', label: `All (${summary.totalApproved})` },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setFilter(item.key);
                        setSelectedDriverId(null);
                      }}
                      className={`rounded-[8px] px-2.5 py-1 text-[11px] font-bold transition ${
                        filter === item.key
                          ? 'bg-[#14213D] text-white'
                          : 'bg-[#F6F7F9] text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}

              {selectedDriverId && (
                <button
                  type="button"
                  onClick={() => setSelectedDriverId(null)}
                  className="font-semibold text-[#14213D] underline"
                >
                  Reset selection
                </button>
              )}

              <Button
                size="sm"
                variant="outline"
                onClick={() => setMapFullscreen((prev) => !prev)}
                className="h-8 gap-1.5 px-2.5 text-xs font-bold"
              >
                {mapFullscreen ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" />
                    Exit Full Map
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" />
                    Full Map
                  </>
                )}
              </Button>
            </div>
          </div>

          <LiveFleetMap
            key={mapFullscreen ? 'full' : 'inline'}
            drivers={filteredDrivers}
            selectedDriverId={selectedDriverId}
            onSelectDriver={(id) => setSelectedDriverId(id)}
            isFullscreen={mapFullscreen}
          />
        </div>
      )}

      {/* Search & View Toolbar */}
      <Card className="flex flex-col gap-3 rounded-[16px] border-slate-200/90 p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-bold text-[#14213D]">
            Showing {filteredDrivers.length}{' '}
            {filteredDrivers.length === 1 ? 'driver' : 'drivers'}
          </span>
          <span className="rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-bold text-[#1E7F4F]">
            Auto-sync 15s
          </span>
          {filter !== 'all' && (
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="ml-1 font-semibold text-slate-500 underline hover:text-[#14213D]"
            >
              Show all {summary.totalApproved}
            </button>
          )}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search name, phone, area, or JCS-..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-h-[40px] w-full rounded-[10px] border border-slate-200 bg-[#F6F7F9] pl-9 pr-3 text-sm text-[#14213D] placeholder:text-slate-400 focus:border-[#14213D] focus:bg-white focus:outline-none"
          />
        </div>
      </Card>

      {/* Active Driver Cards */}
      {filteredDrivers.length === 0 ? (
        <EmptyState
          title="No drivers match this view"
          description="Try switching filter cards above or clearing your search query."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredDrivers.map((d) => {
            const isSelected = selectedDriverId === d.driverId;
            const syncedAt =
              d.activeBooking?.liveLocationUpdatedAt ?? d.updatedAt;
            return (
              <Card
                key={d._id}
                className={`flex flex-col justify-between space-y-3.5 rounded-[16px] p-4 transition ${
                  isSelected
                    ? 'border-[#14213D] ring-1 ring-[#14213D]'
                    : 'border-slate-200/90 hover:border-slate-300'
                }`}
              >
                <div className="space-y-3">
                  {/* Top Header */}
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/admin/drivers/${d.driverId}`}
                      className="flex min-w-0 items-center gap-3 group"
                    >
                      <div className="relative shrink-0">
                        <Avatar
                          name={d.user.name}
                          src={getPrivateUploadUrl(d.photoPath)}
                          size="md"
                        />
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white ${
                            d.activityState === 'available'
                              ? 'bg-[#1E7F4F]'
                              : d.activityState === 'on_trip'
                                ? 'bg-[#F4B400]'
                                : 'bg-[#B3261E]'
                          }`}
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-bold text-[#14213D] group-hover:underline">
                          {d.user.name}
                        </p>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1 font-semibold text-[#14213D]">
                            <Star className="h-3 w-3 fill-[#F4B400] text-[#F4B400]" />
                            {d.ratingAvg > 0 ? d.ratingAvg.toFixed(1) : 'New'}
                          </span>
                          <span>•</span>
                          <span className="font-mono">{d.user.phone}</span>
                        </div>
                      </div>
                    </Link>

                    {d.activityState === 'on_trip' && d.activeBooking ? (
                      <StatusBadge status={d.activeBooking.status} />
                    ) : d.activityState === 'available' ? (
                      <span className="shrink-0 rounded-full border border-[#1E7F4F]/20 bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-bold text-[#1E7F4F]">
                        Available
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-[#B3261E]">
                        Offline
                      </span>
                    )}
                  </div>

                  {/* Location & Licence Meta */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#1E7F4F]" />
                      {d.address.area}, {d.address.city}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-[6px] border border-slate-200 bg-[#F6F7F9] px-2 py-0.5 font-mono text-[10px] font-bold text-[#14213D]">
                      <span className="rounded bg-[#14213D] px-1 py-0.5 font-sans text-[8px] text-[#F4B400]">
                        DL
                      </span>
                      {d.licenceNumber}
                    </span>
                  </div>

                  {/* Active Booking Info Box */}
                  {d.activeBooking ? (
                    <div className="space-y-1.5 rounded-[12px] border border-amber-200 bg-[#FFF8E1]/70 p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 font-mono font-bold text-[#14213D]">
                          <Navigation className="h-3 w-3 text-[#B45309]" />
                          {d.activeBooking.bookingCode} • {d.activeBooking.tripType.toUpperCase()}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-600">
                          {d.activeBooking.customerId?.name ?? 'Customer'}
                        </span>
                      </div>
                      <p className="line-clamp-1 text-slate-700">
                        {d.activeBooking.pickupAddress} → {d.activeBooking.dropAddress}
                      </p>
                      {d.activeBooking.carId && (
                        <p className="text-[11px] text-slate-500">
                          Car: {d.activeBooking.carId.make} {d.activeBooking.carId.modelName} (
                          {d.activeBooking.carId.registrationNumber})
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between rounded-[12px] bg-[#F6F7F9] px-3 py-2 text-xs tabular-nums">
                      <span className="text-slate-500">
                        1W {formatInr(d.singleTripChargePaise)} • RT{' '}
                        {formatInr(d.roundTripChargePaise)}
                      </span>
                      <span className="font-semibold text-[#14213D]">
                        {d.perKmRatePaise ? `${formatInr(d.perKmRatePaise)}/km` : 'Base'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Card Footer Actions */}
                <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <span className="text-[10px] font-medium text-slate-400">
                    GPS: {formatDateTime(syncedAt)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={`tel:${d.user.phone}`}
                      title={`Call ${d.user.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-slate-200 bg-white text-[#14213D] transition hover:bg-slate-50"
                    >
                      <Phone className="h-3.5 w-3.5 text-[#1E7F4F]" />
                    </a>
                    {showMap && getDriverCoords(d) && (
                      <Button
                        size="sm"
                        variant={isSelected ? 'primary' : 'outline'}
                        onClick={() =>
                          setSelectedDriverId(isSelected ? null : d.driverId)
                        }
                        className="h-8 gap-1 px-2.5 text-xs"
                      >
                        <LocateFixed className="h-3.5 w-3.5" />
                        Locate
                      </Button>
                    )}
                    <Link to={`/admin/drivers/${d.driverId}`}>
                      <Button size="sm" variant="outline" className="h-8 px-2.5 text-xs">
                        Inspect
                      </Button>
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  Button,
  Card,
  ErrorAlert,
  Input,
  LoadingSpinner,
  PageHeader,
  Select,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError } from '@/services/api';
import type { MarkupType, PlatformSettings } from '@/types/api.types';
import { formatInr } from '@/utils/format';

export function AdminSettingsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [form, setForm] = useState<PlatformSettings>({
    markupType: 'fixed',
    markupValue: 20000,
    hourlyRatePaise: 25000,
    minimumHours: 2,
    extraHourRatePaise: 30000,
    perKmRatePaise: 0,
    advancePercent: 20,
    driverResponseMinutes: 10,
    freeCancelHoursBeforePickup: 2,
    searchRadiusKm: 15,
    adminUpiId: '',
    adminUpiName: '',
  });
  const [err, setErr] = useState('');

  const { data: settings, isLoading } = useQuery({
    queryKey: ['admin-settings'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: PlatformSettings }>('/admin/settings');
      return res.data.data;
    },
  });

  useEffect(() => {
    if (settings) setForm({ ...settings, perKmRatePaise: settings.perKmRatePaise ?? 0 });
  }, [settings]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      await api.patch('/admin/settings', {
        markupType: form.markupType,
        markupValue: form.markupValue,
        hourlyRatePaise: form.hourlyRatePaise,
        minimumHours: form.minimumHours,
        extraHourRatePaise: form.extraHourRatePaise,
        perKmRatePaise: form.perKmRatePaise ?? 0,
        advancePercent: form.advancePercent,
        driverResponseMinutes: form.driverResponseMinutes,
        freeCancelHoursBeforePickup: form.freeCancelHoursBeforePickup,
        searchRadiusKm: form.searchRadiusKm,
        adminUpiId: form.adminUpiId,
        adminUpiName: form.adminUpiName,
      });
    },
    onSuccess: () => {
      setErr('');
      showToast('Platform settings saved. Confirmed bookings stay locked.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-settings'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  if (isLoading) return <LoadingSpinner label="Loading platform settings..." />;

  const sampleDriverChargePaise = 100000;
  const sampleMarkupPaise =
    form.markupType === 'fixed'
      ? form.markupValue
      : Math.round((sampleDriverChargePaise * form.markupValue) / 100);
  const sampleTotalPaise = sampleDriverChargePaise + sampleMarkupPaise;
  const sampleAdvancePaise = Math.round((sampleTotalPaise * form.advancePercent) / 100);
  const sampleBalancePaise = sampleTotalPaise - sampleAdvancePaise;
  const sampleDuePaise = sampleAdvancePaise - sampleMarkupPaise;

  return (
    <div className="max-w-4xl space-y-5 pb-6">
      <PageHeader
        title="Platform Settings"
        subtitle="Configure markup, per-KM and hourly minimums, advance %, response windows, and Admin collection UPI."
      />
      {err && <ErrorAlert message={err} />}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Markup & Advance */}
        <Card className="space-y-4 rounded-[16px] border-slate-200/90 p-4 sm:p-5">
          <div>
            <h2 className="text-sm font-bold text-[#14213D]">Commission, Markup &amp; Advance</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Applied server-side on every booking. Existing confirmed rides remain price-locked.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Markup Type"
              value={form.markupType}
              onChange={(e) => setForm((p) => ({ ...p, markupType: e.target.value as MarkupType }))}
            >
              <option value="fixed">Fixed (₹)</option>
              <option value="percentage">Percentage (%)</option>
            </Select>

            <Input
              label={form.markupType === 'fixed' ? 'Markup Amount (₹)' : 'Markup (%)'}
              type="number"
              min={0}
              value={form.markupType === 'fixed' ? form.markupValue / 100 : form.markupValue}
              onChange={(e) => {
                const v = Number(e.target.value);
                setForm((p) => ({
                  ...p,
                  markupValue: p.markupType === 'fixed' ? Math.round(v * 100) : v,
                }));
              }}
            />

            <Input
              label="Advance % (10–20)"
              type="number"
              min={10}
              max={20}
              value={form.advancePercent}
              onChange={(e) => setForm((p) => ({ ...p, advancePercent: Number(e.target.value) }))}
            />
          </div>

          <div className="rounded-[12px] border border-slate-200 bg-[#F6F7F9] p-3 text-xs">
            <p className="font-bold text-[#14213D]">Live Preview (on ₹1,000 Driver Charge)</p>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5 tabular-nums text-slate-600">
              <span>Customer Total: <strong className="text-[#14213D]">{formatInr(sampleTotalPaise)}</strong></span>
              <span>Online Advance: <strong className="text-[#14213D]">{formatInr(sampleAdvancePaise)}</strong></span>
              <span>Driver Balance: <strong className="text-[#14213D]">{formatInr(sampleBalancePaise)}</strong></span>
              <span>
                Net Settlement:{' '}
                <strong className={sampleDuePaise >= 0 ? 'text-[#1E7F4F]' : 'text-[#B3261E]'}>
                  {sampleDuePaise >= 0
                    ? `Pay ${formatInr(sampleDuePaise)}`
                    : `Collect ${formatInr(Math.abs(sampleDuePaise))}`}
                </strong>
              </span>
            </div>
          </div>
        </Card>

        {/* Hourly & Per-KM Floor */}
        <Card className="space-y-4 rounded-[16px] border-slate-200/90 p-4 sm:p-5">
          <div>
            <h2 className="text-sm font-bold text-[#14213D]">Hourly &amp; Per-KM Rate Floors</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Drivers can set custom rates equal to or above these platform minimums.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Hourly Floor (₹/hr)"
              type="number"
              min={10}
              value={form.hourlyRatePaise / 100}
              onChange={(e) =>
                setForm((p) => ({ ...p, hourlyRatePaise: Math.round(Number(e.target.value) * 100) }))
              }
            />

            <Input
              label="Minimum Booked Hours"
              type="number"
              min={1}
              max={24}
              value={form.minimumHours}
              onChange={(e) => setForm((p) => ({ ...p, minimumHours: Number(e.target.value) }))}
            />

            <Input
              label="Overtime Extra-Hour Rate (₹/hr)"
              type="number"
              min={0}
              value={form.extraHourRatePaise / 100}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  extraHourRatePaise: Math.round(Number(e.target.value) * 100),
                }))
              }
            />

            <Input
              label="Per-KM Minimum Floor (₹/km)"
              type="number"
              min={0}
              value={(form.perKmRatePaise ?? 0) / 100}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  perKmRatePaise: Math.round(Number(e.target.value) * 100),
                }))
              }
            />
          </div>
        </Card>

        {/* Operations & Discovery */}
        <Card className="space-y-4 rounded-[16px] border-slate-200/90 p-4 sm:p-5">
          <div>
            <h2 className="text-sm font-bold text-[#14213D]">Booking Rules &amp; Discovery</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Driver accept timer, search radius expansion start, and cancellation window.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              label="Accept Window (min)"
              type="number"
              min={1}
              max={60}
              value={form.driverResponseMinutes}
              onChange={(e) =>
                setForm((p) => ({ ...p, driverResponseMinutes: Number(e.target.value) }))
              }
            />

            <Input
              label="Free Cancel (hrs)"
              type="number"
              min={0}
              max={48}
              value={form.freeCancelHoursBeforePickup}
              onChange={(e) =>
                setForm((p) => ({ ...p, freeCancelHoursBeforePickup: Number(e.target.value) }))
              }
            />

            <Input
              label="Search Radius (km)"
              type="number"
              min={1}
              max={200}
              value={form.searchRadiusKm}
              onChange={(e) => setForm((p) => ({ ...p, searchRadiusKm: Number(e.target.value) }))}
            />
          </div>
        </Card>

        {/* Admin Collection UPI */}
        <Card className="space-y-4 rounded-[16px] border-slate-200/90 p-4 sm:p-5">
          <div>
            <h2 className="text-sm font-bold text-[#14213D]">Admin Collection UPI</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Shown to drivers in their Wallet when paying cash/UPI balance share due to Admin.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Admin UPI ID"
              value={form.adminUpiId}
              onChange={(e) => setForm((p) => ({ ...p, adminUpiId: e.target.value }))}
            />
            <Input
              label="Admin UPI Display Name"
              value={form.adminUpiName}
              onChange={(e) => setForm((p) => ({ ...p, adminUpiName: e.target.value }))}
            />
          </div>
        </Card>
      </div>

      <Button
        className="min-h-[46px] w-full rounded-[12px] font-bold sm:w-auto"
        onClick={() => saveMutation.mutate()}
        disabled={saveMutation.isPending}
      >
        {saveMutation.isPending ? 'Saving...' : 'Save Platform Settings'}
      </Button>
    </div>
  );
}

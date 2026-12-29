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

export function AdminSettingsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [form, setForm] = useState<PlatformSettings>({
    markupType: 'fixed',
    markupValue: 20000,
    hourlyRatePaise: 25000,
    minimumHours: 2,
    extraHourRatePaise: 30000,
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
    if (settings) setForm(settings);
  }, [settings]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      await api.patch('/admin/settings', form);
    },
    onSuccess: () => {
      setErr('');
      showToast('Platform settings saved. Confirmed bookings stay locked.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-settings'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader
        title="Platform Settings"
        subtitle="Configure markup, hourly & extra-hour rates, advance %, response window, and cancellation rules."
      />
      {err && <ErrorAlert message={err} />}

      <Card className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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

          <Input
            label="Hourly Rate (₹)"
            type="number"
            value={form.hourlyRatePaise / 100}
            onChange={(e) =>
              setForm((p) => ({ ...p, hourlyRatePaise: Math.round(Number(e.target.value) * 100) }))
            }
          />

          <Input
            label="Minimum Hours"
            type="number"
            min={1}
            max={24}
            value={form.minimumHours}
            onChange={(e) => setForm((p) => ({ ...p, minimumHours: Number(e.target.value) }))}
          />

          <Input
            label="Extra-Hour Rate (₹)"
            type="number"
            value={form.extraHourRatePaise / 100}
            onChange={(e) =>
              setForm((p) => ({
                ...p,
                extraHourRatePaise: Math.round(Number(e.target.value) * 100),
              }))
            }
          />

          <Input
            label="Driver Response (minutes)"
            type="number"
            min={1}
            max={60}
            value={form.driverResponseMinutes}
            onChange={(e) =>
              setForm((p) => ({ ...p, driverResponseMinutes: Number(e.target.value) }))
            }
          />

          <Input
            label="Free Cancel Cutoff (hrs)"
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

          <Input
            label="Admin UPI ID"
            value={form.adminUpiId}
            onChange={(e) => setForm((p) => ({ ...p, adminUpiId: e.target.value }))}
          />

          <Input
            label="Admin UPI Name"
            value={form.adminUpiName}
            onChange={(e) => setForm((p) => ({ ...p, adminUpiName: e.target.value }))}
          />
        </div>

        <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
          {saveMutation.isPending ? 'Saving...' : 'Save Settings'}
        </Button>
      </Card>
    </div>
  );
}

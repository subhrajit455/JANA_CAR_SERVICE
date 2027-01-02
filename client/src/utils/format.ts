export function formatInr(paise: number | undefined | null): string {
  const value = (paise ?? 0) / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatDateTime(iso: string | Date | undefined | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(iso: string | Date | undefined | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const STATUS_META: Record<string, { label: string; className: string }> = {
  PENDING_PAYMENT: {
    label: 'Pending Payment',
    className: 'border-amber-300 bg-amber-50 text-amber-900',
  },
  CONFIRMED: {
    label: 'Confirmed',
    className: 'border-blue-300 bg-blue-50 text-blue-900',
  },
  ACCEPTED: {
    label: 'Driver Accepted',
    className: 'border-indigo-300 bg-indigo-50 text-indigo-900',
  },
  STARTED: {
    label: 'Trip Started',
    className: 'border-purple-300 bg-purple-50 text-purple-900',
  },
  ENDED: {
    label: 'Ended — Pay Balance',
    className: 'border-orange-300 bg-orange-50 text-orange-900',
  },
  PAID: {
    label: 'Paid',
    className: 'border-[#1E7F4F]/30 bg-[#1E7F4F]/10 text-[#1E7F4F]',
  },
  SETTLED: {
    label: 'Settled',
    className: 'border-slate-300 bg-slate-100 text-[#14213D]',
  },
  CANCELLED: {
    label: 'Cancelled',
    className: 'border-[#B3261E]/30 bg-[#B3261E]/10 text-[#B3261E]',
  },
  REJECTED: {
    label: 'Declined',
    className: 'border-[#B3261E]/30 bg-[#B3261E]/10 text-[#B3261E]',
  },
  REFUNDED: {
    label: 'Refunded',
    className: 'border-slate-300 bg-slate-100 text-slate-700',
  },
  pending: {
    label: 'Pending',
    className: 'border-amber-300 bg-amber-50 text-amber-900',
  },
  approved: {
    label: 'Approved',
    className: 'border-[#1E7F4F]/30 bg-[#1E7F4F]/10 text-[#1E7F4F]',
  },
  verified: {
    label: 'Verified',
    className: 'border-[#1E7F4F]/30 bg-[#1E7F4F]/10 text-[#1E7F4F]',
  },
  rejected: {
    label: 'Rejected',
    className: 'border-[#B3261E]/30 bg-[#B3261E]/10 text-[#B3261E]',
  },
  deactivated: {
    label: 'Deactivated',
    className: 'border-slate-300 bg-slate-100 text-slate-600',
  },
  paid: {
    label: 'Paid',
    className: 'border-[#1E7F4F]/30 bg-[#1E7F4F]/10 text-[#1E7F4F]',
  },
  failed: {
    label: 'Failed',
    className: 'border-[#B3261E]/30 bg-[#B3261E]/10 text-[#B3261E]',
  },
  refund_pending: {
    label: 'Refund Pending',
    className: 'border-amber-300 bg-amber-50 text-amber-900',
  },
  refunded: {
    label: 'Refunded',
    className: 'border-slate-300 bg-slate-100 text-slate-700',
  },
};

function normalizeGoogleMapsEndpoint(
  address: string | undefined,
  lat: number,
  lng: number,
): string {
  const clean = address?.trim();
  if (clean && !clean.startsWith('Pinned (') && clean.length >= 3) {
    return clean;
  }
  return `${lat},${lng}`;
}

export function buildGoogleMapsDirectionsUrl(params: {
  pickupAddress?: string;
  pickupLat: number;
  pickupLng: number;
  dropAddress?: string;
  dropLat?: number;
  dropLng?: number;
}): string {
  const qs = new URLSearchParams({ api: '1', travelmode: 'driving' });
  const origin = normalizeGoogleMapsEndpoint(
    params.pickupAddress,
    params.pickupLat,
    params.pickupLng,
  );

  if (params.dropLat !== undefined && params.dropLng !== undefined) {
    const destination = normalizeGoogleMapsEndpoint(
      params.dropAddress,
      params.dropLat,
      params.dropLng,
    );
    qs.set('origin', origin);
    qs.set('destination', destination);
  } else {
    qs.set('destination', origin);
  }

  return `https://www.google.com/maps/dir/?${qs.toString()}`;
}

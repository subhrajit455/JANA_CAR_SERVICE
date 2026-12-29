import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Button,
  Card,
  ErrorAlert,
  LoadingSpinner,
  PageHeader,
  StatusBadge,
} from '@/components/ui/Primitives';
import { api, extractApiError } from '@/services/api';
import type { DriverProfile, User } from '@/types/api.types';

export function DriverStatusPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['driver-profile-status'],
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: { user: User; profile: DriverProfile };
      }>('/drivers/profile');
      return res.data.data;
    },
  });

  if (isLoading) return <LoadingSpinner label="Checking application status..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;
  if (!data) return null;

  const { user, profile } = data;
  const effectiveStatus = user.isBlocked ? 'deactivated' : profile.status;

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <PageHeader
        title="Driver Application Status"
        subtitle="Track your KYC verification and account readiness."
      />

      <Card className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-base font-bold text-[#14213D]">{user.name}</p>
            <p className="text-sm text-slate-600">{user.phone} • {user.email}</p>
          </div>
          <StatusBadge status={effectiveStatus} />
        </div>

        {user.isBlocked ? (
          <div className="rounded-[8px] border border-[#B3261E]/30 bg-[#B3261E]/10 p-4 text-sm text-[#B3261E]">
            Your account has been blocked by the administrator. Please contact Jana Car Service support.
          </div>
        ) : profile.status === 'pending' ? (
          <div className="rounded-[8px] border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            Your KYC documents (Aadhaar: {profile.aadhaarMasked}, PAN: {profile.panMasked}, Licence:{' '}
            {profile.licenceNumber}) are under admin review. You can go online once approved.
          </div>
        ) : profile.status === 'approved' ? (
          <div className="space-y-3 rounded-[8px] border border-[#1E7F4F]/30 bg-[#1E7F4F]/10 p-4 text-sm text-[#1E7F4F]">
            <p className="font-semibold">Approved &amp; Active!</p>
            <p>You can now go online, accept bookings, and earn on Jana Car Service.</p>
            <Link to="/driver/dashboard">
              <Button size="sm">Go to Driver Home</Button>
            </Link>
          </div>
        ) : (
          <div className="space-y-3 rounded-[8px] border border-[#B3261E]/30 bg-[#B3261E]/10 p-4 text-sm text-[#B3261E]">
            <p className="font-semibold capitalize">Status: {profile.status}</p>
            {profile.rejectionReason && <p>Reason: {profile.rejectionReason}</p>}
            <Link to="/driver/profile">
              <Button size="sm" variant="secondary">
                Update Profile &amp; Resubmit Documents
              </Button>
            </Link>
          </div>
        )}
      </Card>
    </div>
  );
}

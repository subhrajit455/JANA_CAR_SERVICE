import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Avatar,
  Button,
  Card,
  ErrorAlert,
  Input,
  LoadingSpinner,
  PageHeader,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { DriverProfile, User } from '@/types/api.types';

export function DriverProfilePage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [singleTripChargeRupees, setSingleTripChargeRupees] = useState(500);
  const [roundTripChargeRupees, setRoundTripChargeRupees] = useState(900);
  const [name, setName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [licenceNumber, setLicenceNumber] = useState('');
  const [licenceDoc, setLicenceDoc] = useState<File | undefined>();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [err, setErr] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['driver-profile'],
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: { user: User; profile: DriverProfile };
      }>('/drivers/profile');
      return res.data.data;
    },
  });

  useEffect(() => {
    if (data) {
      setName(data.user.name);
      setUpiId(data.profile.upiId);
      setSingleTripChargeRupees(data.profile.singleTripChargePaise / 100);
      setRoundTripChargeRupees(data.profile.roundTripChargePaise / 100);
      setLicenceNumber(data.profile.licenceNumber);
    }
  }, [data]);

  const updatePricing = useMutation({
    mutationFn: async () => {
      await api.patch('/drivers/pricing', {
        singleTripChargeRupees,
        roundTripChargeRupees,
      });
    },
    onSuccess: () => {
      setErr('');
      showToast('Single & round trip charges updated.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['driver-profile'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const updateProfile = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append('name', name);
      fd.append('upiId', upiId);
      if (licenceNumber !== data?.profile.licenceNumber) {
        fd.append('licenceNumber', licenceNumber);
      }
      if (licenceDoc) fd.append('licenceDoc', licenceDoc);
      await api.patch('/drivers/profile', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    },
    onSuccess: () => {
      setErr('');
      setLicenceDoc(undefined);
      showToast('Profile saved.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['driver-profile'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const changePass = useMutation({
    mutationFn: async () => {
      await api.post('/auth/change-password', { currentPassword, newPassword });
    },
    onSuccess: () => {
      setErr('');
      showToast('Password changed.', 'success');
      setCurrentPassword('');
      setNewPassword('');
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="max-w-2xl space-y-5">
      <PageHeader
        title="Driver Profile, Charges & Docs"
        action={
          <div className="flex gap-2">
            <Link to="/driver/status">
              <Button size="sm" variant="outline">
                Status
              </Button>
            </Link>
            <Link to="/driver/notifications">
              <Button size="sm" variant="outline">
                Notifications
              </Button>
            </Link>
          </div>
        }
      />

      {err && <ErrorAlert message={err} />}

      <Card className="space-y-3">
        <h2 className="font-semibold text-[#14213D]">Single &amp; Round Trip Charges</h2>
        <p className="text-xs text-slate-600">
          Hourly rates are managed by Jana Admin. Confirmed bookings keep their locked rates.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Single Trip Charge (₹)"
            type="number"
            value={singleTripChargeRupees}
            onChange={(e) => setSingleTripChargeRupees(Number(e.target.value))}
          />
          <Input
            label="Round Trip Charge (₹)"
            type="number"
            value={roundTripChargeRupees}
            onChange={(e) => setRoundTripChargeRupees(Number(e.target.value))}
          />
        </div>
        <Button onClick={() => updatePricing.mutate()} disabled={updatePricing.isPending}>
          Update Trip Charges
        </Button>
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center gap-3">
          <Avatar
            name={data?.user.name}
            src={getPrivateUploadUrl(data?.profile.photoPath)}
            size="lg"
          />
          <div>
            <h2 className="font-semibold text-[#14213D]">Identity, UPI &amp; Documents</h2>
            <p className="text-xs text-slate-500">
              Aadhaar: {data?.profile.aadhaarMasked} • PAN: {data?.profile.panMasked}
            </p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <Input label="UPI ID (for balance QR)" value={upiId} onChange={(e) => setUpiId(e.target.value)} />
        </div>
        <Input
          label="Driving Licence Number (changing triggers admin re-approval)"
          value={licenceNumber}
          onChange={(e) => setLicenceNumber(e.target.value)}
        />
        <Input
          label="Upload New Driving Licence Document (optional, triggers re-approval)"
          type="file"
          accept="image/*,.pdf"
          onChange={(e) => setLicenceDoc(e.target.files?.[0])}
        />
        <div className="flex flex-wrap gap-3 text-xs">
          <a
            href={getPrivateUploadUrl(data?.profile.documents.aadhaarDocPath)}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-[#14213D] underline"
          >
            View Aadhaar
          </a>
          <a
            href={getPrivateUploadUrl(data?.profile.documents.panDocPath)}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-[#14213D] underline"
          >
            View PAN
          </a>
          <a
            href={getPrivateUploadUrl(data?.profile.documents.licenceDocPath)}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-[#14213D] underline"
          >
            View Licence
          </a>
        </div>
        <Button onClick={() => updateProfile.mutate()} disabled={updateProfile.isPending}>
          Save Profile
        </Button>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold text-[#14213D]">Change Password</h2>
        <Input
          label="Current Password"
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
        />
        <Input
          label="New Password"
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
        />
        <Button variant="secondary" onClick={() => changePass.mutate()} disabled={changePass.isPending}>
          Update Password
        </Button>
      </Card>
    </div>
  );
}

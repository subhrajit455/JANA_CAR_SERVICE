import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, ErrorAlert, Input, LoadingSpinner, PageHeader } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError } from '@/services/api';

export function CustomerProfilePage() {
  const { refreshUser } = useAuth();
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [defaultAddress, setDefaultAddress] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [err, setErr] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['customer-profile'],
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: { user: { name: string; phone: string; email: string }; profile: { defaultAddress?: string } | null };
      }>('/customers/profile');
      return res.data.data;
    },
  });

  useEffect(() => {
    if (data) {
      setName(data.user.name);
      setPhone(data.user.phone);
      setDefaultAddress(data.profile?.defaultAddress ?? '');
    }
  }, [data]);

  const updateProfile = useMutation({
    mutationFn: async () => {
      await api.patch('/customers/profile', { name, phone, defaultAddress });
    },
    onSuccess: async () => {
      setErr('');
      showToast('Profile updated.', 'success');
      await refreshUser();
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const changePass = useMutation({
    mutationFn: async () => {
      await api.post('/auth/change-password', { currentPassword, newPassword });
    },
    onSuccess: () => {
      setErr('');
      showToast('Password updated.', 'success');
      setCurrentPassword('');
      setNewPassword('');
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="max-w-xl space-y-5">
      <PageHeader
        title="My Profile"
        action={
          <div className="flex gap-2">
            <Link to="/customer/places">
              <Button size="sm" variant="outline">
                Saved Places
              </Button>
            </Link>
            <Link to="/customer/notifications">
              <Button size="sm" variant="outline">
                Notifications
              </Button>
            </Link>
          </div>
        }
      />
      {err && <ErrorAlert message={err} />}

      <Card className="space-y-3">
        <h2 className="font-semibold text-[#14213D]">Account Details</h2>
        <Input label="Email" value={data?.user.email ?? ''} disabled />
        <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <Input label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <Input
          label="Default Address"
          value={defaultAddress}
          onChange={(e) => setDefaultAddress(e.target.value)}
        />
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

      <div className="text-xs text-slate-600">
        <Link to="/terms" className="font-semibold text-[#14213D] underline">
          View Terms &amp; Conditions
        </Link>
      </div>
    </div>
  );
}

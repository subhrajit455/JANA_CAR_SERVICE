import { useMutation, useQuery } from '@tanstack/react-query';
import { Bell, Bookmark, Car, FileText, LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Avatar,
  Button,
  Card,
  ErrorAlert,
  Input,
  LoadingSpinner,
  PageHeader,
} from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError } from '@/services/api';

export function CustomerProfilePage() {
  const { refreshUser, logout } = useAuth();
  const navigate = useNavigate();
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

  if (isLoading) return <LoadingSpinner label="Loading profile..." />;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title="My Profile" subtitle="Manage your account, quick links, and password." />
      {err && <ErrorAlert message={err} />}

      <Card className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border-slate-200/90 p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <Avatar name={data?.user.name} size="lg" />
          <div>
            <p className="text-base font-bold text-[#14213D]">{data?.user.name}</p>
            <p className="text-xs text-slate-600">{data?.user.phone}</p>
            <p className="text-xs text-slate-500">{data?.user.email}</p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Link to="/customer/cars">
            <Button size="sm" variant="outline" className="w-full">
              <Car className="h-3.5 w-3.5" />
              Cars
            </Button>
          </Link>
          <Link to="/customer/places">
            <Button size="sm" variant="outline" className="w-full">
              <Bookmark className="h-3.5 w-3.5" />
              Places
            </Button>
          </Link>
          <Link to="/customer/notifications">
            <Button size="sm" variant="outline" className="w-full">
              <Bell className="h-3.5 w-3.5" />
              Alerts
            </Button>
          </Link>
        </div>
      </Card>

      <Card className="space-y-3 rounded-[12px] border-slate-200/90 p-4 shadow-xs">
        <h2 className="text-base font-bold text-[#14213D]">Account Details</h2>
        <Input label="Email" value={data?.user.email ?? ''} disabled />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <Input label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <Input
          label="Default Address"
          value={defaultAddress}
          onChange={(e) => setDefaultAddress(e.target.value)}
        />
        <Button onClick={() => updateProfile.mutate()} disabled={updateProfile.isPending}>
          Save Profile
        </Button>
      </Card>

      <Card className="space-y-3 rounded-[12px] border-slate-200/90 p-4 shadow-xs">
        <h2 className="text-base font-bold text-[#14213D]">Change Password</h2>
        <div className="grid gap-3 sm:grid-cols-2">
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
        </div>
        <Button variant="secondary" onClick={() => changePass.mutate()} disabled={changePass.isPending}>
          Update Password
        </Button>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border-slate-200/90 p-4 shadow-xs">
        <div className="text-xs text-slate-600">
          <Link to="/terms" className="inline-flex items-center gap-1.5 font-semibold text-[#14213D] underline">
            <FileText className="h-3.5 w-3.5" />
            View Terms &amp; Conditions
          </Link>
        </div>
        <Button
          type="button"
          variant="danger"
          size="sm"
          className="w-full sm:w-auto"
          onClick={async () => {
            await logout();
            navigate('/login');
          }}
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </Button>
      </Card>
    </div>
  );
}

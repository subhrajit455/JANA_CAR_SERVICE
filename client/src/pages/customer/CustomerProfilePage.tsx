import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Bookmark,
  Camera,
  Car,
  ChevronRight,
  ClipboardList,
  FileText,
  Lock,
  LogOut,
  MapPin,
  Phone,
  User as UserIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Avatar,
  BottomSheet,
  Button,
  ErrorAlert,
  Input,
  LoadingSpinner,
} from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';

type CustomerSheet = 'account' | 'security';

export function CustomerProfilePage() {
  const { refreshUser, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const paramTab = searchParams.get('tab');
  const activeSheet: CustomerSheet | null =
    paramTab === 'account' || paramTab === 'security' ? paramTab : null;

  const openSheet = (section: CustomerSheet) => {
    setErr('');
    setSearchParams({ tab: section }, { replace: true });
  };

  const closeSheet = () => {
    setErr('');
    setSearchParams({}, { replace: true });
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [defaultAddress, setDefaultAddress] = useState('');
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [err, setErr] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['customer-profile'],
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: {
          user: { name: string; phone: string; email: string };
          profile: { defaultAddress?: string; photoPath?: string } | null;
        };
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
      closeSheet();
      showToast('Profile updated.', 'success');
      await refreshUser();
      void queryClient.invalidateQueries({ queryKey: ['customer-profile'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const uploadPhoto = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append('photo', file);
      await api.patch('/customers/profile', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    },
    onSuccess: () => {
      setErr('');
      showToast('Profile photo updated.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['customer-profile'] });
    },
    onError: (e) => {
      setPhotoPreviewUrl(null);
      setErr(extractApiError(e));
    },
  });

  const handlePhotoSelect = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoPreviewUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    uploadPhoto.mutate(file);
  };

  const changePass = useMutation({
    mutationFn: async () => {
      await api.post('/auth/change-password', { currentPassword, newPassword });
    },
    onSuccess: () => {
      closeSheet();
      showToast('Password updated.', 'success');
      setCurrentPassword('');
      setNewPassword('');
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  if (isLoading) return <LoadingSpinner label="Loading profile..." />;

  const accountSummary = [data?.user.email, defaultAddress.trim() || 'Add default pickup address']
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-6">
      <input
        ref={photoInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          handlePhotoSelect(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {err && !activeSheet && <ErrorAlert message={err} />}

      {/* Top Account Hero */}
      <div className="rounded-[18px] border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex items-center justify-between gap-3.5">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-extrabold tracking-tight text-[#14213D] sm:text-2xl">
              {data?.user.name}
            </h1>

            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
              {data?.user.phone && (
                <span className="inline-flex items-center gap-1 font-semibold text-[#14213D]">
                  <Phone className="h-3 w-3 text-[#1E7F4F]" />
                  {data.user.phone}
                </span>
              )}
              {data?.user.phone && data?.user.email && <span className="text-slate-300">•</span>}
              {data?.user.email && (
                <span className="truncate font-normal text-slate-500">{data.user.email}</span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-center">
            <div className="relative">
              <button
                type="button"
                aria-label="Change profile photo"
                disabled={uploadPhoto.isPending}
                onClick={() => photoInputRef.current?.click()}
                className="rounded-full focus:outline-none focus:ring-2 focus:ring-[#F4B400]"
              >
                <Avatar
                  name={data?.user.name}
                  src={photoPreviewUrl ?? getPrivateUploadUrl(data?.profile?.photoPath)}
                  size="lg"
                  className="h-16 w-16 ring-2 ring-[#F4B400]/55"
                />
              </button>
              <button
                type="button"
                aria-label="Upload profile photo"
                disabled={uploadPhoto.isPending}
                onClick={() => photoInputRef.current?.click()}
                className="absolute -bottom-0.5 -right-0.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#F4B400] text-[#14213D] shadow-sm transition hover:bg-[#e5a800] disabled:opacity-60"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
            </div>
            {uploadPhoto.isPending && (
              <span className="mt-1 text-[10px] font-semibold text-[#14213D]">Uploading...</span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => openSheet('account')}
          className="mt-3.5 flex w-full items-center justify-between gap-2 rounded-[12px] bg-[#F6F7F9] px-3 py-2 text-left text-xs transition hover:bg-slate-100"
        >
          <span className="flex min-w-0 items-center gap-2">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#1E7F4F]" />
            <span className="truncate font-medium text-slate-700">
              {defaultAddress.trim() || 'Add your default pickup address'}
            </span>
          </span>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        </button>
      </div>

      {/* 2x2 Quick-Action Grid */}
      <div className="grid grid-cols-2 gap-2.5">
        <Link
          to="/customer/bookings"
          className="flex min-h-[54px] items-center gap-2.5 rounded-[14px] border border-slate-200/90 bg-white px-3.5 py-3 shadow-2xs transition hover:border-slate-300 active:scale-[0.98]"
        >
          <ClipboardList className="h-4.5 w-4.5 shrink-0 text-[#14213D]" />
          <span className="truncate text-sm font-bold text-[#14213D]">Bookings</span>
        </Link>

        <Link
          to="/customer/cars"
          className="flex min-h-[54px] items-center gap-2.5 rounded-[14px] border border-slate-200/90 bg-white px-3.5 py-3 shadow-2xs transition hover:border-slate-300 active:scale-[0.98]"
        >
          <Car className="h-4.5 w-4.5 shrink-0 text-[#14213D]" />
          <span className="truncate text-sm font-bold text-[#14213D]">My Cars</span>
        </Link>

        <Link
          to="/customer/places"
          className="flex min-h-[54px] items-center gap-2.5 rounded-[14px] border border-slate-200/90 bg-white px-3.5 py-3 shadow-2xs transition hover:border-slate-300 active:scale-[0.98]"
        >
          <Bookmark className="h-4.5 w-4.5 shrink-0 text-[#1E7F4F]" />
          <span className="truncate text-sm font-bold text-[#14213D]">Saved Places</span>
        </Link>

        <Link
          to="/customer/notifications"
          className="flex min-h-[54px] items-center gap-2.5 rounded-[14px] border border-slate-200/90 bg-white px-3.5 py-3 shadow-2xs transition hover:border-slate-300 active:scale-[0.98]"
        >
          <Bell className="h-4.5 w-4.5 shrink-0 text-[#14213D]" />
          <span className="truncate text-sm font-bold text-[#14213D]">Notifications</span>
        </Link>
      </div>

      {/* Stacked Feature Cards */}
      <div className="space-y-2.5">
        <button
          type="button"
          onClick={() => openSheet('account')}
          className="flex w-full items-center justify-between gap-3 rounded-[16px] border border-slate-200/90 bg-white p-4 text-left shadow-2xs transition hover:border-slate-300 active:scale-[0.99]"
        >
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold text-[#14213D]">Account Details</p>
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
              {accountSummary}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="flex h-11 w-11 items-center justify-center rounded-[12px] border border-[#F4B400]/30 bg-[#FFF8E1] text-[#B45309]">
              <UserIcon className="h-5 w-5" />
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => openSheet('security')}
          className="flex w-full items-center justify-between gap-3 rounded-[16px] border border-slate-200/90 bg-white p-4 text-left shadow-2xs transition hover:border-slate-300 active:scale-[0.99]"
        >
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold text-[#14213D]">Password &amp; Security</p>
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
              Change login password &amp; protect your account
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="flex h-11 w-11 items-center justify-center rounded-[12px] border border-[#14213D]/15 bg-[#EEF2FF] text-[#14213D]">
              <Lock className="h-5 w-5" />
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </div>
        </button>

        <Link
          to="/terms"
          className="flex w-full items-center justify-between gap-3 rounded-[16px] border border-slate-200/90 bg-white p-4 text-left shadow-2xs transition hover:border-slate-300 active:scale-[0.99]"
        >
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold text-[#14213D]">Terms &amp; Conditions</p>
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
              Service rules, booking &amp; cancellation policy
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="flex h-11 w-11 items-center justify-center rounded-[12px] border border-slate-200 bg-slate-100 text-[#14213D]">
              <FileText className="h-5 w-5" />
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </div>
        </Link>
      </div>

      {/* Sign Out Button */}
      <button
        type="button"
        onClick={handleLogout}
        className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[14px] border border-red-200 bg-white px-4 py-3 text-sm font-bold text-[#B3261E] shadow-2xs transition hover:bg-red-50 active:scale-[0.99]"
      >
        <LogOut className="h-4.5 w-4.5" />
        <span>Sign Out</span>
      </button>

      {/* Account Details Sheet */}
      <BottomSheet open={activeSheet === 'account'} onClose={closeSheet} title="Account Details">
        <div className="space-y-4">
          {err && <ErrorAlert message={err} />}
          <Input label="Email" value={data?.user.email ?? ''} disabled />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} />
            <Input label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <Input
            label="Default Address"
            value={defaultAddress}
            onChange={(e) => setDefaultAddress(e.target.value)}
            placeholder="e.g. 20 Park Street, Kolkata"
          />
          <Button
            className="min-h-[46px] w-full rounded-[12px] font-bold"
            onClick={() => updateProfile.mutate()}
            disabled={updateProfile.isPending}
          >
            {updateProfile.isPending ? 'Saving...' : 'Save Profile'}
          </Button>
        </div>
      </BottomSheet>

      {/* Password & Security Sheet */}
      <BottomSheet
        open={activeSheet === 'security'}
        onClose={closeSheet}
        title="Password & Security"
      >
        <div className="space-y-4">
          {err && <ErrorAlert message={err} />}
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
          <Button
            className="min-h-[46px] w-full rounded-[12px] font-bold"
            onClick={() => changePass.mutate()}
            disabled={changePass.isPending}
          >
            {changePass.isPending ? 'Updating...' : 'Update Password'}
          </Button>
        </div>
      </BottomSheet>
    </div>
  );
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Camera,
  ChevronRight,
  ClipboardList,
  FileText,
  IndianRupee,
  Landmark,
  Lock,
  LogOut,
  MapPin,
  ShieldCheck,
  Star,
  Wallet,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { DocumentPreviewCard } from '@/components/shared/DocumentPreviewCard';
import {
  Avatar,
  BottomSheet,
  Button,
  ErrorAlert,
  Input,
  LoadingSpinner,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import { reverseGeocodeMapPoint } from '@/services/maps.api';
import type { DriverProfile, User } from '@/types/api.types';

interface DriverOwnProfileResponse {
  user: User;
  profile: DriverProfile;
  platformRates?: {
    perKmRatePaise: number;
    hourlyRatePaise: number;
    minimumHours: number;
    extraHourRatePaise: number;
  };
}

type ProfileSection = 'rates' | 'bank' | 'kyc' | 'security';

export function DriverProfilePage() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const paramTab = searchParams.get('tab');
  const activeSheet: ProfileSection | null =
    paramTab === 'rates' || paramTab === 'bank' || paramTab === 'kyc' || paramTab === 'security'
      ? paramTab
      : null;

  const openSheet = (section: ProfileSection) => {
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

  const [singleTripChargeRupees, setSingleTripChargeRupees] = useState(500);
  const [roundTripChargeRupees, setRoundTripChargeRupees] = useState(900);
  const [perKmRateRupees, setPerKmRateRupees] = useState(12);
  const [hourlyRateRupees, setHourlyRateRupees] = useState(250);

  const [name, setName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [accountNumber, setAccountNumber] = useState('');

  const [licenceNumber, setLicenceNumber] = useState('');
  const [licenceDoc, setLicenceDoc] = useState<File | undefined>();
  const [house, setHouse] = useState('');
  const [street, setStreet] = useState('');
  const [area, setArea] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [stateName, setStateName] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [err, setErr] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['driver-profile'],
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: DriverOwnProfileResponse;
      }>('/drivers/profile');
      return res.data.data;
    },
  });

  const locCoords = data?.profile.location?.coordinates;
  const locLng = locCoords?.[0];
  const locLat = locCoords?.[1];
  const hasLocationCoords =
    typeof locLat === 'number' &&
    typeof locLng === 'number' &&
    Number.isFinite(locLat) &&
    Number.isFinite(locLng);

  const { data: currentLocationPlace } = useQuery({
    queryKey: ['driver-current-address-name', locLat, locLng],
    enabled: hasLocationCoords,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => reverseGeocodeMapPoint(locLat!, locLng!),
  });

  useEffect(() => {
    if (!data) return;
    setName(data.user.name);
    setUpiId(data.profile.upiId);
    setSingleTripChargeRupees(data.profile.singleTripChargePaise / 100);
    setRoundTripChargeRupees(data.profile.roundTripChargePaise / 100);

    const minPerKm = (data.platformRates?.perKmRatePaise ?? 0) / 100;
    const driverPerKm = (data.profile.perKmRatePaise ?? 0) / 100;
    setPerKmRateRupees(driverPerKm > 0 ? driverPerKm : minPerKm);

    const minHourly = (data.platformRates?.hourlyRatePaise ?? 25000) / 100;
    const driverHourly = (data.profile.hourlyRatePaise ?? 0) / 100;
    setHourlyRateRupees(driverHourly > 0 ? driverHourly : minHourly);

    setAccountHolderName(data.profile.bankDetails?.accountHolderName ?? data.user.name);
    setBankName(data.profile.bankDetails?.bankName ?? '');
    setIfscCode(data.profile.bankDetails?.ifscCode ?? '');
    setLicenceNumber(data.profile.licenceNumber);
    setHouse(data.profile.address?.house ?? '');
    setStreet(data.profile.address?.street ?? '');
    setArea(data.profile.address?.area ?? '');
    setCity(data.profile.address?.city ?? '');
    setDistrict(data.profile.address?.district ?? '');
    setStateName(data.profile.address?.state ?? '');
    setPinCode(data.profile.address?.pinCode ?? '');
  }, [data]);

  const updatePricing = useMutation({
    mutationFn: async () => {
      await api.patch('/drivers/pricing', {
        singleTripChargeRupees,
        roundTripChargeRupees,
        perKmRateRupees,
        hourlyRateRupees,
      });
    },
    onSuccess: () => {
      closeSheet();
      showToast('Trip, per-KM, and hourly charges updated.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['driver-profile'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const updateBank = useMutation({
    mutationFn: async () => {
      await api.patch('/drivers/bank-details', {
        ...(upiId.trim() ? { upiId: upiId.trim() } : {}),
        accountHolderName,
        bankName,
        ifscCode,
        accountNumber,
      });
    },
    onSuccess: () => {
      closeSheet();
      setAccountNumber('');
      showToast('Bank & UPI payout details saved.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['driver-profile'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const updateProfile = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append('name', name);
      fd.append('upiId', upiId);
      if (house.trim()) fd.append('house', house.trim());
      if (street.trim()) fd.append('street', street.trim());
      if (area.trim()) fd.append('area', area.trim());
      if (city.trim()) fd.append('city', city.trim());
      if (district.trim()) fd.append('district', district.trim());
      if (stateName.trim()) fd.append('state', stateName.trim());
      if (pinCode.trim()) fd.append('pinCode', pinCode.trim());
      if (licenceNumber !== data?.profile.licenceNumber) {
        fd.append('licenceNumber', licenceNumber);
      }
      if (licenceDoc) fd.append('licenceDoc', licenceDoc);
      await api.patch('/drivers/profile', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    },
    onSuccess: () => {
      closeSheet();
      setLicenceDoc(undefined);
      showToast('Profile saved.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['driver-profile'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const uploadPhoto = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append('photo', file);
      await api.patch('/drivers/profile', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    },
    onSuccess: () => {
      setErr('');
      showToast('Profile photo updated.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['driver-profile'] });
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
      showToast('Password changed.', 'success');
      setCurrentPassword('');
      setNewPassword('');
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  if (isLoading) return <LoadingSpinner label="Loading driver profile..." />;

  const minPerKmRupees = (data?.platformRates?.perKmRatePaise ?? 0) / 100;
  const minHourlyRupees = (data?.platformRates?.hourlyRatePaise ?? 25000) / 100;
  const savedBank = data?.profile.bankDetails;
  const savedAddress = data?.profile.address;
  const savedAddressLine = savedAddress
    ? [
        savedAddress.house,
        savedAddress.street,
        savedAddress.area,
        savedAddress.city,
        savedAddress.state,
        savedAddress.pinCode,
      ]
        .filter(Boolean)
        .join(', ')
    : '';
  const currentAddressName =
    currentLocationPlace?.formattedAddress ||
    [
      currentLocationPlace?.locality,
      currentLocationPlace?.city,
      currentLocationPlace?.pincode,
    ]
      .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
      .join(', ') ||
    savedAddressLine;

  const ratingLabel =
    (data?.profile.ratingCount ?? 0) > 0 ? data!.profile.ratingAvg.toFixed(1) : 'New';
  const bankSummary = savedBank?.accountNumberMasked
    ? `${savedBank.bankName} • ${savedBank.accountNumberMasked}${upiId ? ` · ${upiId}` : ''}`
    : upiId
      ? `UPI: ${upiId} · Add bank account`
      : 'Add bank account & UPI for fast settlements';

  const accountRows: Array<{
    key: ProfileSection;
    title: string;
    subtitle: string;
    icon: typeof IndianRupee;
    badgeClass: string;
  }> = [
    {
      key: 'rates',
      title: 'Trip, Per-KM & Hourly Rates',
      subtitle: `Base ₹${singleTripChargeRupees} / ₹${roundTripChargeRupees} · ₹${perKmRateRupees}/km · ₹${hourlyRateRupees}/hr`,
      icon: IndianRupee,
      badgeClass: 'border-[#F4B400]/30 bg-[#FFF8E1] text-[#B45309]',
    },
    {
      key: 'bank',
      title: 'Bank Account & UPI Payouts',
      subtitle: bankSummary,
      icon: Landmark,
      badgeClass: 'border-[#1E7F4F]/20 bg-[#ECFDF5] text-[#1E7F4F]',
    },
    {
      key: 'kyc',
      title: 'Identity, Address & KYC Docs',
      subtitle: `Licence ${data?.profile.licenceNumber || '—'} · Aadhaar ${data?.profile.aadhaarMasked || '—'}`,
      icon: ShieldCheck,
      badgeClass: 'border-[#14213D]/15 bg-[#EEF2FF] text-[#14213D]',
    },
    {
      key: 'security',
      title: 'Password & Security',
      subtitle: 'Change login password & protect your account',
      icon: Lock,
      badgeClass: 'border-slate-200 bg-slate-100 text-[#14213D]',
    },
  ];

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

      {/* Top Account Hero (Name + Rating/Status left, Photo Avatar right) */}
      <div className="flex items-start justify-between gap-3 pt-1">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-extrabold tracking-tight text-[#14213D]">
            {data?.user.name}
          </h1>

          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-[8px] border border-slate-200 bg-white px-2 py-0.5 text-xs font-bold text-[#14213D] shadow-2xs">
              <Star className="h-3 w-3 fill-[#F4B400] text-[#F4B400]" />
              {ratingLabel}
            </span>
            {data?.profile.status && <StatusBadge status={data.profile.status} />}
            <span className="text-xs font-medium text-slate-500">{data?.user.phone}</span>
          </div>

          {currentAddressName && (
            <div className="mt-2.5 inline-flex max-w-full items-start gap-1.5 rounded-[10px] border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs shadow-2xs">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1E7F4F]" />
              <span className="line-clamp-1 font-medium text-slate-700">{currentAddressName}</span>
            </div>
          )}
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
                src={photoPreviewUrl ?? getPrivateUploadUrl(data?.profile.photoPath)}
                size="lg"
                className="h-16 w-16 ring-2 ring-[#F4B400]/60"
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

      {/* 2x2 Quick-Action Grid */}
      <div className="grid grid-cols-2 gap-2.5">
        <Link
          to="/driver/status"
          className="flex min-h-[54px] items-center gap-2.5 rounded-[14px] border border-slate-200/90 bg-white px-3.5 py-3 shadow-2xs transition hover:border-slate-300 active:scale-[0.98]"
        >
          <ShieldCheck className="h-4.5 w-4.5 shrink-0 text-[#1E7F4F]" />
          <span className="truncate text-sm font-bold text-[#14213D]">Verification</span>
        </Link>

        <Link
          to="/driver/ledger"
          className="flex min-h-[54px] items-center gap-2.5 rounded-[14px] border border-slate-200/90 bg-white px-3.5 py-3 shadow-2xs transition hover:border-slate-300 active:scale-[0.98]"
        >
          <Wallet className="h-4.5 w-4.5 shrink-0 text-[#14213D]" />
          <span className="truncate text-sm font-bold text-[#14213D]">Wallet</span>
        </Link>

        <Link
          to="/driver/notifications"
          className="flex min-h-[54px] items-center gap-2.5 rounded-[14px] border border-slate-200/90 bg-white px-3.5 py-3 shadow-2xs transition hover:border-slate-300 active:scale-[0.98]"
        >
          <Bell className="h-4.5 w-4.5 shrink-0 text-[#14213D]" />
          <span className="truncate text-sm font-bold text-[#14213D]">Notifications</span>
        </Link>

        <Link
          to="/driver/dashboard"
          className="flex min-h-[54px] items-center gap-2.5 rounded-[14px] border border-slate-200/90 bg-white px-3.5 py-3 shadow-2xs transition hover:border-slate-300 active:scale-[0.98]"
        >
          <ClipboardList className="h-4.5 w-4.5 shrink-0 text-[#14213D]" />
          <span className="truncate text-sm font-bold text-[#14213D]">My Trips</span>
        </Link>
      </div>

      {/* Stacked Feature Cards */}
      <div className="space-y-2.5">
        {accountRows.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => openSheet(item.key)}
              className="flex w-full items-center justify-between gap-3 rounded-[16px] border border-slate-200/90 bg-white p-4 text-left shadow-2xs transition hover:border-slate-300 active:scale-[0.99]"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-bold text-[#14213D]">{item.title}</p>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                  {item.subtitle}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span
                  className={`flex h-11 w-11 items-center justify-center rounded-[12px] border ${item.badgeClass}`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </div>
            </button>
          );
        })}

        <Link
          to="/terms"
          className="flex w-full items-center justify-between gap-3 rounded-[16px] border border-slate-200/90 bg-white p-4 text-left shadow-2xs transition hover:border-slate-300 active:scale-[0.99]"
        >
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold text-[#14213D]">Driver Terms &amp; Conditions</p>
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
              Partner rules, payouts &amp; cancellation policy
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

      {/* Trip, Per-KM & Hourly Rates Sheet */}
      <BottomSheet
        open={activeSheet === 'rates'}
        onClose={closeSheet}
        title="Trip, Per-KM & Hourly Rates"
      >
        <div className="space-y-4">
          {err && <ErrorAlert message={err} />}
          <p className="text-xs leading-relaxed text-slate-600">
            One-Way &amp; Round-Trip add Per-KM to Base (fixed). Hourly bills dynamically from Start
            OTP (min {data?.platformRates?.minimumHours ?? 2}h).
          </p>

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="One-Way Base (₹)"
              type="number"
              min={0}
              value={singleTripChargeRupees}
              onChange={(e) => setSingleTripChargeRupees(Number(e.target.value))}
            />
            <Input
              label="Round-Trip Base (₹)"
              type="number"
              min={0}
              value={roundTripChargeRupees}
              onChange={(e) => setRoundTripChargeRupees(Number(e.target.value))}
            />
            <Input
              label={minPerKmRupees > 0 ? `Per-KM (min ₹${minPerKmRupees})` : 'Per-KM Rate (₹)'}
              type="number"
              min={minPerKmRupees}
              value={perKmRateRupees}
              onChange={(e) => setPerKmRateRupees(Number(e.target.value))}
            />
            <Input
              label={`Hourly (min ₹${minHourlyRupees}/hr)`}
              type="number"
              min={minHourlyRupees}
              value={hourlyRateRupees}
              onChange={(e) => setHourlyRateRupees(Number(e.target.value))}
            />
          </div>

          <Button
            className="min-h-[46px] w-full rounded-[12px] font-bold"
            onClick={() => updatePricing.mutate()}
            disabled={updatePricing.isPending}
          >
            {updatePricing.isPending ? 'Saving...' : 'Save Trip Rates'}
          </Button>
        </div>
      </BottomSheet>

      {/* Bank Account & UPI Payouts Sheet */}
      <BottomSheet
        open={activeSheet === 'bank'}
        onClose={closeSheet}
        title="Bank Account & UPI Payouts"
      >
        <div className="space-y-4">
          {err && <ErrorAlert message={err} />}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs leading-relaxed text-slate-600">
              Used when requesting payout settlements in your Wallet. Account numbers are encrypted
              and masked.
            </p>
            {savedBank?.accountNumberMasked && (
              <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-bold text-[#1E7F4F]">
                Saved: {savedBank.accountNumberMasked}
              </span>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Account Holder Name"
              value={accountHolderName}
              onChange={(e) => setAccountHolderName(e.target.value)}
              placeholder="Full name on bank passbook"
            />
            <Input
              label="Bank Name"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              placeholder="e.g. State Bank of India"
            />
            <Input
              label="IFSC Code"
              value={ifscCode}
              onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
              placeholder="SBIN0000142"
              maxLength={11}
            />
            <Input
              label={
                savedBank?.accountNumberMasked
                  ? `Account No. (${savedBank.accountNumberMasked})`
                  : 'Bank Account Number'
              }
              type="text"
              inputMode="numeric"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ''))}
              placeholder="Enter 9–18 digits"
            />
          </div>

          <Input
            label="UPI ID (for balance QR & payouts)"
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            placeholder="driver@okaxis"
          />

          <Button
            className="min-h-[46px] w-full rounded-[12px] font-bold"
            disabled={
              updateBank.isPending ||
              !accountHolderName.trim() ||
              !bankName.trim() ||
              ifscCode.trim().length !== 11 ||
              accountNumber.trim().length < 9
            }
            onClick={() => updateBank.mutate()}
          >
            {updateBank.isPending ? 'Saving...' : 'Save Bank & UPI Details'}
          </Button>
        </div>
      </BottomSheet>

      {/* Identity, Address & KYC Sheet */}
      <BottomSheet
        open={activeSheet === 'kyc'}
        onClose={closeSheet}
        title="Identity, Address & KYC Docs"
      >
        <div className="space-y-4">
          {err && <ErrorAlert message={err} />}
          <p className="text-xs text-slate-500">
            Aadhaar: {data?.profile.aadhaarMasked} • PAN: {data?.profile.panMasked}
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Full Name" value={name} onChange={(e) => setName(e.target.value)} />
            <Input
              label="Driving Licence No. (edit triggers review)"
              value={licenceNumber}
              onChange={(e) => setLicenceNumber(e.target.value)}
            />
          </div>

          <div className="space-y-3 rounded-[12px] border border-slate-100 bg-[#F6F7F9]/75 p-3">
            <p className="text-xs font-bold text-[#14213D]">Residential Address</p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Input label="House / Flat" value={house} onChange={(e) => setHouse(e.target.value)} />
              <Input label="Street" value={street} onChange={(e) => setStreet(e.target.value)} />
              <Input label="Area / Locality" value={area} onChange={(e) => setArea(e.target.value)} />
              <Input label="City" value={city} onChange={(e) => setCity(e.target.value)} />
              <Input label="District" value={district} onChange={(e) => setDistrict(e.target.value)} />
              <Input label="State" value={stateName} onChange={(e) => setStateName(e.target.value)} />
              <Input
                label="PIN Code"
                maxLength={6}
                inputMode="numeric"
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ''))}
              />
            </div>
          </div>

          <Input
            label="Upload New Driving Licence (optional, triggers review)"
            type="file"
            accept="image/*,.pdf"
            onChange={(e) => setLicenceDoc(e.target.files?.[0])}
          />

          <div className="grid gap-3 sm:grid-cols-3">
            <DocumentPreviewCard
              title="Aadhaar Document"
              subtitle={data?.profile.aadhaarMasked}
              filename={data?.profile.documents.aadhaarDocPath}
            />
            <DocumentPreviewCard
              title="PAN Card"
              subtitle={data?.profile.panMasked}
              filename={data?.profile.documents.panDocPath}
            />
            <DocumentPreviewCard
              title="Driving Licence"
              subtitle={data?.profile.licenceNumber}
              filename={data?.profile.documents.licenceDocPath}
            />
          </div>

          <Button
            className="min-h-[46px] w-full rounded-[12px] font-bold"
            onClick={() => updateProfile.mutate()}
            disabled={updateProfile.isPending}
          >
            {updateProfile.isPending ? 'Saving...' : 'Save Identity & Docs'}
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

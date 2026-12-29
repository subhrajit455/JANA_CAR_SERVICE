import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MapPicker } from '@/components/shared/MapPicker';
import { Button, Card, ErrorAlert, Input, Stepper } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError } from '@/services/api';
import type { TermsDoc } from '@/types/api.types';

const DRAFT_KEY = 'jcs_driver_reg_draft';
const STEPS = ['Personal', 'Address', 'Identity', 'Documents', 'UPI & Charges', 'Terms'];

interface DriverDraft {
  step: number;
  name: string;
  email: string;
  phone: string;
  password: string;
  dob: string;
  house: string;
  street: string;
  area: string;
  city: string;
  district: string;
  state: string;
  pinCode: string;
  lat: number;
  lng: number;
  aadhaarNumber: string;
  panNumber: string;
  licenceNumber: string;
  licenceExpiry: string;
  upiId: string;
  singleTripChargeRupees: number;
  roundTripChargeRupees: number;
  acceptedTerms: boolean;
}

const DEFAULT_DRAFT: DriverDraft = {
  step: 0,
  name: '',
  email: '',
  phone: '',
  password: '',
  dob: '',
  house: '',
  street: '',
  area: '',
  city: 'Kolkata',
  district: 'Kolkata',
  state: 'West Bengal',
  pinCode: '',
  lat: 22.5726,
  lng: 88.3639,
  aadhaarNumber: '',
  panNumber: '',
  licenceNumber: '',
  licenceExpiry: '',
  upiId: '',
  singleTripChargeRupees: 500,
  roundTripChargeRupees: 900,
  acceptedTerms: false,
};

export function DriverRegisterPage() {
  const { refreshUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [draft, setDraft] = useState<DriverDraft>(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      return saved ? { ...DEFAULT_DRAFT, ...(JSON.parse(saved) as Partial<DriverDraft>) } : DEFAULT_DRAFT;
    } catch {
      return DEFAULT_DRAFT;
    }
  });

  const [files, setFiles] = useState<{
    photo?: File;
    aadhaarDoc?: File;
    panDoc?: File;
    licenceDoc?: File;
  }>({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    // Save progress automatically (excluding password for safety)
    const toSave = { ...draft, password: '' };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(toSave));
  }, [draft]);

  const { data: driverTerms } = useQuery({
    queryKey: ['public-terms-driver'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: TermsDoc }>('/terms/driver');
      return res.data.data;
    },
  });

  const updateField = <K extends keyof DriverDraft>(key: K, val: DriverDraft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: val }));
  };

  const validateCurrentStep = (): string | null => {
    if (draft.step === 0) {
      if (draft.name.trim().length < 2) return 'Enter your full name.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) return 'Enter a valid email.';
      if (!/^[6-9]\d{9}$/.test(draft.phone.trim())) return 'Enter a valid 10-digit mobile number.';
      if (draft.password.length < 6) return 'Password must be at least 6 characters.';
      if (!draft.dob) return 'Date of birth is required.';
    } else if (draft.step === 1) {
      if (!draft.house || !draft.street || !draft.area || !draft.city || !draft.district || !draft.state) {
        return 'Complete all address fields.';
      }
      if (!/^\d{6}$/.test(draft.pinCode)) return 'PIN code must be 6 digits.';
    } else if (draft.step === 2) {
      if (!/^\d{12}$/.test(draft.aadhaarNumber)) return 'Aadhaar must be 12 digits.';
      if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(draft.panNumber.toUpperCase())) return 'Invalid PAN format (e.g. ABCDE1234F).';
      if (draft.licenceNumber.trim().length < 6) return 'Driving licence number is required.';
      if (!draft.licenceExpiry) return 'Driving licence expiry is required.';
    } else if (draft.step === 3) {
      if (!files.photo || !files.aadhaarDoc || !files.panDoc || !files.licenceDoc) {
        return 'Upload Photo, Aadhaar, PAN, and Driving Licence files.';
      }
    } else if (draft.step === 4) {
      if (draft.upiId.trim().length < 3) return 'Enter your UPI ID for customer QR payments.';
    }
    return null;
  };

  const nextStep = () => {
    const err = validateCurrentStep();
    if (err) {
      setError(err);
      return;
    }
    setError('');
    updateField('step', Math.min(STEPS.length - 1, draft.step + 1));
  };

  const handleSubmit = async () => {
    if (!draft.acceptedTerms) {
      setError('You must accept the Driver Partner Terms & Conditions.');
      return;
    }
    if (!files.photo || !files.aadhaarDoc || !files.panDoc || !files.licenceDoc) {
      setError('Missing required KYC document uploads.');
      return;
    }

    setError('');
    setSubmitting(true);
    const fd = new FormData();
    fd.append('name', draft.name);
    fd.append('email', draft.email);
    fd.append('phone', draft.phone);
    fd.append('password', draft.password);
    fd.append('dob', draft.dob);
    fd.append('house', draft.house);
    fd.append('street', draft.street);
    fd.append('area', draft.area);
    fd.append('city', draft.city);
    fd.append('district', draft.district);
    fd.append('state', draft.state);
    fd.append('pinCode', draft.pinCode);
    fd.append('lat', String(draft.lat));
    fd.append('lng', String(draft.lng));
    fd.append('aadhaarNumber', draft.aadhaarNumber);
    fd.append('panNumber', draft.panNumber.toUpperCase());
    fd.append('licenceNumber', draft.licenceNumber);
    fd.append('licenceExpiry', draft.licenceExpiry);
    fd.append('upiId', draft.upiId);
    fd.append('singleTripChargeRupees', String(draft.singleTripChargeRupees));
    fd.append('roundTripChargeRupees', String(draft.roundTripChargeRupees));
    fd.append('acceptedTerms', 'true');
    fd.append('photo', files.photo);
    fd.append('aadhaarDoc', files.aadhaarDoc);
    fd.append('panDoc', files.panDoc);
    fd.append('licenceDoc', files.licenceDoc);

    try {
      await api.post('/auth/register/driver', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      localStorage.removeItem(DRAFT_KEY);
      await refreshUser();
      showToast('Application submitted for admin review!', 'success');
      navigate('/driver/status');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] px-4 py-8">
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-[#14213D]">Driver Partner Application</h1>
          <p className="text-sm text-slate-600">Progress is saved automatically on this device.</p>
        </div>

        <Card className="space-y-5">
          <Stepper steps={STEPS} currentStep={draft.step} />
          {error && <ErrorAlert message={error} />}

          {draft.step === 0 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Full Name" value={draft.name} onChange={(e) => updateField('name', e.target.value)} />
              <Input label="Email" type="email" value={draft.email} onChange={(e) => updateField('email', e.target.value)} />
              <Input label="Phone (10 digits)" value={draft.phone} onChange={(e) => updateField('phone', e.target.value)} />
              <Input label="Password" type="password" value={draft.password} onChange={(e) => updateField('password', e.target.value)} />
              <Input label="Date of Birth" type="date" value={draft.dob} onChange={(e) => updateField('dob', e.target.value)} />
            </div>
          )}

          {draft.step === 1 && (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <Input label="House / Flat" value={draft.house} onChange={(e) => updateField('house', e.target.value)} />
                <Input label="Street" value={draft.street} onChange={(e) => updateField('street', e.target.value)} />
                <Input label="Area" value={draft.area} onChange={(e) => updateField('area', e.target.value)} />
                <Input label="City" value={draft.city} onChange={(e) => updateField('city', e.target.value)} />
                <Input label="District" value={draft.district} onChange={(e) => updateField('district', e.target.value)} />
                <Input label="State" value={draft.state} onChange={(e) => updateField('state', e.target.value)} />
                <Input label="PIN Code" value={draft.pinCode} onChange={(e) => updateField('pinCode', e.target.value)} />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#14213D]">
                  Click map to set base location ({draft.lat}, {draft.lng})
                </p>
                <MapPicker
                  lat={draft.lat}
                  lng={draft.lng}
                  onChange={(lat, lng) => setDraft((p) => ({ ...p, lat, lng }))}
                />
              </div>
            </div>
          )}

          {draft.step === 2 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Aadhaar Number (12 digits)"
                maxLength={12}
                value={draft.aadhaarNumber}
                onChange={(e) => updateField('aadhaarNumber', e.target.value.replace(/\D/g, ''))}
              />
              <Input
                label="PAN Number"
                placeholder="ABCDE1234F"
                value={draft.panNumber}
                onChange={(e) => updateField('panNumber', e.target.value.toUpperCase())}
              />
              <Input
                label="Driving Licence No."
                value={draft.licenceNumber}
                onChange={(e) => updateField('licenceNumber', e.target.value.toUpperCase())}
              />
              <Input
                label="Licence Expiry"
                type="date"
                value={draft.licenceExpiry}
                onChange={(e) => updateField('licenceExpiry', e.target.value)}
              />
            </div>
          )}

          {draft.step === 3 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Driver Photo"
                type="file"
                accept="image/*"
                onChange={(e) => setFiles((p) => ({ ...p, photo: e.target.files?.[0] }))}
              />
              <Input
                label="Aadhaar Document"
                type="file"
                accept="image/*,.pdf"
                onChange={(e) => setFiles((p) => ({ ...p, aadhaarDoc: e.target.files?.[0] }))}
              />
              <Input
                label="PAN Document"
                type="file"
                accept="image/*,.pdf"
                onChange={(e) => setFiles((p) => ({ ...p, panDoc: e.target.files?.[0] }))}
              />
              <Input
                label="Driving Licence Document"
                type="file"
                accept="image/*,.pdf"
                onChange={(e) => setFiles((p) => ({ ...p, licenceDoc: e.target.files?.[0] }))}
              />
            </div>
          )}

          {draft.step === 4 && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                label="Your UPI ID (for balance QR)"
                placeholder="yourname@okaxis"
                value={draft.upiId}
                onChange={(e) => updateField('upiId', e.target.value)}
              />
              <Input
                label="Single Trip Charge (₹)"
                type="number"
                value={draft.singleTripChargeRupees}
                onChange={(e) => updateField('singleTripChargeRupees', Number(e.target.value))}
              />
              <Input
                label="Round Trip Charge (₹)"
                type="number"
                value={draft.roundTripChargeRupees}
                onChange={(e) => updateField('roundTripChargeRupees', Number(e.target.value))}
              />
            </div>
          )}

          {draft.step === 5 && (
            <div className="space-y-3">
              <div className="max-h-48 overflow-y-auto rounded-[8px] border border-slate-200 bg-[#F6F7F9] p-4 text-sm text-slate-700">
                <p className="font-semibold text-[#14213D]">
                  {driverTerms?.title ?? 'Driver Partner Agreement'} (v{driverTerms?.version ?? 1})
                </p>
                <p className="mt-2 whitespace-pre-line">{driverTerms?.content}</p>
              </div>
              <label className="flex items-center gap-2.5 text-sm font-medium text-[#14213D]">
                <input
                  type="checkbox"
                  checked={draft.acceptedTerms}
                  onChange={(e) => updateField('acceptedTerms', e.target.checked)}
                  className="h-4 w-4"
                />
                I accept the Driver Partner Terms &amp; Conditions
              </label>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-100 pt-4">
            <Button
              type="button"
              variant="outline"
              disabled={draft.step === 0}
              onClick={() => updateField('step', Math.max(0, draft.step - 1))}
            >
              Back
            </Button>
            {draft.step < STEPS.length - 1 ? (
              <Button type="button" onClick={nextStep}>
                Save &amp; Continue
              </Button>
            ) : (
              <Button type="button" disabled={submitting} onClick={handleSubmit}>
                {submitting ? 'Submitting...' : 'Submit Application'}
              </Button>
            )}
          </div>
        </Card>

        <p className="text-center text-sm text-slate-600">
          Already applied?{' '}
          <Link to="/login" className="font-semibold text-[#14213D] underline">
            Sign in to check status
          </Link>
        </p>
      </div>
    </div>
  );
}

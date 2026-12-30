import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Button, Card, ErrorAlert, Input, LoadingSpinner, NumberPlate } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError } from '@/services/api';
import type { User } from '@/types/api.types';

export function LoginPage() {
  const { user, loading, needsTermsAcceptance, setSessionUser, refreshUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'otp' | 'password'>('otp');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [demoOtp, setDemoOtp] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSendOtp = async () => {
    setError('');
    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      setError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    setOtpLoading(true);
    try {
      const res = await api.post<{
        success: boolean;
        data: { sent: boolean; demoOtp?: string };
      }>('/auth/otp/send', { phone: phone.trim() });
      setOtpSent(true);
      setDemoOtp(res.data.data.demoOtp ?? '');
      showToast('OTP sent to your mobile number.', 'success');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setOtpLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    setError('');
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Enter the 6-digit OTP.');
      return;
    }
    setOtpLoading(true);
    try {
      const res = await api.post<{
        success: boolean;
        data: { user: User; needsTermsAcceptance: boolean };
      }>('/auth/otp/verify', {
        phone: phone.trim(),
        otp: otp.trim(),
        ...(name.trim() ? { name: name.trim() } : {}),
      });
      setSessionUser(res.data.data.user, res.data.data.needsTermsAcceptance);
      const refreshed = await refreshUser();
      const finalNeedsTerms =
        refreshed?.needsTermsAcceptance ?? res.data.data.needsTermsAcceptance;
      if (finalNeedsTerms) {
        navigate('/terms', { replace: true });
      } else {
        navigate('/customer/search', { replace: true });
      }
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setOtpLoading(false);
    }
  };

  const onPasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (identifier.trim().length < 3) {
      setError('Email or phone is required.');
      return;
    }
    if (!password) {
      setError('Password is required.');
      return;
    }

    setPasswordLoading(true);
    try {
      const res = await api.post<{
        success: boolean;
        data: { user: User; needsTermsAcceptance?: boolean };
      }>('/auth/login', {
        identifier: identifier.trim(),
        password,
      });
      const loggedInUser = res.data.data.user;
      const needsTerms = Boolean(res.data.data.needsTermsAcceptance);
      setSessionUser(loggedInUser, needsTerms);
      const refreshed = await refreshUser();
      const finalUser = refreshed?.user ?? loggedInUser;
      const finalNeedsTerms = refreshed?.needsTermsAcceptance ?? needsTerms;

      if (finalNeedsTerms && finalUser.role !== 'admin') {
        navigate('/terms', { replace: true });
      } else if (finalUser.role === 'admin') {
        navigate('/admin/dashboard', { replace: true });
      } else if (finalUser.role === 'driver') {
        navigate('/driver/dashboard', { replace: true });
      } else {
        navigate('/customer/search', { replace: true });
      }
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setPasswordLoading(false);
    }
  };

  const fillDemo = (email: string, pass: string) => {
    setError('');
    setTab('password');
    setIdentifier(email);
    setPassword(pass);
  };

  if (loading) {
    return <LoadingSpinner label="Checking session..." />;
  }

  if (user) {
    if (needsTermsAcceptance && user.role !== 'admin') {
      return <Navigate to="/terms" replace />;
    }
    const home =
      user.role === 'admin'
        ? '/admin/dashboard'
        : user.role === 'driver'
          ? '/driver/dashboard'
          : '/customer/search';
    return <Navigate to={home} replace />;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F7F9] px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <Link to="/" className="inline-flex items-center gap-2">
            <img
              src="/images/jana-logo.jpg"
              alt="Jana Car Service"
              className="h-14 w-14 rounded-[14px] border border-[#14213D]/15 object-cover shadow-sm"
            />
          </Link>
          <h1 className="mt-3 text-2xl font-bold text-[#14213D]">Sign in to Jana</h1>
          <p className="mt-1 text-sm text-slate-600">
            Customers can use Mobile OTP; Password login works for all roles
          </p>
        </div>

        <Card className="space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-[8px] bg-[#F6F7F9] p-1">
            <button
              type="button"
              onClick={() => {
                setTab('otp');
                setError('');
              }}
              className={`min-h-[40px] rounded-[6px] text-sm font-semibold transition-colors ${
                tab === 'otp' ? 'bg-[#14213D] text-white' : 'text-slate-600'
              }`}
            >
              Customer OTP
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('password');
                setError('');
              }}
              className={`min-h-[40px] rounded-[6px] text-sm font-semibold transition-colors ${
                tab === 'password' ? 'bg-[#14213D] text-white' : 'text-slate-600'
              }`}
            >
              Password Login
            </button>
          </div>

          {error && <ErrorAlert message={error} />}

          {tab === 'otp' ? (
            <div className="space-y-3">
              <Input
                label="Mobile Number (10 digits)"
                placeholder="9700000201"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
              />
              {!otpSent ? (
                <Button
                  type="button"
                  className="w-full"
                  disabled={otpLoading}
                  onClick={handleSendOtp}
                >
                  {otpLoading ? 'Sending OTP...' : 'Send OTP'}
                </Button>
              ) : (
                <>
                  {demoOtp && (
                    <div className="flex items-center justify-between rounded-[8px] border border-slate-200 bg-[#F6F7F9] px-3 py-2 text-xs">
                      <span className="font-medium text-slate-600">Demo SMS OTP:</span>
                      <NumberPlate value={demoOtp} variant="otp" />
                    </div>
                  )}
                  <Input
                    label="Your Name (for new accounts)"
                    placeholder="Optional if already registered"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                  <Input
                    label="Enter 6-digit OTP"
                    maxLength={6}
                    placeholder="123456"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                  />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleSendOtp}
                      disabled={otpLoading}
                    >
                      Resend
                    </Button>
                    <Button
                      type="button"
                      className="flex-1"
                      disabled={otpLoading}
                      onClick={handleVerifyOtp}
                    >
                      {otpLoading ? 'Verifying...' : 'Verify & Sign In'}
                    </Button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <form onSubmit={onPasswordSubmit} className="space-y-4">
              <Input
                label="Email or Phone"
                placeholder="admin@janacar.demo"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />
              <Input
                label="Password"
                type="password"
                placeholder="••••••••"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button type="submit" className="w-full" disabled={passwordLoading}>
                {passwordLoading ? 'Signing in...' : 'Sign In'}
              </Button>
            </form>
          )}

          <div className="border-t border-slate-100 pt-4">
            <p className="mb-2 text-xs font-medium text-slate-500">Quick fill demo credentials:</p>
            <div className="grid grid-cols-3 gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fillDemo('customer1@janacar.demo', 'Customer@123')}
              >
                Customer
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fillDemo('driver1@janacar.demo', 'Driver@123')}
              >
                Driver
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fillDemo('admin@janacar.demo', 'Admin@123')}
              >
                Admin
              </Button>
            </div>
          </div>
        </Card>

        <div className="flex flex-col items-center gap-2 text-sm text-slate-600">
          <p>
            New car owner?{' '}
            <Link to="/register/customer" className="font-semibold text-[#14213D] underline">
              Register with Password
            </Link>
          </p>
          <p>
            Want to drive with Jana?{' '}
            <Link to="/register/driver" className="font-semibold text-[#14213D] underline">
              Apply as Driver
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

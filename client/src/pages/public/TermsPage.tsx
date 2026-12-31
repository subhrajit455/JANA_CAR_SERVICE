import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  FileText,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  ErrorAlert,
  LoadingSpinner,
} from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError } from '@/services/api';
import type { TermsDoc } from '@/types/api.types';
import { formatDate } from '@/utils/format';

export function TermsPage() {
  const { audience: paramAudience } = useParams<{ audience?: string }>();
  const { user, needsTermsAcceptance, refreshUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const initialAudience: 'customer' | 'driver' =
    paramAudience === 'driver' || user?.role === 'driver' ? 'driver' : 'customer';
  const [audience, setAudience] = useState<'customer' | 'driver'>(initialAudience);
  const [errorMsg, setErrorMsg] = useState('');

  const { data: terms, isLoading, error } = useQuery({
    queryKey: ['public-terms', audience],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: TermsDoc }>(`/terms/${audience}`);
      return res.data.data;
    },
  });

  const acceptMutation = useMutation({
    mutationFn: async () => {
      await api.post('/terms/accept', { termsId: terms?._id });
    },
    onSuccess: async () => {
      await refreshUser();
      showToast('Terms & Conditions accepted.', 'success');
      if (user?.role === 'driver') navigate('/driver/dashboard');
      else if (user?.role === 'customer') navigate('/customer/search');
      else navigate('/');
    },
    onError: (err) => setErrorMsg(extractApiError(err)),
  });

  const handleBack = () => {
    const historyIdx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (!needsTermsAcceptance && historyIdx > 0) {
      navigate(-1);
      return;
    }
    if (user?.role === 'driver') navigate('/driver/profile');
    else if (user?.role === 'customer') navigate('/customer/profile');
    else if (user?.role === 'admin') navigate('/admin/tools');
    else navigate('/');
  };

  return (
    <div className="min-h-[100dvh] bg-[#F6F7F9]">
      {/* Sticky Brand Header */}
      <header
        className="sticky top-0 z-30 border-b border-white/10 bg-[#14213D] px-4 py-3 text-white shadow-sm"
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
      >
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold leading-tight text-white">
              Terms &amp; Conditions
            </h1>
            <p className="truncate text-[11px] font-semibold text-[#F4B400]">
              {audience === 'driver' ? 'Driver Partner Agreement' : 'Customer Service Agreement'}
            </p>
          </div>

          <span className="shrink-0 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white/90">
            Jana Car Service
          </span>
        </div>
      </header>

      <main
        className="mx-auto max-w-2xl space-y-4 px-4 py-4 pb-10"
        style={{ paddingBottom: 'max(2.5rem, env(safe-area-inset-bottom))' }}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-bold text-[#14213D] shadow-2xs transition hover:bg-slate-50 active:scale-95"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
        </div>

        {!user && (
          <div className="grid grid-cols-2 gap-1.5 rounded-[14px] border border-slate-200 bg-white p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setAudience('customer')}
              className={`min-h-[42px] rounded-[10px] text-xs font-bold transition sm:text-sm ${
                audience === 'customer'
                  ? 'bg-[#14213D] text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Customer Terms
            </button>
            <button
              type="button"
              onClick={() => setAudience('driver')}
              className={`min-h-[42px] rounded-[10px] text-xs font-bold transition sm:text-sm ${
                audience === 'driver'
                  ? 'bg-[#14213D] text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Driver Partner Terms
            </button>
          </div>
        )}

        {errorMsg && <ErrorAlert message={errorMsg} />}

        {isLoading ? (
          <LoadingSpinner label="Loading agreement..." />
        ) : error ? (
          <ErrorAlert message={extractApiError(error)} />
        ) : terms ? (
          <article className="overflow-hidden rounded-[18px] border border-slate-200/90 bg-white shadow-xs">
            {/* Agreement Title Banner */}
            <div className="border-b border-slate-100 bg-gradient-to-br from-[#F8FAFC] to-white p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-[#F4B400]/30 bg-[#FFF8E1] text-[#14213D]">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg font-extrabold leading-snug text-[#14213D]">
                      {terms.title}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 rounded-[6px] bg-slate-100 px-2 py-0.5 font-semibold text-[#14213D]">
                        v{terms.version}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        Published {formatDate(terms.publishedAt)}
                      </span>
                    </div>
                  </div>
                </div>

                <span className="shrink-0 rounded-full bg-[#F4B400] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-[#14213D]">
                  {terms.audience}
                </span>
              </div>
            </div>

            {/* Terms Body */}
            <div className="p-4 sm:p-5">
              <div className="rounded-[14px] border border-slate-100 bg-[#F6F7F9]/70 p-4">
                <div className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                  {terms.content}
                </div>
              </div>
            </div>

            {/* Acceptance Footer */}
            {user && user.role !== 'admin' && (
              <div className="border-t border-slate-100 bg-[#F8FAFC] px-4 py-3.5 sm:px-5">
                {needsTermsAcceptance ? (
                  <div className="space-y-2.5">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-[#B45309]" />
                      Please review and accept this version to continue using the platform.
                    </p>
                    <Button
                      className="min-h-[46px] w-full rounded-[12px] font-bold"
                      disabled={acceptMutation.isPending}
                      onClick={() => acceptMutation.mutate()}
                    >
                      {acceptMutation.isPending
                        ? 'Recording acceptance...'
                        : `Accept Version ${terms.version} & Continue`}
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5 rounded-[12px] border border-[#1E7F4F]/20 bg-[#ECFDF5] px-3.5 py-2.5 text-[#1E7F4F]">
                    <CheckCircle2 className="h-4.5 w-4.5 shrink-0" />
                    <p className="text-xs font-bold sm:text-sm">
                      Accepted · Version {terms.version} is active on your account
                    </p>
                  </div>
                )}
              </div>
            )}
          </article>
        ) : null}
      </main>
    </div>
  );
}

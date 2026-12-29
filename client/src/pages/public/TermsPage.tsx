import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  Card,
  ErrorAlert,
  LoadingSpinner,
  PageHeader,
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

  return (
    <div className="min-h-screen bg-[#F6F7F9] px-4 py-8">
      <div className="mx-auto max-w-2xl space-y-5">
        <PageHeader
          title="Terms & Conditions"
          subtitle="Always versioned per audience. Accepting the active version is required to register or book."
          action={
            <Link to={user ? '/' : '/login'}>
              <Button variant="outline" size="sm">
                {user ? 'Back to App' : 'Sign In'}
              </Button>
            </Link>
          }
        />

        {!user && (
          <div className="grid grid-cols-2 gap-2 rounded-[8px] border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setAudience('customer')}
              className={`min-h-[40px] rounded-[6px] text-sm font-semibold ${
                audience === 'customer' ? 'bg-[#14213D] text-white' : 'text-slate-600'
              }`}
            >
              Customer Terms
            </button>
            <button
              type="button"
              onClick={() => setAudience('driver')}
              className={`min-h-[40px] rounded-[6px] text-sm font-semibold ${
                audience === 'driver' ? 'bg-[#14213D] text-white' : 'text-slate-600'
              }`}
            >
              Driver Partner Terms
            </button>
          </div>
        )}

        {errorMsg && <ErrorAlert message={errorMsg} />}

        {isLoading ? (
          <LoadingSpinner label="Loading terms..." />
        ) : error ? (
          <ErrorAlert message={extractApiError(error)} />
        ) : terms ? (
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-lg font-bold text-[#14213D]">{terms.title}</h2>
                <p className="text-xs text-slate-500">
                  Version {terms.version} • Published {formatDate(terms.publishedAt)}
                </p>
              </div>
              <span className="rounded-[6px] bg-[#F4B400] px-2.5 py-1 text-xs font-bold uppercase text-[#14213D]">
                {terms.audience}
              </span>
            </div>

            <div className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
              {terms.content}
            </div>

            {user && user.role !== 'admin' && (
              <div className="border-t border-slate-100 pt-4">
                {needsTermsAcceptance ? (
                  <Button
                    className="w-full sm:w-auto"
                    disabled={acceptMutation.isPending}
                    onClick={() => acceptMutation.mutate()}
                  >
                    {acceptMutation.isPending ? 'Recording acceptance...' : `Accept Version ${terms.version} & Continue`}
                  </Button>
                ) : (
                  <p className="text-sm font-semibold text-[#1E7F4F]">
                    ✓ You have accepted Version {terms.version}.
                  </p>
                )}
              </div>
            )}
          </Card>
        ) : null}
      </div>
    </div>
  );
}

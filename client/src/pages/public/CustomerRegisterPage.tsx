import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Button, Card, ErrorAlert, Input } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { api, extractApiError } from '@/services/api';

const schema = z.object({
  name: z.string().min(2, 'Name is required'),
  email: z.string().email('Valid email is required'),
  phone: z.string().regex(/^[6-9]\d{9}$/, '10-digit Indian mobile number required'),
  password: z.string().min(6, 'At least 6 characters'),
  defaultAddress: z.string().optional(),
  acceptedTerms: z.literal(true, {
    errorMap: () => ({ message: 'Please accept the Terms & Conditions' }),
  }),
});

type FormValues = z.infer<typeof schema>;

export function CustomerRegisterPage() {
  const { refreshUser } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormValues) => {
    setError('');
    try {
      await api.post('/auth/register/customer', values);
      await refreshUser();
      navigate('/customer/search');
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F7F9] px-4 py-10">
      <div className="w-full max-w-md space-y-4">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-[#14213D]">Customer Registration</h1>
          <p className="text-sm text-slate-600">Create your account to book verified drivers</p>
        </div>
        <Card>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
            {error && <ErrorAlert message={error} />}
            <Input label="Full Name" error={errors.name?.message} {...register('name')} />
            <Input label="Email" type="email" error={errors.email?.message} {...register('email')} />
            <Input label="Phone (10 digits)" error={errors.phone?.message} {...register('phone')} />
            <Input
              label="Password"
              type="password"
              error={errors.password?.message}
              {...register('password')}
            />
            <Input
              label="Default Pickup Address (Optional)"
              placeholder="Park Street, Kolkata"
              {...register('defaultAddress')}
            />

            <label className="flex items-start gap-2.5 pt-1 text-sm text-[#14213D]">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 rounded border-slate-300"
                {...register('acceptedTerms')}
              />
              <span>
                I accept the{' '}
                <Link to="/terms/customer" target="_blank" className="font-semibold underline">
                  Customer Terms &amp; Cancellation Policy
                </Link>
              </span>
            </label>
            {errors.acceptedTerms && (
              <p className="text-xs text-[#B3261E]">{errors.acceptedTerms.message}</p>
            )}

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Creating account...' : 'Create Customer Account'}
            </Button>
          </form>
        </Card>
        <p className="text-center text-sm text-slate-600">
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-[#14213D] underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

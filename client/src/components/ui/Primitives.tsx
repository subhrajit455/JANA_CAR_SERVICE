import {
  forwardRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { cn } from '@/utils/cn';
import { STATUS_META, formatInr } from '@/utils/format';

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'outline' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}) {
  const variants = {
    // Primary action: Plate Yellow #F4B400 with Ink Navy #14213D text
    primary:
      'bg-[#F4B400] text-[#14213D] font-semibold hover:bg-[#e0a600] disabled:bg-[#F4B400]/50',
    secondary: 'bg-[#14213D] text-white hover:bg-[#1d2f56] disabled:bg-[#14213D]/50',
    danger: 'bg-[#B3261E] text-white hover:bg-[#991f18] disabled:bg-[#B3261E]/50',
    outline: 'border border-slate-300 bg-white text-[#14213D] hover:bg-slate-50',
    ghost: 'text-[#14213D] hover:bg-slate-100',
  };
  const sizes = {
    sm: 'min-h-[38px] px-3 py-1.5 text-xs',
    md: 'min-h-[44px] px-4 py-2 text-sm',
    lg: 'min-h-[48px] px-5 py-2.5 text-base',
  };
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-[8px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14213D] focus-visible:ring-offset-1 disabled:cursor-not-allowed',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn('rounded-[8px] border border-slate-200 bg-white p-4 sm:p-5', className)}>
      {children}
    </div>
  );
}

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string }
>(function Input({ label, error, className, id, ...props }, ref) {
  const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);
  return (
    <div className="space-y-1">
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-[#14213D]">
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        className={cn(
          'min-h-[44px] w-full rounded-[8px] border border-slate-300 bg-white px-3 py-2 text-sm text-[#14213D] placeholder:text-slate-400 focus-visible:border-[#14213D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14213D]/20',
          error && 'border-[#B3261E]',
          className,
        )}
        {...props}
      />
      {error && <p className="text-xs text-[#B3261E]">{error}</p>}
    </div>
  );
});

export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement> & { label?: string; error?: string }
>(function Select({ label, error, className, children, id, ...props }, ref) {
  const selectId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);
  return (
    <div className="space-y-1">
      {label && (
        <label htmlFor={selectId} className="block text-sm font-medium text-[#14213D]">
          {label}
        </label>
      )}
      <select
        ref={ref}
        id={selectId}
        className={cn(
          'min-h-[44px] w-full rounded-[8px] border border-slate-300 bg-white px-3 py-2 text-sm text-[#14213D] focus-visible:border-[#14213D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14213D]/20',
          error && 'border-[#B3261E]',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      {error && <p className="text-xs text-[#B3261E]">{error}</p>}
    </div>
  );
});

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-[6px] border px-2.5 py-0.5 text-xs font-semibold',
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? {
    label: status.replace(/_/g, ' '),
    className: 'border-slate-300 bg-slate-100 text-[#14213D]',
  };
  return <Badge className={meta.className}>{meta.label}</Badge>;
}

/**
 * Displays user photo when available and valid; falls back to uppercase first letter of name.
 */
export function Avatar({
  name,
  src,
  size = 'md',
  className,
}: {
  name?: string | null;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const initial = (name ?? '').trim().charAt(0).toUpperCase() || '?';
  const isSeedPlaceholder =
    !src || src.includes('default-avatar.png') || src.includes('seed-photo.png');

  const sizeClasses = {
    sm: 'h-9 w-9 text-xs',
    md: 'h-12 w-12 text-base',
    lg: 'h-14 w-14 text-lg',
  }[size];

  if (isSeedPlaceholder || failed) {
    return (
      <div
        aria-label={name ?? 'User avatar'}
        className={cn(
          'flex shrink-0 items-center justify-center rounded-full border border-[#14213D]/15 bg-[#14213D] font-bold uppercase text-[#F4B400] select-none',
          sizeClasses,
          className,
        )}
      >
        {initial}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name ?? 'Avatar'}
      onError={() => setFailed(true)}
      onLoad={(e) => {
        if (e.currentTarget.naturalWidth <= 2 && e.currentTarget.naturalHeight <= 2) {
          setFailed(true);
        }
      }}
      className={cn(
        'shrink-0 rounded-full border border-slate-200 bg-slate-100 object-cover',
        sizeClasses,
        className,
      )}
    />
  );
}

/**
 * Signature visual element: number-plate badge for car registrations and OTPs.
 */
export function NumberPlate({
  value,
  variant = 'car',
  label,
}: {
  value: string;
  variant?: 'car' | 'otp';
  label?: string;
}) {
  return (
    <div className="inline-flex flex-col gap-0.5">
      {label && (
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
          {label}
        </span>
      )}
      {variant === 'otp' ? (
        <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#14213D]/25 bg-[#F4B400] px-2.5 py-1 font-mono text-xs font-extrabold tracking-widest text-[#14213D] uppercase tabular-nums shadow-2xs">
          {value}
        </span>
      ) : (
        <span className="inline-flex items-stretch overflow-hidden rounded-[6px] border border-[#14213D]/25 bg-[#F8FAFC] shadow-2xs">
          <span
            className="flex items-center bg-[#14213D] px-1.5 font-sans text-[9px] font-bold tracking-tight text-[#F4B400]"
            aria-hidden="true"
          >
            IND
          </span>
          <span className="px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-[#14213D] uppercase tabular-nums">
            {value}
          </span>
        </span>
      )}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <h1 className="text-xl font-bold text-[#14213D] sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-600">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function PriceBreakdown({
  totalPaise,
  advancePaise,
  balancePaise,
  extraHours,
  extraChargePaise,
}: {
  totalPaise: number;
  advancePaise: number;
  balancePaise: number;
  extraHours?: number;
  extraChargePaise?: number;
}) {
  return (
    <div className="rounded-[8px] border border-slate-200 bg-[#F6F7F9] p-3 text-sm space-y-1.5">
      <div className="flex justify-between text-slate-700">
        <span>Trip Total</span>
        <span className="font-semibold tabular-nums text-[#14213D]">{formatInr(totalPaise)}</span>
      </div>
      {extraHours && extraHours > 0 && extraChargePaise ? (
        <div className="flex justify-between text-[#B3261E]">
          <span>Extra Hours ({extraHours}h)</span>
          <span className="font-semibold tabular-nums">+{formatInr(extraChargePaise)}</span>
        </div>
      ) : null}
      <div className="flex justify-between text-[#1E7F4F]">
        <span>Advance Online</span>
        <span className="font-semibold tabular-nums">-{formatInr(advancePaise)}</span>
      </div>
      <div className="flex justify-between border-t border-slate-200 pt-1.5 font-bold text-[#14213D]">
        <span>Balance to Driver</span>
        <span className="tabular-nums">{formatInr(balancePaise)}</span>
      </div>
    </div>
  );
}

export function Stepper({
  steps,
  currentStep,
}: {
  steps: string[];
  currentStep: number;
}) {
  return (
    <div
      className="grid w-full gap-1"
      style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
    >
      {steps.map((label, idx) => {
        const done = idx < currentStep;
        const active = idx === currentStep;
        const leftCompleted = idx > 0 && idx <= currentStep;
        const rightCompleted = idx < currentStep;

        return (
          <div key={label} className="flex min-w-0 flex-col items-center">
            <div className="flex w-full items-center">
              <div
                className={cn(
                  'h-0.5 flex-1 transition-colors',
                  idx === 0
                    ? 'bg-transparent'
                    : leftCompleted
                      ? 'bg-[#1E7F4F]'
                      : 'bg-slate-200',
                )}
              />
              <div
                className={cn(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold transition-all',
                  done
                    ? 'border-[#1E7F4F] bg-[#1E7F4F] text-white'
                    : active
                      ? 'border-[#14213D] bg-[#F4B400] text-[#14213D] ring-4 ring-[#F4B400]/25'
                      : 'border-slate-300 bg-white text-slate-400',
                )}
              >
                {done ? '✓' : idx + 1}
              </div>
              <div
                className={cn(
                  'h-0.5 flex-1 transition-colors',
                  idx === steps.length - 1
                    ? 'bg-transparent'
                    : rightCompleted
                      ? 'bg-[#1E7F4F]'
                      : 'bg-slate-200',
                )}
              />
            </div>
            <span
              className={cn(
                'mt-1.5 w-full truncate text-center text-[10px] leading-tight sm:text-[11px]',
                done
                  ? 'font-semibold text-[#1E7F4F]'
                  : active
                    ? 'font-bold text-[#14213D]'
                    : 'font-medium text-slate-400',
              )}
            >
              {label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-[8px] bg-slate-200', className)} />;
}

export function LoadingSpinner({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-slate-500">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-[#14213D]" />
      <p className="mt-3 text-sm">{label}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-[8px] border border-dashed border-slate-300 bg-white p-8 text-center">
      <h3 className="text-base font-semibold text-[#14213D]">{title}</h3>
      <p className="mt-1 text-sm text-slate-600">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorAlert({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-[8px] border border-[#B3261E]/30 bg-[#B3261E]/10 px-4 py-3 text-sm text-[#B3261E]"
    >
      {message}
    </div>
  );
}

export function ErrorState({
  title = 'Unable to load data',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-[8px] border border-[#B3261E]/30 bg-white p-6 text-center">
      <h3 className="text-base font-semibold text-[#B3261E]">{title}</h3>
      <p className="mt-1 text-sm text-slate-600">{message}</p>
      {onRetry && (
        <Button variant="outline" className="mt-4" onClick={onRetry}>
          Try Again
        </Button>
      )}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#14213D]/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[8px] border border-slate-200 bg-white p-5"
      >
        <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
          <h3 className="text-base font-semibold text-[#14213D]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[36px] min-w-[36px] rounded-[8px] text-sm text-slate-500 hover:bg-slate-100"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function BottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#14213D]/55 backdrop-blur-[2px] md:items-center md:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[88vh] w-full overflow-y-auto rounded-t-[20px] border border-slate-200 bg-white px-4 pb-6 pt-3 shadow-2xl sm:p-5 md:max-w-lg md:rounded-[14px]"
        style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 md:hidden" />
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-bold text-[#14213D]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600 transition hover:bg-slate-200"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

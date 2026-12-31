import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Car,
  CheckCheck,
  CheckCircle2,
  KeyRound,
  RotateCcw,
  Wallet,
} from 'lucide-react';
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { Pagination } from '@/components/ui/Pagination';
import {
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  LoadingSpinner,
} from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/hooks/useNotifications';
import { usePagination } from '@/hooks/usePagination';
import { extractApiError } from '@/services/api';
import { formatDateTime } from '@/utils/format';

function getNotificationStyle(type: string, title: string) {
  const normalized = `${type} ${title}`.toLowerCase();
  if (normalized.includes('otp') || normalized.includes('cash')) {
    return {
      icon: <KeyRound className="h-4 w-4 text-[#14213D]" />,
      bgClass: 'bg-[#F4B400]/25 border-[#F4B400]/40',
    };
  }
  if (normalized.includes('refund') || normalized.includes('expired')) {
    return {
      icon: <RotateCcw className="h-4 w-4 text-[#B3261E]" />,
      bgClass: 'bg-[#B3261E]/10 border-[#B3261E]/20',
    };
  }
  if (normalized.includes('fail') || normalized.includes('reject') || normalized.includes('cancel')) {
    return {
      icon: <AlertTriangle className="h-4 w-4 text-[#B3261E]" />,
      bgClass: 'bg-[#B3261E]/10 border-[#B3261E]/20',
    };
  }
  if (normalized.includes('payment') || normalized.includes('settlement')) {
    return {
      icon: <Wallet className="h-4 w-4 text-[#1E7F4F]" />,
      bgClass: 'bg-[#1E7F4F]/10 border-[#1E7F4F]/20',
    };
  }
  if (normalized.includes('arriving') || normalized.includes('request')) {
    return {
      icon: <Car className="h-4 w-4 text-[#14213D]" />,
      bgClass: 'bg-[#14213D]/10 border-[#14213D]/15',
    };
  }
  if (normalized.includes('confirm') || normalized.includes('accept') || normalized.includes('start')) {
    return {
      icon: <CheckCircle2 className="h-4 w-4 text-[#1E7F4F]" />,
      bgClass: 'bg-[#1E7F4F]/10 border-[#1E7F4F]/20',
    };
  }
  return {
    icon: <Bell className="h-4 w-4 text-[#14213D]" />,
    bgClass: 'bg-[#F6F7F9] border-slate-200',
  };
}

function renderFormattedMessage(message: string) {
  const parts = message.split(/(\bJCS-[A-Z0-9]+\b|\b\d{6}\b|₹[\d,]+(?:\.\d{1,2})?)/g);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (/^JCS-[A-Z0-9]+$/.test(part)) {
      return (
        <span
          key={`${part}-${idx}`}
          className="mx-0.5 inline-block rounded-[5px] border border-slate-200 bg-[#F6F7F9] px-1.5 py-0.5 font-mono text-xs font-bold text-[#14213D]"
        >
          {part}
        </span>
      );
    }
    if (/^\d{6}$/.test(part)) {
      return (
        <span
          key={`${part}-${idx}`}
          className="mx-0.5 inline-block rounded-[5px] border border-[#14213D]/20 bg-[#F4B400] px-1.5 py-0.5 font-mono text-xs font-extrabold tracking-wider text-[#14213D]"
        >
          {part}
        </span>
      );
    }
    if (/^₹[\d,]+(?:\.\d{1,2})?$/.test(part)) {
      return (
        <span key={`${part}-${idx}`} className="font-bold tabular-nums text-[#14213D]">
          {part}
        </span>
      );
    }
    return <Fragment key={`${part}-${idx}`}>{part}</Fragment>;
  });
}

export function NotificationsPage() {
  const { user } = useAuth();
  const { data, isLoading, error, markRead, markAllRead } = useNotifications(Boolean(user));

  const items = data?.items ?? [];
  const unread = data?.unreadCount ?? 0;

  const {
    page,
    setPage,
    pageSize,
    totalItems,
    totalPages,
    paginatedItems: paginatedNotifs,
  } = usePagination(items, 10);

  if (isLoading) return <LoadingSpinner label="Loading notifications..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;

  const getActionRoute = (n: { bookingId?: string; type: string }): { to: string; label: string } | null => {
    if (user?.role === 'admin') {
      if (n.type === 'payout_request' || n.type === 'settlement') {
        return { to: '/admin/settlements?tab=payouts', label: 'Open Payouts' };
      }
      if (n.type === 'failed_payment') {
        return { to: '/admin/payments', label: 'Open Payments' };
      }
      if (n.type === 'new_driver') {
        return { to: '/admin/drivers?status=pending', label: 'Review Drivers' };
      }
      if (n.bookingId || n.type === 'cancellation_request' || n.type === 'new_booking') {
        return { to: '/admin/bookings', label: 'Open Bookings' };
      }
      return null;
    }
    if (!n.bookingId) return null;
    if (user?.role === 'customer') {
      return { to: `/customer/bookings/${n.bookingId}`, label: 'View Booking' };
    }
    if (user?.role === 'driver') {
      return { to: '/driver/dashboard', label: 'View Trips' };
    }
    return null;
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-6">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-[#14213D] sm:text-2xl">Notifications</h1>
            {unread > 0 ? (
              <span className="rounded-full bg-[#F4B400] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#14213D]">
                {unread} new
              </span>
            ) : (
              <span className="rounded-full bg-[#14213D]/10 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-600">
                All caught up
              </span>
            )}
          </div>
          <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">
            Trip updates, OTP alerts, payment confirmations, and platform announcements.
          </p>
        </div>

        {unread > 0 && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => markAllRead.mutate()}
            disabled={markAllRead.isPending}
            className="min-h-[38px] shrink-0 gap-1.5 rounded-[10px]"
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="No notifications yet"
          description="Booking updates, OTP alerts, and announcements will appear here."
        />
      ) : (
        <div className="space-y-3">
          {paginatedNotifs.map((n) => {
            const style = getNotificationStyle(n.type, n.title);
            const action = getActionRoute(n);

            return (
              <Card
                key={n._id}
                className={`rounded-[14px] p-4 shadow-xs transition ${
                  n.isRead
                    ? 'border-slate-200/90 bg-white hover:border-slate-300'
                    : 'border-[#F4B400] bg-[#F4B400]/5'
                }`}
              >
                <div
                  onClick={() => {
                    if (!n.isRead) markRead.mutate(n._id);
                  }}
                  className={`flex items-start gap-3 ${!n.isRead ? 'cursor-pointer' : ''}`}
                >
                  <div
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border ${style.bgClass}`}
                  >
                    {style.icon}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-[15px] font-bold leading-snug text-[#14213D]">
                        {n.title}
                      </h3>
                      {!n.isRead && (
                        <span className="shrink-0 rounded-full bg-[#F4B400] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#14213D]">
                          New
                        </span>
                      )}
                    </div>

                    <p className="text-[13.5px] leading-relaxed text-slate-600">
                      {renderFormattedMessage(n.message)}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] font-medium text-slate-400">
                        {formatDateTime(n.createdAt)}
                      </span>

                      {action && (
                        <Link
                          to={action.to}
                          onClick={() => {
                            if (!n.isRead) markRead.mutate(n._id);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#14213D] hover:underline"
                        >
                          {action.label}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}

          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}

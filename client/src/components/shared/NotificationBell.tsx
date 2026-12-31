import { Bell, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/hooks/useNotifications';
import { formatDateTime } from '@/utils/format';

export function NotificationBell({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, markRead, markAllRead } = useNotifications(Boolean(user));
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const unread = data?.unreadCount ?? 0;
  const items = data?.items ?? [];

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const notificationsPageRoute =
    user?.role === 'driver'
      ? '/driver/notifications'
      : user?.role === 'customer'
        ? '/customer/notifications'
        : user?.role === 'admin'
          ? '/admin/notifications'
          : null;

  const buttonClass =
    tone === 'dark'
      ? 'relative flex h-10 w-10 items-center justify-center rounded-[10px] border border-white/15 bg-white/10 text-white transition hover:bg-white/20'
      : 'relative flex h-10 w-10 items-center justify-center rounded-[10px] border border-slate-200 bg-white text-[#14213D] transition hover:bg-slate-100';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={buttonClass}
        aria-label="Notifications"
        aria-expanded={open}
      >
        <Bell className="h-[18px] w-[18px]" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#F4B400] px-1 text-[10px] font-bold text-[#14213D] ring-2 ring-[#14213D]">
            {unread}
          </span>
        )}
      </button>

      {open && (
        <>
          {/* Mobile backdrop for clean dismissal */}
          <div
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 bg-[#14213D]/30 backdrop-blur-[1px] sm:hidden"
          />

          <div
            role="dialog"
            aria-label="Notifications"
            className="fixed inset-x-3 top-[66px] z-50 flex max-h-[75vh] flex-col overflow-hidden rounded-[14px] border border-slate-200 bg-white text-[#14213D] shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 sm:max-h-[440px]"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-[#14213D]">Notifications</span>
                {unread > 0 && (
                  <span className="rounded-full bg-[#F4B400] px-2 py-0.5 text-[10px] font-bold text-[#14213D]">
                    {unread} new
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {unread > 0 && (
                  <button
                    type="button"
                    onClick={() => markAllRead.mutate()}
                    className="text-xs font-semibold text-[#14213D] underline hover:text-[#14213D]/80"
                  >
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close notifications"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 sm:hidden"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
              {items.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">No notifications yet.</p>
              ) : (
                items.map((n) => (
                  <button
                    key={n._id}
                    type="button"
                    onClick={() => {
                      if (!n.isRead) markRead.mutate(n._id);
                      if (n.bookingId && user?.role === 'customer') {
                        setOpen(false);
                        navigate(`/customer/bookings/${n.bookingId}`);
                      } else if (n.bookingId && user?.role === 'driver') {
                        setOpen(false);
                        navigate('/driver/dashboard');
                      } else if (user?.role === 'admin') {
                        setOpen(false);
                        if (n.type === 'payout_request' || n.type === 'settlement') {
                          navigate('/admin/settlements?tab=payouts');
                        } else if (n.type === 'failed_payment') {
                          navigate('/admin/payments');
                        } else if (n.type === 'new_driver') {
                          navigate('/admin/drivers?status=pending');
                        } else if (
                          n.type === 'cancellation_request' ||
                          n.type === 'new_booking' ||
                          n.bookingId
                        ) {
                          navigate('/admin/bookings');
                        } else {
                          navigate('/admin/notifications');
                        }
                      }
                    }}
                    className={`block w-full px-4 py-3 text-left text-xs transition-colors hover:bg-slate-50 ${
                      n.isRead ? 'bg-white' : 'bg-[#F4B400]/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-[#14213D]">{n.title}</span>
                      {!n.isRead && (
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#F4B400] ring-2 ring-[#14213D]/20" />
                      )}
                    </div>
                    <p className="mt-1 leading-relaxed text-slate-600">{n.message}</p>
                    <p className="mt-1 text-[10px] font-medium text-slate-400">
                      {formatDateTime(n.createdAt)}
                    </p>
                  </button>
                ))
              )}
            </div>

            {notificationsPageRoute && (
              <Link
                to={notificationsPageRoute}
                onClick={() => setOpen(false)}
                className="shrink-0 border-t border-slate-100 bg-[#F6F7F9] px-4 py-2.5 text-center text-xs font-bold text-[#14213D] transition hover:bg-slate-200/70"
              >
                View all notifications →
              </Link>
            )}
          </div>
        </>
      )}
    </div>
  );
}

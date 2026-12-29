import { Pagination } from '@/components/ui/Pagination';
import {
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  LoadingSpinner,
  PageHeader,
} from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/hooks/useNotifications';
import { usePagination } from '@/hooks/usePagination';
import { extractApiError } from '@/services/api';
import { formatDateTime } from '@/utils/format';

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

  return (
    <div className="max-w-2xl space-y-4">
      <PageHeader
        title="Notifications"
        subtitle={`${unread} unread notifications`}
        action={
          unread > 0 ? (
            <Button size="sm" variant="outline" onClick={() => markAllRead.mutate()}>
              Mark All Read
            </Button>
          ) : undefined
        }
      />

      {items.length === 0 ? (
        <EmptyState
          title="No notifications yet"
          description="Booking updates, OTP alerts, and announcements will appear here."
        />
      ) : (
        <div className="space-y-2">
          {paginatedNotifs.map((n) => (
            <Card
              key={n._id}
              className={`cursor-pointer transition-colors ${
                n.isRead ? 'bg-white' : 'border-[#F4B400] bg-[#F4B400]/5'
              }`}
            >
              <div
                onClick={() => {
                  if (!n.isRead) markRead.mutate(n._id);
                }}
                className="space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-[#14213D]">{n.title}</h3>
                  {!n.isRead && (
                    <span className="rounded bg-[#F4B400] px-2 py-0.5 text-[10px] font-bold uppercase text-[#14213D]">
                      New
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-700">{n.message}</p>
                <p className="text-xs text-slate-400">{formatDateTime(n.createdAt)}</p>
              </div>
            </Card>
          ))}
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

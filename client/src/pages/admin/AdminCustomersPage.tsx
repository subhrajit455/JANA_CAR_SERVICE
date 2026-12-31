import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import {
  Avatar,
  Button,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
  PageHeader,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError } from '@/services/api';
import type { User } from '@/types/api.types';

export function AdminCustomersPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');

  const { data: customers = [], isLoading, error } = useQuery({
    queryKey: ['admin-customers', search],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: User[] }>('/admin/customers', {
        params: search ? { search } : {},
      });
      return res.data.data;
    },
  });

  const toggleBlock = useMutation({
    mutationFn: async ({ id, block }: { id: string; block: boolean }) => {
      await api.post(`/admin/customers/${id}/${block ? 'block' : 'unblock'}`);
    },
    onSuccess: () => {
      showToast('Customer status updated.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-customers'] });
    },
  });

  if (isLoading) return <LoadingSpinner label="Loading customers..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;

  const columns: ColumnDef<User>[] = [
    {
      key: 'name',
      header: 'Customer',
      render: (c) => (
        <Link to={`/admin/customers/${c._id}`} className="flex items-center gap-2.5 group">
          <Avatar name={c.name} size="sm" />
          <div>
            <p className="font-semibold text-[#14213D] group-hover:underline">{c.name}</p>
            <p className="text-xs text-slate-500">{c.email}</p>
          </div>
        </Link>
      ),
    },
    {
      key: 'phone',
      header: 'Phone',
      render: (c) => <span className="font-mono text-xs">{c.phone}</span>,
    },
    {
      key: 'status',
      header: 'Account',
      render: (c) => <StatusBadge status={c.isBlocked ? 'rejected' : 'approved'} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (c) => (
        <div className="flex justify-end gap-2">
          <Link to={`/admin/customers/${c._id}`}>
            <Button size="sm" variant="outline">
              Details
            </Button>
          </Link>
          <Button
            size="sm"
            variant={c.isBlocked ? 'primary' : 'danger'}
            onClick={() => toggleBlock.mutate({ id: c._id, block: !c.isBlocked })}
          >
            {c.isBlocked ? 'Unblock' : 'Block'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Customers"
        subtitle="Open any customer to view registered cars, bookings, and payment history."
        action={
          <Input
            placeholder="Search name, email, or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-64"
          />
        }
      />

      {customers.length === 0 ? (
        <EmptyState title="No customers found" description="Try another search query." />
      ) : (
        <DataTable
          data={customers}
          columns={columns}
          keyExtractor={(c) => c._id}
          mobileCardRender={(c) => (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <Link to={`/admin/customers/${c._id}`} className="flex min-w-0 items-center gap-2.5">
                  <Avatar name={c.name} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate font-bold text-[#14213D]">{c.name}</p>
                    <p className="truncate text-xs text-slate-500">{c.email}</p>
                    <p className="font-mono text-xs text-slate-600">{c.phone}</p>
                  </div>
                </Link>
                <StatusBadge status={c.isBlocked ? 'rejected' : 'approved'} />
              </div>

              <div className="flex gap-2">
                <Link to={`/admin/customers/${c._id}`} className="flex-1">
                  <Button size="sm" variant="outline" className="w-full">
                    Details
                  </Button>
                </Link>
                <Button
                  size="sm"
                  className="flex-1"
                  variant={c.isBlocked ? 'primary' : 'danger'}
                  onClick={() => toggleBlock.mutate({ id: c._id, block: !c.isBlocked })}
                >
                  {c.isBlocked ? 'Unblock' : 'Block'}
                </Button>
              </div>
            </div>
          )}
        />
      )}
    </div>
  );
}

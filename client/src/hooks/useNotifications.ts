import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api';
import type { AppNotification } from '../types/api.types';

export function useNotifications(enabled: boolean) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: { items: AppNotification[]; unreadCount: number };
      }>('/notifications');
      return res.data.data;
    },
    enabled,
    refetchInterval: 10000, // Poll every 10 seconds
  });

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      await api.patch(`/notifications/${id}/read`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllRead = useMutation({
    mutationFn: async () => {
      await api.post('/notifications/read-all');
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  return { ...query, markRead, markAllRead };
}

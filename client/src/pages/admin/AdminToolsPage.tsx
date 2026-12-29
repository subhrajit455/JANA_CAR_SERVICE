import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Send } from 'lucide-react';
import { useState } from 'react';
import { Pagination } from '@/components/ui/Pagination';
import {
  Button,
  Card,
  ErrorAlert,
  Input,
  LoadingSpinner,
  PageHeader,
  Select,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { usePagination } from '@/hooks/usePagination';
import { API_BASE_URL, api, extractApiError } from '@/services/api';
import type { TermsDoc } from '@/types/api.types';
import { formatDateTime } from '@/utils/format';

interface AuditRow {
  _id: string;
  action: string;
  targetType: string;
  targetId: string;
  adminId?: { name: string; email: string };
  createdAt: string;
}

interface WhatsAppRow {
  _id: string;
  phone: string;
  templateName: string;
  message: string;
  provider: string;
  status: string;
  createdAt: string;
}

export function AdminToolsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [termsAudience, setTermsAudience] = useState<'customer' | 'driver'>('customer');
  const [termsTitle, setTermsTitle] = useState('');
  const [termsContent, setTermsContent] = useState('');

  const [bcAudience, setBcAudience] = useState<'all' | 'customer' | 'driver'>('all');
  const [bcTitle, setBcTitle] = useState('');
  const [bcMessage, setBcMessage] = useState('');
  const [err, setErr] = useState('');

  const { data: termsList = [], isLoading: loadingTerms } = useQuery({
    queryKey: ['admin-terms'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: TermsDoc[] }>('/admin/terms');
      return res.data.data;
    },
  });

  const { data: auditLogs = [] } = useQuery({
    queryKey: ['admin-audit-logs'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: AuditRow[] }>('/admin/audit-logs');
      return res.data.data;
    },
  });

  const { data: whatsappLogs = [] } = useQuery({
    queryKey: ['admin-whatsapp-logs'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: WhatsAppRow[] }>('/admin/whatsapp-logs');
      return res.data.data;
    },
  });

  const publishTermsMutation = useMutation({
    mutationFn: async () => {
      await api.post('/admin/terms', {
        audience: termsAudience,
        title: termsTitle,
        content: termsContent,
      });
    },
    onSuccess: () => {
      setTermsTitle('');
      setTermsContent('');
      setErr('');
      showToast('New Terms version published! Users must accept it.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-terms'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-audit-logs'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const broadcastMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post<{ success: boolean; data: { sentCount: number } }>(
        '/admin/broadcast',
        {
          audience: bcAudience,
          title: bcTitle,
          message: bcMessage,
        },
      );
      return res.data.data;
    },
    onSuccess: (res) => {
      setBcTitle('');
      setBcMessage('');
      setErr('');
      showToast(`Broadcast sent to ${res.sentCount} users.`, 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-audit-logs'] });
    },
    onError: (e) => setErr(extractApiError(e)),
  });

  const {
    page: auditPage,
    setPage: setAuditPage,
    pageSize: auditPageSize,
    totalItems: auditTotal,
    totalPages: auditTotalPages,
    paginatedItems: paginatedAuditLogs,
  } = usePagination(auditLogs, 10);

  const {
    page: waPage,
    setPage: setWaPage,
    pageSize: waPageSize,
    totalItems: waTotal,
    totalPages: waTotalPages,
    paginatedItems: paginatedWaLogs,
  } = usePagination(whatsappLogs, 10);

  if (loadingTerms) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Terms, Broadcast, Reports & Logs"
        subtitle="Publish new T&C versions, send announcements, download CSV reports, and audit activity."
      />
      {err && <ErrorAlert message={err} />}

      {/* CSV Reports */}
      <Card className="space-y-3">
        <h2 className="text-base font-bold text-[#14213D]">CSV Reports</h2>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            onClick={() => window.open(`${API_BASE_URL}/admin/reports/bookings`, '_blank')}
          >
            <Download className="h-4 w-4" />
            Bookings Report
          </Button>
          <Button
            variant="outline"
            onClick={() => window.open(`${API_BASE_URL}/admin/reports/payments`, '_blank')}
          >
            <Download className="h-4 w-4" />
            Payments Report
          </Button>
          <Button
            variant="outline"
            onClick={() => window.open(`${API_BASE_URL}/admin/reports/settlements`, '_blank')}
          >
            <Download className="h-4 w-4" />
            Settlements Report
          </Button>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Terms Editor */}
        <Card className="space-y-3">
          <h2 className="text-base font-bold text-[#14213D]">Publish Terms &amp; Conditions</h2>
          <Select
            label="Audience"
            value={termsAudience}
            onChange={(e) => setTermsAudience(e.target.value as 'customer' | 'driver')}
          >
            <option value="customer">Customer</option>
            <option value="driver">Driver</option>
          </Select>
          <Input
            label="Title"
            placeholder="Updated Policy v2"
            value={termsTitle}
            onChange={(e) => setTermsTitle(e.target.value)}
          />
          <div className="space-y-1">
            <label className="block text-sm font-medium text-[#14213D]">Content</label>
            <textarea
              rows={4}
              value={termsContent}
              onChange={(e) => setTermsContent(e.target.value)}
              placeholder="Write full terms..."
              className="w-full rounded-[8px] border border-slate-300 p-3 text-sm text-[#14213D] focus-visible:border-[#14213D] focus-visible:outline-none"
            />
          </div>
          <Button
            disabled={termsTitle.trim().length < 3 || termsContent.trim().length < 10 || publishTermsMutation.isPending}
            onClick={() => publishTermsMutation.mutate()}
          >
            Publish New Version
          </Button>

          <div className="border-t border-slate-100 pt-3 text-xs space-y-1">
            <p className="font-semibold text-slate-600">Published Versions</p>
            {termsList.map((t) => (
              <div key={t._id} className="flex justify-between">
                <span>
                  {t.audience.toUpperCase()} v{t.version} — {t.title}
                </span>
                <span className={t.isActive ? 'font-bold text-[#1E7F4F]' : 'text-slate-400'}>
                  {t.isActive ? 'Active' : 'Archived'}
                </span>
              </div>
            ))}
          </div>
        </Card>

        {/* Broadcast Notice */}
        <Card className="space-y-3">
          <h2 className="text-base font-bold text-[#14213D]">Broadcast Notice</h2>
          <Select
            label="Target Audience"
            value={bcAudience}
            onChange={(e) => setBcAudience(e.target.value as 'all' | 'customer' | 'driver')}
          >
            <option value="all">All Customers &amp; Drivers</option>
            <option value="customer">Customers Only</option>
            <option value="driver">Drivers Only</option>
          </Select>
          <Input
            label="Notice Title"
            placeholder="Monsoon Service Advisory"
            value={bcTitle}
            onChange={(e) => setBcTitle(e.target.value)}
          />
          <div className="space-y-1">
            <label className="block text-sm font-medium text-[#14213D]">Message</label>
            <textarea
              rows={4}
              value={bcMessage}
              onChange={(e) => setBcMessage(e.target.value)}
              placeholder="Write announcement..."
              className="w-full rounded-[8px] border border-slate-300 p-3 text-sm text-[#14213D] focus-visible:border-[#14213D] focus-visible:outline-none"
            />
          </div>
          <Button
            variant="secondary"
            disabled={bcTitle.trim().length < 3 || bcMessage.trim().length < 5 || broadcastMutation.isPending}
            onClick={() => broadcastMutation.mutate()}
          >
            <Send className="h-4 w-4" />
            Send Broadcast
          </Button>
        </Card>
      </div>

      {/* Audit Logs */}
      <Card className="space-y-3">
        <h2 className="text-base font-bold text-[#14213D]">Audit Log (Latest 100)</h2>
        <div className="divide-y divide-slate-100 text-xs">
          {paginatedAuditLogs.map((log) => (
            <div key={log._id} className="flex flex-wrap justify-between gap-2 py-2">
              <div>
                <span className="font-mono font-semibold text-[#14213D]">{log.action}</span>
                <span className="ml-2 text-slate-500">
                  {log.targetType} ({log.targetId})
                </span>
              </div>
              <span className="text-slate-400">
                {log.adminId?.name ?? 'Admin'} • {formatDateTime(log.createdAt)}
              </span>
            </div>
          ))}
        </div>
        <Pagination
          page={auditPage}
          totalPages={auditTotalPages}
          totalItems={auditTotal}
          pageSize={auditPageSize}
          onPageChange={setAuditPage}
        />
      </Card>

      {/* WhatsApp Logs */}
      <Card className="space-y-3">
        <h2 className="text-base font-bold text-[#14213D]">WhatsApp Delivery Logs</h2>
        <div className="divide-y divide-slate-100 text-xs">
          {paginatedWaLogs.map((w) => (
            <div key={w._id} className="flex flex-wrap justify-between gap-4 py-2">
              <div>
                <span className="font-mono font-semibold text-[#14213D]">{w.phone}</span>
                <span className="ml-2 rounded bg-[#F6F7F9] px-1.5 py-0.5 text-[10px] uppercase">
                  {w.provider} / {w.status}
                </span>
                <p className="mt-0.5 text-slate-600">{w.message}</p>
              </div>
              <span className="whitespace-nowrap text-slate-400">{formatDateTime(w.createdAt)}</span>
            </div>
          ))}
        </div>
        <Pagination
          page={waPage}
          totalPages={waTotalPages}
          totalItems={waTotal}
          pageSize={waPageSize}
          onPageChange={setWaPage}
        />
      </Card>
    </div>
  );
}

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
import { api, extractApiError } from '@/services/api';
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

  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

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

  const downloadCsv = async (key: 'bookings' | 'payments' | 'settlements') => {
    setDownloadingKey(key);
    setErr('');
    try {
      const res = await api.get<Blob>(`/admin/reports/${key}`, {
        params: {
          ...(reportFrom ? { from: reportFrom } : {}),
          ...(reportTo ? { to: reportTo } : {}),
        },
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${key}-report.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(`${key.charAt(0).toUpperCase() + key.slice(1)} CSV downloaded.`, 'success');
    } catch (e) {
      setErr(extractApiError(e));
    } finally {
      setDownloadingKey(null);
    }
  };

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

  if (loadingTerms) return <LoadingSpinner label="Loading admin tools..." />;

  return (
    <div className="space-y-6 pb-6">
      <PageHeader
        title="Terms, Broadcast, Reports & Logs"
        subtitle="Publish versioned T&C agreements, send announcements, download CSV reports, and audit logs."
      />
      {err && <ErrorAlert message={err} />}

      {/* Authenticated CSV Reports */}
      <Card className="space-y-4 rounded-[16px] border-slate-200/90 p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#14213D]">CSV Reports Export</h2>
            <p className="text-xs text-slate-500">
              Optionally narrow the date range before downloading CSV spreadsheets.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Input
              label="From"
              type="date"
              value={reportFrom}
              onChange={(e) => setReportFrom(e.target.value)}
            />
            <Input
              label="To"
              type="date"
              value={reportTo}
              onChange={(e) => setReportTo(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Button
            variant="outline"
            disabled={downloadingKey !== null}
            onClick={() => void downloadCsv('bookings')}
          >
            <Download className="h-4 w-4" />
            {downloadingKey === 'bookings' ? 'Downloading...' : 'Bookings CSV'}
          </Button>
          <Button
            variant="outline"
            disabled={downloadingKey !== null}
            onClick={() => void downloadCsv('payments')}
          >
            <Download className="h-4 w-4" />
            {downloadingKey === 'payments' ? 'Downloading...' : 'Payments CSV'}
          </Button>
          <Button
            variant="outline"
            disabled={downloadingKey !== null}
            onClick={() => void downloadCsv('settlements')}
          >
            <Download className="h-4 w-4" />
            {downloadingKey === 'settlements' ? 'Downloading...' : 'Settlements CSV'}
          </Button>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Terms Editor */}
        <Card className="space-y-3 rounded-[16px] border-slate-200/90 p-4 sm:p-5">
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
            disabled={
              termsTitle.trim().length < 3 ||
              termsContent.trim().length < 10 ||
              publishTermsMutation.isPending
            }
            onClick={() => publishTermsMutation.mutate()}
          >
            {publishTermsMutation.isPending ? 'Publishing...' : 'Publish New Version'}
          </Button>

          <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs">
            <p className="font-semibold text-slate-600">Published Versions</p>
            {termsList.map((t) => (
              <div
                key={t._id}
                className="flex items-center justify-between gap-2 rounded-[8px] bg-[#F6F7F9] px-2.5 py-1.5"
              >
                <span className="truncate font-medium text-[#14213D]">
                  {t.audience.toUpperCase()} v{t.version} — {t.title}
                </span>
                <span
                  className={
                    t.isActive
                      ? 'shrink-0 rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-bold text-[#1E7F4F]'
                      : 'shrink-0 text-slate-400'
                  }
                >
                  {t.isActive ? 'Active' : 'Archived'}
                </span>
              </div>
            ))}
          </div>
        </Card>

        {/* Broadcast Notice */}
        <Card className="space-y-3 rounded-[16px] border-slate-200/90 p-4 sm:p-5">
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
            disabled={
              bcTitle.trim().length < 3 ||
              bcMessage.trim().length < 5 ||
              broadcastMutation.isPending
            }
            onClick={() => broadcastMutation.mutate()}
          >
            <Send className="h-4 w-4" />
            {broadcastMutation.isPending ? 'Sending...' : 'Send Broadcast'}
          </Button>
        </Card>
      </div>

      {/* Audit Logs */}
      <Card className="space-y-3 rounded-[16px] border-slate-200/90 p-4 sm:p-5">
        <h2 className="text-base font-bold text-[#14213D]">Audit Log (Latest 100)</h2>
        <div className="divide-y divide-slate-100 text-xs">
          {paginatedAuditLogs.map((log) => (
            <div key={log._id} className="flex flex-wrap justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <span className="font-mono font-bold text-[#14213D]">{log.action}</span>
                <span className="ml-2 break-all text-slate-500">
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
      <Card className="space-y-3 rounded-[16px] border-slate-200/90 p-4 sm:p-5">
        <h2 className="text-base font-bold text-[#14213D]">WhatsApp Delivery Logs</h2>
        <div className="divide-y divide-slate-100 text-xs">
          {paginatedWaLogs.map((w) => (
            <div key={w._id} className="flex flex-wrap justify-between gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <span className="font-mono font-bold text-[#14213D]">{w.phone}</span>
                <span className="ml-2 rounded bg-[#F6F7F9] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                  {w.provider} / {w.status}
                </span>
                <p className="mt-1 text-slate-600">{w.message}</p>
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

import { Download, Eye, FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Card, Modal } from '@/components/ui/Primitives';
import { api, getPrivateUploadUrl } from '@/services/api';

export function DocumentPreviewCard({
  title,
  subtitle,
  filename,
}: {
  title: string;
  subtitle?: string;
  filename?: string;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    if (!filename) return;
    let revoked = false;
    let currentUrl: string | null = null;
    setLoading(true);
    setFailed(false);

    api
      .get<Blob>(`/uploads/${encodeURIComponent(filename)}`, { responseType: 'blob' })
      .then((res) => {
        if (revoked) return;
        const blob = res.data;
        currentUrl = URL.createObjectURL(blob);
        setBlobUrl(currentUrl);
        setMimeType(blob.type);
      })
      .catch(() => {
        if (!revoked) setFailed(true);
      })
      .finally(() => {
        if (!revoked) setLoading(false);
      });

    return () => {
      revoked = true;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [filename]);

  const isPdf = mimeType.includes('pdf') || filename?.toLowerCase().endsWith('.pdf');
  const directUrl = getPrivateUploadUrl(filename);

  return (
    <>
      <Card className="flex flex-col justify-between space-y-3">
        <div>
          <p className="text-sm font-bold text-[#14213D]">{title}</p>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>

        <div className="flex h-44 items-center justify-center overflow-hidden rounded-[8px] border border-slate-200 bg-[#F6F7F9]">
          {loading ? (
            <span className="text-xs text-slate-500">Loading preview...</span>
          ) : failed || !blobUrl ? (
            <div className="text-center text-xs text-slate-500 p-4">
              <FileText className="mx-auto mb-1 h-7 w-7 text-slate-400" />
              <p>Preview unavailable</p>
              <p className="mt-0.5 font-mono text-[11px]">{filename ?? 'No file'}</p>
            </div>
          ) : isPdf ? (
            <div className="text-center text-xs text-[#14213D] p-4">
              <FileText className="mx-auto mb-1 h-9 w-9 text-[#14213D]" />
              <p className="font-semibold">PDF Document</p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-500">{filename}</p>
            </div>
          ) : (
            <img
              src={blobUrl}
              alt={title}
              className="h-full w-full object-contain"
            />
          )}
        </div>

        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            className="flex-1"
            disabled={!blobUrl}
            onClick={() => setPreviewOpen(true)}
          >
            <Eye className="h-4 w-4" />
            Preview
          </Button>
          {directUrl && (
            <a href={directUrl} target="_blank" rel="noreferrer" download={filename}>
              <Button size="sm" variant="secondary" type="button">
                <Download className="h-4 w-4" />
              </Button>
            </a>
          )}
        </div>
      </Card>

      <Modal open={previewOpen} onClose={() => setPreviewOpen(false)} title={`${title} Preview`}>
        {blobUrl && (
          <div className="space-y-3">
            {isPdf ? (
              <iframe
                src={blobUrl}
                title={title}
                className="h-[70vh] w-full rounded-[8px] border border-slate-200"
              />
            ) : (
              <img
                src={blobUrl}
                alt={title}
                className="max-h-[70vh] w-full rounded-[8px] border border-slate-200 bg-[#F6F7F9] object-contain"
              />
            )}
            <div className="flex justify-end gap-2">
              <a href={directUrl} target="_blank" rel="noreferrer">
                <Button size="sm" variant="outline" type="button">
                  Open Original
                </Button>
              </a>
              <Button size="sm" onClick={() => setPreviewOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/utils/cn';

export function Pagination({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
}) {
  if (totalItems === 0) return null;

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);

  // Build compact page numbers with ellipsis
  const pages: Array<number | 'ellipsis'> = [];
  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || Math.abs(i - page) <= 1) {
      pages.push(i);
    } else if (pages[pages.length - 1] !== 'ellipsis') {
      pages.push('ellipsis');
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
      <div className="flex items-center gap-3">
        <span className="tabular-nums">
          Showing <strong className="text-[#14213D]">{start}</strong>–
          <strong className="text-[#14213D]">{end}</strong> of{' '}
          <strong className="text-[#14213D]">{totalItems}</strong>
        </span>

        {onPageSizeChange && (
          <select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => {
              onPageSizeChange(Number(e.target.value));
              onPageChange(1);
            }}
            className="min-h-[34px] rounded-[6px] border border-slate-300 bg-white px-2 text-xs text-[#14213D]"
          >
            {[5, 10, 20, 50].map((size) => (
              <option key={size} value={size}>
                {size} / page
              </option>
            ))}
          </select>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            aria-label="Previous page"
            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-[6px] border border-slate-200 px-2 text-[#14213D] hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          {pages.map((item, idx) =>
            item === 'ellipsis' ? (
              <span key={`e-${idx}`} className="px-1.5 text-slate-400">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onPageChange(item)}
                className={cn(
                  'min-h-[38px] min-w-[38px] rounded-[6px] border px-2.5 font-semibold tabular-nums transition-colors',
                  item === page
                    ? 'border-[#14213D] bg-[#F4B400] text-[#14213D]'
                    : 'border-slate-200 bg-white text-[#14213D] hover:bg-slate-50',
                )}
              >
                {item}
              </button>
            ),
          )}

          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            aria-label="Next page"
            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-[6px] border border-slate-200 px-2 text-[#14213D] hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

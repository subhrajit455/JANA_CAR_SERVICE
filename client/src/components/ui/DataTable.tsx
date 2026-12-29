import type { ReactNode } from 'react';
import { Card } from '@/components/ui/Primitives';
import { Pagination } from '@/components/ui/Pagination';
import { usePagination } from '@/hooks/usePagination';

export interface ColumnDef<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  render: (row: T) => ReactNode;
}

export function DataTable<T>({
  data,
  columns,
  keyExtractor,
  mobileCardRender,
  pageSize: initialPageSize = 10,
}: {
  data: T[];
  columns: ColumnDef<T>[];
  keyExtractor: (row: T) => string;
  mobileCardRender?: (row: T) => ReactNode;
  pageSize?: number;
}) {
  const { page, setPage, pageSize, setPageSize, totalItems, totalPages, paginatedItems } =
    usePagination(data, initialPageSize);

  return (
    <div className="space-y-3">
      {/* Mobile stacked cards (< 768px) */}
      <div className="space-y-3 md:hidden">
        {paginatedItems.map((row) => (
          <Card key={keyExtractor(row)}>
            {mobileCardRender ? (
              mobileCardRender(row)
            ) : (
              <div className="space-y-2 text-sm">
                {columns.map((col) => (
                  <div key={col.key} className="flex items-start justify-between gap-3">
                    <span className="text-xs font-medium text-slate-500">{col.header}</span>
                    <div className="text-right font-medium text-[#14213D]">{col.render(row)}</div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        ))}
      </div>

      {/* Tablet & Desktop table (>= 768px) */}
      <div className="hidden overflow-x-auto rounded-[8px] border border-slate-200 bg-white md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-[#F6F7F9] text-xs font-semibold uppercase tracking-wide text-slate-600">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-4 py-3 ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {paginatedItems.map((row) => (
              <tr key={keyExtractor(row)} className="hover:bg-slate-50/70">
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-4 py-3 ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination
        page={page}
        totalPages={totalPages}
        totalItems={totalItems}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />
    </div>
  );
}

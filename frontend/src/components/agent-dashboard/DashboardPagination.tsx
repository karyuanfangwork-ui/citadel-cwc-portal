interface Props { page: number; limit: number; total: number; totalPages: number; onPage: (page: number) => void; onLimit: (limit: 25 | 50 | 100) => void; }
export function DashboardPagination({ page, limit, total, totalPages, onPage, onLimit }: Props) {
  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);
  return <nav aria-label="Ticket pagination" className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 px-2 py-2 text-sm text-gray-800 dark:border-gray-700 dark:text-gray-100">
    <p className="text-gray-600 dark:text-gray-300">{start}–{end} of {total}</p>
    <label className="flex items-center gap-2 text-gray-600 dark:text-gray-300">Rows per page
      <select aria-label="Rows per page" value={limit} onChange={(event) => onLimit(Number(event.target.value) as 25 | 50 | 100)} className="min-h-8 rounded border border-gray-300 focus-visible:outline-2 bg-white px-2 py-1 dark:border-gray-600 dark:bg-gray-900">
        {[25, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}
      </select>
    </label>
    <div className="flex items-center gap-2">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className="rounded border min-h-8 px-2 focus-visible:outline-2 disabled:opacity-50 dark:border-gray-600">Previous</button>
      <span aria-live="polite">Page {page} of {Math.max(totalPages, 1)}</span>
      <button type="button" disabled={page >= totalPages} onClick={() => onPage(page + 1)} className="rounded border min-h-8 px-2 focus-visible:outline-2 disabled:opacity-50 dark:border-gray-600">Next</button>
    </div>
  </nav>;
}

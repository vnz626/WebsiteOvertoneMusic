import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import EmptyState from "./EmptyState";
import Skeleton from "./Skeleton";

/**
 * Tabel data standar untuk halaman internal.
 * Mendukung header sticky, zebra halus, rata kanan tabular-nums untuk angka, serta paginasi 25 baris.
 */
export default function DataTable({
  columns = [],
  rows = [],
  rowKey = (row, idx) => row?.id ?? idx,
  loading = false,
  emptyState,
  page,
  pageSize = 25,
  total,
  onPageChange,
  onRowClick,
  rowClassName,
  stickyFirstCol = true,
}) {
  const isServerPaginated = typeof onPageChange === "function" && typeof total === "number";
  const [localPage, setLocalPage] = useState(1);

  const totalItems = isServerPaginated ? total : rows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = isServerPaginated ? Math.max(1, page || 1) : Math.min(localPage, totalPages);

  useEffect(() => {
    if (!isServerPaginated && localPage > totalPages) {
      setLocalPage(1);
    }
  }, [isServerPaginated, localPage, totalPages]);

  const visibleRows = isServerPaginated
    ? rows
    : rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const handlePage = (nextPage) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    if (isServerPaginated) {
      onPageChange(clamped);
    } else {
      setLocalPage(clamped);
    }
  };

  if (loading) {
    return (
      <div className="rounded-md border border-line bg-surface p-4 space-y-2.5" role="status" aria-busy="true">
        <Skeleton className="h-9 w-full" />
        {[1, 2, 3, 4, 5].map((n) => (
          <Skeleton key={n} className="h-11 w-full" />
        ))}
      </div>
    );
  }

  if (rows.length === 0) {
    if (emptyState) return emptyState;
    return (
      <EmptyState
        title="Belum ada data"
        description="Sesuaikan kata kunci pencarian atau filter yang dipilih."
      />
    );
  }

  const startItem = (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, startItem + visibleRows.length - 1);

  return (
    <div className="overflow-hidden rounded-md border border-line bg-surface">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs text-ink">
          <thead className="sticky top-0 z-10 border-b border-line bg-surface-muted text-ink-secondary">
            <tr>
              {columns.map((col, colIdx) => {
                const alignClass =
                  col.align === "right"
                    ? "text-right"
                    : col.align === "center"
                      ? "text-center"
                      : "text-left";
                const stickyClass =
                  stickyFirstCol && colIdx === 0
                    ? "max-md:sticky max-md:left-0 max-md:z-[6] max-md:bg-surface-muted max-md:shadow-[2px_0_6px_-2px_rgba(15,27,45,0.12)]"
                    : "";
                return (
                  <th
                    key={col.key}
                    scope="col"
                    className={`px-3.5 py-2.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap ${alignClass} ${stickyClass} ${col.headerClassName || ""}`}
                  >
                    {col.header ?? col.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {visibleRows.map((row, idx) => {
              const key = rowKey(row, idx);
              const extraClass = typeof rowClassName === "function" ? rowClassName(row, idx) : rowClassName || "";
              return (
                <tr
                  key={key}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`odd:bg-surface even:bg-surface-muted/30 transition-colors ${
                    onRowClick ? "cursor-pointer hover:bg-accent-subtle/35" : ""
                  } ${extraClass}`}
                >
                  {columns.map((col, colIdx) => {
                    const alignClass =
                      col.align === "right"
                        ? "text-right tabular-nums"
                        : col.align === "center"
                          ? "text-center"
                          : "text-left";
                    const stickyClass =
                      stickyFirstCol && colIdx === 0
                        ? "max-md:sticky max-md:left-0 max-md:z-[5] max-md:bg-surface max-md:shadow-[2px_0_6px_-2px_rgba(15,27,45,0.1)]"
                        : "";
                    return (
                      <td
                        key={col.key}
                        className={`px-3.5 py-2.5 text-xs align-middle ${alignClass} ${stickyClass} ${col.className || ""}`}
                      >
                        {col.render ? col.render(row, idx) : row[col.key] ?? "-"}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-muted/50 px-4 py-2.5 text-xs text-ink-secondary">
          <span className="tabular-nums">
            Menampilkan {startItem}–{endItem} dari {totalItems} baris
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handlePage(currentPage - 1)}
              disabled={currentPage <= 1}
              aria-label="Halaman sebelumnya"
              className="inline-flex h-8 items-center gap-1 rounded-sm border border-line bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-50"
            >
              <ChevronLeft size={14} aria-hidden="true" />
              <span>Sebelumnya</span>
            </button>
            <span className="px-2 text-xs font-medium text-ink tabular-nums">
              {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => handlePage(currentPage + 1)}
              disabled={currentPage >= totalPages}
              aria-label="Halaman berikutnya"
              className="inline-flex h-8 items-center gap-1 rounded-sm border border-line bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-50"
            >
              <span>Berikutnya</span>
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

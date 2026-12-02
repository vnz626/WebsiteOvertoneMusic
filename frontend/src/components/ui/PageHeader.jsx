import { RefreshCw } from "lucide-react";

/**
 * Header standar halaman internal: judul polos + maksimal 1 kalimat fungsional + slot tombol aksi.
 * `actions` adalah alias `action` (kedua nama dipakai di beberapa halaman).
 * `onRefresh` menampilkan tombol muat ulang; `loading` memutar ikonnya.
 */
export default function PageHeader({ title, description, action, actions, secondaryActions, onRefresh, loading }) {
  const primary = action ?? actions;
  return (
    <header className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        {title && (
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-ink">
            {title}
          </h1>
        )}
        {description && (
          <p className="mt-1 text-xs sm:text-sm text-ink-secondary max-w-2xl">
            {description}
          </p>
        )}
      </div>

      {(primary || secondaryActions || onRefresh) && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label="Muat ulang data"
              title="Muat ulang data"
              className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-ink disabled:opacity-55"
            >
              <RefreshCw size={14} aria-hidden="true" className={loading ? "animate-spin" : ""} />
            </button>
          )}
          {secondaryActions}
          {primary}
        </div>
      )}
    </header>
  );
}

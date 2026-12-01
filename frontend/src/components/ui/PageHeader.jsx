/**
 * Header standar halaman internal: judul polos + maksimal 1 kalimat fungsional + slot tombol aksi.
 */
export default function PageHeader({ title, description, action, secondaryActions }) {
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

      {(action || secondaryActions) && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {secondaryActions}
          {action}
        </div>
      )}
    </header>
  );
}

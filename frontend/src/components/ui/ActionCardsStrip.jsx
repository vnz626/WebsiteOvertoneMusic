import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

/**
 * Strip ringkas kartu "Perlu tindakan" (maksimal 4 kartu) untuk beranda kerja tiap role.
 */
export default function ActionCardsStrip({
  title = "Perlu tindakan",
  items = [],
  loading = false,
}) {
  const visibleItems = (items || []).slice(0, 4);
  if (!loading && visibleItems.length === 0) return null;

  return (
    <section aria-label={title} className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
          {title}
        </h2>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {loading
          ? [1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-20 rounded-md border border-line bg-surface p-3.5 skeleton"
              />
            ))
          : visibleItems.map((item) => {
              const count = Number(item.count ?? 0);
              const needsAttention = count > 0 && item.highlight !== false;
              const content = (
                <div
                  className={`flex h-full flex-col justify-between rounded-md border p-3.5 transition-colors ${
                    needsAttention
                      ? "border-accent/40 bg-accent-subtle/40 hover:border-accent"
                      : "border-line bg-surface hover:border-line-strong"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-ink-secondary leading-snug">
                      {item.label}
                    </span>
                    {item.to && (
                      <ArrowRight
                        size={14}
                        className="shrink-0 text-ink-muted mt-0.5"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p
                    className={`mt-1.5 font-display text-xl font-bold tabular-nums ${
                      needsAttention ? "text-accent-strong" : "text-ink"
                    }`}
                  >
                    {count.toLocaleString("id-ID")}
                  </p>
                </div>
              );

              if (item.to) {
                return (
                  <Link key={item.label} to={item.to} className="block">
                    {content}
                  </Link>
                );
              }
              return <div key={item.label}>{content}</div>;
            })}
      </div>
    </section>
  );
}

import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Layers, Store } from "lucide-react";
import Modal from "../ui/Modal";
import { formatRupiah, fileUrl } from "../../utils/format";

function BundleCard({ bundle, onInspect }) {
  const [imgFailed, setImgFailed] = useState(false);
  const imageSrc = !imgFailed && bundle.image_url ? fileUrl(bundle.image_url) : null;
  const savings = Number(bundle.savings_amount || 0);
  const itemCount = Array.isArray(bundle.items) ? bundle.items.length : 0;

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-surface-muted border-b border-line flex items-center justify-center">
        {imageSrc ? (
          <img
            src={imageSrc}
            alt={bundle.name}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <Layers size={34} strokeWidth={1.6} className="text-ink-muted" aria-hidden="true" />
        )}
        {savings > 0 && (
          <span className="absolute left-3 top-3 rounded-md bg-accent px-2.5 py-0.5 text-xs font-semibold text-accent-on tabular-nums">
            Hemat {formatRupiah(savings)}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <span className="text-xs font-medium text-ink-muted">
          {itemCount > 0 ? `${itemCount} komponen paket` : "Paket peralatan"}
        </span>
        <h3 className="mt-1 font-display text-lg font-bold leading-snug text-ink">
          {bundle.name}
        </h3>
        {itemCount > 0 && (
          <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-ink-secondary">
            {bundle.items
              .map((it) => `${it.qty || 1}x ${it.product_name || it.name || "Komponen"}`)
              .join(" · ")}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-baseline gap-2">
          <span className="font-display text-lg font-bold text-ink tabular-nums">
            {formatRupiah(bundle.bundle_price)}
          </span>
          {Number(bundle.normal_total_price) > Number(bundle.bundle_price) && (
            <span className="text-xs text-ink-muted line-through tabular-nums">
              {formatRupiah(bundle.normal_total_price)}
            </span>
          )}
        </div>

        <div className="mt-5 pt-4 border-t border-line flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onInspect(bundle)}
            className="inline-flex h-9 items-center justify-center rounded-md border border-line-strong bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface-muted transition-colors duration-fast"
          >
            Lihat isi paket
          </button>
          <span className="text-xs text-ink-muted">Tersedia di showroom</span>
        </div>
      </div>
    </div>
  );
}

export default function BundleShowcase({ bundles = [], loading = false }) {
  const [selectedBundle, setSelectedBundle] = useState(null);

  if (!loading && (!bundles || bundles.length === 0)) {
    return null;
  }

  return (
    <section className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-12 py-8 sm:py-10">
      <div className="mb-5 flex items-center justify-between gap-4">
        <h2 className="font-display text-xl sm:text-2xl font-bold text-ink">
          Paket Rig
        </h2>
        <Link
          to="/products"
          className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-accent hover:text-accent-hover transition-colors duration-fast"
        >
          Lihat katalog
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="h-80 rounded-lg border border-line bg-surface-muted animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {bundles.slice(0, 3).map((bundle) => (
            <BundleCard
              key={bundle.id}
              bundle={bundle}
              onInspect={setSelectedBundle}
            />
          ))}
        </div>
      )}

      <Modal
        isOpen={Boolean(selectedBundle)}
        onClose={() => setSelectedBundle(null)}
        title={selectedBundle?.name || "Detail Paket"}
        subtitle={
          selectedBundle?.bundle_code
            ? `Kode paket ${selectedBundle.bundle_code} · Tersedia di showroom`
            : "Tersedia di showroom"
        }
        size="md"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-3 w-full">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
              <Store size={14} aria-hidden="true" />
              Pemesanan paket diproses di showroom Focalpoint.pro
            </span>
            <div className="flex items-center gap-2">
              <Link
                to="/offline-stores"
                onClick={() => setSelectedBundle(null)}
                className="inline-flex h-9 items-center rounded-md bg-accent px-4 text-xs font-semibold text-accent-on hover:bg-accent-hover transition-colors duration-fast"
              >
                Lihat showroom
              </Link>
            </div>
          </div>
        }
      >
        {selectedBundle && (
          <div className="space-y-4">
            {selectedBundle.description && (
              <p className="text-sm text-ink-secondary">{selectedBundle.description}</p>
            )}

            <div>
              <h3 className="font-display text-sm font-bold text-ink mb-2">
                Komponen di dalam paket
              </h3>
              <ul className="divide-y divide-line rounded-md border border-line bg-surface-muted/40">
                {(selectedBundle.items || []).map((item, idx) => (
                  <li
                    key={item.id || idx}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-ink truncate">
                        {item.product_name || item.name || "Komponen paket"}
                      </p>
                      {item.variant_name && (
                        <p className="text-xs text-ink-muted">{item.variant_name}</p>
                      )}
                    </div>
                    <span className="shrink-0 font-mono text-xs font-semibold text-ink-secondary tabular-nums">
                      {item.qty || 1} unit
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex items-center justify-between rounded-md border border-line bg-surface-muted px-4 py-3">
              <div>
                <p className="text-xs text-ink-muted">Harga paket</p>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-lg font-bold text-ink tabular-nums">
                    {formatRupiah(selectedBundle.bundle_price)}
                  </span>
                  {Number(selectedBundle.normal_total_price) >
                    Number(selectedBundle.bundle_price) && (
                    <span className="text-xs text-ink-muted line-through tabular-nums">
                      {formatRupiah(selectedBundle.normal_total_price)}
                    </span>
                  )}
                </div>
              </div>
              {Number(selectedBundle.savings_amount) > 0 && (
                <span className="rounded-md bg-accent-subtle px-2.5 py-1 text-xs font-bold text-accent tabular-nums">
                  Hemat {formatRupiah(selectedBundle.savings_amount)}
                </span>
              )}
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}

import { useState } from "react";
import { Link } from "react-router-dom";
import { Star } from "lucide-react";
import { formatRupiah, fileUrl } from "../../utils/format";
import { getCategoryIcon } from "./categoryIcons";

/**
 * Kartu produk ringkas untuk beranda, katalog, dan wishlist.
 * Maksimal 1 badge di kartu; rating hanya tampil jika sudah ada ulasan nyata.
 */
export default function ProductCard({ product }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (!product) return null;

  const imageSrc = !imgFailed && product.image_url ? fileUrl(product.image_url) : null;
  const CategoryIcon = getCategoryIcon(product.category || product.instrument_type);

  const brandName = product.brand?.name || product.organizer || "";
  const basePrice = Number(product.min_price ?? product.price ?? 0);
  const clearancePrice =
    product.clearance_price != null ? Number(product.clearance_price) : null;
  const hasClearance =
    Boolean(product.has_clearance || product.is_clearance_active) &&
    clearancePrice != null &&
    clearancePrice < basePrice;

  const displayPrice = hasClearance ? clearancePrice : basePrice;
  const totalStock = Number(product.stock ?? product.quota ?? product.remaining_quota ?? 0);
  const discountPct = Math.round(Number(product.max_discount_percent || 0));

  let badge = null;
  if (totalStock <= 0) {
    badge = { label: "Habis", tone: "bg-surface-subtle text-ink-secondary border-line" };
  } else if (hasClearance && discountPct > 0) {
    badge = {
      label: `Diskon -${discountPct}%`,
      tone: "bg-accent text-accent-on border-transparent",
    };
  } else if (totalStock <= 3) {
    badge = {
      label: "Stok terbatas",
      tone: "bg-status-warning-bg text-status-warning-text border-status-warning-border",
    };
  }

  const reviewCount = Number(product.review_count || 0);
  const showRating = reviewCount > 0 && product.avg_rating != null;

  return (
    <Link
      to={`/products/${product.id}`}
      className="group flex flex-col overflow-hidden rounded-lg border border-line bg-surface transition-all duration-normal hover:-translate-y-0.5 hover:border-line-strong hover:shadow-md focus-visible:outline-2 focus-visible:outline-accent"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-muted border-b border-line">
        {imageSrc ? (
          <img
            src={imageSrc}
            alt={product.name}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-normal group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-ink-muted">
            <CategoryIcon size={34} strokeWidth={1.6} aria-hidden="true" />
          </div>
        )}

        {badge && (
          <span
            className={`absolute left-3 top-3 inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${badge.tone}`}
          >
            {badge.label}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2 min-h-[18px]">
          <span className="truncate text-xs font-medium text-ink-muted">
            {brandName || product.category || "Focalpoint"}
          </span>
          {showRating && (
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-ink-secondary tabular-nums">
              <Star size={12} className="fill-amber-400 text-amber-500" aria-hidden="true" />
              {product.avg_rating}
              <span className="font-normal text-ink-muted">({reviewCount})</span>
            </span>
          )}
        </div>

        <h3 className="mt-1.5 line-clamp-2 font-display text-sm sm:text-base font-bold leading-snug text-ink group-hover:text-accent transition-colors duration-fast">
          {product.name}
        </h3>

        <div className="mt-auto pt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-display text-base font-bold text-ink tabular-nums">
            {formatRupiah(displayPrice)}
          </span>
          {hasClearance && (
            <span className="text-xs text-ink-muted line-through tabular-nums">
              {formatRupiah(basePrice)}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

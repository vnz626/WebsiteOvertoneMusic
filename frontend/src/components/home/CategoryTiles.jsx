import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { fileUrl } from "../../utils/format";
import { getCategoryIcon } from "./categoryIcons";

function CategoryTile({ tile }) {
  const [imgFailed, setImgFailed] = useState(false);
  const Icon = getCategoryIcon(tile.name);
  const imageSrc = !imgFailed && tile.image_url ? fileUrl(tile.image_url) : null;

  return (
    <Link
      to={`/products?category=${encodeURIComponent(tile.name)}`}
      className="group flex flex-col overflow-hidden rounded-lg border border-line bg-surface transition-all duration-normal hover:-translate-y-0.5 hover:border-line-strong hover:shadow-sm"
    >
      <div className="aspect-[16/10] w-full overflow-hidden bg-surface-muted border-b border-line flex items-center justify-center">
        {imageSrc ? (
          <img
            src={imageSrc}
            alt={tile.name}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-normal group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-1.5 px-2 text-center text-ink-muted">
            <Icon
              size={34}
              strokeWidth={1.6}
              className="group-hover:text-accent transition-colors duration-fast"
              aria-hidden="true"
            />
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col justify-between p-3.5">
        <h3 className="font-display text-sm font-bold leading-snug text-ink group-hover:text-accent transition-colors duration-fast line-clamp-2">
          {tile.name}
        </h3>
        <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
          {tile.count} produk
        </p>
      </div>
    </Link>
  );
}

export default function CategoryTiles({ tiles = [], loading = false }) {
  if (!loading && tiles.length === 0) return null;

  return (
    <section className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-12 py-10 sm:py-12">
      <div className="mb-5 flex items-center justify-between gap-4">
        <h2 className="font-display text-xl sm:text-2xl font-bold text-ink">
          Belanja per Kategori
        </h2>
        <Link
          to="/products"
          className="inline-flex items-center gap-1 text-sm font-semibold text-accent hover:text-accent-hover transition-colors duration-fast"
        >
          Lihat katalog
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 sm:gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-40 rounded-lg border border-line bg-surface-muted animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 sm:gap-4">
          {tiles.slice(0, 6).map((tile) => (
            <CategoryTile key={tile.name} tile={tile} />
          ))}
        </div>
      )}
    </section>
  );
}

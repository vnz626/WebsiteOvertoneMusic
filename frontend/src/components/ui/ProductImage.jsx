import { useEffect, useState } from "react";
import { fileUrl } from "../../utils/format";
import { getCategoryIcon } from "../home/categoryIcons";

/**
 * Tampilan foto produk standar dengan placeholder kategori otomatis saat gambar kosong/gagal muat.
 */
export default function ProductImage({
  src,
  alt = "Produk",
  category = "",
  brand = "",
  className = "",
  imgClassName = "h-full w-full object-contain",
  width,
  height,
  iconSize = 32,
  showBrandOnFallback = true,
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const resolved = !failed && src ? fileUrl(src) : null;
  const CategoryIcon = getCategoryIcon(category);

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden bg-surface-muted ${className}`}
    >
      {resolved ? (
        <img
          src={resolved}
          alt={alt}
          loading="lazy"
          width={width}
          height={height}
          onError={() => setFailed(true)}
          className={imgClassName}
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 text-center text-ink-muted">
          <CategoryIcon size={iconSize} strokeWidth={1.6} aria-hidden="true" />
          {showBrandOnFallback && brand && (
            <span className="max-w-full truncate text-xs font-medium text-ink-muted">
              {brand}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

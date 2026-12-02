import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import ProductCard from "./ProductCard";

export default function ProductRail({
  title,
  seeAllHref = "/products",
  products = [],
  loading = false,
}) {
  if (!loading && (!products || products.length === 0)) {
    return null;
  }

  return (
    <section className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-12 py-8 sm:py-10">
      <div className="mb-5 flex items-center justify-between gap-4">
        <h2 className="font-display text-xl sm:text-2xl font-bold text-ink">
          {title}
        </h2>
        {seeAllHref && (
          <Link
            to={seeAllHref}
            className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-accent hover:text-accent-hover transition-colors duration-fast"
          >
            Lihat semua
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-72 rounded-lg border border-line bg-surface-muted animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div
          className={`flex gap-4 overflow-x-auto pb-2 no-scrollbar lg:grid lg:overflow-visible lg:pb-0 ${
            products.length === 1
              ? "lg:grid-cols-1"
              : products.length === 2
              ? "lg:grid-cols-2"
              : products.length === 3
              ? "lg:grid-cols-3"
              : "lg:grid-cols-4"
          }`}
        >
          {products.map((product) => (
            <div key={product.id} className="w-[235px] shrink-0 lg:w-auto">
              <ProductCard product={product} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

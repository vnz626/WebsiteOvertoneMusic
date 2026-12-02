import { useEffect, useState } from "react";
import Hero from "../../components/hero/Hero";
import TrustStrip from "../../components/home/TrustStrip";
import CategoryTiles from "../../components/home/CategoryTiles";
import ProductRail from "../../components/home/ProductRail";
import BundleShowcase from "../../components/home/BundleShowcase";
import ShowroomStrip from "../../components/home/ShowroomStrip";
import ProductCard from "../../components/home/ProductCard";
import Reveal from "../../components/ui/Reveal";
import useDocumentTitle from "../../hooks/useDocumentTitle";

export { ProductCard };

export default function Home() {
  useDocumentTitle("Kamera Sinema & Perlengkapan Produksi");
  const [meta, setMeta] = useState({ category_tiles: [], branches: [] });
  const [clearanceProducts, setClearanceProducts] = useState([]);
  const [bundles, setBundles] = useState([]);
  const [newestProducts, setNewestProducts] = useState([]);
  const [bestSellingProducts, setBestSellingProducts] = useState([]);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [loadingRails, setLoadingRails] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadHomeData() {
      try {
        const [metaRes, clearRes, bundleRes, newRes, bestRes] = await Promise.all([
          fetch("/api/products/meta").then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
          fetch("/api/products?clearance=1&limit=8")
            .then((r) => (r.ok ? r.json() : {}))
            .catch(() => ({})),
          fetch("/api/store/bundles").then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
          fetch("/api/products?sort=newest&limit=8&diversify=1")
            .then((r) => (r.ok ? r.json() : {}))
            .catch(() => ({})),
          fetch("/api/products?sort=best_selling&limit=8")
            .then((r) => (r.ok ? r.json() : {}))
            .catch(() => ({})),
        ]);

        if (!active) return;

        setMeta({
          category_tiles: Array.isArray(metaRes?.category_tiles) ? metaRes.category_tiles : [],
          branches: Array.isArray(metaRes?.branches) ? metaRes.branches : [],
        });
        setClearanceProducts(Array.isArray(clearRes?.data) ? clearRes.data : []);
        setBundles(Array.isArray(bundleRes?.data) ? bundleRes.data : []);
        setNewestProducts(Array.isArray(newRes?.data) ? newRes.data : []);
        setBestSellingProducts(Array.isArray(bestRes?.data) ? bestRes.data : []);
      } finally {
        if (active) {
          setLoadingMeta(false);
          setLoadingRails(false);
        }
      }
    }

    loadHomeData();
    return () => {
      active = false;
    };
  }, []);

  const totalProducts = meta.category_tiles.reduce(
    (sum, item) => sum + Number(item.count || 0),
    0
  );

  return (
    <div className="min-h-screen">
      <Hero productCount={totalProducts} />
      <TrustStrip />
      <Reveal>
        <CategoryTiles tiles={meta.category_tiles} loading={loadingMeta} />
      </Reveal>
      <Reveal>
        <ProductRail
          title="Promo Clearance"
          seeAllHref="/products?clearance=1"
          products={clearanceProducts}
          loading={loadingRails}
        />
      </Reveal>
      <Reveal>
        <BundleShowcase bundles={bundles} loading={loadingRails} />
      </Reveal>
      <Reveal>
        <ProductRail
          title="Terbaru"
          seeAllHref="/products?sort=newest"
          products={newestProducts}
          loading={loadingRails}
        />
      </Reveal>
      <Reveal>
        <ProductRail
          title="Terlaris"
          seeAllHref="/products?sort=best_selling"
          products={bestSellingProducts}
          loading={loadingRails}
        />
      </Reveal>
      <Reveal>
        <ShowroomStrip branches={meta.branches} />
      </Reveal>
    </div>
  );
}

import { Link } from "react-router-dom";
import { MapPin, Clock, ArrowRight } from "lucide-react";

function getOpeningHours(city = "") {
  const c = String(city).toLowerCase();
  if (c.includes("bali") || c.includes("seminyak")) return "10:00 – 21:30 WITA";
  if (c.includes("bandung")) return "09:30 – 21:00 WIB";
  return "10:00 – 22:00 WIB";
}

function cleanBranchTitle(name = "") {
  return String(name)
    .replace(/^Focalpoint\.pro\s*[—–-]\s*/i, "")
    .replace(/^Overtone Pro Cinema Store\s*[—–-]\s*/i, "")
    .replace(/^Overtone Offline Store\s*[—–-]\s*/i, "")
    .trim();
}

export default function ShowroomStrip({ branches = [] }) {
  const showrooms = branches
    .filter((b) => b.branch_type !== "warehouse" && !String(b.name).toLowerCase().includes("gudang"))
    .slice(0, 5);

  if (showrooms.length === 0) return null;

  return (
    <section className="border-t border-line bg-surface">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-12 py-12">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">
              Kunjungi Showroom
            </h2>
            <p className="mt-3 text-sm sm:text-base text-ink-secondary max-w-md">
              Coba langsung kamera, lensa, dan perlengkapan produksi sebelum membeli.
              Pilih ambil di toko saat checkout untuk pengambilan langsung di cabang pilihan Anda.
            </p>
            <Link
              to="/offline-stores"
              className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:text-accent-hover transition-colors duration-fast"
            >
              Lihat lokasi
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {showrooms.map((branch) => (
              <div
                key={branch.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-line bg-surface-muted/50 px-4 py-3.5"
              >
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-ink truncate">
                    {cleanBranchTitle(branch.name)}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-secondary">
                    <MapPin size={12} className="shrink-0 text-accent" aria-hidden="true" />
                    <span className="truncate">{branch.city}</span>
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted tabular-nums">
                    <Clock size={12} aria-hidden="true" />
                    {getOpeningHours(branch.city)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

import { ShieldCheck, Store, Compass, RotateCcw } from "lucide-react";

const TRUST_ITEMS = [
  {
    icon: ShieldCheck,
    title: "Garansi resmi 12 bulan",
    detail: "Kartu garansi pabrik dari merek.",
  },
  {
    icon: Store,
    title: "Ambil di 5 showroom",
    detail: "Jakarta, Bandung, Surabaya, dan Bali.",
  },
  {
    icon: RotateCcw,
    title: "Retur 7 hari",
    detail: "Pengajuan pengembalian dari riwayat pesanan.",
  },
  {
    icon: Compass,
    title: "Lacak pesanan online",
    detail: "Pantau pengiriman dan pengambilan toko.",
  },
];

export default function TrustStrip() {
  return (
    <section
      aria-label="Layanan utama Focalpoint"
      className="border-y border-line bg-surface"
    >
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-12 py-4">
        <div className="flex gap-4 overflow-x-auto no-scrollbar sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-6">
          {TRUST_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="flex min-w-[230px] sm:min-w-0 shrink-0 items-center gap-3 rounded-md border border-line bg-surface-muted/60 px-3.5 py-2.5 sm:border-0 sm:bg-transparent sm:p-0"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-accent-subtle text-accent">
                  <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-ink truncate">
                    {item.title}
                  </p>
                  <p className="text-xs text-ink-muted truncate">{item.detail}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

import { Info } from "lucide-react";

const EXPLANATION =
  "Sebagian angka pada periode ini berasal dari data histori simulasi (demo) yang dibuat untuk menampilkan tren. " +
  "Transaksi asli tetap tercatat apa adanya.";

/** Wajib ditampilkan bila data periode memuat baris simulasi (is_synthetic = 1). */
export default function SyntheticNotice() {
  return (
    <p
      title={EXPLANATION}
      className="inline-flex items-center gap-1.5 rounded-sm border border-status-info-border bg-status-info-bg px-2.5 py-1 text-xs font-semibold text-status-info-text"
    >
      <Info size={13} aria-hidden="true" />
      <span>Termasuk data simulasi</span>
      <span className="sr-only">. {EXPLANATION}</span>
    </p>
  );
}

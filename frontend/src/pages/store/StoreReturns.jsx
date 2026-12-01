import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  RotateCcw,
  CheckCircle2,
  XCircle,
  Clock,
  Package,
  Search,
  Truck,
  RefreshCw,
  ClipboardCheck,
  Stethoscope,
} from "lucide-react";
import api from "../../api";
import { formatRupiah, formatDate, errorMessage } from "../../utils/format";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import Modal from "../../components/ui/Modal";

const DEFAULT_CHECKLIST = {
  completeUnit: true,
  serialMatches: true,
  defectMatches: true,
};

export default function StoreReturns() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("requested"); // 'requested' | 'approved' | 'all'
  const [search, setSearch] = useState("");

  // Review & Checklist Modal
  const [selectedItem, setSelectedItem] = useState(null);
  const [checklist, setChecklist] = useState(DEFAULT_CHECKLIST);
  const [reviewNote, setReviewNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [tsSummary, setTsSummary] = useState(null);
  const [tsLoading, setTsLoading] = useState(false);

  function fetchQueue() {
    setLoading(true);
    const param = filterStatus === "all" ? "" : `?status=${filterStatus}`;
    api
      .get(`/returns/store/queue${param}`)
      .then((res) => setItems(res.data?.data || []))
      .catch((err) => {
        console.error(err);
        setItems([]);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    fetchQueue();
  }, [filterStatus]);

  function handleOpenVerification(item) {
    setSelectedItem(item);
    setChecklist({
      completeUnit: item.status === "requested",
      serialMatches: item.status === "requested",
      defectMatches: item.status === "requested",
    });
    setReviewNote(item.review_note || "");
    setTsSummary(null);
    if (item.es_session_code) {
      setTsLoading(true);
      api
        .get(`/es/troubleshoot/session/${encodeURIComponent(item.es_session_code)}`)
        .then((res) => setTsSummary(res.data?.data || null))
        .catch(() => setTsSummary(null))
        .finally(() => setTsLoading(false));
    } else {
      setTsLoading(false);
    }
  }

  async function handleConfirmReview(action) {
    if (!selectedItem) return;
    if (!reviewNote.trim()) {
      toast.error("Catatan teknisi wajib diisi sebelum mengambil keputusan.");
      return;
    }

    const warrantyStatusLabel =
      selectedItem.is_within_warranty === true
        ? "Dalam masa garansi"
        : selectedItem.is_within_warranty === false
        ? "Masa garansi habis"
        : "Status garansi belum tercatat";

    const checklistSummary = [
      `Unit lengkap: ${checklist.completeUnit ? "Ya" : "Tidak"}`,
      `Segel/nomor seri cocok: ${checklist.serialMatches ? "Ya" : "Tidak"}`,
      `Kerusakan sesuai keluhan: ${checklist.defectMatches ? "Ya" : "Tidak"}`,
      `Garansi: ${warrantyStatusLabel}`,
    ].join("; ");

    const composedNote = `[Checklist] ${checklistSummary}. Catatan teknisi: ${reviewNote.trim()}`;

    setSubmitting(true);
    try {
      const res = await api.post(`/returns/${selectedItem.id}/review`, {
        action,
        review_note: composedNote,
      });
      toast.success(res.data?.message || "Verifikasi retur berhasil disimpan.");
      setSelectedItem(null);
      fetchQueue();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memproses verifikasi retur"));
    } finally {
      setSubmitting(false);
    }
  }

  const filteredItems = items.filter((it) => {
    const q = search.toLowerCase();
    return (
      it.return_number?.toLowerCase().includes(q) ||
      it.invoice_code?.toLowerCase().includes(q) ||
      it.customer_name?.toLowerCase().includes(q) ||
      it.product_name?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="font-sans text-ink">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-line pb-5">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-sm bg-ink text-canvas">
                <RotateCcw size={18} aria-hidden="true" />
              </span>
              <h1 className="font-display text-2xl md:text-3xl font-bold text-ink tracking-tight">
                Antrean Retur &amp; Klaim Garansi Toko
              </h1>
            </div>
            <p className="mt-1 text-xs sm:text-sm text-ink-secondary max-w-3xl">
              Tinjau pengajuan retur fisik dan klaim garansi dari pelanggan (TPS-OAS). Petugas toko berhak menyetujui unit untuk dikirim ke gudang atau menolak klaim yang tidak sah.
            </p>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={fetchQueue}
            className="shrink-0"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            <span>Refresh Antrean</span>
          </Button>
        </div>

        {/* Filters & Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 rounded-sm border border-line bg-surface-muted p-1 text-xs font-bold">
            {[
              { id: "requested", label: "Menunggu Review" },
              { id: "approved", label: "Disetujui Toko" },
              { id: "all", label: "Semua Riwayat" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterStatus(tab.id)}
                className={`rounded-xs px-4 py-1.5 transition-colors shrink-0 ${
                  filterStatus === tab.id
                    ? "bg-surface text-ink border border-line"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari RMA, invoice, pembeli..."
              className="ot-input w-full py-2 pl-9 pr-3 text-xs"
            />
          </div>
        </div>

        {/* Table Queue */}
        {loading ? (
          <div className="py-20 text-center">
            <RefreshCw size={24} className="mx-auto animate-spin text-ink-muted" aria-hidden="true" />
            <p className="mt-3 text-xs font-semibold text-ink-secondary">Memuat antrean retur...</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-md border border-dashed border-line-strong bg-surface p-12 text-center">
            <CheckCircle2 size={32} className="mx-auto text-status-success" aria-hidden="true" />
            <h3 className="mt-3 font-display text-base font-bold text-ink">
              Tidak Ada Antrean Retur Aktif
            </h3>
            <p className="mt-1 text-xs text-ink-secondary">
              Semua pengajuan retur pelanggan telah diproses oleh staf showroom.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-md border border-line bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-ink">
                <thead className="bg-surface-muted text-[10px] font-bold uppercase tracking-wider text-ink-muted border-b border-line">
                  <tr>
                    <th className="px-5 py-3.5">Nomor RMA &amp; Tanggal</th>
                    <th className="px-5 py-3.5">Invoice &amp; Pelanggan</th>
                    <th className="px-5 py-3.5">Produk Instrumen</th>
                    <th className="px-5 py-3.5">Alasan &amp; Bukti</th>
                    <th className="px-5 py-3.5">Status &amp; Nilai</th>
                    <th className="px-5 py-3.5 text-right">Aksi Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line font-medium">
                  {filteredItems.map((item) => (
                    <tr key={item.id} className="hover:bg-surface-muted/50 transition-colors">
                      <td className="px-5 py-4 tabular-nums">
                        <div className="font-mono font-bold text-accent bg-accent-soft px-2 py-0.5 rounded-xs inline-block">
                          {item.return_number}
                        </div>
                        <div className="mt-1 text-[11px] text-ink-muted">
                          {formatDate(item.created_at)}
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        <div className="font-mono font-bold text-ink tabular-nums">{item.invoice_code}</div>
                        <div className="text-ink-secondary">{item.customer_name || "Pelanggan Focalpoint"}</div>
                      </td>

                      <td className="px-5 py-4">
                        <div className="font-bold text-ink">{item.product_name}</div>
                        {item.variant_name && (
                          <div className="text-[11px] text-ink-secondary">{item.variant_name}</div>
                        )}
                      </td>

                      <td className="px-5 py-4 max-w-xs">
                        <div className="font-bold text-ink">{item.reason_label || item.reason_code}</div>
                        <div className="line-clamp-2 text-[11px] text-ink-secondary mt-0.5">{item.description}</div>
                        {item.photos && item.photos.length > 0 && (
                          <div className="mt-1.5 flex gap-1">
                            {item.photos.map((p, i) => (
                              <a
                                key={i}
                                href={p}
                                target="_blank"
                                rel="noreferrer"
                                className="h-7 w-7 rounded-xs border border-line overflow-hidden block"
                              >
                                <img src={p} alt={`Bukti ${i + 1}`} className="h-full w-full object-cover" />
                              </a>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="px-5 py-4 tabular-nums">
                        <div>
                          {item.status === "requested" && (
                            <Badge variant="amber">
                              <Clock size={10} className="mr-1 inline" aria-hidden="true" /> Menunggu Review
                            </Badge>
                          )}
                          {item.status === "approved" && (
                            <Badge variant="neutral">
                              <Truck size={10} className="mr-1 inline" aria-hidden="true" /> Disetujui Toko
                            </Badge>
                          )}
                          {item.status === "received" && (
                            <Badge variant="neutral">
                              <Package size={10} className="mr-1 inline" aria-hidden="true" /> Diterima Gudang
                            </Badge>
                          )}
                          {item.status === "rejected" && (
                            <Badge variant="rose">
                              <XCircle size={10} className="mr-1 inline" aria-hidden="true" /> Ditolak
                            </Badge>
                          )}
                          {item.status === "refunded" && (
                            <Badge variant="teal">
                              <CheckCircle2 size={10} className="mr-1 inline" aria-hidden="true" /> Refund Selesai
                            </Badge>
                          )}
                        </div>
                        <div className="font-mono font-bold text-ink mt-1">
                          {formatRupiah(item.refund_amount || 0)}
                        </div>
                      </td>

                      <td className="px-5 py-4 text-right">
                        {item.status === "requested" ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="primary"
                              size="xs"
                              onClick={() => handleOpenVerification(item)}
                            >
                              <ClipboardCheck size={12} className="mr-1" aria-hidden="true" />
                              Verifikasi
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="secondary"
                              size="xs"
                              onClick={() => handleOpenVerification(item)}
                            >
                              Detail
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* MODAL VERIFIKASI CHECKLIST MANUAL */}
        <Modal
          open={Boolean(selectedItem)}
          onClose={() => setSelectedItem(null)}
          title={`Verifikasi Klaim Retur — ${selectedItem?.return_number || ""}`}
          maxWidth="max-w-xl"
        >
          {selectedItem && (
            <div className="space-y-4 text-xs">
              <div>
                <h3 className="font-display text-base font-bold text-ink">
                  {selectedItem.product_name}
                </h3>
                <p className="text-xs text-ink-secondary font-mono tabular-nums mt-0.5">
                  Invoice: {selectedItem.invoice_code} — Pembeli: {selectedItem.customer_name}
                </p>
              </div>

              <div className="rounded-sm bg-canvas p-3.5 space-y-1.5 text-ink border border-line tabular-nums">
                <p><strong>Alasan:</strong> {selectedItem.reason_label || selectedItem.reason_code}</p>
                <p><strong>Keluhan:</strong> {selectedItem.description}</p>
                <p><strong>Nilai Transaksi:</strong> {formatRupiah(selectedItem.refund_amount || 0)}</p>
                <p className="flex flex-wrap items-center gap-2 pt-1">
                  <strong>Masa Garansi ({selectedItem.warranty_months || 12} bulan):</strong>
                  {selectedItem.is_within_warranty === true ? (
                    <Badge variant="teal">
                      Aktif s/d {selectedItem.warranty_end ? formatDate(selectedItem.warranty_end) : "-"}
                    </Badge>
                  ) : selectedItem.is_within_warranty === false ? (
                    <Badge variant="rose">
                      Berakhir ({selectedItem.warranty_end ? formatDate(selectedItem.warranty_end) : "-"})
                    </Badge>
                  ) : (
                    <Badge variant="neutral">Tidak ada tanggal pembelian</Badge>
                  )}
                </p>
              </div>

              {/* Ringkasan Diagnosis Troubleshooter ES (Read-Only) */}
              {selectedItem.es_session_code && (
                <div className="rounded-sm border border-line bg-surface-muted p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-ink">
                      <Stethoscope size={14} className="text-accent" aria-hidden="true" />
                      Ringkasan Gear Troubleshooter (ES)
                    </span>
                    <span className="font-mono text-[11px] font-bold text-accent">
                      {selectedItem.es_session_code}
                    </span>
                  </div>
                  {tsLoading ? (
                    <p className="text-ink-muted">Memuat ringkasan diagnosis pelanggan...</p>
                  ) : tsSummary ? (
                    tsSummary.diagnoses?.length > 0 ? (
                      <ul className="space-y-1">
                        {tsSummary.diagnoses.slice(0, 3).map((d) => (
                          <li key={d.code} className="flex items-center justify-between gap-2 text-ink">
                            <span>{d.title}</span>
                            <span className="font-mono font-bold tabular-nums text-accent">
                              CF {d.cf_pct}%
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-ink-secondary">Sesi belum menghasilkan diagnosis pasti (Inconclusive).</p>
                    )
                  ) : (
                    <p className="text-ink-muted">Data sesi Troubleshooter tidak tersedia.</p>
                  )}
                </div>
              )}

              {selectedItem.status === "requested" ? (
                <div className="space-y-4">
                  <fieldset className="rounded-sm border border-line bg-surface p-3.5 space-y-2.5">
                    <legend className="px-1 text-xs font-bold text-ink">Checklist Pemeriksaan Fisik</legend>
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checklist.completeUnit}
                        onChange={(e) => setChecklist((c) => ({ ...c, completeUnit: e.target.checked }))}
                        className="h-4 w-4 accent-[var(--color-accent)]"
                      />
                      <span>Unit utama dan kelengkapan boks lengkap</span>
                    </label>
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checklist.serialMatches}
                        onChange={(e) => setChecklist((c) => ({ ...c, serialMatches: e.target.checked }))}
                        className="h-4 w-4 accent-[var(--color-accent)]"
                      />
                      <span>Segel utuh dan nomor seri cocok dengan invoice</span>
                    </label>
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checklist.defectMatches}
                        onChange={(e) => setChecklist((c) => ({ ...c, defectMatches: e.target.checked }))}
                        className="h-4 w-4 accent-[var(--color-accent)]"
                      />
                      <span>Kerusakan sesuai dengan keluhan pelanggan</span>
                    </label>
                    <div className="flex items-center gap-2.5 text-ink-secondary pt-1 border-t border-line">
                      <input
                        type="checkbox"
                        checked={selectedItem.is_within_warranty === true}
                        readOnly
                        disabled
                        className="h-4 w-4 accent-[var(--color-accent)]"
                      />
                      <span>
                        Masih dalam masa garansi (dihitung otomatis dari tanggal transaksi)
                      </span>
                    </div>
                  </fieldset>

                  <div>
                    <label htmlFor="return-tech-note" className="block text-xs font-bold text-ink mb-1.5">
                      Catatan Teknisi *
                    </label>
                    <textarea
                      id="return-tech-note"
                      rows={3}
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      placeholder="Tuliskan hasil pemeriksaan fisik unit, nomor seri, dan alasan keputusan..."
                      className="ot-input w-full p-3 text-xs"
                      required
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-line">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setSelectedItem(null)}
                    >
                      Batal
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      disabled={submitting}
                      onClick={() => handleConfirmReview("reject")}
                    >
                      Tolak Retur
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={submitting}
                      onClick={() => handleConfirmReview("approve")}
                    >
                      Setujui Retur
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-sm border border-line bg-surface-muted p-3.5">
                    <p className="font-bold text-ink mb-1">Catatan Review</p>
                    <p className="text-ink-secondary whitespace-pre-wrap">{selectedItem.review_note || "-"}</p>
                  </div>
                  <div className="flex justify-end pt-2 border-t border-line">
                    <Button type="button" variant="secondary" size="sm" onClick={() => setSelectedItem(null)}>
                      Tutup
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </Modal>
      </div>
    </div>
  );
}

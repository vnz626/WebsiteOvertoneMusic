import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
  CheckCircle2,
  ClipboardCheck,
  Eye,
  RefreshCw,
  Search,
  Stethoscope,
} from "lucide-react";
import api from "../../api";
import { errorMessage, formatDate, formatDateTime, formatRupiah } from "../../utils/format";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import EmptyState from "../../components/ui/EmptyState";
import PageHeader from "../../components/ui/PageHeader";
import RowActions from "../../components/ui/RowActions";
import { useConfirm } from "../../components/ui/ConfirmDialog";

const DEFAULT_CHECKLIST = {
  completeUnit: true,
  serialMatches: true,
  defectMatches: true,
};

export default function StoreReturns() {
  const confirm = useConfirm();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filterStatus, setFilterStatus] = useState("requested");
  const [search, setSearch] = useState("");

  const [drawerItem, setDrawerItem] = useState(null);
  const [checklist, setChecklist] = useState(DEFAULT_CHECKLIST);
  const [reviewNote, setReviewNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [tsSummary, setTsSummary] = useState(null);
  const [tsLoading, setTsLoading] = useState(false);

  function fetchQueue() {
    setLoading(true);
    setError(null);
    const param = filterStatus === "all" ? "" : `?status=${filterStatus}`;
    api
      .get(`/returns/store/queue${param}`)
      .then((res) => setItems(res.data?.data || []))
      .catch(() => {
        setError("Gagal memuat antrean verifikasi retur toko.");
        setItems([]);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    fetchQueue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterStatus]);

  function handleOpenVerification(item) {
    setDrawerItem(item);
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
    if (!drawerItem) return;
    if (!reviewNote.trim()) {
      toast.error("Catatan teknisi wajib diisi.");
      return;
    }

    const ok = await confirm({
      title: action === "approve" ? "Setujui Klaim Retur?" : "Tolak Klaim Retur?",
      message:
        action === "approve"
          ? `Klaim ${drawerItem.return_number} disetujui dan diteruskan ke Gudang Pusat.`
          : `Klaim ${drawerItem.return_number} akan ditolak.`,
      confirmText: action === "approve" ? "Setujui Retur" : "Tolak Retur",
      isDanger: action === "reject",
    });
    if (!ok) return;

    const warrantyStatusLabel =
      drawerItem.is_within_warranty === true
        ? "Dalam masa garansi"
        : drawerItem.is_within_warranty === false
        ? "Masa garansi habis"
        : "Status garansi belum tercatat";

    const checklistSummary = [
      `Unit lengkap: ${checklist.completeUnit ? "Ya" : "Tidak"}`,
      `Segel/nomor seri cocok: ${checklist.serialMatches ? "Ya" : "Tidak"}`,
      `Kerusakan sesuai keluhan: ${checklist.defectMatches ? "Ya" : "Tidak"}`,
      `Garansi: ${warrantyStatusLabel}`,
    ].join("; ");

    setSubmitting(true);
    try {
      const res = await api.post(`/returns/${drawerItem.id}/review`, {
        action,
        review_note: `[Checklist] ${checklistSummary}. Catatan teknisi: ${reviewNote.trim()}`,
      });
      toast.success(res.data?.message || "Verifikasi retur berhasil disimpan.");
      setDrawerItem(null);
      fetchQueue();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memproses verifikasi retur"));
    } finally {
      setSubmitting(false);
    }
  }

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(
      (it) =>
        !q ||
        it.return_number?.toLowerCase().includes(q) ||
        it.invoice_code?.toLowerCase().includes(q) ||
        it.customer_name?.toLowerCase().includes(q) ||
        it.product_name?.toLowerCase().includes(q)
    );
  }, [items, search]);

  const columns = [
    {
      key: "return_number",
      header: "RMA & Waktu (WIB)",
      render: (item) => (
        <div>
          <p className="font-mono font-bold text-accent-strong">{item.return_number}</p>
          <p className="text-xs text-ink-secondary tabular-nums">
            {formatDateTime(item.created_at)}
          </p>
        </div>
      ),
    },
    {
      key: "invoice_code",
      header: "Invoice & Pelanggan",
      render: (item) => (
        <div>
          <p className="font-mono font-bold text-ink">{item.invoice_code}</p>
          <p className="text-xs text-ink-secondary">{item.customer_name || "Pelanggan"}</p>
        </div>
      ),
    },
    {
      key: "product_name",
      header: "Produk & Alasan",
      render: (item) => (
        <div className="max-w-xs">
          <p className="font-semibold text-ink truncate">{item.product_name}</p>
          <p className="text-xs text-ink-secondary truncate">
            {item.reason_label || item.reason_code}
          </p>
        </div>
      ),
    },
    {
      key: "refund_amount",
      header: "Nilai",
      align: "right",
      render: (item) => (
        <span className="font-bold text-ink">{formatRupiah(item.refund_amount || 0)}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "center",
      render: (item) => {
        if (item.status === "requested") return <Badge tone="warning">Menunggu Review</Badge>;
        if (item.status === "approved") return <Badge tone="neutral">Disetujui Toko</Badge>;
        if (item.status === "received") return <Badge tone="info">Diterima Gudang</Badge>;
        if (item.status === "rejected") return <Badge tone="danger">Ditolak</Badge>;
        if (item.status === "refunded") return <Badge tone="success">Refund Selesai</Badge>;
        return <Badge tone="neutral">{item.status}</Badge>;
      },
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (item) => (
        <RowActions
          items={[
            {
              label: item.status === "requested" ? "Verifikasi Klaim" : "Detail Klaim",
              icon: item.status === "requested" ? ClipboardCheck : Eye,
              onClick: () => handleOpenVerification(item),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6 pb-6 text-ink font-sans">
      <PageHeader
        title="Verifikasi Retur & Garansi Toko"
        description="Tinjau pengajuan retur dan bukti fisik pelanggan sebelum diteruskan ke Gudang Pusat."
        action={
          <Button type="button" variant="secondary" size="sm" onClick={fetchQueue} disabled={loading}>
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            Muat Ulang
          </Button>
        }
      />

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
          <Search
            size={14}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari RMA, invoice, pelanggan..."
            aria-label="Cari verifikasi retur"
            className="ot-input w-full py-2 pl-9 pr-3 text-xs"
          />
        </div>
      </div>

      {error && !loading ? (
        <div className="rounded-md border border-status-danger/30 bg-status-danger-bg p-6 text-center space-y-3">
          <p className="text-xs font-semibold text-status-danger-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={fetchQueue}>
            Coba lagi
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          rows={filteredItems}
          loading={loading}
          pageSize={25}
          onRowClick={handleOpenVerification}
          emptyState={
            <EmptyState
              icon={CheckCircle2}
              title="Tidak ada antrean retur aktif"
              description="Semua pengajuan retur pada filter ini sudah diproses."
            />
          }
        />
      )}

      <Drawer
        isOpen={Boolean(drawerItem)}
        onClose={() => setDrawerItem(null)}
        title={`Verifikasi ${drawerItem?.return_number || ""}`}
        subtitle={drawerItem?.invoice_code}
        width="max-w-xl"
      >
        {drawerItem && (
          <div className="space-y-4 text-xs">
            <div className="rounded-sm bg-canvas p-4 space-y-1.5 border border-line tabular-nums">
              <p className="font-display text-base font-bold text-ink">{drawerItem.product_name}</p>
              <p className="text-ink-secondary">
                Pembeli: <strong className="text-ink">{drawerItem.customer_name}</strong>
              </p>
              <p>
                <strong>Alasan:</strong> {drawerItem.reason_label || drawerItem.reason_code}
              </p>
              <p>
                <strong>Keluhan:</strong> {drawerItem.description}
              </p>
              <p className="flex flex-wrap items-center gap-2 pt-1">
                <strong>Masa Garansi ({drawerItem.warranty_months || 12} bln):</strong>
                {drawerItem.is_within_warranty === true ? (
                  <Badge tone="success">
                    Aktif s/d {drawerItem.warranty_end ? formatDate(drawerItem.warranty_end) : "-"}
                  </Badge>
                ) : drawerItem.is_within_warranty === false ? (
                  <Badge tone="danger">
                    Berakhir ({drawerItem.warranty_end ? formatDate(drawerItem.warranty_end) : "-"})
                  </Badge>
                ) : (
                  <Badge tone="neutral">Belum tercatat</Badge>
                )}
              </p>
            </div>

            {drawerItem.es_session_code && (
              <div className="rounded-sm border border-line bg-surface-muted p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-ink">
                    <Stethoscope size={14} className="text-accent-strong" aria-hidden="true" />
                    Ringkasan Troubleshooter (ES)
                  </span>
                  <span className="font-mono font-bold text-accent-strong">
                    {drawerItem.es_session_code}
                  </span>
                </div>
                {tsLoading ? (
                  <p className="text-ink-muted">Memuat ringkasan diagnosis...</p>
                ) : tsSummary?.diagnoses?.length > 0 ? (
                  <ul className="space-y-1">
                    {tsSummary.diagnoses.slice(0, 3).map((d) => (
                      <li key={d.code} className="flex items-center justify-between gap-2 text-ink">
                        <span>{d.title}</span>
                        <span className="font-mono font-bold text-accent-strong">CF {d.cf_pct}%</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-ink-secondary">Sesi belum menghasilkan diagnosis pasti.</p>
                )}
              </div>
            )}

            {drawerItem.status === "requested" ? (
              <div className="space-y-4">
                <fieldset className="rounded-sm border border-line bg-surface p-3.5 space-y-2.5">
                  <legend className="px-1 text-xs font-bold text-ink">Checklist Pemeriksaan Fisik</legend>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checklist.completeUnit}
                      onChange={(e) => setChecklist((c) => ({ ...c, completeUnit: e.target.checked }))}
                      className="h-4 w-4 accent-accent"
                    />
                    <span>Unit utama dan kelengkapan boks lengkap</span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checklist.serialMatches}
                      onChange={(e) => setChecklist((c) => ({ ...c, serialMatches: e.target.checked }))}
                      className="h-4 w-4 accent-accent"
                    />
                    <span>Segel utuh dan nomor seri cocok dengan invoice</span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checklist.defectMatches}
                      onChange={(e) => setChecklist((c) => ({ ...c, defectMatches: e.target.checked }))}
                      className="h-4 w-4 accent-accent"
                    />
                    <span>Kerusakan sesuai keluhan pelanggan</span>
                  </label>
                </fieldset>

                <div>
                  <label htmlFor="store-return-note" className="block font-bold text-ink mb-1.5">
                    Catatan Teknisi *
                  </label>
                  <textarea
                    id="store-return-note"
                    rows={3}
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    placeholder="Hasil pemeriksaan fisik unit & alasan keputusan..."
                    className="ot-input w-full p-3 text-xs"
                  />
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-line">
                  <Button type="button" variant="secondary" size="sm" onClick={() => setDrawerItem(null)}>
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
              <div className="rounded-sm border border-line bg-surface-muted p-4 space-y-1">
                <p className="font-bold text-ink">Catatan Review</p>
                <p className="text-ink-secondary whitespace-pre-wrap">
                  {drawerItem.review_note || "-"}
                </p>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}

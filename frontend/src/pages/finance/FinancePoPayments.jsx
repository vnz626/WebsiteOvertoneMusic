import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Eye, Printer, RefreshCw, Search, Wallet } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import { formatDateTime, formatRupiah } from "../../utils/format";
import { getPoStatusMeta } from "../../utils/poStatus";
import { printPurchaseOrder } from "../../utils/printPurchaseOrder";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import Modal from "../../components/ui/Modal";
import PageHeader from "../../components/ui/PageHeader";
import RowActions from "../../components/ui/RowActions";

export default function FinancePoPayments() {
  const [pos, setPos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("approved");

  const [drawerPo, setDrawerPo] = useState(null);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [selectedPo, setSelectedPo] = useState(null);
  const [payProof, setPayProof] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function loadPos() {
    setLoading(true);
    api
      .get("/finance/pos")
      .then((res) => {
        setPos(res.data?.data || []);
      })
      .catch((err) => {
        console.error(err);
        setPos([]);
        toast.error("Gagal memuat daftar pembayaran PO");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadPos();
  }, []);

  function handleOpenPay(po) {
    setSelectedPo(po);
    setPayProof(`BCA-TRF-${new Date().getTime().toString().slice(-6)}`);
    setPayNotes("Pelunasan tagihan supplier via Bank Transfer");
    setPayModalOpen(true);
  }

  function handleConfirmPayPo(e) {
    e.preventDefault();
    if (!selectedPo) return;
    setSubmitting(true);
    api
      .post(`/finance/pos/${selectedPo.id}/pay`, {
        payment_proof: payProof,
        notes: payNotes,
      })
      .then(() => {
        toast.success(`Pembayaran PO ${selectedPo.po_number} dicatat`);
        setPayModalOpen(false);
        setDrawerPo(null);
        loadPos();
      })
      .catch((err) =>
        toast.error(err.response?.data?.message || "Gagal memproses pembayaran PO")
      )
      .finally(() => setSubmitting(false));
  }

  const filteredPos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pos.filter((po) => {
      const matchStatus =
        filterStatus === "all" ||
        (filterStatus === "approved" && po.status === "approved") ||
        (filterStatus === "paid" && (po.status === "paid" || po.status === "received"));
      const matchSearch =
        !q ||
        (po.po_number || "").toLowerCase().includes(q) ||
        (po.supplier?.name || "").toLowerCase().includes(q) ||
        (po.product?.name || "").toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [pos, filterStatus, search]);

  const columns = [
    {
      key: "po_number",
      label: "No. PO",
      render: (po) => <span className="font-mono font-semibold text-ink">{po.po_number}</span>,
    },
    {
      key: "supplier",
      label: "Supplier",
      render: (po) => (
        <div>
          <p className="font-semibold text-ink">{po.supplier?.name || "-"}</p>
          <p className="text-xs text-ink-muted">{po.product?.name || "-"}</p>
        </div>
      ),
    },
    {
      key: "created_at",
      label: "Waktu (WIB)",
      render: (po) => <span className="text-ink-secondary">{formatDateTime(po.created_at)}</span>,
    },
    {
      key: "quantity",
      label: "Qty",
      align: "right",
      render: (po) => <span className="font-mono">{po.quantity} unit</span>,
    },
    {
      key: "total_cost",
      label: "Total",
      align: "right",
      render: (po) => (
        <span className="font-mono font-semibold text-ink">{formatRupiah(po.total_cost)}</span>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (po) => {
        const meta = getPoStatusMeta(po.status);
        return <Badge tone={meta.tone}>{meta.label}</Badge>;
      },
    },
    {
      key: "actions",
      label: "",
      align: "right",
      render: (po) => (
        <RowActions
          items={[
            {
              label: "Catat pembayaran",
              icon: Wallet,
              hidden: po.status !== "approved",
              onClick: () => handleOpenPay(po),
            },
            {
              label: "Lihat detail",
              icon: Eye,
              onClick: () => setDrawerPo(po),
            },
            {
              label: "Cetak PDF PO",
              icon: Printer,
              onClick: () => printPurchaseOrder(po),
            },
          ]}
        />
      ),
    },
  ];

  const drawerMeta = drawerPo ? getPoStatusMeta(drawerPo.status) : null;

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Pembayaran PO"
        description="Catat pelunasan tagihan Purchase Order yang telah disetujui manajer."
        secondaryActions={
          <Button variant="secondary" onClick={loadPos}>
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            <span>Segarkan</span>
          </Button>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter status pembayaran PO">
          {[
            { id: "approved", label: "Perlu Dibayar" },
            { id: "paid", label: "Sudah Dibayar" },
            { id: "all", label: "Semua" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filterStatus === tab.id}
              onClick={() => setFilterStatus(tab.id)}
              className={`rounded-sm border px-3 py-1.5 text-xs font-semibold transition-colors ${
                filterStatus === tab.id
                  ? "border-ink bg-ink text-surface"
                  : "border-line bg-surface text-ink-secondary hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari no. PO, supplier, atau produk..."
            aria-label="Cari PO"
            className="ot-input pl-9 text-xs"
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={filteredPos}
        loading={loading}
        pageSize={25}
        onRowClick={setDrawerPo}
      />

      {/* Drawer Detail PO */}
      <Drawer
        isOpen={Boolean(drawerPo)}
        onClose={() => setDrawerPo(null)}
        title={drawerPo?.po_number || "Detail PO"}
        subtitle={drawerPo?.supplier?.name || ""}
        footer={
          drawerPo && (
            <div className="flex items-center justify-between gap-2">
              <Button variant="secondary" onClick={() => printPurchaseOrder(drawerPo)}>
                <Printer size={14} aria-hidden="true" />
                <span>Cetak PDF PO</span>
              </Button>
              {drawerPo.status === "approved" && (
                <Button variant="primary" onClick={() => handleOpenPay(drawerPo)}>
                  <Wallet size={14} aria-hidden="true" />
                  <span>Bayar Tagihan</span>
                </Button>
              )}
            </div>
          )
        }
      >
        {drawerPo && drawerMeta && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-md border border-line bg-surface-muted p-4 tabular-nums">
              <div>
                <span className="text-ink-muted block">Status</span>
                <div className="mt-1">
                  <Badge tone={drawerMeta.tone}>{drawerMeta.label}</Badge>
                </div>
              </div>
              <div>
                <span className="text-ink-muted block">Total Tagihan</span>
                <span className="mt-1 block font-mono text-base font-bold text-ink">
                  {formatRupiah(drawerPo.total_cost)}
                </span>
              </div>
              <div>
                <span className="text-ink-muted block">Produk</span>
                <span className="mt-1 block font-medium text-ink">
                  {drawerPo.product?.name || "-"}
                </span>
              </div>
              <div>
                <span className="text-ink-muted block">Jumlah</span>
                <span className="mt-1 block font-mono text-ink">{drawerPo.quantity} unit</span>
              </div>
            </div>

            {drawerPo.payment_proof && (
              <div className="rounded-sm border border-line bg-surface p-3">
                <span className="text-ink-muted block">Referensi Pembayaran</span>
                <span className="font-mono font-bold text-ink">{drawerPo.payment_proof}</span>
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Modal Bayar PO */}
      <Modal
        open={payModalOpen && Boolean(selectedPo)}
        onClose={() => setPayModalOpen(false)}
        title="Pelunasan Tagihan PO"
        size="md"
      >
        {selectedPo && (
          <form onSubmit={handleConfirmPayPo} className="space-y-4 text-xs">
            <p className="text-ink-secondary">
              PO: <span className="font-mono font-bold text-ink">{selectedPo.po_number}</span> ·{" "}
              {selectedPo.supplier?.name}
            </p>

            <div className="rounded-sm border border-line bg-surface-muted p-3.5 tabular-nums">
              <span className="block text-ink-secondary">Jumlah Tagihan</span>
              <p className="mt-0.5 font-display text-xl font-bold text-ink">
                {formatRupiah(selectedPo.total_cost)}
              </p>
              <p className="mt-1 text-ink-muted">
                {selectedPo.quantity} unit {selectedPo.product?.name}
              </p>
            </div>

            <div>
              <label className="mb-1 block font-bold text-ink">Referensi Bukti Transfer</label>
              <input
                type="text"
                required
                value={payProof}
                onChange={(e) => setPayProof(e.target.value)}
                className="ot-input font-mono text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block font-bold text-ink">Catatan</label>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                className="ot-input text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setPayModalOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" variant="primary" loading={submitting}>
                <CheckCircle2 size={14} aria-hidden="true" />
                <span>Konfirmasi Pembayaran</span>
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

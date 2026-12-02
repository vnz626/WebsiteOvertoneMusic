import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Eye, RefreshCw, Search } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import { formatDateTime, formatRupiah } from "../../utils/format";
import { getOrderStatusMeta } from "../../utils/orderStatus";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import EmptyState from "../../components/ui/EmptyState";
import PageHeader from "../../components/ui/PageHeader";
import RowActions from "../../components/ui/RowActions";
import { useConfirm } from "../../components/ui/ConfirmDialog";

export default function FinanceRefunds() {
  const confirm = useConfirm();
  const [refunds, setRefunds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");

  const [drawerOrder, setDrawerOrder] = useState(null);
  const [refundReason, setRefundReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function loadRefunds() {
    setLoading(true);
    setError(null);
    api
      .get("/finance/refunds")
      .then((res) => {
        setRefunds(res.data?.data || []);
      })
      .catch(() => {
        setError("Gagal memuat daftar pencairan dana retur.");
        setRefunds([]);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadRefunds();
  }, []);

  function openDetail(ord) {
    setDrawerOrder(ord);
    setRefundReason("Pengembalian dana klaim retur disetujui Finance");
  }

  async function handleConfirmRefund(ord) {
    if (!ord) return;
    const ok = await confirm({
      title: "Cairkan Dana Refund?",
      message: `Dana sebesar ${formatRupiah(ord.total_price)} untuk invoice ${ord.invoice_code} akan dicairkan dan status pesanan ditutup.`,
      confirmText: "Cairkan Dana",
      isDanger: true,
    });
    if (!ok) return;

    setSubmitting(true);
    try {
      const res = await api.post(`/finance/orders/${ord.id}/refund`, {
        reason: refundReason || "Pengembalian dana klaim retur disetujui Finance",
      });
      toast.success(res.data?.message || "Refund berhasil dicairkan.");
      setDrawerOrder(null);
      loadRefunds();
    } catch (err) {
      toast.error(err.response?.data?.message || "Gagal memproses refund");
    } finally {
      setSubmitting(false);
    }
  }

  const filteredRefunds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return refunds.filter((ord) => {
      const retStatus = ord.return_request?.status;
      const isRefunded = retStatus === "refunded" || ord.payment_status === "refunded";
      const matchStatus =
        filterStatus === "all" ||
        (filterStatus === "pending" && retStatus === "received" && !isRefunded) ||
        (filterStatus === "refunded" && isRefunded);
      const matchSearch =
        !q ||
        ord.invoice_code?.toLowerCase().includes(q) ||
        ord.return_request?.return_number?.toLowerCase().includes(q) ||
        ord.buyer_name?.toLowerCase().includes(q) ||
        ord.product_name?.toLowerCase().includes(q) ||
        ord.event?.name?.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [refunds, filterStatus, search]);

  const pendingCount = refunds.filter(
    (r) => r.return_request?.status === "received" && r.payment_status !== "refunded"
  ).length;
  const totalRefundAmount = refunds
    .filter((r) => r.return_request?.status === "refunded" || r.payment_status === "refunded")
    .reduce((acc, c) => acc + Number(c.return_request?.refund_amount || c.total_price || 0), 0);

  const columns = [
    {
      key: "invoice_code",
      header: "Invoice & RMA",
      render: (ord) => (
        <div>
          <p className="font-mono font-bold text-ink">{ord.invoice_code}</p>
          {ord.return_request?.return_number && (
            <p className="text-xs font-mono text-ink-secondary">
              {ord.return_request.return_number}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "buyer",
      header: "Pelanggan",
      render: (ord) => (
        <div>
          <p className="font-semibold text-ink">{ord.buyer_name}</p>
          <p className="text-xs text-ink-secondary">{ord.buyer_phone || "-"}</p>
        </div>
      ),
    },
    {
      key: "product",
      header: "Produk",
      render: (ord) => (
        <div>
          <p className="font-semibold text-ink">{ord.product_name || ord.event?.name || "-"}</p>
          <p className="text-xs text-ink-secondary">
            {ord.variant_name || ord.ticket_tier?.tier_name || "Standar"} ({ord.quantity} unit)
          </p>
        </div>
      ),
    },
    {
      key: "updated_at",
      header: "Waktu (WIB)",
      render: (ord) => (
        <span className="text-ink-secondary tabular-nums">
          {formatDateTime(ord.return_request?.updated_at || ord.created_at)}
        </span>
      ),
    },
    {
      key: "total_price",
      header: "Nilai Refund",
      align: "right",
      render: (ord) => (
        <span className="font-bold text-ink">{formatRupiah(ord.total_price)}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "center",
      render: (ord) => {
        const retStatus = ord.return_request?.status;
        if (retStatus === "refunded" || ord.payment_status === "refunded") {
          return <Badge tone="danger">Refunded</Badge>;
        }
        if (retStatus === "received") {
          return <Badge tone="warning">Siap Refund</Badge>;
        }
        return <Badge tone={getOrderStatusMeta(ord).tone}>{getOrderStatusMeta(ord).label}</Badge>;
      },
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (ord) => {
        const ready =
          ord.return_request?.status === "received" && ord.payment_status !== "refunded";
        return (
          <RowActions
            items={[
              {
                label: "Lihat Detail Klaim",
                icon: Eye,
                onClick: () => openDetail(ord),
              },
              {
                label: "Cairkan Refund",
                icon: CheckCircle2,
                hidden: !ready,
                danger: true,
                onClick: () => openDetail(ord),
              },
            ]}
          />
        );
      },
    },
  ];

  return (
    <div className="space-y-6 pb-6">
      <PageHeader
        title="Pencairan Dana Retur (Refund)"
        description="Proses pengembalian dana untuk klaim retur yang unit fisiknya telah diterima gudang."
        action={
          <Button variant="secondary" size="sm" onClick={loadRefunds} disabled={loading}>
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            Muat Ulang
          </Button>
        }
      />

      {/* Ringkasan */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 tabular-nums">
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-status-warning">
            <AlertCircle size={13} aria-hidden="true" />
            Menunggu Pencairan
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-status-warning">
            {pendingCount} <span className="text-xs font-normal text-ink-secondary">klaim</span>
          </p>
        </div>

        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-status-danger">
            Total Dana Dicairkan
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-status-danger">
            {formatRupiah(totalRefundAmount)}
          </p>
        </div>

        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            Total Faktur Retur
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-ink">
            {refunds.length} <span className="text-xs font-normal text-ink-secondary">faktur</span>
          </p>
        </div>
      </div>

      {/* Filter & Pencarian */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-sm">
          <Search
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            placeholder="Cari invoice, RMA, pelanggan, atau produk..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Cari pencairan retur"
            className="w-full rounded-sm border border-line bg-surface py-2 pl-9 pr-4 text-xs text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "all", label: `Semua (${refunds.length})` },
            { id: "pending", label: `Siap Refund (${pendingCount})` },
            { id: "refunded", label: "Sudah Di-refund" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterStatus(tab.id)}
              className={`rounded-sm px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                filterStatus === tab.id
                  ? "bg-ink text-canvas"
                  : "border border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && !loading ? (
        <div className="rounded-md border border-status-danger/30 bg-status-danger-bg p-6 text-center space-y-3">
          <p className="text-xs font-semibold text-status-danger-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={loadRefunds}>
            Coba lagi
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          rows={filteredRefunds}
          loading={loading}
          pageSize={25}
          onRowClick={openDetail}
          emptyState={
            <EmptyState
              title="Tidak ada pengajuan refund"
              description="Klaim retur yang telah diterima gudang akan muncul di sini."
            />
          }
        />
      )}

      {/* Drawer Detail & Pencairan */}
      <Drawer
        isOpen={Boolean(drawerOrder)}
        onClose={() => setDrawerOrder(null)}
        title={`Detail Klaim ${drawerOrder?.return_request?.return_number || drawerOrder?.invoice_code || ""}`}
        subtitle={drawerOrder?.buyer_name}
        footer={
          drawerOrder?.return_request?.status === "received" &&
          drawerOrder?.payment_status !== "refunded" ? (
            <div className="flex items-center justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setDrawerOrder(null)}>
                Tutup
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={submitting}
                onClick={() => handleConfirmRefund(drawerOrder)}
              >
                Cairkan Refund ({formatRupiah(drawerOrder.total_price)})
              </Button>
            </div>
          ) : null
        }
      >
        {drawerOrder && (
          <div className="space-y-4 text-xs">
            <div className="rounded-sm border border-line bg-surface-muted p-4 space-y-2 tabular-nums">
              <div className="flex justify-between">
                <span className="text-ink-secondary">Invoice</span>
                <span className="font-mono font-bold text-ink">{drawerOrder.invoice_code}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Pelanggan</span>
                <span className="font-semibold text-ink">{drawerOrder.buyer_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Produk</span>
                <span className="font-semibold text-ink">
                  {drawerOrder.product_name || drawerOrder.event?.name} &times; {drawerOrder.quantity}
                </span>
              </div>
              <div className="flex justify-between border-t border-line pt-2">
                <span className="font-bold text-ink">Nominal Pengembalian</span>
                <span className="font-display text-base font-bold text-status-danger">
                  {formatRupiah(drawerOrder.total_price)}
                </span>
              </div>
            </div>

            {drawerOrder.return_request && (
              <div className="rounded-sm border border-line p-4 space-y-2">
                <p className="font-bold text-ink">Catatan Klaim Retur</p>
                <p className="text-ink-secondary">
                  Alasan: <span className="font-semibold text-ink">{drawerOrder.return_request.reason_code}</span>
                </p>
                <p className="text-ink-secondary leading-relaxed">
                  {drawerOrder.return_request.description}
                </p>
                {drawerOrder.return_request.received_at && (
                  <p className="text-ink-muted">
                    Diterima gudang: {formatDateTime(drawerOrder.return_request.received_at)}
                  </p>
                )}
              </div>
            )}

            {drawerOrder.return_request?.status === "received" &&
              drawerOrder.payment_status !== "refunded" && (
                <div>
                  <label htmlFor="refund-reason-drawer" className="mb-1.5 block font-bold text-ink">
                    Catatan Pencairan Finance
                  </label>
                  <textarea
                    id="refund-reason-drawer"
                    rows={3}
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    className="ot-input text-xs"
                  />
                </div>
              )}
          </div>
        )}
      </Drawer>
    </div>
  );
}

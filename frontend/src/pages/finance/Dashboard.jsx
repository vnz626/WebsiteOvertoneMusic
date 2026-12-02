import { useEffect, useState } from "react";
import { RefreshCw, TrendingUp } from "lucide-react";
import api from "../../api";
import ActionCardsStrip from "../../components/ui/ActionCardsStrip";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import PageHeader from "../../components/ui/PageHeader";
import { formatPercent, formatRupiah } from "../../utils/format";

export default function FinanceDashboard() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState({});
  const [pnl, setPnl] = useState({ summary: {}, breakdown: [] });

  function loadFinanceData() {
    setLoading(true);
    setError(null);
    Promise.all([
      api.get("/finance/stats"),
      api.get("/finance/pnl"),
    ])
      .then(([statsRes, pnlRes]) => {
        setStats(statsRes.data?.data || {});
        setPnl(pnlRes.data || { summary: {}, breakdown: [] });
      })
      .catch(() => setError("Gagal memuat ringkasan keuangan."))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadFinanceData();
  }, []);

  const columns = [
    {
      key: "product_name",
      header: "Produk",
      render: (item) => <span className="font-bold text-ink">{item.product_name}</span>,
    },
    {
      key: "category",
      header: "Kategori",
      render: (item) => <span className="text-ink-secondary">{item.category || "-"}</span>,
    },
    {
      key: "units_sold",
      header: "Terjual",
      align: "right",
      render: (item) => <span className="font-semibold text-ink">{item.units_sold || 0} unit</span>,
    },
    {
      key: "revenue",
      header: "Omset",
      align: "right",
      render: (item) => <span className="font-bold text-ink">{formatRupiah(item.revenue)}</span>,
    },
    {
      key: "cogs",
      header: "HPP",
      align: "right",
      render: (item) => <span className="text-ink-secondary">{formatRupiah(item.cogs)}</span>,
    },
    {
      key: "gross_profit",
      header: "Laba Kotor",
      align: "right",
      render: (item) => (
        <span className="font-bold text-status-success">{formatRupiah(item.gross_profit)}</span>
      ),
    },
    {
      key: "margin",
      header: "Margin",
      align: "right",
      render: (item) => (
        <span className="font-bold text-status-success">
          {formatPercent(item.revenue > 0 ? (item.gross_profit / item.revenue) * 100 : 0)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6 pb-6">
      <PageHeader
        title="Laporan Keuangan & Laba Rugi"
        description="Ikhtisar omset, harga pokok penjualan, dan antrean tindakan keuangan."
        action={
          <Button variant="secondary" size="sm" onClick={loadFinanceData} disabled={loading}>
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            Muat Ulang
          </Button>
        }
      />

      <ActionCardsStrip
        loading={loading}
        items={[
          { label: "PO menunggu bayar", count: stats.pending_po_payments ?? 0, to: "/finance/po" },
          { label: "Refund menunggu", count: stats.pending_refunds ?? 0, to: "/finance/refunds" },
        ]}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            Total Omset
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-ink">
            {formatRupiah(pnl.summary?.total_revenue || 0)}
          </p>
        </div>
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            Total HPP (COGS)
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-ink-secondary">
            {formatRupiah(pnl.summary?.total_cogs || 0)}
          </p>
        </div>
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-status-success">
            <TrendingUp size={13} aria-hidden="true" />
            Laba Kotor
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-status-success">
            {formatRupiah(pnl.summary?.gross_profit || 0)}
          </p>
          <span className="text-xs font-bold text-status-success">
            Margin: {formatPercent(pnl.summary?.gross_margin_pct || 0)}
          </span>
        </div>
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            Total Unit Terjual
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-ink">
            {Number(stats.items_sold || 0)} unit
          </p>
        </div>
      </div>

      {error && !loading ? (
        <div className="rounded-md border border-status-danger/30 bg-status-danger-bg p-6 text-center space-y-3">
          <p className="text-xs font-semibold text-status-danger-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={loadFinanceData}>
            Coba lagi
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          rows={pnl.breakdown || []}
          rowKey={(item, idx) => `${item.product_name}-${idx}`}
          loading={loading}
          pageSize={25}
        />
      )}
    </div>
  );
}

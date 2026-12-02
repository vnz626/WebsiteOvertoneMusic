import { useEffect, useState } from "react";
import { Printer, RefreshCw, TrendingUp } from "lucide-react";
import api from "../../api";
import {
  formatDateTime,
  formatPercent,
  formatRupiah,
} from "../../utils/format";
import ActionCardsStrip from "../../components/ui/ActionCardsStrip";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import PageHeader from "../../components/ui/PageHeader";

export default function FinanceReports() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pnl, setPnl] = useState({ summary: {}, breakdown: [] });
  const [stats, setStats] = useState({});

  function loadPnlData() {
    setLoading(true);
    setError(null);
    Promise.all([
      api.get("/finance/pnl"),
      api.get("/finance/stats").catch(() => ({ data: { data: {} } })),
    ])
      .then(([pnlRes, statsRes]) => {
        setPnl(pnlRes.data || { summary: {}, breakdown: [] });
        setStats(statsRes.data?.data || {});
      })
      .catch(() => {
        setError("Gagal memuat laporan laba rugi.");
        setPnl({ summary: {}, breakdown: [] });
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadPnlData();
  }, []);

  const breakdownList = pnl.breakdown || [];
  const totalRev = pnl.summary?.total_revenue || 0;
  const totalCogs = pnl.summary?.total_cogs || 0;
  const grossProfit = pnl.summary?.gross_profit ?? totalRev - totalCogs;
  const marginPct = totalRev > 0 ? (grossProfit / totalRev) * 100 : 0;

  const actionItems = [
    {
      label: "PO menunggu bayar",
      count: stats.pending_po_payments ?? 0,
      to: "/finance/po",
    },
    {
      label: "Refund menunggu",
      count: stats.pending_refunds ?? 0,
      to: "/finance/refunds",
    },
  ];

  const columns = [
    {
      key: "product_name",
      header: "Nama Produk",
      render: (item) => <span className="font-bold text-ink">{item.product_name}</span>,
    },
    {
      key: "category",
      header: "Kategori",
      render: (item) => <span className="text-ink-secondary">{item.category || "-"}</span>,
    },
    {
      key: "units_sold",
      header: "Unit Terjual",
      align: "right",
      render: (item) => (
        <span className="font-semibold text-ink">{Number(item.units_sold || 0)} unit</span>
      ),
    },
    {
      key: "revenue",
      header: "Omset Penjualan",
      align: "right",
      render: (item) => <span className="font-bold text-ink">{formatRupiah(item.revenue)}</span>,
    },
    {
      key: "cogs",
      header: "HPP (COGS)",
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
      render: (item) => {
        const pct = item.revenue > 0 ? (item.gross_profit / item.revenue) * 100 : 0;
        return <span className="font-bold text-status-success">{formatPercent(pct)}</span>;
      },
    },
  ];

  return (
    <div className="space-y-6 pb-6 print:p-0">
      <div className="print:hidden space-y-6">
        <PageHeader
          title="Laporan Laba Rugi (P&L)"
          description="Ringkasan omset penjualan, HPP pengadaan, dan laba kotor perusahaan."
          secondaryActions={
            <Button variant="secondary" size="sm" onClick={loadPnlData} disabled={loading}>
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden="true" />
              Muat Ulang
            </Button>
          }
          action={
            <Button variant="primary" size="sm" onClick={() => window.print()}>
              <Printer size={14} aria-hidden="true" />
              Cetak Laporan PDF
            </Button>
          }
        />

        <ActionCardsStrip items={actionItems} loading={loading} />
      </div>

      {/* Header Cetak Formal */}
      <div className="mb-6 hidden items-center justify-between border-b-2 border-ink pb-4 print:flex">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-ink">
            Focalpoint.pro
          </h2>
          <p className="mt-0.5 text-xs font-bold uppercase tracking-wider text-ink-secondary">
            Laporan Laba Rugi Komprehensif
          </p>
        </div>
        <div className="text-right text-xs tabular-nums">
          <p className="font-bold text-ink">Dicetak: {formatDateTime(new Date())}</p>
          <Badge tone="success" className="mt-1">
            Finance Controller
          </Badge>
        </div>
      </div>

      {/* KPI Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            Total Omset Penjualan
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-ink">
            {formatRupiah(totalRev)}
          </p>
          <span className="text-xs text-ink-secondary">Pendapatan bersih barang</span>
        </div>

        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            Total HPP (COGS)
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-ink-secondary">
            {formatRupiah(totalCogs)}
          </p>
          <span className="text-xs text-ink-muted">Biaya modal pengadaan</span>
        </div>

        <div className="rounded-md border border-line bg-surface p-4">
          <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-status-success">
            <TrendingUp size={13} aria-hidden="true" />
            Laba Kotor
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-status-success">
            {formatRupiah(grossProfit)}
          </p>
          <span className="text-xs font-bold text-status-success">
            Margin: {formatPercent(marginPct)}
          </span>
        </div>

        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            Unit Terjual
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-ink">
            {breakdownList.reduce((acc, c) => acc + (c.units_sold || 0), 0)}{" "}
            <span className="text-xs font-normal text-ink-secondary">unit</span>
          </p>
          <span className="text-xs text-ink-secondary">{breakdownList.length} produk tercatat</span>
        </div>
      </div>

      {/* State Error */}
      {error && !loading ? (
        <div className="rounded-md border border-status-danger/30 bg-status-danger-bg p-6 text-center space-y-3">
          <p className="text-xs font-semibold text-status-danger-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={loadPnlData}>
            Coba lagi
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          rows={breakdownList}
          rowKey={(item, idx) => `${item.product_name}-${idx}`}
          loading={loading}
          pageSize={25}
          emptyState={
            <EmptyState
              title="Belum ada transaksi tercatat"
              description="Data laba rugi per produk akan muncul setelah pesanan dibayar."
            />
          }
        />
      )}

      {/* Tanda Tangan Cetak */}
      <div className="mt-12 hidden grid-cols-2 gap-12 border-t border-line-strong pt-8 text-xs text-ink print:grid">
        <div className="text-center">
          <p className="mb-14 text-ink-muted">Disusun oleh,</p>
          <p className="font-bold uppercase text-ink">Finance Controller</p>
        </div>
        <div className="text-center">
          <p className="mb-14 text-ink-muted">Disetujui oleh,</p>
          <p className="font-bold uppercase text-ink">General Manager</p>
        </div>
      </div>
    </div>
  );
}

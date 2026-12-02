/**
 * Laporan produk MIS: terlaris, omset per kategori & merek, dan produk lambat laku.
 */
import { Link, useNavigate } from "react-router-dom";
import { Download } from "lucide-react";
import { formatRupiah } from "../../../utils/format";
import { downloadCsv } from "../../../utils/csv";
import Button from "../../../components/ui/Button";
import DataTable from "../../../components/ui/DataTable";
import EmptyState from "../../../components/ui/EmptyState";

const SALES_CSV = [
  { key: "product_name", label: "Produk" },
  { key: "brand_name", label: "Merek" },
  { key: "category", label: "Kategori" },
  { key: "units_sold", label: "Unit terjual" },
  { key: "gross_revenue", label: "Omset (Rp)" },
  { key: "cogs", label: "HPP (Rp)" },
  { key: "net_profit", label: "Laba kotor (Rp)" },
  { key: "margin_pct", label: "Margin (%)" },
  { key: "current_stock", label: "Stok saat ini" },
];

const SLOW_CSV = [
  { key: "product_name", label: "Produk" },
  { key: "brand_name", label: "Merek" },
  { key: "category", label: "Kategori" },
  { key: "units_sold", label: "Unit terjual" },
  { key: "current_stock", label: "Stok saat ini" },
  { key: "stock_value", label: "Nilai stok HPP (Rp)" },
];

function ProductName({ product }) {
  return (
    <div className="min-w-[200px]">
      <Link
        to={`/admin/mis/products/${product.product_id}`}
        onClick={(e) => e.stopPropagation()}
        className="font-semibold text-ink hover:underline"
      >
        {product.product_name}
      </Link>
      <p className="text-ink-muted">
        {product.brand_name} · {product.category}
      </p>
    </div>
  );
}

function ShareList({ title, items, nameKey, loading }) {
  const shown = items.slice(0, 6);
  const rest = items.slice(6);
  if (rest.length) {
    shown.push({
      [nameKey]: `Lainnya (${rest.length})`,
      revenue: rest.reduce((sum, x) => sum + x.revenue, 0),
      units_sold: rest.reduce((sum, x) => sum + x.units_sold, 0),
      percentage: Number(rest.reduce((sum, x) => sum + x.percentage, 0).toFixed(1)),
    });
  }

  return (
    <section className="rounded-md border border-line bg-surface p-5 tabular-nums">
      <h2 className="mb-4 border-b border-line pb-3 font-display text-sm font-bold text-ink">{title}</h2>
      {loading ? (
        <div className="h-40 skeleton rounded-sm" />
      ) : shown.length === 0 ? (
        <p className="text-xs text-ink-muted">Belum ada penjualan pada periode ini.</p>
      ) : (
        <ul className="space-y-3.5">
          {shown.map((item) => (
            <li key={item[nameKey]} className="space-y-1.5 text-xs">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-semibold text-ink">{item[nameKey]}</span>
                <span className="font-mono text-ink">
                  {formatRupiah(item.revenue)} · {item.percentage}% · {item.units_sold} unit
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-xs border border-line bg-surface-muted">
                <div className="h-full bg-accent" style={{ width: `${Math.min(item.percentage, 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function MisProductReports({ summary, loading, periodText, fileSuffix }) {
  const navigate = useNavigate();
  const topProducts = summary?.top_products || [];
  const productSales = summary?.product_sales || [];
  const slowProducts = summary?.slow_products || [];
  const openProduct = (p) => navigate(`/admin/mis/products/${p.product_id}`);

  const topColumns = [
    { key: "product_name", label: "Produk", render: (p) => <ProductName product={p} /> },
    { key: "units_sold", label: "Unit", align: "right" },
    {
      key: "gross_revenue",
      label: "Omset",
      align: "right",
      render: (p) => <span className="font-mono font-semibold text-ink">{formatRupiah(p.gross_revenue)}</span>,
    },
    {
      key: "net_profit",
      label: "Laba Kotor",
      align: "right",
      render: (p) => (
        <span className="font-mono">
          {formatRupiah(p.net_profit)} ({p.margin_pct}%)
        </span>
      ),
    },
    { key: "current_stock", label: "Stok", align: "right" },
  ];

  const slowColumns = [
    { key: "product_name", label: "Produk", render: (p) => <ProductName product={p} /> },
    { key: "units_sold", label: "Unit Terjual", align: "right" },
    { key: "current_stock", label: "Stok", align: "right" },
    {
      key: "stock_value",
      label: "Nilai Stok (HPP)",
      align: "right",
      render: (p) => <span className="font-mono font-semibold text-ink">{formatRupiah(p.stock_value)}</span>,
    },
  ];

  return (
    <>
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-ink">10 Produk Teratas berdasarkan Omset</h2>
            <p className="text-xs text-ink-secondary">{periodText}. Klik baris untuk melihat analitik produk.</p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={loading || productSales.length === 0}
            onClick={() => downloadCsv(`mis-penjualan-produk-${fileSuffix}.csv`, SALES_CSV, productSales)}
          >
            <Download size={14} aria-hidden="true" />
            <span>CSV semua produk terjual</span>
          </Button>
        </div>
        <DataTable
          columns={topColumns}
          rows={topProducts}
          rowKey={(p) => p.product_id}
          loading={loading}
          pageSize={10}
          onRowClick={openProduct}
          emptyState={<EmptyState title="Belum ada penjualan" description="Tidak ada pesanan lunas pada periode ini." />}
        />
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ShareList
          title="Omset per Kategori"
          items={summary?.category_distribution || []}
          nameKey="category_name"
          loading={loading}
        />
        <ShareList title="Omset per Merek" items={summary?.brand_distribution || []} nameKey="brand_name" loading={loading} />
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-ink">Produk Lambat Laku</h2>
            <p className="text-xs text-ink-secondary">
              {periodText}. Produk berstok dengan penjualan paling sedikit, lalu nilai stok terbesar. Bahan pertimbangan
              diskon atau penundaan restock.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={loading || slowProducts.length === 0}
            onClick={() => downloadCsv(`mis-produk-lambat-laku-${fileSuffix}.csv`, SLOW_CSV, slowProducts)}
          >
            <Download size={14} aria-hidden="true" />
            <span>Ekspor CSV</span>
          </Button>
        </div>
        <DataTable
          columns={slowColumns}
          rows={slowProducts}
          rowKey={(p) => p.product_id}
          loading={loading}
          pageSize={10}
          onRowClick={openProduct}
        />
      </section>
    </>
  );
}

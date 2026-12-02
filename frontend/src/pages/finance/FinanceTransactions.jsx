import { useEffect, useState } from "react";
import { Eye, FileDown, RefreshCw, Search, Store, Truck } from "lucide-react";
import api from "../../api";
import {
  fileUrl,
  formatDateTime,
  formatRupiah,
} from "../../utils/format";
import {
  getFulfillmentLabel,
  getOrderStatusMeta,
  normalizeFulfillmentMethod,
} from "../../utils/orderStatus";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import EmptyState from "../../components/ui/EmptyState";
import PageHeader from "../../components/ui/PageHeader";
import RowActions from "../../components/ui/RowActions";

export default function FinanceTransactions() {
  const [transactions, setTransactions] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [searchInput, setSearchInput] = useState("");
  const [querySearch, setQuerySearch] = useState("");
  const [filterMethod, setFilterMethod] = useState("all");
  const [stats, setStats] = useState({});
  const [drawerOrder, setDrawerOrder] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setQuerySearch(searchInput.trim());
    }, 260);
    return () => clearTimeout(t);
  }, [searchInput]);

  function loadData(targetPage = page) {
    setLoading(true);
    setError(null);
    Promise.all([
      api.get("/finance/transactions", {
        params: {
          page: targetPage,
          limit: 25,
          q: querySearch || undefined,
          method: filterMethod !== "all" ? filterMethod : undefined,
        },
      }),
      api.get("/finance/stats").catch(() => ({ data: { data: {} } })),
    ])
      .then(([trxRes, statsRes]) => {
        setTransactions(trxRes.data?.data || []);
        setTotal(Number(trxRes.data?.total ?? 0));
        setStats(statsRes.data?.data || {});
      })
      .catch(() => {
        setError("Gagal memuat daftar transaksi.");
        setTransactions([]);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadData(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, querySearch, filterMethod]);

  const columns = [
    {
      key: "invoice_code",
      header: "Invoice",
      render: (t) => <span className="font-mono font-bold text-ink">{t.invoice_code}</span>,
    },
    {
      key: "created_at",
      header: "Waktu (WIB)",
      render: (t) => (
        <span className="text-ink-secondary tabular-nums">{formatDateTime(t.created_at)}</span>
      ),
    },
    {
      key: "buyer",
      header: "Pelanggan",
      render: (t) => (
        <div>
          <p className="font-semibold text-ink">{t.buyer_name}</p>
          <p className="font-mono text-xs text-ink-secondary">{t.buyer_phone || "-"}</p>
        </div>
      ),
    },
    {
      key: "product",
      header: "Produk & Varian",
      render: (t) => (
        <div>
          <p className="font-semibold text-ink">{t.product_name || t.event?.name || "-"}</p>
          <p className="text-xs text-ink-secondary">
            {t.variant_name || t.ticket_tier?.color_finish || t.ticket_tier?.tier_name || "Standar"}
          </p>
        </div>
      ),
    },
    {
      key: "method",
      header: "Kanal",
      render: (t) =>
        normalizeFulfillmentMethod(t.fulfillment_method) === "pickup" ? (
          <Badge tone="accent">
            <Store size={11} aria-hidden="true" /> Click &amp; Collect
          </Badge>
        ) : (
          <Badge tone="neutral">
            <Truck size={11} aria-hidden="true" /> {getFulfillmentLabel(t.fulfillment_method)}
          </Badge>
        ),
    },
    {
      key: "total_price",
      header: "Total",
      align: "right",
      render: (t) => <span className="font-bold text-ink">{formatRupiah(t.total_price)}</span>,
    },
    {
      key: "status",
      header: "Status",
      align: "center",
      render: (t) => (
        <Badge tone={getOrderStatusMeta(t).tone}>{getOrderStatusMeta(t).label}</Badge>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (t) => (
        <RowActions
          items={[
            {
              label: "Lihat Detail",
              icon: Eye,
              onClick: () => setDrawerOrder(t),
            },
            {
              label: "Unduh Invoice PDF",
              icon: FileDown,
              onClick: () =>
                window.open(fileUrl(`/api/orders/${t.invoice_code}/invoice`), "_blank"),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6 pb-6">
      <PageHeader
        title="Buku Besar Transaksi Retail"
        description="Catatan invoice transaksi penjualan dengan paginasi server dan rincian kanal pemenuhan."
        action={
          <Button variant="secondary" size="sm" onClick={() => loadData(page)} disabled={loading}>
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            Muat Ulang
          </Button>
        }
      />

      {/* Ringkasan */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 tabular-nums">
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            Total Pendapatan Lunas
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-ink">
            {formatRupiah(stats.total_revenue || 0)}
          </p>
        </div>
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            Total Unit Terjual
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-ink">
            {Number(stats.items_sold || 0)}{" "}
            <span className="text-xs font-normal text-ink-secondary">unit</span>
          </p>
        </div>
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            Total Transaksi
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-ink">
            {total} <span className="text-xs font-normal text-ink-secondary">invoice</span>
          </p>
        </div>
      </div>

      {/* Filter & Cari */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-sm">
          <Search
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            placeholder="Cari kode invoice, nama, atau email..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Cari transaksi"
            className="w-full rounded-sm border border-line bg-surface py-2 pl-9 pr-4 text-xs text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "all", label: "Semua Kanal" },
            { id: "pickup", label: "Click & Collect" },
            { id: "delivery", label: "Ekspedisi" },
            { id: "in_store_pos", label: "Kasir POS" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setPage(1);
                setFilterMethod(tab.id);
              }}
              className={`rounded-sm px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                filterMethod === tab.id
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
          <Button variant="secondary" size="sm" onClick={() => loadData(page)}>
            Coba lagi
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          rows={transactions}
          loading={loading}
          page={page}
          pageSize={25}
          total={total}
          onPageChange={(next) => setPage(next)}
          onRowClick={setDrawerOrder}
          emptyState={
            <EmptyState
              title="Belum ada transaksi yang sesuai"
              description="Sesuaikan kata kunci pencarian atau filter kanal."
            />
          }
        />
      )}

      {/* Drawer Rincian Transaksi */}
      <Drawer
        isOpen={Boolean(drawerOrder)}
        onClose={() => setDrawerOrder(null)}
        title={`Invoice ${drawerOrder?.invoice_code || ""}`}
        subtitle={drawerOrder ? formatDateTime(drawerOrder.created_at) : ""}
        footer={
          drawerOrder && (
            <div className="flex justify-end gap-2">
              <a
                href={fileUrl(`/api/orders/${drawerOrder.invoice_code}/invoice`)}
                download={`invoice-${drawerOrder.invoice_code}.pdf`}
                className="inline-flex items-center gap-1.5 rounded-sm bg-ink px-4 py-2 text-xs font-bold text-white hover:bg-ink/90"
              >
                <FileDown size={14} aria-hidden="true" />
                Unduh Invoice PDF
              </a>
            </div>
          )
        }
      >
        {drawerOrder && (
          <div className="space-y-4 text-xs tabular-nums">
            <div className="rounded-sm border border-line bg-surface-muted p-4 space-y-2">
              <div className="flex justify-between">
                <span className="text-ink-secondary">Pembeli</span>
                <span className="font-semibold text-ink">{drawerOrder.buyer_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Kontak</span>
                <span className="text-ink">{drawerOrder.buyer_email || drawerOrder.buyer_phone}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Metode Bayar</span>
                <span className="text-ink">{drawerOrder.payment_method || "-"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Ongkos Kirim</span>
                <span className="text-ink">{formatRupiah(drawerOrder.shipping_cost || 0)}</span>
              </div>
              <div className="flex justify-between border-t border-line pt-2">
                <span className="font-bold text-ink">Total Transaksi</span>
                <span className="font-display text-base font-bold text-ink">
                  {formatRupiah(drawerOrder.total_price)}
                </span>
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}

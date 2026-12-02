import { useEffect, useState } from "react";
import { Boxes, Eye, PenSquare, RefreshCw, Search } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import ActionCardsStrip from "../../components/ui/ActionCardsStrip";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import EmptyState from "../../components/ui/EmptyState";
import PageHeader from "../../components/ui/PageHeader";
import RowActions from "../../components/ui/RowActions";
import { useConfirm } from "../../components/ui/ConfirmDialog";
import { errorMessage, formatRupiah } from "../../utils/format";

export default function WarehouseInventory() {
  const confirm = useConfirm();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [categories, setCategories] = useState([]);
  const [summary, setSummary] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [searchInput, setSearchInput] = useState("");
  const [querySearch, setQuerySearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");

  // Drawer rincian varian & penyesuaian stok
  const [drawerProduct, setDrawerProduct] = useState(null);
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [qtyChange, setQtyChange] = useState(1);
  const [serialNumber, setSerialNumber] = useState("");
  const [adjustmentNotes, setAdjustmentNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api
      .get("/products/meta")
      .then((res) => {
        const list = Array.isArray(res.data?.categories) ? res.data.categories : [];
        setCategories(list);
      })
      .catch(() => {});
  }, []);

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
      api.get("/warehouse/inventory", {
        params: {
          page: targetPage,
          limit: 25,
          q: querySearch || undefined,
          category: selectedCategory !== "all" ? selectedCategory : undefined,
        },
      }),
      api.get("/warehouse/summary").catch(() => ({ data: { data: {} } })),
    ])
      .then(([invRes, sumRes]) => {
        setItems(Array.isArray(invRes.data?.data) ? invRes.data.data : []);
        setTotal(Number(invRes.data?.total ?? 0));
        setSummary(sumRes.data?.data || {});
      })
      .catch(() => {
        setError("Gagal memuat kartu stok gudang.");
        setItems([]);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadData(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, querySearch, selectedCategory]);

  function openDrawer(prod) {
    setDrawerProduct(prod);
    setSelectedVariantId(prod.variants?.[0]?.id || "");
    setQtyChange(1);
    setSerialNumber("");
    setAdjustmentNotes("");
  }

  async function handleSaveAdjust(e) {
    e.preventDefault();
    if (!drawerProduct) return;
    const delta = parseInt(qtyChange, 10) || 0;
    if (delta === 0) {
      toast.error("Perubahan jumlah stok tidak boleh 0.");
      return;
    }
    if (delta < 0) {
      const ok = await confirm({
        title: "Kurangi Stok Fisik?",
        message: `Stok varian terpilih akan dikurangi ${Math.abs(delta)} unit (${adjustmentNotes || "Koreksi opname"}).`,
        confirmText: "Ya, Kurangi Stok",
        isDanger: true,
      });
      if (!ok) return;
    }

    setSubmitting(true);
    try {
      await api.post("/warehouse/logs", {
        variant_id: selectedVariantId || null,
        tier_id: selectedVariantId || null,
        change_type: "adjustment",
        quantity_change: delta,
        serial_number: serialNumber.trim() || null,
        notes: adjustmentNotes.trim() || "Penyesuaian stok opname gudang",
      });
      toast.success("Stok & mutasi berhasil dicatat.");
      setDrawerProduct(null);
      loadData(page);
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memperbarui stok"));
    } finally {
      setSubmitting(false);
    }
  }

  const actionItems = [
    { label: "Stok menipis (<=3)", count: summary.low_stock_count ?? summary.low_stock_skus ?? 0 },
    {
      label: "Perlu dipacking",
      count: summary.pending_pack_orders ?? summary.pending_dispatch ?? 0,
      to: "/warehouse/delivery",
    },
    { label: "Retur menunggu", count: summary.pending_returns ?? 0, to: "/warehouse/returns" },
    { label: "PO siap diterima", count: summary.pending_receive_pos ?? 0, to: "/warehouse/po" },
  ];

  const columns = [
    {
      key: "name",
      header: "Produk & SKU Prefix",
      render: (prod) => (
        <div>
          <p className="font-bold text-ink">{prod.name}</p>
          <p className="font-mono text-xs text-ink-secondary">
            {prod.sku_prefix || `PROD-${prod.id}`}
          </p>
        </div>
      ),
    },
    {
      key: "brand",
      header: "Brand / Kategori",
      render: (prod) => (
        <div>
          <p className="font-semibold text-ink">{prod.brand || "Focalpoint"}</p>
          <p className="text-xs text-ink-secondary">{prod.category}</p>
        </div>
      ),
    },
    {
      key: "variants",
      header: "Varian",
      align: "right",
      render: (prod) => (
        <span className="text-ink-secondary">{prod.variants?.length || 0} SKU</span>
      ),
    },
    {
      key: "stock",
      header: "Stok Total",
      align: "right",
      render: (prod) => (
        <span
          className={`font-bold ${
            prod.total_quota <= 0
              ? "text-status-danger"
              : prod.is_low_stock
              ? "text-status-warning"
              : "text-ink"
          }`}
        >
          {prod.total_quota} unit
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "center",
      render: (prod) =>
        prod.total_quota <= 0 ? (
          <Badge tone="danger">Habis</Badge>
        ) : prod.is_low_stock ? (
          <Badge tone="warning">Menipis</Badge>
        ) : (
          <Badge tone="success">Tersedia</Badge>
        ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (prod) => (
        <RowActions
          items={[
            { label: "Lihat Varian SKU", icon: Eye, onClick: () => openDrawer(prod) },
            { label: "Sesuaikan Stok / SN", icon: PenSquare, onClick: () => openDrawer(prod) },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6 pb-6">
      <PageHeader
        title="Kartu Stok & Inventaris Gudang"
        description="Pantau persediaan fisik per produk dan varian SKU dengan paginasi server."
        action={
          <Button variant="secondary" size="sm" onClick={() => loadData(page)} disabled={loading}>
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            Muat Ulang
          </Button>
        }
      />

      <ActionCardsStrip items={actionItems} loading={loading} />

      {/* Search & Filter */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full max-w-md">
          <Search
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            placeholder="Cari nama produk atau SKU..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Cari kartu stok"
            className="w-full rounded-sm border border-line bg-surface py-2 pl-9 pr-4 text-xs text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="wh-category-filter" className="text-xs font-semibold text-ink-secondary">
            Kategori:
          </label>
          <select
            id="wh-category-filter"
            value={selectedCategory}
            onChange={(e) => {
              setPage(1);
              setSelectedCategory(e.target.value);
            }}
            className="rounded-sm border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink focus:border-ink focus:outline-none"
          >
            <option value="all">Semua Kategori</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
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
          rows={items}
          loading={loading}
          page={page}
          pageSize={25}
          total={total}
          onPageChange={(next) => setPage(next)}
          onRowClick={openDrawer}
          emptyState={
            <EmptyState
              icon={Boxes}
              title="Tidak ada produk ditemukan"
              description="Sesuaikan kata kunci pencarian atau pilih semua kategori."
            />
          }
        />
      )}

      {/* Drawer Rincian Varian & Penyesuaian Stok */}
      <Drawer
        isOpen={Boolean(drawerProduct)}
        onClose={() => setDrawerProduct(null)}
        title={drawerProduct?.name || "Rincian Stok"}
        subtitle={`${drawerProduct?.brand || "Focalpoint"} · ${drawerProduct?.category || ""}`}
      >
        {drawerProduct && (
          <div className="space-y-6 text-xs">
            <div className="space-y-2">
              <p className="font-bold uppercase tracking-wider text-ink-secondary">
                Daftar Varian SKU ({drawerProduct.variants?.length || 0})
              </p>
              {(drawerProduct.variants || []).map((v) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between rounded-sm border border-line bg-surface-muted p-3 tabular-nums"
                >
                  <div>
                    <p className="font-bold text-ink">{v.tier_name}</p>
                    <p className="font-mono text-ink-secondary">{v.sku_code}</p>
                    <p className="text-ink-secondary">HPP: {formatRupiah(v.cost_price || 0)}</p>
                  </div>
                  <div className="text-right">
                    <p
                      className={`text-sm font-bold ${
                        v.is_low_stock ? "text-status-warning" : "text-ink"
                      }`}
                    >
                      {v.quota} unit
                    </p>
                    <p className="text-ink-secondary">{formatRupiah(v.price)}</p>
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleSaveAdjust} className="space-y-4 border-t border-line pt-4">
              <p className="font-bold uppercase tracking-wider text-ink">
                Penyesuaian Stok Opname
              </p>

              {drawerProduct.variants?.length > 0 && (
                <div>
                  <label htmlFor="adj-variant" className="mb-1 block font-semibold text-ink">
                    Varian SKU
                  </label>
                  <select
                    id="adj-variant"
                    value={selectedVariantId}
                    onChange={(e) => setSelectedVariantId(e.target.value)}
                    className="ot-input text-xs"
                  >
                    {drawerProduct.variants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.tier_name} ({v.sku_code}) — Stok: {v.quota}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="adj-qty" className="mb-1 block font-semibold text-ink">
                  Perubahan Jumlah (+/- Unit)
                </label>
                <input
                  id="adj-qty"
                  type="number"
                  required
                  value={qtyChange}
                  onChange={(e) => setQtyChange(e.target.value)}
                  className="ot-input text-xs tabular-nums"
                />
                <p className="mt-1 text-xs text-ink-muted">
                  Positif menambah stok, negatif mengurangi.
                </p>
              </div>

              <div>
                <label htmlFor="adj-sn" className="mb-1 block font-semibold text-ink">
                  Nomor Seri Fisik (Opsional)
                </label>
                <input
                  id="adj-sn"
                  type="text"
                  value={serialNumber}
                  onChange={(e) => setSerialNumber(e.target.value)}
                  placeholder="Misal: SN-2026-001"
                  className="ot-input font-mono text-xs"
                />
              </div>

              <div>
                <label htmlFor="adj-notes" className="mb-1 block font-semibold text-ink">
                  Catatan Mutasi
                </label>
                <input
                  id="adj-notes"
                  type="text"
                  value={adjustmentNotes}
                  onChange={(e) => setAdjustmentNotes(e.target.value)}
                  placeholder="Alasan opname atau batch"
                  className="ot-input text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setDrawerProduct(null)}>
                  Tutup
                </Button>
                <Button type="submit" variant="primary" size="sm" loading={submitting}>
                  Simpan Mutasi
                </Button>
              </div>
            </form>
          </div>
        )}
      </Drawer>
    </div>
  );
}

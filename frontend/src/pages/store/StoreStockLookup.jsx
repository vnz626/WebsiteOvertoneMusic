import { useEffect, useMemo, useState } from "react";
import { Eye, RefreshCw, Search, Truck } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import EmptyState from "../../components/ui/EmptyState";
import PageHeader from "../../components/ui/PageHeader";
import RowActions from "../../components/ui/RowActions";
import { errorMessage, formatRupiah } from "../../utils/format";

export default function StoreStockLookup() {
  const [data, setData] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");

  // Drawer rincian & ajukan transfer
  const [drawerVariant, setDrawerVariant] = useState(null);
  const [toBranchId, setToBranchId] = useState(2);
  const [requestQty, setRequestQty] = useState(2);
  const [requestNotes, setRequestNotes] = useState("");
  const [submittingTransfer, setSubmittingTransfer] = useState(false);

  function loadStocks() {
    setLoading(true);
    setError(null);
    api
      .get("/store/branch-stocks")
      .then((res) => {
        setData(res.data?.data || []);
        setBranches(res.data?.branches || []);
      })
      .catch(() => {
        setError("Gagal memuat matriks stok cabang.");
        setData([]);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadStocks();
    api
      .get("/store/shift/current")
      .then((res) => {
        if (res.data?.data?.branch_id) setToBranchId(res.data.data.branch_id);
      })
      .catch(() => {});
  }, []);

  const categories = useMemo(() => {
    const dataCats = Array.from(new Set(data.map((d) => d.category).filter(Boolean)));
    return ["all", ...dataCats];
  }, [data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.filter((item) => {
      const matchSearch =
        !q ||
        item.sku_code?.toLowerCase().includes(q) ||
        item.product_name?.toLowerCase().includes(q) ||
        item.variant_name?.toLowerCase().includes(q) ||
        item.brand_name?.toLowerCase().includes(q);
      const matchCat = selectedCategory === "all" || item.category === selectedCategory;
      return matchSearch && matchCat;
    });
  }, [data, search, selectedCategory]);

  function openDrawer(variant) {
    setDrawerVariant(variant);
    setRequestQty(2);
    setRequestNotes(`Penambahan stok ${variant.sku_code} dari Gudang Pusat`);
  }

  async function handleSubmitTransfer(e) {
    e.preventDefault();
    if (!drawerVariant) return;
    setSubmittingTransfer(true);
    try {
      const res = await api.post("/store/stock-transfers", {
        variant_id: drawerVariant.variant_id,
        to_branch_id: toBranchId,
        qty: parseInt(requestQty, 10),
        notes: requestNotes.trim(),
      });
      toast.success(res.data?.message || "Pengajuan transfer stok terkirim ke Gudang.");
      setDrawerVariant(null);
    } catch (err) {
      toast.error(errorMessage(err, "Gagal mengajukan transfer stok"));
    } finally {
      setSubmittingTransfer(false);
    }
  }

  function getQty(item, branchNameSnippet) {
    const b = (item.branch_stocks || []).find((s) =>
      s.branch_name?.toLowerCase().includes(branchNameSnippet.toLowerCase())
    );
    return b ? b.stock : 0;
  }

  function qtyBadge(qty, isWh = false) {
    if (qty === 0) return <Badge tone="danger">0</Badge>;
    if (qty <= 2 && !isWh) return <Badge tone="warning">{qty}</Badge>;
    return <Badge tone={isWh ? "neutral" : "success"}>{qty}</Badge>;
  }

  const columns = [
    {
      key: "product_name",
      header: "Produk & SKU",
      render: (item) => (
        <div className="max-w-[230px]">
          <p className="font-bold text-ink truncate">{item.product_name}</p>
          <p className="text-xs text-ink-secondary truncate">
            {item.color_finish || item.variant_name}
          </p>
          <p className="font-mono text-xs text-ink-muted">{item.sku_code}</p>
        </div>
      ),
    },
    {
      key: "brand_name",
      header: "Merek & Harga",
      render: (item) => (
        <div>
          <p className="font-semibold text-ink">{item.brand_name}</p>
          <p className="text-xs text-ink-secondary tabular-nums">{formatRupiah(item.price)}</p>
        </div>
      ),
    },
    { key: "wh", header: "Gudang", align: "center", render: (i) => qtyBadge(getQty(i, "cikarang"), true) },
    { key: "sc", header: "Senayan", align: "center", render: (i) => qtyBadge(getQty(i, "senayan")) },
    { key: "pik", header: "PIK", align: "center", render: (i) => qtyBadge(getQty(i, "pik")) },
    { key: "bdg", header: "Bandung", align: "center", render: (i) => qtyBadge(getQty(i, "bandung")) },
    { key: "sby", header: "Surabaya", align: "center", render: (i) => qtyBadge(getQty(i, "surabaya")) },
    { key: "bali", header: "Bali", align: "center", render: (i) => qtyBadge(getQty(i, "bali")) },
    {
      key: "total_stock",
      header: "Total",
      align: "right",
      render: (i) => <span className="font-bold text-ink">{i.total_stock} unit</span>,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (item) => (
        <RowActions
          items={[
            { label: "Detail Stok Cabang", icon: Eye, onClick: () => openDrawer(item) },
            { label: "Ajukan Restock", icon: Truck, onClick: () => openDrawer(item) },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6 pb-6 text-ink font-sans">
      <PageHeader
        title="Cek Stok Lintas Showroom & Gudang"
        description="Ketersediaan stok real-time di Gudang Pusat Cikarang dan 5 cabang showroom."
        action={
          <Button variant="secondary" size="sm" onClick={loadStocks} disabled={loading}>
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            Muat Ulang
          </Button>
        }
      />

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            placeholder="Cari SKU, nama produk, atau merek (mis. Sony, Canon, DJI)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Cari stok lintas cabang"
            className="ot-input w-full pl-9 pr-4 py-2 text-xs"
          />
        </div>

        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          aria-label="Filter kategori"
          className="rounded-sm border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink focus:border-ink focus:outline-none"
        >
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat === "all" ? "Semua Kategori" : cat}
            </option>
          ))}
        </select>
      </div>

      {error && !loading ? (
        <div className="rounded-md border border-status-danger/30 bg-status-danger-bg p-6 text-center space-y-3">
          <p className="text-xs font-semibold text-status-danger-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={loadStocks}>
            Coba lagi
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          rows={filtered}
          rowKey={(item) => item.variant_id}
          loading={loading}
          pageSize={25}
          onRowClick={openDrawer}
          emptyState={
            <EmptyState
              title="Tidak ada SKU ditemukan"
              description="Ubah kata kunci pencarian atau pilih kategori lain."
            />
          }
        />
      )}

      <Drawer
        isOpen={Boolean(drawerVariant)}
        onClose={() => setDrawerVariant(null)}
        title={drawerVariant?.product_name || "Rincian Stok Cabang"}
        subtitle={`${drawerVariant?.variant_name || ""} · ${drawerVariant?.sku_code || ""}`}
      >
        {drawerVariant && (
          <div className="space-y-5 text-xs">
            <div className="space-y-2">
              <p className="font-bold uppercase tracking-wider text-ink-secondary">
                Sebaran Stok Per Lokasi
              </p>
              {(drawerVariant.branch_stocks || []).map((bs) => (
                <div
                  key={bs.branch_id}
                  className="flex items-center justify-between rounded-sm border border-line bg-surface-muted px-3.5 py-2.5 tabular-nums"
                >
                  <span className="font-semibold text-ink">{bs.branch_name}</span>
                  <span className="font-bold text-ink">{bs.stock} unit</span>
                </div>
              ))}
            </div>

            <form onSubmit={handleSubmitTransfer} className="space-y-4 border-t border-line pt-4">
              <p className="font-bold uppercase tracking-wider text-ink">
                Ajukan Transfer Stok dari Gudang Pusat
              </p>

              <div>
                <label htmlFor="req-branch" className="mb-1 block font-bold text-ink">
                  Cabang Tujuan
                </label>
                <select
                  id="req-branch"
                  value={toBranchId}
                  onChange={(e) => setToBranchId(parseInt(e.target.value, 10))}
                  className="ot-input w-full text-xs"
                >
                  {branches
                    .filter((b) => b.branch_type !== "warehouse")
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.city})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label htmlFor="req-qty" className="mb-1 block font-bold text-ink">
                  Jumlah Unit
                </label>
                <input
                  id="req-qty"
                  type="number"
                  min={1}
                  max={20}
                  required
                  value={requestQty}
                  onChange={(e) => setRequestQty(e.target.value)}
                  className="ot-input w-full text-xs tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="req-notes" className="mb-1 block font-bold text-ink">
                  Catatan
                </label>
                <input
                  id="req-notes"
                  type="text"
                  value={requestNotes}
                  onChange={(e) => setRequestNotes(e.target.value)}
                  className="ot-input w-full text-xs"
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setDrawerVariant(null)}>
                  Tutup
                </Button>
                <Button type="submit" variant="primary" size="sm" loading={submittingTransfer}>
                  <Truck size={14} aria-hidden="true" />
                  Ajukan ke Gudang
                </Button>
              </div>
            </form>
          </div>
        )}
      </Drawer>
    </div>
  );
}

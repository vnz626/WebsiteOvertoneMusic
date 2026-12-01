import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Eye, PackageCheck, Plus, Printer, RefreshCw } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import { formatDate, formatRupiah } from "../../utils/format";
import { getPoStatusMeta } from "../../utils/poStatus";
import { printPurchaseOrder } from "../../utils/printPurchaseOrder";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import Modal from "../../components/ui/Modal";
import PageHeader from "../../components/ui/PageHeader";
import RowActions from "../../components/ui/RowActions";

export default function WarehousePurchaseOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [meta, setMeta] = useState({ brands: [], venues: [] });
  const [products, setProducts] = useState([]);

  const [drawerPo, setDrawerPo] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    supplier_id: "",
    venue_id: "",
    event_id: "",
    tier_id: "",
    quantity: 5,
    unit_cost: 0,
    notes: "",
  });

  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [selectedPo, setSelectedPo] = useState(null);
  const [serialInput, setSerialInput] = useState("");
  const [receiveNotes, setReceiveNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function loadPOs() {
    setLoading(true);
    api
      .get("/po")
      .then((res) => {
        const d = res?.data?.data;
        setOrders(Array.isArray(d) ? d : []);
      })
      .catch((err) => {
        console.error(err);
        setOrders([]);
        toast.error("Gagal memuat daftar PO");
      })
      .finally(() => setLoading(false));
  }

  function loadMetadata() {
    api
      .get("/products/meta")
      .then((res) => {
        const d = res?.data || {};
        setMeta({
          brands: Array.isArray(d.brands) ? d.brands : [],
          venues: Array.isArray(d.venues)
            ? d.venues
            : Array.isArray(d.branches)
              ? d.branches
              : [],
        });
      })
      .catch(() => setMeta({ brands: [], venues: [] }));

    api
      .get("/products?limit=100")
      .then((res) => {
        const d = res?.data?.data;
        setProducts(Array.isArray(d) ? d : []);
      })
      .catch(() => setProducts([]));
  }

  useEffect(() => {
    loadPOs();
    loadMetadata();
  }, []);

  const selectedProductObj = products.find(
    (p) => p.id === parseInt(formData.event_id)
  );

  function handleCreatePO(e) {
    e.preventDefault();
    setSubmitting(true);
    api
      .post("/po", formData)
      .then(() => {
        toast.success("Purchase Order diajukan ke Manajer");
        setModalOpen(false);
        setFormData({
          supplier_id: "",
          venue_id: "",
          event_id: "",
          tier_id: "",
          quantity: 5,
          unit_cost: 0,
          notes: "",
        });
        loadPOs();
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || "Gagal mengajukan PO");
      })
      .finally(() => setSubmitting(false));
  }

  function handleOpenReceive(po) {
    setSelectedPo(po);
    setSerialInput("");
    setReceiveNotes("Barang diterima dalam kondisi baik");
    setReceiveModalOpen(true);
  }

  function handleConfirmReceive(e) {
    e.preventDefault();
    if (!selectedPo) return;
    setSubmitting(true);

    const serials = serialInput
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);

    api
      .post(`/po/${selectedPo.id}/receive`, {
        serial_numbers: serials,
        notes: receiveNotes,
      })
      .then(() => {
        toast.success("Penerimaan barang tercatat dan stok bertambah");
        setReceiveModalOpen(false);
        setDrawerPo(null);
        loadPOs();
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || "Gagal memproses penerimaan PO");
      })
      .finally(() => setSubmitting(false));
  }

  const filteredOrders = useMemo(() => {
    return orders.filter((po) => {
      if (statusFilter === "all") return true;
      const metaStatus = getPoStatusMeta(po.status);
      if (statusFilter === "pending") return metaStatus.isPending;
      return String(po.status || "").toLowerCase() === statusFilter;
    });
  }, [orders, statusFilter]);

  const columns = [
    {
      key: "po_number",
      label: "No. PO",
      render: (po) => (
        <div>
          <p className="font-mono font-semibold text-ink">{po.po_number}</p>
          <p className="text-xs text-ink-muted">{formatDate(po.created_at)}</p>
        </div>
      ),
    },
    {
      key: "supplier",
      label: "Supplier",
      render: (po) => <span className="text-ink">{po.supplier?.name || "-"}</span>,
    },
    {
      key: "product",
      label: "Produk",
      render: (po) => (
        <div>
          <p className="font-semibold text-ink">{po.product?.name || "-"}</p>
          <p className="font-mono text-xs text-ink-muted">
            {po.tier?.sku_code || po.tier?.tier_name || "-"}
          </p>
        </div>
      ),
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
        const st = getPoStatusMeta(po.status);
        return <Badge tone={st.tone}>{st.label}</Badge>;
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
              label: "Terima barang",
              icon: PackageCheck,
              hidden: po.status !== "paid",
              onClick: () => handleOpenReceive(po),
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

  const drawerStatusMeta = drawerPo ? getPoStatusMeta(drawerPo.status) : null;

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Pengajuan PO"
        description="Ajukan pengadaan barang ke supplier dan catat penerimaan stok gudang."
        secondaryActions={
          <Button variant="secondary" onClick={loadPOs}>
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            <span>Segarkan</span>
          </Button>
        }
        action={
          <Button variant="primary" onClick={() => setModalOpen(true)}>
            <Plus size={15} aria-hidden="true" />
            <span>Ajukan PO</span>
          </Button>
        }
      />

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter status PO">
        {[
          { id: "all", label: "Semua" },
          { id: "pending", label: "Menunggu Persetujuan" },
          { id: "approved", label: "Disetujui" },
          { id: "paid", label: "Siap Diterima" },
          { id: "received", label: "Diterima" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={statusFilter === tab.id}
            onClick={() => setStatusFilter(tab.id)}
            className={`rounded-sm border px-3 py-1.5 text-xs font-semibold transition-colors ${
              statusFilter === tab.id
                ? "border-ink bg-ink text-surface"
                : "border-line bg-surface text-ink-secondary hover:text-ink"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <DataTable
        columns={columns}
        rows={filteredOrders}
        loading={loading}
        pageSize={25}
        onRowClick={setDrawerPo}
      />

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
              {drawerPo.status === "paid" && (
                <Button variant="primary" onClick={() => handleOpenReceive(drawerPo)}>
                  <PackageCheck size={14} aria-hidden="true" />
                  <span>Terima Barang</span>
                </Button>
              )}
            </div>
          )
        }
      >
        {drawerPo && drawerStatusMeta && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-md border border-line bg-surface-muted p-4 tabular-nums">
              <div>
                <span className="text-ink-muted block">Status</span>
                <div className="mt-1">
                  <Badge tone={drawerStatusMeta.tone}>{drawerStatusMeta.label}</Badge>
                </div>
              </div>
              <div>
                <span className="text-ink-muted block">Total PO</span>
                <span className="mt-1 block font-mono text-base font-bold text-ink">
                  {formatRupiah(drawerPo.total_cost)}
                </span>
              </div>
              <div>
                <span className="text-ink-muted block">Produk</span>
                <span className="mt-1 block font-semibold text-ink">
                  {drawerPo.product?.name || "-"}
                </span>
              </div>
              <div>
                <span className="text-ink-muted block">Jumlah</span>
                <span className="mt-1 block font-mono text-ink">{drawerPo.quantity} unit</span>
              </div>
            </div>
            {drawerPo.notes && (
              <div className="rounded-sm border border-line bg-surface p-3 text-ink-secondary">
                <strong className="text-ink">Catatan:</strong> {drawerPo.notes}
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Modal Ajukan PO */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Ajukan Purchase Order"
        size="lg"
      >
        <form onSubmit={handleCreatePO} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold text-ink">Supplier</label>
              <select
                value={formData.supplier_id}
                onChange={(e) => setFormData({ ...formData, supplier_id: e.target.value })}
                required
                className="ot-input text-xs"
              >
                <option value="">Pilih supplier...</option>
                {meta.brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.brand_country})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-bold text-ink">Tujuan</label>
              <select
                value={formData.venue_id}
                onChange={(e) => setFormData({ ...formData, venue_id: e.target.value })}
                required
                className="ot-input text-xs"
              >
                <option value="">Pilih lokasi...</option>
                {meta.venues.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.city})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-bold text-ink">Produk</label>
            <select
              value={formData.event_id}
              onChange={(e) => {
                const prodId = e.target.value;
                const p = products.find((x) => x.id === parseInt(prodId));
                const defaultCost = p ? Math.round(p.price * 0.65) : 0;
                setFormData({
                  ...formData,
                  event_id: prodId,
                  tier_id: p?.tiers?.[0]?.id || "",
                  unit_cost: defaultCost,
                });
              }}
              required
              className="ot-input text-xs"
            >
              <option value="">Pilih produk...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatRupiah(p.price)}
                </option>
              ))}
            </select>
          </div>

          {selectedProductObj?.tiers?.length > 0 && (
            <div>
              <label className="mb-1 block font-bold text-ink">Varian SKU</label>
              <select
                value={formData.tier_id}
                onChange={(e) => {
                  const tId = e.target.value;
                  const t = selectedProductObj.tiers.find((x) => x.id === parseInt(tId));
                  setFormData({
                    ...formData,
                    tier_id: tId,
                    unit_cost: t?.cost_price || Math.round((t?.price || 0) * 0.65),
                  });
                }}
                className="ot-input text-xs"
              >
                {selectedProductObj.tiers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.tier_name} ({t.sku_code}) — HPP:{" "}
                    {formatRupiah(t.cost_price || Math.round(t.price * 0.65))}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 tabular-nums">
            <div>
              <label className="mb-1 block font-bold text-ink">Kuantitas (Unit)</label>
              <input
                type="number"
                min="1"
                value={formData.quantity}
                onChange={(e) =>
                  setFormData({ ...formData, quantity: parseInt(e.target.value || 1) })
                }
                required
                className="ot-input text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold text-ink">HPP Satuan (Rp)</label>
              <input
                type="number"
                min="0"
                value={formData.unit_cost}
                onChange={(e) =>
                  setFormData({ ...formData, unit_cost: parseInt(e.target.value || 0) })
                }
                required
                className="ot-input font-mono text-xs"
              />
            </div>
          </div>

          <div className="rounded-sm border border-line bg-surface-muted p-3 tabular-nums flex justify-between font-bold">
            <span className="text-ink-secondary">Estimasi Total PO</span>
            <span className="font-mono text-accent">
              {formatRupiah(formData.quantity * formData.unit_cost)}
            </span>
          </div>

          <div>
            <label className="mb-1 block font-bold text-ink">Catatan</label>
            <textarea
              rows={2}
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="ot-input text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Kirim Pengajuan PO
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Penerimaan Barang Fisik */}
      <Modal
        open={receiveModalOpen && Boolean(selectedPo)}
        onClose={() => setReceiveModalOpen(false)}
        title="Penerimaan Barang PO"
        size="lg"
      >
        {selectedPo && (
          <form onSubmit={handleConfirmReceive} className="space-y-4 text-xs">
            <p className="text-ink-secondary">
              PO: <span className="font-mono font-bold text-ink">{selectedPo.po_number}</span> ·{" "}
              {selectedPo.product?.name} ({selectedPo.quantity} unit)
            </p>

            <div>
              <label className="mb-1 block font-bold text-ink">Nomor Seri (Opsional)</label>
              <textarea
                rows={4}
                value={serialInput}
                onChange={(e) => setSerialInput(e.target.value)}
                className="ot-input font-mono text-xs"
                placeholder="1 nomor seri per baris (kosongkan untuk batch otomatis)"
              />
            </div>

            <div>
              <label className="mb-1 block font-bold text-ink">Catatan Penerimaan</label>
              <input
                type="text"
                value={receiveNotes}
                onChange={(e) => setReceiveNotes(e.target.value)}
                className="ot-input text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setReceiveModalOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" variant="primary" loading={submitting}>
                <CheckCircle2 size={14} aria-hidden="true" />
                <span>Konfirmasi Terima &amp; Tambah Stok</span>
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

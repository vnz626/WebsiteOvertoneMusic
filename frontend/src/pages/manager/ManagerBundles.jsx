import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle,
  Eye,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import { useConfirm } from "../../components/ui/ConfirmDialog";
import { formatRupiah } from "../../utils/format";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import Modal from "../../components/ui/Modal";
import PageHeader from "../../components/ui/PageHeader";
import ProductImage from "../../components/ui/ProductImage";
import RowActions from "../../components/ui/RowActions";

export default function ManagerBundles() {
  const confirm = useConfirm();
  const [bundles, setBundles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [drawerBundle, setDrawerBundle] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [catalogItems, setCatalogItems] = useState([]);

  const [formData, setFormData] = useState({
    name: "",
    bundle_code: "",
    description: "",
    bundle_price: "",
    image_url: "",
    items: [],
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ text: "", type: "" });

  const fetchBundles = async () => {
    try {
      setLoading(true);
      const res = await api.get("/manager/bundles");
      const list = res.data?.data || (Array.isArray(res.data) ? res.data : []);
      setBundles(list);
      setDrawerBundle((prev) =>
        prev ? list.find((b) => b.id === prev.id) || null : null
      );
    } catch (err) {
      console.error(err);
      toast.error("Gagal memuat daftar paket bundling");
    } finally {
      setLoading(false);
    }
  };

  const fetchCatalogItems = async () => {
    try {
      const res = await api.get("/manager/catalog/products");
      const productsList = res.data?.data || [];
      const flattened = [];
      productsList.forEach((p) => {
        (p.tiers || p.variants || []).forEach((v) => {
          flattened.push({
            variant_id: v.id,
            product_name: p.name,
            variant_name: v.color_finish || v.variant_name || v.tier_name || "Standard",
            sku: v.sku_code || v.tier_name,
            price: Number(v.price || 0),
            cogs: Number(v.cost_price || Math.round((v.price || 0) * 0.7)),
            stock: Number(v.stock ?? v.quota ?? 0),
          });
        });
      });
      setCatalogItems(flattened);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchBundles();
    fetchCatalogItems();
  }, []);

  const handleAddItemToBundle = (variant) => {
    if (formData.items.find((i) => i.variant_id === variant.variant_id)) return;
    setFormData((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          variant_id: variant.variant_id,
          product_name: variant.product_name,
          variant_name: variant.variant_name,
          sku: variant.sku,
          price: variant.price,
          cogs: variant.cogs,
          qty: 1,
        },
      ],
    }));
  };

  const handleRemoveItem = (variant_id) => {
    setFormData((prev) => ({
      ...prev,
      items: prev.items.filter((i) => i.variant_id !== variant_id),
    }));
  };

  const handleUpdateItemQty = (variant_id, qty) => {
    const parsed = Math.max(1, parseInt(qty) || 1);
    setFormData((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.variant_id === variant_id ? { ...i, qty: parsed } : i
      ),
    }));
  };

  const normalTotalPrice = formData.items.reduce(
    (sum, item) => sum + item.price * item.qty,
    0
  );
  const totalCogs = formData.items.reduce(
    (sum, item) => sum + item.cogs * item.qty,
    0
  );
  const bundlePriceNum = parseFloat(formData.bundle_price) || 0;
  const savings = Math.max(0, normalTotalPrice - bundlePriceNum);
  const profitMarginAmount = bundlePriceNum - totalCogs;
  const profitMarginPercent =
    bundlePriceNum > 0 ? (profitMarginAmount / bundlePriceNum) * 100 : 0;

  let guardrailStatus = "neutral";
  let guardrailMessage = "Tentukan harga paket untuk memeriksa Margin Guardrail.";
  if (bundlePriceNum > 0 && totalCogs > 0) {
    if (bundlePriceNum < totalCogs) {
      guardrailStatus = "danger";
      guardrailMessage = `Harga paket (${formatRupiah(bundlePriceNum)}) di bawah Total HPP (${formatRupiah(totalCogs)}).`;
    } else if (profitMarginPercent < 15) {
      guardrailStatus = "warning";
      guardrailMessage = `Margin tipis: ${profitMarginPercent.toFixed(1)}%. Disarankan minimal 15%.`;
    } else {
      guardrailStatus = "success";
      guardrailMessage = `Margin aman: ${profitMarginPercent.toFixed(1)}% (${formatRupiah(profitMarginAmount)} di atas HPP).`;
    }
  }

  const handleSaveBundle = async (e) => {
    e.preventDefault();
    if (formData.items.length < 2) {
      setMsg({
        text: "Paket bundling harus terdiri dari minimal 2 komponen.",
        type: "error",
      });
      return;
    }
    if (bundlePriceNum < totalCogs) {
      setMsg({
        text: "Harga paket bundling tidak boleh lebih rendah dari total HPP.",
        type: "error",
      });
      return;
    }

    try {
      setSaving(true);
      setMsg({ text: "", type: "" });
      const payload = {
        name: formData.name,
        bundle_code: formData.bundle_code,
        description: formData.description,
        bundle_price: bundlePriceNum,
        image_url: formData.image_url,
        items: formData.items.map((i) => ({
          variant_id: i.variant_id,
          qty: i.qty,
        })),
      };

      const res = await api.post("/manager/bundles", payload);
      toast.success(res.data?.message || "Paket berhasil diterbitkan");
      setModalOpen(false);
      setFormData({
        name: "",
        bundle_code: "",
        description: "",
        bundle_price: "",
        image_url: "",
        items: [],
      });
      setMsg({ text: "", type: "" });
      fetchBundles();
    } catch (err) {
      const errMsg = err.response?.data?.message || err.message || "Gagal menyimpan paket bundling";
      setMsg({ text: errMsg, type: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBundle = async (bundle) => {
    try {
      await api.put(`/manager/bundles/${bundle.id}`, {
        is_active: !bundle.is_active,
      });
      toast.success(bundle.is_active ? "Paket dinonaktifkan" : "Paket diaktifkan");
      fetchBundles();
    } catch (err) {
      console.error(err);
      toast.error("Gagal memperbarui status paket");
    }
  };

  const handleDeleteBundle = async (id) => {
    const ok = await confirm({
      title: "Hapus Paket Bundling",
      message: "Yakin ingin menghapus paket bundling ini?",
      confirmText: "Hapus",
      isDanger: true,
    });
    if (!ok) return;

    try {
      await api.delete(`/manager/bundles/${id}`);
      toast.success("Paket berhasil dihapus");
      if (drawerBundle?.id === id) setDrawerBundle(null);
      fetchBundles();
    } catch (err) {
      console.error(err);
      toast.error("Gagal menghapus paket");
    }
  };

  const columns = useMemo(
    () => [
      {
        key: "bundle_code",
        label: "Kode",
        render: (b) => <span className="font-mono font-semibold text-ink">{b.bundle_code}</span>,
      },
      {
        key: "name",
        label: "Nama Paket",
        render: (b) => (
          <div className="min-w-[200px]">
            <p className="font-semibold text-ink">{b.name}</p>
            {b.description && (
              <p className="text-xs text-ink-muted line-clamp-1">{b.description}</p>
            )}
          </div>
        ),
      },
      {
        key: "items",
        label: "Isi",
        align: "right",
        render: (b) => (
          <span className="font-mono text-ink-secondary">{b.items?.length || 0} item</span>
        ),
      },
      {
        key: "normal_total_price",
        label: "Harga Normal",
        align: "right",
        render: (b) => (
          <span className="font-mono text-ink-secondary">
            {formatRupiah(b.normal_total_price)}
          </span>
        ),
      },
      {
        key: "bundle_price",
        label: "Harga Paket",
        align: "right",
        render: (b) => (
          <span className="font-mono font-semibold text-ink">
            {formatRupiah(b.bundle_price)}
          </span>
        ),
      },
      {
        key: "margin",
        label: "Margin",
        align: "right",
        render: (b) => {
          const marginAmount = Number(b.bundle_price || 0) - Number(b.total_cogs || 0);
          const marginPct =
            Number(b.bundle_price || 0) > 0
              ? (marginAmount / Number(b.bundle_price)) * 100
              : 0;
          return <span className="font-mono text-ink">{marginPct.toFixed(1)}%</span>;
        },
      },
      {
        key: "is_active",
        label: "Status",
        render: (b) => (
          <Badge tone={b.is_active ? "success" : "muted"}>
            {b.is_active ? "Aktif" : "Nonaktif"}
          </Badge>
        ),
      },
      {
        key: "actions",
        label: "",
        align: "right",
        render: (b) => (
          <RowActions
            items={[
              {
                label: "Lihat detail",
                icon: Eye,
                onClick: () => setDrawerBundle(b),
              },
              {
                label: b.is_active ? "Nonaktifkan" : "Aktifkan",
                icon: CheckCircle,
                onClick: () => handleToggleBundle(b),
              },
              {
                label: "Hapus paket",
                icon: Trash2,
                danger: true,
                onClick: () => handleDeleteBundle(b.id),
              },
            ]}
          />
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Paket Bundling"
        description="Kelola paket peralatan siap pakai dengan harga gabungan dan batas margin."
        secondaryActions={
          <Button variant="secondary" onClick={fetchBundles} title="Segarkan data">
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            <span>Segarkan</span>
          </Button>
        }
        action={
          <Button
            variant="primary"
            onClick={() => {
              setMsg({ text: "", type: "" });
              setFormData({
                name: "",
                bundle_code: `RIG-${Math.floor(1000 + Math.random() * 9000)}`,
                description: "",
                bundle_price: "",
                image_url: "",
                items: [],
              });
              setModalOpen(true);
            }}
          >
            <Plus size={15} aria-hidden="true" />
            <span>Buat Paket</span>
          </Button>
        }
      />

      <DataTable
        columns={columns}
        rows={bundles}
        loading={loading}
        pageSize={25}
        onRowClick={setDrawerBundle}
      />

      {/* Drawer Detail Paket */}
      <Drawer
        isOpen={Boolean(drawerBundle)}
        onClose={() => setDrawerBundle(null)}
        title={drawerBundle?.name || "Detail Paket"}
        subtitle={drawerBundle ? `Kode: ${drawerBundle.bundle_code}` : ""}
        footer={
          drawerBundle && (
            <div className="flex items-center justify-between gap-2">
              <Button
                variant="danger"
                onClick={() => handleDeleteBundle(drawerBundle.id)}
              >
                Hapus Paket
              </Button>
              <Button
                variant="secondary"
                onClick={() => handleToggleBundle(drawerBundle)}
              >
                {drawerBundle.is_active ? "Nonaktifkan" : "Aktifkan"}
              </Button>
            </div>
          )
        }
      >
        {drawerBundle &&
          (() => {
            const marginAmount =
              Number(drawerBundle.bundle_price || 0) - Number(drawerBundle.total_cogs || 0);
            const marginPct =
              Number(drawerBundle.bundle_price || 0) > 0
                ? (marginAmount / Number(drawerBundle.bundle_price)) * 100
                : 0;
            return (
              <div className="space-y-5 text-xs">
                <div className="grid grid-cols-2 gap-3 rounded-md border border-line bg-surface-muted p-4 tabular-nums">
                  <div>
                    <span className="text-ink-muted block">Status</span>
                    <div className="mt-1">
                      <Badge tone={drawerBundle.is_active ? "success" : "muted"}>
                        {drawerBundle.is_active ? "Aktif" : "Nonaktif"}
                      </Badge>
                    </div>
                  </div>
                  <div>
                    <span className="text-ink-muted block">Harga Paket</span>
                    <span className="mt-1 block font-mono text-base font-bold text-ink">
                      {formatRupiah(drawerBundle.bundle_price)}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-muted block">Harga Normal</span>
                    <span className="mt-1 block font-mono text-ink-secondary line-through">
                      {formatRupiah(drawerBundle.normal_total_price)}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-muted block">Margin Laba</span>
                    <span className="mt-1 block font-mono font-bold text-status-success-text">
                      {marginPct.toFixed(1)}% ({formatRupiah(marginAmount)})
                    </span>
                  </div>
                </div>

                {drawerBundle.description && (
                  <div>
                    <h3 className="font-display text-sm font-bold text-ink mb-1">Deskripsi</h3>
                    <p className="text-ink-secondary leading-relaxed">{drawerBundle.description}</p>
                  </div>
                )}

                <div>
                  <h3 className="font-display text-sm font-bold text-ink mb-2">
                    Komponen ({drawerBundle.items?.length || 0} item)
                  </h3>
                  <ul className="divide-y divide-line rounded-md border border-line">
                    {(drawerBundle.items || []).map((item, idx) => (
                      <li
                        key={item.id || idx}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-ink truncate">{item.product_name}</p>
                          <p className="font-mono text-xs text-ink-muted">
                            {item.variant_name} · {item.qty} unit
                          </p>
                        </div>
                        <span className="font-mono font-semibold text-ink tabular-nums shrink-0">
                          {formatRupiah(item.price * item.qty)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            );
          })()}
      </Drawer>

      {/* Modal Buat Paket Baru */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Buat Paket Bundling"
        size="xl"
      >
        <form onSubmit={handleSaveBundle} className="space-y-5 text-xs">
          {msg.text && (
            <div
              className={`flex items-center gap-2 rounded-sm border p-3 font-semibold ${
                msg.type === "success"
                  ? "border-status-success-border bg-status-success-bg text-status-success-text"
                  : "border-status-danger-border bg-status-danger-bg text-status-danger-text"
              }`}
            >
              {msg.type === "success" ? (
                <CheckCircle size={15} aria-hidden="true" />
              ) : (
                <AlertTriangle size={15} aria-hidden="true" />
              )}
              <span>{msg.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold text-ink">Nama Paket *</label>
              <input
                type="text"
                required
                placeholder="Contoh: Paket Syuting Dokumenter"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="ot-input text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block font-bold text-ink">Kode Paket *</label>
              <input
                type="text"
                required
                placeholder="RIG-1001"
                value={formData.bundle_code}
                onChange={(e) => setFormData({ ...formData, bundle_code: e.target.value })}
                className="ot-input font-mono text-xs uppercase"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-bold text-ink">Deskripsi Paket</label>
            <textarea
              rows={2}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="ot-input text-xs"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-bold text-ink">
              Foto Paket (Opsional, JPG/PNG/WebP)
            </label>
            <div className="flex flex-wrap items-center gap-3 rounded-sm border border-line bg-surface-muted/50 p-3">
              <ProductImage
                src={formData.image_url}
                alt={formData.name || "Pratinjau paket"}
                category="Paket Rig"
                brand={formData.bundle_code}
                className="h-14 w-20 shrink-0 rounded-sm border border-line"
                imgClassName="h-full w-full object-cover"
                iconSize={20}
                showBrandOnFallback={false}
              />
              <div className="flex-1 space-y-1.5 min-w-[180px]">
                <input
                  type="file"
                  accept="image/webp,image/png,image/jpeg"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const fd = new FormData();
                      fd.append("file", file);
                      const res = await api.post("/uploads", fd, {
                        headers: { "Content-Type": "multipart/form-data" },
                      });
                      if (res.data?.url) {
                        setFormData((prev) => ({ ...prev, image_url: res.data.url }));
                        toast.success("Foto paket diunggah");
                      }
                    } catch (err) {
                      toast.error(err.response?.data?.message || "Gagal mengunggah foto");
                    } finally {
                      e.target.value = "";
                    }
                  }}
                  className="block w-full text-xs text-ink file:mr-3 file:rounded-sm file:border file:border-line file:bg-surface file:px-3 file:py-1 file:text-xs file:font-semibold file:text-ink"
                />
                {formData.image_url && (
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, image_url: "" })}
                    className="text-xs font-semibold text-status-danger-text hover:underline"
                  >
                    Hapus foto
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-sm border border-line bg-surface-muted/50 p-4 space-y-3">
            <h4 className="font-bold text-ink">Pilih Komponen (Minimal 2 SKU)</h4>
            <select
              aria-label="Pilih SKU untuk ditambahkan ke paket"
              className="ot-input text-xs"
              defaultValue=""
              onChange={(e) => {
                if (!e.target.value) return;
                const selected = catalogItems.find(
                  (i) => i.variant_id === parseInt(e.target.value)
                );
                if (selected) handleAddItemToBundle(selected);
                e.target.value = "";
              }}
            >
              <option value="" disabled>
                -- Pilih produk &amp; varian --
              </option>
              {catalogItems.map((item) => (
                <option key={item.variant_id} value={item.variant_id}>
                  {item.product_name} - {item.variant_name} ({item.sku}) |{" "}
                  {formatRupiah(item.price)}
                </option>
              ))}
            </select>

            {formData.items.length === 0 ? (
              <div className="rounded-sm border border-dashed border-line-strong bg-surface py-5 text-center text-ink-muted">
                Belum ada komponen dipilih.
              </div>
            ) : (
              <div className="space-y-2">
                {formData.items.map((item) => (
                  <div
                    key={item.variant_id}
                    className="flex items-center justify-between rounded-sm border border-line bg-surface p-2.5"
                  >
                    <div className="flex-1 pr-3 min-w-0">
                      <p className="font-semibold text-ink truncate">{item.product_name}</p>
                      <p className="font-mono text-xs text-ink-muted">
                        {item.variant_name} · {item.sku}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="font-mono font-medium text-ink">
                        {formatRupiah(item.price)}
                      </span>
                      <input
                        type="number"
                        min="1"
                        value={item.qty}
                        aria-label={`Jumlah ${item.product_name}`}
                        onChange={(e) =>
                          handleUpdateItemQty(item.variant_id, e.target.value)
                        }
                        className="w-14 rounded-xs border border-line bg-canvas p-1 text-center font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.variant_id)}
                        aria-label={`Hapus ${item.product_name}`}
                        className="rounded-xs p-1 text-ink-muted hover:text-status-danger-text"
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-sm border border-line bg-surface p-4 tabular-nums">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-sm border border-line bg-surface-muted p-3">
                <span className="text-xs font-semibold text-ink-muted block">Total Normal</span>
                <span className="mt-1 block font-mono text-sm font-bold text-ink">
                  {formatRupiah(normalTotalPrice)}
                </span>
              </div>
              <div className="rounded-sm border border-line bg-surface-muted p-3">
                <span className="text-xs font-semibold text-ink-muted block">Total HPP</span>
                <span className="mt-1 block font-mono text-sm font-bold text-ink">
                  {formatRupiah(totalCogs)}
                </span>
              </div>
              <div className="rounded-sm border border-accent/30 bg-accent-subtle/40 p-3">
                <label className="mb-1 block font-bold text-accent">Harga Paket *</label>
                <input
                  type="number"
                  required
                  value={formData.bundle_price}
                  onChange={(e) =>
                    setFormData({ ...formData, bundle_price: e.target.value })
                  }
                  className="ot-input py-1.5 font-mono text-xs font-bold tabular-nums"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-sm border border-line bg-surface-muted p-3">
              <ShieldCheck size={16} className="text-accent shrink-0" aria-hidden="true" />
              <span className="text-xs text-ink">{guardrailMessage}</span>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={saving || guardrailStatus === "danger"}
              loading={saving}
            >
              Simpan Paket
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

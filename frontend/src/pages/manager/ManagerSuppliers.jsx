import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Edit, Plus, RefreshCw, Search, XCircle } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import PageHeader from "../../components/ui/PageHeader";
import RowActions from "../../components/ui/RowActions";

export default function ManagerSuppliers() {
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [form, setForm] = useState({
    name: "",
    slug: "",
    country: "Japan",
    description: "",
    website: "",
    contact_email: "",
    contact_phone: "",
    logo_url: "",
  });
  const [submitting, setSubmitting] = useState(false);

  function loadSuppliers() {
    setLoading(true);
    api
      .get("/manager/suppliers")
      .then((res) => {
        setSuppliers(res.data?.data || []);
      })
      .catch((err) => {
        console.error(err);
        toast.error("Gagal memuat data merek & supplier");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadSuppliers();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        (s.name || "").toLowerCase().includes(q) ||
        (s.country || "").toLowerCase().includes(q) ||
        (s.contact_email || "").toLowerCase().includes(q) ||
        (s.slug || "").toLowerCase().includes(q)
    );
  }, [suppliers, search]);

  function handleOpenCreate() {
    setEditingSupplier(null);
    setForm({
      name: "",
      slug: "",
      country: "Japan",
      description: "",
      website: "",
      contact_email: "",
      contact_phone: "",
      logo_url: "",
    });
    setDrawerOpen(true);
  }

  function handleOpenEdit(s) {
    setEditingSupplier(s);
    setForm({
      name: s.name || "",
      slug: s.slug || "",
      country: s.country || "Japan",
      description: s.description || "",
      website: s.website || "",
      contact_email: s.contact_email || "",
      contact_phone: s.contact_phone || "",
      logo_url: s.logo_url || "",
    });
    setDrawerOpen(true);
  }

  function handleSave(e) {
    e.preventDefault();
    setSubmitting(true);
    const apiCall = editingSupplier
      ? api.put(`/manager/suppliers/${editingSupplier.id}`, form)
      : api.post("/manager/suppliers", form);

    apiCall
      .then(() => {
        toast.success(
          editingSupplier ? "Data merek diperbarui" : "Merek baru ditambahkan"
        );
        setDrawerOpen(false);
        loadSuppliers();
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || "Gagal menyimpan brand/supplier");
      })
      .finally(() => setSubmitting(false));
  }

  function handleToggleActive(s) {
    api
      .put(`/manager/suppliers/${s.id}`, { is_active: !s.is_active })
      .then(() => {
        toast.success(s.is_active ? "Merek dinonaktifkan" : "Merek diaktifkan");
        loadSuppliers();
      })
      .catch(() => toast.error("Gagal mengubah status aktif"));
  }

  const columns = [
    {
      key: "name",
      label: "Merek",
      render: (s) => (
        <div>
          <p className="font-semibold text-ink">{s.name}</p>
          {s.slug && <p className="font-mono text-xs text-ink-muted">{s.slug}</p>}
        </div>
      ),
    },
    {
      key: "country",
      label: "Negara",
      render: (s) => <span className="text-ink-secondary">{s.country || "-"}</span>,
    },
    {
      key: "contact_email",
      label: "Kontak",
      render: (s) => <span className="text-ink-secondary">{s.contact_email || "-"}</span>,
    },
    {
      key: "contact_phone",
      label: "Telepon",
      render: (s) => (
        <span className="font-mono text-ink-secondary tabular-nums">
          {s.contact_phone || "-"}
        </span>
      ),
    },
    {
      key: "products_count",
      label: "Jumlah Model",
      align: "right",
      render: (s) => (
        <span className="font-mono font-semibold text-ink">{s.products_count ?? 0}</span>
      ),
    },
    {
      key: "is_active",
      label: "Status",
      render: (s) => (
        <Badge tone={s.is_active ? "success" : "muted"}>
          {s.is_active ? "Aktif" : "Nonaktif"}
        </Badge>
      ),
    },
    {
      key: "actions",
      label: "",
      align: "right",
      render: (s) => (
        <RowActions
          items={[
            { label: "Edit merek", icon: Edit, onClick: () => handleOpenEdit(s) },
            {
              label: s.is_active ? "Nonaktifkan" : "Aktifkan",
              icon: s.is_active ? XCircle : CheckCircle2,
              danger: s.is_active,
              onClick: () => handleToggleActive(s),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Merek & Supplier"
        description="Daftar merek prinsipal dan kontak pemasok untuk katalog serta pengadaan PO."
        secondaryActions={
          <Button variant="secondary" onClick={loadSuppliers} title="Segarkan data">
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            <span>Segarkan</span>
          </Button>
        }
        action={
          <Button variant="primary" onClick={handleOpenCreate}>
            <Plus size={15} aria-hidden="true" />
            <span>Tambah Merek</span>
          </Button>
        }
      />

      <div className="relative max-w-sm">
        <Search
          size={14}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama merek, negara, atau email..."
          aria-label="Cari merek atau supplier"
          className="ot-input pl-9 text-xs"
        />
      </div>

      <DataTable
        columns={columns}
        rows={filtered}
        loading={loading}
        pageSize={25}
        onRowClick={handleOpenEdit}
      />

      <Drawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editingSupplier ? `Edit: ${editingSupplier.name}` : "Tambah Merek"}
        subtitle={editingSupplier ? "Perbarui profil & kontak pemasok" : "Daftarkan merek baru"}
      >
        <form id="supplier-form" onSubmit={handleSave} className="space-y-4 text-xs">
          <div>
            <label className="font-bold text-ink">Nama Merek / Perusahaan</label>
            <input
              type="text"
              placeholder="Contoh: Sony Cinema Line"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="ot-input mt-1 text-xs"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-ink">Slug</label>
              <input
                type="text"
                placeholder="sony"
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                className="ot-input mt-1 font-mono text-xs lowercase"
              />
            </div>
            <div>
              <label className="font-bold text-ink">Negara</label>
              <input
                type="text"
                placeholder="Japan"
                value={form.country}
                onChange={(e) => setForm({ ...form, country: e.target.value })}
                className="ot-input mt-1 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="font-medium text-ink-secondary">Deskripsi Singkat</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="ot-input mt-1 text-xs"
            />
          </div>

          <div>
            <label className="font-medium text-ink-secondary">Website</label>
            <input
              type="url"
              placeholder="https://example.com"
              value={form.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
              className="ot-input mt-1 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-medium text-ink-secondary">Email Kontak</label>
              <input
                type="email"
                placeholder="contact@brand.com"
                value={form.contact_email}
                onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                className="ot-input mt-1 text-xs"
              />
            </div>
            <div>
              <label className="font-medium text-ink-secondary">Telepon</label>
              <input
                type="text"
                placeholder="+81-3-xxx"
                value={form.contact_phone}
                onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
                className="ot-input mt-1 text-xs"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
            <Button type="button" variant="secondary" onClick={() => setDrawerOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Simpan
            </Button>
          </div>
        </form>
      </Drawer>
    </div>
  );
}

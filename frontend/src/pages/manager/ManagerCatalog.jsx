import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Edit,
  Plus,
  RefreshCw,
  Search,
  Tag,
  XCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import { formatRupiah } from "../../utils/format";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import Modal from "../../components/ui/Modal";
import PageHeader from "../../components/ui/PageHeader";
import ProductImage from "../../components/ui/ProductImage";
import RowActions from "../../components/ui/RowActions";

const DEFAULT_CATEGORIES = [
  "Cinema & Mirrorless Cameras",
  "Cinema & Prime Lenses",
  "Gimbals & Camera Stabilizers",
  "Studio & Cinema Lighting",
  "Wireless & Broadcast Audio",
  "Monitors & Field Recorders",
];

const AGING_META = {
  fresh: { label: "Segar", tone: "success" },
  slow_moving: { label: "Melambat", tone: "info" },
  aging: { label: "Menua", tone: "warning" },
  deadstock: { label: "Deadstock", tone: "danger" },
};

export default function ManagerCatalog() {
  const [items, setItems] = useState([]);
  const [brands, setBrands] = useState([]);
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [selectedBrand, setSelectedBrand] = useState("");
  const [selectedCat, setSelectedCat] = useState("");
  const [selectedAging, setSelectedAging] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("all");

  const [drawerProduct, setDrawerProduct] = useState(null);

  const [clearanceModalOpen, setClearanceModalOpen] = useState(false);
  const [clearanceTarget, setClearanceTarget] = useState(null);
  const [clearanceDiscount, setClearanceDiscount] = useState(15);
  const [clearanceNote, setClearanceNote] = useState("Promo Clearance Gudang");
  const [savingClearance, setSavingClearance] = useState(false);

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [productForm, setProductForm] = useState({
    name: "",
    subtitle: "",
    brand_id: "",
    category_id: "",
    series: "",
    origin_country: "Japan",
    base_price: "",
    warranty_months: 12,
    is_featured: false,
    is_active: true,
    image_url: "",
    description: "",
    sku: "",
    variant_name: "Standard Edition",
    color_finish: "Natural",
    cost_price: "",
    stock: 5,
  });

  const [variantModalOpen, setVariantModalOpen] = useState(false);
  const [targetProductForVariant, setTargetProductForVariant] = useState(null);
  const [editingVariant, setEditingVariant] = useState(null);
  const [variantForm, setVariantForm] = useState({
    sku: "",
    name: "",
    color_finish: "",
    price: "",
    cost_price: "",
    stock: 0,
    safety_stock: 2,
    weight_gram: 4500,
    is_active: true,
  });

  const [submitting, setSubmitting] = useState(false);

  function loadCatalogData() {
    setLoading(true);
    Promise.all([
      api.get("/manager/catalog/products"),
      api.get("/manager/suppliers"),
    ])
      .then(([itemsRes, brandsRes]) => {
        const rawProducts = itemsRes.data?.data || [];
        const rawBrands = brandsRes.data?.data || [];

        const normalizedItems = rawProducts.map((p) => {
          const rawVariants = p.tiers || p.variants || [];
          const mappedVariants = rawVariants.map((v) => {
            const vPrice = Number(v.price || 0);
            const vCogs = Number(v.cost_price || Math.round(vPrice * 0.7));
            const vStock = Number(v.stock ?? v.quota ?? 0);
            const marginPct =
              vPrice > 0 ? Number((((vPrice - vCogs) / vPrice) * 100).toFixed(1)) : 0;
            return {
              ...v,
              id: v.id,
              sku: v.sku_code || v.sku || v.tier_name || `SKU-${v.id}`,
              name: v.variant_name || v.name || v.tier_name || "Standard",
              color_finish: v.color_finish || "",
              cost_price: vCogs,
              price: vPrice,
              stock: vStock,
              safety_stock: Number(v.safety_stock || 2),
              margin_percent: marginPct,
              is_active: v.is_active !== false,
              aging_days: Number(v.aging_days || 0),
              aging_bucket: v.aging_bucket || "fresh",
              is_clearance_active: Boolean(v.is_clearance_active),
              discount_percent: Number(v.discount_percent || 0),
              clearance_price: v.clearance_price != null ? Number(v.clearance_price) : null,
              clearance_note: v.clearance_note || "",
            };
          });

          const totalStock = mappedVariants.reduce((sum, v) => sum + v.stock, 0);
          const brandName = p.brand_name || p.organizer || p.brand || "Focalpoint";
          const catName = p.category || DEFAULT_CATEGORIES[0];

          return {
            ...p,
            brand: brandName,
            brand_id: p.brand_id || brandName,
            category: catName,
            category_id: p.category_id || catName,
            subtitle:
              p.subtitle ||
              p.instrument_type ||
              (p.description ? p.description.slice(0, 72) : "Peralatan Produksi"),
            origin_country: p.origin_country || "Japan",
            warranty_months: Number(p.warranty_months || 12),
            base_price: Number(p.price || p.base_price || mappedVariants[0]?.price || 0),
            is_active: p.status !== "archived" && p.is_active !== false,
            variants: mappedVariants,
            total_stock: totalStock,
          };
        });

        const uniqueBrandNames = Array.from(
          new Set([
            ...rawBrands.map((b) => b.brand_specialization || b.name).filter(Boolean),
            ...normalizedItems.map((i) => i.brand).filter(Boolean),
          ])
        ).map((name) => ({ id: name, name }));

        const uniqueCategories = Array.from(
          new Set([
            ...DEFAULT_CATEGORIES,
            ...normalizedItems.map((i) => i.category).filter(Boolean),
          ])
        );

        setItems(normalizedItems);
        setBrands(uniqueBrandNames);
        setCategories(uniqueCategories);

        setDrawerProduct((prev) =>
          prev ? normalizedItems.find((it) => it.id === prev.id) || null : null
        );
      })
      .catch((err) => console.error("Error loading manager catalog:", err))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadCatalogData();
  }, []);

  // Ratakan produk × varian menjadi baris tabel datar
  const flatSkuRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = [];

    items.forEach((product) => {
      if (selectedBrand && String(product.brand) !== String(selectedBrand)) return;
      if (selectedCat && String(product.category) !== String(selectedCat)) return;
      if (selectedStatus === "active" && !product.is_active) return;
      if (selectedStatus === "inactive" && product.is_active) return;

      const variants = product.variants || [];
      if (variants.length === 0) {
        if (selectedAging) return;
        if (
          q &&
          !(product.name || "").toLowerCase().includes(q) &&
          !(product.brand || "").toLowerCase().includes(q)
        ) {
          return;
        }
        rows.push({
          rowId: `p-${product.id}`,
          product,
          variant: null,
          sku: product.sku_prefix || `PROD-${product.id}`,
          variantName: "Standar",
          cost_price: Math.round(product.base_price * 0.7),
          price: product.base_price,
          clearance_price: null,
          is_clearance_active: false,
          discount_percent: 0,
          margin_percent: 30,
          stock: 0,
          aging_bucket: "fresh",
          aging_days: 0,
        });
        return;
      }

      variants.forEach((v) => {
        if (selectedAging && v.aging_bucket !== selectedAging) return;
        if (
          q &&
          !(product.name || "").toLowerCase().includes(q) &&
          !(product.brand || "").toLowerCase().includes(q) &&
          !(v.sku || "").toLowerCase().includes(q) &&
          !(v.name || "").toLowerCase().includes(q)
        ) {
          return;
        }
        rows.push({
          rowId: `v-${v.id}`,
          product,
          variant: v,
          sku: v.sku,
          variantName: v.name,
          cost_price: v.cost_price,
          price: v.price,
          clearance_price: v.clearance_price,
          is_clearance_active: v.is_clearance_active,
          discount_percent: v.discount_percent,
          margin_percent: v.margin_percent,
          stock: v.stock,
          aging_bucket: v.aging_bucket,
          aging_days: v.aging_days,
        });
      });
    });

    return rows;
  }, [items, search, selectedBrand, selectedCat, selectedAging, selectedStatus]);

  function handleOpenClearance(product, variant) {
    setClearanceTarget({ product, variant });
    setClearanceDiscount(
      variant.is_clearance_active && variant.discount_percent > 0
        ? Math.round(variant.discount_percent)
        : 15
    );
    setClearanceNote(variant.clearance_note || "Promo Clearance Gudang");
    setClearanceModalOpen(true);
  }

  async function handleApplyClearance(e) {
    e.preventDefault();
    if (!clearanceTarget) return;
    setSavingClearance(true);
    try {
      const res = await api.post("/clearance/apply", {
        variant_id: clearanceTarget.variant.id,
        discount_percent: Number(clearanceDiscount),
        clearance_note: clearanceNote.trim() || "Promo Clearance Gudang",
      });
      toast.success(res.data?.message || "Harga clearance diterapkan");
      setClearanceModalOpen(false);
      loadCatalogData();
    } catch (err) {
      toast.error(err.response?.data?.message || "Gagal menerapkan harga clearance");
    } finally {
      setSavingClearance(false);
    }
  }

  async function handleRevokeClearance() {
    if (!clearanceTarget) return;
    setSavingClearance(true);
    try {
      const res = await api.post(`/clearance/revoke/${clearanceTarget.variant.id}`);
      toast.success(res.data?.message || "Harga clearance dibatalkan");
      setClearanceModalOpen(false);
      loadCatalogData();
    } catch (err) {
      toast.error(err.response?.data?.message || "Gagal membatalkan clearance");
    } finally {
      setSavingClearance(false);
    }
  }

  function handleOpenCreateProduct() {
    setEditingProduct(null);
    setProductForm({
      name: "",
      subtitle: "",
      brand_id: brands[0]?.id || "Sony Cinema Line",
      category_id: categories[0] || DEFAULT_CATEGORIES[0],
      series: "",
      origin_country: "Japan",
      base_price: "59999000",
      warranty_months: 12,
      is_featured: false,
      is_active: true,
      image_url: "",
      description: "",
      sku: `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
      variant_name: "Body Only",
      color_finish: "Black",
      cost_price: "45000000",
      stock: 5,
    });
    setProductModalOpen(true);
  }

  function handleOpenEditProduct(item) {
    setEditingProduct(item);
    setProductForm({
      name: item.name,
      subtitle: item.subtitle || "",
      brand_id: item.brand || item.brand_id || "",
      category_id: item.category || item.category_id || "",
      series: item.series || "",
      origin_country: item.origin_country || "Japan",
      base_price: String(item.base_price || 0),
      warranty_months: item.warranty_months || 12,
      is_featured: Boolean(item.is_featured),
      is_active: Boolean(item.is_active),
      image_url: item.image_url || "",
      description: item.description || "",
    });
    setProductModalOpen(true);
  }

  async function handleUploadProductImage(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.post("/uploads", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const uploadedUrl = res.data?.url;
      if (uploadedUrl) {
        setProductForm((prev) => ({ ...prev, image_url: uploadedUrl }));
        toast.success("Foto produk berhasil diunggah");
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Gagal mengunggah foto produk");
    } finally {
      setUploadingImage(false);
      e.target.value = "";
    }
  }

  function handleSaveProduct(e) {
    e.preventDefault();
    setSubmitting(true);
    const basePrice = Number(productForm.base_price || 0);
    const costPrice = Number(productForm.cost_price || Math.round(basePrice * 0.72));
    const stockNum = Number(productForm.stock || 5);

    const payload = {
      name: productForm.name,
      brand_name: productForm.brand_id,
      organizer: productForm.brand_id,
      category: productForm.category_id,
      instrument_type: productForm.subtitle || productForm.series || "Kamera & Lensa",
      description: productForm.description || productForm.subtitle,
      image_url: productForm.image_url,
      status: productForm.is_active ? "published" : "archived",
      tiers: editingProduct
        ? undefined
        : [
            {
              sku_code: productForm.sku,
              variant_name: productForm.variant_name,
              tier_name: productForm.variant_name,
              color_finish: productForm.color_finish,
              price: basePrice,
              cost_price: costPrice,
              stock: stockNum,
              quota: stockNum,
            },
          ],
    };

    const apiCall = editingProduct
      ? api.put(`/manager/catalog/products/${editingProduct.id}`, payload)
      : api.post("/manager/catalog/products", payload);

    apiCall
      .then(() => {
        toast.success(
          editingProduct ? "Produk berhasil diperbarui" : "Produk baru berhasil ditambahkan"
        );
        setProductModalOpen(false);
        loadCatalogData();
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || "Gagal menyimpan produk katalog");
      })
      .finally(() => setSubmitting(false));
  }

  function handleOpenAddVariant(product) {
    setTargetProductForVariant(product);
    setEditingVariant(null);
    setVariantForm({
      sku: `${(product.brand || "SKU").substring(0, 3).toUpperCase()}-${Math.floor(
        1000 + Math.random() * 9000
      )}`,
      name: "",
      color_finish: "",
      price: String(product.base_price || 0),
      cost_price: String(Math.round((product.base_price || 0) * 0.72)),
      stock: 5,
      safety_stock: 2,
      weight_gram: 4500,
      is_active: true,
    });
    setVariantModalOpen(true);
  }

  function handleOpenEditVariant(product, variant) {
    setTargetProductForVariant(product);
    setEditingVariant(variant);
    setVariantForm({
      sku: variant.sku,
      name: variant.name,
      color_finish: variant.color_finish || "",
      price: String(variant.price || 0),
      cost_price: String(variant.cost_price || 0),
      stock: variant.stock || 0,
      safety_stock: variant.safety_stock || 2,
      weight_gram: variant.weight_gram || 4500,
      is_active: Boolean(variant.is_active),
    });
    setVariantModalOpen(true);
  }

  function handleSaveVariant(e) {
    e.preventDefault();
    if (!targetProductForVariant) return;

    const priceNum = Number(variantForm.price);
    const cogsNum = Number(variantForm.cost_price);
    if (priceNum < cogsNum) {
      toast.error("Harga jual tidak boleh lebih rendah dari HPP (COGS).");
      return;
    }

    setSubmitting(true);
    const payload = {
      sku_code: variantForm.sku,
      variant_name: variantForm.name,
      tier_name: variantForm.name,
      color_finish: variantForm.color_finish,
      price: priceNum,
      cost_price: cogsNum,
      stock: Number(variantForm.stock),
      quota: Number(variantForm.stock),
      weight_gram: Number(variantForm.weight_gram || 4500),
    };

    const apiCall = editingVariant
      ? api.put(`/manager/catalog/variants/${editingVariant.id}`, payload)
      : api.post(`/manager/catalog/products/${targetProductForVariant.id}/variants`, payload);

    apiCall
      .then(() => {
        toast.success("SKU varian & harga berhasil disimpan");
        setVariantModalOpen(false);
        loadCatalogData();
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || "Gagal menyimpan SKU varian");
      })
      .finally(() => setSubmitting(false));
  }

  function handleToggleProductActive(item) {
    api
      .put(`/manager/catalog/products/${item.id}`, {
        status: item.is_active ? "archived" : "published",
      })
      .then(() => {
        toast.success(
          item.is_active ? "Produk dinonaktifkan" : "Produk diaktifkan kembali"
        );
        loadCatalogData();
      })
      .catch(() => toast.error("Gagal memperbarui status produk"));
  }

  const columns = [
    {
      key: "product",
      label: "Produk",
      render: (r) => (
        <div className="flex min-w-[220px] items-center gap-3">
          <ProductImage
            src={r.product.image_url}
            alt={r.product.name}
            category={r.product.category}
            brand={r.product.brand}
            className="h-10 w-10 shrink-0 rounded-sm border border-line"
            imgClassName="h-full w-full object-contain"
            iconSize={18}
            showBrandOnFallback={false}
          />
          <div className="min-w-0">
            <p className="font-semibold text-ink truncate">{r.product.name}</p>
            <p className="text-xs text-ink-muted font-mono truncate">
              {r.sku} · {r.product.brand}
              {r.variantName && r.variantName !== "Standard" ? ` · ${r.variantName}` : ""}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "category",
      label: "Kategori",
      render: (r) => <span className="text-ink-secondary">{r.product.category}</span>,
    },
    {
      key: "cost_price",
      label: "HPP",
      align: "right",
      render: (r) => <span className="font-mono text-ink-secondary">{formatRupiah(r.cost_price)}</span>,
    },
    {
      key: "price",
      label: "Harga Jual",
      align: "right",
      render: (r) =>
        r.is_clearance_active && r.clearance_price != null ? (
          <div>
            <span className="font-mono font-bold text-accent block">
              {formatRupiah(r.clearance_price)}
            </span>
            <span className="font-mono text-xs text-ink-muted line-through">
              {formatRupiah(r.price)}
            </span>
          </div>
        ) : (
          <span className="font-mono font-semibold text-ink">{formatRupiah(r.price)}</span>
        ),
    },
    {
      key: "margin",
      label: "Margin",
      align: "right",
      render: (r) => <span className="font-mono text-ink">{r.margin_percent}%</span>,
    },
    {
      key: "stock",
      label: "Stok",
      align: "right",
      render: (r) => (
        <span className={`font-mono font-semibold ${r.stock <= 0 ? "text-status-danger-text" : "text-ink"}`}>
          {r.stock}
        </span>
      ),
    },
    {
      key: "aging",
      label: "Umur Stok",
      render: (r) => {
        const meta = AGING_META[r.aging_bucket] || AGING_META.fresh;
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={meta.tone}>{meta.label}</Badge>
            {r.is_clearance_active && <Badge tone="accent">Clearance</Badge>}
            {!r.product.is_active && <Badge tone="muted">Nonaktif</Badge>}
          </div>
        );
      },
    },
    {
      key: "actions",
      label: "",
      align: "right",
      render: (r) => (
        <RowActions
          items={[
            {
              label: "Atur harga & stok",
              icon: Edit,
              hidden: !r.variant,
              onClick: () => handleOpenEditVariant(r.product, r.variant),
            },
            {
              label: "Atur clearance",
              icon: Tag,
              hidden: !r.variant,
              onClick: () => handleOpenClearance(r.product, r.variant),
            },
            {
              label: r.product.is_active ? "Nonaktifkan produk" : "Aktifkan produk",
              icon: r.product.is_active ? XCircle : CheckCircle2,
              danger: r.product.is_active,
              onClick: () => handleToggleProductActive(r.product),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Master Katalog"
        description="Daftar SKU produk, HPP, harga jual, margin, stok, dan pengaturan promo clearance."
        secondaryActions={
          <Button variant="secondary" onClick={loadCatalogData} title="Segarkan data">
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            <span>Segarkan</span>
          </Button>
        }
        action={
          <Button variant="primary" onClick={handleOpenCreateProduct}>
            <Plus size={15} aria-hidden="true" />
            <span>Tambah Produk</span>
          </Button>
        }
      />

      {/* Filter 1 Baris */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama produk, SKU, atau brand..."
            aria-label="Cari nama produk, SKU, atau brand"
            className="ot-input pl-9 text-xs"
          />
        </div>

        <select
          value={selectedBrand}
          onChange={(e) => setSelectedBrand(e.target.value)}
          aria-label="Filter merek"
          className="ot-input text-xs"
        >
          <option value="">Semua Brand</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <select
          value={selectedCat}
          onChange={(e) => setSelectedCat(e.target.value)}
          aria-label="Filter kategori"
          className="ot-input text-xs"
        >
          <option value="">Semua Kategori</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={selectedAging}
          onChange={(e) => setSelectedAging(e.target.value)}
          aria-label="Filter umur stok"
          className="ot-input text-xs"
        >
          <option value="">Semua Umur Stok</option>
          <option value="fresh">Segar</option>
          <option value="slow_moving">Melambat</option>
          <option value="aging">Menua</option>
          <option value="deadstock">Deadstock</option>
        </select>

        <select
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value)}
          aria-label="Filter status produk"
          className="ot-input text-xs"
        >
          <option value="all">Semua Status</option>
          <option value="active">Aktif</option>
          <option value="inactive">Nonaktif</option>
        </select>
      </div>

      {/* Tabel Datar 1 Baris = 1 SKU Varian */}
      <DataTable
        columns={columns}
        rows={flatSkuRows}
        rowKey={(r) => r.rowId}
        loading={loading}
        pageSize={25}
        onRowClick={(r) => setDrawerProduct(r.product)}
      />

      {/* Drawer Detail Produk */}
      <Drawer
        isOpen={Boolean(drawerProduct)}
        onClose={() => setDrawerProduct(null)}
        title={drawerProduct?.name || "Detail Produk"}
        subtitle={
          drawerProduct
            ? `${drawerProduct.brand} · ${drawerProduct.category}`
            : ""
        }
        footer={
          drawerProduct && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                variant="secondary"
                onClick={() => handleToggleProductActive(drawerProduct)}
              >
                {drawerProduct.is_active ? "Nonaktifkan Model" : "Aktifkan Model"}
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  onClick={() => handleOpenEditProduct(drawerProduct)}
                >
                  Edit Model
                </Button>
                <Button
                  variant="primary"
                  onClick={() => handleOpenAddVariant(drawerProduct)}
                >
                  Tambah Varian
                </Button>
              </div>
            </div>
          )
        }
      >
        {drawerProduct && (
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-md border border-line bg-surface-muted p-4">
              <div>
                <span className="text-ink-muted block">Status Model</span>
                <div className="mt-1">
                  <Badge tone={drawerProduct.is_active ? "success" : "muted"}>
                    {drawerProduct.is_active ? "Aktif" : "Nonaktif"}
                  </Badge>
                </div>
              </div>
              <div>
                <span className="text-ink-muted block">Total Stok</span>
                <span className="mt-1 block font-mono text-sm font-bold text-ink tabular-nums">
                  {drawerProduct.total_stock} unit
                </span>
              </div>
              <div>
                <span className="text-ink-muted block">Garansi Merek</span>
                <span className="mt-1 block font-medium text-ink">
                  {drawerProduct.warranty_months || 12} bulan
                </span>
              </div>
              <div>
                <span className="text-ink-muted block">Harga Dasar</span>
                <span className="mt-1 block font-mono font-bold text-ink tabular-nums">
                  {formatRupiah(drawerProduct.base_price)}
                </span>
              </div>
            </div>

            {drawerProduct.description && (
              <div>
                <h3 className="font-display text-sm font-bold text-ink mb-1">Deskripsi</h3>
                <p className="text-xs leading-relaxed text-ink-secondary whitespace-pre-line">
                  {drawerProduct.description}
                </p>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-display text-sm font-bold text-ink">
                  Daftar Varian SKU ({drawerProduct.variants?.length || 0})
                </h3>
              </div>

              <div className="space-y-2.5">
                {(drawerProduct.variants || []).map((v) => {
                  const agingMeta = AGING_META[v.aging_bucket] || AGING_META.fresh;
                  return (
                    <div
                      key={v.id}
                      className="rounded-md border border-line bg-surface p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-ink">{v.name}</p>
                          <p className="font-mono text-xs text-ink-muted">{v.sku}</p>
                        </div>
                        <Badge tone={agingMeta.tone}>{agingMeta.label}</Badge>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-1 text-xs tabular-nums">
                        <div>
                          <span className="text-ink-muted block">HPP</span>
                          <span className="font-mono font-medium text-ink">
                            {formatRupiah(v.cost_price)}
                          </span>
                        </div>
                        <div>
                          <span className="text-ink-muted block">Harga Jual</span>
                          <span className="font-mono font-bold text-ink">
                            {formatRupiah(
                              v.is_clearance_active && v.clearance_price != null
                                ? v.clearance_price
                                : v.price
                            )}
                          </span>
                        </div>
                        <div>
                          <span className="text-ink-muted block">Stok</span>
                          <span className="font-mono font-bold text-ink">{v.stock}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 border-t border-line pt-2">
                        <Button
                          variant="secondary"
                          onClick={() => handleOpenEditVariant(drawerProduct, v)}
                        >
                          Atur Harga
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => handleOpenClearance(drawerProduct, v)}
                        >
                          Atur Clearance
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {/* Modal Tambah / Edit Produk */}
      <Modal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        title={editingProduct ? `Edit Model: ${editingProduct.name}` : "Tambah Produk Baru"}
        size="lg"
      >
        <form onSubmit={handleSaveProduct} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="font-bold text-ink">Nama Produk</label>
              <input
                type="text"
                placeholder="Contoh: Sony FX3 Cinema Line Camera Body"
                value={productForm.name}
                onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                className="ot-input mt-1 text-xs"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label className="font-medium text-ink-secondary">Sub-Judul / Spesifikasi Singkat</label>
              <input
                type="text"
                placeholder="Contoh: Full-Frame 12MP, 4K 120p"
                value={productForm.subtitle}
                onChange={(e) => setProductForm({ ...productForm, subtitle: e.target.value })}
                className="ot-input mt-1 text-xs"
              />
            </div>

            <div>
              <label className="font-bold text-ink">Merek</label>
              <select
                value={productForm.brand_id}
                onChange={(e) => setProductForm({ ...productForm, brand_id: e.target.value })}
                className="ot-input mt-1 text-xs"
                required
              >
                <option value="">-- Pilih Merek --</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-bold text-ink">Kategori</label>
              <select
                value={productForm.category_id}
                onChange={(e) => setProductForm({ ...productForm, category_id: e.target.value })}
                className="ot-input mt-1 text-xs"
                required
              >
                <option value="">-- Pilih Kategori --</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-bold text-ink">Harga Jual Dasar (IDR)</label>
              <input
                type="number"
                value={productForm.base_price}
                onChange={(e) => setProductForm({ ...productForm, base_price: e.target.value })}
                className="ot-input mt-1 font-mono text-xs tabular-nums"
                required
              />
            </div>

            <div>
              <label className="font-medium text-ink-secondary">Garansi Merek (Bulan)</label>
              <input
                type="number"
                value={productForm.warranty_months}
                onChange={(e) =>
                  setProductForm({ ...productForm, warranty_months: e.target.value })
                }
                className="ot-input mt-1 text-xs tabular-nums"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="font-medium text-ink-secondary block mb-1.5">
                Foto Produk (JPG, PNG, atau WebP, maks. 5 MB)
              </label>
              <div className="flex flex-wrap items-center gap-4 rounded-sm border border-line bg-surface-muted/50 p-3">
                <ProductImage
                  src={productForm.image_url}
                  alt={productForm.name || "Pratinjau foto produk"}
                  category={productForm.category_id}
                  brand={productForm.brand_id}
                  className="h-20 w-20 shrink-0 rounded-sm border border-line"
                  imgClassName="h-full w-full object-contain"
                  iconSize={26}
                  showBrandOnFallback={false}
                />
                <div className="flex-1 space-y-2 min-w-[200px]">
                  <input
                    type="file"
                    accept="image/webp,image/png,image/jpeg"
                    onChange={handleUploadProductImage}
                    disabled={uploadingImage}
                    className="block w-full text-xs text-ink file:mr-3 file:rounded-sm file:border file:border-line file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-ink hover:file:bg-surface-muted"
                  />
                  <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                    <span className="truncate font-mono">
                      {uploadingImage
                        ? "Mengunggah foto..."
                        : productForm.image_url || "Belum ada foto (tampilkan placeholder kategori)"}
                    </span>
                    {productForm.image_url && (
                      <button
                        type="button"
                        onClick={() => setProductForm({ ...productForm, image_url: "" })}
                        className="shrink-0 font-semibold text-status-danger-text hover:underline"
                      >
                        Hapus foto
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {!editingProduct && (
              <div className="grid grid-cols-1 gap-3 rounded-sm border border-line bg-surface-muted p-3.5 sm:col-span-2 sm:grid-cols-3">
                <div>
                  <label className="font-medium text-ink-secondary">Kode SKU</label>
                  <input
                    type="text"
                    value={productForm.sku}
                    onChange={(e) => setProductForm({ ...productForm, sku: e.target.value })}
                    className="ot-input mt-1 font-mono text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="font-medium text-ink-secondary">Nama Varian</label>
                  <input
                    type="text"
                    value={productForm.variant_name}
                    onChange={(e) =>
                      setProductForm({ ...productForm, variant_name: e.target.value })
                    }
                    className="ot-input mt-1 text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="font-medium text-ink-secondary">HPP Awal (IDR)</label>
                  <input
                    type="number"
                    value={productForm.cost_price}
                    onChange={(e) =>
                      setProductForm({ ...productForm, cost_price: e.target.value })
                    }
                    className="ot-input mt-1 font-mono text-xs tabular-nums"
                    required
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setProductModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Simpan Produk
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Tambah / Edit Varian */}
      <Modal
        open={variantModalOpen && Boolean(targetProductForVariant)}
        onClose={() => setVariantModalOpen(false)}
        title={editingVariant ? "Atur Harga & SKU Varian" : "Tambah Varian Baru"}
        size="md"
      >
        {targetProductForVariant && (
          <form onSubmit={handleSaveVariant} className="space-y-4 text-xs">
            <p className="text-xs font-medium text-ink-secondary">{targetProductForVariant.name}</p>

            <div>
              <label className="font-bold text-ink">Kode Unik SKU</label>
              <input
                type="text"
                value={variantForm.sku}
                onChange={(e) => setVariantForm({ ...variantForm, sku: e.target.value })}
                className="ot-input mt-1 font-mono text-xs uppercase"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-ink">Nama Varian</label>
                <input
                  type="text"
                  value={variantForm.name}
                  onChange={(e) => setVariantForm({ ...variantForm, name: e.target.value })}
                  className="ot-input mt-1 text-xs"
                  required
                />
              </div>
              <div>
                <label className="font-medium text-ink-secondary">Warna / Mount</label>
                <input
                  type="text"
                  value={variantForm.color_finish}
                  onChange={(e) =>
                    setVariantForm({ ...variantForm, color_finish: e.target.value })
                  }
                  className="ot-input mt-1 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-sm border border-line bg-surface-muted p-3.5">
              <div>
                <label className="font-bold text-ink">Harga Pokok HPP</label>
                <input
                  type="number"
                  value={variantForm.cost_price}
                  onChange={(e) =>
                    setVariantForm({ ...variantForm, cost_price: e.target.value })
                  }
                  className="ot-input mt-1 font-mono text-xs tabular-nums"
                  required
                />
              </div>
              <div>
                <label className="font-bold text-ink">Harga Jual</label>
                <input
                  type="number"
                  value={variantForm.price}
                  onChange={(e) => setVariantForm({ ...variantForm, price: e.target.value })}
                  className="ot-input mt-1 font-mono text-xs font-bold tabular-nums"
                  required
                />
              </div>
              <div className="col-span-2 flex items-center justify-between pt-1 text-xs tabular-nums">
                <span className="text-ink-secondary">Estimasi Margin:</span>
                {Number(variantForm.price) > 0 ? (
                  <span
                    className={`font-bold ${
                      Number(variantForm.price) < Number(variantForm.cost_price)
                        ? "text-status-danger-text"
                        : "text-status-success-text"
                    }`}
                  >
                    {(
                      ((Number(variantForm.price) - Number(variantForm.cost_price)) /
                        Number(variantForm.price)) *
                      100
                    ).toFixed(1)}
                    % ({formatRupiah(Number(variantForm.price) - Number(variantForm.cost_price))})
                  </span>
                ) : (
                  <span>0%</span>
                )}
              </div>
            </div>

            {!editingVariant && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-medium text-ink-secondary">Stok Awal</label>
                  <input
                    type="number"
                    value={variantForm.stock}
                    onChange={(e) => setVariantForm({ ...variantForm, stock: e.target.value })}
                    className="ot-input mt-1 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="font-medium text-ink-secondary">Safety Stock</label>
                  <input
                    type="number"
                    value={variantForm.safety_stock}
                    onChange={(e) =>
                      setVariantForm({ ...variantForm, safety_stock: e.target.value })
                    }
                    className="ot-input mt-1 text-xs tabular-nums"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setVariantModalOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" variant="primary" loading={submitting}>
                Simpan Varian
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Atur Harga Clearance (Guardrail HPP) */}
      <Modal
        open={clearanceModalOpen && Boolean(clearanceTarget)}
        onClose={() => setClearanceModalOpen(false)}
        title="Atur Harga Clearance"
        subtitle={
          clearanceTarget ? `${clearanceTarget.product.name} (${clearanceTarget.variant.sku})` : ""
        }
        size="md"
      >
        {clearanceTarget &&
          (() => {
            const v = clearanceTarget.variant;
            const normalPrice = Number(v.price || 0);
            const cogs = Number(v.cost_price || 0);
            const promoPrice = Math.round(
              normalPrice * (1 - Number(clearanceDiscount || 0) / 100)
            );
            const marginPerUnit = promoPrice - cogs;
            const marginPct = promoPrice > 0 ? (marginPerUnit / promoPrice) * 100 : 0;
            const belowCogs = cogs > 0 && promoPrice < cogs;
            const lowMarginWarn = !belowCogs && marginPct <= 5;
            return (
              <form onSubmit={handleApplyClearance} className="space-y-4 text-xs tabular-nums">
                <div className="grid grid-cols-2 gap-3 rounded-sm border border-line bg-surface-muted p-3.5">
                  <div>
                    <span className="text-ink-muted block">Harga Normal</span>
                    <span className="font-mono text-sm font-bold text-ink">
                      {formatRupiah(normalPrice)}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-muted block">HPP (COGS)</span>
                    <span className="font-mono text-sm font-bold text-ink">
                      {formatRupiah(cogs)}
                    </span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="clearance-discount-range" className="font-bold text-ink">
                      Persentase Diskon
                    </label>
                    <span className="font-mono font-bold text-accent">{clearanceDiscount}%</span>
                  </div>
                  <input
                    id="clearance-discount-range"
                    type="range"
                    min="1"
                    max="80"
                    step="1"
                    value={clearanceDiscount}
                    onChange={(e) => setClearanceDiscount(Number(e.target.value))}
                    className="w-full accent-[var(--color-accent)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-sm border border-line bg-surface p-3.5">
                  <div>
                    <span className="text-ink-muted block">Harga Promo</span>
                    <span
                      className={`font-mono text-base font-bold ${
                        belowCogs ? "text-status-danger-text" : "text-accent"
                      }`}
                    >
                      {formatRupiah(promoPrice)}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-muted block">Margin per Unit</span>
                    <span
                      className={`font-mono text-sm font-bold ${
                        belowCogs
                          ? "text-status-danger-text"
                          : lowMarginWarn
                            ? "text-status-warning-text"
                            : "text-status-success-text"
                      }`}
                    >
                      {formatRupiah(marginPerUnit)} ({marginPct.toFixed(1)}%)
                    </span>
                  </div>
                </div>

                {belowCogs && (
                  <div className="rounded-sm border border-status-danger-border bg-status-danger-bg p-3 text-status-danger-text font-semibold flex items-center gap-2">
                    <AlertTriangle size={15} className="shrink-0" aria-hidden="true" />
                    <span>
                      Harga promo di bawah HPP ({formatRupiah(cogs)}). Kurangi persentase diskon.
                    </span>
                  </div>
                )}
                {lowMarginWarn && (
                  <div className="rounded-sm border border-status-warning-border bg-status-warning-bg p-3 text-status-warning-text font-semibold flex items-center gap-2">
                    <AlertTriangle size={15} className="shrink-0" aria-hidden="true" />
                    <span>Margin di bawah batas aman 5% (mendekati impas).</span>
                  </div>
                )}

                <div>
                  <label htmlFor="clearance-note-input" className="block font-bold text-ink mb-1">
                    Catatan Promo (Opsional)
                  </label>
                  <input
                    id="clearance-note-input"
                    type="text"
                    value={clearanceNote}
                    onChange={(e) => setClearanceNote(e.target.value)}
                    className="ot-input text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                  {v.is_clearance_active ? (
                    <Button
                      type="button"
                      variant="danger"
                      disabled={savingClearance}
                      onClick={handleRevokeClearance}
                    >
                      Batalkan Clearance
                    </Button>
                  ) : (
                    <div />
                  )}
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setClearanceModalOpen(false)}
                    >
                      Batal
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={belowCogs || savingClearance}
                      loading={savingClearance}
                    >
                      Terapkan Clearance
                    </Button>
                  </div>
                </div>
              </form>
            );
          })()}
      </Modal>
    </div>
  );
}

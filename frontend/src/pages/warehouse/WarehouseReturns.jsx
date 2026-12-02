import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Barcode, CheckCircle2, Eye, PackageCheck, RefreshCw, Search } from "lucide-react";
import api from "../../api";
import { errorMessage, formatDateTime } from "../../utils/format";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import EmptyState from "../../components/ui/EmptyState";
import PageHeader from "../../components/ui/PageHeader";
import RowActions from "../../components/ui/RowActions";
import { useConfirm } from "../../components/ui/ConfirmDialog";

export default function WarehouseReturns() {
  const confirm = useConfirm();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [filterTab, setFilterTab] = useState("approved");

  const [drawerItem, setDrawerItem] = useState(null);
  const [serialNumber, setSerialNumber] = useState("");
  const [receivedNote, setReceivedNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function fetchQueue() {
    setLoading(true);
    setError(null);
    api
      .get("/returns/warehouse/queue")
      .then((res) => setItems(res.data?.data || []))
      .catch(() => {
        setError("Gagal memuat antrean penerimaan barang retur.");
        setItems([]);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    fetchQueue();
  }, []);

  function openDrawer(item) {
    setDrawerItem(item);
    setSerialNumber("");
    setReceivedNote("Unit fisik telah diterima gudang pusat dan stok dipulihkan.");
  }

  async function handleConfirmReceive(e) {
    e.preventDefault();
    if (!drawerItem) return;

    const ok = await confirm({
      title: "Terima Fisik Retur & Pulihkan Stok?",
      message: `Klaim ${drawerItem.return_number} (${drawerItem.product_name}) akan menambah stok +1 unit dan diteruskan ke Finance untuk pencairan dana.`,
      confirmText: "Terima & Restock",
    });
    if (!ok) return;

    setSubmitting(true);
    try {
      const res = await api.post(`/returns/${drawerItem.id}/receive`, {
        serial_number: serialNumber.trim() || undefined,
        received_note: receivedNote.trim(),
      });
      toast.success(res.data?.message || "Barang retur diterima & stok dipulihkan.");
      setDrawerItem(null);
      fetchQueue();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal menerima fisik retur"));
    } finally {
      setSubmitting(false);
    }
  }

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      const matchTab =
        filterTab === "all" ||
        (filterTab === "approved" && it.status === "approved") ||
        (filterTab === "received" && it.status !== "approved");
      const matchSearch =
        !q ||
        it.return_number?.toLowerCase().includes(q) ||
        it.invoice_code?.toLowerCase().includes(q) ||
        it.product_name?.toLowerCase().includes(q);
      return matchTab && matchSearch;
    });
  }, [items, filterTab, search]);

  const columns = [
    {
      key: "return_number",
      header: "RMA & Waktu (WIB)",
      render: (item) => (
        <div>
          <p className="font-mono font-bold text-ink">{item.return_number}</p>
          <p className="text-xs text-ink-secondary tabular-nums">
            {formatDateTime(item.created_at)}
          </p>
        </div>
      ),
    },
    {
      key: "invoice_code",
      header: "Invoice & Pelanggan",
      render: (item) => (
        <div>
          <p className="font-mono font-bold text-ink">{item.invoice_code}</p>
          <p className="text-xs text-ink-secondary">{item.customer_name || "Pelanggan"}</p>
        </div>
      ),
    },
    {
      key: "product_name",
      header: "Produk & Varian",
      render: (item) => (
        <div>
          <p className="font-semibold text-ink">{item.product_name}</p>
          <p className="text-xs text-ink-secondary">{item.variant_name || "-"}</p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "center",
      render: (item) =>
        item.status === "approved" ? (
          <Badge tone="warning">Menunggu Paket</Badge>
        ) : (
          <Badge tone="success">Diterima &amp; Restocked</Badge>
        ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (item) => (
        <RowActions
          items={[
            { label: "Lihat Detail", icon: Eye, onClick: () => openDrawer(item) },
            {
              label: "Terima & Restock",
              icon: PackageCheck,
              hidden: item.status !== "approved",
              onClick: () => openDrawer(item),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6 pb-6">
      <PageHeader
        title="Penerimaan Retur Gudang"
        description="Inspeksi fisik unit retur yang disetujui Toko, pulihkan stok, dan teruskan ke Finance."
        action={
          <Button variant="secondary" size="sm" onClick={fetchQueue} disabled={loading}>
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            Muat Ulang
          </Button>
        }
      />

      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "approved", label: "Menunggu Paket Fisik" },
            { id: "received", label: "Telah Diterima" },
            { id: "all", label: `Semua (${items.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`rounded-sm px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                filterTab === tab.id
                  ? "bg-ink text-canvas"
                  : "border border-line bg-surface text-ink-secondary hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            size={14}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari RMA, invoice, produk..."
            aria-label="Cari penerimaan retur"
            className="w-full rounded-sm border border-line bg-surface py-2 pl-9 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
          />
        </div>
      </div>

      {error && !loading ? (
        <div className="rounded-md border border-status-danger/30 bg-status-danger-bg p-6 text-center space-y-3">
          <p className="text-xs font-semibold text-status-danger-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={fetchQueue}>
            Coba lagi
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          rows={filteredItems}
          loading={loading}
          pageSize={25}
          onRowClick={openDrawer}
          emptyState={
            <EmptyState
              icon={CheckCircle2}
              title="Tidak ada paket retur menunggu"
              description="Semua paket retur pada filter ini sudah diproses."
            />
          }
        />
      )}

      <Drawer
        isOpen={Boolean(drawerItem)}
        onClose={() => setDrawerItem(null)}
        title={`Klaim ${drawerItem?.return_number || ""}`}
        subtitle={drawerItem?.invoice_code}
      >
        {drawerItem && (
          <div className="space-y-4 text-xs">
            <div className="rounded-sm border border-line bg-surface-muted p-4 space-y-2">
              <p className="font-bold text-ink">{drawerItem.product_name}</p>
              <p className="text-ink-secondary">Varian: {drawerItem.variant_name || "-"}</p>
              <p className="text-ink-secondary">
                Persetujuan Toko ({drawerItem.reviewer_name || "Staf Toko"}):{" "}
                <span className="text-ink">{drawerItem.review_note || "-"}</span>
              </p>
            </div>

            {drawerItem.status === "approved" ? (
              <form onSubmit={handleConfirmReceive} className="space-y-4 border-t border-line pt-4">
                <div>
                  <label htmlFor="ret-sn" className="mb-1 block font-bold text-ink">
                    Nomor Seri Fisik Unit (Opsional)
                  </label>
                  <div className="relative">
                    <Barcode
                      size={15}
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
                      aria-hidden="true"
                    />
                    <input
                      id="ret-sn"
                      type="text"
                      value={serialNumber}
                      onChange={(e) => setSerialNumber(e.target.value)}
                      placeholder="SN-..."
                      className="ot-input pl-10 font-mono text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="ret-note" className="mb-1 block font-bold text-ink">
                    Catatan Inspeksi Gudang *
                  </label>
                  <textarea
                    id="ret-note"
                    rows={3}
                    required
                    value={receivedNote}
                    onChange={(e) => setReceivedNote(e.target.value)}
                    className="ot-input text-xs"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <Button type="button" variant="secondary" size="sm" onClick={() => setDrawerItem(null)}>
                    Tutup
                  </Button>
                  <Button type="submit" variant="primary" size="sm" loading={submitting}>
                    <PackageCheck size={14} aria-hidden="true" />
                    Terima &amp; Restock
                  </Button>
                </div>
              </form>
            ) : (
              <div className="rounded-sm border border-line p-4 space-y-1">
                <p className="font-bold text-status-success">Diterima &amp; Restocked</p>
                <p className="text-ink-secondary">
                  Oleh {drawerItem.receiver_name || "Gudang"} pada{" "}
                  {formatDateTime(drawerItem.received_at)}
                </p>
                <p className="text-ink">{drawerItem.received_note || "-"}</p>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}

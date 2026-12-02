import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { CheckCircle2, Eye, RefreshCw, XCircle } from "lucide-react";
import api from "../../api";
import { errorMessage, formatDate, formatRupiah } from "../../utils/format";
import { getPoStatusMeta } from "../../utils/poStatus";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import PageHeader from "../../components/ui/PageHeader";
import RowActions from "../../components/ui/RowActions";
import PrintPdfButton from "../oas/PrintPdfButton";

export default function PoApproval() {
  const [pos, setPos] = useState([]);
  const [loading, setLoading] = useState(true);
  // Default filter menampilkan yang perlu ditindak terlebih dahulu
  const [statusFilter, setStatusFilter] = useState("pending");
  const [selectedPo, setSelectedPo] = useState(null);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    loadPurchaseOrders();
  }, []);

  async function loadPurchaseOrders() {
    setLoading(true);
    try {
      const res = await api.get("/po");
      const rawList = res.data?.data || [];
      const mapped = rawList.map((po) => ({
        ...po,
        supplier_name: po.supplier?.name || po.supplier_name || "Pemasok",
        created_by: po.requester?.name || po.created_by || "Staf Gudang",
        items_count: po.items?.length || 1,
        total_amount: Number(po.total_cost || po.total_amount || 0),
        items: po.items || [
          {
            id: po.id,
            product_name: po.product?.name || "Peralatan Kamera",
            sku: po.tier?.sku_code || po.tier?.tier_name || "-",
            variant_name: po.tier?.variant_name || po.tier?.tier_name || "Standard",
            qty_ordered: po.quantity || 1,
            unit_cost: Number(po.unit_cost || 0),
            subtotal: Number(po.total_cost || 0),
          },
        ],
      }));
      setPos(mapped);
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memuat daftar Purchase Order"));
    } finally {
      setLoading(false);
    }
  }

  async function handleApproveOrReject(poId, action) {
    setProcessing(true);
    try {
      const res =
        action === "approve"
          ? await api.post(`/po/${poId}/approve`)
          : await api.post(`/po/${poId}/reject`, {
              reason: "Ditolak oleh Manajer",
            });
      toast.success(res.data?.message || "Purchase Order diperbarui");
      setSelectedPo(null);
      await loadPurchaseOrders();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memproses persetujuan PO"));
    } finally {
      setProcessing(false);
    }
  }

  const filteredPos = useMemo(() => {
    return pos.filter((p) => {
      const meta = getPoStatusMeta(p.status);
      if (statusFilter === "all") return true;
      if (statusFilter === "pending") return meta.isPending;
      return String(p.status || "").toLowerCase() === statusFilter;
    });
  }, [pos, statusFilter]);

  const columns = [
    {
      key: "po_number",
      label: "No. PO",
      render: (po) => <span className="font-mono font-semibold text-ink">{po.po_number}</span>,
    },
    {
      key: "supplier_name",
      label: "Supplier",
      render: (po) => (
        <div>
          <p className="font-semibold text-ink">{po.supplier_name}</p>
          <p className="text-xs text-ink-muted">Oleh: {po.created_by}</p>
        </div>
      ),
    },
    {
      key: "created_at",
      label: "Tanggal",
      render: (po) => <span className="text-ink-secondary">{formatDate(po.created_at)}</span>,
    },
    {
      key: "quantity",
      label: "Qty",
      align: "right",
      render: (po) => (
        <span className="font-mono">{po.quantity || po.items_count} unit</span>
      ),
    },
    {
      key: "total_amount",
      label: "Total",
      align: "right",
      render: (po) => (
        <span className="font-mono font-semibold text-ink">
          {formatRupiah(po.total_amount)}
        </span>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (po) => {
        const meta = getPoStatusMeta(po.status);
        return <Badge tone={meta.tone}>{meta.label}</Badge>;
      },
    },
    {
      key: "actions",
      label: "",
      align: "right",
      render: (po) => {
        const meta = getPoStatusMeta(po.status);
        return (
          <RowActions
            items={[
              {
                label: meta.isPending ? "Periksa & otorisasi" : "Lihat detail",
                icon: Eye,
                onClick: () => setSelectedPo(po),
              },
              {
                label: "Setujui PO",
                icon: CheckCircle2,
                hidden: !meta.isPending,
                onClick: () => handleApproveOrReject(po.id, "approve"),
              },
              {
                label: "Tolak PO",
                icon: XCircle,
                danger: true,
                hidden: !meta.isPending,
                onClick: () => handleApproveOrReject(po.id, "reject"),
              },
            ]}
          />
        );
      },
    },
  ];

  const selectedMeta = selectedPo ? getPoStatusMeta(selectedPo.status) : null;

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Persetujuan PO"
        description="Tinjau dan setujui pengajuan Purchase Order restock ke supplier."
        secondaryActions={
          <Button variant="secondary" onClick={loadPurchaseOrders}>
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            <span>Segarkan</span>
          </Button>
        }
      />

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter status PO">
        {[
          { id: "pending", label: "Menunggu Persetujuan" },
          { id: "approved", label: "Disetujui" },
          { id: "paid", label: "Dibayar" },
          { id: "received", label: "Diterima" },
          { id: "all", label: "Semua" },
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
        rows={filteredPos}
        loading={loading}
        pageSize={25}
        onRowClick={setSelectedPo}
      />

      <Drawer
        isOpen={Boolean(selectedPo)}
        onClose={() => setSelectedPo(null)}
        title={selectedPo?.po_number || "Detail Purchase Order"}
        subtitle={selectedPo ? `Supplier: ${selectedPo.supplier_name}` : ""}
        footer={
          selectedPo && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <PrintPdfButton type="po" refId={selectedPo.id} label="Cetak PDF PO" className="mr-auto" />
              {selectedMeta?.isPending && (
              <>
              <Button
                variant="danger"
                disabled={processing}
                onClick={() => handleApproveOrReject(selectedPo.id, "reject")}
              >
                <XCircle size={14} aria-hidden="true" />
                <span>Tolak PO</span>
              </Button>
              <Button
                variant="primary"
                disabled={processing}
                loading={processing}
                onClick={() => handleApproveOrReject(selectedPo.id, "approve")}
              >
                <CheckCircle2 size={14} aria-hidden="true" />
                <span>Setujui PO</span>
              </Button>
              </>
              )}
            </div>
          )
        }
      >
        {selectedPo && selectedMeta && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-md border border-line bg-surface-muted p-4">
              <div>
                <span className="text-ink-muted block">Status</span>
                <div className="mt-1">
                  <Badge tone={selectedMeta.tone}>{selectedMeta.label}</Badge>
                </div>
              </div>
              <div>
                <span className="text-ink-muted block">Total PO</span>
                <span className="mt-1 block font-mono text-base font-bold text-ink tabular-nums">
                  {formatRupiah(selectedPo.total_amount)}
                </span>
              </div>
              <div>
                <span className="text-ink-muted block">Pemohon</span>
                <span className="mt-1 block font-medium text-ink">{selectedPo.created_by}</span>
              </div>
              <div>
                <span className="text-ink-muted block">Tanggal</span>
                <span className="mt-1 block text-ink">{formatDate(selectedPo.created_at)}</span>
              </div>
            </div>

            {selectedPo.notes && (
              <div className="rounded-sm border border-line bg-surface-muted p-3 text-ink-secondary">
                <strong className="text-ink">Catatan:</strong> {selectedPo.notes}
              </div>
            )}

            <div>
              <h3 className="font-display text-sm font-bold text-ink mb-2">Rincian Item</h3>
              <ul className="divide-y divide-line rounded-md border border-line">
                {(selectedPo.items || []).map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink truncate">{item.product_name}</p>
                      <p className="font-mono text-xs text-ink-muted">
                        {item.sku} · {item.qty_ordered} × {formatRupiah(item.unit_cost)}
                      </p>
                    </div>
                    <span className="font-mono font-semibold text-ink tabular-nums shrink-0">
                      {formatRupiah(item.subtotal)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}

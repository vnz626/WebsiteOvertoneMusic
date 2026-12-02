import { useCallback, useEffect, useState } from "react";
import { Send } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import { errorMessage, formatDateTime } from "../../utils/format";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import PageHeader from "../../components/ui/PageHeader";
import { useConfirm } from "../../components/ui/ConfirmDialog";

const STATUS = { pending: ["warning", "Menunggu"], sent: ["success", "Terkirim"], failed: ["danger", "Gagal"] };

export default function Outbox() {
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/notifications/outbox", { params: { status: status || undefined } });
      setRows(res.data.data || []);
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memuat outbox."));
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  async function processQueue() {
    const ok = await confirm({
      title: "Proses antrean",
      message: "Kirim pesan email dan WhatsApp yang masih menunggu?",
      confirmText: "Ya, proses",
    });
    if (!ok) return;
    setProcessing(true);
    try {
      const res = await api.post("/notifications/outbox/process");
      toast.success(res.data.message);
      load();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memproses antrean."));
    } finally {
      setProcessing(false);
    }
  }

  const columns = [
    { key: "created_at", label: "Dibuat", render: (r) => formatDateTime(r.created_at) },
    { key: "channel", label: "Kanal", render: (r) => (r.channel === "email" ? "Email" : "WhatsApp") },
    { key: "to_address", label: "Tujuan", render: (r) => <span className="font-mono">{r.to_address}</span> },
    { key: "template_key", label: "Template" },
    {
      key: "status",
      label: "Status",
      render: (r) => {
        const [tone, label] = STATUS[r.status] || ["muted", r.status];
        return <Badge tone={tone}>{label}</Badge>;
      },
    },
    { key: "attempts", label: "Percobaan", align: "right" },
    { key: "last_error", label: "Galat terakhir", render: (r) => r.last_error || "-" },
  ];

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Outbox Pesan"
        description="50 antrean pengiriman email dan WhatsApp terbaru."
        onRefresh={load}
        loading={loading}
        secondaryActions={
          <select aria-label="Filter status" className="ot-input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Semua status</option>
            <option value="pending">Menunggu</option>
            <option value="sent">Terkirim</option>
            <option value="failed">Gagal</option>
          </select>
        }
        actions={
          <Button onClick={processQueue} loading={processing}>
            {!processing && <Send size={14} aria-hidden="true" />}
            <span>Proses Antrean</span>
          </Button>
        }
      />
      <DataTable columns={columns} rows={rows} loading={loading} emptyState={<EmptyState title="Outbox kosong" />} />
    </div>
  );
}

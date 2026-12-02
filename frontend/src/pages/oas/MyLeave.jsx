import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import { errorMessage, fileUrl, formatDateTime } from "../../utils/format";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import FileUpload from "../../components/ui/FileUpload";
import Modal from "../../components/ui/Modal";
import PageHeader from "../../components/ui/PageHeader";
import { useConfirm } from "../../components/ui/ConfirmDialog";
import PrintPdfButton from "./PrintPdfButton";
import { LEAVE_STATUS, LEAVE_TYPE_LABELS, addDays, periodLabel, todayWib } from "./oasUtils";

const emptyForm = () => ({ type: "izin", start_date: todayWib(), end_date: todayWib(), reason: "", attachment_url: "" });

export default function MyLeave() {
  const [rows, setRows] = useState([]);
  const [balance, setBalance] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/oas/leave/mine");
      setRows(res.data.data || []);
      setBalance(res.data.balance || null);
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memuat pengajuan."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const close = useCallback(() => setForm(null), []);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const days =
    form && form.start_date && form.end_date
      ? Math.round((Date.parse(form.end_date) - Date.parse(form.start_date)) / 86400000) + 1
      : 0;
  const needsAttachment = form?.type === "sakit" && days > 2;
  const minStart = form?.type === "cuti" ? todayWib() : addDays(todayWib(), -3);

  async function submit(e) {
    e.preventDefault();
    if (needsAttachment && !form.attachment_url) {
      toast.error("Sakit lebih dari 2 hari wajib melampirkan surat keterangan.");
      return;
    }
    setSaving(true);
    try {
      const res = await api.post("/oas/leave/mine", form);
      toast.success(res.data.message);
      setForm(null);
      load();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal mengirim pengajuan."));
    } finally {
      setSaving(false);
    }
  }

  async function cancel(row) {
    const ok = await confirm({
      title: "Batalkan pengajuan",
      message: `Batalkan pengajuan ${row.type} ${periodLabel(row.start_date, row.end_date)}?`,
      confirmText: "Ya, batalkan",
      isDanger: true,
    });
    if (!ok) return;
    try {
      const res = await api.post(`/oas/leave/${row.id}/cancel`);
      toast.success(res.data.message);
      load();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal membatalkan pengajuan."));
    }
  }

  const columns = [
    { key: "type", label: "Jenis", render: (r) => <span className="font-semibold">{LEAVE_TYPE_LABELS[r.type]}</span> },
    {
      key: "period",
      label: "Periode",
      render: (r) => (
        <div>
          <p>{periodLabel(r.start_date, r.end_date)}</p>
          <p className="text-ink-muted">{r.total_days} hari</p>
        </div>
      ),
    },
    {
      key: "reason",
      label: "Alasan",
      render: (r) => (
        <div className="max-w-xs">
          <p className="line-clamp-2">{r.reason}</p>
          {r.attachment_url && (
            <a href={fileUrl(r.attachment_url)} target="_blank" rel="noreferrer" className="font-semibold text-accent">
              Lihat lampiran
            </a>
          )}
        </div>
      ),
    },
    { key: "created_at", label: "Diajukan", render: (r) => formatDateTime(r.created_at) },
    {
      key: "status",
      label: "Status",
      render: (r) => {
        const [tone, label] = LEAVE_STATUS[r.status] || ["muted", r.status];
        return (
          <div>
            <Badge tone={tone}>{label}</Badge>
            {r.reviewer_name && <p className="mt-1 text-ink-muted">oleh {r.reviewer_name}</p>}
            {r.review_note && <p className="mt-0.5 max-w-[14rem] text-ink-secondary">{r.review_note}</p>}
          </div>
        );
      },
    },
    {
      key: "actions",
      label: "Aksi",
      align: "right",
      render: (r) =>
        r.status === "pending" ? (
          <Button variant="secondary" onClick={() => cancel(r)}>
            Batalkan
          </Button>
        ) : r.status === "approved" ? (
          <PrintPdfButton type="leave" refId={r.id} label="Surat Izin" />
        ) : (
          "-"
        ),
    },
  ];

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Pengajuan Saya"
        description="Ajukan sakit, izin, atau cuti dan pantau statusnya."
        onRefresh={load}
        loading={loading}
        actions={
          <Button onClick={() => setForm(emptyForm())}>
            <Plus size={14} aria-hidden="true" />
            <span>Buat Pengajuan</span>
          </Button>
        }
      />

      {balance && (
        <div className="grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
          {[
            [`Kuota cuti ${balance.year}`, balance.quota],
            ["Terpakai", balance.used],
            ["Menunggu persetujuan", balance.pending],
            ["Sisa kuota", balance.remaining],
          ].map(([label, value]) => (
            <div key={label} className="rounded-md border border-line bg-surface p-4">
              <span className="text-xs font-semibold text-ink-secondary">{label}</span>
              <p className="mt-1 font-display text-2xl font-bold text-ink">{value} hari</p>
            </div>
          ))}
        </div>
      )}

      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        emptyState={<EmptyState title="Belum ada pengajuan" description="Pengajuan yang Anda kirim akan tampil di sini." />}
      />

      <Modal
        open={Boolean(form)}
        onClose={close}
        title="Buat Pengajuan"
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Tutup
            </Button>
            <Button type="submit" form="leave-form" loading={saving}>
              Kirim Pengajuan
            </Button>
          </>
        }
      >
        {form && (
          <form id="leave-form" onSubmit={submit} className="space-y-4">
            <label className="block text-xs font-semibold text-ink-secondary">
              Jenis
              <select className="ot-input mt-1" value={form.type} onChange={set("type")}>
                {Object.entries(LEAVE_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-ink-secondary">
                Tanggal mulai
                <input type="date" required className="ot-input mt-1" min={minStart} value={form.start_date} onChange={set("start_date")} />
              </label>
              <label className="block text-xs font-semibold text-ink-secondary">
                Tanggal selesai
                <input type="date" required className="ot-input mt-1" min={form.start_date} value={form.end_date} onChange={set("end_date")} />
              </label>
            </div>
            <p className="text-xs text-ink-muted">
              {days > 0 ? `${days} hari kalender. ` : ""}
              {form.type === "cuti" ? "Cuti memotong kuota tahunan." : "Tanggal lampau maksimal 3 hari ke belakang."}
            </p>
            <label className="block text-xs font-semibold text-ink-secondary">
              Alasan
              <textarea required rows={3} maxLength={1000} className="ot-input mt-1" value={form.reason} onChange={set("reason")} />
            </label>
            <FileUpload
              label={needsAttachment ? "Lampiran (wajib)" : "Lampiran (opsional)"}
              accept="image/jpeg,image/png,image/webp,.pdf"
              value={form.attachment_url}
              onUploaded={(url) => setForm((f) => ({ ...f, attachment_url: url }))}
            />
          </form>
        )}
      </Modal>
    </div>
  );
}

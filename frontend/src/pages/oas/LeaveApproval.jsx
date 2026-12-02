import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import api from "../../api";
import { errorMessage, fileUrl, formatDateTime } from "../../utils/format";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import EmptyState from "../../components/ui/EmptyState";
import PageHeader from "../../components/ui/PageHeader";
import PrintPdfButton from "./PrintPdfButton";
import { LEAVE_STATUS, LEAVE_TYPE_LABELS, ROLE_LABELS, periodLabel } from "./oasUtils";

function StatusBadge({ status }) {
  const [tone, label] = LEAVE_STATUS[status] || ["muted", status];
  return <Badge tone={tone}>{label}</Badge>;
}

export default function LeaveApproval() {
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("pending");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/oas/leave/review", { params: { status } });
      setRows(res.data.data || []);
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memuat pengajuan."));
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  const close = useCallback(() => setSelected(null), []);

  function openDetail(row) {
    setSelected(row);
    setNote("");
  }

  async function decide(action) {
    if (action === "reject" && !note.trim()) {
      toast.error("Isi catatan sebelum menolak.");
      return;
    }
    setSaving(action);
    try {
      const res = await api.post(`/oas/leave/${selected.id}/review`, { action, note });
      toast.success(res.data.message);
      setSelected(null);
      window.dispatchEvent(new Event("fp:approvals-changed"));
      load();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memproses pengajuan."));
    } finally {
      setSaving("");
    }
  }

  const columns = [
    {
      key: "staff",
      label: "Pengaju",
      render: (r) => (
        <div>
          <p className="font-semibold">{r.staff_name}</p>
          <p className="text-ink-muted">{ROLE_LABELS[r.staff_role] || r.staff_role}</p>
        </div>
      ),
    },
    { key: "type", label: "Jenis", render: (r) => LEAVE_TYPE_LABELS[r.type] },
    {
      key: "period",
      label: "Periode",
      render: (r) => `${periodLabel(r.start_date, r.end_date)} (${r.total_days} hari)`,
    },
    { key: "created_at", label: "Diajukan", render: (r) => formatDateTime(r.created_at) },
    { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
  ];

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Persetujuan Izin"
        description="Tinjau pengajuan sakit, izin, dan cuti. Pilih baris untuk melihat detail."
        onRefresh={load}
        loading={loading}
        secondaryActions={
          <select aria-label="Filter status" className="ot-input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="pending">Menunggu</option>
            <option value="approved">Disetujui</option>
            <option value="rejected">Ditolak</option>
            <option value="cancelled">Dibatalkan</option>
            <option value="all">Semua</option>
          </select>
        }
      />

      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        onRowClick={openDetail}
        emptyState={<EmptyState title="Tidak ada pengajuan" description="Tidak ada pengajuan pada status ini." />}
      />

      <Drawer
        open={Boolean(selected)}
        onClose={close}
        title={selected?.staff_name}
        subtitle={selected ? `${LEAVE_TYPE_LABELS[selected.type]} · ${periodLabel(selected.start_date, selected.end_date)}` : ""}
        footer={
          selected?.can_review ? (
            <div className="flex justify-end gap-2">
              <Button variant="danger" loading={saving === "reject"} disabled={Boolean(saving)} onClick={() => decide("reject")}>
                Tolak
              </Button>
              <Button loading={saving === "approve"} disabled={Boolean(saving)} onClick={() => decide("approve")}>
                Setujui
              </Button>
            </div>
          ) : selected?.status === "approved" ? (
            <div className="flex justify-end">
              <PrintPdfButton type="leave" refId={selected.id} label="Surat Izin" />
            </div>
          ) : null
        }
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <StatusBadge status={selected.status} />
            <dl className="grid grid-cols-[8rem_1fr] gap-y-2">
              <dt className="text-ink-muted">Lama</dt>
              <dd>{selected.total_days} hari</dd>
              <dt className="text-ink-muted">Alasan</dt>
              <dd className="whitespace-pre-line">{selected.reason}</dd>
              <dt className="text-ink-muted">Lampiran</dt>
              <dd>
                {selected.attachment_url ? (
                  <a href={fileUrl(selected.attachment_url)} target="_blank" rel="noreferrer" className="font-semibold text-accent">
                    Buka lampiran
                  </a>
                ) : (
                  "Tidak ada"
                )}
              </dd>
              {selected.balance && (
                <>
                  <dt className="text-ink-muted">Saldo cuti</dt>
                  <dd>
                    Sisa {selected.balance.remaining} dari {selected.balance.quota} hari ({selected.balance.year})
                  </dd>
                </>
              )}
              {selected.reviewer_name && (
                <>
                  <dt className="text-ink-muted">Diputuskan</dt>
                  <dd>
                    {selected.reviewer_name}, {formatDateTime(selected.reviewed_at)}
                  </dd>
                </>
              )}
              {selected.review_note && (
                <>
                  <dt className="text-ink-muted">Catatan</dt>
                  <dd>{selected.review_note}</dd>
                </>
              )}
            </dl>
            {selected.can_review && (
              <label className="block font-semibold text-ink-secondary">
                Catatan keputusan (wajib saat menolak)
                <textarea rows={3} maxLength={1000} className="ot-input mt-1" value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}

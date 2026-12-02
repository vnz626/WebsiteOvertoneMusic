import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import { useAuth } from "../../auth/AuthContext";
import { errorMessage, formatDateTime } from "../../utils/format";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import Modal from "../../components/ui/Modal";
import PageHeader from "../../components/ui/PageHeader";
import SegmentTabs from "./SegmentTabs";
import { ROLE_LABELS, toWibInput } from "./oasUtils";

const STATUS_LABELS = { todo: "Belum dikerjakan", in_progress: "Dikerjakan", done: "Selesai" };

export default function Tasks() {
  const { role } = useAuth();
  const isSuper = role === "super_admin" || role === "admin";
  const canAssign = isSuper || role === "manager";
  const [tab, setTab] = useState(canAssign ? "managed" : "mine");
  const [rows, setRows] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/oas/tasks/${tab}`);
      setRows(res.data.data || []);
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memuat tugas."));
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!canAssign) return;
    api
      .get("/oas/tasks/assignees")
      .then((res) => setAssignees(res.data.data || []))
      .catch(() => setAssignees([]));
  }, [canAssign]);

  const close = useCallback(() => setForm(null), []);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = form.id ? await api.put(`/oas/tasks/${form.id}`, form) : await api.post("/oas/tasks", form);
      toast.success(res.data.message);
      setForm(null);
      load();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal menyimpan tugas."));
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(task, status) {
    try {
      const res = await api.patch(`/oas/tasks/${task.id}/status`, { status });
      toast.success(res.data.message);
      load();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memperbarui status."));
    }
  }

  const columns = [
    {
      key: "title",
      label: "Tugas",
      render: (t) => (
        <div className="max-w-sm">
          <p className="font-semibold">{t.title}</p>
          {t.description && <p className="line-clamp-2 text-ink-muted">{t.description}</p>}
        </div>
      ),
    },
    tab === "managed"
      ? { key: "assignee_name", label: "Penerima" }
      : { key: "assigned_by_name", label: "Dari" },
    {
      key: "due_at",
      label: "Batas waktu",
      render: (t) => (
        <div className="space-y-1">
          <p className="whitespace-nowrap">{formatDateTime(t.due_at)}</p>
          {t.is_overdue && <Badge tone="danger">{t.status === "done" ? "Selesai terlambat" : "Lewat batas"}</Badge>}
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (t) => (
        <select
          aria-label={`Status tugas ${t.title}`}
          className="ot-input w-auto py-1.5 text-xs"
          value={t.status}
          onChange={(e) => changeStatus(t, e.target.value)}
        >
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      ),
    },
    ...(tab === "managed"
      ? [
          {
            key: "actions",
            label: "Aksi",
            align: "right",
            render: (t) => (
              <Button
                variant="secondary"
                onClick={() =>
                  setForm({
                    id: t.id,
                    title: t.title,
                    description: t.description || "",
                    assignee_id: t.assignee_id,
                    due_at: toWibInput(t.due_at),
                  })
                }
              >
                Ubah
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Tugas"
        description="Penugasan staf beserta batas waktunya (WIB)."
        onRefresh={load}
        loading={loading}
        actions={
          canAssign && (
            <Button
              onClick={() =>
                setForm({ id: null, title: "", description: "", assignee_id: assignees[0]?.id || "", due_at: "" })
              }
              disabled={!assignees.length}
            >
              <Plus size={14} aria-hidden="true" />
              <span>Beri Tugas</span>
            </Button>
          )
        }
      />

      {canAssign && !isSuper && (
        <SegmentTabs
          value={tab}
          onChange={setTab}
          options={[
            ["managed", "Tugas Diberikan"],
            ["mine", "Tugas Saya"],
          ]}
        />
      )}

      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        emptyState={<EmptyState title="Belum ada tugas" />}
      />

      <Modal
        open={Boolean(form)}
        onClose={close}
        title={form?.id ? "Ubah Tugas" : "Beri Tugas"}
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Tutup
            </Button>
            <Button type="submit" form="task-form" loading={saving}>
              Simpan
            </Button>
          </>
        }
      >
        {form && (
          <form id="task-form" onSubmit={submit} className="space-y-3">
            <label className="block text-xs font-semibold text-ink-secondary">
              Judul
              <input required maxLength={200} className="ot-input mt-1" value={form.title} onChange={set("title")} />
            </label>
            <label className="block text-xs font-semibold text-ink-secondary">
              Deskripsi (opsional)
              <textarea rows={4} maxLength={3000} className="ot-input mt-1" value={form.description} onChange={set("description")} />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-ink-secondary">
                Penerima
                <select required className="ot-input mt-1" value={form.assignee_id} onChange={set("assignee_id")}>
                  {assignees.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({ROLE_LABELS[a.role] || a.role})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-ink-secondary">
                Batas waktu (WIB)
                <input type="datetime-local" required className="ot-input mt-1" value={form.due_at} onChange={set("due_at")} />
              </label>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import { useAuth } from "../../auth/AuthContext";
import { errorMessage, formatDateTime } from "../../utils/format";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import EmptyState from "../../components/ui/EmptyState";
import Modal from "../../components/ui/Modal";
import PageHeader from "../../components/ui/PageHeader";
import SegmentTabs from "./SegmentTabs";
import { ROLE_LABELS } from "./oasUtils";

const PRIORITY = { normal: ["muted", "Normal"], penting: ["warning", "Penting"], mendesak: ["danger", "Mendesak"] };
const emptyForm = { title: "", content: "", target_role: "all", priority: "normal" };
const targetLabel = (role) => (role === "all" ? "Semua staf" : ROLE_LABELS[role] || role);

function PriorityBadge({ value }) {
  const [tone, label] = PRIORITY[value] || PRIORITY.normal;
  return <Badge tone={tone}>{label}</Badge>;
}

export default function Memos() {
  const { role } = useAuth();
  const canWrite = ["manager", "super_admin", "admin"].includes(role);
  const [tab, setTab] = useState(canWrite ? "sent" : "inbox");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [detail, setDetail] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setRows([]);
    try {
      const res = await api.get(tab === "sent" ? "/oas/memos/sent" : "/oas/memos");
      setRows(res.data.data || []);
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memuat memo."));
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    load();
  }, [load]);

  const closeForm = useCallback(() => setForm(null), []);
  const closeDetail = useCallback(() => setDetail(null), []);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.post("/oas/memos", form);
      toast.success(res.data.message);
      setForm(null);
      if (tab === "sent") load();
      else setTab("sent");
    } catch (err) {
      toast.error(errorMessage(err, "Gagal mengirim memo."));
    } finally {
      setSaving(false);
    }
  }

  async function markRead(memo) {
    try {
      await api.post(`/oas/memos/${memo.id}/read`);
      load();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal menandai memo."));
    }
  }

  const sentColumns = [
    { key: "title", label: "Judul", render: (m) => <span className="font-semibold">{m.title}</span> },
    { key: "target_role", label: "Target", render: (m) => targetLabel(m.target_role) },
    { key: "priority", label: "Prioritas", render: (m) => <PriorityBadge value={m.priority} /> },
    { key: "created_at", label: "Dikirim", render: (m) => formatDateTime(m.created_at) },
    {
      key: "read",
      label: "Sudah baca",
      align: "right",
      render: (m) => `${m.read.length} dari ${m.read.length + m.unread.length}`,
    },
  ];

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Memo"
        description="Pengumuman internal beserta konfirmasi bacanya."
        onRefresh={load}
        loading={loading}
        actions={
          canWrite && (
            <Button onClick={() => setForm(emptyForm)}>
              <Plus size={14} aria-hidden="true" />
              <span>Buat Memo</span>
            </Button>
          )
        }
      />

      {canWrite && (
        <SegmentTabs
          value={tab}
          onChange={setTab}
          options={[
            ["sent", "Memo Terkirim"],
            ["inbox", "Memo Masuk"],
          ]}
        />
      )}

      {tab === "sent" ? (
        <DataTable
          columns={sentColumns}
          rows={rows.filter((m) => m.read)}
          loading={loading}
          onRowClick={setDetail}
          emptyState={<EmptyState title="Belum ada memo terkirim" />}
        />
      ) : !loading && rows.length === 0 ? (
        <EmptyState title="Belum ada memo" description="Memo untuk peran Anda akan tampil di sini." />
      ) : (
        <ul className="space-y-3">
          {rows.map((m) => (
            <li key={m.id} className={`rounded-md border bg-surface p-4 ${m.read_at ? "border-line" : "border-accent/50"}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-ink">{m.title}</h2>
                  <p className="text-xs text-ink-muted">
                    {m.author_name} · {formatDateTime(m.created_at)}
                  </p>
                </div>
                <PriorityBadge value={m.priority} />
              </div>
              <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-ink-secondary">{m.content}</p>
              <div className="mt-3 flex justify-end">
                {m.read_at ? (
                  <span className="text-xs text-ink-muted">Dibaca {formatDateTime(m.read_at)}</span>
                ) : (
                  <Button onClick={() => markRead(m)}>Sudah baca</Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Drawer open={Boolean(detail)} onClose={closeDetail} title={detail?.title} subtitle={detail ? targetLabel(detail.target_role) : ""}>
        {detail && (
          <div className="space-y-5 text-xs">
            <p className="whitespace-pre-line leading-relaxed text-ink-secondary">{detail.content}</p>
            {[
              ["Belum membaca", detail.unread],
              ["Sudah membaca", detail.read],
            ].map(([label, people]) => (
              <div key={label}>
                <h3 className="font-bold text-ink">
                  {label} ({people.length})
                </h3>
                <ul className="mt-1.5 divide-y divide-line">
                  {people.map((p) => (
                    <li key={`${p.name}-${p.role}`} className="flex justify-between gap-3 py-1.5">
                      <span>
                        {p.name} <span className="text-ink-muted">· {ROLE_LABELS[p.role] || p.role}</span>
                      </span>
                      {p.read_at && <span className="text-ink-muted">{formatDateTime(p.read_at)}</span>}
                    </li>
                  ))}
                  {people.length === 0 && <li className="py-1.5 text-ink-muted">Tidak ada</li>}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Drawer>

      <Modal
        open={Boolean(form)}
        onClose={closeForm}
        title="Buat Memo"
        footer={
          <>
            <Button variant="secondary" onClick={closeForm}>
              Tutup
            </Button>
            <Button type="submit" form="memo-form" loading={saving}>
              Kirim Memo
            </Button>
          </>
        }
      >
        {form && (
          <form id="memo-form" onSubmit={submit} className="space-y-3">
            <label className="block text-xs font-semibold text-ink-secondary">
              Judul
              <input required maxLength={200} className="ot-input mt-1" value={form.title} onChange={set("title")} />
            </label>
            <label className="block text-xs font-semibold text-ink-secondary">
              Isi
              <textarea required rows={5} maxLength={5000} className="ot-input mt-1" value={form.content} onChange={set("content")} />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-ink-secondary">
                Target
                <select className="ot-input mt-1" value={form.target_role} onChange={set("target_role")}>
                  <option value="all">Semua staf</option>
                  {Object.entries(ROLE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-ink-secondary">
                Prioritas
                <select className="ot-input mt-1" value={form.priority} onChange={set("priority")}>
                  {Object.entries(PRIORITY).map(([value, [, label]]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

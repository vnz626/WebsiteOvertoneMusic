import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { RefreshCw, Search, MessageSquare, CheckCircle2, Clock } from "lucide-react";
import api from "../../api";
import { formatDate, errorMessage } from "../../utils/format";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import Modal from "../../components/ui/Modal";

const STATUS_LABELS = {
  open: { label: "Baru (Open)", variant: "amber" },
  in_progress: { label: "Diproses", variant: "info" },
  resolved: { label: "Selesai", variant: "teal" },
  closed: { label: "Ditutup", variant: "neutral" },
  waiting_agent: { label: "Menunggu Staf", variant: "amber" },
  live_chat: { label: "Aktif", variant: "info" },
  bot_active: { label: "Baru (Open)", variant: "amber" },
};

export default function StoreTickets() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");

  const [selected, setSelected] = useState(null);
  const [nextStatus, setNextStatus] = useState("in_progress");
  const [internalNote, setInternalNote] = useState("");
  const [saving, setSaving] = useState(false);

  function loadTickets() {
    setLoading(true);
    const params = statusFilter !== "all" ? { status: statusFilter } : {};
    api
      .get("/store/tickets", { params })
      .then((res) => setTickets(res.data?.data || []))
      .catch((err) => {
        toast.error(errorMessage(err, "Gagal memuat tiket bantuan"));
        setTickets([]);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadTickets();
  }, [statusFilter]);

  function openDetail(t) {
    setSelected(t);
    setNextStatus(["open", "in_progress", "resolved"].includes(t.status) ? t.status : "in_progress");
    setInternalNote("");
  }

  async function handleSaveTicket(e) {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      const res = await api.patch(`/store/tickets/${selected.id}`, {
        status: nextStatus,
        internal_note: internalNote.trim() || undefined,
      });
      toast.success("Tiket bantuan diperbarui");
      const updated = res.data?.data;
      if (updated) {
        setSelected(updated);
      } else {
        setSelected(null);
      }
      setInternalNote("");
      loadTickets();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memperbarui tiket"));
    } finally {
      setSaving(false);
    }
  }

  const filtered = tickets.filter((t) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (t.ticket_number || "").toLowerCase().includes(q) ||
      (t.subject || "").toLowerCase().includes(q) ||
      (t.customer_name || "").toLowerCase().includes(q) ||
      (t.contact || "").toLowerCase().includes(q) ||
      (t.invoice_code || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 pb-6 text-ink">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Tiket Bantuan Pelanggan
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-ink-secondary">
            Daftar pertanyaan pelanggan dari halaman Bantuan. Balas pelanggan via WhatsApp/email lalu catat progresnya di sini.
          </p>
        </div>

        <Button type="button" variant="secondary" size="sm" onClick={loadTickets}>
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden="true" />
          <span>Muat Ulang</span>
        </Button>
      </div>

      {/* Filter & Pencarian */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-sm border border-line bg-surface-muted p-1 text-xs font-semibold">
          {[
            { id: "all", label: "Semua" },
            { id: "open", label: "Open" },
            { id: "in_progress", label: "Diproses" },
            { id: "resolved", label: "Selesai" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-xs px-3.5 py-1.5 transition-colors ${
                statusFilter === tab.id
                  ? "bg-surface text-ink border border-line"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nomor tiket, subjek, kontak..."
            className="ot-input pl-9 text-xs"
          />
        </div>
      </div>

      {/* Tabel Tiket */}
      <div className="overflow-hidden rounded-md border border-line bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line bg-surface-muted text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              <tr>
                <th className="px-4 py-3">Nomor Tiket</th>
                <th className="px-4 py-3">Subjek</th>
                <th className="px-4 py-3">Pelanggan &amp; Kontak</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Tanggal</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-ink-muted">
                    Memuat daftar tiket bantuan...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-ink-muted">
                    Tidak ada tiket bantuan yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filtered.map((t) => {
                  const st = STATUS_LABELS[t.status] || { label: t.status, variant: "neutral" };
                  return (
                    <tr
                      key={t.id}
                      onClick={() => openDetail(t)}
                      className="cursor-pointer hover:bg-surface-muted/50 transition-colors"
                    >
                      <td className="px-4 py-3.5 font-mono font-bold text-ink tabular-nums">
                        {t.ticket_number}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-bold text-ink">{t.subject}</div>
                        {t.invoice_code && (
                          <div className="font-mono text-[11px] text-ink-muted">
                            Invoice: {t.invoice_code}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-ink">{t.customer_name || "Pelanggan"}</div>
                        <div className="text-[11px] text-ink-secondary">{t.contact || t.customer_email || "-"}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge variant={st.variant}>{st.label}</Badge>
                      </td>
                      <td className="px-4 py-3.5 text-ink-secondary tabular-nums">
                        {formatDate(t.created_at)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Button
                          type="button"
                          variant="secondary"
                          size="xs"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDetail(t);
                          }}
                        >
                          Detail
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail & Update Tiket Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Tiket ${selected?.ticket_number || ""}`}
        subtitle={selected?.subject || ""}
        maxWidth="max-w-xl"
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <div className="rounded-sm border border-line bg-surface-muted p-3.5 space-y-1">
              <p><strong>Pelanggan:</strong> {selected.customer_name || "Pelanggan"}</p>
              <p><strong>Kontak:</strong> {selected.contact || selected.customer_email || "-"}</p>
              {selected.invoice_code && (
                <p><strong>Invoice:</strong> <span className="font-mono">{selected.invoice_code}</span></p>
              )}
              <p><strong>Dibuat:</strong> {formatDate(selected.created_at)}</p>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto rounded-sm border border-line bg-canvas p-3">
              {(selected.messages || []).map((m) => (
                <div
                  key={m.id}
                  className={`rounded-sm border p-3 ${
                    m.sender_type === "staff"
                      ? "border-accent/30 bg-accent/5"
                      : "border-line bg-surface"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted mb-1">
                    <span className="font-bold text-ink flex items-center gap-1">
                      <MessageSquare size={12} aria-hidden="true" />
                      {m.sender_name}
                    </span>
                    <span className="tabular-nums">{formatDate(m.created_at)}</span>
                  </div>
                  <p className="whitespace-pre-wrap text-ink leading-relaxed">{m.message}</p>
                </div>
              ))}
            </div>

            <form onSubmit={handleSaveTicket} className="space-y-3 border-t border-line pt-3">
              <div>
                <label htmlFor="ticket-status-select" className="block font-bold text-ink mb-1">
                  Ubah Status Tiket
                </label>
                <select
                  id="ticket-status-select"
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value)}
                  className="ot-input"
                >
                  <option value="open">Open (Baru)</option>
                  <option value="in_progress">Diproses (In Progress)</option>
                  <option value="resolved">Selesai (Resolved)</option>
                </select>
              </div>

              <div>
                <label htmlFor="ticket-internal-note" className="block font-bold text-ink mb-1">
                  Catatan Internal Staf (Opsional)
                </label>
                <textarea
                  id="ticket-internal-note"
                  rows={3}
                  value={internalNote}
                  onChange={(e) => setInternalNote(e.target.value)}
                  placeholder="Contoh: Sudah dihubungi via WhatsApp cabang Senayan City, menunggu konfirmasi pelanggan..."
                  className="ot-input"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setSelected(null)}>
                  Tutup
                </Button>
                <Button type="submit" variant="primary" size="sm" loading={saving}>
                  <CheckCircle2 size={13} aria-hidden="true" />
                  <span>Simpan Perubahan</span>
                </Button>
              </div>
            </form>
          </div>
        )}
      </Modal>
    </div>
  );
}

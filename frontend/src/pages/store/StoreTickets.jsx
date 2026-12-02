import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { CheckCircle2, Eye, MessageSquare, RefreshCw, Search } from "lucide-react";
import api from "../../api";
import { errorMessage, formatWibDateTime } from "../../utils/format";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import PageHeader from "../../components/ui/PageHeader";
import RowActions from "../../components/ui/RowActions";

const STATUS_LABELS = {
  open: { label: "Open", tone: "warning" },
  in_progress: { label: "Diproses", tone: "info" },
  resolved: { label: "Selesai", tone: "success" },
  closed: { label: "Ditutup", tone: "muted" },
  waiting_agent: { label: "Open", tone: "warning" },
  live_chat: { label: "Diproses", tone: "info" },
  bot_active: { label: "Open", tone: "warning" },
};

export default function StoreTickets() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Default filter menampilkan tiket terbuka yang perlu ditindak
  const [statusFilter, setStatusFilter] = useState("open");
  const [search, setSearch] = useState("");

  const [selected, setSelected] = useState(null);
  const [nextStatus, setNextStatus] = useState("in_progress");
  const [internalNote, setInternalNote] = useState("");
  const [saving, setSaving] = useState(false);

  function loadTickets() {
    setLoading(true);
    setError("");
    const params = statusFilter !== "all" ? { status: statusFilter } : {};
    api
      .get("/store/tickets", { params })
      .then((res) => setTickets(res.data?.data || []))
      .catch((err) => {
        const msg = errorMessage(err, "Gagal memuat tiket bantuan");
        setError(msg);
        toast.error(msg);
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
      setSelected(updated || null);
      setInternalNote("");
      loadTickets();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memperbarui tiket"));
    } finally {
      setSaving(false);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tickets;
    return tickets.filter(
      (t) =>
        (t.ticket_number || "").toLowerCase().includes(q) ||
        (t.subject || "").toLowerCase().includes(q) ||
        (t.customer_name || "").toLowerCase().includes(q) ||
        (t.contact || "").toLowerCase().includes(q) ||
        (t.invoice_code || "").toLowerCase().includes(q)
    );
  }, [tickets, search]);

  const columns = [
    {
      key: "ticket_number",
      label: "Nomor",
      render: (t) => <span className="font-mono font-semibold text-ink">{t.ticket_number}</span>,
    },
    {
      key: "subject",
      label: "Subjek",
      render: (t) => (
        <div>
          <p className="font-semibold text-ink">{t.subject}</p>
          {t.invoice_code && (
            <p className="font-mono text-xs text-ink-muted">Invoice: {t.invoice_code}</p>
          )}
        </div>
      ),
    },
    {
      key: "customer_name",
      label: "Pelanggan",
      render: (t) => (
        <div>
          <p className="font-medium text-ink">{t.customer_name || "Pelanggan"}</p>
          <p className="text-xs text-ink-muted">{t.contact || t.customer_email || "-"}</p>
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (t) => {
        const st = STATUS_LABELS[t.status] || { label: t.status || "Open", tone: "muted" };
        return <Badge tone={st.tone}>{st.label}</Badge>;
      },
    },
    {
      key: "created_at",
      label: "Waktu (WIB)",
      render: (t) => (
        <span className="font-mono text-ink-secondary whitespace-nowrap tabular-nums">
          {formatWibDateTime(t.created_at)}
        </span>
      ),
    },
    {
      key: "actions",
      label: "",
      align: "right",
      render: (t) => (
        <RowActions
          items={[
            { label: "Buka detail", icon: Eye, onClick: () => openDetail(t) },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Tiket Bantuan"
        description="Tiket pertanyaan pelanggan dari halaman Bantuan; tindak lanjuti via WhatsApp atau email."
        secondaryActions={
          <Button variant="secondary" onClick={loadTickets}>
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            <span>Muat Ulang</span>
          </Button>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter status tiket">
          {[
            { id: "open", label: "Open" },
            { id: "in_progress", label: "Diproses" },
            { id: "resolved", label: "Selesai" },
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

        <div className="relative w-full sm:w-72">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nomor tiket, subjek, kontak..."
            aria-label="Cari tiket bantuan"
            className="ot-input pl-9 text-xs"
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-status-danger/30 bg-status-danger/10 px-4 py-3 text-xs text-status-danger"
        >
          <span>{error}</span>
          <Button type="button" size="sm" variant="secondary" onClick={loadTickets}>
            Coba lagi
          </Button>
        </div>
      )}

      <DataTable
        columns={columns}
        rows={filtered}
        loading={loading}
        pageSize={25}
        onRowClick={openDetail}
      />

      <Drawer
        isOpen={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Tiket ${selected.ticket_number}` : "Detail Tiket"}
        subtitle={selected?.subject || ""}
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <div className="rounded-md border border-line bg-surface-muted p-4 space-y-1.5">
              <p>
                <span className="text-ink-muted">Pelanggan:</span>{" "}
                <strong className="text-ink">{selected.customer_name || "Pelanggan"}</strong>
              </p>
              <p>
                <span className="text-ink-muted">Kontak:</span>{" "}
                <strong className="text-ink">{selected.contact || selected.customer_email || "-"}</strong>
              </p>
              {selected.invoice_code && (
                <p>
                  <span className="text-ink-muted">Invoice:</span>{" "}
                  <span className="font-mono text-ink">{selected.invoice_code}</span>
                </p>
              )}
              <p>
                <span className="text-ink-muted">Dibuat:</span>{" "}
                <span className="font-mono text-ink">{formatWibDateTime(selected.created_at)}</span>
              </p>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto rounded-md border border-line bg-canvas p-3">
              {(selected.messages || []).map((m) => (
                <div
                  key={m.id}
                  className={`rounded-sm border p-3 ${
                    m.sender_type === "staff"
                      ? "border-accent/30 bg-accent-subtle/40"
                      : "border-line bg-surface"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-ink-muted mb-1">
                    <span className="font-bold text-ink flex items-center gap-1">
                      <MessageSquare size={12} aria-hidden="true" />
                      {m.sender_name}
                    </span>
                    <span className="font-mono tabular-nums">{formatWibDateTime(m.created_at)}</span>
                  </div>
                  <p className="whitespace-pre-wrap text-ink leading-relaxed">{m.message}</p>
                </div>
              ))}
            </div>

            <form onSubmit={handleSaveTicket} className="space-y-3 border-t border-line pt-4">
              <div>
                <label htmlFor="ticket-status-select" className="block font-bold text-ink mb-1">
                  Status Tiket
                </label>
                <select
                  id="ticket-status-select"
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value)}
                  className="ot-input text-xs"
                >
                  <option value="open">Open</option>
                  <option value="in_progress">Diproses</option>
                  <option value="resolved">Selesai</option>
                </select>
              </div>

              <div>
                <label htmlFor="ticket-internal-note" className="block font-bold text-ink mb-1">
                  Catatan Internal Staf
                </label>
                <textarea
                  id="ticket-internal-note"
                  rows={3}
                  value={internalNote}
                  onChange={(e) => setInternalNote(e.target.value)}
                  placeholder="Catat tindak lanjut WhatsApp/email..."
                  className="ot-input text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setSelected(null)}>
                  Tutup
                </Button>
                <Button type="submit" variant="primary" loading={saving}>
                  <CheckCircle2 size={14} aria-hidden="true" />
                  <span>Simpan</span>
                </Button>
              </div>
            </form>
          </div>
        )}
      </Drawer>
    </div>
  );
}

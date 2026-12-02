import { useState, useEffect, useMemo } from "react";
import {
  FileText,
  CheckCircle2,
  AlertTriangle,
  Search,
  Printer,
  ShieldAlert,
  BookOpen,
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import PageHeader from "../../components/ui/PageHeader";
import RowActions from "../../components/ui/RowActions";
import { formatDateTime, errorMessage } from "../../utils/format";

function getDivisionLabel(targetRole) {
  if (targetRole === "warehouse_staff" || targetRole === "warehouse") return "SOP Warehouse";
  if (targetRole === "store_staff" || targetRole === "staff") return "SOP Offline Store";
  if (targetRole === "finance") return "SOP Finance";
  if (targetRole === "manager") return "SOP Manager";
  return "SOP Umum Internal";
}

function renderPriorityBadge(priority) {
  if (priority === "critical") return <Badge status="danger">Critical</Badge>;
  if (priority === "mandatory") return <Badge status="warning">Mandatory</Badge>;
  return <Badge status="neutral">Standard</Badge>;
}

export default function InternalSopPortal() {
  const [sops, setSops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("all"); // 'all' | 'division' | 'general' | 'critical'
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSop, setSelectedSop] = useState(null);
  const [acking, setAcking] = useState(false);

  function loadSops() {
    setLoading(true);
    setError("");
    api
      .get("/kms/internal-sops")
      .then((res) => {
        setSops(res?.data?.data || []);
      })
      .catch((err) => {
        const msg = errorMessage(err, "Gagal memuat dokumen SOP internal");
        setError(msg);
        toast.error(msg);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadSops();
  }, []);

  async function handleAcknowledge(sop) {
    if (!sop) return;
    setAcking(true);
    try {
      const res = await api.post(`/kms/internal-sops/${sop.id}/acknowledge`);
      toast.success(res.data?.message || "SOP berhasil dikonfirmasi ke database audit!");
      const nowIso = new Date().toISOString();
      setSops((prev) =>
        prev.map((item) =>
          item.id === sop.id
            ? { ...item, acknowledged: true, acknowledged_at: nowIso, needs_reack: false }
            : item
        )
      );
      if (selectedSop && selectedSop.id === sop.id) {
        setSelectedSop((prev) => ({
          ...prev,
          acknowledged: true,
          acknowledged_at: nowIso,
          needs_reack: false,
        }));
      }
    } catch (err) {
      toast.error(errorMessage(err, "Gagal mengonfirmasi SOP"));
    } finally {
      setAcking(false);
    }
  }

  const filteredSops = useMemo(() => {
    let list = Array.isArray(sops) ? sops : [];

    if (activeTab === "division") {
      list = list.filter((s) => s.target_role !== "all_internal" && s.target_role !== "all");
    } else if (activeTab === "general") {
      list = list.filter((s) => s.target_role === "all_internal" || s.target_role === "all");
    } else if (activeTab === "critical") {
      list = list.filter((s) => s.priority_level === "mandatory" || s.priority_level === "critical");
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (s) =>
          (s.title || "").toLowerCase().includes(q) ||
          (s.sop_code || "").toLowerCase().includes(q) ||
          (s.excerpt || "").toLowerCase().includes(q) ||
          (s.content || "").toLowerCase().includes(q)
      );
    }

    return list;
  }, [sops, activeTab, searchQuery]);

  const unackedCount = useMemo(
    () => (Array.isArray(sops) ? sops.filter((s) => !s.acknowledged || s.needs_reack).length : 0),
    [sops]
  );

  const columns = [
    {
      key: "sop_code",
      label: "Kode & Versi",
      render: (sop) => (
        <div>
          <span className="font-mono font-bold text-ink">{sop.sop_code || "SOP"}</span>
          <div className="text-xs font-mono text-ink-muted mt-0.5">v{sop.version || 1}</div>
        </div>
      ),
    },
    {
      key: "title",
      label: "Judul Dokumen SOP",
      render: (sop) => (
        <div className="min-w-[220px] max-w-md">
          <p className="font-bold text-ink leading-snug">{sop.title}</p>
          <p className="text-xs text-ink-secondary line-clamp-1 mt-0.5">
            {sop.excerpt || "Klik untuk membaca instruksi kerja lengkap dokumen SOP ini."}
          </p>
        </div>
      ),
    },
    {
      key: "target_role",
      label: "Divisi",
      render: (sop) => <Badge status="info">{getDivisionLabel(sop.target_role)}</Badge>,
    },
    {
      key: "priority_level",
      label: "Prioritas",
      render: (sop) => renderPriorityBadge(sop.priority_level),
    },
    {
      key: "updated_at",
      label: "Diperbarui",
      render: (sop) => (
        <span className="text-xs text-ink-muted whitespace-nowrap tabular-nums">
          {formatDateTime(sop.updated_at || sop.created_at)}
        </span>
      ),
    },
    {
      key: "acknowledged",
      label: "Kepatuhan Baca",
      render: (sop) =>
        sop.needs_reack ? (
          <Badge status="warning">Perlu Baca Ulang</Badge>
        ) : sop.acknowledged ? (
          <div>
            <Badge status="completed">Sudah Dipahami</Badge>
            {sop.acknowledged_at && (
              <div className="text-xs text-ink-muted mt-0.5 tabular-nums">
                {formatDateTime(sop.acknowledged_at)}
              </div>
            )}
          </div>
        ) : (
          <Badge status="neutral">Belum Dikonfirmasi</Badge>
        ),
    },
    {
      key: "actions",
      label: "",
      align: "right",
      render: (sop) => (
        <RowActions
          primary={{
            label: "Baca SOP",
            onClick: () => setSelectedSop(sop),
          }}
          items={
            !sop.acknowledged
              ? [
                  {
                    label: "Konfirmasi Dibaca",
                    onClick: () => handleAcknowledge(sop),
                  },
                ]
              : []
          }
        />
      ),
    },
  ];

  const tabs = [
    { key: "all", label: `Semua SOP (${sops.length})` },
    { key: "division", label: "SOP Divisi Anda" },
    { key: "general", label: "SOP Umum Internal" },
    { key: "critical", label: "Wajib & Kritis", icon: ShieldAlert },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="SOP & Panduan Kerja Operasional"
        description={
          unackedCount > 0
            ? `${unackedCount} dokumen SOP belum dikonfirmasi atau memiliki pembaruan versi.`
            : "Seluruh dokumen SOP internal Focalpoint.pro telah Anda konfirmasi."
        }
        onRefresh={loadSops}
        loading={loading}
      />

      {/* Filter Tabs & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0"
          role="tablist"
          aria-label="Filter kategori SOP"
        >
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(t.key)}
                className={`px-3 py-1.5 rounded-sm text-xs font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${
                  active
                    ? "bg-ink text-white"
                    : "bg-surface text-ink-secondary border border-line hover:text-ink"
                }`}
              >
                {Icon && <Icon size={12} aria-hidden="true" />}
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-80">
          <label htmlFor="sop-search-input" className="sr-only">
            Cari kode SOP atau kata kunci
          </label>
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            id="sop-search-input"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari kode SOP, judul, atau kata kunci..."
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
          <Button type="button" size="sm" variant="secondary" onClick={loadSops}>
            Coba lagi
          </Button>
        </div>
      )}

      <DataTable
        columns={columns}
        rows={filteredSops}
        loading={loading}
        pageSize={25}
        onRowClick={(sop) => setSelectedSop(sop)}
        emptyTitle="Tidak ada dokumen SOP"
        emptyDescription="Tidak ada dokumen SOP yang sesuai dengan filter atau kata kunci pencarian."
      />

      {/* Drawer Pembaca Dokumen SOP */}
      <Drawer
        open={Boolean(selectedSop)}
        onClose={() => setSelectedSop(null)}
        title={selectedSop?.title || "Dokumen SOP"}
        subtitle={
          selectedSop
            ? `${selectedSop.sop_code || "SOP"} · Versi ${selectedSop.version || 1} · ${getDivisionLabel(selectedSop.target_role)}`
            : ""
        }
        size="lg"
        footer={
          selectedSop && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full">
              <div className="text-xs text-ink-secondary">
                {selectedSop.acknowledged ? (
                  <span className="flex items-center gap-1.5 font-semibold text-status-success">
                    <CheckCircle2 size={15} aria-hidden="true" /> Anda telah menandatangani SOP ini (v
                    {selectedSop.version}) pada {formatDateTime(selectedSop.acknowledged_at)}
                  </span>
                ) : selectedSop.needs_reack ? (
                  <span className="flex items-center gap-1.5 font-semibold text-status-warning">
                    <AlertTriangle size={15} aria-hidden="true" /> Versi baru belum ditandatangani ulang.
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5">
                    <BookOpen size={14} aria-hidden="true" /> Harap pahami seluruh isi prosedur sebelum bertugas.
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button type="button" variant="secondary" size="sm" onClick={() => window.print()}>
                  <Printer size={14} aria-hidden="true" /> Cetak
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => setSelectedSop(null)}>
                  Tutup
                </Button>
                {!selectedSop.acknowledged && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={acking}
                    disabled={acking}
                    onClick={() => handleAcknowledge(selectedSop)}
                  >
                    {acking ? "Menyimpan..." : "Tandai Telah Dibaca & Dipahami"}
                  </Button>
                )}
              </div>
            </div>
          )
        }
      >
        {selectedSop && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-ink-muted border-b border-line pb-3 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <FileText size={13} aria-hidden="true" />
                Diterbitkan oleh:{" "}
                <strong className="text-ink">{selectedSop.author_name || "Manajemen Focalpoint"}</strong>
              </span>
              <span aria-hidden="true">&bull;</span>
              <span>Diperbarui: {formatDateTime(selectedSop.updated_at || selectedSop.created_at)}</span>
              <span aria-hidden="true">&bull;</span>
              <span>Kategori: {selectedSop.category_name || "SOP Internal"}</span>
              <span aria-hidden="true">&bull;</span>
              {renderPriorityBadge(selectedSop.priority_level)}
            </div>

            {selectedSop.needs_reack && (
              <div
                role="alert"
                className="rounded-sm bg-status-warning-bg border border-status-warning/30 p-3.5 text-xs text-status-warning font-semibold flex items-center gap-2"
              >
                <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
                <span>
                  Perhatian: Manajemen telah memperbarui materi SOP ini ke Versi {selectedSop.version}. Mohon
                  baca kembali perubahan materi dan konfirmasi pemahaman Anda.
                </span>
              </div>
            )}

            {selectedSop.excerpt && (
              <div className="rounded-sm bg-surface-muted border border-line p-4 text-xs text-ink font-medium leading-relaxed">
                {selectedSop.excerpt}
              </div>
            )}

            <div className="whitespace-pre-wrap font-sans text-sm text-ink leading-relaxed max-w-[68ch]">
              {selectedSop.content}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}

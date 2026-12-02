import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import { useConfirm } from "../../components/ui/ConfirmDialog";
import DataTable from "../../components/ui/DataTable";
import Modal from "../../components/ui/Modal";
import { errorMessage } from "../../utils/format";

const SOURCE_TABS = [
  { id: "form", label: "Form internal" },
  { id: "csv", label: "CSV" },
];

function statusBadge(r) {
  if (r.status === "draft") return <Badge tone="warning">Draft</Badge>;
  return r.is_consistent ? <Badge tone="success">Dikirim · Konsisten</Badge> : <Badge tone="danger">Tidak konsisten</Badge>;
}

/** Gabungkan penilai dari satu sumber lalu terapkan sebagai bobot aktif (satu-satunya jalur ubah bobot). */
export default function AhpAggregateModal({ open, onClose, onApplied, criteria = [] }) {
  const confirm = useConfirm();
  const [source, setSource] = useState("form");
  const [raters, setRaters] = useState([]);
  const [include, setInclude] = useState([]);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);

  const visible = raters.filter((r) => r.source === source);

  // muat daftar penilai setiap modal dibuka / tab sumber berganti; default = semua yang memenuhi syarat
  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    api
      .get("/dss/ahp/raters")
      .then((res) => {
        if (!active) return;
        const list = res.data?.raters || [];
        setRaters(list);
        setInclude(list.filter((r) => r.source === source && r.eligible).map((r) => r.id));
      })
      .catch((err) => toast.error(errorMessage(err, "Gagal memuat daftar penilai")))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [open, source]);

  // pratinjau bobot gabungan dihitung server setiap pilihan berubah
  useEffect(() => {
    if (!open) return;
    if (include.length === 0) {
      setPreview(null);
      return;
    }
    let active = true;
    api
      .post("/dss/ahp/aggregate", { source, include, preview: true })
      .then((res) => active && setPreview(res.data))
      .catch((err) => {
        if (active) {
          setPreview(null);
          toast.error(errorMessage(err, "Gagal menghitung pratinjau"));
        }
      });
    return () => {
      active = false;
    };
  }, [open, source, include]);

  function toggle(id, checked) {
    setInclude((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));
  }

  async function apply() {
    const ok = await confirm({
      title: "Terapkan bobot gabungan?",
      message: `Bobot kriteria akan diganti dengan hasil gabungan ${include.length} penilai. Ranking restock pada simulasi berikutnya akan berubah.`,
      confirmText: "Terapkan",
    });
    if (!ok) return;
    setApplying(true);
    try {
      const res = await api.post("/dss/ahp/aggregate", { source, include });
      toast.success(res.data?.message || "Bobot AHP diterapkan");
      await onApplied?.();
      onClose();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal menerapkan bobot"));
    } finally {
      setApplying(false);
    }
  }

  const columns = [
    {
      key: "include",
      label: "Sertakan",
      render: (r) => (
        <input
          type="checkbox"
          aria-label={`Sertakan ${r.name}`}
          checked={include.includes(r.id)}
          disabled={!r.eligible}
          onChange={(e) => toggle(r.id, e.target.checked)}
          className="h-4 w-4 accent-[var(--color-accent)]"
        />
      ),
    },
    { key: "name", label: "Penilai", render: (r) => <span className="font-semibold text-ink">{r.name}</span> },
    { key: "role", label: "Peran", render: (r) => r.role_label || "-" },
    { key: "source", label: "Sumber", render: (r) => (r.source === "form" ? "Form internal" : "CSV") },
    { key: "status", label: "Status", render: statusBadge },
    {
      key: "cr",
      label: "CR",
      render: (r) => <span className="font-mono tabular-nums">{Number(r.cr).toFixed(4)}</span>,
    },
  ];

  const combined = preview?.combined;
  const canApply = Boolean(preview?.can_apply) && include.length > 0 && !applying;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Gabungkan Penilaian AHP"
      subtitle="Pilih sumber, tentukan penilai yang disertakan, lalu terapkan sebagai bobot aktif. Sumber tidak dicampur."
      size="xl"
    >
      <div className="space-y-4 text-xs">
        <div role="tablist" aria-label="Sumber penilaian" className="flex gap-1 border-b border-line">
          {SOURCE_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={source === t.id}
              onClick={() => setSource(t.id)}
              className={`-mb-px border-b-2 px-4 py-2 font-semibold ${
                source === t.id ? "border-accent text-accent" : "border-transparent text-ink-secondary hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <p className="text-ink-secondary">
          Hanya penilai berstatus dikirim dan konsisten (CR ≤ 0,10) yang dapat disertakan.
        </p>

        <DataTable
          columns={columns}
          rows={visible}
          rowKey={(r) => r.id}
          loading={loading}
          stickyFirstCol={false}
          emptyState={
            <p className="rounded-md border border-line bg-surface p-4 text-ink-secondary">
              Belum ada penilai dari sumber {source === "form" ? "form internal" : "CSV"}.
            </p>
          }
        />

        <section className="space-y-2" aria-label="Pratinjau bobot gabungan">
          <h3 className="font-display text-sm font-bold text-ink">
            Pratinjau bobot gabungan · {include.length} penilai disertakan
          </h3>
          {combined ? (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {criteria.map((c) => (
                  <div key={c.code} className="rounded-sm border border-line bg-surface-muted/60 px-3 py-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-ink">{c.code}</span>
                      <span className="font-mono font-bold tabular-nums text-accent">
                        {((combined.metrics.weights[c.code] || 0) * 100).toFixed(1)}%
                      </span>
                    </div>
                    <p className="mt-1 truncate text-ink-secondary" title={c.name}>
                      {c.name}
                    </p>
                  </div>
                ))}
              </div>
              <p className="font-mono tabular-nums text-ink-secondary">
                λmax = {combined.metrics.lambda_max.toFixed(4)} · CI = {combined.metrics.ci.toFixed(5)} · CR ={" "}
                {combined.metrics.cr.toFixed(4)}{" "}
                <Badge tone={combined.metrics.is_consistent ? "success" : "danger"}>
                  {combined.metrics.is_consistent ? "Konsisten" : "Tidak konsisten"}
                </Badge>
              </p>
              {!combined.metrics.is_consistent && (
                <p className="text-status-danger-text" role="alert">
                  CR gabungan di atas 0,10, sehingga tidak dapat diterapkan. Ubah penilai yang disertakan.
                </p>
              )}
            </>
          ) : (
            <p className="text-ink-secondary">Pilih minimal satu penilai untuk melihat pratinjau.</p>
          )}
        </section>

        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button variant="primary" loading={applying} disabled={!canApply} onClick={apply}>
            <Check size={14} aria-hidden="true" />
            <span>Terapkan</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}

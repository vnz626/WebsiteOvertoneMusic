import { useEffect, useMemo, useState } from "react";
import {
  X,
  Cpu,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  BookOpen,
  Loader2,
  ShieldCheck,
  Stethoscope,
  Wrench,
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import Button from "../ui/Button";
import { CfScaleButtons, ReasoningTrace, formatCf } from "./EsShared";

const VERDICT_STYLE = {
  APPROVED_WARRANTY_DEFECT: { Icon: CheckCircle2, cls: "text-status-success-text bg-status-success-bg border-status-success-border" },
  REJECTED_USER_FAULT: { Icon: XCircle, cls: "text-status-danger-text bg-status-danger-bg border-status-danger-border" },
  PAID_SERVICE_OFFER: { Icon: Wrench, cls: "text-status-warning-text bg-status-warning-bg border-status-warning-border" },
  MANUAL_INSPECTION_REQUIRED: { Icon: AlertTriangle, cls: "text-status-warning-text bg-status-warning-bg border-status-warning-border" },
};

function formatDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

export default function EsRmaDiagnosticModal({ isOpen, onClose, returnItem, onSuccess }) {
  const [facts, setFacts] = useState([]);
  const [context, setContext] = useState(null);
  const [loadingSetup, setLoadingSetup] = useState(false);
  const [observations, setObservations] = useState({});
  const [serialManual, setSerialManual] = useState(false);
  const [technicianNotes, setTechnicianNotes] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [result, setResult] = useState(null);
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    if (!isOpen || !returnItem) return;
    setObservations({});
    setSerialManual(false);
    setTechnicianNotes("");
    setResult(null);
    setConfirmed(false);
    setLoadingSetup(true);
    Promise.all([
      api.get("/es/facts", { params: { domain: "rma_diagnostic" } }),
      api.get(`/es/rma/context/${returnItem.id}`),
    ])
      .then(([factsRes, ctxRes]) => {
        setFacts(factsRes.data?.data || []);
        setContext(ctxRes.data || null);
      })
      .catch((err) => toast.error(err.response?.data?.message || "Gagal memuat data diagnosa."))
      .finally(() => setLoadingSetup(false));
  }, [isOpen, returnItem]);

  const observationFacts = useMemo(() => facts.filter((f) => !f.is_auto), [facts]);
  const grouped = useMemo(() => {
    const g = {};
    for (const f of observationFacts) (g[f.category] = g[f.category] || []).push(f);
    return g;
  }, [observationFacts]);

  if (!isOpen || !returnItem) return null;

  const answered = Object.entries(observations).filter(([, cf]) => cf > 0);
  const autoInfo = result?.auto_info || context?.auto_info;
  const serialAuto = autoInfo?.serial?.source === "inventory_log";

  function setObs(code, cf) {
    setObservations((prev) => ({ ...prev, [code]: cf }));
    setResult(null);
    setConfirmed(false);
  }

  function payload(execute) {
    const obs = Object.fromEntries(answered);
    return {
      return_request_id: returnItem.id,
      observations: obs,
      serial_verified_manually: serialManual,
      technician_notes: technicianNotes,
      execute_action: execute,
    };
  }

  async function handleAnalyze() {
    if (answered.length === 0) {
      toast.error("Isi minimal satu observasi dengan tingkat keyakinan.");
      return;
    }
    setAnalyzing(true);
    try {
      const res = await api.post("/es/diagnose-rma", payload(false));
      setResult(res.data);
      setConfirmed(false);
    } catch (err) {
      toast.error(err.response?.data?.message || "Gagal menjalankan diagnosa.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleApply() {
    if (!result?.can_execute || !confirmed) return;
    setApplying(true);
    try {
      const res = await api.post("/es/diagnose-rma", payload(true));
      toast.success(res.data.execution_message || "Vonis diterapkan ke klaim.");
      onSuccess?.();
      onClose?.();
    } catch (err) {
      toast.error(err.response?.data?.message || "Gagal menerapkan vonis.");
    } finally {
      setApplying(false);
    }
  }

  const style = result ? VERDICT_STYLE[result.verdict] || VERDICT_STYLE.MANUAL_INSPECTION_REQUIRED : null;
  const ts = context?.troubleshoot_session;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rma-modal-title"
    >
      <div className="relative w-full max-w-3xl rounded-2xl bg-surface border border-line p-6 sm:p-7 shadow-xl text-ink max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 p-1.5 rounded-sm text-ink-muted hover:text-ink hover:bg-surface-muted"
          aria-label="Tutup"
        >
          <X size={18} />
        </button>

        <div className="flex items-center gap-3 border-b border-line pb-4 mb-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent text-accent-on">
            <Cpu size={22} aria-hidden="true" />
          </div>
          <div>
            <h2 id="rma-modal-title" className="font-display text-base font-bold text-ink">
              Diagnosa Kelayakan Garansi
            </h2>
            <p className="text-xs text-ink-secondary">
              {returnItem.return_number || `Klaim #${returnItem.id}`} · {returnItem.product_name || "Unit"}
            </p>
          </div>
        </div>

        {/* Klaim pelanggan */}
        <div className="rounded-lg border border-line bg-surface-muted p-3.5 mb-4 text-xs space-y-1">
          <div className="flex justify-between gap-3">
            <span className="text-ink-muted">Alasan pelanggan</span>
            <span className="font-semibold">{(returnItem.reason_code || "-").replace(/_/g, " ")}</span>
          </div>
          {returnItem.description && (
            <p className="pt-1.5 border-t border-line text-ink-secondary italic">&quot;{returnItem.description}&quot;</p>
          )}
        </div>

        {loadingSetup ? (
          <div className="py-10 text-center text-xs text-ink-muted">
            <Loader2 size={20} className="mx-auto mb-2 animate-spin" aria-hidden="true" />
            Memuat observasi &amp; data garansi...
          </div>
        ) : (
          <>
            {/* Hasil troubleshoot pelanggan */}
            {ts && (
              <div className="rounded-lg border border-status-info-border bg-status-info-bg p-3.5 mb-4 text-xs text-status-info-text">
                <div className="flex items-center gap-1.5 font-bold">
                  <Stethoscope size={14} aria-hidden="true" />
                  <span>Hasil Gear Troubleshooter pelanggan ({ts.session_code})</span>
                </div>
                {ts.diagnoses.length > 0 ? (
                  <ul className="mt-1.5 space-y-0.5">
                    {ts.diagnoses.map((d) => (
                      <li key={d.code}>
                        {d.title} — CF <span className="tabular-nums font-bold">{formatCf(d.cf)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1">Troubleshooter tidak menemukan kesimpulan.</p>
                )}
                {ts.answers.length > 0 && (
                  <p className="mt-1.5 opacity-90">
                    Gejala dilaporkan: {ts.answers.filter((a) => a.cf > 0).map((a) => a.label).join(", ")}
                  </p>
                )}
              </div>
            )}

            {/* Fakta administratif otomatis */}
            <div className="grid sm:grid-cols-2 gap-3 mb-5 text-xs">
              <div className="rounded-lg border border-line p-3">
                <p className="font-bold text-ink mb-1">Masa garansi (otomatis)</p>
                {autoInfo?.warranty ? (
                  <p className="text-ink-secondary">
                    Dibeli {formatDate(autoInfo.warranty.purchased_at)} · {autoInfo.warranty.warranty_months} bulan · berakhir{" "}
                    {formatDate(autoInfo.warranty.warranty_end)} —{" "}
                    <strong className={autoInfo.warranty.is_active ? "text-status-success-text" : "text-status-danger-text"}>
                      {autoInfo.warranty.is_active ? "masih aktif" : "sudah habis"}
                    </strong>
                  </p>
                ) : (
                  <p className="text-ink-muted">Data order tidak tersedia.</p>
                )}
              </div>
              <div className="rounded-lg border border-line p-3">
                <p className="font-bold text-ink mb-1">Nomor seri vs invoice</p>
                {serialAuto ? (
                  <p className="text-status-success-text">
                    Cocok dengan log inventaris ({autoInfo.serial.serial_number})
                  </p>
                ) : (
                  <label className="flex items-start gap-2 text-ink-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={serialManual}
                      onChange={(e) => {
                        setSerialManual(e.target.checked);
                        setResult(null);
                      }}
                      className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
                    />
                    <span>Log serial tidak ditemukan. Saya sudah mencocokkan nomor seri unit dengan invoice secara manual.</span>
                  </label>
                )}
              </div>
            </div>

            {/* Observasi netral */}
            <div className="space-y-4 mb-5">
              <p className="text-xs font-bold text-ink">
                Observasi teknisi — pilih tingkat keyakinan untuk setiap temuan
              </p>
              {Object.entries(grouped).map(([category, list]) => (
                <fieldset key={category} className="space-y-2">
                  <legend className="text-[11px] font-semibold text-ink-muted mb-1">{category}</legend>
                  {list.map((f) => (
                    <div
                      key={f.fact_code}
                      className={`rounded-lg border p-3 ${observations[f.fact_code] > 0 ? "border-accent bg-accent-subtle/40" : "border-line"}`}
                    >
                      <p className="text-xs font-semibold text-ink mb-2">{f.question_text}</p>
                      <CfScaleButtons
                        tone="dark"
                        size="sm"
                        name={f.question_text}
                        value={observations[f.fact_code]}
                        onChange={(cf) => setObs(f.fact_code, cf)}
                      />
                    </div>
                  ))}
                </fieldset>
              ))}
            </div>

            <div className="mb-5">
              <label htmlFor="rma-tech-notes" className="block text-xs font-bold text-ink mb-1.5">
                Catatan teknisi (opsional)
              </label>
              <input
                id="rma-tech-notes"
                type="text"
                value={technicianNotes}
                onChange={(e) => setTechnicianNotes(e.target.value)}
                placeholder="Contoh: pemeriksaan mikroskop pada cover glass sensor"
                className="ot-input text-xs"
              />
            </div>

            <Button
              type="button"
              className="w-full mb-5"
              onClick={handleAnalyze}
              disabled={answered.length === 0}
              loading={analyzing}
            >
              <Cpu size={15} aria-hidden="true" />
              <span>Jalankan Diagnosa</span>
            </Button>
          </>
        )}

        {result && style && (
          <div className="space-y-4 mb-5">
            <div className={`rounded-lg border p-4 ${style.cls}`}>
              <div className="flex items-start gap-2.5">
                <style.Icon size={20} className="shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold">{result.verdict_label}</h3>
                    {result.deciding_cf != null && (
                      <span className="tabular-nums text-xs font-bold">CF {formatCf(result.deciding_cf)}</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed opacity-90">{result.expert_advice}</p>
                  {result.deciding_conclusion?.solution_steps?.length > 0 && (
                    <ol className="mt-2 list-decimal pl-4 text-xs space-y-0.5">
                      {result.deciding_conclusion.solution_steps.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ol>
                  )}
                </div>
              </div>
            </div>

            {result.hypotheses?.length > 0 && (
              <div className="text-xs text-ink-secondary">
                Hipotesis terbentuk:{" "}
                {result.hypotheses.map((h) => `${h.label} (${formatCf(h.cf)})`).join(" · ")}
              </div>
            )}

            <ReasoningTrace trace={result.trace} tone="dark" title="Jejak penalaran" defaultOpen />

            {result.kms_sop_reference && (
              <div className="flex items-center gap-2 text-[11px] text-ink-secondary">
                <BookOpen size={13} className="text-accent shrink-0" aria-hidden="true" />
                <span>
                  SOP terkait: <strong>{result.kms_sop_reference.sop_code}</strong> — {result.kms_sop_reference.title}
                </span>
              </div>
            )}

            {result.can_execute ? (
              <div className="rounded-lg border border-line-strong p-4 space-y-3">
                <label className="flex items-start gap-2 text-xs text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
                  />
                  <span>
                    Saya sudah memeriksa jejak penalaran dan menyetujui vonis{" "}
                    <strong>{result.verdict === "APPROVED_WARRANTY_DEFECT" ? "SETUJUI" : "TOLAK"}</strong> untuk klaim ini.
                  </span>
                </label>
                <Button
                  type="button"
                  variant={result.verdict === "APPROVED_WARRANTY_DEFECT" ? "primary" : "danger"}
                  className="w-full"
                  onClick={handleApply}
                  disabled={!confirmed}
                  loading={applying}
                >
                  <ShieldCheck size={14} aria-hidden="true" />
                  <span>Terapkan Vonis ke Klaim</span>
                </Button>
              </div>
            ) : (
              <p className="text-[11px] text-ink-muted">
                {returnItem.status && returnItem.status !== "requested"
                  ? `Klaim berstatus "${returnItem.status}", vonis hanya dicatat di riwayat konsultasi.`
                  : "Vonis ini tidak mengubah status klaim secara otomatis. Lakukan tindak lanjut manual."}
              </p>
            )}
          </div>
        )}

        <div className="border-t border-line pt-3 flex justify-end">
          <Button type="button" variant="ghost" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </div>
  );
}

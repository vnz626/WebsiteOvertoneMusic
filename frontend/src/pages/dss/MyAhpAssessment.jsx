import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Pencil, Save, Send } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import Skeleton from "../../components/ui/Skeleton";
import PageHeader from "../../components/ui/PageHeader";
import useDocumentTitle from "../../hooks/useDocumentTitle";
import { errorMessage } from "../../utils/format";
import { formatAhpValue } from "./AhpRaterMatrixModal";
import { SAATY_OPTIONS, computeAhpClient, nearestSaatyValue } from "./ahpScale";

export default function MyAhpAssessment() {
  useDocumentTitle("Penilaian AHP");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(null); // 'draft' | 'submitted' | null
  const [criteria, setCriteria] = useState([]);
  const [info, setInfo] = useState({ name: "", role_label: "" });
  const [raterStatus, setRaterStatus] = useState(null); // null | draft | submitted
  const [draft, setDraft] = useState({});
  const [editing, setEditing] = useState(true);
  const [serverResult, setServerResult] = useState(null);
  const [error, setError] = useState("");

  const codes = useMemo(() => criteria.map((c) => c.code), [criteria]);

  function applyServer(data) {
    setCriteria(data.criteria || []);
    setInfo({ name: data.name, role_label: data.role_label });
    setRaterStatus(data.rater_status || null);
    const next = {};
    const cs = (data.criteria || []).map((c) => c.code);
    cs.forEach((a, i) => {
      cs.slice(i + 1).forEach((b) => {
        const key = `${a}_${b}`;
        next[key] = data.exists ? nearestSaatyValue(data.comparisons?.[key]) : 1;
      });
    });
    setDraft(next);
    setServerResult(data.exists ? { cr: data.cr, weights: data.weights, lambda_max: data.lambda_max, ci: data.ci } : null);
    setEditing(data.rater_status !== "submitted");
  }

  useEffect(() => {
    api
      .get("/dss/ahp/my")
      .then((res) => applyServer(res.data))
      .catch((err) => setError(errorMessage(err, "Gagal memuat penilaian Anda")))
      .finally(() => setLoading(false));
  }, []);

  const live = useMemo(() => (codes.length ? computeAhpClient(draft, codes) : null), [draft, codes]);
  const shown = editing ? live : serverResult && {
    cr: serverResult.cr,
    weights: codes.map((c) => serverResult.weights?.[c] ?? 0),
    lambdaMax: serverResult.lambda_max,
    ci: serverResult.ci,
    isConsistent: serverResult.cr <= 0.1,
  };

  async function save(status) {
    setSaving(status);
    try {
      const res = await api.put("/dss/ahp/my", { comparisons: draft, status });
      applyServer(res.data);
      toast.success(res.data.message || (status === "submitted" ? "Penilaian dikirim" : "Draft disimpan"));
    } catch (err) {
      toast.error(errorMessage(err, "Gagal menyimpan penilaian"));
    } finally {
      setSaving(null);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }
  if (error) {
    return <p className="text-sm text-status-danger-text">{error}</p>;
  }

  const crText = shown ? Number(shown.cr).toFixed(4) : "-";
  const consistent = Boolean(shown?.isConsistent);
  const ranking = shown
    ? codes.map((c, i) => ({ code: c, name: criteria[i].name, weight: shown.weights[i] })).sort((a, b) => b.weight - a.weight)
    : [];

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Penilaian AHP Saya"
        description="Bandingkan tingkat kepentingan lima kriteria restock menurut penilaian Anda. Penilaian ini tidak langsung mengubah bobot sistem."
      />

      <section className="space-y-2 rounded-md border border-line bg-surface p-4 text-xs">
        <h2 className="font-display text-sm font-bold text-ink">Cara mengisi</h2>
        <p className="text-ink-secondary">
          Skala 1–9: 1 = sama penting, 3 = sedikit lebih penting, 5 = lebih penting (kuat), 7 = sangat lebih penting,
          9 = mutlak lebih penting; 2, 4, 6, 8 adalah nilai antara. Bila kriteria di kolom yang lebih penting, pilih
          pecahan (1/3, 1/5, ...).
        </p>
        <p className="text-ink-secondary">
          <strong className="text-ink">Cara membaca:</strong> sel pada baris <span className="font-mono">C1</span> dan
          kolom <span className="font-mono">C2</span> menjawab &ldquo;seberapa lebih penting C1 dibanding C2?&rdquo;.
          Bila Anda memilih <span className="font-mono">3</span>, sel baris C2 kolom C1 otomatis terisi{" "}
          <span className="font-mono">1/3</span>. Hanya sel di atas diagonal yang diisi.
        </p>
      </section>

      <section className="space-y-3 rounded-md border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-ink">{info.name}</span>
            <span className="text-ink-secondary">{info.role_label}</span>
            {raterStatus === "submitted" && <Badge tone="success">Sudah dikirim</Badge>}
            {raterStatus === "draft" && <Badge tone="warning">Draft</Badge>}
            {raterStatus === null && <Badge tone="primary">Belum diisi</Badge>}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono tabular-nums text-ink-secondary">CR = {crText}</span>
            <Badge tone={consistent ? "success" : "danger"}>{consistent ? "Konsisten" : "Tidak konsisten"}</Badge>
          </div>
        </div>

        {editing && !consistent && (
          <div
            className="flex items-start gap-2 rounded-sm border border-status-warning-border bg-status-warning-bg p-3 text-xs text-status-warning-text"
            role="alert"
          >
            <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              CR di atas 0,10, sehingga penilaian belum dapat dikirim. Periksa kembali pilihan yang saling bertentangan,
              misalnya A lebih penting dari B, B lebih penting dari C, tetapi C dinilai lebih penting dari A. Anda tetap
              dapat menyimpan sebagai draft.
            </span>
          </div>
        )}

        <div className="overflow-x-auto rounded-sm border border-line">
          <table className="w-full min-w-[640px] text-center text-xs">
            <thead className="border-b border-line bg-surface-muted font-semibold text-ink-secondary">
              <tr>
                <th className="p-2.5 text-left">Kriteria</th>
                {criteria.map((c) => (
                  <th key={c.code} className="p-2.5">
                    {c.code}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {criteria.map((rowC, i) => (
                <tr key={rowC.code}>
                  <td className="whitespace-nowrap bg-surface-muted/40 p-2.5 text-left font-semibold text-ink">
                    <span className="mr-1.5 font-mono">{rowC.code}</span>
                    {rowC.name}
                  </td>
                  {criteria.map((colC, j) => {
                    if (i === j) {
                      return (
                        <td key={colC.code} className="bg-surface-muted p-2.5 font-mono tabular-nums">
                          1
                        </td>
                      );
                    }
                    if (i < j) {
                      const key = `${rowC.code}_${colC.code}`;
                      return (
                        <td key={colC.code} className="p-1.5">
                          {editing ? (
                            <select
                              aria-label={`Perbandingan ${rowC.code} terhadap ${colC.code}`}
                              value={draft[key] ?? 1}
                              onChange={(e) => setDraft((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
                              className="ot-input text-xs"
                            >
                              {SAATY_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="font-mono font-bold tabular-nums">{formatAhpValue(draft[key])}</span>
                          )}
                        </td>
                      );
                    }
                    const inv = draft[`${colC.code}_${rowC.code}`] ?? 1;
                    return (
                      <td key={colC.code} className="p-2.5 font-mono tabular-nums text-ink-muted">
                        {formatAhpValue(1 / inv)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {shown && (
          <div className="space-y-2 text-xs">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {ranking.map((r, idx) => (
                <div key={r.code} className="rounded-sm border border-line bg-surface-muted/60 px-3 py-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-ink">
                      #{idx + 1} {r.code}
                    </span>
                    <span className="font-mono font-bold tabular-nums text-accent">{(r.weight * 100).toFixed(1)}%</span>
                  </div>
                  <p className="mt-1 truncate text-ink-secondary" title={r.name}>
                    {r.name}
                  </p>
                </div>
              ))}
            </div>
            <p className="font-mono tabular-nums text-ink-secondary">
              λmax = {Number(shown.lambdaMax).toFixed(4)} · CI = {Number(shown.ci).toFixed(5)} · CR = {crText}
            </p>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
          {editing ? (
            <>
              <Button variant="secondary" loading={saving === "draft"} disabled={Boolean(saving)} onClick={() => save("draft")}>
                <Save size={14} aria-hidden="true" />
                <span>Simpan draft</span>
              </Button>
              <Button
                variant="primary"
                loading={saving === "submitted"}
                disabled={!consistent || Boolean(saving)}
                onClick={() => save("submitted")}
              >
                <Send size={14} aria-hidden="true" />
                <span>Kirim penilaian</span>
              </Button>
            </>
          ) : (
            <>
              <span className="mr-auto inline-flex items-center gap-1.5 text-xs font-semibold text-status-success-text">
                <CheckCircle2 size={14} aria-hidden="true" />
                Sudah dikirim. Manager akan menggabungkan penilaian yang masuk.
              </span>
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil size={14} aria-hidden="true" />
                <span>Ubah penilaian</span>
              </Button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

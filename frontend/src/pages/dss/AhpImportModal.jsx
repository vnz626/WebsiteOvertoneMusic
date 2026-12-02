import { useRef, useState } from "react";
import { AlertCircle, Check, Download, FileUp } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Modal from "../../components/ui/Modal";
import AhpRaterMatrixModal from "./AhpRaterMatrixModal";
import { errorMessage } from "../../utils/format";

const CODES = ["C1", "C2", "C3", "C4", "C5"];

function downloadTemplate() {
  const lines = ["penilai,peran,kriteria_a,kriteria_b,nilai"];
  for (let i = 0; i < CODES.length; i += 1) {
    for (let j = i + 1; j < CODES.length; j += 1) {
      lines.push(`Penilai 1,Manager,${CODES[i]},${CODES[j]},1`);
    }
  }
  const blob = new Blob([`${lines.join("\r\n")}\r\n`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "templat-penilaian-ahp.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Impor penilaian AHP multi-penilai dari CSV: pratinjau dulu, simpan setelah dikonfirmasi. */
export default function AhpImportModal({ open, onClose, onApplied, criteria = [] }) {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [include, setInclude] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [requestError, setRequestError] = useState("");
  const [matrixView, setMatrixView] = useState(null);

  function reset() {
    setFile(null);
    setPreview(null);
    setInclude([]);
    setRequestError("");
    if (inputRef.current) inputRef.current.value = "";
  }

  function close() {
    reset();
    onClose();
  }

  function buildForm(f, names) {
    const form = new FormData();
    form.append("file", f);
    if (names) form.append("include", JSON.stringify(names));
    return form;
  }

  async function runPreview(f, names) {
    setLoading(true);
    setRequestError("");
    try {
      const res = await api.post("/dss/ahp/import/preview", buildForm(f, names), {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setPreview(res.data);
      setInclude(res.data.valid ? res.data.included || [] : []);
    } catch (err) {
      setPreview(null);
      setRequestError(errorMessage(err, "Gagal membaca berkas CSV."));
    } finally {
      setLoading(false);
    }
  }

  function onFileChange(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    runPreview(f, null);
  }

  function toggleRater(name, checked) {
    const next = checked ? [...include, name] : include.filter((n) => n !== name);
    setInclude(next);
    runPreview(file, next);
  }

  async function commit() {
    setSaving(true);
    try {
      const res = await api.post("/dss/ahp/import/commit", buildForm(file, include), {
        headers: { "Content-Type": "multipart/form-data" },
      });
      toast.success(res.data?.message || "Penilai disimpan");
      reset();
      await onApplied?.();
      onClose();
    } catch (err) {
      setRequestError(errorMessage(err, "Gagal menyimpan penilaian."));
    } finally {
      setSaving(false);
    }
  }

  const valid = Boolean(preview?.valid);
  const combined = preview?.combined || null;
  const combinedOk = Boolean(combined?.metrics?.is_consistent);
  const hasInconsistentIncluded = (preview?.raters || []).some(
    (r) => !r.is_consistent && include.includes(r.name)
  );
  const canSave = valid && include.length > 0 && combinedOk && !loading && !saving;

  const raterColumns = [
    {
      key: "include",
      label: "Sertakan",
      render: (r) => (
        <input
          type="checkbox"
          aria-label={`Sertakan ${r.name}`}
          checked={include.includes(r.name)}
          disabled={loading}
          onChange={(e) => toggleRater(r.name, e.target.checked)}
          className="h-4 w-4 accent-[var(--color-accent)]"
        />
      ),
    },
    {
      key: "name",
      label: "Penilai",
      render: (r) => (
        <div>
          <button
            type="button"
            onClick={() =>
              setMatrixView({
                ...r,
                criteria: criteria.map((c) => ({ code: c.code, name: c.name })),
              })
            }
            className="text-left font-semibold text-ink hover:text-accent hover:underline"
            title="Lihat matriks penilai ini"
          >
            {r.name}
          </button>
          {r.will_replace && (
            <p className="text-xs text-status-warning-text">Menimpa data CSV lama dengan nama yang sama</p>
          )}
        </div>
      ),
    },
    { key: "role", label: "Peran", render: (r) => r.role || "-" },
    {
      key: "cr",
      label: "CR",
      render: (r) => <span className="font-mono tabular-nums">{Number(r.cr).toFixed(4)}</span>,
    },
    {
      key: "status",
      label: "Status",
      render: (r) => <Badge tone={r.is_consistent ? "success" : "danger"}>{r.label}</Badge>,
    },
    {
      key: "view",
      label: "Matriks",
      render: (r) => (
        <button
          type="button"
          onClick={() =>
            setMatrixView({ ...r, criteria: criteria.map((c) => ({ code: c.code, name: c.name })) })
          }
          className="font-semibold text-accent hover:underline"
        >
          Lihat matriks
        </button>
      ),
    },
  ];

  return (
    <Modal
      open={open}
      onClose={close}
      title="Impor Penilaian AHP (CSV)"
      subtitle="Satu berkas dapat memuat beberapa penilai. Penilai hanya disimpan; bobot aktif berubah lewat Gabungkan penilaian."
      size="xl"
    >
      <div className="space-y-4 text-xs">
        <div className="rounded-sm border border-line bg-surface-muted/60 p-3 space-y-2">
          <p className="font-semibold text-ink">Format berkas</p>
          <p className="text-ink-secondary">
            Header wajib <span className="font-mono">penilai,peran,kriteria_a,kriteria_b,nilai</span>. Tiap penilai
            mengisi tepat 10 pasangan (C1–C5, hanya i&lt;j). Nilai 1–9 bila kriteria A lebih penting, atau pecahan
            <span className="font-mono"> 1/3 </span>/ desimal <span className="font-mono">0.333</span> bila B lebih
            penting. Rentang sah 1/9 sampai 9.
          </p>
          <button
            type="button"
            onClick={downloadTemplate}
            className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline"
          >
            <Download size={13} aria-hidden="true" />
            <span>Unduh templat CSV</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="ahp-csv" className="sr-only">
            Berkas CSV penilaian AHP
          </label>
          <input
            ref={inputRef}
            id="ahp-csv"
            type="file"
            accept=".csv,text/csv"
            onChange={onFileChange}
            className="text-xs file:mr-3 file:rounded-sm file:border file:border-line file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-semibold"
          />
          {loading && <span className="text-ink-secondary" role="status">Memproses…</span>}
        </div>

        {requestError && (
          <div className="flex items-start gap-2 rounded-sm border border-status-danger-border bg-status-danger-bg px-3 py-2 text-status-danger-text" role="alert">
            <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{requestError}</span>
          </div>
        )}

        {preview && !preview.valid && (
          <div className="rounded-sm border border-status-danger-border bg-status-danger-bg p-3" role="alert">
            <p className="font-semibold text-status-danger-text">
              {preview.errors.length} kesalahan pada berkas. Perbaiki lalu unggah ulang.
            </p>
            <ul className="mt-2 max-h-52 space-y-1 overflow-y-auto text-ink">
              {preview.errors.map((er, i) => (
                <li key={`${er.row}-${i}`}>
                  <span className="font-mono font-bold">{er.row ? `Baris ${er.row}` : "Berkas"}</span>: {er.message}
                </li>
              ))}
            </ul>
          </div>
        )}

        {valid && (
          <>
            <section className="space-y-2" aria-label="Penilai">
              <h3 className="font-display text-sm font-bold text-ink">Penilai ({preview.raters.length})</h3>
              <DataTable columns={raterColumns} rows={preview.raters} rowKey={(r) => r.name} stickyFirstCol={false} />
              {hasInconsistentIncluded && (
                <p className="flex items-start gap-1.5 text-status-warning-text" role="alert">
                  <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>
                    Penilai dengan CR &gt; 0.10 ikut disertakan. Penilaian yang tidak konsisten dapat menurunkan mutu
                    bobot gabungan.
                  </span>
                </p>
              )}
            </section>

            <section className="space-y-2" aria-label="Matriks gabungan">
              <h3 className="font-display text-sm font-bold text-ink">
                Pratinjau gabungan (rata-rata geometrik, belum diterapkan) · {combined?.rater_count ?? 0} penilai disertakan
              </h3>
              {combined ? (
                <>
                  <div className="overflow-x-auto rounded-md border border-line bg-surface">
                    <table className="w-full text-center font-mono tabular-nums">
                      <thead>
                        <tr className="border-b border-line text-ink-muted">
                          <th className="px-3 py-2" />
                          {preview.criteria_codes.map((c) => (
                            <th key={c} className="px-3 py-2">{c}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {combined.matrix.map((row, i) => (
                          <tr key={preview.criteria_codes[i]}>
                            <th className="px-3 py-2 text-left text-ink-muted">{preview.criteria_codes[i]}</th>
                            {row.map((v, j) => (
                              <td key={j} className={`px-3 py-2 ${i === j ? "text-ink-muted" : "text-ink"}`}>
                                {Number(v).toFixed(2)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {preview.criteria_codes.map((c) => (
                      <div key={c} className="rounded-sm border border-line bg-surface-muted/60 px-3 py-2">
                        <span className="font-mono font-bold text-ink">{c}</span>
                        <span className="float-right font-mono font-bold text-accent tabular-nums">
                          {(combined.metrics.weights[c] * 100).toFixed(1)}%
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="font-mono text-ink-secondary tabular-nums">
                    λmax = {combined.metrics.lambda_max.toFixed(4)} · CI = {combined.metrics.ci.toFixed(5)} · CR ={" "}
                    {combined.metrics.cr.toFixed(4)}{" "}
                    <Badge tone={combinedOk ? "success" : "danger"}>
                      {combinedOk ? "Konsisten" : "Tidak konsisten"}
                    </Badge>
                  </p>
                  {!combinedOk && (
                    <p className="text-status-danger-text" role="alert">
                      CR gabungan di atas 0.10, sehingga tidak dapat disimpan. Ubah daftar penilai yang disertakan.
                    </p>
                  )}
                </>
              ) : (
                <p className="text-ink-secondary">Belum ada penilai yang disertakan.</p>
              )}
            </section>
          </>
        )}

        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Button variant="secondary" onClick={close}>
            Batal
          </Button>
          <Button variant="primary" loading={saving} disabled={!canSave} onClick={commit}>
            {file ? <Check size={14} aria-hidden="true" /> : <FileUp size={14} aria-hidden="true" />}
            <span>Simpan penilai</span>
          </Button>
        </div>
      </div>
      <AhpRaterMatrixModal open={Boolean(matrixView)} onClose={() => setMatrixView(null)} data={matrixView} />
    </Modal>
  );
}

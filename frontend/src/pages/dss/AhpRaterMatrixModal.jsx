import { AlertCircle } from "lucide-react";
import Badge from "../../components/ui/Badge";
import DataTable from "../../components/ui/DataTable";
import Modal from "../../components/ui/Modal";

/** 3 -> "3", 0.3333 -> "1/3", 2.449 -> "2,45" */
export function formatAhpValue(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return "-";
  if (Math.abs(n - 1) < 0.005) return "1";
  const big = n > 1 ? n : 1 / n;
  const rounded = Math.round(big);
  if (Math.abs(big - rounded) < 0.01 && rounded >= 2 && rounded <= 9) {
    return n > 1 ? String(rounded) : `1/${rounded}`;
  }
  return n.toFixed(2).replace(".", ",");
}

/**
 * Pasangan paling menyimpang dari nilai yang konsisten (w_i / w_j).
 * Mengembalikan maksimal `limit` pasangan dengan rasio simpangan terbesar.
 */
function topDeviations(matrix, weights, codes, limit = 2) {
  const pairs = [];
  for (let i = 0; i < codes.length; i += 1) {
    for (let j = i + 1; j < codes.length; j += 1) {
      const given = Number(matrix[i][j]);
      const ideal = Number(weights[codes[i]]) / Number(weights[codes[j]]);
      if (!(given > 0) || !(ideal > 0)) continue;
      const ratio = Math.max(given / ideal, ideal / given);
      pairs.push({ i, j, ratio, given, ideal });
    }
  }
  return pairs.sort((a, b) => b.ratio - a.ratio).slice(0, limit);
}

/**
 * Tampilan baca-saja matriks 5x5 milik satu penilai.
 * `data`: { name, role, cr, is_consistent, matrix[5][5], weights{C1..}, lambda_max, ci, criteria[{code,name}], in_active_matrix? }
 */
export default function AhpRaterMatrixModal({ open, onClose, data }) {
  const criteria = data?.criteria || [];
  const codes = criteria.map((c) => c.code);
  const consistent = Boolean(data?.is_consistent);

  const ranking = data
    ? [...codes].sort((a, b) => Number(data.weights[b]) - Number(data.weights[a]))
    : [];
  const deviations = data && !consistent ? topDeviations(data.matrix, data.weights, codes) : [];
  const deviationKey = new Set(deviations.map((d) => `${d.i}-${d.j}`));

  const weightRows = codes.map((code, idx) => ({
    code,
    name: criteria[idx]?.name,
    weight: Number(data?.weights?.[code] || 0),
    rank: ranking.indexOf(code) + 1,
  }));
  const weightColumns = [
    { key: "rank", label: "Peringkat", render: (r) => <span className="font-mono font-bold">#{r.rank}</span> },
    {
      key: "criterion",
      label: "Kriteria",
      render: (r) => (
        <span>
          <span className="font-mono font-bold text-ink">{r.code}</span>{" "}
          <span className="text-ink-secondary">{r.name}</span>
        </span>
      ),
    },
    {
      key: "weight",
      label: "Bobot",
      render: (r) => <span className="font-mono font-bold tabular-nums">{(r.weight * 100).toFixed(1)}%</span>,
    },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={data ? `${data.name}${data.role ? ` · ${data.role}` : ""}` : "Matriks penilai"}
      subtitle="Matriks perbandingan berpasangan milik satu penilai (hanya baca)."
      size="xl"
    >
      {data && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono tabular-nums text-ink-secondary">CR = {Number(data.cr).toFixed(4)}</span>
            <Badge tone={consistent ? "success" : "danger"}>{consistent ? "Konsisten" : "Tidak konsisten"}</Badge>
            {data.in_active_matrix === false && (
              <span className="text-ink-muted">Tidak ikut dalam matriks gabungan aktif</span>
            )}
          </div>

          {!consistent && (
            <div
              className="flex items-start gap-2 rounded-sm border border-status-warning-border bg-status-warning-bg p-3 text-status-warning-text"
              role="alert"
            >
              <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  CR di atas 0,10: penilaian ini tidak konsisten dan perlu ditinjau ulang oleh penilai.
                </p>
                {deviations.length > 0 && (
                  <p className="mt-1">
                    Pasangan yang paling menyimpang (diberi garis tepi pada tabel):{" "}
                    {deviations
                      .map(
                        (d) =>
                          `${codes[d.i]}-${codes[d.j]} (dinilai ${formatAhpValue(d.given)}, selaras bobot ≈ ${formatAhpValue(d.ideal)})`
                      )
                      .join("; ")}
                    .
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-md border border-line bg-surface">
            <table className="w-full min-w-[520px] text-center font-mono tabular-nums">
              <thead>
                <tr className="border-b border-line text-ink-muted">
                  <th className="px-3 py-2" />
                  {criteria.map((c) => (
                    <th key={c.code} className="px-3 py-2 align-bottom">
                      <span className="block text-ink">{c.code}</span>
                      <span className="block max-w-[110px] truncate font-sans text-[11px] font-normal" title={c.name}>
                        {c.name}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.matrix.map((row, i) => (
                  <tr key={codes[i]}>
                    <th className="px-3 py-2 text-left text-ink">{codes[i]}</th>
                    {row.map((v, j) => {
                      const upper = j > i;
                      const flagged = upper && deviationKey.has(`${i}-${j}`);
                      return (
                        <td
                          key={codes[j]}
                          className={[
                            "px-3 py-2",
                            i === j ? "text-ink-muted" : upper ? "bg-accent/10 font-bold text-ink" : "text-ink-muted/70",
                            flagged ? "outline outline-2 -outline-offset-2 outline-[var(--status-warning-border)]" : "",
                          ].join(" ")}
                        >
                          {formatAhpValue(v)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-ink-muted">
            Sel berlatar (di atas diagonal) adalah nilai yang diisi penilai; sel pudar di bawah diagonal adalah
            kebalikannya.
          </p>

          <DataTable columns={weightColumns} rows={weightRows} rowKey={(r) => r.code} stickyFirstCol={false} />

          <p className="font-mono tabular-nums text-ink-secondary">
            λmax = {Number(data.lambda_max).toFixed(4)} · CI = {Number(data.ci).toFixed(5)} · CR ={" "}
            {Number(data.cr).toFixed(4)}
          </p>
        </div>
      )}
    </Modal>
  );
}

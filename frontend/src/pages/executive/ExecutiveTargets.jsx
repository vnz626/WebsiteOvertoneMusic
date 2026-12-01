import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { Check, Info, Loader2, Lock } from "lucide-react";
import DashboardLayout from "../../components/layout/DashboardLayout";
import Button from "../../components/ui/Button";
import EmptyState from "../../components/ui/EmptyState";
import Skeleton from "../../components/ui/Skeleton";
import { useConfirm } from "../../components/ui/ConfirmDialog";
import { errorMessage } from "../../utils/format";
import { createTarget, deleteTarget, getMeta, getTargets, updateTarget } from "./eis_api";
import { formatKpiValue, periodLabel, statusMeta } from "./eisFormat";

const LOCK_REASON = "Target periode yang sudah ditutup tidak dapat diubah";
const UNIT_HINT = { IDR: "Rp", PCT: "%", COUNT: "jumlah", RATIO: "×" };

function formatInput(value, unit) {
  if (value === null || value === undefined) return "";
  const digits = unit === "IDR" || unit === "COUNT" ? 0 : 2;
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: digits }).format(value);
}

/** "754.600.000" / "2,5" -> angka; null bila bukan angka. */
function parseInput(raw) {
  const clean = raw.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
  const n = Number(clean);
  return clean !== "" && Number.isFinite(n) ? n : null;
}

function TargetCell({ unit, target, actual, locked, label, onSave, onDelete }) {
  const original = target ? formatInput(target.target_value, unit) : "";
  const [value, setValue] = useState(original);
  const [state, setState] = useState("idle"); // idle | saving | saved

  useEffect(() => setValue(original), [original]);

  async function commit() {
    if (locked || state === "saving" || value.trim() === original) return;
    if (value.trim() === "") {
      if (!target) return;
      setState("saving");
      const done = await onDelete(target);
      setState(done ? "saved" : "idle");
      if (!done) setValue(original);
      return;
    }
    const number = parseInput(value);
    if (number === null || number <= 0) {
      toast.error("Isi angka lebih dari 0");
      setValue(original);
      return;
    }
    if (target && number === target.target_value) {
      setValue(original);
      return;
    }
    setState("saving");
    const done = await onSave(number, target);
    setState(done ? "saved" : "idle");
    if (!done) setValue(original);
  }

  const status = actual?.status;
  const meta = status ? statusMeta(status, Boolean(target)) : null;

  return (
    <div className="min-w-[132px]">
      <div className="relative">
        <input
          type="text"
          inputMode="decimal"
          aria-label={label}
          value={value}
          readOnly={locked}
          title={locked ? LOCK_REASON : undefined}
          placeholder={locked ? "—" : "Isi target"}
          onChange={(e) => {
            setValue(e.target.value);
            setState("idle");
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") setValue(original);
          }}
          className={`w-full rounded-sm border border-line px-2 py-1.5 text-right text-xs tabular-nums ${
            locked ? "cursor-not-allowed bg-surface-muted pr-6 text-ink-muted" : "bg-surface text-ink"
          }`}
        />
        {locked && <Lock size={11} aria-hidden="true" className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted" />}
      </div>
      <div className="mt-1 flex min-h-[16px] items-center justify-between gap-1 text-[10px]">
        {meta && actual ? (
          <span className={`inline-flex items-center gap-1 ${meta.text}`} title={`Aktual ${formatKpiValue(actual.actual, unit)}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${meta.bar}`} aria-hidden="true" />
            {meta.label}
          </span>
        ) : (
          <span />
        )}
        <span role="status" className="text-ink-muted">
          {state === "saving" && (
            <span className="inline-flex items-center gap-1">
              <Loader2 size={10} className="animate-spin" aria-hidden="true" /> Menyimpan…
            </span>
          )}
          {state === "saved" && (
            <span className="inline-flex items-center gap-1 text-status-success-text">
              <Check size={10} aria-hidden="true" /> Tersimpan
            </span>
          )}
        </span>
      </div>
    </div>
  );
}

export default function ExecutiveTargets() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab") === "branch" ? "branch" : "company";
  const [meta, setMeta] = useState(null);
  const [grid, setGrid] = useState(null);
  const [error, setError] = useState("");
  const confirm = useConfirm();

  const load = useCallback(
    () =>
      getTargets({ scope: tab })
        .then(setGrid)
        .catch((err) => setError(errorMessage(err, "Gagal memuat target"))),
    [tab]
  );

  useEffect(() => {
    getMeta().then(setMeta).catch((err) => setError(errorMessage(err, "Gagal memuat katalog")));
  }, []);

  useEffect(() => {
    setGrid(null);
    setError("");
    load();
  }, [load]);

  const rows = useMemo(() => {
    if (!meta) return [];
    if (tab === "branch") {
      const revenue = meta.kpis.find((k) => k.kpi_code === "REVENUE");
      return meta.branches.map((b) => ({
        id: `b-${b.branch_key}`, name: b.branch_name, hint: b.city, unit: revenue?.unit || "IDR",
        kpi_code: "REVENUE", branch_key: b.branch_key,
      }));
    }
    return [...meta.kpis]
      .sort((a, b) => a.display_order - b.display_order)
      .map((k) => ({
        id: k.kpi_code, name: k.kpi_name, hint: `${UNIT_HINT[k.unit]} · ${k.direction === "lower_better" ? "makin kecil makin baik" : "makin besar makin baik"}`,
        unit: k.unit, kpi_code: k.kpi_code, branch_key: null,
      }));
  }, [meta, tab]);

  const find = (list, row, period) =>
    list.find((x) => x.kpi_code === row.kpi_code && x.period === period && (x.branch_key ?? null) === row.branch_key);

  async function save(row, period, number, existing) {
    try {
      if (existing) await updateTarget(existing.id, { target_value: number });
      else await createTarget({ kpi_code: row.kpi_code, period, branch_key: row.branch_key, category: null, target_value: number });
      await load();
      return true;
    } catch (err) {
      toast.error(errorMessage(err, "Gagal menyimpan target"));
      return false;
    }
  }

  async function remove(row, period, existing) {
    const ok = await confirm({
      title: "Hapus target?",
      message: `Target ${row.name} untuk ${periodLabel(period)} akan dihapus. Status KPI menjadi "Tanpa target".`,
      confirmText: "Ya, hapus",
      isDanger: true,
    });
    if (!ok) return false;
    try {
      await deleteTarget(existing.id);
      await load();
      return true;
    } catch (err) {
      toast.error(errorMessage(err, "Gagal menghapus target"));
      return false;
    }
  }

  return (
    <DashboardLayout
      title="Target KPI"
      subtitle="Tetapkan target bulanan perusahaan dan target omset tiap cabang. Simpan otomatis saat kolom ditinggalkan atau Enter."
    >
      <div className="space-y-4">
        <div role="tablist" aria-label="Jenis target" className="flex flex-wrap gap-1.5">
          {[
            { id: "company", label: "Target Perusahaan" },
            { id: "branch", label: "Target Omset per Cabang" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setSearchParams(t.id === "branch" ? { tab: "branch" } : {})}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-bold ${
                tab === t.id ? "border-ink bg-ink text-surface" : "border-line bg-surface text-ink-secondary hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <p className="flex items-center gap-1.5 text-xs text-ink-secondary">
          <Info size={13} aria-hidden="true" /> Perubahan target langsung menghitung ulang status KPI periode tersebut.
        </p>

        {error ? (
          <EmptyState
            title="Gagal memuat target"
            description={error}
            action={
              <Button type="button" variant="secondary" onClick={() => { setError(""); load(); }}>
                Coba lagi
              </Button>
            }
          />
        ) : !grid || !meta || grid.scope !== tab ? (
          <Skeleton className="h-96 w-full" />
        ) : (
          <div className="overflow-x-auto rounded-md border border-line bg-surface">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line text-[11px] font-bold text-ink-muted">
                  <th className="sticky left-0 z-10 min-w-[190px] bg-surface px-4 py-3">
                    {tab === "branch" ? "Cabang" : "KPI"}
                  </th>
                  {grid.periods.map((p) => {
                    const locked = p < grid.editable_from;
                    return (
                      <th key={p} className="px-2 py-3 text-right" title={locked ? LOCK_REASON : undefined}>
                        <span className="inline-flex items-center gap-1">
                          {locked && <Lock size={11} aria-label="Terkunci" />}
                          {periodLabel(p)}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row) => (
                  <tr key={row.id}>
                    <th scope="row" className="sticky left-0 z-10 bg-surface px-4 py-2 text-left align-top">
                      <span className="block text-xs font-semibold text-ink">{row.name}</span>
                      <span className="block text-[10px] font-normal text-ink-muted">{row.hint}</span>
                    </th>
                    {grid.periods.map((p) => (
                      <td key={p} className="px-2 py-2 align-top">
                        <TargetCell
                          unit={row.unit}
                          target={find(grid.data, row, p) || null}
                          actual={find(grid.actuals, row, p) || null}
                          locked={p < grid.editable_from}
                          label={`Target ${row.name} ${periodLabel(p)}`}
                          onSave={(number, existing) => save(row, p, number, existing)}
                          onDelete={(existing) => remove(row, p, existing)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

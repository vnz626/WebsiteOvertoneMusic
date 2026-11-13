import { useState } from "react";
import { ChevronDown, ArrowRight } from "lucide-react";

/** Skala jawaban pengguna -> CF_user (lihat backend es_engine.ANSWER_SCALE). */
export const CF_SCALE = [
  { key: "pasti", label: "Pasti ya", cf: 1.0 },
  { key: "hampir_pasti", label: "Hampir pasti", cf: 0.8 },
  { key: "kemungkinan_besar", label: "Kemungkinan besar", cf: 0.6 },
  { key: "mungkin", label: "Mungkin", cf: 0.4 },
  { key: "tidak", label: "Tidak / tidak tahu", cf: 0 },
];

export function formatCf(cf) {
  if (cf === null || cf === undefined) return "—";
  return Number(cf).toFixed(2);
}

/** Tombol skala keyakinan. `value` = cf terpilih (number) atau undefined. */
export function CfScaleButtons({ value, onChange, size = "md", tone = "light", name }) {
  const pad = size === "sm" ? "px-2.5 py-1 text-[11px]" : "px-3.5 py-2 text-xs";
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={name}>
      {CF_SCALE.map((opt) => {
        const active = value === opt.cf;
        const base =
          tone === "light"
            ? active
              ? "bg-[#0F1B2D] text-white border-[#0F1B2D]"
              : "bg-white text-[#0F1B2D] border-[#0F1B2D]/15 hover:border-[#E8622C]"
            : active
            ? "bg-ink text-surface border-ink"
            : "bg-surface text-ink border-line hover:border-accent";
        return (
          <button
            key={opt.key}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.cf)}
            className={`rounded-full border font-semibold transition-colors ${pad} ${base}`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/** Bar CF sederhana 0..1. */
export function CfBar({ cf, tone = "light" }) {
  const pct = Math.max(0, Math.min(1, Number(cf) || 0)) * 100;
  return (
    <div className="flex items-center gap-2">
      <div
        className={`h-1.5 flex-1 rounded-full overflow-hidden ${tone === "light" ? "bg-[#0F1B2D]/10" : "bg-surface-subtle"}`}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={Number(cf) || 0}
        aria-label="Certainty factor"
      >
        <div className="h-full rounded-full bg-[#E8622C]" style={{ width: `${pct}%` }} />
      </div>
      <span className="tabular-nums text-xs font-bold w-10 text-right">{formatCf(cf)}</span>
    </div>
  );
}

/**
 * Explanation facility: daftar langkah penembakan rule.
 * trace item: {step, rule_code, rule_title, premises:[{code,label,cf}], premise_cf, rule_cf,
 *              concludes, concludes_label, cf_rule_output, cf_before, cf_after, combined}
 */
export function ReasoningTrace({ trace, tone = "light", defaultOpen = false, title = "Bagaimana sistem menyimpulkan ini?" }) {
  const [open, setOpen] = useState(defaultOpen);
  if (!trace || trace.length === 0) return null;
  const muted = tone === "light" ? "text-[#3A4A63]" : "text-ink-secondary";
  const strong = tone === "light" ? "text-[#0F1B2D]" : "text-ink";
  const border = tone === "light" ? "border-[#0F1B2D]/10" : "border-line";
  const chip = tone === "light" ? "bg-[#0F1B2D]/[0.05]" : "bg-surface-muted";

  return (
    <div className={`rounded-xl border ${border}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`w-full flex items-center justify-between gap-2 px-4 py-3 text-xs font-bold ${strong}`}
      >
        <span>{title}</span>
        <ChevronDown size={15} className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <ol className={`border-t ${border} px-4 py-3 space-y-3`}>
          {trace.map((t) => (
            <li key={`${t.step}-${t.rule_code}`} className="text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                {t.premises.filter((p) => p.cf !== null && p.cf !== undefined).map((p, i) => (
                  <span key={p.code} className="inline-flex items-center gap-1">
                    {i > 0 && <span className={muted}>&amp;</span>}
                    <span className={`rounded-md px-2 py-0.5 ${chip} ${strong}`} title={p.code}>
                      {p.label} <span className="tabular-nums font-bold">({formatCf(p.cf)})</span>
                    </span>
                  </span>
                ))}
                <ArrowRight size={13} className={muted} aria-hidden="true" />
                <span className="font-mono text-[11px] font-bold text-[#E8622C]">{t.rule_code}</span>
                <ArrowRight size={13} className={muted} aria-hidden="true" />
                <span className={`rounded-md px-2 py-0.5 font-semibold ${chip} ${strong}`} title={t.concludes}>
                  {t.concludes_label} <span className="tabular-nums font-bold">({formatCf(t.cf_after)})</span>
                </span>
              </div>
              <p className={`mt-1 tabular-nums ${muted}`}>
                CF premis {formatCf(t.premise_cf)} × CF rule {formatCf(t.rule_cf)} = {formatCf(t.cf_rule_output)}
                {t.combined &&
                  ` · digabung dengan CF sebelumnya ${formatCf(t.cf_before)}: ${formatCf(t.cf_before)} + ${formatCf(
                    t.cf_rule_output
                  )} × (1 − ${formatCf(t.cf_before)}) = ${formatCf(t.cf_after)}`}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

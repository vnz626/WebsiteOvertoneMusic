import { forwardRef } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import Badge from "../../../components/ui/Badge";
import Button from "../../../components/ui/Button";
import { alertUnit, formatKpiValue, formatWib, periodLabel, relativeTime, severityMeta } from "../eisFormat";

const STATUS_TEXT = { open: "Terbuka", acknowledged: "Diketahui", resolved: "Selesai" };

/** Kartu alert. `compact` dipakai di Ringkasan Eksekutif. */
const AlertItem = forwardRef(function AlertItem(
  { alert, compact = false, highlighted = false, busy = false, onAcknowledge, onResolve },
  ref
) {
  const sev = severityMeta(alert.severity);
  const unit = alertUnit(alert.metric, alert.unit);

  return (
    <article
      ref={ref}
      id={`alert-${alert.alert_code}`}
      className={`rounded-md border border-line border-l-4 bg-surface p-4 ${sev.border} ${
        highlighted ? "ring-2 ring-accent" : ""
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={sev.tone}>{sev.label}</Badge>
        <span className="text-xs font-bold text-ink">{alert.scope_label}</span>
        {alert.period && <span className="text-[11px] text-ink-muted">· {periodLabel(alert.period)}</span>}
        {!compact && <span className="ml-auto text-[11px] text-ink-muted">{STATUS_TEXT[alert.status]}</span>}
      </div>
      <p className="mt-2 text-sm text-ink leading-relaxed">{alert.message}</p>

      {!compact && (
        <>
          <p className="mt-1.5 text-xs text-ink-secondary tabular-nums">
            Nilai {formatKpiValue(alert.metric_value, unit)} · Ambang {formatKpiValue(alert.threshold_value, unit)}
          </p>
          <p className="mt-1 text-[11px] text-ink-muted">
            Terdeteksi {relativeTime(alert.detected_at)} ({formatWib(alert.detected_at)}) · {alert.alert_code}
          </p>
          {alert.acknowledged_at && (
            <p className="text-[11px] text-ink-muted">
              Diketahui oleh {alert.acknowledged_by_name || "—"} · {formatWib(alert.acknowledged_at)}
            </p>
          )}
          {alert.resolved_at && (
            <p className="text-[11px] text-ink-muted">Diselesaikan {formatWib(alert.resolved_at)}</p>
          )}
        </>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!compact && alert.status === "open" && (
          <Button type="button" variant="secondary" disabled={busy} onClick={() => onAcknowledge(alert)}>
            Tandai Diketahui
          </Button>
        )}
        {!compact && alert.status !== "resolved" && (
          <Button type="button" variant="outline" disabled={busy} onClick={() => onResolve(alert)}>
            Selesaikan
          </Button>
        )}
        {alert.drilldown_url ? (
          <Link
            to={alert.drilldown_url}
            className="inline-flex items-center gap-1 text-xs font-bold text-accent hover:underline"
          >
            Lihat Detail <ArrowRight size={13} aria-hidden="true" />
          </Link>
        ) : (
          alert.scope_level === "supplier" && (
            <span className="text-xs text-ink-muted">Cek daftar PO di modul TPS</span>
          )
        )}
      </div>
    </article>
  );
});

export default AlertItem;

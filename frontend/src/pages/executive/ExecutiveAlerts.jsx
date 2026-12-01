import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { Pencil } from "lucide-react";
import DashboardLayout from "../../components/layout/DashboardLayout";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import EmptyState from "../../components/ui/EmptyState";
import Modal from "../../components/ui/Modal";
import Skeleton from "../../components/ui/Skeleton";
import { useConfirm } from "../../components/ui/ConfirmDialog";
import { errorMessage } from "../../utils/format";
import {
  acknowledgeAlert,
  getAlertRules,
  getAlerts,
  resolveAlert,
  updateAlertRule,
} from "./eis_api";
import { alertUnit, formatKpiValue, severityMeta } from "./eisFormat";
import AlertItem from "./components/AlertItem";

const TABS = [
  { id: "open", label: "Terbuka" },
  { id: "acknowledged", label: "Diketahui" },
  { id: "resolved", label: "Selesai" },
];
const SEVERITIES = [
  { id: "", label: "Semua" },
  { id: "critical", label: "Kritis" },
  { id: "warning", label: "Peringatan" },
  { id: "info", label: "Info" },
];
const METRIC_LABEL = {
  achievement_pct: "Capaian",
  change_pct: "Perubahan",
  actual_value: "Nilai",
  po_overdue_count: "PO terlambat",
};
const SCOPE_LABEL = {
  company: "Perusahaan",
  branch: "Cabang",
  category: "Kategori",
  supplier: "Supplier",
};
const CHANNEL_LABEL = { in_app: "Lonceng", whatsapp: "WhatsApp" };

const scopeText = (scope) =>
  scope
    .split(",")
    .map((s) => SCOPE_LABEL[s] || s)
    .join(" & ");
const thresholdText = (rule) =>
  formatKpiValue(rule.threshold_value, alertUnit(rule.metric, rule.unit));

function RuleModal({ rule, onClose, onSaved }) {
  const [form, setForm] = useState({
    threshold_value: String(rule.threshold_value),
    severity: rule.severity,
    cooldown_hours: String(rule.cooldown_hours),
    notify_channels: rule.notify_channels,
  });
  const [saving, setSaving] = useState(false);

  function toggleChannel(ch) {
    setForm((f) => ({
      ...f,
      notify_channels: f.notify_channels.includes(ch)
        ? f.notify_channels.filter((c) => c !== ch)
        : [...f.notify_channels, ch],
    }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await updateAlertRule(rule.id, {
        threshold_value: Number(form.threshold_value),
        severity: form.severity,
        cooldown_hours: Number(form.cooldown_hours),
        notify_channels: form.notify_channels,
      });
      toast.success(
        "Aturan disimpan. Klik Refresh Data di Ringkasan Eksekutif untuk memindai ulang.",
        { duration: 5000 }
      );
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal menyimpan aturan"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal isOpen onClose={onClose} title="Ubah Aturan Peringatan" subtitle={rule.rule_name}>
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <label className="block">
          <span className="font-bold text-ink">
            Ambang ({METRIC_LABEL[rule.metric]} {rule.operator} …)
          </span>
          <input
            type="number"
            step="any"
            required
            value={form.threshold_value}
            onChange={(e) => setForm({ ...form, threshold_value: e.target.value })}
            className="ot-input mt-1"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="font-bold text-ink">Tingkat</span>
            <select
              value={form.severity}
              onChange={(e) => setForm({ ...form, severity: e.target.value })}
              className="ot-input mt-1"
            >
              <option value="info">Info</option>
              <option value="warning">Peringatan</option>
              <option value="critical">Kritis</option>
            </select>
          </label>
          <label className="block">
            <span className="font-bold text-ink">Jeda ulang (jam)</span>
            <input
              type="number"
              min="1"
              max="720"
              required
              value={form.cooldown_hours}
              onChange={(e) => setForm({ ...form, cooldown_hours: e.target.value })}
              className="ot-input mt-1"
            />
          </label>
        </div>
        <fieldset>
          <legend className="font-bold text-ink">Kanal notifikasi</legend>
          <div className="mt-1 flex gap-4">
            {Object.entries(CHANNEL_LABEL).map(([id, label]) => (
              <label key={id} className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={form.notify_channels.includes(id)}
                  onChange={() => toggleChannel(id)}
                  className="h-4 w-4 accent-[var(--color-accent)]"
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" loading={saving}>
            Simpan
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function AlertRulesTab() {
  const [rules, setRules] = useState(null);
  const [editing, setEditing] = useState(null);

  const load = useCallback(() => {
    getAlertRules()
      .then((r) => setRules(r.data))
      .catch((err) => toast.error(errorMessage(err, "Gagal memuat aturan")));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleActive(rule) {
    try {
      await updateAlertRule(rule.id, { is_active: !rule.is_active });
      toast.success(`Aturan ${!rule.is_active ? "diaktifkan" : "dinonaktifkan"}`);
      load();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal mengubah aturan"));
    }
  }

  return (
    <section className="overflow-x-auto rounded-md border border-line bg-surface">
      {!rules ? (
        <div className="p-4">
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <table className="w-full min-w-[860px] text-left text-xs">
          <thead>
            <tr className="border-b border-line text-xs font-bold text-ink-muted">
              <th className="px-4 py-3">Aturan</th>
              <th className="px-4 py-3">KPI</th>
              <th className="px-4 py-3">Kondisi</th>
              <th className="px-4 py-3">Cakupan</th>
              <th className="px-4 py-3">Tingkat</th>
              <th className="px-4 py-3">Kanal</th>
              <th className="px-4 py-3 text-right">Jeda</th>
              <th className="px-4 py-3">Aktif</th>
              <th className="px-4 py-3">
                <span className="sr-only">Ubah</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rules.map((rule) => {
              const sev = severityMeta(rule.severity);
              return (
                <tr key={rule.id} className={rule.is_active ? "" : "opacity-60"}>
                  <td className="px-4 py-3">
                    <span className="font-semibold text-ink">{rule.rule_name}</span>
                    <span className="block font-mono text-xs text-ink-muted">
                      {rule.rule_code}
                    </span>
                  </td>
                  <td className="px-4 py-3">{rule.kpi_name || "—"}</td>
                  <td className="px-4 py-3 tabular-nums">
                    {METRIC_LABEL[rule.metric]} {rule.operator} {thresholdText(rule)}
                  </td>
                  <td className="px-4 py-3">{scopeText(rule.scope_level)}</td>
                  <td className="px-4 py-3">
                    <Badge tone={sev.tone}>{sev.label}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    {rule.notify_channels.map((c) => CHANNEL_LABEL[c] || c).join(", ") || "—"}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {rule.cooldown_hours} jam
                  </td>
                  <td className="px-4 py-3">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        role="switch"
                        checked={rule.is_active}
                        onChange={() => toggleActive(rule)}
                        className="h-4 w-4 accent-[var(--color-accent)]"
                      />
                      <span>{rule.is_active ? "Aktif" : "Nonaktif"}</span>
                    </label>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button type="button" variant="ghost" onClick={() => setEditing(rule)}>
                      <Pencil size={13} aria-hidden="true" /> Ubah
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {editing && (
        <RuleModal
          rule={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </section>
  );
}

export default function ExecutiveAlerts() {
  const [searchParams, setSearchParams] = useSearchParams();
  const focus = searchParams.get("focus");
  const viewTab = searchParams.get("view") === "rules" ? "rules" : "alerts";
  const tab = searchParams.get("status") || "open";
  const severity = searchParams.get("severity") || "";
  const [alerts, setAlerts] = useState([]);
  const [counts, setCounts] = useState({ open: 0, acknowledged: 0, resolved: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const focusRef = useRef(null);
  const confirm = useConfirm();

  const load = useCallback(
    (silent = false) => {
      if (!silent) setLoading(true);
      setError("");
      return getAlerts({ status: tab, ...(severity ? { severity } : {}), limit: 200 })
        .then((res) => {
          setAlerts(res.data);
          setCounts(res.counts);
        })
        .catch((err) => setError(errorMessage(err, "Gagal memuat peringatan")))
        .finally(() => setLoading(false));
    },
    [tab, severity]
  );

  useEffect(() => {
    load();
  }, [load]);

  // Dari notifikasi (?focus=kode): pindah ke tab tempat alert itu berada
  useEffect(() => {
    if (!focus || searchParams.get("status")) return;
    getAlerts({ status: "all", limit: 200 }).then((res) => {
      const found = res.data.find((a) => a.alert_code === focus);
      if (found && found.status !== "open") {
        setSearchParams({ focus, status: found.status }, { replace: true });
      }
    });
  }, [focus, searchParams, setSearchParams]);

  useEffect(() => {
    if (!loading && focus && focusRef.current) {
      focusRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [loading, focus, alerts]);

  function setParam(next) {
    const params = { status: tab, severity, view: viewTab === "rules" ? "rules" : "", ...next };
    Object.keys(params).forEach((k) => !params[k] && delete params[k]);
    setSearchParams(params);
  }

  async function act(alert, action, successText) {
    setBusyId(alert.id);
    try {
      await action(alert.id);
      toast.success(successText);
      await load(true);
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memperbarui peringatan"));
      await load(true);
    } finally {
      setBusyId(null);
    }
  }

  async function handleResolve(alert) {
    const ok = await confirm({
      title: "Selesaikan peringatan?",
      message: `${alert.alert_code}: ${alert.message}`,
      confirmText: "Ya, selesaikan",
    });
    if (ok) act(alert, resolveAlert, "Peringatan diselesaikan");
  }

  return (
    <DashboardLayout
      title="Peringatan"
      subtitle="Pengecualian KPI dan pengaturan ambang peringatan eksekutif."
    >
      <div className="space-y-5">
        {/* Tab Pemisah: Peringatan vs Aturan (4.7) */}
        <div
          role="tablist"
          aria-label="Tampilan Peringatan EIS"
          className="inline-flex rounded-sm border border-line bg-surface-muted p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === "alerts"}
            onClick={() => setParam({ view: null })}
            className={`rounded-xs px-4 py-1.5 text-xs font-semibold transition-colors ${
              viewTab === "alerts"
                ? "bg-surface text-ink border border-line"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            Peringatan
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === "rules"}
            onClick={() => setParam({ view: "rules" })}
            className={`rounded-xs px-4 py-1.5 text-xs font-semibold transition-colors ${
              viewTab === "rules"
                ? "bg-surface text-ink border border-line"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            Aturan
          </button>
        </div>

        {viewTab === "rules" ? (
          <AlertRulesTab />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div role="tablist" aria-label="Status peringatan" className="flex flex-wrap gap-1.5">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === t.id}
                    onClick={() => setParam({ status: t.id, focus: null })}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-bold ${
                      tab === t.id
                        ? "border-ink bg-ink text-surface"
                        : "border-line bg-surface text-ink-secondary hover:text-ink"
                    }`}
                  >
                    {t.label} <span className="tabular-nums">({counts[t.id]})</span>
                  </button>
                ))}
              </div>
              <div role="group" aria-label="Filter tingkat" className="flex flex-wrap gap-1.5">
                {SEVERITIES.map((s) => (
                  <button
                    key={s.id || "all"}
                    type="button"
                    aria-pressed={severity === s.id}
                    onClick={() => setParam({ severity: s.id })}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                      severity === s.id
                        ? "border-accent bg-accent-subtle text-accent"
                        : "border-line text-ink-secondary hover:text-ink"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="space-y-3">
                <Skeleton className="h-32 w-full" />
                <Skeleton className="h-32 w-full" />
              </div>
            ) : error ? (
              <EmptyState
                title="Gagal memuat peringatan"
                description={error}
                action={
                  <Button type="button" variant="secondary" onClick={() => load()}>
                    Coba lagi
                  </Button>
                }
              />
            ) : alerts.length === 0 ? (
              <EmptyState
                title="Tidak ada peringatan"
                description="Tidak ada peringatan pada tab dan filter ini."
              />
            ) : (
              <div className="space-y-3">
                {alerts.map((a) => (
                  <AlertItem
                    key={a.id}
                    ref={a.alert_code === focus ? focusRef : null}
                    alert={a}
                    highlighted={a.alert_code === focus}
                    busy={busyId === a.id}
                    onAcknowledge={(x) => act(x, acknowledgeAlert, "Ditandai diketahui")}
                    onResolve={handleResolve}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}

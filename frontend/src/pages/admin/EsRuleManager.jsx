import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Cpu, Plus, RefreshCw } from "lucide-react";
import api from "../../api";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import Modal from "../../components/ui/Modal";
import { errorMessage } from "../../utils/format";

export default function EsRuleManager() {
  const [esRules, setEsRules] = useState([]);
  const [esLabels, setEsLabels] = useState({});
  const [loadingRules, setLoadingRules] = useState(true);
  const [showRuleForm, setShowRuleForm] = useState(false);

  const loadEsRules = useCallback(() => {
    setLoadingRules(true);
    api
      .get("/es/rules", { params: { domain: "gear_troubleshoot" } })
      .then((r) => {
        setEsRules(r.data?.data || []);
        setEsLabels(r.data?.labels || {});
      })
      .catch((e) => toast.error(errorMessage(e, "Gagal memuat aturan pakar ES")))
      .finally(() => setLoadingRules(false));
  }, []);

  useEffect(() => {
    loadEsRules();
  }, [loadEsRules]);

  const handleToggleRule = async (rule) => {
    try {
      const res = await api.put(`/es/rules/${rule.id}`, {
        is_active: !rule.is_active,
      });
      if (res.data?.success) {
        toast.success(
          `Aturan ${rule.rule_code} berhasil ${!rule.is_active ? "diaktifkan" : "dinonaktifkan"}`
        );
        setEsRules((prev) =>
          prev.map((r) => (r.id === rule.id ? { ...r, is_active: !rule.is_active } : r))
        );
      }
    } catch (e) {
      toast.error(errorMessage(e, "Gagal mengubah status aturan ES"));
    }
  };

  return (
    <div className="space-y-6 pb-6">
      <div className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink flex items-center gap-2.5">
            <Cpu size={22} className="text-accent" aria-hidden="true" />
            Basis Aturan Pakar
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-ink-secondary max-w-[75ch]">
            Aturan IF-THEN forward chaining untuk Gear Troubleshooter. Hipotesis H_* dapat memicu aturan lain; D_* adalah diagnosis akhir.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={loadEsRules} disabled={loadingRules}>
            <RefreshCw size={13} className={loadingRules ? "animate-spin" : ""} aria-hidden="true" />
            <span>{loadingRules ? "Memuat..." : "Segarkan"}</span>
          </Button>
          <Button type="button" variant="primary" size="sm" onClick={() => setShowRuleForm(true)}>
            <Plus size={14} aria-hidden="true" />
            <span>Tambah Aturan</span>
          </Button>
        </div>
      </div>

      <div className="rounded-md border border-line bg-surface p-6 space-y-4">
        <p className="text-xs font-bold text-ink">{esRules.length} aturan aktif &amp; arsip</p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-line text-[11px] font-bold text-ink-muted">
                <th className="py-3 px-4">Kode</th>
                <th className="py-3 px-4">IF (premis)</th>
                <th className="py-3 px-4">THEN (kesimpulan)</th>
                <th className="py-3 px-4 text-center">CF</th>
                <th className="py-3 px-4 text-center">Prioritas</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-right">Kontrol</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loadingRules ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-ink-muted">
                    Memuat basis aturan...
                  </td>
                </tr>
              ) : esRules.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-ink-muted">
                    Belum ada aturan Gear Troubleshooter.
                  </td>
                </tr>
              ) : (
                esRules.map((rule) => {
                  const cond = Array.isArray(rule.conditions_json)
                    ? { all: rule.conditions_json }
                    : rule.conditions_json || {};
                  const isHyp = rule.conclusion_verdict?.startsWith("H_");
                  return (
                    <tr key={rule.id} className={rule.is_active ? "" : "opacity-60"}>
                      <td className="py-3.5 px-4 align-top">
                        <span className="font-mono text-xs font-bold text-accent">{rule.rule_code}</span>
                        <span className="block text-[11px] text-ink-secondary mt-0.5 max-w-[14rem]">
                          {rule.title}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 align-top max-w-sm">
                        {cond.any?.length > 0 && (
                          <p className="text-ink-secondary">
                            <span className="font-semibold text-ink">SALAH SATU:</span>{" "}
                            {cond.any.map((c) => esLabels[c] || c).join(" / ")}
                          </p>
                        )}
                        {cond.all?.length > 0 && (
                          <p className="text-ink-secondary mt-0.5">
                            {cond.any?.length > 0 && <span className="font-semibold text-ink">DAN </span>}
                            {cond.all.map((c) => esLabels[c] || c).join(" + ")}
                          </p>
                        )}
                        <p className="font-mono text-[10px] text-ink-muted mt-1 break-words">
                          {[...(cond.any || []), ...(cond.all || [])].join(", ")}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <p className={`font-semibold ${isHyp ? "text-ink-secondary" : "text-ink"}`}>
                          {esLabels[rule.conclusion_verdict] || rule.conclusion_verdict}
                        </p>
                        <p className="font-mono text-[10px] text-ink-muted mt-0.5">
                          {rule.conclusion_verdict} · {isHyp ? "hipotesis" : rule.action_type?.replace(/_/g, " ")}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 align-top text-center font-mono font-bold">
                        {Number(rule.certainty_factor).toFixed(2)}
                      </td>
                      <td className="py-3.5 px-4 align-top text-center font-mono">{rule.priority ?? 0}</td>
                      <td className="py-3.5 px-4 align-top text-center">
                        <Badge variant={rule.is_active ? "success" : "neutral"}>
                          {rule.is_active ? "Aktif" : "Nonaktif"}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 align-top text-right">
                        <button
                          type="button"
                          onClick={() => handleToggleRule(rule)}
                          className="rounded-full border border-line px-3 py-1 text-[11px] font-semibold text-ink hover:border-line-strong hover:bg-surface-muted"
                        >
                          {rule.is_active ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showRuleForm && (
        <EsRuleFormModal
          rules={esRules}
          labels={esLabels}
          onClose={() => setShowRuleForm(false)}
          onSaved={() => {
            setShowRuleForm(false);
            loadEsRules();
          }}
        />
      )}
    </div>
  );
}

function EsRuleFormModal({ rules, labels, onClose, onSaved }) {
  const domain = "gear_troubleshoot";
  const [facts, setFacts] = useState([]);
  const [form, setForm] = useState({
    rule_code: "",
    title: "",
    mode: "all",
    premises: [],
    conclusion: "",
    certainty_factor: 0.8,
    priority: 0,
    explanation: "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .get("/es/facts", { params: { domain } })
      .then((r) => setFacts(r.data?.data || []))
      .catch(() => setFacts([]));
  }, []);

  const derived = useMemo(() => {
    const codes = new Set(rules.map((r) => r.conclusion_verdict));
    return [...codes].sort();
  }, [rules]);

  const premiseOptions = useMemo(
    () => [
      ...facts.map((f) => ({ code: f.fact_code, label: f.label, group: f.category })),
      ...derived.map((c) => ({
        code: c,
        label: labels[c] || c,
        group: c.startsWith("H_") ? "Hipotesis (H_)" : "Diagnosis (D_)",
      })),
    ],
    [facts, derived, labels]
  );

  function togglePremise(code) {
    setForm((f) => ({
      ...f,
      premises: f.premises.includes(code) ? f.premises.filter((c) => c !== code) : [...f.premises, code],
    }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post("/es/rules", {
        domain,
        rule_code: form.rule_code.trim() || undefined,
        title: form.title.trim(),
        conditions_json: { [form.mode]: form.premises },
        conclusion_verdict: form.conclusion.trim().toUpperCase(),
        certainty_factor: Number(form.certainty_factor),
        priority: Number(form.priority),
        explanation: form.explanation.trim(),
      });
      toast.success("Aturan ditambahkan");
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal menambah aturan"));
    } finally {
      setSaving(false);
    }
  }

  const grouped = premiseOptions.reduce((acc, o) => {
    (acc[o.group] = acc[o.group] || []).push(o);
    return acc;
  }, {});

  return (
    <Modal
      open={true}
      onClose={onClose}
      title="Tambah Aturan Pakar"
      subtitle="Domain: Gear Troubleshooter. Premis boleh berupa fakta input maupun kesimpulan rule lain."
      maxWidth="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="font-bold text-ink">Kode rule</span>
            <input
              value={form.rule_code}
              onChange={(e) => setForm({ ...form, rule_code: e.target.value })}
              placeholder="mis. TS-32"
              className="ot-input mt-1"
            />
          </label>
          <label className="block">
            <span className="font-bold text-ink">Judul</span>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="ot-input mt-1"
            />
          </label>
        </div>

        <fieldset>
          <legend className="font-bold text-ink mb-1">Premis IF</legend>
          <div className="flex flex-wrap gap-3 mb-2">
            {[
              { v: "all", l: "Semua harus terpenuhi (AND)" },
              { v: "any", l: "Salah satu cukup (OR)" },
            ].map((o) => (
              <label key={o.v} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="es-mode"
                  checked={form.mode === o.v}
                  onChange={() => setForm({ ...form, mode: o.v })}
                  className="accent-[var(--color-accent)]"
                />
                {o.l}
              </label>
            ))}
          </div>
          <div className="max-h-56 overflow-y-auto rounded-md border border-line p-3 space-y-3">
            {Object.entries(grouped).map(([group, opts]) => (
              <div key={group}>
                <p className="text-[11px] font-semibold text-ink-muted mb-1">{group}</p>
                <div className="grid sm:grid-cols-2 gap-1">
                  {opts.map((o) => (
                    <label key={o.code} className="flex items-start gap-1.5">
                      <input
                        type="checkbox"
                        checked={form.premises.includes(o.code)}
                        onChange={() => togglePremise(o.code)}
                        className="mt-0.5 accent-[var(--color-accent)]"
                      />
                      <span>
                        {o.label} <span className="font-mono text-[10px] text-ink-muted">{o.code}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </fieldset>

        <div className="grid sm:grid-cols-3 gap-3">
          <label className="block">
            <span className="font-bold text-ink">Kesimpulan THEN (H_* / D_*)</span>
            <input
              required
              list="es-conclusion-options"
              value={form.conclusion}
              onChange={(e) => setForm({ ...form, conclusion: e.target.value })}
              placeholder="mis. H_THERMAL"
              className="ot-input mt-1 font-mono"
            />
            <datalist id="es-conclusion-options">
              {derived.map((c) => (
                <option key={c} value={c}>
                  {labels[c] || c}
                </option>
              ))}
            </datalist>
          </label>
          <label className="block">
            <span className="font-bold text-ink">Certainty factor (0–1]</span>
            <input
              type="number"
              step="0.05"
              min="0.05"
              max="1"
              required
              value={form.certainty_factor}
              onChange={(e) => setForm({ ...form, certainty_factor: e.target.value })}
              className="ot-input mt-1"
            />
          </label>
          <label className="block">
            <span className="font-bold text-ink">Prioritas</span>
            <input
              type="number"
              step="1"
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
              className="ot-input mt-1"
            />
          </label>
        </div>

        <label className="block">
          <span className="font-bold text-ink">Penjelasan</span>
          <textarea
            rows={2}
            value={form.explanation}
            onChange={(e) => setForm({ ...form, explanation: e.target.value })}
            className="ot-input mt-1"
          />
        </label>

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <Button type="button" variant="ghost" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" loading={saving} disabled={form.premises.length === 0}>
            Simpan Aturan
          </Button>
        </div>
      </form>
    </Modal>
  );
}

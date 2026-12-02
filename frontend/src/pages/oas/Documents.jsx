import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import api from "../../api";
import { errorMessage, formatDateTime } from "../../utils/format";
import DataTable from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import PageHeader from "../../components/ui/PageHeader";
import PrintPdfButton from "./PrintPdfButton";
import { todayWib } from "./oasUtils";

export default function Documents() {
  const [types, setTypes] = useState([]);
  const [type, setType] = useState("");
  const [references, setReferences] = useState([]);
  const [refId, setRefId] = useState("");
  const [date, setDate] = useState(todayWib());
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/oas/documents/history");
      setHistory(res.data.data || []);
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memuat riwayat dokumen."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
    api
      .get("/oas/documents/types")
      .then((res) => {
        const list = res.data.data || [];
        setTypes(list);
        setType(list[0]?.type || "");
      })
      .catch((err) => toast.error(errorMessage(err, "Gagal memuat jenis dokumen.")));
  }, [loadHistory]);

  useEffect(() => {
    setReferences([]);
    setRefId("");
    if (!type || type === "daily") return undefined;
    let stale = false;
    api
      .get("/oas/documents/references", { params: { type } })
      .then((res) => {
        if (stale) return;
        const list = res.data.data || [];
        setReferences(list);
        setRefId(list[0]?.id || "");
      })
      .catch((err) => toast.error(errorMessage(err, "Gagal memuat referensi.")));
    return () => {
      stale = true;
    };
  }, [type]);

  const columns = [
    { key: "label", label: "Dokumen", render: (r) => <span className="font-semibold">{r.label}</span> },
    { key: "reference", label: "Referensi", render: (r) => <span className="font-mono">{r.reference}</span> },
    { key: "created_by_name", label: "Dibuat oleh" },
    { key: "created_at", label: "Waktu", render: (r) => formatDateTime(r.created_at) },
    {
      key: "actions",
      label: "Aksi",
      align: "right",
      render: (r) => <PrintPdfButton type={r.doc_type} refId={r.ref_id} label="Cetak ulang" onDone={loadHistory} />,
    },
  ];

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Dokumen"
        description="Terbitkan dokumen PDF dari data transaksi. Setiap penerbitan tercatat di riwayat."
        onRefresh={loadHistory}
        loading={loading}
      />

      <section className="grid grid-cols-1 items-end gap-3 rounded-md border border-line bg-surface p-4 md:grid-cols-[14rem_1fr_auto]">
        <label className="block text-xs font-semibold text-ink-secondary">
          Jenis dokumen
          <select className="ot-input mt-1" value={type} onChange={(e) => setType(e.target.value)}>
            {types.map((t) => (
              <option key={t.type} value={t.type}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        {type === "daily" ? (
          <label className="block text-xs font-semibold text-ink-secondary">
            Tanggal laporan
            <input type="date" className="ot-input mt-1" max={todayWib()} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        ) : (
          <label className="block min-w-0 text-xs font-semibold text-ink-secondary">
            Referensi
            <select className="ot-input mt-1" value={refId} onChange={(e) => setRefId(e.target.value)} disabled={!references.length}>
              {!references.length && <option value="">Belum ada referensi yang dapat dicetak</option>}
              {references.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <PrintPdfButton type={type} refId={type === "daily" ? date : refId} variant="primary" onDone={loadHistory} />
      </section>

      <h2 className="font-display text-base font-bold text-ink">Riwayat penerbitan</h2>
      <DataTable
        columns={columns}
        rows={history}
        loading={loading}
        emptyState={<EmptyState title="Belum ada dokumen" description="Dokumen yang diterbitkan akan tercatat di sini." />}
      />
    </div>
  );
}

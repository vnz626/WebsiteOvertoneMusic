import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import { errorMessage, formatDateTime } from "../../utils/format";
import DataTable from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import PageHeader from "../../components/ui/PageHeader";

function ageLabel(hours) {
  if (hours < 1) return "Kurang dari 1 jam";
  if (hours < 24) return `${Math.floor(hours)} jam`;
  return `${Math.floor(hours / 24)} hari`;
}

export default function ApprovalCenter() {
  const [rows, setRows] = useState([]);
  const [kind, setKind] = useState("all");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/oas/approvals");
      setRows(res.data.data || []);
      window.dispatchEvent(new Event("fp:approvals-changed"));
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memuat daftar persetujuan."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const kinds = [...new Map(rows.map((r) => [r.kind, r.kind_label])).entries()];
  const visible = kind === "all" ? rows : rows.filter((r) => r.kind === kind);

  const columns = [
    { key: "kind_label", label: "Jenis", render: (r) => <span className="font-semibold">{r.kind_label}</span> },
    { key: "reference", label: "Referensi", render: (r) => <span className="font-mono">{r.reference}</span> },
    { key: "summary", label: "Ringkasan" },
    {
      key: "age",
      label: "Umur",
      render: (r) => (
        <span title={formatDateTime(r.since)} className="whitespace-nowrap">
          {ageLabel(r.age_hours)}
        </span>
      ),
    },
    {
      key: "link",
      label: "Aksi",
      align: "right",
      render: (r) => (
        <Link to={r.link} className="inline-flex items-center gap-1 font-bold text-accent whitespace-nowrap">
          Buka <ArrowRight size={13} aria-hidden="true" />
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Pusat Persetujuan"
        description="Pekerjaan yang menunggu tindakan Anda, diurutkan dari yang paling lama."
        onRefresh={load}
        loading={loading}
        secondaryActions={
          kinds.length > 1 && (
            <select aria-label="Filter jenis" className="ot-input w-auto" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="all">Semua jenis ({rows.length})</option>
              {kinds.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )
        }
      />
      <DataTable
        columns={columns}
        rows={visible}
        rowKey={(r) => `${r.kind}-${r.reference}`}
        loading={loading}
        emptyState={<EmptyState title="Tidak ada yang menunggu" description="Semua pekerjaan untuk peran Anda sudah ditangani." />}
      />
    </div>
  );
}

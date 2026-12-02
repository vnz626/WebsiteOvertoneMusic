import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import { formatWibDateTime, parseServerDate } from "../../utils/format";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import PageHeader from "../../components/ui/PageHeader";

function computeDurationHours(shift) {
  const clockIn = shift.clock_in || shift.clock_in_at;
  const clockOut = shift.clock_out || shift.clock_out_at;
  if (clockOut && shift.duration_hours != null) {
    return Number(shift.duration_hours || 0);
  }
  if (clockIn) {
    const startMs = parseServerDate(clockIn)?.getTime() ?? NaN;
    const endMs = clockOut ? (parseServerDate(clockOut)?.getTime() ?? NaN) : Date.now();
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
      return (endMs - startMs) / 3600000;
    }
  }
  return Number(shift.duration_hours || 0);
}

export default function StaffShiftRecap() {
  const [shifts, setShifts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterBranch, setFilterBranch] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [search, setSearch] = useState("");

  const fetchShifts = async () => {
    try {
      setLoading(true);
      const res = await api.get("/manager/staff-shifts");
      const resData = res.data || {};
      setShifts(Array.isArray(resData.data) ? resData.data : []);
    } catch (err) {
      console.error("Error fetching staff shifts:", err);
      toast.error("Gagal memuat data shift");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchShifts();
  }, []);

  const enrichedShifts = useMemo(() => {
    return shifts.map((s) => {
      const hours = computeDurationHours(s);
      const isForgottenCheckout = hours > 14;
      return {
        ...s,
        _clockIn: s.clock_in || s.clock_in_at,
        _clockOut: s.clock_out || s.clock_out_at,
        _hours: hours,
        _isForgottenCheckout: isForgottenCheckout,
      };
    });
  }, [shifts]);

  const filteredShifts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedShifts.filter((s) => {
      const matchBranch = filterBranch === "all" || s.branch_name === filterBranch;
      const matchStatus =
        filterStatus === "all" ||
        (filterStatus === "forgotten" && s._isForgottenCheckout) ||
        s.status === filterStatus;
      const matchSearch =
        !q ||
        (s.staff_name || "").toLowerCase().includes(q) ||
        (s.staff_email || "").toLowerCase().includes(q) ||
        (s.branch_name || "").toLowerCase().includes(q);
      return matchBranch && matchStatus && matchSearch;
    });
  }, [enrichedShifts, filterBranch, filterStatus, search]);

  const branches = useMemo(
    () => Array.from(new Set(shifts.map((s) => s.branch_name).filter(Boolean))),
    [shifts]
  );

  // Jangan jumlahkan shift > 14 jam (tidak check-out) ke total jam kerja valid
  const totalValidHours = useMemo(() => {
    return enrichedShifts
      .filter((s) => !s._isForgottenCheckout)
      .reduce((acc, s) => acc + s._hours, 0);
  }, [enrichedShifts]);

  const activeCount = enrichedShifts.filter(
    (s) => s.status === "active" && !s._isForgottenCheckout
  ).length;
  const forgottenCount = enrichedShifts.filter((s) => s._isForgottenCheckout).length;

  const columns = [
    {
      key: "staff_name",
      label: "Penanggung jawab",
      render: (s) => (
        <div>
          <p className="font-semibold text-ink">{s.responsible_name || s.staff_name || "Staf Toko"}</p>
          <p className="font-mono text-xs text-ink-muted">
            {s.responsible_name && s.responsible_name !== s.staff_name
              ? `Terminal: ${s.staff_email || "-"}`
              : `${s.staff_email || "-"} · ${s.staff_role || "store_staff"}`}
          </p>
        </div>
      ),
    },
    {
      key: "branch_name",
      label: "Cabang",
      render: (s) => <span className="text-ink-secondary">{s.branch_name || "-"}</span>,
    },
    {
      key: "clock_in",
      label: "Masuk",
      render: (s) => (
        <span className="font-mono text-ink-secondary whitespace-nowrap tabular-nums">
          {formatWibDateTime(s._clockIn)}
        </span>
      ),
    },
    {
      key: "clock_out",
      label: "Keluar",
      render: (s) =>
        s._clockOut ? (
          <span className="font-mono text-ink-secondary whitespace-nowrap tabular-nums">
            {formatWibDateTime(s._clockOut)}
          </span>
        ) : (
          <span className="text-ink-muted">Belum check-out</span>
        ),
    },
    {
      key: "duration",
      label: "Durasi",
      align: "right",
      render: (s) => (
        <span
          className={`font-mono font-semibold ${
            s._isForgottenCheckout ? "text-status-warning-text" : "text-ink"
          }`}
        >
          {s.duration && !s._isForgottenCheckout
            ? s.duration
            : `${s._hours.toFixed(1)} jam`}
        </span>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (s) => {
        if (s._isForgottenCheckout) {
          return <Badge tone="warning">Tidak check-out</Badge>;
        }
        return s.status === "active" ? (
          <Badge tone="success">Aktif</Badge>
        ) : (
          <Badge tone="muted">Selesai</Badge>
        );
      },
    },
  ];

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Rekap Shift"
        description="Riwayat presensi masuk dan keluar staf showroom dalam zona waktu WIB."
        secondaryActions={
          <Button variant="secondary" onClick={fetchShifts} disabled={loading}>
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            <span>Segarkan</span>
          </Button>
        }
      />

      {/* Ringkasan Singkat */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 tabular-nums">
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-xs font-semibold text-ink-secondary">Sedang Bertugas</span>
          <p className="mt-1 font-display text-2xl font-bold text-ink">{activeCount}</p>
        </div>
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-xs font-semibold text-ink-secondary">Total Jam Valid</span>
          <p className="mt-1 font-display text-2xl font-bold text-ink">
            {totalValidHours.toFixed(1)} jam
          </p>
        </div>
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-xs font-semibold text-ink-secondary">Shift &gt; 14 Jam</span>
          <p className="mt-1 font-display text-2xl font-bold text-ink">{forgottenCount}</p>
        </div>
      </div>

      {/* Filter 1 Baris */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama staf atau cabang..."
            aria-label="Cari shift staf"
            className="ot-input pl-9 text-xs"
          />
        </div>

        <select
          value={filterBranch}
          onChange={(e) => setFilterBranch(e.target.value)}
          aria-label="Filter cabang"
          className="ot-input text-xs"
        >
          <option value="all">Semua Cabang</option>
          {branches.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          aria-label="Filter status shift"
          className="ot-input text-xs"
        >
          <option value="all">Semua Status</option>
          <option value="active">Aktif</option>
          <option value="completed">Selesai</option>
          <option value="forgotten">Tidak check-out (&gt; 14 jam)</option>
        </select>
      </div>

      <DataTable
        columns={columns}
        rows={filteredShifts}
        loading={loading}
        pageSize={25}
      />
    </div>
  );
}

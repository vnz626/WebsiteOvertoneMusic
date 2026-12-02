import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import { formatPercent } from "../../utils/format";
import MisDetailLink from "./components/MisDetailLink";
import MisKpiStrip from "./components/MisKpiStrip";
import MisShell, { MIS_CHART_COLORS, useMisPeriod } from "./components/MisShell";
import { misCrossSubsystem } from "./mis_api";

function OasTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-sm border border-line bg-surface px-3 py-2 shadow-sm text-xs tabular-nums">
      <p className="font-semibold text-ink mb-1">{label}</p>
      {payload.map((entry) => (
        <p key={entry.dataKey} style={{ color: entry.color }} className="font-semibold">
          {entry.name}: {Number(entry.value || 0).toLocaleString("id-ID")}
        </p>
      ))}
    </div>
  );
}

export default function MisOas() {
  const { period } = useMisPeriod();
  const [data, setData] = useState(null);
  const [periodMeta, setPeriodMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await misCrossSubsystem("oas", period);
      setData(res.data?.data || null);
      setPeriodMeta(res.data?.period || null);
    } catch (err) {
      setError(err?.response?.data?.message || "Gagal memuat data MIS Operasional (OAS).");
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const staff = data?.staff || {};
  const shifts = data?.shifts || {};
  const leaves = data?.leaves || {};
  const tickets = data?.tickets || {};
  const notif = data?.notifications || {};
  const memos = data?.memos || {};
  const tasks = data?.tasks || {};
  const docs = data?.documents || {};

  const kpiItems = [
    {
      key: "staff",
      label: "Staf Aktif",
      unavailable: !staff.available,
      value: staff.available ? `${Number(staff.total_active || 0).toLocaleString("id-ID")} orang` : null,
      subtext:
        staff.by_role?.length > 0
          ? `${staff.by_role.length} role aktif`
          : undefined,
    },
    {
      key: "shifts",
      label: "Shift Hadir / Terjadwal",
      unavailable: !shifts.available,
      value: shifts.available
        ? shifts.schedules_available
          ? `${shifts.attended ?? 0} / ${shifts.scheduled ?? 0}`
          : `${shifts.attended ?? 0} hadir`
        : null,
      subtext: !shifts.schedules_available
        ? "Jadwal shift belum dimigrasi"
        : shifts.attendance_rate_pct !== null && shifts.attendance_rate_pct !== undefined
          ? `Tingkat hadir ${formatPercent(shifts.attendance_rate_pct)}`
          : undefined,
    },
    {
      key: "leaves",
      label: "Pengajuan Izin",
      unavailable: !leaves.available,
      value: leaves.available ? `${leaves.pending ?? 0} pending` : null,
      deltaPct: leaves.delta_absent_pct,
      subtext: leaves.available
        ? `${leaves.approved ?? 0} disetujui • ${leaves.total_absent_days ?? 0} hari`
        : "Tabel pengajuan izin belum tersedia",
    },
    {
      key: "tickets",
      label: "Tiket Bantuan Terbuka",
      unavailable: !tickets.available,
      value: tickets.available ? `${tickets.open_count ?? 0} terbuka` : null,
      deltaPct: tickets.delta_pct,
      subtext: tickets.available
        ? tickets.avg_response_minutes !== null && tickets.avg_response_minutes !== undefined
          ? `${tickets.incoming ?? 0} masuk • rata-rata ${tickets.avg_response_minutes} mnt`
          : `${tickets.incoming ?? 0} masuk • belum ada respons staf`
        : undefined,
    },
    {
      key: "tasks",
      label: "Tugas Selesai / Terlambat",
      unavailable: !tasks.available,
      value: tasks.available ? `${tasks.done ?? 0} / ${tasks.total ?? 0}` : null,
      subtext: tasks.available
        ? `${tasks.overdue ?? 0} tugas terlambat`
        : "Tabel tugas belum tersedia",
    },
  ];

  const shiftChartData = shifts.daily_series || [];
  const staffRoleChartData = staff.by_role || [];

  const leaveTypeText = leaves.available
    ? (leaves.by_type || []).map((t) => `${t.label}: ${t.days} hr`).join(" · ")
    : null;

  const moduleRows = [
    {
      key: "shifts",
      modul: "Jadwal & Kehadiran Shift",
      available: shifts.available,
      ringkasan: shifts.available
        ? shifts.schedules_available
          ? `Terjadwal ${shifts.scheduled ?? 0} shift • Hadir ${shifts.attended ?? 0} shift`
          : `Hadir ${shifts.attended ?? 0} shift (tabel jadwal shift belum tersedia)`
        : "Tabel shift belum tersedia",
      statusTone: shifts.available ? "info" : "muted",
      statusText: shifts.available
        ? shifts.attendance_rate_pct !== null && shifts.attendance_rate_pct !== undefined
          ? `${formatPercent(shifts.attendance_rate_pct)} hadir`
          : "Aktif"
        : "Kosong",
      detailTo: "/oas/jadwal",
      detailRoles: ["manager", "super_admin"],
    },
    {
      key: "leaves",
      modul: "Pengajuan Izin / Sakit / Cuti",
      available: leaves.available,
      ringkasan: leaves.available
        ? `Pending ${leaves.pending}, Disetujui ${leaves.approved} (${leaveTypeText})`
        : "Tabel pengajuan izin belum tersedia",
      statusTone: !leaves.available ? "muted" : leaves.pending > 0 ? "warning" : "success",
      statusText: !leaves.available ? "Kosong" : leaves.pending > 0 ? `${leaves.pending} pending` : "Terkendali",
      detailTo: "/oas/persetujuan-izin",
      detailRoles: ["manager", "super_admin"],
    },
    {
      key: "tickets",
      modul: "Tiket Bantuan Pelanggan",
      available: tickets.available,
      ringkasan: tickets.available
        ? `Masuk ${tickets.incoming} • Terbuka ${tickets.open_count} • Respons rata-rata ${
            tickets.avg_response_minutes !== null && tickets.avg_response_minutes !== undefined
              ? `${tickets.avg_response_minutes} menit`
              : "belum tersedia"
          }`
        : "Tabel tiket bantuan belum tersedia",
      statusTone: !tickets.available ? "muted" : tickets.open_count > 0 ? "warning" : "success",
      statusText: !tickets.available ? "Kosong" : `${tickets.open_count} terbuka`,
      detailTo: "/store/tickets",
      detailRoles: ["manager", "super_admin", "store_staff"],
    },
    {
      key: "notifications",
      modul: "Notifikasi Outbox (Email & WA)",
      available: notif.available,
      ringkasan: notif.available
        ? `Terkirim ${notif.sent} • Gagal ${notif.failed} • Antre ${notif.pending}`
        : "Tabel outbox notifikasi belum tersedia",
      statusTone: !notif.available ? "muted" : notif.failed > 0 ? "danger" : "success",
      statusText: !notif.available ? "Kosong" : notif.failed > 0 ? `${notif.failed} gagal` : "Lancar",
      detailTo: "/oas/outbox",
      detailRoles: ["super_admin"],
    },
    {
      key: "memos",
      modul: "Memo Internal",
      available: memos.available,
      ringkasan: memos.available
        ? `${memos.published} memo terbit • ${
            memos.reads_count !== null && memos.reads_count !== undefined
              ? `${memos.reads_count} konfirmasi terbaca`
              : "catatan terbaca belum tersedia"
          }`
        : "Tabel memo belum tersedia",
      statusTone: memos.available ? "primary" : "muted",
      statusText: memos.available ? `${memos.published} terbit` : "Kosong",
      detailTo: "/oas/memo",
      detailRoles: ["manager", "super_admin", "finance", "warehouse_staff", "store_staff"],
    },
    {
      key: "tasks",
      modul: "Tugas Operasional",
      available: tasks.available,
      ringkasan: tasks.available
        ? `Selesai ${tasks.done} • Aktif ${tasks.open} • Terlambat ${tasks.overdue}`
        : "Tabel tugas belum tersedia",
      statusTone: !tasks.available ? "muted" : tasks.overdue > 0 ? "danger" : "success",
      statusText: !tasks.available ? "Kosong" : tasks.overdue > 0 ? `${tasks.overdue} terlambat` : "Tepat waktu",
      detailTo: "/oas/tugas",
      detailRoles: ["manager", "super_admin", "finance", "warehouse_staff", "store_staff"],
    },
    {
      key: "documents",
      modul: "Dokumen Kerja",
      available: docs.available,
      ringkasan: docs.available
        ? `${docs.created} dokumen dibuat pada periode ini (total ${docs.total_all})`
        : "Tabel dokumen belum tersedia",
      statusTone: docs.available ? "info" : "muted",
      statusText: docs.available ? `${docs.created} baru` : "Kosong",
      detailTo: "/oas/dokumen",
      detailRoles: ["manager", "super_admin", "finance", "warehouse_staff", "store_staff"],
    },
  ];

  const columns = [
    {
      key: "modul",
      label: "Area Operasional",
      render: (r) => <span className="font-semibold text-ink">{r.modul}</span>,
    },
    {
      key: "ringkasan",
      label: "Ringkasan Metrik",
      render: (r) => (
        <span className={r.available ? "text-ink-secondary tabular-nums" : "text-ink-muted italic"}>
          {r.ringkasan}
        </span>
      ),
    },
    {
      key: "statusText",
      label: "Status",
      render: (r) => <Badge tone={r.statusTone}>{r.statusText}</Badge>,
    },
    {
      key: "detail",
      label: "Tautan",
      align: "right",
      render: (r) => <MisDetailLink to={r.detailTo} roles={r.detailRoles} />,
    },
  ];

  return (
    <MisShell
      title="MIS Operasional (OAS)"
      description={`Rekap SDM, kehadiran shift, perizinan, tiket bantuan, notifikasi, memo, tugas, dan dokumen (${periodMeta?.label || "periode aktif"}).`}
      activeTab="oas"
      onRefresh={fetchData}
      loading={loading}
    >
      {error && !loading && (
        <div className="rounded-md border border-status-danger/30 bg-status-danger-bg p-4 flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-status-danger-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={fetchData}>
            Coba lagi
          </Button>
        </div>
      )}

      <MisKpiStrip items={kpiItems} loading={loading} />

      {/* Maksimal 2 Grafik Recharts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-md border border-line bg-surface p-5 min-w-0">
          <div className="mb-4 border-b border-line pb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-ink">Shift Terjadwal vs Hadir</h2>
              <p className="text-xs text-ink-secondary mt-0.5">Perbandingan harian jadwal vs presensi staf</p>
            </div>
            <MisDetailLink to="/manager/shifts" roles={["manager", "super_admin"]} />
          </div>
          {loading ? (
            <div className="h-60 skeleton rounded-sm" />
          ) : !shifts.available || shiftChartData.length === 0 ? (
            <EmptyState
              title="Belum ada data shift pada periode ini"
              description={
                shifts.available
                  ? "Belum ada jadwal atau presensi tercatat dalam rentang waktu ini."
                  : "Tabel jadwal atau presensi shift belum tersedia di database."
              }
            />
          ) : (
            <div className="h-60 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={shiftChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={MIS_CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }} />
                  <YAxis width={36} allowDecimals={false} tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }} />
                  <Tooltip content={<OasTooltip />} />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar dataKey="terjadwal" name="Terjadwal" fill={MIS_CHART_COLORS.navy} radius={[3, 3, 0, 0]} />
                  <Bar dataKey="hadir" name="Hadir" fill={MIS_CHART_COLORS.orange} radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-md border border-line bg-surface p-5 min-w-0">
          <div className="mb-4 border-b border-line pb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-ink">Distribusi Staf Aktif per Role</h2>
              <p className="text-xs text-ink-secondary mt-0.5">Komposisi personel operasional aktif</p>
            </div>
            <MisDetailLink to="/admin/users" roles={["super_admin"]} />
          </div>
          {loading ? (
            <div className="h-60 skeleton rounded-sm" />
          ) : !staff.available || staffRoleChartData.length === 0 ? (
            <EmptyState
              title="Belum ada data staf aktif"
              description="Data komposisi role akan tampil saat tabel staf tersedia."
            />
          ) : (
            <div className="h-60 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={staffRoleChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={MIS_CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }} />
                  <YAxis width={36} allowDecimals={false} tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }} />
                  <Tooltip content={<OasTooltip />} />
                  <Bar dataKey="count" name="Staf Aktif" fill={MIS_CHART_COLORS.navy} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* 1 Tabel Ringkas */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-ink">Rekap Modul Otomasi Kantor</h2>
          <MisDetailLink to="/oas/tugas" roles={["manager", "super_admin", "finance", "warehouse_staff", "store_staff"]} />
        </div>
        <DataTable
          columns={columns}
          rows={loading ? [] : moduleRows}
          rowKey={(r) => r.key}
          loading={loading}
        />
      </div>
    </MisShell>
  );
}

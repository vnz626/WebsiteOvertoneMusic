import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import { errorMessage } from "../../utils/format";
import Button from "../../components/ui/Button";
import EmptyState from "../../components/ui/EmptyState";
import Modal from "../../components/ui/Modal";
import PageHeader from "../../components/ui/PageHeader";
import { useConfirm } from "../../components/ui/ConfirmDialog";
import WeekNav from "./WeekNav";
import { LEAVE_MARKER, ShiftBlock } from "./scheduleParts";
import { LEAVE_TYPE_LABELS, dayLabel, mondayOf, todayWib } from "./oasUtils";

export default function ScheduleCalendar() {
  const [start, setStart] = useState(() => mondayOf(todayWib()));
  const [branchId, setBranchId] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/oas/schedules/week", { params: { start, branch_id: branchId || undefined } });
      setData(res.data);
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memuat jadwal."));
    } finally {
      setLoading(false);
    }
  }, [start, branchId]);

  useEffect(() => {
    load();
  }, [load]);

  const close = useCallback(() => setForm(null), []);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  function openNew(staff, day) {
    setForm({
      id: null,
      staff_id: staff?.id || data?.staff[0]?.id || "",
      branch_id: branchId || staff?.branch_id || data?.branches[0]?.id || "",
      work_date: day || todayWib(),
      start_time: "09:00",
      end_time: "17:00",
      note: "",
    });
  }

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = form.id ? await api.put(`/oas/schedules/${form.id}`, form) : await api.post("/oas/schedules", form);
      toast.success(res.data.message);
      setForm(null);
      load();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal menyimpan jadwal."));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    const target = form;
    setForm(null);
    const ok = await confirm({
      title: "Hapus jadwal",
      message: `Hapus jadwal ${dayLabel(target.work_date)} ${target.start_time}-${target.end_time}?`,
      confirmText: "Ya, hapus",
      isDanger: true,
    });
    if (!ok) return;
    try {
      const res = await api.delete(`/oas/schedules/${target.id}`);
      toast.success(res.data.message);
      load();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal menghapus jadwal."));
    }
  }

  const leaveFor = (staffId, day) =>
    data?.leaves.find((l) => l.staff_id === staffId && l.start_date <= day && l.end_date >= day);

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Jadwal Shift"
        description="Rencana shift mingguan staf toko dalam WIB, termasuk izin yang sudah disetujui."
        onRefresh={load}
        loading={loading}
        actions={
          <Button onClick={() => openNew()} disabled={!data?.staff.length}>
            <Plus size={14} aria-hidden="true" />
            <span>Tambah Jadwal</span>
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <WeekNav start={start} onChange={setStart} />
        <select aria-label="Filter cabang" className="ot-input w-auto" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
          <option value="">Semua cabang</option>
          {data?.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>

      {data && data.staff.length === 0 ? (
        <EmptyState title="Belum ada staf toko aktif" />
      ) : data ? (
        <div className="overflow-x-auto rounded-md border border-line bg-surface">
          <table className="w-full min-w-[56rem] table-fixed border-collapse text-xs">
            <thead className="border-b border-line bg-surface-muted text-ink-secondary">
              <tr>
                <th scope="col" className="w-40 px-3 py-2.5 text-left font-semibold uppercase tracking-wider">
                  Staf
                </th>
                {data.days.map((day) => (
                  <th
                    key={day}
                    scope="col"
                    className={`border-l border-line px-2 py-2.5 text-left font-semibold ${day === todayWib() ? "text-accent" : ""}`}
                  >
                    {dayLabel(day)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.staff.map((staff) => (
                <tr key={staff.id}>
                  <th scope="row" className="px-3 py-2 text-left align-top font-semibold text-ink">
                    {staff.name}
                  </th>
                  {data.days.map((day) => {
                    const leave = leaveFor(staff.id, day);
                    const shifts = data.schedules.filter((s) => s.staff_id === staff.id && s.work_date === day);
                    return (
                      <td key={day} className="space-y-1 border-l border-line p-1.5 align-top">
                        {leave && (
                          <div className={`rounded-sm border px-2 py-1 font-bold ${LEAVE_MARKER[leave.type]}`}>
                            {LEAVE_TYPE_LABELS[leave.type]}
                          </div>
                        )}
                        {shifts.map((s) => (
                          <ShiftBlock
                            key={s.id}
                            shift={s}
                            onClick={s.status === "izin" ? undefined : () => setForm({ ...s, note: s.note || "" })}
                          />
                        ))}
                        {!leave && (
                          <button
                            type="button"
                            onClick={() => openNew(staff, day)}
                            aria-label={`Tambah jadwal ${staff.name} ${dayLabel(day)}`}
                            className="flex w-full items-center justify-center rounded-sm border border-dashed border-line py-1 text-ink-muted hover:border-accent hover:text-accent"
                          >
                            <Plus size={12} aria-hidden="true" />
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <Modal
        open={Boolean(form)}
        onClose={close}
        title={form?.id ? "Ubah Jadwal" : "Tambah Jadwal"}
        footer={
          <>
            {form?.id && (
              <Button variant="danger" className="mr-auto" onClick={remove}>
                Hapus
              </Button>
            )}
            <Button variant="secondary" onClick={close}>
              Tutup
            </Button>
            <Button type="submit" form="schedule-form" loading={saving}>
              Simpan
            </Button>
          </>
        }
      >
        {form && (
          <form id="schedule-form" onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-ink-secondary">
              Staf
              <select required className="ot-input mt-1" value={form.staff_id} onChange={set("staff_id")}>
                {data?.staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold text-ink-secondary">
              Cabang
              <select required className="ot-input mt-1" value={form.branch_id} onChange={set("branch_id")}>
                {data?.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold text-ink-secondary sm:col-span-2">
              Tanggal
              <input type="date" required className="ot-input mt-1" value={form.work_date} onChange={set("work_date")} />
            </label>
            <label className="block text-xs font-semibold text-ink-secondary">
              Jam mulai (WIB)
              <input type="time" required className="ot-input mt-1" value={form.start_time} onChange={set("start_time")} />
            </label>
            <label className="block text-xs font-semibold text-ink-secondary">
              Jam selesai (WIB)
              <input type="time" required className="ot-input mt-1" value={form.end_time} onChange={set("end_time")} />
            </label>
            <label className="block text-xs font-semibold text-ink-secondary sm:col-span-2">
              Catatan (opsional)
              <input type="text" maxLength={255} className="ot-input mt-1" value={form.note} onChange={set("note")} />
            </label>
          </form>
        )}
      </Modal>
    </div>
  );
}

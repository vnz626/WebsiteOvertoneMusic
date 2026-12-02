import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import api from "../../api";
import { errorMessage } from "../../utils/format";
import PageHeader from "../../components/ui/PageHeader";
import WeekNav from "./WeekNav";
import { LEAVE_MARKER, ShiftBlock } from "./scheduleParts";
import { LEAVE_TYPE_LABELS, dayLabel, mondayOf, todayWib } from "./oasUtils";

export default function MySchedule() {
  const [start, setStart] = useState(() => mondayOf(todayWib()));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/oas/schedules/mine", { params: { start } });
      setData(res.data);
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memuat jadwal."));
    } finally {
      setLoading(false);
    }
  }, [start]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader title="Jadwal Saya" description="Jadwal shift mingguan Anda dalam WIB." onRefresh={load} loading={loading} />
      <WeekNav start={start} onChange={setStart} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {data?.days.map((day) => {
          const shifts = data.schedules.filter((s) => s.work_date === day);
          const leave = data.leaves.find((l) => l.start_date <= day && l.end_date >= day);
          return (
            <section
              key={day}
              className={`space-y-1.5 rounded-md border bg-surface p-3 text-xs ${day === todayWib() ? "border-accent" : "border-line"}`}
            >
              <h2 className="font-bold text-ink">{dayLabel(day)}</h2>
              {leave && (
                <div className={`rounded-sm border px-2 py-1 font-bold ${LEAVE_MARKER[leave.type]}`}>
                  {LEAVE_TYPE_LABELS[leave.type]}
                </div>
              )}
              {shifts.map((s) => (
                <ShiftBlock key={s.id} shift={s} />
              ))}
              {!leave && shifts.length === 0 && <p className="text-ink-muted">Tidak ada jadwal</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}

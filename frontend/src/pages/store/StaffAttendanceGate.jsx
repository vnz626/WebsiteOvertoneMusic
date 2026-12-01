import { useEffect, useState } from "react";
import { Clock, MapPin } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import Button from "../../components/ui/Button";

/**
 * Banner non-blocking absensi staf toko:
 * Tampil di atas konten bila staf belum check-in hari ini.
 */
export default function StaffAttendanceGate({ onShiftStarted, branches = [] }) {
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (branches.length > 0 && !selectedBranchId) {
      setSelectedBranchId(String(branches[0].id));
    }
  }, [branches, selectedBranchId]);

  async function handleCheckIn(e) {
    e.preventDefault();
    if (!selectedBranchId && branches.length > 0) {
      toast.error("Pilih cabang terlebih dahulu.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post("/store/shift/check-in", {
        shift_mode: "offline_store",
        branch_id: selectedBranchId ? parseInt(selectedBranchId, 10) : 2,
      });
      toast.success(res.data?.message || "Check-in berhasil dicatat.");
      if (onShiftStarted && res.data?.data) {
        onShiftStarted(res.data.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Gagal mencatat check-in.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="border-b border-status-warning/30 bg-status-warning/10 px-4 py-3 sm:px-6 lg:px-10">
      <form
        onSubmit={handleCheckIn}
        className="mx-auto flex max-w-[1440px] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-center gap-2.5 text-xs text-ink">
          <Clock size={16} className="text-accent shrink-0" aria-hidden="true" />
          <span className="font-semibold">Anda belum check-in hari ini.</span>
          <span className="hidden md:inline text-ink-secondary">
            Pilih cabang showroom tempat bertugas lalu klik Check-in.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex items-center">
            <MapPin size={13} className="pointer-events-none absolute left-2.5 text-ink-muted" aria-hidden="true" />
            <select
              aria-label="Pilih cabang check-in"
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="rounded-sm border border-line-strong bg-surface py-1.5 pl-8 pr-3 text-xs font-medium text-ink focus:border-ink focus:outline-none"
            >
              {branches.length > 0 ? (
                branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.city})
                  </option>
                ))
              ) : (
                <option value="2">Showroom Senayan City</option>
              )}
            </select>
          </div>

          <Button type="submit" variant="primary" size="xs" loading={submitting}>
            Check-in
          </Button>
        </div>
      </form>
    </div>
  );
}

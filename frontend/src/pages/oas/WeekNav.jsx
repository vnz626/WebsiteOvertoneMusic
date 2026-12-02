import { ChevronLeft, ChevronRight } from "lucide-react";
import Button from "../../components/ui/Button";
import { addDays, mondayOf, periodLabel, todayWib } from "./oasUtils";

export default function WeekNav({ start, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="secondary" aria-label="Minggu sebelumnya" onClick={() => onChange(addDays(start, -7))}>
        <ChevronLeft size={14} aria-hidden="true" />
      </Button>
      <Button variant="secondary" onClick={() => onChange(mondayOf(todayWib()))}>
        Minggu ini
      </Button>
      <Button variant="secondary" aria-label="Minggu berikutnya" onClick={() => onChange(addDays(start, 7))}>
        <ChevronRight size={14} aria-hidden="true" />
      </Button>
      <span className="text-xs font-semibold text-ink-secondary">{periodLabel(start, addDays(start, 6))}</span>
    </div>
  );
}

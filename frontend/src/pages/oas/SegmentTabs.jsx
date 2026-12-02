export default function SegmentTabs({ value, onChange, options }) {
  return (
    <div role="tablist" className="flex gap-1 border-b border-line">
      {options.map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={value === key}
          onClick={() => onChange(key)}
          className={`-mb-px border-b-2 px-3 py-2 text-xs font-bold ${
            value === key ? "border-accent text-accent" : "border-transparent text-ink-secondary hover:text-ink"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

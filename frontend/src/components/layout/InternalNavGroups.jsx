import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ExternalLink } from "lucide-react";
import { isItemActive } from "./internalNav";

const STORAGE_KEY = "fp.sidebar.collapsed";

function resolveNavTo(item, search) {
  if (
    item.subsystem === "MIS" &&
    (item.to.startsWith("/manager/mis") || item.to.startsWith("/admin/mis"))
  ) {
    const period = new URLSearchParams(search).get("period");
    if (period) {
      return `${item.to}?period=${encodeURIComponent(period)}`;
    }
  }
  return item.to;
}

function readCollapsed() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function CountMark({ value, className = "" }) {
  return (
    <span
      aria-label={`${value} item menunggu`}
      className={`inline-flex h-4 min-w-[1rem] shrink-0 items-center justify-center rounded-sm bg-accent px-1 text-[10px] font-bold tabular-nums text-accent-on ${className}`}
    >
      {value > 99 ? "99+" : value}
    </span>
  );
}

/** Daftar menu sidebar/drawer, dikelompokkan per subsistem SI. */
export default function InternalNavGroups({ groups, location, onNavigate, compact = false, badges = {} }) {
  const [collapsed, setCollapsed] = useState(readCollapsed);

  function toggle(code) {
    setCollapsed((prev) => {
      const next = prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code];
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* penyimpanan lokal tidak tersedia: status lipat hanya berlaku sesi ini */
      }
      return next;
    });
  }

  const collapsible = groups.length > 1;

  if (compact) {
    return (
      <nav aria-label="Menu per subsistem" className="divide-y divide-line">
        {groups.map((group) => (
          <div key={group.code} className="py-2 first:pt-0 space-y-1">
            <div
              title={`${group.code} — ${group.name}`}
              className="text-center text-[9px] font-extrabold tracking-wider text-ink-muted uppercase select-none"
            >
              {group.code}
            </div>
            <ul className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isItemActive(item, location.pathname, location.search);
                return (
                  <li key={item.to}>
                    <Link
                      to={resolveNavTo(item, location.search)}
                      onClick={onNavigate}
                      title={`${group.code} · ${item.label}`}
                      aria-label={item.label}
                      aria-current={active ? "page" : undefined}
                      className={`relative mx-auto flex h-9 w-9 items-center justify-center rounded-md transition-colors duration-fast ${
                        active
                          ? "bg-accent/10 text-accent font-bold"
                          : "text-ink-secondary hover:bg-surface-muted hover:text-ink"
                      }`}
                    >
                      <Icon size={17} aria-hidden="true" />
                      {badges[item.to] > 0 && <CountMark value={badges[item.to]} className="absolute -right-1 -top-1" />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    );
  }

  return (
    <nav aria-label="Menu per subsistem" className="divide-y divide-line">
      {groups.map((group) => {
        const hasActive = group.items.some((i) => isItemActive(i, location.pathname, location.search));
        const open = !collapsible || hasActive || !collapsed.includes(group.code);
        const listId = `nav-group-${group.code}`;
        const header = (
          <span className="flex min-w-0 items-baseline gap-2" title={group.name}>
            <span className="text-[11px] font-extrabold tracking-wider text-ink">{group.code}</span>
            <span className="truncate text-[11px] font-medium text-ink-muted">{group.caption}</span>
          </span>
        );
        return (
          <div key={group.code} className="py-2.5 first:pt-0">
            {collapsible ? (
              <button
                type="button"
                onClick={() => toggle(group.code)}
                aria-expanded={open}
                aria-controls={listId}
                aria-disabled={hasActive || undefined}
                className="flex w-full items-center justify-between gap-2 rounded-sm px-3 py-1.5 text-left hover:bg-surface-muted"
              >
                {header}
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  className={`shrink-0 text-ink-muted transition-transform duration-fast ${open ? "rotate-180" : ""}`}
                />
              </button>
            ) : (
              <div className="px-3 py-1.5">{header}</div>
            )}
            <ul id={listId} hidden={!open} className="mt-1 space-y-0.5">
              {group.items.map((item, index) => {
                const Icon = item.icon;
                const active = isItemActive(item, location.pathname, location.search);
                const showSection = item.section && item.section !== group.items[index - 1]?.section;
                return (
                  <li key={item.to}>
                    {showSection && (
                      <p className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                        {item.section}
                      </p>
                    )}
                    <Link
                      to={resolveNavTo(item, location.search)}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-3 rounded-md px-3 py-2 text-xs transition-colors duration-fast ${
                        active
                          ? "bg-accent/10 font-bold text-accent"
                          : "font-medium text-ink-secondary hover:bg-surface-muted hover:text-ink"
                      }`}
                    >
                      <Icon size={15} aria-hidden="true" className={active ? "text-accent" : "text-ink-muted"} />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {badges[item.to] > 0 && <CountMark value={badges[item.to]} />}
                      {item.external && (
                        <ExternalLink size={12} aria-label="Membuka halaman publik" className="shrink-0 text-ink-muted" />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

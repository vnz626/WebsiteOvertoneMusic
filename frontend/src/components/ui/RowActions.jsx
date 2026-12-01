import { useEffect, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";

/**
 * Menu aksi baris aksesibel (tombol ... dengan keyboard nav panah & Esc).
 */
export default function RowActions({ items = [], label = "Menu aksi baris" }) {
  const visibleItems = items.filter((it) => it && !it.hidden);
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return;

    const timer = setTimeout(() => {
      const firstBtn = menuRef.current?.querySelector('button[role="menuitem"]:not(:disabled)');
      firstBtn?.focus();
    }, 10);

    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    }

    function handleKeyDown(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }

      if (!menuRef.current) return;
      const buttons = Array.from(
        menuRef.current.querySelectorAll('button[role="menuitem"]:not(:disabled)')
      );
      if (buttons.length === 0) return;
      const currentIdx = buttons.indexOf(document.activeElement);

      if (e.key === "ArrowDown") {
        e.preventDefault();
        buttons[(currentIdx + 1) % buttons.length].focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        buttons[(currentIdx - 1 + buttons.length) % buttons.length].focus();
      } else if (e.key === "Home") {
        e.preventDefault();
        buttons[0].focus();
      } else if (e.key === "End") {
        e.preventDefault();
        buttons[buttons.length - 1].focus();
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (visibleItems.length === 0) return null;

  function toggleMenu(e) {
    e.stopPropagation();
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setOpenUpward(window.innerHeight - rect.bottom < 180);
    }
    setOpen((prev) => !prev);
  }

  return (
    <div
      ref={containerRef}
      className="relative inline-flex justify-end"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={toggleMenu}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-transparent text-ink-secondary hover:border-line hover:bg-surface-muted hover:text-ink transition-colors"
      >
        <MoreHorizontal size={16} aria-hidden="true" />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          className={`absolute right-0 z-30 min-w-[180px] rounded-md border border-line-strong bg-surface py-1 shadow-lg ${
            openUpward ? "bottom-full mb-1" : "top-full mt-1"
          }`}
        >
          {visibleItems.map((item, idx) => {
            const Icon = item.icon;
            return (
              <button
                key={`${item.label}-${idx}`}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  item.onClick?.();
                }}
                className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium transition-colors disabled:opacity-50 ${
                  item.danger
                    ? "text-status-danger-text hover:bg-status-danger-bg"
                    : "text-ink hover:bg-surface-muted"
                }`}
              >
                {Icon && <Icon size={14} className="shrink-0 opacity-80" aria-hidden="true" />}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

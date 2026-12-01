import { useEffect, useRef } from "react";
import { X } from "lucide-react";

/**
 * Panel geser kanan aksesibel untuk melihat detail atau mengedit item tanpa menumpuk di tabel.
 */
export default function Drawer({
  isOpen: isOpenProp,
  open,
  onClose,
  title,
  subtitle,
  width = "max-w-lg",
  children,
  footer,
}) {
  const isOpen = Boolean(isOpenProp ?? open);
  const panelRef = useRef(null);
  const previousFocusRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement;

    const timer = setTimeout(() => {
      const focusable = panelRef.current?.querySelector(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      focusable?.focus();
    }, 20);

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose?.();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === "function") {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0F1B2D]/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? "drawer-title" : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        ref={panelRef}
        className={`flex h-full w-full ${width} flex-col border-l border-line-strong bg-surface text-ink shadow-xl`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line bg-surface-muted px-6 py-4">
          <div className="min-w-0">
            {title && (
              <h2 id="drawer-title" className="font-display text-lg font-bold text-ink truncate">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-0.5 text-xs text-ink-secondary truncate">{subtitle}</p>
            )}
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel"
              className="rounded-sm p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink transition-colors"
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>

        {footer && (
          <div className="border-t border-line bg-surface-muted px-6 py-3.5">{footer}</div>
        )}
      </div>
    </div>
  );
}

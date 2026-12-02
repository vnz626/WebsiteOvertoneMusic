import { useEffect, useRef, useState } from "react";

/**
 * Kontainer efek muncul saat scroll dengan fallback aman:
 * - Langsung terlihat bila sudah di dalam viewport saat mount / setelah scroll/hash jump.
 * - Fallback otomatis terlihat setelah 800 ms walau IntersectionObserver belum memicu.
 * - Menghormati prefers-reduced-motion tanpa animasi.
 */
export default function Reveal({ children, className = "" }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(() => {
    if (typeof window === "undefined") return true;
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  });

  useEffect(() => {
    if (visible) return undefined;
    const el = ref.current;
    if (!el) {
      setVisible(true);
      return undefined;
    }

    const checkInViewport = () => {
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight;
      if (rect.top <= vh * 1.05) {
        setVisible(true);
        return true;
      }
      return false;
    };

    if (checkInViewport()) return undefined;

    let observer;
    if ("IntersectionObserver" in window) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting || e.boundingClientRect.top <= window.innerHeight)) {
            setVisible(true);
            observer?.disconnect();
          }
        },
        { threshold: 0.01, rootMargin: "0px 0px 80px 0px" }
      );
      observer.observe(el);
    }

    const onScrollOrHash = () => checkInViewport();
    window.addEventListener("scroll", onScrollOrHash, { passive: true });
    window.addEventListener("hashchange", onScrollOrHash);

    const fallbackTimer = window.setTimeout(() => setVisible(true), 800);

    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", onScrollOrHash);
      window.removeEventListener("hashchange", onScrollOrHash);
      window.clearTimeout(fallbackTimer);
    };
  }, [visible]);

  return (
    <div
      ref={ref}
      className={`transition-all duration-500 ease-out motion-reduce:transition-none motion-reduce:transform-none ${
        visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"
      } ${className}`}
    >
      {children}
    </div>
  );
}

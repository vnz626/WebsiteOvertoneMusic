import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/**
 * Menggulir halaman ke atas saat `pathname` berubah, menghormati anchor `#hash`,
 * dan tidak mengganggu scroll saat hanya query filter (`search`) berubah.
 */
export default function ScrollToTop() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: "smooth" });
        return;
      }
    }
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname, hash]);

  return null;
}

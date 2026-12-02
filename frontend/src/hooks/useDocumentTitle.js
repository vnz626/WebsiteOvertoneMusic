import { useEffect } from "react";

const DEFAULT_TITLE = "Focalpoint.pro — Peralatan Sinema & Broadcast";

/**
 * Mengatur judul tab browser dan `<meta name="description">` per halaman.
 */
export function useDocumentTitle(title, description = null, { raw = false } = {}) {
  useEffect(() => {
    if (raw && title) {
      document.title = title;
    } else if (title) {
      document.title = `${title} — Focalpoint.pro`;
    } else {
      document.title = DEFAULT_TITLE;
    }
  }, [title, raw]);

  useEffect(() => {
    if (!description) return;
    let meta = document.querySelector('meta[name="description"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "description");
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", description);
  }, [description]);
}

export default useDocumentTitle;

import { useState } from "react";
import { FileDown } from "lucide-react";
import Button from "../../components/ui/Button";
import { downloadPdf } from "./oasUtils";

/** Tombol "Cetak PDF" bersama untuk dokumen OAS. */
export default function PrintPdfButton({ type, refId, label = "Cetak PDF", variant = "secondary", onDone, ...props }) {
  const [loading, setLoading] = useState(false);

  async function handleClick(event) {
    event.stopPropagation();
    setLoading(true);
    const ok = await downloadPdf(type, refId);
    setLoading(false);
    if (ok) onDone?.();
  }

  return (
    <Button variant={variant} loading={loading} disabled={!refId} onClick={handleClick} {...props}>
      {!loading && <FileDown size={14} aria-hidden="true" />}
      <span>{label}</span>
    </Button>
  );
}

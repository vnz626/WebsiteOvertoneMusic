// Unduh CSV di sisi klien. Pemisah ";" dan BOM agar langsung terbaca di Excel berlocale Indonesia.
function cell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  // cegah teks dieksekusi sebagai rumus spreadsheet
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function downloadCsv(filename, columns, rows) {
  const lines = [
    columns.map((c) => cell(c.label)).join(";"),
    ...rows.map((row) => columns.map((c) => cell(row[c.key])).join(";")),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

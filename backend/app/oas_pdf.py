"""Generator PDF dokumen kantor otomatis (ReportLab platypus), tata letak hemat tinta."""
import io
from datetime import datetime
from xml.sax.saxutils import escape

try:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.platypus import KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    PDF_AVAILABLE = True
except ImportError:  # pragma: no cover
    PDF_AVAILABLE = False

from .documents import ACCENT, INK, LINE, MUTED, NAVY, SOFT, _tanggal_wib


def _styles():
    base = dict(fontName="Helvetica", fontSize=9, leading=13, textColor=colors.HexColor(INK))

    def style(name, **over):
        return ParagraphStyle(name, **{**base, **over})

    navy = colors.HexColor(NAVY)
    return {
        "body": style("body"),
        "muted": style("muted", fontSize=8, textColor=colors.HexColor(MUTED)),
        "bold": style("bold", fontName="Helvetica-Bold"),
        "brand": style("brand", fontName="Helvetica-Bold", fontSize=17, leading=21, textColor=navy),
        "title": style("title", fontName="Helvetica-Bold", fontSize=13, leading=18, textColor=navy),
        "section": style("section", fontName="Helvetica-Bold", fontSize=10, spaceBefore=10, spaceAfter=4,
                         textColor=navy),
    }


def paragraph(value, style):
    text = "-" if value in (None, "") else str(value)
    return Paragraph(escape(text).replace("\n", "<br/>"), style)


def fields(pairs, styles):
    rows = [[paragraph(label, styles["muted"]), paragraph(value, styles["body"])] for label, value in pairs]
    table = Table(rows, colWidths=[42 * mm, 132 * mm])
    table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
    ]))
    return [table, Spacer(1, 4 * mm)]


def grid(header, rows, widths, styles, empty="Tidak ada data."):
    """widths dalam milimeter (total 174)."""
    if not rows:
        return paragraph(empty, styles["muted"])
    data = [[paragraph(h, styles["bold"]) for h in header]]
    data += [[paragraph(c, styles["body"]) for c in row] for row in rows]
    table = Table(data, colWidths=[w * mm for w in widths], repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(SOFT)),
        ("LINEABOVE", (0, 0), (-1, 0), 1, colors.HexColor(NAVY)),
        ("LINEBELOW", (0, 0), (-1, 0), 1, colors.HexColor(NAVY)),
        ("LINEBELOW", (0, 1), (-1, -1), 0.5, colors.HexColor(LINE)),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    return table


def signatures(columns, styles):
    """columns: daftar (peran, nama)."""
    width = 174 / len(columns)
    table = Table(
        [[paragraph(role, styles["muted"]) for role, _ in columns],
         ["" for _ in columns],
         [paragraph(f"( {name or '..........................'} )", styles["body"]) for _, name in columns]],
        colWidths=[width * mm] * len(columns), rowHeights=[None, 20 * mm, None],
    )
    return KeepTogether([Spacer(1, 12 * mm), table])


def build_pdf(title, number, build_story) -> bytes:
    """`build_story(styles)` mengembalikan daftar flowable isi dokumen."""
    styles = _styles()
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm,
                            topMargin=16 * mm, bottomMargin=18 * mm,
                            title=f"{title} {number}", author="Focalpoint.pro")

    def decorate(canvas, document):
        width, height = A4
        canvas.saveState()
        canvas.setFillColor(colors.HexColor(ACCENT))
        canvas.rect(0, height - 2.5 * mm, width, 2.5 * mm, fill=1, stroke=0)
        canvas.setFillColor(colors.HexColor(MUTED))
        canvas.setFont("Helvetica", 7.5)
        canvas.drawString(18 * mm, 10 * mm, f"Focalpoint.pro  |  {title} {number}")
        canvas.drawRightString(width - 18 * mm, 10 * mm, f"Halaman {document.page}")
        canvas.restoreState()

    story = [
        paragraph("Focalpoint.pro", styles["brand"]),
        paragraph("PT Focalpoint Retail Nusantara", styles["muted"]),
        Spacer(1, 5 * mm),
        paragraph(title.upper(), styles["title"]),
        paragraph(f"No. {number}", styles["body"]),
        paragraph(f"Dicetak {_tanggal_wib(datetime.utcnow())}", styles["muted"]),
        Spacer(1, 5 * mm),
    ]
    story += build_story(styles)
    doc.build(story, onFirstPage=decorate, onLaterPages=decorate)
    return buf.getvalue()

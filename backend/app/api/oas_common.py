"""Helper bersama modul OAS (tanggal WIB dan parsing input)."""
from datetime import date, datetime, time, timedelta

WIB = timedelta(hours=7)

MONTHS_ID = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus",
             "September", "Oktober", "November", "Desember"]


def today_wib() -> date:
    return (datetime.utcnow() + WIB).date()


def parse_date(value):
    try:
        return datetime.strptime(str(value or "").strip(), "%Y-%m-%d").date()
    except ValueError:
        return None


def parse_time(value):
    try:
        return datetime.strptime(str(value or "").strip(), "%H:%M").time()
    except ValueError:
        return None


def parse_wib_datetime(value):
    """'YYYY-MM-DDTHH:MM' (jam WIB) -> datetime UTC naif."""
    try:
        return datetime.strptime(str(value or "").strip()[:16], "%Y-%m-%dT%H:%M") - WIB
    except ValueError:
        return None


def wib_day_range(d: date):
    """Rentang UTC [awal, akhir) untuk satu hari kalender WIB."""
    start = datetime.combine(d, time.min) - WIB
    return start, start + timedelta(days=1)


def week_start(d: date) -> date:
    return d - timedelta(days=d.weekday())


def format_date_id(d: date) -> str:
    return f"{d.day} {MONTHS_ID[d.month - 1]} {d.year}"


def to_int(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return None

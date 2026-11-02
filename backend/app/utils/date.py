import datetime
from datetime import timezone, timedelta
from typing import Any

# Vietnam Timezone (UTC+7)
VIETNAM_TZ = timezone(timedelta(hours=7))

def get_vietnam_now() -> datetime.datetime:
    """Get current datetime in Vietnam timezone (UTC+7)."""
    return datetime.datetime.now(VIETNAM_TZ)

def get_vietnam_today_str() -> str:
    """Get current date string YYYY-MM-DD in Vietnam timezone."""
    return get_vietnam_now().strftime("%Y-%m-%d")

def get_vietnam_today_start() -> datetime.datetime:
    """
    Get the start of the current Vietnam day as a timezone-aware datetime.

    Returns:
        Today's 00:00:00 in Vietnam timezone (UTC+7).
    """
    return get_vietnam_now().replace(hour=0, minute=0, second=0, microsecond=0)

def get_seconds_until_midnight_vn() -> int:
    """Calculate remaining seconds until 23:59:59 tonight in Vietnam timezone."""
    now = get_vietnam_now()
    midnight = now.replace(hour=23, minute=59, second=59, microsecond=999999)
    diff = int((midnight - now).total_seconds())
    return max(diff, 60)

def parse_dd_mm_yyyy(v: Any) -> datetime.date | None:
    """
    Parse a date string in dd/mm/yyyy or ISO YYYY-MM-DD format into datetime.date safely.
    Raises ValueError if format or calendar date is invalid.
    """
    if v is None or v == "":
        return None
    if isinstance(v, datetime.date):
        return v
    if isinstance(v, str):
        v = v.strip()
        if not v:
            return None
        parsed_date: datetime.date | None = None
        if "/" in v:
            try:
                parsed_date = datetime.datetime.strptime(v, "%d/%m/%Y").date()
            except ValueError:
                raise ValueError("Ngày sinh phải theo định dạng dd/mm/yyyy (ví dụ: 15/08/2000).")
        elif "-" in v:
            try:
                parsed_date = datetime.date.fromisoformat(v)
            except ValueError:
                raise ValueError("Ngày sinh phải theo định dạng dd/mm/yyyy (ví dụ: 15/08/2000).")
        else:
            raise ValueError("Ngày sinh phải theo định dạng dd/mm/yyyy (ví dụ: 15/08/2000).")

        if parsed_date and parsed_date > datetime.date.today():
            raise ValueError("Ngày sinh không thể ở tương lai.")
        return parsed_date
    return v

def format_dd_mm_yyyy(d: datetime.date | None) -> str | None:
    """
    Format a datetime.date object into dd/mm/yyyy string representation.
    """
    if d:
        return d.strftime("%d/%m/%Y")
    return None

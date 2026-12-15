"""Read the SMS campaign schedule sheet (CSV per tab, or an .xlsx with one tab per sending number).

Tab layout (as used by the team):
  row 1: sending number (10-11 digits) and send time (H:MM, PKT; hours < 12 mean PM)
  row 2: contact list / DB name per column (if only the first column has a name, the list name is
         "<that name> <batch number>", e.g. "Med Mar MP 8.8 1.1 1 (1) 1")
  row 3: batch numbers 1, 2, 3 ...
  rows 4+: date in column A, and "INITIAL" / "Follow up" / "Follow up2" under the list that goes out that day
  optional: a cell "Initial:" / "Followup:" / "Followup2:" with the message in the next cell
Tab name "TD Med Opera" -> category "Med", campaign prefix "Med Opera".
"""
import csv
import io
import re
from datetime import date, datetime, time as dtime

KINDS = {"initial": "initial", "followup": "followup", "followup1": "followup", "followup2": "followup2"}
LABEL = {"initial": "Initial", "followup": "Followup", "followup2": "Followup2"}


def norm_kind(text):
    k = re.sub(r"[^a-z0-9]", "", str(text or "").lower())
    return KINDS.get(k)


def _cell(v):
    if v is None:
        return ""
    if isinstance(v, datetime):
        return v.strftime("%m/%d/%Y")
    if isinstance(v, date):
        return v.strftime("%m/%d/%Y")
    if isinstance(v, dtime):
        return v.strftime("%H:%M")
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v).strip()


def _parse_date(s):
    for fmt in ("%m/%d/%Y", "%m/%d/%y", "%Y-%m-%d", "%d-%m-%Y"):
        try:
            return datetime.strptime(s.strip(), fmt).date()
        except ValueError:
            pass
    return None


def parse_tab(tab_name, rows, times_pm=True):
    rows = [[_cell(c) for c in r] for r in rows]
    rows += [[]] * max(0, 3 - len(rows))
    number = run_at = None
    next_day = False
    for c in rows[0]:
        if not number and re.fullmatch(r"\+?1?\d{10}", c):
            number = c.lstrip("+")
            if len(number) == 10:
                number = "1" + number
        m = re.fullmatch(r"(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?", c)
        if not run_at and m:
            h, mi, ap = int(m.group(1)), int(m.group(2)), (m.group(3) or "").upper()
            if h == 12 and (ap == "AM" or (not ap and times_pm)):
                h, next_day = 0, True          # 12 AM = midnight after the sheet date
            elif ap == "PM" and h < 12:
                h += 12
            elif not ap and times_pm and h < 12:
                h += 12
            run_at = f"{h:02d}:{mi:02d}"
    batch_cols = {i: c for i, c in enumerate(rows[2]) if c.isdigit()}
    if not batch_cols:  # row 3 empty: every column with a list name in row 2 is a batch, numbered in order
        named = [i for i, c in enumerate(rows[1]) if i > 0 and c]
        batch_cols = {i: str(n) for n, i in enumerate(named, 1)}
    names = {i: rows[1][i] if i < len(rows[1]) else "" for i in batch_cols}
    first_name = next((names[i] for i in sorted(batch_cols) if names[i]), "")
    only_first = sum(1 for v in names.values() if v) <= 1
    list_names = {i: (names[i] if (names[i] and not only_first) else f"{first_name} {batch_cols[i]}".strip())
                  for i in batch_cols}
    templates, events = {}, []
    for r in rows[3:]:
        for i, c in enumerate(r):
            nxt = r[i + 1] if i + 1 < len(r) else ""
            if c.endswith(":") and nxt and norm_kind(c[:-1]):
                templates[norm_kind(c[:-1])] = nxt
        d = _parse_date(r[0]) if r and r[0] else None
        if not d:
            continue
        for i in batch_cols:
            k = norm_kind(r[i]) if i < len(r) else None
            if k:
                events.append({"date": d.isoformat(), "kind": k, "batch": batch_cols[i], "list_name": list_names[i]})
    short = re.sub(r"^\s*TD\s+", "", tab_name).strip()
    category = short.split()[0] if short else ""
    return {"tab": tab_name, "name": short, "category": category, "number": number, "time": run_at, "next_day": next_day,
            "templates": templates, "events": events, "lists": list(dict.fromkeys(list_names.values()))}


def tab_name_from_filename(filename):
    m = re.search(r"\(([^()]*TD[^()]*)\)", filename)
    if m:
        return m.group(1).strip()
    return re.sub(r"\.(csv|xlsx)$", "", filename, flags=re.I).strip()


def parse_upload(filename, raw, times_pm=True):
    """Returns a list of parsed tabs."""
    if filename.lower().endswith(".xlsx"):
        import openpyxl
        wb = openpyxl.load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
        out = []
        for ws in wb.worksheets:
            rows = [list(r) for r in ws.iter_rows(values_only=True)]
            tab = parse_tab(ws.title, rows, times_pm)
            if tab["number"] and tab["events"]:
                out.append(tab)
        return out
    rows = list(csv.reader(io.StringIO(raw.decode("utf-8-sig", errors="replace"))))
    tab = parse_tab(tab_name_from_filename(filename), rows, times_pm)
    return [tab] if tab["number"] or tab["events"] else []

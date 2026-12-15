// Reads one tab of the SMS campaign schedule sheet. Port of plan.py.
// row 1: sending number + time (PKT; hours < 12 are PM when timesPm)
// row 2: list names per column (only the first filled -> "<name> <batch>")
// row 3: batch numbers; rows 4+: date in col A and INITIAL / Follow up / Follow up2 under a list
export type Kind = "initial" | "followup" | "followup2";
export const LABEL: Record<Kind, string> = { initial: "Initial", followup: "Followup", followup2: "Followup2" };

export function normKind(t: unknown): Kind | null {
  const k = String(t ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return ({ initial: "initial", followup: "followup", followup1: "followup", followup2: "followup2" } as any)[k] ?? null;
}

function parseDate(s: string): string | null {
  s = s.trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    let y = Number(m[3]); if (y < 100) y += 2000;
    return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export function tabNameFromFilename(f: string) {
  const m = f.match(/\(([^()]*TD[^()]*)\)/);
  return m ? m[1].trim() : f.replace(/\.(csv|xlsx)$/i, "").trim();
}

export function setTabName(t: any, short: string) {
  short = short.replace(/^\s*TD\s+/, "").trim();
  t.tab = `TD ${short}`; t.name = short; t.category = short.split(/\s+/)[0] || "";
}

export function parseTab(tabName: string, rawRows: unknown[][], timesPm = true) {
  const rows = rawRows.map((r) => (r || []).map((c) => (c === null || c === undefined ? "" : String(c).trim())));
  while (rows.length < 3) rows.push([]);
  let number: string | null = null, time: string | null = null, nextDay = false;
  for (const c of rows[0]) {
    if (!number && /^\+?1?\d{10}$/.test(c)) { number = c.replace("+", ""); if (number.length === 10) number = "1" + number; }
    const m = c.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
    if (!time && m) {
      let h = Number(m[1]); const mi = Number(m[2]);
      const ap = m[3]?.toUpperCase();
      if (h === 12 && (ap === "AM" || (!ap && timesPm))) { h = 0; nextDay = true; }   // 12 AM = midnight after that day
      else if (ap === "PM" && h < 12) h += 12;
      else if (!ap && timesPm && h < 12) h += 12;
      time = `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
    }
  }
  const batchCols: Record<number, string> = {};
  rows[2].forEach((c, i) => { if (/^\d+$/.test(c)) batchCols[i] = c; });
  // some tabs leave row 3 (batch numbers) empty: then every column with a list name in row 2 is a batch, numbered in order
  if (!Object.keys(batchCols).length) {
    let n = 0;
    (rows[1] || []).forEach((c, i) => { if (i > 0 && c) batchCols[i] = String(++n); });
  }
  const idx = Object.keys(batchCols).map(Number).sort((a, b) => a - b);
  const names: Record<number, string> = {};
  for (const i of idx) names[i] = rows[1][i] || "";
  const firstName = idx.map((i) => names[i]).find((n) => n) || "";
  const onlyFirst = idx.filter((i) => names[i]).length <= 1;
  const listNames: Record<number, string> = {};
  for (const i of idx) listNames[i] = names[i] && !onlyFirst ? names[i] : `${firstName} ${batchCols[i]}`.trim();
  const templates: Record<string, string> = {};
  const events: any[] = [];
  for (const r of rows.slice(3)) {
    r.forEach((c, i) => {
      const nxt = r[i + 1] || "";
      if (c.endsWith(":") && nxt && normKind(c.slice(0, -1))) templates[normKind(c.slice(0, -1))!] = nxt;
    });
    const d = r[0] ? parseDate(r[0]) : null;
    if (!d) continue;
    for (const i of idx) {
      const k = normKind(r[i]);
      if (k) events.push({ date: d, kind: k, batch: batchCols[i], list_name: listNames[i] });
    }
  }
  const t: any = { tab: tabName, number, time, next_day: nextDay, templates, events, lists: [...new Set(Object.values(listNames))] };
  setTabName(t, tabName);
  return t;
}

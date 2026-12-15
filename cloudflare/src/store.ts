// D1 storage helpers (JSON blobs, same shapes as the local version's data/*.json).
export interface Env {
  DB: D1Database;
  RUNNER: Workflow;
  ASSETS: Fetcher;
  TD_API_KEY: string;
  TD_API_SECRET: string;
  TD_ACCOUNT_ID: string;
  DASHBOARD_PASSWORD: string;
  SIGNING_SECRET: string;
}

export const DEFAULT_SETTINGS = {
  numbers: [{ number: "16612205333", name: "Med Opera" }],
  templates: [
    { id: "t-med-ini", name: "Med · Initial (EHR demo)", kind: "initial", category: "Med",
      text: "Hi! Are you interested in a demo of Electronic Health Record Software for doctors and medical professionals? Reply YES for a demo. Text STOP to End." },
    { id: "t-med-fu", name: "Med · Followup (EHR check-in)", kind: "followup", category: "Med",
      text: "Hi! Checking in if you are interested in a demo for Electronic Health Record Software for practitioners. Reply YES to schedule. Text STOP to End." },
  ],
  exclude_lists: [{ id: 215042, name: "Leads List" }],
  defaults: { time: "18:00", tz: "Asia/Karachi", times_pm: true },
};

async function kvGet<T>(env: Env, k: string, fallback: T): Promise<T> {
  const row = await env.DB.prepare("SELECT v FROM kv WHERE k = ?").bind(k).first<{ v: string }>();
  return row ? JSON.parse(row.v) : fallback;
}
async function kvSet(env: Env, k: string, v: unknown) {
  await env.DB.prepare("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, JSON.stringify(v)).run();
}

export const getSettings = (env: Env) => kvGet<any>(env, "settings", structuredClone(DEFAULT_SETTINGS));
export const saveSettings = (env: Env, s: any) => kvSet(env, "settings", s);
export const getSchedule = (env: Env) => kvGet<any>(env, "schedule", { tabs: [] });
export const saveSchedule = (env: Env, s: any) => kvSet(env, "schedule", s);

export async function listSheets(env: Env): Promise<any[]> {
  const { results } = await env.DB.prepare("SELECT data FROM sheets ORDER BY uploaded DESC").all<{ data: string }>();
  return results.map((r) => JSON.parse(r.data));
}
export async function saveSheet(env: Env, s: any) {
  await env.DB.prepare("INSERT INTO sheets (id, name, uploaded, data) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data")
    .bind(s.id, s.name, s.uploaded, JSON.stringify(s)).run();
}
export async function deleteSheet(env: Env, id: string) {
  await env.DB.prepare("DELETE FROM sheets WHERE id = ?").bind(id).run();
}

export async function putFile(env: Env, id: string, csv: string) {
  await env.DB.prepare("INSERT INTO files (id, csv) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET csv = excluded.csv").bind(id, csv).run();
}
export async function getFile(env: Env, id: string): Promise<string | null> {
  const r = await env.DB.prepare("SELECT csv FROM files WHERE id = ?").bind(id).first<{ csv: string }>();
  return r ? r.csv : null;
}
export async function deleteFile(env: Env, id: string) {
  await env.DB.prepare("DELETE FROM files WHERE id = ?").bind(id).run();
}

export async function listJobs(env: Env): Promise<any[]> {
  const { results } = await env.DB.prepare("SELECT data FROM jobs ORDER BY created DESC").all<{ data: string }>();
  return results.map((r) => JSON.parse(r.data));
}
export async function getJob(env: Env, id: string): Promise<any | null> {
  const r = await env.DB.prepare("SELECT data FROM jobs WHERE id = ?").bind(id).first<{ data: string }>();
  return r ? JSON.parse(r.data) : null;
}
export async function saveJob(env: Env, j: any) {
  await env.DB.prepare("INSERT INTO jobs (id, created, status, data) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET status = excluded.status, data = excluded.data")
    .bind(j.id, j.created, j.status, JSON.stringify(j)).run();
}

export function allPushes(jobs: any[]) {
  const out: any[] = [];
  for (const j of jobs) for (const it of j.items) if (it.push_id) out.push({ ...it, job: j.id, scheduled_at: j.created });
  return out.sort((a, b) => (a.date + (a.kind === "initial" ? "0" : "1")).localeCompare(b.date + (b.kind === "initial" ? "0" : "1")));
}

export function knownLists(jobs: any[]) {
  const followed = new Set(jobs.flatMap((j) => j.items).filter((i: any) => i.kind !== "initial" && i.push_id && !i.cancelled).map((i: any) => i.list_id));
  const seen = new Set<number>(); const out: any[] = [];
  for (const j of jobs) for (const it of j.items) {
    // a cancelled Initial's list is not offered to Followups (its messages never went out)
    if (it.kind === "initial" && it.list_id && !it.cancelled && !seen.has(it.list_id)) {
      seen.add(it.list_id);
      out.push({ list_id: it.list_id, list_name: it.list_name, initial_date: it.date, count: it.count, has_followup: followed.has(it.list_id) });
    }
  }
  return out;
}

export function templateFor(s: any, category: string, kind: string) {
  const t = (s.templates || []).find((x: any) => x.kind === kind && (x.category || "").toLowerCase() === (category || "").toLowerCase());
  return t ? t.text : "";
}

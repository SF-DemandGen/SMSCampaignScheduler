import { TD } from "./td";
import { LABEL, parseTab, setTabName, tabNameFromFilename } from "./plan";
import {
  Env, getSettings, saveSettings, getSchedule, saveSchedule, listSheets, saveSheet, deleteSheet,
  listJobs, getJob, saveJob, allPushes, knownLists, templateFor, putFile, getFile, deleteFile,
} from "./store";
import { esc, uid, nowIso, pktNow, pktToday, addDays, ddmmyy, parseCsv, toCsv, hmac, safeEqual } from "./util";
import { loginPage, planPage, sheetsPage, reviewPage, progressPage, scheduledPage, historyPage, settingsPage, duplicatesPage, verifyPage } from "./views";

export { ScheduleWorkflow } from "./workflow";

const HEADERS = ["First Name", "Last Name", "Phone"];
// marks campaigns made by this dashboard, e.g. "Auto HR Mars Initial 30-11-26"
const CAMPAIGN_PREFIX = "Auto ";
const html = (body: string, status = 200, headers: Record<string, string> = {}) =>
  new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...headers } });
const text = (body: string, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
const json = (v: unknown) => Response.json(v);
const go = (to: string, msg?: string, err?: string) => {
  const q = new URLSearchParams(); if (msg) q.set("msg", msg); if (err) q.set("err", err);
  const sep = to.includes("?") ? "&" : "?";
  return new Response(null, { status: 303, headers: { Location: q.toString() ? `${to}${sep}${q}` : to } });
};

// ---------------------------------------------------------------- auth (one team password)
const COOKIE = "td_auth";
async function makeCookie(env: Env, https: boolean) {
  const exp = String(Math.floor(Date.now() / 1000) + 30 * 86400);
  return `${COOKIE}=${exp}.${await hmac(env.SIGNING_SECRET, "auth|" + exp)}; Path=/; HttpOnly;${https ? " Secure;" : ""} SameSite=Lax; Max-Age=${30 * 86400}`;
}
async function isAuthed(req: Request, env: Env) {
  const m = (req.headers.get("Cookie") || "").match(new RegExp(`${COOKIE}=(\\d+)\\.([a-f0-9]+)`));
  if (!m || Number(m[1]) < Date.now() / 1000) return false;
  return safeEqual(m[2], await hmac(env.SIGNING_SECRET, "auth|" + m[1]));
}

/** Atomically move a job to "running" only if it is in one of `from`. Returns true if this call won. */
async function claimJob(env: Env, id: string, from: string[]) {
  const ph = from.map(() => "?").join(",");
  const r = await env.DB.prepare(`UPDATE jobs SET status = 'running', data = json_set(data, '$.status', 'running') WHERE id = ? AND status IN (${ph})`)
    .bind(id, ...from).run();
  return (r.meta?.changes ?? 0) === 1;
}

// ---------------------------------------------------------------- contact sheets
function cleanContacts(rows: string[][]) {
  const header = (rows[0] || []).map((h) => h.trim());
  const missing = ["Phone"].filter((h) => !header.includes(h));   // only Phone is required; names are optional
  const ix = Object.fromEntries(HEADERS.map((h) => [h, header.indexOf(h)]));
  const good: string[][] = []; const seen = new Set<string>(); let invalid = 0, duplicate = 0;
  if (!missing.length) for (const r of rows.slice(1)) {
    let digits = (r[ix["Phone"]] || "").replace(/\D/g, "");
    if (digits.length === 10) digits = "1" + digits;
    if (digits.length !== 11 || !digits.startsWith("1")) invalid++;
    else if (seen.has(digits)) duplicate++;
    else { seen.add(digits); good.push([(r[ix["First Name"]] || "").trim(), (r[ix["Last Name"]] || "").trim(), digits]); }
  }
  return { missing, good, invalid, duplicate, rows: Math.max(0, rows.length - 1) };
}

// ---------------------------------------------------------------- plan rows (port of app.py plan_rows)
async function planRows(env: Env, from: string, to: string, tabFilter = "") {
  const [s, sched, sheets, jobs] = await Promise.all([getSettings(env), getSchedule(env), listSheets(env), listJobs(env)]);
  const sheetsByName = new Map<string, any>();
  for (const sh of [...sheets].sort((a, b) => a.uploaded.localeCompare(b.uploaded))) if (!sh.missing?.length) sheetsByName.set(sh.name, sh);
  const pushes = allPushes(jobs).filter((p) => !p.cancelled);
  const active = new Map(pushes.map((p) => [p.campaign_name, p]));
  const known = new Set(knownLists(jobs).map((l) => l.list_name));
  const excl = s.exclude_lists?.[0];
  const nowPkt = pktNow().toISOString().slice(0, 16);
  const today = pktToday();
  const initials = sched.tabs.flatMap((t: any) => t.events.filter((e: any) => e.kind === "initial").map((e: any) => ({ tab: t.tab, list: e.list_name, date: e.date })));
  const rows: any[] = [];
  for (const tab of sched.tabs) {
    if (tabFilter && tab.tab !== tabFilter) continue;
    for (const ev of tab.events) {
      if (ev.date < from || ev.date > to) continue;
      let time = tab.time || s.defaults.time;
      let nextDay = !!tab.next_day;
      if (!("next_day" in tab) && time === "12:00" && s.defaults.times_pm !== false) { time = "00:00"; nextDay = true; } // sheets loaded before this rule
      const sendDate = nextDay ? addDays(ev.date, 1) : ev.date;   // "12 AM" = midnight after the sheet date
      const kind = ev.kind;
      const name = `${CAMPAIGN_PREFIX}${tab.name} ${LABEL[kind as keyof typeof LABEL]} ${ddmmyy(ev.date)}`;
      const msg = tab.templates?.[kind] || templateFor(s, tab.category, kind);
      const problems: string[] = [], notes: string[] = [];
      let sheet: any = null;
      if (`${sendDate}T${time}` <= nowPkt) problems.push("time already passed");
      if (nextDay) notes.push(`12 AM = ${sendDate} 00:00 PKT (night after ${ev.date})`);
      if (!tab.number) problems.push("no sending number in row 1");
      if (!msg) problems.push(`no ${LABEL[kind as keyof typeof LABEL]} message for ${tab.category} (add it in Settings)`);
      else if (!/stop/i.test(msg)) problems.push("message has no STOP text");
      else if (msg.length > 160) problems.push(`message is ${msg.length} characters (over 1 SMS)`);
      if (kind === "initial") {
        sheet = sheetsByName.get(ev.list_name);
        if (!sheet) problems.push(`contact file '${ev.list_name}.csv' not uploaded`);
      }
      let needsInitial = false;
      if (kind !== "initial") {
        const ini = initials.filter((x: any) => x.tab === tab.tab && x.list === ev.list_name && x.date < ev.date).map((x: any) => x.date).sort().pop();
        if (known.has(ev.list_name)) notes.push("list made by this dashboard");
        else if (ini && ini < today) notes.push(`Initial went out ${ini}; list found in TrueDialog by name`);
        else if (ini) { notes.push(`uses the list from its Initial on ${ini}`); needsInitial = true; }
        else notes.push("list found in TrueDialog by name");
      }
      const done = active.get(name);
      rows.push({
        key: `${tab.tab}|${ev.date}|${kind}|${ev.list_name}`, tab: tab.tab, sender: tab.name, category: tab.category,
        number: tab.number, date: sendDate, sheet_date: ev.date, time, kind, label: LABEL[kind as keyof typeof LABEL], list_name: ev.list_name,
        campaign_name: name, message: msg, sheet_id: sheet?.id ?? null, count: sheet?.valid ?? null,
        exclude: kind !== "initial" && excl ? [excl.id] : [], exclude_name: kind !== "initial" && excl ? excl.name : "",
        problems, notes, done_push: done?.push_id ?? null, needs_initial: needsInitial,
      });
    }
  }
  const scheduledInitial = new Set(pushes.filter((p) => p.kind === "initial").map((p) => p.list_name));
  const readyInitial = new Set(rows.filter((r) => r.kind === "initial" && !r.problems.length).map((r) => r.tab + "|" + r.list_name));
  for (const r of rows) {
    if (r.needs_initial && !r.done_push && !scheduledInitial.has(r.list_name) && !readyInitial.has(r.tab + "|" + r.list_name))
      r.problems.push("its Initial is not scheduled yet");
  }
  rows.sort((a, b) => (a.date + a.time + a.tab + (a.kind === "initial" ? 0 : 1)).localeCompare(b.date + b.time + b.tab + (b.kind === "initial" ? 0 : 1)));
  return rows;
}


/** Initials made by the dashboard (not cancelled) that can get a Followup / Followup 2 without any sheet. */
function followupSources(pushes: any[], s: any) {
  const by = new Map<number, any>();
  for (const p of pushes) {
    if (p.kind !== "initial" || p.cancelled || !p.list_id) continue;
    if (!by.has(p.list_id)) by.set(p.list_id, { ...p, done: [] as string[] });
  }
  for (const p of pushes) {
    if (p.kind !== "initial" && !p.cancelled && p.list_id && by.has(p.list_id)) by.get(p.list_id).done.push(`${p.kind} ${p.date}`);
  }
  return [...by.values()].map((p) => {
    const category = String(p.sender || "").split(/\s+/)[0];
    return { ...p, category, defaultDate: addDays(p.date, 4) };
  }).sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));
}

// ---------------------------------------------------------------- router
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const p = url.pathname;
    const m = req.method;
    const msg = url.searchParams.get("msg"), err = url.searchParams.get("err");

    // signed temporary file link for TrueDialog (no login; checked by signature + expiry)
    if (p.startsWith("/f/") && m === "GET") {
      // /f/<fileId>/<expiry>/<signature>/<DB file name>.csv   (older links: /f/<fileId>[/<name>]?e=..&s=..)
      const parts = p.slice(3).split("/");
      const key = decodeURIComponent(parts[0]);
      const inPath = parts.length >= 4 && /^\d+$/.test(parts[1]);
      const e = Number(inPath ? parts[1] : url.searchParams.get("e") || 0);
      const sig = inPath ? parts[2] : url.searchParams.get("s") || "";
      if (!e || e < Date.now() / 1000 || !safeEqual(sig, await hmac(env.SIGNING_SECRET, `${key}|${e}`))) return text("Not found", 404);
      const csv = await getFile(env, key);
      if (csv === null) return text("Not found", 404);
      return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store" } });
    }
    if (p === "/login") {
      if (m === "POST") {
        const f = await req.formData();
        if (env.DASHBOARD_PASSWORD && safeEqual(String(f.get("password") || ""), env.DASHBOARD_PASSWORD)) {
          return new Response(null, { status: 303, headers: { Location: "/", "Set-Cookie": await makeCookie(env, url.protocol === "https:") } });
        }
        return html(loginPage("Wrong password."), 401);
      }
      return html(loginPage());
    }
    if (!(await isAuthed(req, env))) return m === "GET" ? go("/login") : text("Please log in again.", 401);
    if (p === "/logout" && m === "POST") return new Response(null, { status: 303, headers: { Location: "/login", "Set-Cookie": `${COOKIE}=; Path=/; Max-Age=0` } });

    try {
      // ---------------- plan
      if (p === "/" && m === "GET") {
        const sched = await getSchedule(env);
        const dates = sched.tabs.flatMap((t: any) => t.events.map((e: any) => e.date)).sort();
        const today = pktToday();
        const from = url.searchParams.get("from") || today;
        const to = url.searchParams.get("to") || (dates.length ? (dates[dates.length - 1] > today ? dates[dates.length - 1] : today) : addDays(today, 7));
        const tab = url.searchParams.get("tab") || "";
        const mode = url.searchParams.get("mode") === "followup" ? "followup" : "initial";
        const [allRows, sheets, jobs] = await Promise.all([sched.tabs.length ? planRows(env, from, to, tab) : [], listSheets(env), listJobs(env)]);
        const rows = allRows.filter((r: any) => (mode === "initial") === (r.kind === "initial"));
        const counts = { initial: allRows.filter((r: any) => r.kind === "initial" && !r.done_push).length, followup: allRows.filter((r: any) => r.kind !== "initial" && !r.done_push).length };
        const settingsNow = await getSettings(env);
        const fuSources: any[] = [];   // sheet-free followup panel turned off (user prefers the sheet)
        return html(planPage({ tabs: sched.tabs, rows, from, to, tab, mode, counts, fuSources, first: dates[0] || "", last: dates[dates.length - 1] || "",
          sheetCount: sheets.filter((x) => !x.missing?.length).length,
          sheetList: sheets.filter((x) => !x.missing?.length).map((x) => ({ name: x.name, valid: x.valid })),
          kpi: (() => {
            const nowKey = pktNow().toISOString().slice(0, 16);
            const up = allPushes(jobs).filter((p) => !p.cancelled && `${p.date}T${p.time}` > nowKey)
              .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
            return { pushes: up.length, contacts: up.filter((p) => p.kind === "initial").reduce((a, p) => a + (p.count || 0), 0),
                     next: up[0] ? { date: up[0].date, time: up[0].time, name: up[0].campaign_name } : null };
          })(),
          mismatch: (() => {   // uploaded files that the loaded schedule never uses
            const wanted = new Set(sched.tabs.flatMap((t: any) => t.events.filter((e: any) => e.kind === "initial").map((e: any) => e.list_name)));
            const names = sheets.map((x) => x.name);
            return sched.tabs.length && names.length && !names.some((n) => wanted.has(n))
              ? { files: names.slice(0, 3), tabs: sched.tabs.map((t: any) => t.name) } : null;
          })(), running: jobs.filter((j) => j.status === "running"),
          uploaded: sched.uploaded, msg, err }));
      }
      if (p === "/api/sheets/reset" && m === "POST") {
        const running = (await listJobs(env)).some((j) => j.status === "running");
        if (running) return text("A scheduling job is still running - wait for it to finish before uploading a new folder.", 409);
        await env.DB.batch([env.DB.prepare("DELETE FROM sheets"), env.DB.prepare("DELETE FROM files")]);
        return text("ok");
      }
      if (p === "/api/sheets" && m === "POST") {
        const f = await req.formData();
        const file = f.get("file") as unknown as File | null;
        if (!file || typeof file === "string") return text("no file", 400);
        if (!/\.csv$/i.test(file.name)) return text("only .csv contact files (save the sheet as CSV)", 400);
        const name = file.name.split(/[\\/]/).pop()!.replace(/\.csv$/i, "").trim();
        const c = cleanContacts(parseCsv(await file.text()));
        const id = uid();
        const fileId = "f" + uid() + uid();
        await putFile(env, fileId, toCsv([HEADERS, ...c.good]));
        await saveSheet(env, { id, name, uploaded: nowIso(), rows: c.rows, valid: c.good.length, invalid: c.invalid,
          duplicate: c.duplicate, missing: c.missing, used: null, file_id: fileId });
        return c.missing.length ? text(`missing columns ${c.missing.join(", ")}`, 422) : text("ok");
      }
      if (p === "/api/schedule" && m === "POST") {
        const body: any = await req.json();
        const s = await getSettings(env);
        const sched = await getSchedule(env);
        const got: any[] = [];
        let fresh: any[] = [];   // the new upload replaces the old schedule completely
        for (const t of body.tabs || []) {
          const tabName = t.isCsv ? tabNameFromFilename(t.filename) : t.sheet;
          const tab = parseTab(tabName, t.rows || [], s.defaults.times_pm !== false);
          if (!tab.number && !tab.events.length) continue;
          if (!/^\s*TD\s/.test(tabName)) {
            const known = s.numbers.find((n: any) => n.number === tab.number);
            if (known) setTabName(tab, known.name);
          }
          fresh = [...fresh.filter((x: any) => x.tab !== tab.tab), tab];
          got.push(tab);
          if (tab.number && !s.numbers.some((n: any) => n.number === tab.number)) s.numbers.push({ number: tab.number, name: tab.name });
        }
        if (!got.length) return text("No sending number or schedule found in that file.", 422);
        sched.tabs = fresh;
        sched.uploaded = nowIso();
        await Promise.all([saveSchedule(env, sched), saveSettings(env, s)]);
        return text("Schedule loaded: " + got.map((t) => `${t.name} (${t.events.length} sends)`).join(", "));
      }
      if (p === "/schedule/rename" && m === "POST") {
        const f = await req.formData();
        const sched = await getSchedule(env); const s = await getSettings(env);
        const nm = String(f.get("name") || "").trim();
        for (const t of sched.tabs) if (t.tab === f.get("tab") && nm) {
          setTabName(t, nm);
          for (const n of s.numbers) if (n.number === t.number) n.name = t.name;
        }
        await Promise.all([saveSchedule(env, sched), saveSettings(env, s)]);
        return go("/", `Renamed to '${nm}'.`);
      }
      if (p === "/schedule/clear" && m === "POST") {
        await saveSchedule(env, { tabs: [] });
        return go("/", "Schedule removed from the dashboard (nothing changed in TrueDialog).");
      }
      if (p === "/plan/review" && m === "POST") {
        const f = await req.formData();
        const keys = new Set(f.getAll("key").map(String));
        const rows = (await planRows(env, String(f.get("from")), String(f.get("to")), String(f.get("tab") || ""))).filter((r) => keys.has(r.key));
        const problems = rows.filter((r) => r.problems.length).map((r) => `${r.campaign_name}: ${r.problems.join(", ")}`);
        if (!rows.length) problems.push("Nothing was selected.");
        const names = rows.map((r) => r.campaign_name);
        if (new Set(names).size !== names.length) problems.push("Two selected sends would get the same campaign name.");
        const items = rows.map((r) => ({ kind: r.kind, list_name: r.list_name, sheet_id: r.sheet_id, count: r.count, date: r.date, time: r.time,
          tz: "Asia/Karachi", channel: "+" + (r.number || ""), sender: r.sender, campaign_name: r.campaign_name, message: r.message,
          exclude: r.exclude, status: "waiting", step: "Waiting" }));
        const job = { id: uid(), created: nowIso(), status: "draft", origin: url.origin, items,
          sender: [...new Set(items.map((i) => i.sender))].sort().join(", ") };
        await saveJob(env, job);
        return html(reviewPage(job, problems, await getSettings(env)));
      }
      if (p === "/followup/review" && m === "POST") {
        const f = await req.formData();
        const s = await getSettings(env);
        const srcs = followupSources(allPushes(await listJobs(env)), s);
        const picked = new Set(f.getAll("pick").map(String));
        const excl = s.exclude_lists?.[0];
        const nowKey = pktNow().toISOString().slice(0, 16);
        const problems: string[] = [];
        const items = srcs.filter((x: any) => picked.has(String(x.list_id))).map((x: any) => {
          const id = x.list_id;
          const kind = f.get(`kind_${id}`) === "followup2" ? "followup2" : "followup";
          const date = String(f.get(`date_${id}`) || x.defaultDate);
          const time = String(f.get(`time_${id}`) || x.time);
          const message = templateFor(s, x.category, kind);
          const label = LABEL[kind as keyof typeof LABEL];
          const name = `${CAMPAIGN_PREFIX}${x.sender} ${label} ${ddmmyy(date)}`;
          if (`${date}T${time}` <= nowKey) problems.push(`${name}: that time has already passed`);
          if (!message) problems.push(`${name}: no ${label} message for ${x.category} (add it in Settings)`);
          if (x.done.some((d: string) => d.startsWith(kind + " "))) problems.push(`${name}: a ${label} for this list is already scheduled`);
          return { kind, list_name: x.list_name, list_id: id, sheet_id: null, count: x.count, date, time, tz: "Asia/Karachi",
                   channel: x.channel, sender: x.sender, campaign_name: name, message, exclude: excl ? [excl.id] : [],
                   status: "waiting", step: "Waiting" };
        });
        if (!items.length) problems.push("Nothing was selected.");
        const names = items.map((x: any) => x.campaign_name);
        if (new Set(names).size !== names.length) problems.push("Two followups would get the same campaign name - pick different dates.");
        const job = { id: uid(), created: nowIso(), status: "draft", origin: url.origin, items,
          sender: [...new Set(items.map((x: any) => x.sender))].sort().join(", ") };
        await saveJob(env, job);
        return html(reviewPage(job, problems, s));
      }
      let mm: RegExpMatchArray | null;
      if ((mm = p.match(/^\/api\/plan-item\/(\w+)\/(\d+)$/)) && m === "POST") {
        // saves one row's time/message only (used by the inline Edit panel on the Review page)
        const job = await getJob(env, mm[1]); if (!job) return json({ ok: false, error: "Job not found." });
        if (job.status !== "draft") return json({ ok: false, error: "This job is no longer a draft." });
        const idx = Number(mm[2]); const it = job.items[idx];
        if (!it) return json({ ok: false, error: "Campaign row not found." });
        const body: any = await req.json().catch(() => ({}));
        const t = String(body.time || "").trim();
        const msg = String(body.message || "").trim();
        if (/^\d{2}:\d{2}$/.test(t)) it.time = t;
        if (msg) it.message = msg;
        const problems: string[] = [];
        const nowPkt = pktNow().toISOString().slice(0, 16);
        if (`${it.date}T${it.time}` <= nowPkt) problems.push("that time has already passed");
        if (!/stop/i.test(it.message)) problems.push("message has no STOP text");
        else if (it.message.length > 160) problems.push(`message is ${it.message.length} characters (over 1 SMS)`);
        await saveJob(env, job);
        // whole-job blocking state, so the Confirm box can hide/show correctly without a full page reload
        const allOk = job.items.every((x: any) => {
          if (`${x.date}T${x.time}` <= nowPkt) return false;
          if (!/stop/i.test(x.message)) return false;
          if (x.message.length > 160) return false;
          return true;
        });
        return json({ ok: true, time: it.time, message: it.message, problems, allOk });
      }
      if ((mm = p.match(/^\/run\/(\w+)$/)) && m === "POST") {
        const job = await getJob(env, mm[1]); if (!job) return text("not found", 404);
        if (job.status !== "draft") return go(`/progress/${job.id}`);
        const f = await req.formData();
        if (f.get("confirm") !== "on" || String(f.get("yes") || "").trim() !== "YES") {
          return html(reviewPage(job, ["Tick the box and type YES to schedule."], await getSettings(env)));
        }
        if (await claimJob(env, job.id, ["draft"])) {
          await env.RUNNER.create({ id: `${job.id}-${Date.now()}`, params: { jobId: job.id, start: 0 } });
        }
        return go(`/progress/${job.id}`);
      }
      if ((mm = p.match(/^\/retry\/(\w+)$/)) && m === "POST") {
        const job = await getJob(env, mm[1]); if (!job) return text("not found", 404);
        // only one run per job at a time: a second click (or a click while it runs) starts nothing
        if (await claimJob(env, job.id, ["error", "done"])) {
          await env.RUNNER.create({ id: `${job.id}-${Date.now()}`, params: { jobId: job.id, start: 0 } });
        }
        return go(`/progress/${job.id}`);
      }
      if ((mm = p.match(/^\/progress\/(\w+)$/))) {
        const job = await getJob(env, mm[1]); return job ? html(progressPage(job)) : text("not found", 404);
      }
      if ((mm = p.match(/^\/api\/job\/(\w+)$/))) {
        const job = await getJob(env, mm[1]); return job ? json(job) : text("not found", 404);
      }
      // ---------------- sheets
      if (p === "/sheets") return html(sheetsPage(await listSheets(env), msg, err));
      if ((mm = p.match(/^\/sheets\/(\w+)\/delete$/)) && m === "POST") {
        const sh = (await listSheets(env)).find((x) => x.id === mm![1]);
        if (sh?.file_id) await deleteFile(env, sh.file_id);
        await deleteSheet(env, mm[1]);
        return go("/sheets", "Sheet removed (nothing changed in TrueDialog).");
      }
      // ---------------- scheduled / history
      if (p === "/scheduled") return html(scheduledPage(allPushes(await listJobs(env)), pktNow().toISOString().slice(0, 16), msg, err));
      if ((mm = p.match(/^\/api\/push\/(\d+)$/))) {
        try {
          const td = new TD(env);
          const id = Number(mm[1]);
          const ps = await td.get(`/action-pushCampaign/${id}`);
          const when = (x: any) => { const sc = x.schedules?.[0] || {}; return `${(sc.startFrom || "").slice(0, 10)} ${sc.runAt || ""} ${sc.timeZone || ""}`; };
          if (ps.status === "Active") return json({ status: "Active", when: when(ps) });
          // Self-heal: the recorded push is gone. If another Active push exists for the same campaign
          // (e.g. an extra copy was cancelled instead of this one), point the dashboard at it; otherwise mark it cancelled.
          let other: any = null;
          const recent: any[] = (await td.get("/action-pushCampaign").catch(() => [])) || [];
          other = recent.find((x) => x.campaignId === ps.campaignId && x.status === "Active" && x.id !== id) || null;
          for (let k = -12; !other && k <= 12; k++) {
            if (!k) continue;
            const c = await td.get(`/action-pushCampaign/${id + k}`).catch(() => null);
            if (c && c.campaignId === ps.campaignId && c.status === "Active") other = c;
          }
          for (const j of await listJobs(env)) {
            let changed = false;
            for (const it of j.items) if (it.push_id === id) {
              if (other) { it.push_id = other.id; it.cancelled = false; it.step = "Scheduled"; }
              else { it.cancelled = true; it.step = "Cancelled"; }
              changed = true;
            }
            if (changed) await saveJob(env, j);
          }
          return json(other ? { status: "Active", when: when(other), moved_to: other.id } : { status: ps.status, cancelled: true });
        } catch (e: any) { return json({ status: "unknown", error: String(e.message).slice(0, 200) }); }
      }
      if ((mm = p.match(/^\/cancel\/(\d+)$/)) && m === "POST") {
        const f = await req.formData();
        if (String(f.get("yes") || "").trim() !== "CANCEL") return go("/scheduled");
        const id = Number(mm[1]);
        await new TD(env).call("DELETE", `/action-pushCampaign/${id}`);
        for (const j of await listJobs(env)) {
          let changed = false;
          for (const it of j.items) if (it.push_id === id) { it.cancelled = true; it.step = "Cancelled"; changed = true; }
          if (changed) await saveJob(env, j);
        }
        return go("/scheduled", `Push ${id} cancelled in TrueDialog.`);
      }
      if (p === "/verify") {
        const jobs = (await listJobs(env)).filter((j) => j.status !== "draft");
        const pushes = allPushes(jobs).map((x) => ({
          push_id: Number(x.push_id), campaign_id: x.campaign_id, campaign_name: x.campaign_name,
          date: x.date, time: x.time, sender: x.sender, kind: x.kind,
        }));
        return html(verifyPage(pushes, msg, err));
      }
      if (p === "/api/verify-lookup" && m === "GET") {
        // read-only: full detail card for one push id, looked up live in TrueDialog (campaign, number, list, schedule)
        const id = Number(url.searchParams.get("id"));
        if (!id) return json({ ok: false, error: "Enter a push id." });
        const td = new TD(env);
        try {
          const ps = await td.get(`/action-pushCampaign/${id}`);
          if (!ps || !ps.id) return json({ ok: false, error: `Push ${id} was not found in TrueDialog.` });
          const camp = ps.campaignId ? await td.get(`/campaign/${ps.campaignId}`).catch(() => null) : null;
          const sc = ps.schedules?.[0] || {};
          return json({
            ok: true, push_id: ps.id,
            campaign_name: camp?.name || null, campaign_id: ps.campaignId,
            campaign_type: camp?.campaignTypeId === 2 ? "Two-way" : camp?.campaignTypeId != null ? `type ${camp.campaignTypeId}` : "unknown",
            campaign_type_id: camp?.campaignTypeId ?? null,
            channels: ps.channels || [], lists: ps.contactListIds || [],
            status: ps.status, schedule_type: sc.scheduleType || null,
            date: (sc.startFrom || "").slice(0, 10), time: sc.runAt || "", tz: sc.timeZone || "",
            process_status: sc.processStatus || null,
          });
        } catch (e: any) { return json({ ok: false, error: String(e.message).slice(0, 300) }); }
      }
      if (p === "/api/verify-batch" && m === "POST") {
        // read-only: confirms a batch of push IDs directly against TrueDialog (max 20 per call: free-plan subrequest limit)
        const body: any = await req.json().catch(() => ({}));
        const ids: number[] = (Array.isArray(body.ids) ? body.ids : []).map(Number).filter(Boolean).slice(0, 20);
        const td = new TD(env);
        const out = await Promise.all(ids.map(async (id) => {
          try {
            const ps = await td.get(`/action-pushCampaign/${id}`);
            if (!ps || !ps.id) return { id, ok: false, status: "not found" };
            const sc = ps.schedules?.[0] || {};
            return { id, ok: ps.status === "Active", status: ps.status, campaign_id: ps.campaignId,
              date: (sc.startFrom || "").slice(0, 10), time: sc.runAt || "", tz: sc.timeZone || "", process: sc.processStatus || "" };
          } catch (e: any) { return { id, ok: false, status: "error: " + String(e.message).slice(0, 150) }; }
        }));
        return json(out);
      }
      if (p === "/duplicates") {
        const jobs = (await listJobs(env)).filter((j) => j.status !== "draft");
        const ids = allPushes(jobs).map((x) => Number(x.push_id)).filter(Boolean);
        // scan around the most recent run (push IDs are shared by all TrueDialog accounts, so keep the window small)
        const lastJob = jobs.filter((j) => !String(j.id).startsWith("cli") && j.items.some((i: any) => i.push_id))[0];
        const recent = lastJob ? lastJob.items.map((i: any) => Number(i.push_id)).filter(Boolean) : [];
        const range = recent.length ? { from: Math.min(...recent) - 40, to: Math.max(...recent) + 40 } : null;
        return html(duplicatesPage(range, ids, msg, err));
      }
      if (p === "/api/probe") {
        // read-only: active pushes on this account with IDs in [from, to] (max 20 per call: free-plan subrequest limit)
        const a = Number(url.searchParams.get("from")), b = Math.min(Number(url.searchParams.get("to")), a + 19);
        const td = new TD(env); const names = new Map<number, string>(); const out: any[] = [];
        const got = await Promise.all(Array.from({ length: Math.max(0, b - a + 1) }, (_, k) => td.get(`/action-pushCampaign/${a + k}`).catch(() => null)));
        for (const ps of got) {
          if (!ps || String(ps.accountId) !== String(env.TD_ACCOUNT_ID) || ps.status !== "Active") continue;
          if (!names.has(ps.campaignId)) names.set(ps.campaignId, (await td.get(`/campaign/${ps.campaignId}`).catch(() => ({ name: "?" }))).name);
          const sc = ps.schedules?.[0] || {};
          out.push({ id: ps.id, name: names.get(ps.campaignId), campaign: ps.campaignId, lists: (ps.contactListIds || []).join(","),
            date: (sc.startFrom || "").slice(0, 10), time: sc.runAt || "", by: (ps.createdBy || "").split(" ")[0] });
        }
        return json(out);
      }
      if (p === "/history") {
        const jobs = (await listJobs(env)).filter((j) => j.status !== "draft");
        return html(historyPage(allPushes(jobs), pktNow().toISOString().slice(0, 16), url.searchParams.get("cancelled") === "1"));
      }
      if (p === "/history.csv") {
        const rows: unknown[][] = [["Send date", "Time", "Time zone", "Type", "Campaign", "List", "List ID", "Contacts", "From", "Campaign ID", "Push ID", "Status", "Job created"]];
        for (const j of await listJobs(env)) if (j.status !== "draft") for (const it of j.items) {
          rows.push([it.date, it.time, it.tz, it.kind, it.campaign_name, it.list_name, it.list_id, it.count, it.channel, it.campaign_id, it.push_id, it.cancelled ? "Cancelled" : it.step, j.created]);
        }
        return new Response(toCsv(rows), { headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename=sms_history_${pktToday()}.csv` } });
      }
      // ---------------- settings
      if (p === "/settings" && m === "GET") return html(settingsPage(await getSettings(env), msg, err));
      if (p === "/settings" && m === "POST") {
        const f = await req.formData(); const s = await getSettings(env);
        const actions = f.getAll("action").map(String); const a = actions[actions.length - 1];
        const v = (k: string) => String(f.get(k) || "").trim();
        if (a === "add_number") {
          let num = v("number").replace(/\D/g, ""); if (num.length === 10) num = "1" + num;
          if (num.length !== 11 || !v("name")) return go("/settings", undefined, "Enter an 11-digit US number and a name.");
          s.numbers = [...s.numbers.filter((n: any) => n.number !== num), { number: num, name: v("name") }];
        } else if (a === "del_number") s.numbers = s.numbers.filter((n: any) => n.number !== v("number"));
        else if (a === "save_template") {
          if (!v("name") || !v("text")) return go("/settings", undefined, "A template needs a name and a message.");
          const id = v("id") || "t-" + uid();
          s.templates = [...s.templates.filter((t: any) => t.id !== id), { id, name: v("name"), kind: v("kind"), category: v("category") || "Med", text: v("text") }];
        } else if (a === "del_template") s.templates = s.templates.filter((t: any) => t.id !== v("id"));
        else if (a === "add_exclude") {
          const id = Number(v("list_id")); if (!id) return go("/settings", undefined, "List ID must be a number.");
          s.exclude_lists = [...s.exclude_lists.filter((x: any) => x.id !== id), { id, name: v("name") || String(id) }];
        } else if (a === "del_exclude") s.exclude_lists = s.exclude_lists.filter((x: any) => String(x.id) !== v("list_id"));
        else if (a === "defaults") s.defaults = { ...s.defaults, time: v("time") || "18:00", times_pm: f.get("times_pm") === "on" };
        await saveSettings(env, s);
        return go("/settings", "Saved.");
      }
      return text("Not found", 404);
    } catch (e: any) {
      return html(`<p style="font-family:sans-serif;padding:24px">Something went wrong: ${esc(e?.message || e)}</p><p style="padding:0 24px"><a href="/">Back</a></p>`, 500);
    }
  },
};

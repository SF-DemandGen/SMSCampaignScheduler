import { esc } from "./util";

const I = (d: string) => `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const NAV: [string, string, string][] = [
  ["/", "Home", '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>'],
  ["/scheduled", "Scheduled", '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>'],
  ["/history", "History", '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>'],
  ["/duplicates", "Duplicates", '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'],
  ["/verify", "Verify", '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'],
  ["/sheets", "Contact files", '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>'],
  ["/settings", "Settings", '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'],
];

export function page(o: { title: string; path: string; body: string; msg?: string | null; err?: string | null; scripts?: string; bare?: boolean }) {
  const nav = NAV.map(([href, label, icon], i) =>
    (i === 1 ? `<div class="nav-label">Track</div>` : i === 4 ? `<div class="nav-label">Manage</div>` : "") +
    `<a href="${href}" class="nav ${o.path === href ? "on" : ""}" ${o.path === href ? 'aria-current="page"' : ""}>${I(icon)}${label}</a>`).join("");
  const flash = (o.msg ? `<div class="alert ok" role="status">${esc(o.msg)}</div>` : "") + (o.err ? `<div class="alert err" role="alert">${esc(o.err)}</div>` : "");
  const shell = o.bare ? `<main class="main" style="max-width:440px;margin:9vh auto">${flash}${o.body}</main>` : `
<div class="shell">
  <nav class="side" aria-label="Main">
    <div class="brand"><img src="/logo.svg" alt="Software Finder"><span class="brand-sub">SMS Campaigns · TrueDialog</span></div>
    <div class="nav-label">Plan</div>
    ${nav}
    <div class="side-foot">
      <span class="tw-badge">${I('<path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>')}Two-way campaigns</span>
      <span>Pushes are scheduled only, never sent now.</span>
      <form method="post" action="/logout"><button class="link-btn" style="color:#b4baba;padding:0" type="submit">Log out</button></form>
    </div>
  </nav>
  <main class="main">${flash}${o.body}</main>
</div>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.title)} · Software Finder SMS</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Inter+Tight:wght@500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/style.css"></head><body>${shell}${o.scripts || ""}</body></html>`;
}

export const pill = (kind: string) => `<span class="pill ${kind === "initial" ? "ok" : kind === "followup2" ? "lilac" : "info"}">${esc(kind === "followup2" ? "Followup 2" : kind.charAt(0).toUpperCase() + kind.slice(1))}</span>`;
export const twoWay = `<span class="pill two" title="Two-way campaign: replies open a chat">⇆ Two-way</span>`;

export function loginPage(err?: string) {
  return page({ title: "Log in", path: "", bare: true, err, body: `
<form method="post" action="/login" class="card" style="padding:32px">
  <div style="background:var(--green);border-radius:16px;padding:18px 20px"><img src="/logo.svg" alt="Software Finder" style="height:52px;max-width:100%"></div>
  <h1 style="font-size:26px">SMS Campaigns</h1>
  <p class="lead" style="margin:0">Enter the team password to continue.</p>
  <label>Password <input type="password" name="password" autocomplete="current-password" required autofocus></label>
  <button class="btn primary" type="submit">Log in</button>
</form>` });
}

const fmtDay = (iso: string) => {
  const d = new Date(iso + "T00:00:00Z");
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
};
const shortDayG = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const fmtTime = (t: string) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };

export function planPage(d: any) {
  const k = d.kpi || {};
  const kpis = `
<section class="grid4" aria-label="Overview">
  <div class="kpi feature"><span class="k-label">Next send</span><span class="k-value">${k.next ? esc(fmtTime(k.next.time)) : "—"}</span><span class="k-sub">${k.next ? esc(fmtDay(k.next.date)) + " · " + esc(k.next.name) : "Nothing scheduled"}</span></div>
  <div class="kpi"><span class="k-label">Scheduled pushes</span><span class="k-value">${k.pushes ?? 0}</span><span class="k-sub">waiting to go out</span></div>
  <div class="kpi"><span class="k-label">Contacts queued</span><span class="k-value">${(k.contacts ?? 0).toLocaleString()}</span><span class="k-sub">in upcoming Initials</span></div>
  <div class="kpi"><span class="k-label">Sending numbers</span><span class="k-value">${d.tabs.length}</span><span class="k-sub">in the loaded sheet</span></div>
</section>`;
  const running = d.running.map((j: any) => `<div class="alert warn">A scheduling run is in progress (${j.items.length} campaigns). <a href="/progress/${j.id}"><b>See progress</b></a></div>`).join("");
  const mismatch = d.mismatch ? `<div class="alert err" role="alert"><b>The contact files and the schedule sheet don't match.</b> Uploaded files (${esc(d.mismatch.files.join(", "))}${d.sheetCount > 3 ? ", …" : ""}) are not in the loaded schedule (${esc(d.mismatch.tabs.join(", "))}). Load the schedule that belongs to these files.</div>` : "";
  const fileChips = (d.sheetList || []).slice(0, 8).map((s: any) => `<span class="chip">${esc(s.name)} <b>${Number(s.valid).toLocaleString()}</b></span>`).join("") +
    ((d.sheetList || []).length > 8 ? `<span class="chip">+${d.sheetList.length - 8} more</span>` : "");

  const isFu = d.mode === "followup";
  const q = (m: string) => `/?mode=${m}&from=${d.from}&to=${d.to}${d.tab ? "&tab=" + encodeURIComponent(d.tab) : ""}`;
  const modeSwitch = `
<section class="card" style="flex-direction:row;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;padding:16px 20px" aria-label="What are you scheduling?">
  <div><h2 style="font-size:17px">What are you scheduling?</h2><span class="muted">${isFu ? "Followups reuse the list made by their Initial, so no DB files are needed." : "Initials import the DB files and create a new list for each."}</span></div>
  <div class="seg2" role="tablist" aria-label="Campaign type">
    <a role="tab" aria-selected="${!isFu}" class="${!isFu ? "on" : ""}" href="${q("initial")}">Initial <span>${d.counts?.initial ?? 0}</span></a>
    <a role="tab" aria-selected="${isFu}" class="${isFu ? "on" : ""}" href="${q("followup")}">Followup <span>${d.counts?.followup ?? 0}</span></a>
  </div>
</section>`;
  const steps = `
<div class="${isFu ? "" : "grid2"}">
  ${isFu ? "" : `<section class="card" aria-labelledby="c-h">
    <div class="step-head"><span class="num ${d.sheetCount ? "done" : ""}" aria-hidden="true">${d.sheetCount ? "✓" : "1"}</span><h2 id="c-h">DB contact files</h2><span class="step-meta">${d.sheetCount} file(s)</span></div>
    <label class="drop" id="dropC">
      <span class="ico">${I('<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>')}</span>
      <b>Choose the DB folder</b>
      <span class="muted">CSV files · the file name is the list name · a new folder replaces the previous one</span>
      <span class="muted" id="pickedC" style="font-weight:600;color:var(--green)"></span>
      <input type="file" id="filesC" webkitdirectory directory multiple class="sr">
    </label>
    ${fileChips ? `<div class="chips">${fileChips}</div>` : ""}
    <div class="row" style="justify-content:flex-end"><button class="btn primary" type="button" id="upC" disabled>Upload folder</button></div>
  </section>`}
  <section class="card" aria-labelledby="s-h">
    <div class="step-head"><span class="num ${d.tabs.length ? "done" : ""}" aria-hidden="true">${d.tabs.length ? "✓" : isFu ? "1" : "2"}</span><h2 id="s-h">Campaign schedule</h2><span class="step-meta">${d.uploaded ? "loaded " + esc(d.uploaded.slice(0, 16).replace("T", " ")) + " UTC" : "not loaded"}</span></div>
    <label class="drop" id="dropS">
      <span class="ico">${I('<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="9" y1="4" x2="9" y2="22"/>')}</span>
      <b>Choose the schedule sheet</b>
      <span class="muted">.xlsx with one tab per sending number (e.g. "TD HR Mars") · a new sheet replaces the previous one</span>
      <span class="muted" id="pickedS" style="font-weight:600;color:var(--green)"></span>
      <input type="file" id="filesS" multiple accept=".xlsx,.csv" class="sr">
    </label>
    <div class="row" style="justify-content:space-between">
      ${d.tabs.length ? `<form method="post" action="/schedule/clear" onsubmit="return confirm('Remove the loaded schedule?');"><button class="link-btn" type="submit">Remove schedule</button></form>` : "<span></span>"}
      <button class="btn primary" type="button" id="upS" disabled>Load schedule</button>
    </div>
  </section>
</div>`;

  const fu = (d.fuSources || []);
  const fuRows = fu.map((x: any) => {
    const open = !x.done.length;
    const hadFu = x.done.some((s: string) => s.startsWith("followup "));
    return `<tr class="${open ? "" : "dim"}">
      <td><input type="checkbox" name="pick" value="${x.list_id}" ${open ? "checked" : ""} aria-label="Followup for ${esc(x.list_name)}" style="width:18px;height:18px;accent-color:#072929"></td>
      <td><b style="color:var(--green)">${esc(x.list_name)}</b><br><span class="muted">${x.count ? Number(x.count).toLocaleString() + " contacts · " : ""}Initial ${esc(shortDayG(x.date))} ${esc(fmtTime(x.time))}</span></td>
      <td>${esc(x.sender)}<br><span class="muted">${esc(x.channel)}</span></td>
      <td><select name="kind_${x.list_id}" aria-label="Type"><option value="followup">Followup</option><option value="followup2" ${hadFu ? "selected" : ""}>Followup 2</option></select></td>
      <td><input type="date" name="date_${x.list_id}" value="${x.defaultDate}" aria-label="Followup date"></td>
      <td><input type="time" name="time_${x.list_id}" value="${x.time}" aria-label="Followup time"></td>
      <td>${x.done.length ? x.done.map((s: string) => `<span class="pill info" style="margin:0 4px 4px 0">${esc(s.replace("followup2", "Followup 2").replace("followup", "Followup"))} scheduled</span>`).join("") : `<span class="pill ok">Ready</span>`}</td></tr>`;
  }).join("");
  const fuPanel = d.mode !== "followup" ? "" : `
<section class="card" aria-labelledby="fu-h">
  <div class="step-head"><span class="num lime" aria-hidden="true">⇆</span><h2 id="fu-h">Followups for your Initials</h2><span class="step-meta">no sheet or DB file needed</span></div>
  <p class="muted" style="margin:0">Pick the lists, set the date and time (default: 4 days after the Initial, same time and number) and choose Followup or Followup 2. Leads List is excluded automatically.</p>
  ${fu.length ? `<form method="post" action="/followup/review" style="display:flex;flex-direction:column;gap:14px">
    <div class="table-wrap"><table><thead><tr><th style="width:44px"><span class="sr">Pick</span></th><th>Contact list</th><th>From</th><th>Type</th><th>Date</th><th>Time (PKT)</th><th>Status</th></tr></thead><tbody>${fuRows}</tbody></table></div>
    <div class="actionbar"><span><b>⇆</b> Two-way followups on the existing lists</span><button class="btn primary" type="submit">Review &amp; schedule →</button></div>
  </form>` : `<div class="empty">No Initials from this dashboard yet. Schedule an Initial first.</div>`}
</section>`;
  const todo = d.rows.filter((r: any) => !r.done_push);
  const doneCount = d.rows.length - todo.length;
  let lastDay = "";
  const rows = todo.map((r: any) => {
    const ready = !r.problems.length;
    const check = r.problems.length ? r.problems.map((p: string) => `<span class="pill warn" style="margin:0 4px 4px 0">${esc(p)}</span>`).join("") : `<span class="pill ok">✓ Ready</span>`;
    const day = r.date !== lastDay ? `<tr class="day"><td colspan="7">${esc(fmtDay(r.date))}</td></tr>` : "";
    lastDay = r.date;
    return day + `<tr class="${ready ? "" : "dim"}">
      <td><input type="checkbox" name="key" value="${esc(r.key)}" data-ready="${ready ? 1 : 0}" ${ready ? "checked" : "disabled"} aria-label="Select ${esc(r.campaign_name)}" style="width:18px;height:18px;accent-color:#072929"></td>
      <td style="white-space:nowrap"><b style="color:var(--green)">${esc(fmtTime(r.time))}</b><br><span class="muted">PKT</span></td>
      <td><b style="color:var(--green)">${esc(r.sender)}</b><br><span class="muted">+${esc(r.number)}</span></td>
      <td>${pill(r.kind)}<br><span style="display:inline-block;margin-top:6px">${twoWay}</span></td>
      <td>${esc(r.list_name)}${r.count ? `<br><span class="muted">${Number(r.count).toLocaleString()} contacts</span>` : ""}${r.exclude_name ? `<br><span class="muted">excl. ${esc(r.exclude_name)}</span>` : ""}</td>
      <td class="name">${esc(r.campaign_name)}</td>
      <td style="min-width:210px">${check}${r.notes.map((n: string) => `<span class="muted" style="display:block;font-size:12.5px">${esc(n)}</span>`).join("")}</td></tr>`;
  }).join("");

  const review = !d.tabs.length ? `<section class="card"><div class="empty">Load the campaign schedule (step 2) to see what goes out.</div></section>` : `
<section class="card" aria-labelledby="p-h">
  <div class="step-head"><span class="num" aria-hidden="true">${isFu ? "2" : "3"}</span><h2 id="p-h">Review ${isFu ? "followups" : "initials"}</h2>
    <span class="step-meta">${todo.filter((r: any) => !r.problems.length).length} ready · ${todo.filter((r: any) => r.problems.length).length} need attention</span></div>
  <form method="get" class="row" style="align-items:flex-end">
    <input type="hidden" name="tab" value="${esc(d.tab)}"><input type="hidden" name="mode" value="${d.mode}">
    <label>From <input type="date" name="from" value="${d.from}"></label>
    <label>To <input type="date" name="to" value="${d.to}"></label>
    <button class="btn ghost small" type="submit">Show</button>
    ${d.first ? `<a class="link-btn" href="/?mode=${d.mode}&tab=${encodeURIComponent(d.tab)}&from=${d.first}&to=${d.last}">Whole sheet</a>` : ""}
  </form>
  ${doneCount ? `<div class="alert ok">${doneCount} send(s) in these dates are already scheduled — see <a href="/scheduled"><b>Scheduled</b></a>.</div>` : ""}
  ${todo.length ? `
  <form method="post" action="/plan/review" style="display:flex;flex-direction:column;gap:14px">
    <input type="hidden" name="from" value="${d.from}"><input type="hidden" name="to" value="${d.to}"><input type="hidden" name="tab" value="${esc(d.tab)}">
    <div class="table-wrap"><table>
      <thead><tr><th style="width:44px"><input type="checkbox" id="all" checked aria-label="Select all ready" style="width:18px;height:18px;accent-color:#072929"></th>
      <th>Time</th><th>From</th><th>Type</th><th>Contact list</th><th>Campaign</th><th>Check</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
    <div class="actionbar"><span><b id="selCount">0</b> selected <span class="muted" id="selInfo"></span></span>
      <button class="btn primary" type="submit" id="goPlan">Review &amp; schedule →</button></div>
  </form>` : `<div class="empty">${doneCount ? "Nothing left to schedule" : `No ${isFu ? "followups" : "initials"} in the sheet`} between ${d.from} and ${d.to}.${d.first ? ` The sheet runs ${d.first} → ${d.last}.` : ""}</div>`}
</section>`;

  const body = `
<div class="topbar">
  <div><h1>Schedule campaigns</h1><p class="lead">Add the DB folder and the campaign sheet, review, and schedule. Every campaign is created as a two-way campaign.</p></div>
  <span class="conn"><i aria-hidden="true"></i>TrueDialog connected · Software Finder</span>
</div>
${running}${isFu ? "" : mismatch}${kpis}${modeSwitch}${steps}${review}`;
  const scripts = `
<script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>
<script>
(function(){
  function hook(inputId,outId,btnId,dropId){var input=document.getElementById(inputId),out=document.getElementById(outId),btn=document.getElementById(btnId),drop=document.getElementById(dropId);
    input.onchange=function(){var fs=files(input);out.textContent=fs.length?fs.length+' file(s) selected':'';btn.disabled=!fs.length;};
    ['dragenter','dragover'].forEach(function(t){drop.addEventListener(t,function(e){e.preventDefault();drop.classList.add('over');});});
    ['dragleave','drop'].forEach(function(t){drop.addEventListener(t,function(e){e.preventDefault();drop.classList.remove('over');});});
    drop.addEventListener('drop',function(e){input.files=e.dataTransfer.files;input.onchange();});}
  function files(input){return Array.from(input.files).filter(function(f){return /\\.(csv|xlsx)$/i.test(f.name);});}
  if(document.getElementById('filesC')){hook('filesC','pickedC','upC','dropC');} hook('filesS','pickedS','upS','dropS');
  if(document.getElementById('upC'))document.getElementById('upC').onclick=async function(){var btn=this,fs=files(document.getElementById('filesC')),out=document.getElementById('pickedC'),bad=[];btn.disabled=true;var rs=await fetch('/api/sheets/reset',{method:'POST'});if(!rs.ok){location.href='/?err='+encodeURIComponent(await rs.text());return;}
    for(var i=0;i<fs.length;i++){out.textContent='Uploading '+(i+1)+' of '+fs.length+' · '+fs[i].name;var fd=new FormData();fd.append('file',fs[i]);
      var r=await fetch('/api/sheets',{method:'POST',body:fd});if(!r.ok){bad.push(fs[i].name+': '+(await r.text()));}}
    location.href='/?msg='+encodeURIComponent('Uploaded '+(fs.length-bad.length)+' contact file(s)')+(bad.length?'&err='+encodeURIComponent(bad.join(' | ')):'');};
  document.getElementById('upS').onclick=async function(){var fs=files(document.getElementById('filesS')),tabs=[];this.disabled=true;document.getElementById('pickedS').textContent='Reading the sheet…';
    for(var i=0;i<fs.length;i++){var f=fs[i],buf=await f.arrayBuffer(),wb=XLSX.read(buf,{type:'array',cellDates:true});
      wb.SheetNames.forEach(function(n){var rows=XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:false,dateNF:'m/d/yyyy',defval:''});
        tabs.push({filename:f.name,sheet:n,isCsv:/\\.csv$/i.test(f.name),rows:rows});});}
    var r=await fetch('/api/schedule',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tabs:tabs})});
    var t=await r.text();location.href='/?mode=${d.mode}&'+(r.ok?'msg=':'err=')+encodeURIComponent(t);};
  var boxes=Array.from(document.querySelectorAll('input[name=key]'));
  function upd(){var c=document.getElementById('selCount');if(!c)return;var sel=boxes.filter(function(b){return b.checked;});c.textContent=sel.length;
    var ini=sel.filter(function(b){return b.value.indexOf('|initial|')>0;}).length;document.getElementById('selInfo').textContent='· '+ini+' Initial, '+(sel.length-ini)+' Followup';document.getElementById('goPlan').disabled=!sel.length;}
  boxes.forEach(function(b){b.addEventListener('change',upd);});
  var all=document.getElementById('all');if(all){all.onchange=function(){boxes.forEach(function(b){if(b.dataset.ready==='1'){b.checked=all.checked;}});upd();};}
  upd();
})();
</script>`;
  return page({ title: "Home", path: "/", body, msg: d.msg, err: d.err, scripts });
}

export function sheetsPage(sheets: any[], msg?: string | null, err?: string | null) {
  const rows = sheets.map((s) => `<tr>
    <td class="name">${esc(s.name)}</td><td>${esc(s.uploaded.slice(0, 16).replace("T", " "))}</td>
    <td class="num">${s.rows}</td><td class="num">${s.valid}</td>
    <td class="muted">${[s.invalid ? s.invalid + " bad" : "", s.duplicate ? s.duplicate + " duplicate" : ""].filter(Boolean).join(", ") || "—"}</td>
    <td>${s.missing?.length ? `<span class="pill warn">Missing ${esc(s.missing.join(", "))}</span>` : s.used ? `<span class="pill info">Used · ${esc(s.used.date)}</span>` : `<span class="pill ok">Ready</span>`}</td>
    <td><form method="post" action="/sheets/${s.id}/delete" onsubmit="return confirm('Remove this sheet? Nothing changes in TrueDialog.');"><button class="btn danger" type="submit">Remove</button></form></td></tr>`).join("");
  return page({ title: "Sheets", path: "/sheets", msg, err, body: `
<header class="row" style="justify-content:space-between;align-items:flex-end"><div><h1>Sheets</h1><p class="lead">Contact sheets uploaded on the Plan page. The file name is the TrueDialog list name.</p></div>
<a class="btn primary" href="/">Upload on Plan</a></header>
<section class="card"><h2>All sheets (${sheets.length})</h2>
${sheets.length ? `<div class="table-wrap"><table><thead><tr><th>Sheet / list name</th><th>Added (UTC)</th><th class="num">Rows</th><th class="num">Valid</th><th>Removed</th><th>Status</th><th><span class="sr">Action</span></th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty">No sheets yet.</div>`}
</section>` });
}

export function reviewPage(job: any, problems: string[], settings: any, savedMsg?: string) {
  const ini = job.items.filter((i: any) => i.kind === "initial");
  const total = ini.reduce((a: number, i: any) => a + (i.count || 0), 0);
  const exName = (ids: number[]) => ids?.length ? ids.map((id) => settings.exclude_lists.find((x: any) => x.id === id)?.name || id).join(", ") : "—";
  const rows = job.items.map((it: any, idx: number) => `
    <tr data-row="${idx}"><td style="white-space:nowrap"><span data-view="time">${esc(it.date)}<br>${esc(it.time)} PKT</span></td>
    <td>${esc(it.sender)}<br><span class="muted">${esc(it.channel)}</span></td><td>${pill(it.kind)}<br><span style="display:inline-block;margin-top:6px">${twoWay}</span></td>
    <td class="name">${esc(it.campaign_name)}</td>
    <td>${esc(it.list_name)}<br><span class="muted">${it.kind === "initial" ? "new list from CSV" : "existing list"}</span></td>
    <td class="num">${it.count || ""}</td><td>${esc(exName(it.exclude))}</td>
    <td style="text-align:right"><button class="link-btn" type="button" data-edit="${idx}">Edit</button></td></tr>
    <tr data-msgrow="${idx}"><td></td><td colspan="6" style="padding-top:0"><span data-view="msg" class="muted">"${esc(it.message)}"</span></td><td></td></tr>
    <tr data-editrow="${idx}" hidden><td colspan="8" style="padding-top:0">
      <div class="card dark" style="margin:4px 0 10px;padding:14px 16px">
        <div class="row" style="gap:16px;flex-wrap:wrap">
          <label class="inline">Time <input type="time" data-field="time" value="${esc(it.time)}" style="width:110px"></label>
          <span class="muted">${esc(it.date)} · PKT</span>
        </div>
        <label style="display:block;margin-top:8px">Message<textarea data-field="message" rows="2" style="width:100%;margin-top:4px;font-family:inherit;font-size:13.5px;padding:8px 10px;border-radius:8px;border:1px solid #3a4a46;background:#0e2420;color:#f4f2f0">${esc(it.message)}</textarea></label>
        <div class="row" style="justify-content:flex-end;margin-top:10px;gap:8px">
          <span class="muted" data-status style="margin-right:auto"></span>
          <button class="btn ghost" type="button" data-cancel="${idx}">Cancel</button>
          <button class="btn primary" type="button" data-save="${idx}">Save</button>
        </div>
      </div>
    </td></tr>`).join("");
  const blocking = problems.filter((p) => p !== "Tick the box and type YES to schedule.");
  return page({ title: "Review", path: "", msg: savedMsg, body: `
<header><h1>Check before you schedule</h1><p class="lead">${job.items.length} campaign(s). Nothing is created in TrueDialog until you confirm below. Click <b>Edit</b> on a row to change its time or message.</p></header>
${problems.map((p) => `<div class="alert err">${esc(p)}</div>`).join("")}
<div class="grid4">
  <div class="stat-card"><span class="muted">Campaigns</span><b>${job.items.length}</b><span class="muted">${ini.length} Initial · ${job.items.length - ini.length} Followup</span></div>
  <div class="stat-card"><span class="muted">New contacts to import</span><b>${total.toLocaleString()}</b></div>
  <div class="stat-card"><span class="muted">First send</span><b style="font-size:22px">${job.items.map((i: any) => i.date).sort()[0] || "—"}</b></div>
  <div class="stat-card"><span class="muted">From</span><b style="font-size:20px">${esc(job.sender || "—")}</b></div>
</div>
<section class="card"><h2>What will be created in TrueDialog</h2>
<div class="table-wrap"><table><thead><tr><th>Send</th><th>From</th><th>Type</th><th>Campaign</th><th>List</th><th class="num">Contacts</th><th>Exclude</th><th><span class="sr">Edit</span></th></tr></thead><tbody>${rows}</tbody></table></div>
</section>
<div id="confirmWrap">${!blocking.length ? `
<form method="post" action="/run/${job.id}" class="card dark" onsubmit="var b=this.querySelector('button[type=submit]');if(b.dataset.sent){return false;}b.dataset.sent=1;b.textContent='Starting…';"><h2 style="color:#f4f2f0">Confirm</h2>
  <label class="check"><input type="checkbox" name="confirm"> I checked the numbers, dates, lists and messages.</label>
  <div class="row"><label class="inline">Type YES <input type="text" name="yes" autocomplete="off" placeholder="YES" style="width:120px"></label>
  <button class="btn primary" type="submit">Schedule ${job.items.length} campaign(s)</button><a class="btn ghost" href="javascript:history.back()">Back</a></div>
  <span class="k">Pushes are scheduled only (never sent now) and can be cancelled on the Scheduled page.</span></form>`
  : `<div class="row"><a class="btn ghost" href="javascript:history.back()">Go back and fix</a></div>`}</div>`,
  scripts: `<script>
(function(){
  var JOB_ID=${JSON.stringify(job.id)};
  function row(idx){ return document.querySelector('[data-row="'+idx+'"]'); }
  function msgRow(idx){ return document.querySelector('[data-msgrow="'+idx+'"]'); }
  function editRow(idx){ return document.querySelector('[data-editrow="'+idx+'"]'); }
  document.querySelectorAll('[data-edit]').forEach(function(btn){
    btn.onclick=function(){
      var idx=btn.dataset.edit;
      row(idx).hidden=true; msgRow(idx).hidden=true; editRow(idx).hidden=false;
      editRow(idx).querySelector('[data-field="time"]').focus();
    };
  });
  document.querySelectorAll('[data-cancel]').forEach(function(btn){
    btn.onclick=function(){
      var idx=btn.dataset.cancel;
      editRow(idx).hidden=true; row(idx).hidden=false; msgRow(idx).hidden=false;
    };
  });
  document.querySelectorAll('[data-save]').forEach(function(btn){
    btn.onclick=async function(){
      var idx=btn.dataset.save, er=editRow(idx), status=er.querySelector('[data-status]');
      var time=er.querySelector('[data-field="time"]').value, message=er.querySelector('[data-field="message"]').value;
      btn.disabled=true; status.textContent='Saving…'; status.className='muted';
      try{
        var r=await fetch('/api/plan-item/'+JOB_ID+'/'+idx,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({time:time,message:message})});
        var d=await r.json();
        if(!d.ok){ status.textContent=d.error||'Could not save.'; status.className='muted'; btn.disabled=false; return; }
        location.reload();
      }catch(e){ status.textContent='Network error - try again.'; btn.disabled=false; }
    };
  });
})();
</script>` });
}

export function progressPage(job: any) {
  return page({ title: "Progress", path: "", body: `
<header><h1>Scheduling ${job.items.length} campaign(s)</h1><p class="lead">This runs on Cloudflare. You can close this page and come back any time.</p></header>
<section class="card dark"><span class="stat" id="count">…</span>
  <div class="bar" role="progressbar" aria-label="Campaigns done" aria-valuemin="0" aria-valuemax="${job.items.length}" id="barwrap"><div id="bar" style="width:0%"></div></div>
  <span id="summary">Starting…</span></section>
<section class="card"><h2>Each campaign</h2>
  <div class="table-wrap"><table><thead><tr><th>Type</th><th>Campaign</th><th>List</th><th>Status</th><th>Push ID</th></tr></thead><tbody id="rows"></tbody></table></div>
  <div id="errs" style="display:flex;flex-direction:column;gap:8px"></div>
  <form method="post" action="/retry/${job.id}" id="retryForm" hidden onsubmit="var b=this.querySelector('button');if(b.dataset.sent){return false;}b.dataset.sent=1;b.disabled=true;b.textContent='Retrying…';"><button class="btn ghost" type="submit">Retry the failed ones</button></form></section>
<div class="row"><a class="btn primary" href="/scheduled">See scheduled pushes</a><a class="btn ghost" href="/">Back to Plan</a></div>`,
  scripts: `<script>
(function(){function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function poll(){fetch('/api/job/${job.id}').then(function(r){return r.json();}).then(function(j){
  var n=j.items.length,done=j.items.filter(function(i){return i.status==='done';}).length,err=j.items.filter(function(i){return i.status==='error';}).length;
  document.getElementById('count').textContent=done+' of '+n+' done';document.getElementById('bar').style.width=(n?done/n*100:0)+'%';
  document.getElementById('barwrap').setAttribute('aria-valuenow',done);
  document.getElementById('summary').textContent=j.status==='running'?'Working…'+(err?' · '+err+' need a retry':''):(err?err+' need a retry':'All done.');
  var cls={done:'ok',running:'info',error:'warn',waiting:''};
  document.getElementById('rows').innerHTML=j.items.map(function(i){var k=i.kind;return '<tr><td><span class="pill '+(k==='initial'?'ok':'info')+'">'+esc(k.charAt(0).toUpperCase()+k.slice(1))+'</span></td><td class="name">'+esc(i.campaign_name)+'</td><td>'+esc(i.list_name)+(i.skipped_rows?'<div class="muted" style="font-size:12px">'+esc(Number(i.imported||0).toLocaleString())+' imported · '+esc(i.skipped_rows)+' bad row(s) left out</div>':'')+'</td><td><span class="pill '+(cls[i.status]||'')+'">'+esc(i.step)+'</span></td><td>'+esc(i.push_id||'')+'</td></tr>';}).join('');
  document.getElementById('errs').innerHTML=j.items.filter(function(i){return i.error;}).map(function(i){return '<div class="alert warn"><b>'+esc(i.campaign_name)+':</b> '+esc(i.error)+'</div>';}).join('');
  document.getElementById('retryForm').hidden=!(err&&j.status!=='running');if(j.status==='running')setTimeout(poll,3000);
}).catch(function(){setTimeout(poll,5000);});}poll();})();
</script>` });
}

/** Scheduled tab: only pushes that have not gone out yet, grouped by day. Past ones live in History. */
export function scheduledPage(pushes: any[], nowKey: string, msg?: string | null, err?: string | null) {
  const up = pushes.filter((p) => !p.cancelled && `${p.date}T${p.time}` > nowKey)
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
  // group by the day it was scheduled (PKT), newest scheduling day first; inside a day, by send time
  const schedDay = (p: any) => {
    const t = new Date(String(p.scheduled_at || "") + "Z").getTime();
    return Number.isFinite(t) ? new Date(t + 5 * 3600_000).toISOString().slice(0, 10) : p.date;
  };
  const grouped = [...up].sort((a, b) => schedDay(b).localeCompare(schedDay(a)) || `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
  const shortDay = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const contacts = up.filter((p) => p.kind === "initial").reduce((a, p) => a + (p.count || 0), 0);
  let last = "";
  const rows = grouped.map((p) => {
    const sd = schedDay(p);
    const day = sd !== last ? `<tr class="day"><td colspan="7">Scheduled on ${esc(fmtDay(sd))}</td></tr>` : "";
    last = sd;
    return day + `<tr>
      <td style="white-space:nowrap"><b style="color:var(--green)">${esc(fmtTime(p.time))}</b><br><span class="muted">${esc(shortDay(p.date))} · PKT</span></td>
      <td class="name">${esc(p.campaign_name)}<br><span class="muted" style="font-weight:400">push ${p.push_id}</span></td>
      <td>${pill(p.kind)}<br><span style="display:inline-block;margin-top:6px">${twoWay}</span></td>
      <td>${esc(p.sender || "")}<br><span class="muted">${esc(p.channel)}</span></td>
      <td>${esc(p.list_name)}${p.count ? `<br><span class="muted">${Number(p.count).toLocaleString()} contacts</span>` : ""}${p.exclude?.length ? `<br><span class="muted">excl. Leads List</span>` : ""}</td>
      <td><span class="pill" data-push="${p.push_id}">checking…</span></td>
      <td style="text-align:right"><form method="post" action="/cancel/${p.push_id}" onsubmit="var v=prompt('Cancel push ${p.push_id} (${esc(p.campaign_name)}) in TrueDialog?\\nType CANCEL to confirm:');if(v!=='CANCEL'){return false;}this.yes.value=v;"><input type="hidden" name="yes" value=""><button class="btn danger" type="submit">Cancel</button></form></td></tr>`;
  }).join("");
  const next = up[0];
  return page({ title: "Scheduled", path: "/scheduled", msg, err, body: `
<div class="topbar"><div><h1>Scheduled</h1><p class="lead">Campaigns waiting to go out, checked live against TrueDialog. Once a campaign's time passes it moves to History.</p></div>
<a class="btn ghost small" href="/history">Open history →</a></div>
<section class="grid4" aria-label="Overview">
  <div class="kpi feature"><span class="k-label">Next send</span><span class="k-value">${next ? esc(fmtTime(next.time)) : "—"}</span><span class="k-sub">${next ? esc(fmtDay(next.date)) + " · " + esc(next.campaign_name) : "Nothing waiting"}</span></div>
  <div class="kpi"><span class="k-label">Waiting to send</span><span class="k-value">${up.length}</span><span class="k-sub">scheduled pushes</span></div>
  <div class="kpi"><span class="k-label">Contacts queued</span><span class="k-value">${contacts.toLocaleString()}</span><span class="k-sub">in upcoming Initials</span></div>
  <div class="kpi"><span class="k-label">Campaign type</span><span class="k-value" style="font-size:24px">⇆ Two-way</span><span class="k-sub">replies open a chat</span></div>
</section>
<section class="card">${up.length ? `<div class="table-wrap"><table><thead><tr><th>Sends at</th><th>Campaign</th><th>Type</th><th>From</th><th>Contact list</th><th>TrueDialog</th><th><span class="sr">Action</span></th></tr></thead><tbody>${rows}</tbody></table></div>`
  : `<div class="empty">Nothing is waiting to go out. Schedule new campaigns on the <a href="/"><b>Schedule</b></a> tab.</div>`}</section>`,
  scripts: `<script>
(function(){
  var els=Array.from(document.querySelectorAll('[data-push]')), changed=false, left=els.length;
  els.forEach(function(el){
    fetch('/api/push/'+el.dataset.push).then(function(r){return r.json();}).then(function(s){
      if(s.moved_to||s.cancelled){changed=true;}
      el.textContent=s.status==='Active'?'✓ Scheduled':(s.cancelled?'Cancelled in TrueDialog':(s.status||'unknown'));
      el.className='pill '+(s.status==='Active'?'ok':'warn');
    }).finally(function(){ if(--left===0 && changed){ location.reload(); } });
  });
})();
</script>` });
}

export function duplicatesPage(range: { from: number; to: number } | null, knownIds: number[], msg?: string | null, err?: string | null) {
  return page({ title: "Duplicates", path: "/duplicates", msg, err, body: `
<header><h1>Duplicate check</h1><p class="lead">Looks in TrueDialog for the same campaign scheduled more than once (same name, list, date and time) and lets you cancel the extra copies.</p></header>
<section class="card">
  ${range ? `<div class="row" style="justify-content:space-between"><span class="muted">Checks every push made around your recent runs (push IDs ${range.from} – ${range.to}), including ones made by hand.</span>
  <button class="btn primary" id="scan" type="button">Check for duplicates</button></div>
  <div class="bar" style="background:#e6e6e6" aria-hidden="true"><div id="bar" style="width:0%"></div></div>
  <span class="muted" id="status">Not checked yet.</span>
  <div id="out" style="display:flex;flex-direction:column;gap:12px"></div>`
  : `<div class="empty">No runs yet, so there is nothing to check.</div>`}
</section>`,
  scripts: range ? `<script>
(function(){
  var FROM=${range.from}, TO=${range.to}, KNOWN=${JSON.stringify(knownIds)};
  function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  document.getElementById('scan').onclick=async function(){
    var btn=this; btn.disabled=true; var all=[], step=20, st=document.getElementById('status');
    for(var a=FROM;a<=TO;a+=step){
      st.textContent='Checking pushes '+a+' – '+Math.min(TO,a+step-1)+' …';
      document.getElementById('bar').style.width=((a-FROM)/(TO-FROM+1)*100)+'%';
      var r=await fetch('/api/probe?from='+a+'&to='+Math.min(TO,a+step-1)); if(r.ok){ all=all.concat(await r.json()); }
    }
    document.getElementById('bar').style.width='100%';
    var g={}; all.forEach(function(p){ var k=p.name+'|'+p.lists+'|'+p.date+'|'+p.time; (g[k]=g[k]||[]).push(p); });
    var dups=Object.keys(g).filter(function(k){return g[k].length>1;});
    st.textContent='Checked '+(TO-FROM+1)+' push IDs: '+all.length+' active pushes, '+(dups.length?dups.length+' campaign(s) scheduled more than once.':'no duplicates.');
    document.getElementById('out').innerHTML=dups.map(function(k){ var ps=g[k].sort(function(x,y){return x.id-y.id;});
      var keep=ps.find(function(p){return KNOWN.indexOf(p.id)>=0;})||ps[0];
      return '<div class="msgbox"><b>'+esc(ps[0].name)+'</b><span class="muted">'+esc(ps[0].date)+' '+esc(ps[0].time)+' · list '+esc(ps[0].lists)+' · '+ps.length+' copies</span>'+
        ps.map(function(p){ var k2=p.id===keep.id; return '<div class="row" style="justify-content:space-between"><span>Push <b>'+p.id+'</b> '+(k2?'<span class="pill ok">keep</span>':'<span class="pill warn">extra copy</span>')+' <span class="muted">created by '+esc(p.by)+'</span></span>'+
          (k2?'':'<button class="btn danger" type="button" data-cancel="'+p.id+'">Cancel this copy</button>')+'</div>'; }).join('')+'</div>'; }).join('');
    document.querySelectorAll('[data-cancel]').forEach(function(b){ b.onclick=async function(){
      var id=b.dataset.cancel; var v=prompt('Cancel push '+id+' in TrueDialog?\\nType CANCEL to confirm:'); if(v!=='CANCEL')return;
      b.disabled=true; var fd=new FormData(); fd.append('yes','CANCEL'); var r=await fetch('/cancel/'+id,{method:'POST',body:fd});
      b.outerHTML=r.ok?'<span class="pill">Cancelled</span>':'<span class="pill warn">Failed</span>'; }; });
    btn.disabled=false; btn.textContent='Check again';
  };
})();
</script>` : "" });
}

/** Verify tab: confirms every non-cancelled push the dashboard knows about is actually Active in TrueDialog
 *  (same direct id -> /action-pushCampaign/{id} lookup used to hand-check pushes), grouped by send date. */
export function verifyPage(pushes: any[], msg?: string | null, err?: string | null) {
  const byDate = new Map<string, any[]>();
  for (const p of pushes) { if (!byDate.has(p.date)) byDate.set(p.date, []); byDate.get(p.date)!.push(p); }
  const dates = [...byDate.keys()].sort();
  const rows = pushes.map((p) => `<tr data-row="${p.push_id}" data-date="${esc(p.date)}">
      <td style="white-space:nowrap">${esc(p.date)}<br><span class="muted">${esc(p.time)} PKT</span></td>
      <td class="name">${esc(p.campaign_name)}<br><span class="muted" style="font-weight:400">push ${p.push_id}</span></td>
      <td>${pill(p.kind)}</td>
      <td>${esc(p.sender || "")}</td>
      <td><span class="pill" data-cell="${p.push_id}">not checked</span></td></tr>`).join("");
  return page({ title: "Verify", path: "/verify", msg, err, body: `
<header><h1>Verify in TrueDialog</h1><p class="lead">Confirms a campaign is really scheduled in TrueDialog - looked up live by its push id, not from a list. Nothing is changed.</p></header>
<section class="card">
  <h2 style="margin-top:0">Check one push ID</h2>
  <p class="lead" style="margin-top:0">Paste a push id (shown under each campaign's name, here or in TrueDialog) to pull its live details.</p>
  <form id="lookupForm" class="row" style="gap:8px" onsubmit="return false">
    <input type="text" inputmode="numeric" id="pushIdInput" placeholder="e.g. 473430749" style="max-width:220px">
    <button class="btn primary" id="lookupBtn" type="submit">Check in TrueDialog</button>
  </form>
  <div id="lookupOut" style="margin-top:14px"></div>
</section>
<section class="card">
  ${pushes.length ? `<div class="row" style="justify-content:space-between">
    <span class="muted">${pushes.length} scheduled pushes known to the dashboard (cancelled ones excluded).</span>
    <button class="btn primary" id="go" type="button">Check all in TrueDialog</button></div>
  <div class="bar" style="background:#e6e6e6" aria-hidden="true"><div id="bar" style="width:0%"></div></div>
  <span class="muted" id="status">Not checked yet.</span>
  <div id="summary"></div>
  <div class="table-wrap"><table><thead><tr><th>Sends at</th><th>Campaign</th><th>Type</th><th>From</th><th>TrueDialog</th></tr></thead><tbody>${rows}</tbody></table></div>`
  : `<div class="empty">No scheduled campaigns yet.</div>`}
</section>`,
  scripts: `<script>
(function(){
  function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  function row(label,val){return '<tr><td style="width:40%"><b>'+esc(label)+'</b></td><td>'+val+'</td></tr>';}
  async function doLookup(){
    var input=document.getElementById('pushIdInput'), out=document.getElementById('lookupOut'), btn=document.getElementById('lookupBtn');
    var id=(input.value||'').trim();
    if(!id){ out.innerHTML='<div class="alert warn">Enter a push id first.</div>'; return; }
    btn.disabled=true; btn.textContent='Checking…'; out.innerHTML='<p class="muted">Checking TrueDialog…</p>';
    try{
      var r=await fetch('/api/verify-lookup?id='+encodeURIComponent(id));
      var d=await r.json();
      if(!d.ok){ out.innerHTML='<div class="alert warn">'+esc(d.error||'Not found.')+'</div>'; return; }
      var when = d.date ? (d.date+', '+ (function(t){ if(!t)return ''; var p=t.split(':'); var h=+p[0]; var ampm=h<12?'AM':'PM'; var h12=((h+11)%12)+1; return h12+':'+p[1]+' '+ampm; })(d.time) + ' ('+esc(d.tz||'')+')') : '—';
      out.innerHTML =
        '<h3 style="margin:0 0 8px">Push '+esc(d.push_id)+' — details</h3>'+
        '<div class="table-wrap"><table><tbody>'+
        row('Campaign', esc(d.campaign_name||'(name unavailable)')+' <span class="muted">(id '+esc(d.campaign_id)+')</span>')+
        row('Campaign Type', '<b>'+esc(d.campaign_type)+'</b>'+(d.campaign_type_id===2?' <span style="color:var(--green)">\\u2713</span>':''))+
        row('Number', esc((d.channels||[]).join(', ')))+
        row('List', esc((d.lists||[]).join(', ')))+
        row('Push status', '<b>'+esc(d.status)+'</b>')+
        row('Schedule type', esc(d.schedule_type||'—'))+
        row('Date/Time', '<b>'+when+'</b>')+
        row('Process status', '<b>'+esc(d.process_status||'—')+'</b>')+
        '</tbody></table></div>';
    } catch(e){ out.innerHTML='<div class="alert warn">Could not reach the dashboard. Try again.</div>'; }
    finally{ btn.disabled=false; btn.textContent='Check in TrueDialog'; }
  }
  document.getElementById('lookupBtn').onclick=doLookup;
  document.getElementById('pushIdInput').addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); doLookup(); } });
})();
</script>` + (pushes.length ? `<script>
(function(){
  var ALL=${JSON.stringify(pushes.map((p) => ({ id: Number(p.push_id), date: p.date, campaign_id: p.campaign_id })))};
  document.getElementById('go').onclick=async function(){
    var btn=this; btn.disabled=true; btn.textContent='Checking…';
    var ids=ALL.map(function(p){return p.id;}), done=0, results={};
    var byId={}; ALL.forEach(function(p){ byId[p.id]=p; });
    for (var i=0;i<ids.length;i+=20){
      var batch=ids.slice(i,i+20);
      document.getElementById('status').textContent='Checking '+(i+batch.length)+' / '+ids.length+' …';
      var r=await fetch('/api/verify-batch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:batch})});
      if(r.ok){ (await r.json()).forEach(function(x){ results[x.id]=x; done++; }); }
      document.getElementById('bar').style.width=(done/ids.length*100)+'%';
    }
    var active=0, problem=[];
    Object.keys(results).forEach(function(id){
      var x=results[id], p=byId[id], el=document.querySelector('[data-cell="'+id+'"]');
      var ok = x.ok && (!p.campaign_id || x.campaign_id===p.campaign_id) && (!p.date || x.date===p.date);
      if (ok) { active++; if(el){el.textContent='✓ Active '+(x.date||'')+' '+(x.time||'')+' '+(x.tz||'');el.className='pill ok';} }
      else {
        problem.push({id:id, name:(p&&byId[id])?'':'', status:x.status, date:x.date, expect:p?p.date:''});
        if(el){ el.textContent = x.status==='Active' ? ('⚠ mismatch: TD says '+x.date+' '+x.time) : ('⚠ '+x.status); el.className='pill warn'; }
      }
    });
    document.getElementById('status').textContent='Done: checked '+ids.length+' pushes.';
    document.getElementById('summary').innerHTML =
      '<div class="alert '+(problem.length?'warn':'ok')+'" style="margin:12px 0">'+
      '<b>'+active+' / '+ids.length+' confirmed Active in TrueDialog.</b>'+
      (problem.length ? ' '+problem.length+' need a look (see ⚠ rows below).' : ' Everything matches - nothing to worry about.')+
      '</div>';
    btn.disabled=false; btn.textContent='Check again';
  };
})();
</script>` : "") });
}

/** History tab: every campaign made from the dashboard, newest first. Cancelled/test ones hidden unless asked. */
export function historyPage(pushes: any[], nowKey: string, showCancelled: boolean) {
  const all = [...pushes].sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));
  const real = all.filter((p) => !p.cancelled);
  const list = showCancelled ? all : real;
  const sent = real.filter((p) => `${p.date}T${p.time}` <= nowKey);
  const waiting = real.length - sent.length;
  const contacts = real.filter((p) => p.kind === "initial").reduce((a, p) => a + (p.count || 0), 0);
  // group by the day it was scheduled (PKT), newest first; inside a day, by send time
  const schedDay = (p: any) => {
    const t = new Date(String(p.scheduled_at || "") + "Z").getTime();
    return Number.isFinite(t) ? new Date(t + 5 * 3600_000).toISOString().slice(0, 10) : p.date;
  };
  const shortDay = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const ordered = [...list].sort((x, y) => schedDay(y).localeCompare(schedDay(x)) || `${x.date}T${x.time}`.localeCompare(`${y.date}T${y.time}`));
  let last = "";
  const rows = ordered.map((p) => {
    const isSent = `${p.date}T${p.time}` <= nowKey;
    const status = p.cancelled ? `<span class="pill">Cancelled</span>` : isSent ? `<span class="pill ok">✓ Sent</span>` : `<span class="pill info">Scheduled</span>`;
    const sd = schedDay(p);
    const day = sd !== last ? `<tr class="day"><td colspan="6">Scheduled on ${esc(fmtDay(sd))}</td></tr>` : "";
    last = sd;
    return day + `<tr class="${p.cancelled ? "dim" : ""}">
      <td style="white-space:nowrap"><b style="color:var(--green)">${esc(fmtTime(p.time))}</b><br><span class="muted">${esc(shortDay(p.date))}</span></td>
      <td class="name">${esc(p.campaign_name)}<br><span class="muted" style="font-weight:400">push ${p.push_id}${p.campaign_id ? " · campaign " + p.campaign_id : ""}</span></td>
      <td>${pill(p.kind)}</td>
      <td>${esc(p.sender || "")}<br><span class="muted">${esc(p.channel || "")}</span></td>
      <td>${esc(p.list_name)}${p.count ? `<br><span class="muted">${Number(p.count).toLocaleString()} contacts</span>` : ""}</td>
      <td>${status}</td></tr>`;
  }).join("");
  const nCancelled = all.length - real.length;
  return page({ title: "History", path: "/history", body: `
<div class="topbar"><div><h1>History</h1><p class="lead">Every campaign scheduled from this dashboard, newest first.</p></div>
<div class="row"><a class="btn ghost small" href="/history.csv">Download Excel (CSV)</a></div></div>
<section class="grid4" aria-label="Totals">
  <div class="kpi"><span class="k-label">Sent</span><span class="k-value">${sent.length}</span><span class="k-sub">campaigns already out</span></div>
  <div class="kpi"><span class="k-label">Waiting</span><span class="k-value">${waiting}</span><span class="k-sub">see Scheduled</span></div>
  <div class="kpi"><span class="k-label">Contacts (Initial)</span><span class="k-value">${contacts.toLocaleString()}</span><span class="k-sub">imported and messaged</span></div>
  <div class="kpi"><span class="k-label">Cancelled</span><span class="k-value">${nCancelled}</span><span class="k-sub">removed or test runs</span></div>
</section>
<section class="card">
  <div class="row" style="justify-content:space-between"><h2>All campaigns</h2>
    ${nCancelled ? `<a class="link-btn" href="/history${showCancelled ? "" : "?cancelled=1"}">${showCancelled ? "Hide" : "Show"} cancelled (${nCancelled})</a>` : ""}</div>
  ${list.length ? `<div class="table-wrap"><table><thead><tr><th>Sends at (PKT)</th><th>Campaign</th><th>Type</th><th>From</th><th>Contact list</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>`
    : `<div class="empty">Nothing yet.</div>`}
</section>` });
}

export function settingsPage(s: any, msg?: string | null, err?: string | null) {
  const kinds = (k: string) => ["initial", "followup", "followup2"].map((x) => `<option value="${x}" ${x === k ? "selected" : ""}>${x.charAt(0).toUpperCase() + x.slice(1)}</option>`).join("");
  const tpl = (t: any) => `
<form method="post" action="/settings" class="msgbox">
  <input type="hidden" name="action" value="save_template"><input type="hidden" name="id" value="${esc(t.id || "")}">
  <div class="grid3" style="grid-template-columns:2fr 1fr 1fr auto;align-items:end">
    <label>Name <input type="text" name="name" value="${esc(t.name || "")}" placeholder="Med · Followup2"></label>
    <label>Category <input type="text" name="category" value="${esc(t.category || "Med")}"></label>
    <label>Type <select name="kind">${kinds(t.kind || "followup2")}</select></label>
    <span class="row"><button class="btn ${t.id ? "ghost" : "primary"} small" type="submit">${t.id ? "Save" : "Add template"}</button>
    ${t.id ? `<button class="btn danger" type="submit" name="action" value="del_template" onclick="return confirm('Delete this template?');">Delete</button>` : ""}</span>
  </div>
  <label>Message <textarea name="text" rows="2" data-count placeholder="Hi! ... Text STOP to End.">${esc(t.text || "")}</textarea></label>
  <span class="muted" data-out></span></form>`;
  return page({ title: "Settings", path: "/settings", msg, err, body: `
<header><h1>Settings</h1><p class="lead">Message templates, sending numbers, exclude lists and defaults.</p></header>
<section class="card"><h2>Message templates</h2>
<p class="muted" style="margin:0">Picked by category (first word of the tab, e.g. "Med" in "TD Med Opera") and type. A message written in the schedule sheet ("Initial:") wins over these.</p>
${[...s.templates].sort((a: any, b: any) => (a.category + a.kind).localeCompare(b.category + b.kind)).map(tpl).join("")}
${tpl({})}</section>
<div class="grid2">
<section class="card"><h2>Sending numbers</h2>
<div class="table-wrap"><table style="min-width:0"><tbody>${s.numbers.map((n: any) => `<tr><td class="name">+${esc(n.number)}</td><td>${esc(n.name)}</td><td class="num"><form method="post" action="/settings"><input type="hidden" name="action" value="del_number"><input type="hidden" name="number" value="${esc(n.number)}"><button class="btn danger" type="submit">Remove</button></form></td></tr>`).join("")}</tbody></table></div>
<form method="post" action="/settings" class="row" style="align-items:flex-end"><input type="hidden" name="action" value="add_number">
<label style="flex:1 1 150px">Number <input type="text" name="number" placeholder="16612205333" inputmode="numeric"></label>
<label style="flex:1 1 150px">Name <input type="text" name="name" placeholder="Med Opera"></label><button class="btn primary" type="submit">Add</button></form></section>
<section class="card"><h2>Exclude lists</h2><p class="muted" style="margin:0">The first one is left out of every Followup and Followup2.</p>
<div class="table-wrap"><table style="min-width:0"><tbody>${s.exclude_lists.map((x: any) => `<tr><td class="name">${esc(x.name)}</td><td>ID ${x.id}</td><td class="num"><form method="post" action="/settings"><input type="hidden" name="action" value="del_exclude"><input type="hidden" name="list_id" value="${x.id}"><button class="btn danger" type="submit">Remove</button></form></td></tr>`).join("")}</tbody></table></div>
<form method="post" action="/settings" class="row" style="align-items:flex-end"><input type="hidden" name="action" value="add_exclude">
<label style="flex:1 1 130px">List ID <input type="text" name="list_id" placeholder="215042" inputmode="numeric"></label>
<label style="flex:1 1 150px">Name <input type="text" name="name" placeholder="Leads List"></label><button class="btn primary" type="submit">Add</button></form></section>
</div>
<form method="post" action="/settings" class="card"><input type="hidden" name="action" value="defaults"><h2>Defaults</h2>
<div class="grid3"><label>Send time if the sheet has none <input type="time" name="time" value="${esc(s.defaults.time)}"></label></div>
<label class="check"><input type="checkbox" name="times_pm" ${s.defaults.times_pm ? "checked" : ""}> Times in the schedule sheet below 12:00 are PM (9:00 = 9:00 PM PKT)</label>
<div class="row"><button class="btn primary" type="submit">Save defaults</button></div></form>`,
  scripts: `<script>document.querySelectorAll('[data-count]').forEach(function(t){var out=t.closest('form').querySelector('[data-out]');function u(){var m=t.value;out.textContent=m.length+' / 160 characters · '+(/stop/i.test(m)?'STOP text included':'no STOP text');}t.addEventListener('input',u);u();});</script>` });
}

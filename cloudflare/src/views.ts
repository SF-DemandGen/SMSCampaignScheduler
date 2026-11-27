import { esc } from "./util";

const NAV: [string, string, string][] = [
  ["/", "Plan", '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>'],
  ["/sheets", "Sheets", '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>'],
  ["/scheduled", "Scheduled", '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>'],
  ["/duplicates", "Duplicates", '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'],
  ["/history", "History", '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>'],
  ["/settings", "Settings", '<circle cx="12" cy="12" r="3"/><path d="M12 1v4M12 19v4M4.2 4.2l2.8 2.8M17 17l2.8 2.8M1 12h4M19 12h4M4.2 19.8 7 17M17 7l2.8-2.8"/>'],
];

export function page(o: { title: string; path: string; body: string; msg?: string | null; err?: string | null; scripts?: string; bare?: boolean }) {
  const nav = NAV.map(([href, label, icon]) =>
    `<a href="${href}" class="nav ${o.path === href ? "on" : ""}"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>${label}</a>`).join("");
  const flash = (o.msg ? `<div class="alert ok" role="status">${esc(o.msg)}</div>` : "") + (o.err ? `<div class="alert err" role="alert">${esc(o.err)}</div>` : "");
  const shell = o.bare ? `<main class="main" style="max-width:440px;margin:10vh auto">${flash}${o.body}</main>` : `
<div class="shell">
  <nav class="side" aria-label="Main">
    <div class="brand"><div class="brand-tile" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#072929" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></div>
    <div><div class="brand-name">SMS Campaigns</div><div class="brand-sub">TrueDialog</div></div></div>
    ${nav}
    <div class="side-foot">Pushes are only scheduled, never sent now.<br><form method="post" action="/logout"><button class="link-btn" style="color:#b4baba;padding:0" type="submit">Log out</button></form></div>
  </nav>
  <main class="main">${flash}${o.body}</main>
</div>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.title)} · SMS Campaigns</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Inter+Tight:wght@500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/style.css"></head><body>${shell}${o.scripts || ""}</body></html>`;
}

export const pill = (kind: string) => `<span class="pill ${kind === "initial" ? "ok" : "info"}">${esc(kind.charAt(0).toUpperCase() + kind.slice(1))}</span>`;

export function loginPage(err?: string) {
  return page({ title: "Log in", path: "", bare: true, err, body: `
<form method="post" action="/login" class="card">
  <h1 style="font-size:28px">SMS Campaigns</h1>
  <p class="lead" style="margin:0">Enter the team password.</p>
  <label>Password <input type="password" name="password" autocomplete="current-password" required autofocus style="min-height:46px;border:1px solid #d1d5db;border-radius:12px;padding:9px 12px;font:inherit"></label>
  <button class="btn primary" type="submit">Log in</button>
</form>` });
}

export function planPage(d: any) {
  const tabs = d.tabs.map((t: any) => `
    <div class="tabchip ${d.tab === t.tab ? "on" : ""}">
      <a href="/?tab=${encodeURIComponent(d.tab === t.tab ? "" : t.tab)}&from=${d.from}&to=${d.to}" style="color:inherit;text-decoration:none">
        <b>${esc(t.name)}</b><br><span>+${esc(t.number || "?")} · ${esc(t.time || "?")} PKT · ${t.events.length} sends · category ${esc(t.category)}</span></a>
      <details><summary style="cursor:pointer;font-size:12.5px">Rename</summary>
        <form method="post" action="/schedule/rename" class="row" style="gap:6px;margin-top:6px">
          <input type="hidden" name="tab" value="${esc(t.tab)}">
          <input type="text" name="name" value="${esc(t.name)}" aria-label="Number name" style="min-height:36px;width:170px">
          <button class="btn ghost small" type="submit">Save</button></form></details>
    </div>`).join("");
  const todo = d.rows.filter((r: any) => !r.done_push);
  const doneCount = d.rows.length - todo.length;
  const doneNote = doneCount ? `<div class="alert ok">${doneCount} send(s) in these dates are already scheduled — see the <a href="/scheduled"><b>Scheduled</b></a> tab.</div>` : "";
  const rows = todo.map((r: any) => {
    const ready = !r.problems.length && !r.done_push;
    const check = r.done_push ? `<span class="pill info">Already scheduled · push ${r.done_push}</span>`
      : r.problems.length ? r.problems.map((p: string) => `<span class="pill warn" style="margin:0 4px 4px 0">${esc(p)}</span>`).join("")
      : `<span class="pill ok">Ready</span>`;
    return `<tr class="${ready ? "" : "dim"}">
      <td><input type="checkbox" name="key" value="${esc(r.key)}" data-ready="${ready ? 1 : 0}" ${ready ? "checked" : "disabled"} aria-label="Select ${esc(r.campaign_name)}" style="width:18px;height:18px;accent-color:#072929"></td>
      <td style="white-space:nowrap">${r.date}<br><span class="muted">${r.time}</span></td>
      <td>${esc(r.sender)}<br><span class="muted">+${esc(r.number)}</span></td>
      <td>${pill(r.kind)}</td>
      <td>${esc(r.list_name)}${r.count ? `<br><span class="muted">${r.count} contacts</span>` : ""}${r.exclude_name ? `<br><span class="muted">excl. ${esc(r.exclude_name)}</span>` : ""}</td>
      <td class="name">${esc(r.campaign_name)}</td>
      <td style="min-width:200px">${check}${r.notes.map((n: string) => `<span class="muted" style="display:block;font-size:12.5px">${esc(n)}</span>`).join("")}</td></tr>`;
  }).join("");
  const running = d.running.map((j: any) => `<div class="alert warn">A job is running (${j.items.length} campaigns). <a href="/progress/${j.id}"><b>See progress</b></a></div>`).join("");
  const body = `
<header><h1>Plan</h1><p class="lead">Upload the contacts folder and the schedule sheet. Pick the days, check, schedule.</p></header>
${running}
<div class="grid2">
  <section class="card" aria-labelledby="c-h">
    <div class="step-head"><span class="num" aria-hidden="true">1</span><h2 id="c-h">Contacts folder</h2></div>
    <label class="drop" id="dropC"><b>Choose the folder with the CSV files</b>
      <span class="muted">File name = list name, e.g. "Med Mar MP 8.8 1.1 1 (1) 1.csv"</span>
      <span class="muted" id="pickedC"></span>
      <input type="file" id="filesC" webkitdirectory directory multiple class="sr"></label>
    <div class="row" style="justify-content:space-between">
      <a href="/sheets" class="muted"><b>${d.sheetCount}</b> contact sheets saved →</a>
      <button class="btn primary" type="button" id="upC" disabled>Upload folder</button></div>
  </section>
  <section class="card" aria-labelledby="s-h">
    <div class="step-head"><span class="num" aria-hidden="true">2</span><h2 id="s-h">Schedule sheet</h2></div>
    <label class="drop" id="dropS"><b>Choose the SMS campaign schedule</b>
      <span class="muted">.xlsx with one tab per number, or the tab CSVs, e.g. "…(TD Med Opera).csv"</span>
      <span class="muted" id="pickedS"></span>
      <input type="file" id="filesS" multiple accept=".xlsx,.csv" class="sr"></label>
    <div class="row" style="justify-content:space-between">
      <span class="muted">${d.uploaded ? "Loaded " + esc(d.uploaded.slice(0, 16).replace("T", " ")) + " UTC" : "Not loaded yet"}</span>
      <button class="btn primary" type="button" id="upS" disabled>Load schedule</button></div>
  </section>
</div>
${d.tabs.length ? `
<section class="card" aria-labelledby="t-h">
  <div class="row" style="justify-content:space-between"><h2 id="t-h">Sending numbers in the sheet (${d.tabs.length})</h2>
    <form method="post" action="/schedule/clear" onsubmit="return confirm('Remove the loaded schedule from the dashboard?');"><button class="link-btn" type="submit">Remove schedule</button></form></div>
  <div class="row" style="gap:10px;align-items:stretch">${tabs}</div>
  <span class="muted">The name (e.g. "Med Opera") starts each campaign name; its first word ("Med") picks the message templates.</span>
</section>
<section class="card" aria-labelledby="p-h">
  <div class="step-head"><span class="num" aria-hidden="true">3</span><h2 id="p-h">What goes out</h2></div>
  <form method="get" class="row" style="align-items:flex-end">
    <input type="hidden" name="tab" value="${esc(d.tab)}">
    <label>From <input type="date" name="from" value="${d.from}"></label>
    <label>To <input type="date" name="to" value="${d.to}"></label>
    <button class="btn ghost small" type="submit">Show</button>
    ${d.first ? `<a class="link-btn" href="/?tab=${encodeURIComponent(d.tab)}&from=${d.first}&to=${d.last}">Whole sheet (${d.first} → ${d.last})</a>` : ""}
  </form>
  ${doneNote}
  ${todo.length ? `
  <form method="post" action="/plan/review">
    <input type="hidden" name="from" value="${d.from}"><input type="hidden" name="to" value="${d.to}"><input type="hidden" name="tab" value="${esc(d.tab)}">
    <div class="table-wrap"><table>
      <thead><tr><th style="width:40px"><input type="checkbox" id="all" checked aria-label="Select all ready" style="width:18px;height:18px;accent-color:#072929"></th>
      <th>Send (PKT)</th><th>From</th><th>Type</th><th>List</th><th>Campaign</th><th>Check</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
    <div class="actionbar"><span><b id="selCount">0</b> selected · <span class="muted" id="selInfo"></span></span>
      <button class="btn primary" type="submit" id="goPlan">Review &amp; schedule</button></div>
  </form>` : `<div class="empty">${doneCount ? "Nothing left to schedule" : "Nothing in the sheet"} between ${d.from} and ${d.to}.${d.first ? ` The sheet runs ${d.first} → ${d.last}.` : ""}</div>`}
</section>` : `<div class="empty">Load the schedule sheet (step 2) to see what goes out each day.</div>`}`;
  const scripts = `
<script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>
<script>
(function(){
  function hook(inputId,outId,btnId,dropId){var input=document.getElementById(inputId),out=document.getElementById(outId),btn=document.getElementById(btnId),drop=document.getElementById(dropId);
    input.onchange=function(){var fs=files(input);out.textContent=fs.length?fs.length+' file(s): '+fs.slice(0,3).map(function(f){return f.name;}).join(', ')+(fs.length>3?' …':''):'';btn.disabled=!fs.length;};
    ['dragenter','dragover'].forEach(function(t){drop.addEventListener(t,function(e){e.preventDefault();drop.classList.add('over');});});
    ['dragleave','drop'].forEach(function(t){drop.addEventListener(t,function(e){e.preventDefault();drop.classList.remove('over');});});
    drop.addEventListener('drop',function(e){input.files=e.dataTransfer.files;input.onchange();});}
  function files(input){return Array.from(input.files).filter(function(f){return /\\.(csv|xlsx)$/i.test(f.name);});}
  hook('filesC','pickedC','upC','dropC'); hook('filesS','pickedS','upS','dropS');
  document.getElementById('upC').onclick=async function(){var btn=this,fs=files(document.getElementById('filesC')),out=document.getElementById('pickedC'),bad=[];btn.disabled=true;
    for(var i=0;i<fs.length;i++){out.textContent='Uploading '+(i+1)+' / '+fs.length+': '+fs[i].name;var fd=new FormData();fd.append('file',fs[i]);
      var r=await fetch('/api/sheets',{method:'POST',body:fd});if(!r.ok){bad.push(fs[i].name+': '+(await r.text()));}}
    location.href='/?msg='+encodeURIComponent('Uploaded '+(fs.length-bad.length)+' sheet(s)')+(bad.length?'&err='+encodeURIComponent(bad.join(' | ')):'');};
  document.getElementById('upS').onclick=async function(){var fs=files(document.getElementById('filesS')),tabs=[];this.disabled=true;
    for(var i=0;i<fs.length;i++){var f=fs[i],buf=await f.arrayBuffer(),wb=XLSX.read(buf,{type:'array',cellDates:true});
      wb.SheetNames.forEach(function(n){var rows=XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:false,dateNF:'m/d/yyyy',defval:''});
        tabs.push({filename:f.name,sheet:n,isCsv:/\\.csv$/i.test(f.name),rows:rows});});}
    var r=await fetch('/api/schedule',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tabs:tabs})});
    var t=await r.text();location.href='/?'+(r.ok?'msg=':'err=')+encodeURIComponent(t);};
  var boxes=Array.from(document.querySelectorAll('input[name=key]'));
  function upd(){var c=document.getElementById('selCount');if(!c)return;var sel=boxes.filter(function(b){return b.checked;});c.textContent=sel.length;
    var ini=sel.filter(function(b){return b.value.indexOf('|initial|')>0;}).length;document.getElementById('selInfo').textContent=ini+' Initial, '+(sel.length-ini)+' Followup';document.getElementById('goPlan').disabled=!sel.length;}
  boxes.forEach(function(b){b.addEventListener('change',upd);});
  var all=document.getElementById('all');if(all){all.onchange=function(){boxes.forEach(function(b){if(b.dataset.ready==='1'){b.checked=all.checked;}});upd();};}
  upd();
})();
</script>`;
  return page({ title: "Plan", path: "/", body, msg: d.msg, err: d.err, scripts });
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

export function reviewPage(job: any, problems: string[], settings: any) {
  const ini = job.items.filter((i: any) => i.kind === "initial");
  const total = ini.reduce((a: number, i: any) => a + (i.count || 0), 0);
  const exName = (ids: number[]) => ids?.length ? ids.map((id) => settings.exclude_lists.find((x: any) => x.id === id)?.name || id).join(", ") : "—";
  const rows = job.items.map((it: any) => `
    <tr><td style="white-space:nowrap">${it.date}<br><span class="muted">${it.time} PKT</span></td>
    <td>${esc(it.sender)}<br><span class="muted">${esc(it.channel)}</span></td><td>${pill(it.kind)}</td>
    <td class="name">${esc(it.campaign_name)}</td>
    <td>${esc(it.list_name)}<br><span class="muted">${it.kind === "initial" ? "new list from CSV" : "existing list"}</span></td>
    <td class="num">${it.count || ""}</td><td>${esc(exName(it.exclude))}</td></tr>
    <tr><td></td><td colspan="6" class="muted" style="padding-top:0">"${esc(it.message)}"</td></tr>`).join("");
  const blocking = problems.filter((p) => p !== "Tick the box and type YES to schedule.");
  return page({ title: "Review", path: "", body: `
<header><h1>Check before you schedule</h1><p class="lead">${job.items.length} campaign(s). Nothing is created in TrueDialog until you confirm below.</p></header>
${problems.map((p) => `<div class="alert err">${esc(p)}</div>`).join("")}
<div class="grid4">
  <div class="stat-card"><span class="muted">Campaigns</span><b>${job.items.length}</b><span class="muted">${ini.length} Initial · ${job.items.length - ini.length} Followup</span></div>
  <div class="stat-card"><span class="muted">New contacts to import</span><b>${total.toLocaleString()}</b></div>
  <div class="stat-card"><span class="muted">First send</span><b style="font-size:22px">${job.items.map((i: any) => i.date).sort()[0] || "—"}</b></div>
  <div class="stat-card"><span class="muted">From</span><b style="font-size:20px">${esc(job.sender || "—")}</b></div>
</div>
<section class="card"><h2>What will be created in TrueDialog</h2>
<div class="table-wrap"><table><thead><tr><th>Send</th><th>From</th><th>Type</th><th>Campaign</th><th>List</th><th class="num">Contacts</th><th>Exclude</th></tr></thead><tbody>${rows}</tbody></table></div></section>
${!blocking.length ? `
<form method="post" action="/run/${job.id}" class="card dark" onsubmit="var b=this.querySelector('button[type=submit]');if(b.dataset.sent){return false;}b.dataset.sent=1;b.textContent='Starting…';"><h2 style="color:#f4f2f0">Confirm</h2>
  <label class="check"><input type="checkbox" name="confirm"> I checked the numbers, dates, lists and messages.</label>
  <div class="row"><label class="inline">Type YES <input type="text" name="yes" autocomplete="off" placeholder="YES" style="width:120px"></label>
  <button class="btn primary" type="submit">Schedule ${job.items.length} campaign(s)</button><a class="btn ghost" href="javascript:history.back()">Back</a></div>
  <span class="k">Pushes are scheduled only (never sent now) and can be cancelled on the Scheduled page.</span></form>`
  : `<div class="row"><a class="btn ghost" href="javascript:history.back()">Go back and fix</a></div>`}` });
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
  document.getElementById('rows').innerHTML=j.items.map(function(i){var k=i.kind;return '<tr><td><span class="pill '+(k==='initial'?'ok':'info')+'">'+esc(k.charAt(0).toUpperCase()+k.slice(1))+'</span></td><td class="name">'+esc(i.campaign_name)+'</td><td>'+esc(i.list_name)+'</td><td><span class="pill '+(cls[i.status]||'')+'">'+esc(i.step)+'</span></td><td>'+esc(i.push_id||'')+'</td></tr>';}).join('');
  document.getElementById('errs').innerHTML=j.items.filter(function(i){return i.error;}).map(function(i){return '<div class="alert warn"><b>'+esc(i.campaign_name)+':</b> '+esc(i.error)+'</div>';}).join('');
  document.getElementById('retryForm').hidden=!(err&&j.status!=='running');if(j.status==='running')setTimeout(poll,3000);
}).catch(function(){setTimeout(poll,5000);});}poll();})();
</script>` });
}

export function scheduledPage(pushes: any[], msg?: string | null, err?: string | null) {
  const nCancelled = pushes.filter((p) => p.cancelled).length;
  const rows = pushes.map((p) => `<tr ${p.cancelled ? 'class="dim cancelled-row" hidden' : ""}>
    <td>${p.date} ${p.time}<br><span class="muted">${esc(p.tz)}</span></td>
    <td class="name">${esc(p.campaign_name)}<br><span class="muted">push ${p.push_id} · from ${esc(p.channel)}</span></td>
    <td>${pill(p.kind)}</td><td>${esc(p.list_name)}</td><td>${p.exclude?.length ? "Leads List" : "—"}</td>
    <td><span class="pill" data-push="${p.push_id}">${p.cancelled ? "Cancelled" : "checking…"}</span></td>
    <td>${p.cancelled ? "" : `<form method="post" action="/cancel/${p.push_id}" onsubmit="var v=prompt('This stops push ${p.push_id} (${esc(p.campaign_name)}) in TrueDialog.\\nType CANCEL to confirm:');if(v!=='CANCEL'){return false;}this.yes.value=v;"><input type="hidden" name="yes" value=""><button class="btn danger" type="submit">Cancel push</button></form>`}</td></tr>`).join("");
  return page({ title: "Scheduled", path: "/scheduled", msg, err, body: `
<header class="row" style="justify-content:space-between;align-items:flex-end"><div><h1>Scheduled pushes</h1><p class="lead">Pushes made from this dashboard, checked live against TrueDialog. Cancel any push before its send time.</p></div>
${nCancelled ? `<button class="link-btn" type="button" id="toggleC">Show cancelled (${nCancelled})</button>` : ""}</header>
<section class="card">${pushes.length ? `<div class="table-wrap"><table><thead><tr><th>Send</th><th>Campaign</th><th>Type</th><th>List</th><th>Exclude</th><th>TrueDialog status</th><th><span class="sr">Action</span></th></tr></thead><tbody>${rows}</tbody></table></div>
<span class="muted" id="activeCount">${pushes.length - nCancelled} active push(es)</span>` : `<div class="empty">Nothing scheduled yet.</div>`}</section>`,
  scripts: `<script>
(function(){
  var t=document.getElementById('toggleC'), shown=false;
  if(t){t.onclick=function(){shown=!shown;document.querySelectorAll('.cancelled-row').forEach(function(r){r.hidden=!shown;});t.textContent=(shown?'Hide':'Show')+' cancelled (${nCancelled})';};}
  var els=Array.from(document.querySelectorAll('[data-push]')).filter(function(el){return el.textContent.trim()!=='Cancelled';}), changed=false, left=els.length;
  els.forEach(function(el){
    fetch('/api/push/'+el.dataset.push).then(function(r){return r.json();}).then(function(s){
      if(s.moved_to||s.cancelled){changed=true;}
      el.textContent=s.status==='Active'?'Scheduled · '+s.when:(s.cancelled?'Cancelled in TrueDialog':(s.status||'unknown'));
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

export function historyPage(jobs: any[], stats: any) {
  const blocks = jobs.map((j) => `
<section class="card"><div class="row" style="justify-content:space-between"><h2>${esc(j.created.slice(0, 16).replace("T", " "))} UTC · ${j.items.length} campaign(s)</h2>
<span class="pill ${j.status === "done" ? "ok" : j.status === "error" ? "warn" : "info"}">${esc(j.status)}</span></div>
<span class="muted"><a href="/progress/${j.id}">details</a></span>
<div class="table-wrap"><table><thead><tr><th>Send</th><th>Type</th><th>Campaign</th><th>List</th><th class="num">Contacts</th><th>Push ID</th><th>Status</th></tr></thead><tbody>
${j.items.map((it: any) => `<tr><td>${it.date}</td><td>${pill(it.kind)}</td><td class="name">${esc(it.campaign_name)}</td><td>${esc(it.list_name)}</td><td class="num">${it.count || ""}</td><td>${it.push_id || ""}</td><td>${it.cancelled ? "Cancelled" : esc(it.step)}</td></tr>`).join("")}
</tbody></table></div></section>`).join("");
  return page({ title: "History", path: "/history", body: `
<header class="row" style="justify-content:space-between;align-items:flex-end"><div><h1>History</h1><p class="lead">Everything scheduled from this dashboard.</p></div>
<a class="btn ghost" href="/history.csv">Download Excel (CSV)</a></header>
<div class="grid4">
  <div class="stat-card"><span class="muted">Pushes scheduled</span><b>${stats.pushes}</b></div>
  <div class="stat-card"><span class="muted">Contacts (Initial)</span><b>${stats.contacts.toLocaleString()}</b></div>
  <div class="stat-card"><span class="muted">Sheets used</span><b>${stats.sheets}</b></div>
  <div class="stat-card"><span class="muted">Cancelled</span><b>${stats.cancelled}</b></div>
</div>${blocks || `<div class="empty">Nothing yet.</div>`}` });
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

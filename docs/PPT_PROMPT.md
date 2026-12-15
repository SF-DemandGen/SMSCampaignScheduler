Create a professional PowerPoint presentation (about 14 slides, 16:9) about an internal automation project I built at Software Finder. The audience is my manager and leadership: non-technical, but they want to see the business value, how it works, and that it is safe. Use clear headlines, short bullets, simple diagrams, and speaker notes on every slide.

Branding: Software Finder colours — Black Green #072929 (dark backgrounds, headings), Key Lime #b1fa63 (accents, highlights), off-white #f4f2f0 backgrounds. Fonts: Inter Tight for headings, Inter for body. Clean, premium, minimal look.

=== PROJECT: SMS Campaign Automation (TrueDialog) ===

1. THE PROBLEM (before)
- Our SMS team sends daily SMS campaigns through TrueDialog (a business SMS platform).
- Every day there are ~15–21 sending numbers, each with its own contact list of ~2,500 contacts, plus Followup and Followup 2 campaigns on later days.
- All of it was done by hand in the TrueDialog website: upload each CSV, create a list, create a two-way campaign, write the message, choose the number, exclude the Leads list, set the date and time, schedule.
- That is hundreds of clicks per day, takes hours, and small mistakes (wrong list, wrong time, wrong campaign type, duplicates) are easy to make.

2. THE SOLUTION (after)
- A web dashboard, live at https://sf-sms-automation.com, password-protected.
- The user does only 3 things: upload the day's DB folder (CSV contact files), upload the campaign schedule sheet (Excel, one tab per sending number), then review and confirm.
- The system does everything else automatically in TrueDialog: imports the contacts, creates the lists, creates every campaign as a proper two-way campaign, and schedules each send at the right time.
- It only SCHEDULES. It never sends anything immediately.

3. HOW IT WORKS: STEP BY STEP (draw this as a flow diagram)
Upload DB folder + schedule sheet → dashboard reads the sheet → review screen (times, numbers, lists, messages, checks) → user ticks the box + types YES → background job starts → for each campaign:
  a) Initial: the contact file is cleaned and shared with TrueDialog through a secure 15-minute download link → TrueDialog imports it → a list is created with the original DB file name
  b) a two-way campaign is created, built exactly like one made by hand in TrueDialog (so replies open a chat and count as responses)
  c) the send is scheduled at the sheet's Pakistan time on the right date
  d) the temporary contact file is deleted
- Followups reuse the Initial's list (no upload needed) and automatically exclude the Leads List. Followup 2 has its own message.
- Campaign names are automatic: "Auto HR Mars Initial 02-12-26" (sender name + type + date).

4. READING THE SCHEDULE SHEET (rules the system understands)
- One tab per sending number (e.g. "TD HR Mars"). Row 1 = number + send time, row 2 = list (DB file) names, row 3 = batch numbers (optional), then one row per date marked INITIAL / Follow up / Follow up2.
- Times are Pakistan time; "12:00 AM" is understood as midnight after that day.
- It warns if a file is missing, a time has already passed, a message template is missing, two campaigns would get the same name, or the wrong sheet was uploaded.

5. DASHBOARD FEATURES (make this a screenshot-style slide; I will add real screenshots)
- Home: Initial | Followup switch, KPI tiles (next send, scheduled pushes, contacts queued, sending numbers), upload steps, review table grouped by day.
- Live progress page: each campaign moves Waiting → Importing → Creating campaign → Scheduled.
- Scheduled: upcoming sends only, grouped by the day they were scheduled.
- History: every campaign ever made, with export to CSV; cancelled/test items hidden behind a toggle.
- Duplicates: finds accidental duplicate schedules and cancels them with one click.
- Settings: sending numbers, message templates per category (e.g. HR Payroll Initial / Followup / Followup 2), excluded lists.
- Software Finder branding throughout.

6. SAFETY BUILT IN
- Never sends now: every send is scheduled only.
- Confirmation required: tick box + type "YES" before anything is created.
- Only one run per job at a time; buttons lock after one click (prevents double-clicks creating duplicates).
- Every step saves its progress, so if something is interrupted it resumes without creating duplicates.
- Duplicate detector page + one-click cancel.
- Bad data is handled: if a few rows in a contact file are invalid (e.g. 2,498 of 2,500 imported), the bad rows are left out and the campaign continues; if more than 5% are bad, it stops and asks for a check.
- Login with password; contact-file links are signed and expire after 15 minutes.

7. TECHNOLOGY (keep this simple, with a small architecture diagram)
- TrueDialog REST API (official API, with our account's API key).
- Cloudflare Workers: the dashboard and API logic (TypeScript).
- Cloudflare D1: small database for settings, schedules, job progress and temporary contact files.
- Cloudflare Workflows: reliable background jobs that run even if the browser is closed.
- A Python version of the same engine for running from the terminal when needed.
- Hosting cost: $0 (Cloudflare free plan). Only cost: the domain.

8. CHALLENGES WE SOLVED (good "lessons learned" slide)
- Campaigns were appearing as "Survey" instead of "Two-way": found the hidden setting that must be set when the campaign is created, and rebuilt campaigns to match a manual two-way campaign exactly.
- Duplicate campaigns from double-clicked retries: added one-run-per-job locking, resumable steps and the Duplicates page.
- TrueDialog showed random link text as the file name: changed the download link so TrueDialog shows the original DB file name.
- The office network blocked file-sharing tunnels: the dashboard now serves the files itself through secure signed links.
- TrueDialog sometimes reports an error but actually saved the item: the system double-checks and continues instead of failing.
- Imports with 1–3 bad rows stopped the whole run: they now continue with the good contacts.
- Cloudflare free-plan limits stopped big batches: each campaign now runs as small chained background jobs, tested with 20 campaigns in one go.
- Schedule tabs without batch numbers were skipped: the sheet reader now handles them.

9. RESULTS / IMPACT
- Example run: 20 sending numbers × ~2,500 contacts = ~50,000 contacts imported and 20 two-way campaigns scheduled from one upload, hands-off, in about 35–40 minutes (about 2 minutes per Initial, under 1 minute per Followup).
- Hours of manual clicking reduced to about 2 minutes of user work.
- Consistent naming, correct campaign type every time, fewer human errors.
- Anyone on the team can use it from any laptop through the website.

10. OWN DOMAIN: HOW IT WAS SET UP
- Bought sf-sms-automation.com from Hostinger.
- Added the domain to Cloudflare (free plan).
- Changed the domain's nameservers at Hostinger to Cloudflare's nameservers.
- Removed Hostinger's default parking records.
- Connected the domain (and www) directly to the dashboard as a custom domain; Cloudflare issues the SSL certificate (https) automatically.
- The dashboard is now at https://sf-sms-automation.com.

11. NEXT STEPS (ideas)
- Add more categories (e.g. Med) with their own templates.
- Individual user logins and an activity log.
- Reply and response analytics on the dashboard.
- Daily reminders and alerts when a run finishes or needs attention.
- Regular rotation of API keys.

=== SLIDE PLAN ===
1. Title: "SMS Campaign Automation: TrueDialog, automated" (subtitle: Software Finder · SMS Team)
2. The problem (before)
3. The solution (after), with before vs after comparison
4. How it works: flow diagram
5. Initial vs Followup logic
6. Reading the schedule sheet
7. Dashboard tour (placeholders for 3–4 screenshots: Home, Review, Progress, History)
8. Safety built in
9. Technology & architecture diagram
10. Challenges solved
11. Results & impact (big numbers: 20 campaigns, ~50,000 contacts, ~40 min, $0 hosting)
12. Own domain setup (4-step visual)
13. Next steps
14. Thank you / Q&A, with the link https://sf-sms-automation.com

Keep text short on slides (max ~5 bullets each) and put the details in speaker notes. Do not invent numbers beyond what is given here.

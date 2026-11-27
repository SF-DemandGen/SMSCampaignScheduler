import { WorkflowEntrypoint, WorkflowEvent, WorkflowStep } from "cloudflare:workers";
import { TD } from "./td";
import { Env, getJob, saveJob, listJobs, knownLists, listSheets, saveSheet, deleteFile } from "./store";
import { hmac } from "./util";

/** Signed link the Worker itself serves (see /f/ route); TrueDialog downloads the CSV from it.
 *  The link ends in the DB file's own name, so TrueDialog's Import Contacts page shows that name. */
export async function signedFileUrl(env: Env, origin: string, fileId: string, fileName: string, ttlSec = 15 * 60) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const sig = await hmac(env.SIGNING_SECRET, `${fileId}|${exp}`);
  const name = fileName.replace(/[\\/?#]/g, "_");
  return `${origin}/f/${encodeURIComponent(fileId)}/${encodeURIComponent(name)}.csv?e=${exp}&s=${sig}`;
}

type Params = { jobId: string; start: number };
const CHUNK = 15;          // items per workflow instance (keeps each instance well under the free-plan step limit)
const MAX_POLLS = 40;      // x 15 s = 10 minutes per import

/** Runs one scheduling job in small durable steps that fit the Workers free plan
 *  (10 ms CPU and < 50 subrequests per step). Items run in date order; after CHUNK items the
 *  workflow starts a fresh instance for the rest. A failing item is marked "error" and the rest continue. */
export class ScheduleWorkflow extends WorkflowEntrypoint<Env, Params> {
  async run(event: WorkflowEvent<Params>, step: WorkflowStep) {
    const { jobId, start = 0 } = event.payload;
    const total = await step.do("count", async () => ((await getJob(this.env, jobId))?.items.length ?? 0));
    const end = Math.min(total, start + CHUNK);

    for (let i = start; i < end; i++) {
      const p = `i${i}`;
      const first = await step.do(`${p}-start`, () => this.guard(jobId, i, () => this.begin(jobId, i)));
      if (first.skip || first.failed) continue;

      if (first.importId) {                         // Initial: wait for TrueDialog to finish the import
        let run: any = null;
        for (let n = 0; n < MAX_POLLS && !run; n++) {
          await step.sleep(`${p}-wait-${n}`, "15 seconds");
          run = await step.do(`${p}-poll-${n}`, () => new TD(this.env).importStatus(first.importId));
        }
        const listed = await step.do(`${p}-list`, () => this.guard(jobId, i, () => this.afterImport(jobId, i, first.importId, run)));
        if (listed.failed) continue;
      }
      const camp = await step.do(`${p}-campaign`, () => this.guard(jobId, i, () => this.campaign(jobId, i)));
      if (camp.failed) continue;
      await step.do(`${p}-push`, () => this.guard(jobId, i, () => this.push(jobId, i)));
    }

    if (end < total) {
      await step.do("next-chunk", async () => {
        await this.env.RUNNER.create({ id: `${jobId}-c${end}-${Date.now()}`, params: { jobId, start: end } });
        return end;
      });
    } else {
      await step.do("finish", async () => {
        const job = await getJob(this.env, jobId);
        job.status = job.items.some((x: any) => x.status === "error") ? "error" : "done";
        await saveJob(this.env, job);
        return job.status;
      });
    }
  }

  async update(jobId: string, i: number, patch: Record<string, unknown>) {
    const job = await getJob(this.env, jobId);
    Object.assign(job.items[i], patch);
    await saveJob(this.env, job);
    return job;
  }

  /** Never throw out of a step: record the error on the item instead. */
  async guard(jobId: string, i: number, fn: () => Promise<any>): Promise<any> {
    try { return (await fn()) ?? {}; }
    catch (e: any) {
      await this.update(jobId, i, { status: "error", step: "Stopped", error: String(e?.message || e).slice(0, 500) });
      return { failed: true };
    }
  }

  /** Followup: find its list. Initial: start the import. */
  async begin(jobId: string, i: number) {
    const env = this.env;
    const job = await getJob(env, jobId);
    const it = job.items[i];
    if (it.status === "done") return { skip: true };
    const td = new TD(env);
    if (it.list_id) return {};
    if (it.kind !== "initial") {
      await this.update(jobId, i, { status: "running", step: "Finding list…" });
      const same = job.items.find((x: any) => x.kind === "initial" && x.list_name === it.list_name && x.list_id);
      let lid = same?.list_id ?? knownLists(await listJobs(env)).find((l) => l.list_name === it.list_name)?.list_id;
      if (!lid) lid = await td.findList(it.list_name);
      if (!lid) throw new Error(`no TrueDialog list named '${it.list_name}' yet - its Initial must run first`);
      await this.update(jobId, i, { list_id: lid });
      return {};
    }
    if (it.import_id) return { importId: it.import_id };          // a retry: keep waiting on the same import
    if (it.import_started) throw new Error("an earlier attempt may have started this import - check TrueDialog Import Contacts before retrying");
    const sheet = (await listSheets(env)).find((s) => s.id === it.sheet_id);
    if (!sheet) throw new Error(`contact sheet '${it.list_name}' is no longer uploaded`);
    const url = await signedFileUrl(env, job.origin, sheet.file_id, sheet.name);
    await this.update(jobId, i, { import_started: true });
    const aid = await td.startImport(url, it.list_name);
    await this.update(jobId, i, { status: "running", step: "Importing contacts…", import_id: aid });
    return { importId: aid };
  }

  async afterImport(jobId: string, i: number, aid: number, run: any) {
    if (!run) throw new Error(`import ${aid} did not finish in 10 minutes`);
    if (run.status !== "Completed" || run.erroredItems) {
      throw new Error(`import ${aid} not clean: ${run.status}, ${run.processedItems}/${run.totalItems} ok, ${run.erroredItems} errors`);
    }
    const job = await getJob(this.env, jobId);
    const it = job.items[i];
    const lid = await new TD(this.env).findList(it.list_name);
    if (!lid) throw new Error(`list '${it.list_name}' not found after import`);
    await this.update(jobId, i, { list_id: lid, imported: run.processedItems });
    const sheet = (await listSheets(this.env)).find((s) => s.id === it.sheet_id);
    if (sheet) {
      sheet.used = { job: jobId, list_id: lid, date: it.date };
      await saveSheet(this.env, sheet);
      await deleteFile(this.env, sheet.file_id);     // contacts are in TrueDialog now; free the space
    }
    return { listId: lid };
  }

  async campaign(jobId: string, i: number) {
    const it = (await getJob(this.env, jobId)).items[i];
    if (it.campaign_id) return {};
    await this.update(jobId, i, { status: "running", step: "Creating campaign…" });
    const [cid, qid] = await new TD(this.env).createCampaign(it.campaign_name, it.message,
      { dialogId: it.dialog_id, questionId: it.question_id },
      async (ids) => { await this.update(jobId, i, { ...(ids.dialogId ? { dialog_id: ids.dialogId } : {}), ...(ids.questionId ? { question_id: ids.questionId } : {}) }); });
    await this.update(jobId, i, { campaign_id: cid, question_id: qid });
    return {};
  }

  async push(jobId: string, i: number) {
    const it = (await getJob(this.env, jobId)).items[i];
    if (it.push_id) return {};
    const td = new TD(this.env);
    if (it.push_started) {                         // an earlier attempt may already have made the push
      const existing = await td.findActivePush(it.campaign_id);
      if (existing) { await this.update(jobId, i, { push_id: existing, status: "done", step: "Scheduled", error: null }); return {}; }
      throw new Error("an earlier attempt may have scheduled this push - run Duplicates check before retrying");
    }
    await this.update(jobId, i, { status: "running", step: "Scheduling…", push_started: true });
    const pid = await td.schedulePush({
      channel: it.channel, campaignId: it.campaign_id, listId: it.list_id, exclude: it.exclude || [],
      date: it.date, time: it.time, tz: it.tz || "Asia/Karachi",
    });
    await this.update(jobId, i, { push_id: pid, status: "done", step: "Scheduled", error: null });
    return {};
  }
}

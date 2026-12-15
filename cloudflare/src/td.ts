// TrueDialog API calls. Same requests the local (Python) version makes and that were tested live.
export const SUBSCRIPTION_ID = 26635; // Software_Finder
const DIALOG_TYPE = 2; // "Two way" in the UI
const QUESTION_TYPE = 3;
const FIELD_MAP: [string, string][] = [["First Name", "FirstName"], ["Last Name", "LastName"], ["Phone", "PhoneNumber"]];
const BASE = "https://api.truedialog.com/api/v2.1";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Bad rows TrueDialog may reject (bad phone, duplicate, opted out...) while the rest still go into the list. */
export const MAX_ERROR_SHARE = 0.05;

/** An import is usable when it completed and only a few rows were rejected: TrueDialog has already left those
 *  rows out of the list, so the campaign goes to the good contacts. Returns how many were skipped. */
export function checkImport(aid: number, run: any): { ok: number; skipped: number } {
  const ok = Number(run.processedItems || 0), skipped = Number(run.erroredItems || 0), total = Number(run.totalItems || ok + skipped);
  if (run.status !== "Completed") throw new Error(`import ${aid} ${run.status}: ${ok}/${total} ok, ${skipped} errors`);
  if (!ok) throw new Error(`import ${aid}: no contacts imported (${skipped} errors) - check the CSV`);
  if (total && skipped / total > MAX_ERROR_SHARE) {
    throw new Error(`import ${aid}: too many bad rows (${skipped} of ${total}, over ${MAX_ERROR_SHARE * 100}%) - check the CSV`);
  }
  return { ok, skipped };
}

export class TD {
  acc: string;
  auth: string;
  constructor(env: { TD_API_KEY: string; TD_API_SECRET: string; TD_ACCOUNT_ID: string }) {
    this.acc = env.TD_ACCOUNT_ID;
    this.auth = "Basic " + btoa(`${env.TD_API_KEY}:${env.TD_API_SECRET}`);
  }

  async call(method: string, path: string, body?: unknown): Promise<any> {
    const res = await fetch(`${BASE}/account/${this.acc}${path}`, {
      method,
      headers: { Authorization: this.auth, Accept: "application/json", "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 600)}`);
    return text ? JSON.parse(text) : null;
  }
  get(p: string) { return this.call("GET", p); }
  post(p: string, b: unknown) { return this.call("POST", p, b); }

  /** Start an import from a URL (free-plan friendly: the waiting happens in separate workflow steps). */
  async startImport(url: string, listName: string): Promise<number> {
    const action = await this.post("/action-importContacts", {
      url, targetAccountId: Number(this.acc), execute: true,
      subscriptions: [{ subscriptionId: SUBSCRIPTION_ID, smsEnabled: true, mmsEnabled: false, emailEnabled: true, voiceEnabled: false }],
      map: [...FIELD_MAP.map(([name, mapTo]) => ({ name, mapTo, ignore: false, createNew: false })),
            { name: "NPI", mapTo: null, ignore: true, createNew: false }],
      createList: true, createdOnly: false, listName, overrideSubscription: false,
    });
    return action.id;
  }

  /** The import's last run, or null while it is still going. */
  async importStatus(aid: number): Promise<any | null> {
    const runs = (await this.get(`/action/${aid}/execute`)) || [];
    const last = runs[runs.length - 1];
    return last && ["Completed", "Failed", "Aborted"].includes(last.status) ? last : null;
  }

  /** Start an import from a URL, wait for it, return [importActionId, listId]. (Used outside workflows.) */
  async importContacts(url: string, listName: string): Promise<[number, number]> {
    const action = await this.post("/action-importContacts", {
      url, targetAccountId: Number(this.acc), execute: true,
      subscriptions: [{ subscriptionId: SUBSCRIPTION_ID, smsEnabled: true, mmsEnabled: false, emailEnabled: true, voiceEnabled: false }],
      map: [...FIELD_MAP.map(([name, mapTo]) => ({ name, mapTo, ignore: false, createNew: false })),
            { name: "NPI", mapTo: null, ignore: true, createNew: false }],
      createList: true, createdOnly: false, listName, overrideSubscription: false,
    });
    const aid = action.id;
    let run: any = null;
    for (let i = 0; i < 60 && !run; i++) {
      await sleep(10_000);
      const runs = (await this.get(`/action/${aid}/execute`)) || [];
      const last = runs[runs.length - 1];
      if (last && ["Completed", "Failed", "Aborted"].includes(last.status)) run = last;
    }
    if (!run) throw new Error(`import ${aid} did not finish in 10 minutes`);
    checkImport(aid, run);
    const lid = await this.findList(listName);
    if (!lid) throw new Error(`list '${listName}' not found after import`);
    return [aid, lid];
  }

  /** Newest list with this exact name. The account has thousands of lists, so instead of parsing the
   *  whole JSON (too much CPU for the free plan) it searches the raw text for the name. */
  async findList(name: string): Promise<number | null> {
    const res = await fetch(`${BASE}/account/${this.acc}/contactlist`, { headers: { Authorization: this.auth, Accept: "application/json" } });
    if (!res.ok) throw new Error(`GET /contactlist -> ${res.status}`);
    const t = await res.text();
    const needle = `"name":${JSON.stringify(name)}`;
    let best: number | null = null;
    for (let pos = t.indexOf(needle); pos !== -1; pos = t.indexOf(needle, pos + 1)) {
      const start = t.lastIndexOf('{"id":', pos);
      const m = start === -1 ? null : t.slice(start, pos).match(/^\{"id":(\d+)/);
      if (m && (!best || Number(m[1]) > best)) best = Number(m[1]);
    }
    return best;
  }

  /** Two-way campaign built like the UI does: dialog (type 2) -> first question (type 3) with the message.
   *  Resumable: pass the ids already made by an earlier attempt, and `save` is called right after each piece
   *  is created, so a retry finishes the same campaign instead of making a duplicate. */
  async createCampaign(name: string, message: string, have: { dialogId?: number; questionId?: number } = {},
                       save: (ids: { dialogId?: number; questionId?: number }) => Promise<void> = async () => {}): Promise<[number, number]> {
    const dialog = have.dialogId ? { id: have.dialogId }
      // campaignSubtypeId 1 = "Two way" in the TrueDialog UI (0 = "Survey"); it can only be set when creating
      : await this.post("/campaign", { subscriptionId: SUBSCRIPTION_ID, name, campaignTypeId: DIALOG_TYPE, campaignSubtypeId: 1 });
    if (!have.dialogId) await save({ dialogId: dialog.id });
    // the UI makes the gateway before the question, and keeps the question hidden (both part of a "Two-Way" campaign)
    if (!have.questionId) await this.ensureGateway(dialog.id);
    const question = have.questionId ? { id: have.questionId } : await this.post("/campaign", {
      subscriptionId: SUBSCRIPTION_ID, name: "New Question", campaignTypeId: QUESTION_TYPE, hidden: true,
      content: { name: "New Question", description: "", templates: [{ languageId: 0, channelTypeId: 0, encodingTypeId: 0, template: message }] },
    });
    if (!have.questionId) await save({ questionId: question.id });
    for (let attempt = 1; attempt <= 3; attempt++) {
      await sleep(3000 * attempt);
      try {
        await this.post(`/campaign/${question.id}/question`, { dialogId: dialog.id, questionTypeId: QUESTION_TYPE, label: "New Question", description: "New Question" });
        break;
      } catch (e: any) {
        const m = String(e.message || e);
        if (m.includes("already has a question")) break; // an earlier 500 had actually saved it
        if (!m.includes("-> 500") || attempt === 3) throw e;
      }
    }
    const d0 = (await this.get(`/campaign/${dialog.id}/dialog`)) || {};
    if (d0.firstQuestionId !== question.id) {
      try { await this.post(`/campaign/${dialog.id}/dialog`, { firstQuestionId: question.id }); }
      catch (e: any) {   // TrueDialog sometimes answers 500 although it saved the link: check before giving up
        await sleep(4000);
        const d1 = (await this.get(`/campaign/${dialog.id}/dialog`)) || {};
        if (d1.firstQuestionId !== question.id) throw e;
      }
    }
    const q = await this.get(`/campaign/${question.id}`);
    const tmpl = q.contentId ? await this.get(`/content/${q.contentId}/template`) : [];
    const d = await this.get(`/campaign/${dialog.id}/dialog`);
    if (!(d && d.firstQuestionId === question.id && tmpl?.[0]?.template === message)) {
      throw new Error("campaign did not verify - stopped before scheduling");
    }
    await this.ensureReplyHandling(dialog.id, question.id);
    return [dialog.id, question.id];
  }

  /** What the TrueDialog UI adds to every two-way campaign so replies count as responses and open a chat:
   *  a hidden gateway campaign and an answer on the question that points to it with startChat=true.
   *  Safe to call again: does nothing if the question already has a chat-starting answer. */
  /** The hidden gateway campaign the UI creates for each two-way campaign (found again by name on retries). */
  gateways = new Map<number, number>();
  async ensureGateway(dialogId: number): Promise<number> {
    if (this.gateways.has(dialogId)) return this.gateways.get(dialogId)!;
    const rnd = Math.floor(Math.random() * 2_000_000_000);
    const gw = await this.post("/campaign", {
      subscriptionId: SUBSCRIPTION_ID, name: `UI_A-${this.acc}_SRVY-${dialogId}_CMP--${rnd}`, campaignTypeId: 0, hidden: true,
    });
    this.gateways.set(dialogId, gw.id);
    return gw.id;
  }

  async ensureReplyHandling(dialogId: number, questionId: number): Promise<number> {
    const answers: any[] = (await this.get(`/campaign/${questionId}/question/answer`)) || [];
    const ok = answers.find((a) => a.startChat);
    if (ok) return ok.nextCampaignId;
    const gw = { id: await this.ensureGateway(dialogId) };
    await this.post(`/campaign/${questionId}/question/answer`, {
      nextCampaignId: gw.id, validator: "", orderingId: 0, value: null, label: "New Answer", description: "New Answer",
      startChat: true, targetAccounts: String(this.acc), overrideAccountId: false, reassignAccountId: false,
    });
    const after: any[] = (await this.get(`/campaign/${questionId}/question/answer`)) || [];
    if (!after.some((a) => a.startChat && a.nextCampaignId === gw.id)) throw new Error("reply handling (answer) did not save");
    return gw.id;
  }

  /** An Active push for this campaign among the account's recent pushes (to avoid making a second one). */
  async findActivePush(campaignId: number): Promise<number | null> {
    const pushes: any[] = (await this.get("/action-pushCampaign")) || [];
    const p = pushes.find((x) => x.campaignId === campaignId && x.status === "Active");
    return p ? p.id : null;
  }

  /** Scheduled push, never sent now (execute=false). */
  async schedulePush(o: { channel: string; campaignId: number; listId: number; exclude: number[]; date: string; time: string; tz: string }) {
    const push = await this.post("/action-pushCampaign", {
      channels: [o.channel], campaignId: o.campaignId, contactListIds: [o.listId], excludeListIds: o.exclude,
      roundRobinById: false, globalRoundRobin: false, ignoreSingleUse: false, forceOptIn: false,
      schedules: [{ scheduleTypeId: 2, runAt: `${o.time}:00`, startFrom: `${o.date}T00:00:00`, timeZone: o.tz }],
      execute: false,
    });
    return push.id as number;
  }
}

// TrueDialog API calls. Same requests the local (Python) version makes and that were tested live.
export const SUBSCRIPTION_ID = 26635; // Software_Finder
const DIALOG_TYPE = 2; // "Two way" in the UI
const QUESTION_TYPE = 3;
const FIELD_MAP: [string, string][] = [["First Name", "FirstName"], ["Last Name", "LastName"], ["Phone", "PhoneNumber"]];
const BASE = "https://api.truedialog.com/api/v2.1";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
    if (run.status !== "Completed" || run.erroredItems) {
      throw new Error(`import ${aid} not clean: ${run.status}, ${run.processedItems}/${run.totalItems} ok, ${run.erroredItems} errors`);
    }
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
      : await this.post("/campaign", { subscriptionId: SUBSCRIPTION_ID, name, campaignTypeId: DIALOG_TYPE });
    if (!have.dialogId) await save({ dialogId: dialog.id });
    const question = have.questionId ? { id: have.questionId } : await this.post("/campaign", {
      subscriptionId: SUBSCRIPTION_ID, name: "New Question", campaignTypeId: QUESTION_TYPE,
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
    if (d0.firstQuestionId !== question.id) await this.post(`/campaign/${dialog.id}/dialog`, { firstQuestionId: question.id });
    const q = await this.get(`/campaign/${question.id}`);
    const tmpl = q.contentId ? await this.get(`/content/${q.contentId}/template`) : [];
    const d = await this.get(`/campaign/${dialog.id}/dialog`);
    if (!(d && d.firstQuestionId === question.id && tmpl?.[0]?.template === message)) {
      throw new Error("campaign did not verify - stopped before scheduling");
    }
    return [dialog.id, question.id];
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

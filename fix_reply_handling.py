"""One-off (2026-11-30): add the UI's reply handling (hidden gateway campaign + startChat answer) to the
two-way campaigns the dashboard made before the fix. Additive only: messages, lists and pushes are untouched."""
from run import TD, load_settings, ensure_reply_handling

CAMPAIGNS = {  # dialog campaign id -> name (checked before changing)
    7127394: "HR Mars Initial 30-11-26", 7127399: "HR Even Initial 30-11-26", 7127402: "HR Star Initial 30-11-26",
    7127405: "HR Guitar Initial 30-11-26", 7127407: "HR Item Initial 30-11-26",
}
FOLLOWUP_PUSHES = [464348306, 464348308, 464348310, 464348313, 464348314]   # 29 Nov followups (already sent)

td = TD(load_settings())
for pid in FOLLOWUP_PUSHES:
    p = td.get(f"/action-pushCampaign/{pid}")
    CAMPAIGNS[p["campaignId"]] = td.get(f"/campaign/{p['campaignId']}")["name"]

for cid, name in CAMPAIGNS.items():
    c = td.get(f"/campaign/{cid}")
    assert c["accountId"] == 25102 and c["campaignTypeId"] == 2 and c["name"] == name, (cid, c.get("name"))
    qid = td.get(f"/campaign/{cid}/dialog")["firstQuestionId"]
    gw = ensure_reply_handling(td, cid, qid)
    answers = td.get(f"/campaign/{qid}/question/answer")
    print(f"{name} ({cid}): answer -> gateway {gw}, startChat={[a['startChat'] for a in answers]}")

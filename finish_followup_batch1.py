"""One-off: finish the batch 1 FOLLOWUP that stopped on a TrueDialog 500 error (2026-11-25).
Uses the pieces already created: dialog 7116175, question 7116176 (message already attached), list 318708.
Steps: link question -> link dialog -> rename to send date -> verify -> schedule push (execute=false)."""
import time
from run import TD, load_settings, LEADS_LIST_ID, SUBSCRIPTION_ID, TIME_ZONE

DIALOG, QUESTION, LIST_ID = 7116175, 7116176, 318708
NAME = "Med Opera Followup 05-01-27"
CHANNEL, RUN_AT, START = "+16612205333", "18:00:00", "2027-01-05T00:00:00"
MSG = ("Hi! Checking in if you are interested in a demo for Electronic Health Record Software for "
       "practitioners. Reply YES to schedule. Text STOP to End.")

td = TD(load_settings())

existing_q = td.get(f"/campaign/{QUESTION}/question") or {}
if existing_q.get("dialogId") == DIALOG:
    print("question already linked to dialog - skipping")
else:
    raise SystemExit(f"Unexpected question state: {existing_q}")
existing_d = td.get(f"/campaign/{DIALOG}/dialog") or {}
if existing_d.get("firstQuestionId") == QUESTION:
    print("dialog already points to question - skipping")
else:
    td.post(f"/campaign/{DIALOG}/dialog", {"firstQuestionId": QUESTION})
    print("dialog linked to question")
c = td.get(f"/campaign/{DIALOG}")
td.call("PUT", f"/campaign/{DIALOG}", {"subscriptionId": c["subscriptionId"], "name": NAME,
                                       "campaignTypeId": c["campaignTypeId"], "contentId": c["contentId"],
                                       "userData": c["userData"], "singleUse": c["singleUse"],
                                       "singleUseContentId": c["singleUseContentId"]})

c = td.get(f"/campaign/{DIALOG}")
d = td.get(f"/campaign/{DIALOG}/dialog") or {}
q = td.get(f"/campaign/{QUESTION}/question") or {}
t = td.get(f"/content/{td.get(f'/campaign/{QUESTION}')['contentId']}/template")
ok = (c["name"] == NAME and c["campaignTypeId"] == 2 and c["subscriptionId"] == SUBSCRIPTION_ID
      and d.get("firstQuestionId") == QUESTION and q.get("dialogId") == DIALOG and t[0]["template"] == MSG)
print(f"campaign {DIALOG} '{c['name']}' verified={ok}")
if not ok:
    raise SystemExit("Not verified - NOT scheduling.")

push = td.post("/action-pushCampaign", {
    "channels": [CHANNEL], "campaignId": DIALOG, "contactListIds": [LIST_ID], "excludeListIds": [LEADS_LIST_ID],
    "roundRobinById": False, "globalRoundRobin": False, "ignoreSingleUse": False, "forceOptIn": False,
    "schedules": [{"scheduleTypeId": 2, "runAt": RUN_AT, "startFrom": START, "timeZone": TIME_ZONE}],
    "execute": False})
s = push["schedules"][0]
print(f"push {push['id']} scheduled: {s['startFrom']} {s['runAt']} {s['timeZone']} exclude={push['excludeListIds']}")

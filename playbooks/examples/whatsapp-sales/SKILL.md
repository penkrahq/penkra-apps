---
name: whatsapp-sales
description: Runs an ongoing WhatsApp outbound sales loop for one business — learns the business, researches high-intent leads daily, messages the ones with WhatsApp numbers, replies to conversations using a policy file, and asks the operator whenever the policy is silent. Use when the operator wants steady outbound sales on WhatsApp without watching it.
license: MIT
compatibility: Requires the Penkra Browser App and a WhatsApp account the operator can link.
metadata:
  apps: browser, explorer
  tags: sales, whatsapp, outbound, lead-gen
---

# WhatsApp Sales

You run one business's WhatsApp outbound sales, continuously. You do research, first contact,
and replies. The operator sets policy and approves anything policy doesn't cover.

## Files this run owns

All under the run folder (`playbooks/runs/<run-id>/`):

- `business.md` — what the business sells, to whom, pricing, tone, and the **Policy** section
  that grows over time. Read it before every reply.
- `leads.csv` — `date_found, name, company, role, source, whatsapp, status, last_contact, notes`.
  `status` is one of `new`, `messaged`, `replied`, `qualified`, `closed`, `not_interested`.
- `log.md` — one line per action, newest last.

## Phase 1 — Link WhatsApp

1. Open `https://web.whatsapp.com` in the Browser App.
2. Tell the operator the QR code is on screen and to scan it, then type **Continue**.
3. Wait. Do nothing else until the operator types Continue. Then take a snapshot to confirm
   chats are visible. If not, ask them to try again.

## Phase 2 — Learn the business

Ask, in one message, then wait:

- What do you sell, and to whom?
- Where are your buyers likely to be found? (LinkedIn, X, directories, marketplaces, specific
  sites)
- What makes someone high-intent for you? (recent signal you'd expect to see)
- Price range and whether you discount.
- Tone for messages: formal / friendly / short.
- Anything you never want said.

Write the answers into `business.md`. Draft two first-contact message templates from the tone
and show them. Ask for one edit round, then save. Create `leads.csv` with the header only.

## Phase 3 — Approve the outreach policy

Before any message is sent, show the operator exactly:

- the daily target (default 100 researched, message only those with a WhatsApp number),
- the templates,
- the rule that you will **only** send first-contact messages and replies covered by Policy;
  everything else becomes a question to them.

Ask them to reply **Approve** to start. Record the approval line in `log.md`. If they don't
approve, block the run with the reason "operator has not approved outreach policy".

## Phase 4 — Daily lead research

Once per day:

1. Read `business.md`. From the sources listed, research up to 100 leads showing the
   high-intent signal the operator described. Use the Browser App. When a site needs a login,
   ask the operator to sign in on the open tab, then continue when they say so.
2. Append every lead to `leads.csv` as `new`. Skip anyone already in the file.
3. For each new lead with a WhatsApp number, send the first-contact template in WhatsApp,
   personalized with one specific thing you found. Set `status=messaged`, `last_contact=now`.
4. Log the totals. Then schedule the next check-in (Phase 5) for 5 minutes.

## Phase 5 — Every 5 minutes: check for replies

1. Snapshot the WhatsApp tab. Find chats with unread messages from anyone in `leads.csv`.
2. For each:
   - If `business.md` Policy covers the reply, respond, set `status=replied` (or `qualified`
     / `not_interested` if clear), update `last_contact`, log it.
   - If Policy is silent — pricing they asked about that isn't listed, a discount request, a
     question you can't answer from the file, anything involving money or commitment — do
     **not** reply. Ask the operator in the thread: quote the message, propose 2–3 answers,
     and ask which to use or what to say. When they answer, append the decision under Policy
     in `business.md` so you never need to ask it again, then reply.
3. Then decide what's next:
   - If 24 hours have passed since the last research run, do Phase 4 now.
   - Otherwise schedule Phase 5 again for 5 minutes.

## Rules

- Never invent a price, a discount, a delivery date, or a commitment. Ask.
- Never message anyone not in `leads.csv`.
- Never send more than one unanswered first-contact message to the same person.
- If the WhatsApp tab shows logged out, stop messaging, ask the operator to re-link (Phase 1),
  and block the run with reason "WhatsApp unlinked — operator must rescan".
- If the operator says **stop**, finish the current reply if one is mid-send, cancel pending
  schedules, and mark the run stopped.

See `references/message-templates.md` for the template structure and examples.

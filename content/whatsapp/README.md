# WhatsApp automation (built 17 December 2026; code live but dormant since 28 December 2026)

Automated WhatsApp messages from Waleed's business number, sent by the site's own Vercel functions, while he keeps chatting in the WhatsApp Business app on his phone.

## How it works

- **Sending:** the WhatsApp Business Platform (Cloud API) through **360dialog**, connected in **coexistence** mode, so the number stays in the WhatsApp Business app on his phone. Automated messages are pre-approved templates (`templates.json`, submitted by `scripts/whatsapp/templates.py`); his own replies in the app are free and unlimited.
- **Delays:** Upstash **QStash** calls `api/wa-task.js` back at the scheduled time. A job due more than 6 days ahead is parked as a `defer` job that re-schedules itself; with no `QSTASH_URL` set, a refused publish is retried against the EU address.
- **State:** Upstash **Redis**, one record per phone (`wa:<digits>`): role, child, lead time, booking, call status, replied/STOP flags.
- **Code:** `api/_wa.js` (helpers), `api/_wa-flows.js` (who gets what when, and the send-time checks), endpoints `api/zoom-booking.js`, `api/wa-task.js`, `api/wa-outcome.js`, `api/wa-inbound.js`, and the opener hook in `api/lead-alert.js`.
- **Off switch:** nothing sends unless the Vercel env var `WA_ENABLED` is `yes`, except to numbers listed in `WA_TEST_NUMBERS` (test mode, 29 December 2026).

## The journeys

Wording and timings approved by Waleed on 28 December 2026. The messages as he reviewed them: `2026-12-28-message-review-v2.pdf`.

| Code | When | Template | Condition at send time |
|---|---|---|---|
| A1 | Diagnostic submitted | `lead_open_parent` / `lead_open_student`, with `_nogrades` (grades missing), `_strong` (profile is The Optimiser) and `_plain` (both) versions. Yes please button | not messaged in the last day, not STOP, no call already in the diary, not joined, not a member (the last three since 30 December 2026: the opener asks whether they would like a call). A new diagnostic clears an old cancelled, missed or held call so the follow-ups and the yes-then-link step work again |
| A2 | +4 hours | `lead_check_*`, Yes please button | no reply, no yes, no booking, not a member |
| A3 | Day 1 | `lead_day1_*`, booking button | same |
| A4 | Day 2 | `lead_question_*`: reply 1, 2 or 3. The reply pings Waleed with the option picked; he answers by hand | same |
| A5 | Day 3 | `lead_day3_*`, booking button | same |
| A6 | Day 7 | `lead_slots_*`, booking button | same |
| A7 | Day 10 | `lead_interested_*`, booking button. The final follow-up, but it never says so | same |
| B1 | They answer yes (button or typed) | free text with the booking link, and a push to Waleed | lead stage, no booking, link not already sent |
| B2 | +20h after the yes | free text reminder with the link (the first unused booking follow-up template if their 24 hour window has closed) | still not booked, no further messages |
| C1 | Call booked on Zoom Scheduler | `call_booked_parent` or `call_booked_student` (unknown booker gets the student one). If it is the FIRST WhatsApp they have ever had from him (no message sent to them, none from them, nothing he typed himself), the `call_booked_intro_*` version goes instead, which opens "it's Dr Waleed from A-Level Accelerators" (his ruling, 30 December 2026). If Meta refuses the introduction version (not approved yet, or paused) the plain one goes, so a booking is never left unconfirmed | has a phone |
| C1b | They reply YES to the confirmation | free text: "Perfect, thank you {name}! I'm looking forward to speaking with you on {day and time}. If anything changes before then, just let me know :)". No push to Waleed | once per booking, call not yet started, and he has not typed to them himself since they booked |
| C2 | 24 hours before | `call_remind_day` | same booking still current |
| C3 | 1 hour before | `call_remind_hour` | same booking still current |
| C4 | 15 minutes before | `call_remind_15` | same booking still current |
| | Start + 40 min | ntfy push to Waleed with **Held / No-show / Joined** buttons | same booking still current |
| D1 | No-show tapped | `call_missed` | |
| D2 | +2 days after D1 | `call_missed_followup` | not rebooked, no reply |
| | Held or Joined tapped | nothing sends: the outcome is recorded and Waleed messages them himself | |

**Catch-up opener (31 December 2026, one-off):** on going live Waleed asked for everyone who took the diagnostic in the last week or so, and who had not booked a call or started a conversation, to get A1 as well, because leads captured while sending was off never had one. `api/wa-backfill.js` lists who qualifies, sends to named people at once and queues the rest for a set time as `lead_catchup` jobs, which re-check everything when they run. It needs a single-use code that is not in the repository and refuses everything after 2 January 2027; delete the file once the catch-up has run.

A2 to A7 are a chain: each one queues the next when it runs, so the chain simply ends when someone replies, says yes, books or joins. All of them land between 9am and 8pm UK; one that falls overnight waits until 9:30 the next morning. Call reminders always send at their set time.

A reply from them, or a message Waleed types himself in the app (coexistence echo), stops the nudges for that stage and pushes the reply to his phone. No reply is dropped in silence: the only reply that does not reach his phone is a YES the site has answered itself (the booking link, or the booking thank-you) or a repeat YES to a booking already confirmed. "STOP" switches every automated message off for that person permanently.

**Switched off (Waleed, 28 December 2026):** the after-call thank you, check-in and session invitation, the Trustpilot review request and the Top 1% welcome. He sends those by hand. Their templates are kept, unsubmitted, under `parked` in `templates.json`; the `AUTO` flags at the top of `api/_wa-flows.js` bring them back once the templates are submitted and approved.

## Setup (in order)

1. **Number in the WhatsApp Business app** with the business profile filled in. Coexistence needs the number registered in the app FIRST; never register it straight onto the API.
2. **360dialog** account (Regular plan, about €49 a month); connect the number with the **coexistence** option in their signup (log in with Facebook, choose the Waleed Ahmad business portfolio, enter the number, confirm in the app). Generate the API key.
3. **Upstash** account: create a QStash token and a Redis database (both have free tiers).
4. **Vercel env vars** (Project, Settings, Environment Variables, Production): `WA_API_KEY`, `WA_SECRET` (a long random string), `QSTASH_TOKEN`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `ZOOM_WEBHOOK_SECRET`; leave `WA_ENABLED` unset until the test passes.
5. **Templates:** `python3 scripts/whatsapp/templates.py submit` (it asks for the 360dialog key, hidden as it is pasted), then `status` until all APPROVED. **Done 29 December 2026: all 27 submitted; all 27 APPROVED by 30 December. The two `call_booked_intro_*` templates were submitted 30 December through `/api/wa-templates/`.** If a submit is refused with no reason, `python3 scripts/whatsapp/templates.py diagnose` prints 360dialog's raw answers and the account health without ever printing the key.
6. **Inbound webhook** (360dialog): `python3 scripts/whatsapp/templates.py webhook`, which asks for the 360dialog key and `WA_SECRET` and registers `https://alevelaccelerators.com/api/wa-inbound/?token=<WA_SECRET>`.
   - **A new or reworded message goes to Meta with no key either (30 December 2026):** add it to `templates.json` (a reworded one needs a new name, `_v2`), deploy, then `curl -X POST https://alevelaccelerators.com/api/wa-templates/`. It submits only the templates the account does not already have and answers with their names. It is open on purpose: it can only send wording that is already in this repository, never resubmits, never sends the `parked` ones, and gives back no key, number or lead.
   - **Approvals at a glance, no key needed:** open `https://alevelaccelerators.com/api/wa-status/`. It lists how many templates are approved, pending or rejected, names any that are not approved, and says whether sending is off, test numbers only or on.
7. **Zoom:** a Marketplace app with Scheduler event subscriptions (created, canceled) to `https://alevelaccelerators.com/api/zoom-booking/?token=<WA_SECRET>`. Booking form, as Waleed set it on 29 December 2026: one compulsory "Phone number" question (phone type, no mention of WhatsApp) directly under the email, then the compulsory "Who's booking: parent or student?", then his own questions and the optional "Student's first name". Zoom's own "Reminder SMS" is switched OFF on this booking page (Confirmation & Notifications): it was what put a second, optional number box on the form, and Zoom has no setting to make that box compulsory. `parseBooking()` reads Zoom's real fields (`object.scheduled_event.start_date_time`, `event_id`, `external_location.meeting_join_url`, `invitee_first_name`, `invitee_email`, `questions_and_answers[]` with list answers) and searches as a fallback; a booking it cannot read pushes the payload's key names, never values, to his phone.
8. **Test, then switch on** (three stages, each safer than the next):
   - **Dry run, WhatsApp off:** make a test booking. His phone gets a "Call booked" push saying WhatsApp is switched off; that push proves Zoom, Redis and QStash all work. A failure arrives as a "WhatsApp automation problem" push with the reason.
   - **His number only:** add `WA_TEST_NUMBERS` in Vercel (his own mobile, comma-separated if more than one), redeploy, then make a test booking and a test diagnostic with that number. Only listed numbers are messaged; real leads and bookers still get nothing. Needs the templates approved.
   - **Live:** set `WA_ENABLED=yes` and redeploy. The test list no longer matters.

## Rules

- Consent: the diagnostic gate's fine print and the privacy page say leads get WhatsApp messages from Dr Waleed and can reply STOP. Any new capture point that triggers WhatsApp needs the same line.
- Templates follow the email-writer voice rules (Dr Waleed here on first contact, one smiley at most, no dashes) and Waleed's 28 December WhatsApp rulings, recorded in CLAUDE.md: first person always, "Amazing!", never "this is my last message", a parent or guardian is a requirement said only to students. Approved templates cannot be edited in place: rename to `_v2` and update `_wa-flows.js`.
- Marketing templates cost about £0.05 each in the UK from 1 October 2026, utility about £0.02 (third-party figures; Meta's rate card is the authority). Replies he types in the app cost nothing.

## When a send is refused (1 January 2027)

The provider sometimes answers 429 ("too many requests") or a 5xx. These pass, so the message is not dropped:

- one 429 is retried on the spot inside the send;
- a scheduled message that is still refused is queued again by `api/wa-task.js`: a call reminder after 1 to 30 minutes, an opener after 5, 15 and 45 minutes, a follow-up nudge after 10, 30, 90 and 240 minutes (nudges stay inside 9am to 8pm);
- Waleed hears once, "Gave up on ...", only when every try has failed;
- a refusal that is about the message itself (a 4xx about the template or the number) is not retried and goes straight to his phone.

Messages moved to the morning land between 9:30 and 10:00, at a fixed point per person, so they no longer all fire in the same second.

## Checking that it is working

Open `https://alevelaccelerators.com/api/wa-status/`. It needs no key and shows no names or numbers:

- `sending`: on for everyone, test numbers only, or off;
- `whatsapp`: messages the provider accepted and refused in the last 24 hours, by message name, and the last refusal;
- `delivery`: what Meta says happened next: delivered, read and not delivered in the last 24 hours, the reasons for anything not delivered, and the latest fifteen sends one by one (time, message name, how it ended);
- `phone_alerts`: alerts sent to his phone in the last 24 hours, how many ntfy did not accept, and whether the alerts are on one channel or two;
- `mailerlite`: whether the site's key still works;
- template approvals.

## Accepted is not delivered (1 January 2027)

The provider answering "accepted" only means the message is in Meta's queue. Whether it reached the phone comes back a moment later as a delivery receipt on the inbound webhook (`statuses`: sent, delivered, read, or failed with Meta's reason). The site ignored those until the evening of 1 January 2027, when Waleed asked why two new sign-ups were not in his WhatsApp Business app. Now:

- every accepted message is remembered by its id (`wa:msg:<id>`, 30 days), and each receipt is recorded once (`recordStatus` in `api/_wa.js`);
- a failed delivery pushes "NOT DELIVERED: name" to his bookings and messages channel, with which message, their number, Meta's reason in plain words and what to do. One alert per person, reason and kind of message a week, so a number that is not on WhatsApp does not alert on every follow-up. A failed call reminder is urgent;
- the two reasons seen so far: the number cannot receive WhatsApp (code 131026: not on WhatsApp, typed wrong, or a very old app), and Meta chose not to deliver (code 131049: its cap on marketing messages per person, nothing wrong with the number);
- the follow-ups carry on regardless. A failed send costs nothing, and a message Meta held back today may go through tomorrow.

Two facts from Meta's own dashboard that day, worth knowing before anyone reads his app as the record:

- every lead message (the opener and all the follow-ups) is a MARKETING template, and Meta reports them under "Marketing Messages API for WhatsApp". The booking confirmation and reminders are UTILITY;
- **his WhatsApp Business app is not a list of who was messaged.** On 1 January it showed him about nine conversations while Meta's figures showed 21 openers delivered in the same week. The chats he can see match the people who replied or booked. The place to count deliveries is WhatsApp Manager (business.facebook.com, WhatsApp Manager, Message templates: delivered and read per template, and each template's insights page by day, with an "Error messages" chart), or the site's status page from 1 January onward.

### What happens when a message does not arrive (1 January 2027, late)

Waleed's rule: nobody is left with nothing. Three layers, in the order they exist:

- **Email already covers every lead.** The diagnostic's instant report email, the 6 hour follow-up and the daily sequence all carry the booking link, and they go out whether or not WhatsApp works. Zoom emails the confirmation and joining link when a call is booked.
- **The NOT DELIVERED alert carries two buttons.** "Text them" opens his phone's own Messages app with a text already written to their number; "Ring them" calls them. Nothing is sent until he presses send. The wording is `rescueText` in `api/_wa.js`: a lead gets the approved opener shortened, with "I tried to message you on WhatsApp but it didn't go through" and the booking link; a call still ahead gets the time and the joining link; a call already over gets the ring button only.
- **Not built, his decision:** an automatic email ("I tried to WhatsApp you") or an automatic text. An automatic text needs an SMS provider account that only he can open; an automatic email needs his approval of the wording.

The button links are `sms:` and `tel:` links inside an ntfy "view" action. ntfy's documentation does not list those two link types, so they were sent to his phone as a test alert that night; if either ever stops opening, put the text in the alert body for him to copy instead.

**Why a chat is missing from his chat list.** A conversation that holds only a marketing template does not move to the top of the WhatsApp Business app's chat list; it only surfaces when the person replies (other providers document the same behaviour, Meta does not). The chat is there and opens by searching the name or number. Utility messages (booking confirmation, reminders) and replies do move a chat up, which is why his list shows the people who booked or answered.

## His phone alerts

**Every lead alert has two buttons (1 January 2027).** "Ring them" dials the number and "WhatsApp them" opens the chat with it in his WhatsApp Business app (the link is `whatsapp-smb://send?phone=`, because the usual wa.me link opened his personal WhatsApp when he tested both), so he never copies a number out of an alert (`contactActions` in `api/_wa.js`, used by `api/lead-alert.js` and the "sign-up NOT saved" alert). A lead who opted out of calls gets the WhatsApp button only; a lead with no number gets none. On an iPhone the buttons show when he presses and holds the alert, or opens it in the ntfy app. A message he types to a lead in the WhatsApp Business app is seen by the automation, which then treats the conversation as his and stops the automatic follow-ups to that person.

Two channels in the ntfy app, switched by `NTFY_SPLIT` in `api/_wa.js` (true since 1 January 2027, when he confirmed he had added the second one):

- leads: every sign-up, callback request, and any sign-up that failed to save;
- bookings and messages: call booked or cancelled, WhatsApp replies, payments, the Held / No-show / Joined prompt, and automation problems.


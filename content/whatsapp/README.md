# WhatsApp automation (built 17 December 2026, not live yet)

Automated WhatsApp messages from Waleed's business number, sent by the site's own Vercel functions, while he keeps chatting in the WhatsApp Business app on his phone.

## How it works

- **Sending:** the WhatsApp Business Platform (Cloud API) through **360dialog**, connected in **coexistence** mode, so the number stays in the WhatsApp Business app on his phone. Automated messages are pre-approved templates (`templates.json`, submitted by `scripts/whatsapp/templates.py`); his own replies in the app are free and unlimited.
- **Delays:** Upstash **QStash** calls `api/wa-task.js` back at the scheduled time.
- **State:** Upstash **Redis**, one record per phone (`wa:<digits>`): role, child, lead time, booking, call status, replied/STOP flags.
- **Code:** `api/_wa.js` (helpers), `api/_wa-flows.js` (who gets what when, and the send-time checks), endpoints `api/zoom-booking.js`, `api/wa-task.js`, `api/wa-outcome.js`, `api/wa-inbound.js`, and the opener hook in `api/lead-alert.js`.
- **Off switch:** nothing sends unless the Vercel env var `WA_ENABLED` is `yes`.

## The journeys

| When | Template | Condition at send time |
|---|---|---|
| Diagnostic submitted (parent or student) | `lead_report_*` (grades version, or short version when grades are missing), ending "Would that be helpful?" with a Yes please button | not messaged in the last day, not STOP |
| They answer yes (button or typed) | free text with the booking link, and a push to Waleed | lead stage, no booking, link not already sent |
| +20h after the yes | free text reminder with the link (the `lead_nudge_*` template if their 24 hour window has closed) | still not booked, no further messages |
| +24h, moved into 9am to 8pm | `lead_nudge_*` with booking button | no reply, no booking, not a member |
| Call booked on Zoom Scheduler | `call_confirmed` (reply YES) | has a phone |
| Day before | `call_reminder_tomorrow` | same booking still current |
| 1 hour before | `call_reminder_hour` | same booking still current |
| Start + 40 min | ntfy push to Waleed with **Held / No-show / Joined** buttons | same booking still current |
| No-show tapped | `call_missed` now, `call_missed_followup` +2 days | not rebooked, no reply |
| Held tapped | `post_call_thanks` +1h, `post_call_checkin` +2 days, `post_call_session_*` +5 days | not joined, not a member, no reply since |
| Held or Joined, parent | `review_request_parent` +1 day, once | parents only (Trustpilot: over 18s, invite everyone) |
| Joined tapped | `member_welcome` | |

A reply from them, or a message Waleed types himself in the app (coexistence echo), stops the nudges for that stage and pushes the reply to his phone. "STOP" switches every automated message off for that person permanently.

## Setup (in order)

1. **Number in the WhatsApp Business app** with the business profile filled in. Coexistence needs the number registered in the app FIRST; never register it straight onto the API.
2. **360dialog** account (Regular plan, about €49 a month); connect the number with the **coexistence** option in their signup (log in with Facebook, choose the Waleed Ahmad business portfolio, enter the number, confirm in the app). Generate the API key.
3. **Upstash** account: create a QStash token and a Redis database (both have free tiers).
4. **Vercel env vars** (Project, Settings, Environment Variables, Production): `WA_API_KEY`, `WA_SECRET` (a long random string), `QSTASH_TOKEN`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `ZOOM_WEBHOOK_SECRET`; leave `WA_ENABLED` unset until the test passes.
5. **Templates:** `WA_API_KEY=... python3 scripts/whatsapp/templates.py submit`, then `status` until all APPROVED.
6. **Inbound webhook** (360dialog): POST `https://waba-v2.360dialog.io/v1/configs/webhook` with `{"url": "https://alevelaccelerators.com/api/wa-inbound/?token=<WA_SECRET>"}`.
7. **Zoom:** a Marketplace app with Scheduler event subscriptions (created, canceled) to `https://alevelaccelerators.com/api/zoom-booking/?token=<WA_SECRET>`; booking page questions: phone (required), parent or student, student's first name. The parser searches the payload for these fields; check `zoom-booking raw` in the Vercel logs after the first real booking and tighten `parseBooking()` if anything is missed.
8. **Deploy** (merge to main), make a test booking and a test diagnostic with Waleed's own number, then set `WA_ENABLED=yes` and redeploy.

## Rules

- Consent: the diagnostic gate's fine print and the privacy page say leads get a WhatsApp from Dr Waleed and can reply STOP. Any new capture point that triggers WhatsApp needs the same line.
- Templates follow the email-writer voice rules (Dr Waleed here on first contact, one smiley at most, no dashes). Approved templates cannot be edited in place: rename to `_v2` and update `_wa-flows.js`.
- Marketing templates cost about £0.05 each in the UK from 1 October 2026, utility about £0.02 (third-party figures; Meta's rate card is the authority). Replies he types in the app cost nothing.

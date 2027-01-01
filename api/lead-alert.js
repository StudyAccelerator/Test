/*
 * Instant lead alerts: MailerLite webhook receiver.
 *
 * A Vercel serverless function (root api/ directory, NOT a Next.js app route,
 * so the static export is unaffected). MailerLite calls it the moment a
 * subscriber joins one of the five lead-capture groups; it emails Waleed the
 * lead's full details by instant-sending a MailerLite campaign to the internal
 * group "Lead alerts (internal)" (195685757299459217), which contains only his
 * own two addresses. Replaces the latency of the polling Routines with a push.
 *
 * Deliberately plain CommonJS JavaScript in a TypeScript repo: the project
 * tsconfig compiles with module ESNext, and @vercel/node followed it, emitting
 * ESM syntax into a CommonJS lambda that crashed at load on every request
 * (FUNCTION_INVOCATION_FAILED, 13 August 2026). A .js file with require()
 * involves no compiler and no ambiguity. Do not convert it back to .ts.
 *
 * The MailerLite key is read from the Vercel environment variable ML_API_KEY
 * (since 30 December 2026). It used to be read from lib/mailerlite.ts, which
 * shipped it to every visitor's browser; never put it back in the code.
 *
 * ACTIVATION (done 13 August 2026; kept for the record). The URL keeps its
 * trailing slash: the bare path 308-redirects (trailingSlash site) and
 * webhook senders cannot be trusted to follow redirects:
 *   curl -X POST https://connect.mailerlite.com/api/webhooks \
 *     -H "Authorization: Bearer <ML_API_KEY>" -H "Content-Type: application/json" \
 *     -d '{"name":"Lead alerts to Waleed","events":["subscriber.added_to_group"],"url":"https://alevelaccelerators.com/api/lead-alert/?token=ala-lead-alert-2f9c81d64a0b"}'
 */

const { readFileSync } = require('fs')
const { join } = require('path')
const { waitUntil } = require('@vercel/functions')
/* WhatsApp automation (17 December 2026): the instant opener to diagnostic
   leads. Does nothing until WA_ENABLED is "yes" in Vercel; see api/_wa.js. */
const WA = require('./_wa')
const WAFlows = require('./_wa-flows')
const DIAGNOSTIC_GROUPS = ['192687508025247162', '193102828818925394']

/* Shared-secret gate: MailerLite calls the URL with ?token=..., anyone without
   it gets a 401. Rotate by changing it here and re-registering the webhook. */
const TOKEN = 'ala-lead-alert-2f9c81d64a0b'

const ALERTS_GROUP = '195685757299459217' // "Lead alerts (internal)": Waleed only, never anyone else

/* Only joins to these groups alert; route groups are deliberately absent so a
   diagnostic signup (master + route join) emails once, not twice. */
const WATCHED = {
  '192687508025247162': 'Revision Diagnostic (student)',
  '193102828818925394': 'Revision Diagnostic Parents',
  '187183128836573106': 'Revision Tracker',
  '188021995515937985': "Parents' Guide",
  '192801700892903405': 'Sunday Session newsletter',
  '196438369449805734': 'CALLBACK REQUESTED from the report',
}

const OWN_ADDRESSES = ['waleedahmad042.319@gmail.com', 'waleed@alevelaccelerators.com']

/* Instant phone push via ntfy.sh, added 15 August 2026 on Waleed's instruction:
   the email alert rides MailerLite's campaign pipeline (about 2 minutes door to
   door), which is too slow for his call-while-they-read-the-report play. ntfy
   delivers to his phone in about a second. The sending, the topic names and
   the retry live in api/_wa.js notify(); sign-ups go to the 'leads' channel.
   The email alert stays as the full record. */

/* Why the WhatsApp opener was held back, in words for the phone push. A
   reason not listed here (sending switched off) stays quiet. */
const OPENER_SKIPS = {
  'call already booked': 'They already have a call in the diary, so they were not asked whether they would like one.',
  'already joined': 'They have already joined, so they were not sent the opener.',
  'already a member': 'They are already a member, so they were not sent the opener.',
  'replied STOP': 'They replied STOP to WhatsApp before, so no automated message goes to them.',
  'already messaged today': 'They already had the opener in the last 24 hours, so it was not sent twice.',
  'no usable phone': 'Their phone number could not be used for WhatsApp.',
}

function mailerliteKey() {
  /* 30 December 2026: the key lives ONLY in Vercel (ML_API_KEY). It used to be
     read from lib/mailerlite.ts, which shipped it to every visitor's browser. */
  const key = (process.env.ML_API_KEY || '').trim()
  if (key) return key
  throw new Error('ML_API_KEY is not saved in Vercel (Settings, Environment Variables)')
}

/* Which ad the lead came from (3 October 2026, Waleed's ask). The site stores
   the ad's utm labels on arrival (lib/analytics.ts captureAttribution) and
   sends them with the diagnostic as diag_source / diag_campaign / diag_ad /
   diag_referrer. Round 4 ad URLs carry utm_content=s1-control ... s7; ads
   built in Ads Manager with Meta's dynamic parameters carry the ad's own name.
   A lead with nothing stored arrived direct, from a shared link, or before
   this shipped. */
function sourceLine(f) {
  const parts = []
  if (f.diag_ad) parts.push(`ad ${f.diag_ad}`)
  if (f.diag_campaign) parts.push(`campaign ${f.diag_campaign}`)
  if (f.diag_source) parts.push(f.diag_source)
  else if (f.diag_referrer) parts.push(f.diag_referrer)
  if (!parts.length) return 'no source recorded (direct, shared link, or an older run)'
  const base = parts.join(', ')
  return f.diag_referrer && f.diag_source ? `${base} (${f.diag_referrer})` : base
}

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })

  const token =
    (req.query && req.query.token) || new URL(req.url || '', 'https://x').searchParams.get('token')
  if (token !== TOKEN) return res.status(401).json({ error: 'bad token' })

  /* MailerLite webhook payloads nest differently per event version; take the
     subscriber and group wherever they are rather than assuming one shape. */
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
  const sub = body.subscriber || (body.data && body.data.subscriber) || body.data || body
  const group = body.group || (body.data && body.data.group) || null

  const email = (sub && sub.email) || ''
  if (!email) return res.status(200).json({ ignored: 'no subscriber in payload' })
  if (OWN_ADDRESSES.includes(email.toLowerCase())) return res.status(200).json({ ignored: 'own address' })

  const groupLabel = group && group.id != null ? WATCHED[String(group.id)] : undefined
  if (group && group.id != null && !groupLabel) return res.status(200).json({ ignored: 'unwatched group' })

  const f = sub.fields || {}
  const name = f.name || email
  const lines = []

  lines.push(`<strong>${esc(name)}</strong>${f.diag_taker ? ` (${esc(f.diag_taker)})` : ''}`)
  if (groupLabel) lines.push(`Joined: ${esc(groupLabel)}`)
  if (f.diag_child_name) lines.push(`Child: ${esc(f.diag_child_name)}`)
  if (f.year_group) lines.push(`Year group: ${esc(f.year_group)}`)
  /* Spelled out both ways round: the stored field is a double negative
     ("no" means they did NOT opt out, so calling is fine) and misreading it
     either loses a call or breaks an opt-out. */
  if (String(f.diag_no_contact) === 'yes') {
    lines.push(
      f.phone
        ? `DO NOT CALL. They ticked the opt-out. Text or WhatsApp instead: ${esc(f.phone)}`
        : 'DO NOT CALL. They ticked the opt-out, and left no number.'
    )
  } else if (f.phone) {
    lines.push(`OK TO CALL: ${esc(f.phone)}${f.diag_call_time ? ` (best time: ${esc(f.diag_call_time)})` : ''}`)
  } else {
    lines.push('No phone left')
  }
  if (f.diag_support_needed) lines.push(`They want: ${esc(f.diag_support_needed)}`)
  if (f.subjects) lines.push(`Subjects: ${esc(f.subjects)}`)
  if (f.diag_worry_subject) lines.push(`Worry subject: ${esc(f.diag_worry_subject)}`)
  if (f.diag_grades) {
    lines.push(`Grades: ${esc(f.diag_grades)}`)
  } else if (f.diag_current_grade || f.diag_target_grade) {
    lines.push(`Grades: ${esc(f.diag_current_grade || '?')} to ${esc(f.diag_target_grade || '?')}`)
  }
  if (f.diag_archetype) lines.push(`Profile: ${esc(f.diag_archetype)}`)
  if (f.diag_bottleneck) lines.push(`Biggest leak: ${esc(f.diag_bottleneck)}`)
  if (f.diag_route) lines.push(`Route: ${esc(f.diag_route)}`)
  if (f.diag_low_yield_hours) lines.push(`Wasted hours a week: ${esc(f.diag_low_yield_hours)}`)
  if (f.diag_support) lines.push(`Existing support: ${esc(f.diag_support)}`)
  if (f.diag_support_detail) lines.push(`Support detail: ${esc(f.diag_support_detail)}`)
  if (f.diag_notes) lines.push(`Their note: ${esc(f.diag_notes)}`)
  lines.push(`From: ${esc(sourceLine(f))}`)
  lines.push(`Email: ${esc(email)}`)

  const firstName = String(name).split(' ')[0]
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ')
  /* "Right now" at the gate (added 21 August 2026): they are sat at the
     report waiting for the phone to ring, so the push shouts. */
  const isCallback = String(group && group.id) === '196438369449805734'
  const callNow =
    String(f.diag_no_contact) !== 'yes' && f.phone && (String(f.diag_call_time) === 'Right now' || isCallback)

  /* Acknowledge BEFORE doing the slow work. A cold start plus two MailerLite
     round trips overran their webhook timeout, they retried, and one signup
     emailed Waleed twice (13 August 2026). The 200 goes back instantly and
     waitUntil keeps the lambda alive to send the alert; a genuine send
     failure is logged and caught by the daily digest failsafe Routine. */
  res.status(200).json({ accepted: email })

  /* The WhatsApp opener: diagnostic joins only (a callback request is the
     same person a second time), and only once the automation is switched on. */
  if (WA.canSend(f.phone) && f.phone && DIAGNOSTIC_GROUPS.includes(String(group && group.id))) {
    waitUntil(
      WAFlows.startLead(f, email)
        .then((r) => {
          /* An opener that is deliberately held back says so on his phone
             (31 December 2026: his own test sent nothing because a test call
             was still in the diary, and nothing told him why). */
          const why = r && r.skipped && OPENER_SKIPS[r.skipped]
          if (why) return WA.push(`No WhatsApp opener: ${String(name).split(' ')[0] || email}`, `${why} Nothing is wrong, and their lead alert and emails are unaffected.`)
        })
        .catch(async (err) => {
          /* Busy or rate-limited: try again in a few minutes, quietly. Only a
             failure that a retry cannot fix goes straight to his phone. */
          const queued = await WAFlows.retryOpener(f, email, err).catch(() => false)
          if (!queued) return WA.problem(`WhatsApp opener for ${email}`, err)
        })
    )
  }

  /* The push goes FIRST and never blocks the email: speed is its whole job. */
  /* Opt-outs still carry the number (Waleed, 5 September 2026): he texts or
     WhatsApps those leads instead of ringing them. */
  const callLine =
    String(f.diag_no_contact) === 'yes'
      ? f.phone
        ? `OPTED OUT of calls. Text/WhatsApp instead: ${f.phone}`
        : 'OPTED OUT of calls, no number left'
      : f.phone
        ? `OK TO CALL ${f.phone}${f.diag_call_time ? ` (best: ${f.diag_call_time})` : ''}`
        : 'no phone left'
  waitUntil(
    WA.notify('leads', {
      title: `${isCallback ? 'CALLBACK REQUESTED: ' : callNow ? 'CALL NOW: ' : 'New lead: '}${firstName}${f.diag_taker ? ` (${f.diag_taker})` : ''}`,
      priority: callNow ? 'urgent' : 'high',
      tags: callNow ? ['rotating_light', 'telephone'] : ['telephone'],
      body: [
        callLine,
        f.diag_child_name ? `Child: ${f.diag_child_name}` : '',
        f.year_group ? `Year: ${f.year_group}` : '',
        f.subjects ? `Subjects: ${f.subjects}` : '',
        /* diag_grades carries every subject ("Maths B to A, Chemistry C to B");
           the single fields are the worry subject only, kept as the fallback. */
        f.diag_grades
          ? `Grades: ${f.diag_grades}`
          : f.diag_current_grade || f.diag_target_grade
            ? `Grades: ${f.diag_current_grade || '?'} to ${f.diag_target_grade || '?'}`
            : '',
        f.diag_archetype ? `Profile: ${f.diag_archetype}` : '',
        f.diag_route ? `Recommended: ${f.diag_route}` : '',
        f.diag_bottleneck ? `Not working: ${f.diag_bottleneck}` : '',
        f.diag_low_yield_hours ? `Low-yield: ${f.diag_low_yield_hours}` : '',
        f.diag_support ? `Doing now: ${f.diag_support}` : '',
        f.diag_support_detail ? `Detail: ${f.diag_support_detail}` : '',
        f.diag_support_needed ? `Wants: ${f.diag_support_needed}` : '',
        f.diag_notes ? `Note: ${f.diag_notes}` : '',
        `From: ${sourceLine(f)}`,
        groupLabel || '',
      ]
        .filter(Boolean)
        .join('\n'),
      /* Ring them and WhatsApp them, so he never copies a number by hand. */
      actions: WA.contactActions(f.phone, { ring: String(f.diag_no_contact) !== 'yes' }),
    }).then((ok) => {
      if (!ok) console.error(`phone alert NOT delivered for ${email}`)
    })
  )

  waitUntil(
    (async () => {
      const auth = { Authorization: `Bearer ${mailerliteKey()}`, 'Content-Type': 'application/json' }
      const create = await fetch('https://connect.mailerlite.com/api/campaigns', {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({
          name: `Lead alert ${stamp}`,
          type: 'regular',
          groups: [ALERTS_GROUP],
          emails: [
            {
              subject: `${isCallback ? 'CALLBACK REQUESTED: ' : callNow ? 'CALL NOW: ' : 'New lead: '}${firstName}`,
              from_name: 'A-Level Accelerators lead alerts',
              from: 'waleed@alevelaccelerators.com',
              content: `<html><body><p>${lines.join('</p><p>')}</p></body></html>`,
            },
          ],
        }),
      })
      if (!create.ok) throw new Error(`campaign create ${create.status}`)
      const created = await create.json()
      const campaignId = created && created.data && created.data.id
      const send = await fetch(`https://connect.mailerlite.com/api/campaigns/${campaignId}/schedule`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ delivery: 'instant' }),
      })
      if (!send.ok) throw new Error(`campaign schedule ${send.status}`)
      console.log(`lead alert sent for ${email}`)
    })().catch((err) => {
      console.error(`lead alert FAILED for ${email}:`, err)
    })
  )
}

/*
 * WhatsApp automation: the journeys (17 December 2026; schedule and wording
 * rebuilt 28 December 2026 from Waleed's line-by-line review).
 *
 * Every message is a pre-approved WhatsApp template whose wording lives in
 * content/whatsapp/templates.json (the source of truth, submitted to Meta by
 * scripts/whatsapp/templates.py). This file only decides WHO gets WHICH
 * template WHEN, and checks, at the moment of sending, that it still makes
 * sense (they have not replied, booked, cancelled or joined).
 *
 * Journeys:
 *   1. Diagnostic lead   -> A1 instant opener (their grades, the free custom
 *                           strategy plan, a "Yes please" button), then six
 *                           follow-ups, each only if they have not replied,
 *                           said yes or booked: A2 at 4 hours, A3 day 1,
 *                           A4 day 2 (reply 1, 2 or 3), A5 day 3, A6 day 7,
 *                           A7 day 10. A yes at any point sends the booking
 *                           link at once and stops the follow-ups.
 *   2. Call booked       -> C1 instant confirmation (a parent and a student
 *                           version) -> reminders the day before, 1 hour
 *                           before and 15 minutes before -> 40 minutes after
 *                           the start, a push to Waleed with three buttons:
 *                           Held / No-show / Joined.
 *   3. After the call    -> No-show: rebook now and once more after 2 days.
 *                           Held and Joined only record the outcome: Waleed
 *                           sends the after-call messages, the Trustpilot
 *                           request and the Top 1% welcome by hand (his
 *                           ruling, 28 December 2026; see AUTO below).
 * A reply from them, or a message Waleed types himself in the app, stops the
 * automated nudges for that person: the conversation is live, he takes over.
 */

const W = require('./_wa')

const MIN = 60 * 1000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

/* Off on Waleed's instruction (28 December 2026). To bring one back: move its
   templates from "parked" to "templates" in content/whatsapp/templates.json,
   submit them, wait for approval, then flip the flag. */
const AUTO = { postCall: false, review: false, welcome: false }

/* The follow-ups after the opener, in order. `after` is measured from the
   moment the diagnostic was submitted; each lands in the 9am to 8pm window. */
const LEAD_STEPS = [
  { tpl: 'lead_check', after: 4 * HOUR }, // A2
  { tpl: 'lead_day1', after: DAY }, // A3
  { tpl: 'lead_question', after: 2 * DAY }, // A4
  { tpl: 'lead_day3', after: 3 * DAY }, // A5
  { tpl: 'lead_slots', after: 7 * DAY }, // A6
  { tpl: 'lead_interested', after: 10 * DAY }, // A7
]
const QUESTION_STEP = 2
const QUESTION_OPTIONS = {
  1: 'Not knowing how to revise effectively',
  2: 'Procrastinating or getting distracted',
  3: 'Losing marks due to exam technique',
}

const GRADE = /^(A\*|[A-EU])$/i
const cleanGrade = (g) => String(g || '').trim().toUpperCase().replace('STAR', '*')

/* "Yes", "yes please", "yeah that would be great", "sure", "ok", the quick
   reply button. Deliberately loose at the start and strict about length, so a
   long message that happens to open with "yes, but..." still reaches Waleed. */
const YES = /^\s*(yes|yep|yeah|yup|sure|ok(ay)?|please|definitely|absolutely|sounds good|that would be (great|helpful)|confirmed?)\b[^?]{0,40}$/i

const SLOTS_LINE =
  "I release my slots a few days ahead around my hospital rota, so if nothing fits, message me with the date or time that works best, and I'll see if I can fit you in :)"

/* C1b: the thank-you after they reply YES to the booking confirmation. */
function confirmedText(p) {
  const thanks = p.name && p.name !== 'there' ? `Perfect, thank you ${p.name}!` : 'Perfect, thank you!'
  return `${thanks} I'm looking forward to speaking with you on ${W.ukWhen(p.call_at)}. If anything changes before then, just let me know :)`
}

/* B1: the booking link, sent as free text the moment they say yes. */
function bookingText(p) {
  const parent = p.role === 'parent'
  const who = parent && p.child ? `${p.child}'s` : 'your'
  return [
    parent
      ? `Amazing! Here's the link to book ${who} free strategy call. Just pick whichever day and time suits you best:`
      : "Amazing! Here's the link to book your free strategy call. Just pick whichever day and time suits you best, and make sure a parent or guardian is free then too, as it's a requirement for one to join the call:",
    W.BOOKING_URL,
    SLOTS_LINE,
  ].join('\n\n')
}

/* Template name and body values for a lead follow-up. */
function leadTemplate(p, tpl) {
  return p.role === 'parent' ? [`${tpl}_parent`, [p.name, p.child || 'your child']] : [`${tpl}_student`, [p.name]]
}

function scheduleLeadStep(phone, since, n) {
  return W.schedule({ kind: 'lead_followup', phone, since, step: n }, W.socialTime(Date.parse(since) + LEAD_STEPS[n].after, phone))
}

/* True when they (or Waleed, by hand) have messaged since `sinceIso`. */
function conversationLiveSince(person, sinceIso) {
  const since = Date.parse(sinceIso || 0)
  return [person.replied_at, person.manual_at].some((t) => t && Date.parse(t) > since)
}

/* ---------------- 1. Diagnostic lead ---------------- */

async function startLead(fields, email) {
  const phone = W.normalisePhone(fields.phone)
  if (!phone) return { skipped: 'no usable phone' }

  const existing = await W.getPerson(phone)
  if (existing && existing.opted_out) return { skipped: 'replied STOP' }
  /* A second diagnostic inside a day does not send a second opener, unless
     the first one never went (opener_failed, set below). */
  if (existing && existing.lead_at && Date.now() - Date.parse(existing.lead_at) < DAY && !existing.opener_failed) return { skipped: 'already messaged today' }
  /* 30 December 2026: the opener asks "would you be free for a call?", so it
     never goes to someone whose call is already in the diary, nor to a family
     that has already joined. Their diagnostic still reaches Waleed's phone
     through the lead alert. */
  if (existing && existing.call_status === 'booked' && Date.parse(existing.call_at) > Date.now()) return { skipped: 'call already booked' }
  if (existing && existing.call_status === 'joined') return { skipped: 'already joined' }
  if (email && (await W.isMember(email).catch(() => false))) return { skipped: 'already a member' }

  const role = String(fields.diag_taker) === 'parent' ? 'parent' : 'student'
  const name = W.firstName(fields.name) || 'there'
  const child = W.firstName(fields.diag_child_name)
  const subject = String(fields.diag_worry_subject || '').trim()
  const current = cleanGrade(fields.diag_current_grade)
  const target = cleanGrade(fields.diag_target_grade)
  const haveGrades = subject && GRADE.test(current) && GRADE.test(target) && current !== target
  /* The Optimiser profile means all five scores came back strong, so the
     "quite a few areas holding them back" sentence would not be true. */
  const strong = /optimiser/i.test(String(fields.diag_archetype || ''))

  const person = await W.savePerson(phone, {
    email: (email || '').toLowerCase(),
    name,
    role,
    child: child || '',
    lead_at: new Date().toISOString(),
    lead_sent: -1,
    lead_queued: -1,
    link_sent_at: '',
    /* A call that was cancelled, missed or held earlier no longer blocks the
       follow-ups or the yes-then-link step for this new diagnostic. */
    call_status: '',
  })

  const variant = haveGrades ? (strong ? '_strong' : '') : strong ? '_plain' : '_nogrades'
  const who = role === 'parent' ? [name, child || 'your child'] : [name]
  let sent
  try {
    sent = await W.sendTemplate(phone, `lead_open_${role}${variant}`, haveGrades ? [...who, current, subject, target] : who)
  } catch (e) {
    /* Marked so a retry is allowed to send it (see retryOpener below). */
    await W.savePerson(phone, { opener_failed: new Date().toISOString() }).catch(() => {})
    throw e
  }

  await scheduleLeadStep(phone, person.lead_at, 0)
  await W.savePerson(phone, { lead_queued: 0, opener_failed: '' })
  return sent
}

/* The opener was refused for a reason that passes (the provider was busy or
   rate-limiting). Queue another go in a few minutes instead of giving up and
   telling Waleed; api/wa-task.js keeps trying on a lengthening gap and only
   alerts him if every try fails. Returns false when it is not that kind of
   failure, so the caller reports it straight away. */
async function retryOpener(fields, email, err) {
  const phone = W.normalisePhone(fields && fields.phone)
  if (!phone || !W.transient(err)) return false
  await W.schedule({ kind: 'lead_open_retry', phone, email: String(email || '').toLowerCase(), attempt: 1 }, Date.now() + 3 * MIN)
  return true
}

async function runOpenerRetry(job) {
  const p = await W.getPerson(job.phone)
  if (!p || !p.opener_failed) return { skipped: 'the opener has gone since' }
  const sub = await W.mlSubscriber(job.email)
  if (!sub) return { skipped: 'no longer on the list' }
  return startLead(sub.fields || {}, String(sub.email || job.email).toLowerCase())
}

/* ---------------- 1b. Catch-up opener (31 December 2026) ---------------- */

/* Waleed's instruction on going live: anyone who took the diagnostic in the
   last week or so and has not booked a call or started a conversation gets
   the opener too. This says whether one MailerLite subscriber qualifies,
   and if not, why. `known` carries what only the caller can look up:
   { booked: Set of emails in "Call booked", members: Set of member emails,
     diaryEmails: Set, diaryPhones: [digits] } (the diary lists come from his
   calendar, because bookings made before 29 December never reached the site). */
async function catchUpStatus(sub, known = {}) {
  const f = (sub && sub.fields) || {}
  const email = String((sub && sub.email) || '').toLowerCase()
  const phone = W.normalisePhone(f.phone)
  if (!phone) return { send: false, why: 'no usable phone number' }
  if (/waleedahmad042|@alevelaccelerators\.com$/.test(email)) return { send: false, why: "Waleed's own test address" }
  if (known.booked && known.booked.has(email)) return { send: false, why: 'booked a call' }
  if (known.diaryEmails && known.diaryEmails.has(email)) return { send: false, why: 'has a call in the diary' }
  if ((known.diaryPhones || []).some((d) => d && d.slice(-9) === phone.slice(-9))) return { send: false, why: 'has a call in the diary' }
  if (known.members && known.members.has(email)) return { send: false, why: 'already a member' }
  const p = await W.getPerson(phone)
  if (p) {
    if (p.opted_out) return { send: false, why: 'replied STOP' }
    if (p.no_catchup) return { send: false, why: 'held back by Waleed' }
    if (p.call_status) return { send: false, why: 'booked a call' }
    if (p.replied_at || p.manual_at) return { send: false, why: 'already in a WhatsApp conversation' }
    if (p.wa_sent_at || Number(p.lead_sent ?? -1) >= 0) return { send: false, why: 'already messaged' }
  }
  return { send: true, phone }
}

/* One queued catch-up opener, run by QStash at its time. Everything is checked
   again at that moment, so someone who books or messages overnight is left alone. */
async function runCatchUp(job) {
  const sub = await W.mlSubscriber(job.email)
  if (!sub) return { skipped: 'no longer on the list' }
  const groups = (sub.groups || []).map((g) => String(g.id))
  const email = String(sub.email || '').toLowerCase()
  const status = await catchUpStatus(sub, {
    booked: new Set(groups.includes(W.CALL_BOOKED_GROUP) ? [email] : []),
    members: new Set(groups.includes(W.MEMBERS_GROUP) ? [email] : []),
  })
  if (!status.send) return { skipped: status.why }
  return startLead(sub.fields || {}, email)
}

/* ---------------- 2. Call booked ---------------- */

/* booking = { eventId, start (ISO), name, email, phone (raw), joinUrl, role, child } */
async function startBooking(b) {
  const phone = W.normalisePhone(b.phone)
  await W.markCallBooked(b.email, b.name, phone)
  if (!phone) {
    await W.push('Call booked (no phone)', `${b.name || b.email} booked ${W.ukWhen(b.start)}. No phone number, so no WhatsApp reminders.`)
    return { skipped: 'no phone' }
  }
  const prior = (await W.getPerson(phone)) || {}
  if (prior.opted_out) {
    await W.push(`Call booked: ${b.name || b.email}`, `${W.ukWhen(b.start)}. They replied STOP to WhatsApp before, so no WhatsApp reminders: remind them by email or phone.`)
    return { skipped: 'replied STOP' }
  }
  const role = b.role || prior.role || 'unknown'
  const person = await W.savePerson(phone, {
    email: (b.email || prior.email || '').toLowerCase(),
    name: W.firstName(b.name) || prior.name || 'there',
    role,
    child: b.child || prior.child || '',
    event: b.eventId,
    call_at: b.start,
    call_status: 'booked',
    booked_at: new Date().toISOString(),
    confirmed_at: '',
    join_url: b.joinUrl || '',
  })
  await W.linkBooking(b.eventId, phone)

  const when = W.ukWhen(b.start)
  const link = b.joinUrl || 'in your confirmation email from Zoom'
  /* Only the student version asks for a parent or guardian on the call. The
     "who's booking" question on the Zoom form is compulsory since 29 December
     2026; a booker with no answer on record still gets the student version,
     to be safe. */
  const template = role === 'parent' ? 'call_booked_parent' : 'call_booked_student'
  const params = [person.name, when, link]
  /* Waleed's ruling, 30 December 2026: if this is the first WhatsApp they
     have ever had from him (they booked straight from an email, the site or
     an ad), the confirmation opens "it's Dr Waleed from A-Level
     Accelerators". Anyone he has already messaged, or who has messaged him,
     gets the plain version. If Meta refuses the introduction version (not
     approved yet, or paused), the plain one goes instead, so a booking never
     goes unconfirmed. Only a refusal falls back: a network failure does not,
     because the first message may have gone. */
  const known = prior.wa_sent_at || prior.replied_at || prior.manual_at
  let confirmation
  if (known) confirmation = await W.sendTemplate(phone, template, params)
  else {
    try {
      confirmation = await W.sendTemplate(phone, template.replace('call_booked_', 'call_booked_intro_'), params)
    } catch (e) {
      if (!/failed 4\d\d/.test(String(e && e.message))) throw e
      confirmation = await W.sendTemplate(phone, template, params)
    }
  }

  const start = Date.parse(b.start)
  if (start - DAY > Date.now() + HOUR) await W.schedule({ kind: 'call_reminder_day', phone, event: b.eventId }, start - DAY)
  if (start - HOUR > Date.now() + 10 * MIN) await W.schedule({ kind: 'call_reminder_hour', phone, event: b.eventId }, start - HOUR)
  if (start - 15 * MIN > Date.now() + 5 * MIN) await W.schedule({ kind: 'call_reminder_15', phone, event: b.eventId }, start - 15 * MIN)
  await W.schedule({ kind: 'outcome_prompt', phone, event: b.eventId }, start + 40 * MIN)

  await W.push(
    `Call booked: ${person.name}${role !== 'unknown' ? ` (${role})` : ''}`,
    confirmation.skipped
      ? `${when}\nWhatsApp is switched off, so nothing was sent to +${phone}: no confirmation and no reminders. The booking itself was recorded.`
      : `${when}\nWhatsApp confirmation sent to +${phone}. Reminders are set for the day before, 1 hour before and 15 minutes before.`
  )
  return { booked: b.eventId }
}

async function cancelBooking(eventId) {
  const phone = await W.phoneForBooking(eventId)
  if (!phone) return { skipped: 'unknown booking' }
  const person = await W.getPerson(phone)
  if (!person || person.event !== eventId) return { skipped: 'superseded' }
  await W.savePerson(phone, { call_status: 'cancelled' })
  await W.push(`Call cancelled: ${person.name}`, `Their ${W.ukWhen(person.call_at)} slot was cancelled. Reminders stopped.`)
  return { cancelled: eventId }
}

/* ---------------- 3. After the call (Waleed taps a button) ---------------- */

async function recordOutcome(phone, eventId, outcome) {
  const person = await W.getPerson(phone)
  if (!person) return { skipped: 'unknown person' }
  if (eventId && person.event && person.event !== eventId) return { skipped: 'outcome for an older booking' }
  if (person.outcome_for === person.event) return { skipped: 'outcome already recorded' }
  const now = new Date().toISOString()

  if (outcome === 'noshow') {
    await W.savePerson(phone, { call_status: 'no_show', outcome_at: now, outcome_for: person.event })
    await W.sendTemplate(phone, 'call_missed', [person.name])
    await W.schedule({ kind: 'missed_followup', phone, since: now }, W.socialTime(Date.now() + 2 * DAY, phone))
    return { recorded: 'no_show' }
  }

  if (outcome === 'held' || outcome === 'joined') {
    await W.savePerson(phone, { call_status: outcome === 'joined' ? 'joined' : 'held', outcome_at: now, outcome_for: person.event })
    if (outcome === 'joined') {
      if (AUTO.welcome) await W.sendTemplate(phone, 'member_welcome', [person.name])
    } else if (AUTO.postCall) {
      /* An hour's gap so Waleed's own plan recap, if he sends one, lands first. */
      await W.schedule({ kind: 'post_call_thanks', phone, since: now }, W.socialTime(Date.now() + HOUR, phone))
      await W.schedule({ kind: 'post_call_checkin', phone, since: now }, W.socialTime(Date.now() + 2 * DAY, phone))
      await W.schedule({ kind: 'post_call_session', phone, since: now }, W.socialTime(Date.now() + 5 * DAY, phone))
    }
    if (AUTO.review && person.role === 'parent') await W.schedule({ kind: 'review_request', phone }, W.socialTime(Date.now() + DAY, phone))
    return { recorded: outcome }
  }
  return { skipped: `unknown outcome ${outcome}` }
}

/* ---------------- scheduled jobs (called by api/wa-task.js) ---------------- */

async function runJob(job) {
  /* A job due further ahead than QStash will hold was parked as a "defer":
     pass it on towards its real time (see schedule() in api/_wa.js). */
  if (job.kind === 'defer') return (await W.schedule(job.job, job.at)) && { deferred: job.job && job.job.kind }

  /* A catch-up opener is for someone the WhatsApp side has never seen, so it
     is handled before the "unknown person" check below. */
  if (job.kind === 'lead_catchup') return runCatchUp(job)
  if (job.kind === 'lead_open_retry') return runOpenerRetry(job)

  const phone = job.phone
  const p = await W.getPerson(phone)
  if (!p) return { skipped: 'unknown person' }
  if (p.opted_out) return { skipped: 'replied STOP' }
  const bookingCurrent = () => p.event === job.event && p.call_status === 'booked'
  const callTime = () => W.ukWhen(p.call_at).split(' at ')[1] || ''
  const joinLink = () => p.join_url || 'in your confirmation email from Zoom'
  const salesStillRelevant = async () =>
    p.call_status !== 'joined' && !conversationLiveSince(p, job.since) && !(p.email && (await W.isMember(p.email)))

  switch (job.kind) {
    case 'lead_followup': {
      const n = Number(job.step)
      const step = LEAD_STEPS[n]
      if (!step) return { skipped: 'unknown step' }
      if (p.lead_at !== job.since) return { skipped: 'a newer diagnostic restarted the sequence' }
      if (p.call_status || p.link_sent_at || conversationLiveSince(p, job.since)) return { skipped: 'replied, said yes or booked' }
      if (p.email && (await W.isMember(p.email))) return { skipped: 'already a member' }
      /* Queue the next step before sending this one, and remember both, so a
         retry after a failed send neither sends twice nor loses the chain. */
      if (n + 1 < LEAD_STEPS.length && !(Number(p.lead_queued) >= n + 1)) {
        await scheduleLeadStep(phone, job.since, n + 1)
        await W.savePerson(phone, { lead_queued: n + 1 })
      }
      if (Number(p.lead_sent) >= n) return { skipped: 'already sent' }
      const sent = await W.sendTemplate(phone, ...leadTemplate(p, step.tpl))
      await W.savePerson(phone, { lead_sent: n })
      return sent
    }

    case 'link_followup': {
      /* B2. They said yes and got the link, but have not booked. One reminder:
         free text if their 24 hour window is still open, else the first
         booking-button follow-up they have not already had. */
      if (p.call_status || (p.replied_at && Date.parse(p.replied_at) > Date.parse(job.since) + 60000) || p.manual_at) return { skipped: 'booked or talking' }
      if (p.email && (await W.isMember(p.email))) return { skipped: 'already a member' }
      if (Date.now() - Date.parse(job.since) < 23.5 * HOUR) {
        return W.sendText(phone, `Hi ${p.name}, did you manage to find a time for the call? Here's the link again in case it got buried:\n\n${W.BOOKING_URL}`)
      }
      const unused = [3, 4, 5].find((i) => i > Number(p.lead_sent ?? -1))
      if (unused === undefined) return { skipped: 'every booking follow-up already sent' }
      return W.sendTemplate(phone, ...leadTemplate(p, LEAD_STEPS[unused].tpl))
    }

    case 'call_reminder_day':
      if (!bookingCurrent()) return { skipped: 'booking changed' }
      return W.sendTemplate(phone, 'call_remind_day', [p.name, callTime(), joinLink()])

    case 'call_reminder_hour':
      if (!bookingCurrent()) return { skipped: 'booking changed' }
      return W.sendTemplate(phone, 'call_remind_hour', [p.name, callTime(), joinLink()])

    case 'call_reminder_15':
      if (!bookingCurrent()) return { skipped: 'booking changed' }
      return W.sendTemplate(phone, 'call_remind_15', [p.name, joinLink()])

    case 'outcome_prompt':
      if (!bookingCurrent()) return { skipped: 'booking changed' }
      /* The buttons only exist to start WhatsApp follow-ups, so there is
         nothing to ask while this person cannot be messaged. */
      if (!W.canSend(phone)) return { skipped: 'whatsapp switched off' }
      await W.push(
        `How did the call with ${p.name} go?`,
        `${W.ukWhen(p.call_at)}${p.role !== 'unknown' ? `, ${p.role}` : ''}${p.child ? `, child ${p.child}` : ''}. Tap one. No-show sends them the "sorry we missed each other" message; Held and Joined just record it, and you message them yourself.`,
        [
          { label: 'Held', url: W.outcomeUrl(phone, job.event, 'held') },
          { label: 'No-show', url: W.outcomeUrl(phone, job.event, 'noshow') },
          { label: 'Joined', url: W.outcomeUrl(phone, job.event, 'joined') },
        ]
      )
      return { prompted: true }

    case 'missed_followup':
      if (p.call_status !== 'no_show' || conversationLiveSince(p, job.since)) return { skipped: 'rebooked or replied' }
      return W.sendTemplate(phone, 'call_missed_followup', [p.name])

    case 'post_call_thanks':
      if (!AUTO.postCall || !(await salesStillRelevant())) return { skipped: 'switched off, joined or talking' }
      return W.sendTemplate(phone, 'post_call_thanks', [p.name])

    case 'post_call_checkin':
      if (!AUTO.postCall || !(await salesStillRelevant())) return { skipped: 'switched off, joined or talking' }
      return W.sendTemplate(phone, 'post_call_checkin', [p.name])

    case 'post_call_session':
      if (!AUTO.postCall || !(await salesStillRelevant())) return { skipped: 'switched off, joined or talking' }
      return p.role === 'parent'
        ? W.sendTemplate(phone, 'post_call_session_parent', [p.name, p.child || 'your child'])
        : W.sendTemplate(phone, 'post_call_session_student', [p.name])

    case 'review_request':
      if (!AUTO.review || p.role !== 'parent' || p.review_asked_at) return { skipped: 'switched off, not a parent, or already asked' }
      await W.savePerson(phone, { review_asked_at: new Date().toISOString() })
      return W.sendTemplate(phone, 'review_request_parent', [p.name])

    default:
      return { skipped: `unknown job ${job.kind}` }
  }
}

/* ---------------- inbound (called by api/wa-inbound.js) ---------------- */

/* fromThem: true for their message, false for one Waleed typed in the app
   (coexistence echoes). Either way the conversation is live. */
async function recordInbound(phoneRaw, fromThem, text) {
  const phone = W.normalisePhone(phoneRaw)
  if (!phone) return
  const p = await W.getPerson(phone)
  if (!p) return
  const now = new Date().toISOString()
  /* STOP (or unsubscribe) switches every automated message off for them, for good. */
  if (fromThem && /^\s*(stop|unsubscribe)\b/i.test(text || '')) {
    await W.savePerson(phone, { opted_out: now, replied_at: now })
    await W.push(`WhatsApp STOP: ${p.name}`, 'They replied STOP, so the automated messages are off for them. You can still message them yourself if they ask.')
    return
  }
  await W.savePerson(phone, fromThem ? { replied_at: now } : { manual_at: now })
  if (!fromThem) return
  const saidYes = YES.test(text || '')
  const family = p.role === 'parent' && p.child ? `Parent of ${p.child}. ` : ''

  /* The setter step (28 December 2026): a lead who answers yes to the opener
     or to any follow-up, by the button or in their own words, gets the
     booking link at once, without Waleed. Anything else they write goes to
     his phone so he can answer it himself. */
  if (saidYes && p.lead_at && !p.call_status && !p.link_sent_at) {
    await W.savePerson(phone, { link_sent_at: now })
    await W.sendText(phone, bookingText(p))
    await W.schedule({ kind: 'link_followup', phone, since: now }, W.socialTime(Date.now() + 20 * HOUR, phone))
    await W.push(`${p.name} said yes`, `${family}The booking link went to them on WhatsApp. No need to call unless they don't book.`)
    return
  }

  /* YES to the booking confirmation gets a short thank-you back, once per
     booking (Waleed, 30 December 2026: silence after "please reply YES" felt
     broken). Free text, which WhatsApp allows because they have just
     messaged. Skipped once the call has started, and whenever Waleed has
     typed to them himself since they booked, because then the yes is an
     answer to him. */
  const talkingToHim = Date.parse(p.manual_at || 0) > Date.parse(p.booked_at || 0)
  if (saidYes && p.call_status === 'booked' && !p.confirmed_at && Date.parse(p.call_at) > Date.now() && !talkingToHim) {
    await W.savePerson(phone, { confirmed_at: now })
    try {
      await W.sendText(phone, confirmedText(p))
    } catch (e) {
      await W.problem('reply to a booking YES', e)
    }
    return
  }

  /* A4 asked them to reply 1, 2 or 3 and promised Waleed's own answer. */
  const pick = /^\s*([123])\s*[.)]?\s*$/.exec(text || '')
  if (pick && Number(p.lead_sent) >= QUESTION_STEP && !p.call_status) {
    await W.push(`${p.name} answered ${pick[1]}`, `${family}"${QUESTION_OPTIONS[pick[1]]}". They are waiting for you to tell them where you'd start.`)
    return
  }

  /* A repeat YES to a booking they have already confirmed needs no push. Any
     other reply does, including a yes that nothing above answered, so no
     reply is ever dropped in silence. */
  const repeatYes = saidYes && p.call_status === 'booked' && p.confirmed_at
  if (!repeatYes) await W.push(`WhatsApp reply: ${p.name}`, String(text || '(media message)').slice(0, 300))
}

module.exports = { catchUpStatus, runCatchUp, retryOpener, startLead, startBooking, cancelBooking, recordOutcome, runJob, recordInbound, LEAD_STEPS, AUTO }

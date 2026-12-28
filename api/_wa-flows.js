/*
 * WhatsApp automation: the journeys (17 December 2026).
 *
 * Every message is a pre-approved WhatsApp template whose wording lives in
 * content/whatsapp/templates.json (the source of truth, submitted to Meta by
 * scripts/whatsapp/templates.py). This file only decides WHO gets WHICH
 * template WHEN, and checks, at the moment of sending, that it still makes
 * sense (they have not replied, booked, cancelled or joined).
 *
 * Journeys:
 *   1. Diagnostic lead   -> instant opener (their grades + "what made you do
 *                           the diagnostic?") -> 24h later, if no reply and no
 *                           booking, one nudge with the booking button.
 *   2. Call booked       -> instant confirmation (reply YES) -> reminder the
 *                           day before -> reminder 1 hour before -> 40 minutes
 *                           after the start, a push to Waleed with three
 *                           buttons: Held / No-show / Joined.
 *   3. After the call    -> Held: thank you + programme link, check-in after 2
 *                           days, next-session invite after 5 days; stops the
 *                           moment they reply or join. No-show: rebook now and
 *                           once more after 2 days. Joined: welcome.
 *                           Parents who were on a call also get ONE honest
 *                           Trustpilot review request the next day, whatever
 *                           they decided (Trustpilot's invite-everyone rule;
 *                           never to students, who are under 18).
 * A reply from them, or a message Waleed types himself in the app, stops the
 * automated nudges for that person: the conversation is live, he takes over.
 */

const W = require('./_wa')

const HOUR = 3600 * 1000
const DAY = 24 * HOUR

const GRADE = /^(A\*|[A-EU])$/i
const cleanGrade = (g) => String(g || '').trim().toUpperCase().replace('STAR', '*')

/* "Yes", "yes please", "yeah that would be great", "sure", "ok", the quick
   reply button. Deliberately loose at the start and strict about length, so a
   long message that happens to open with "yes, but..." still reaches Waleed. */
const YES = /^\s*(yes|yep|yeah|yup|sure|ok(ay)?|please|definitely|absolutely|sounds good|that would be (great|helpful)|confirmed?)\b[^?]{0,40}$/i

function bookingText(p) {
  const who = p.role === 'parent' && p.child ? `${p.child}'s` : 'your'
  return [
    `Brilliant! Here's the link to book ${who} free strategy call. Just pick whichever day and time suits you best:`,
    W.BOOKING_URL,
    p.role === 'parent'
      ? 'I release my slots a few days ahead around my hospital rota, so if nothing fits, check back in a day or two.'
      : 'If a parent can join for the last 10 minutes, even better. I release my slots a few days ahead around my hospital rota, so if nothing fits, check back in a day or two.',
  ].join('\n\n')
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
  if (existing && existing.lead_at && Date.now() - Date.parse(existing.lead_at) < DAY) return { skipped: 'already messaged today' }

  const role = String(fields.diag_taker) === 'parent' ? 'parent' : 'student'
  const name = W.firstName(fields.name) || 'there'
  const child = W.firstName(fields.diag_child_name)
  const subject = String(fields.diag_worry_subject || '').trim()
  const current = cleanGrade(fields.diag_current_grade)
  const target = cleanGrade(fields.diag_target_grade)
  const haveGrades = subject && GRADE.test(current) && GRADE.test(target) && current !== target

  const person = await W.savePerson(phone, {
    email: (email || '').toLowerCase(),
    name,
    role,
    child: child || '',
    lead_at: new Date().toISOString(),
  })

  let sent
  if (role === 'parent') {
    sent = haveGrades
      ? await W.sendTemplate(phone, 'lead_report_parent', [name, child || 'your child', current, subject, target])
      : await W.sendTemplate(phone, 'lead_report_parent_short', [name, child || 'your child'])
  } else {
    sent = haveGrades
      ? await W.sendTemplate(phone, 'lead_report_student', [name, current, subject, target])
      : await W.sendTemplate(phone, 'lead_report_student_short', [name])
  }
  await W.schedule({ kind: 'lead_nudge', phone, since: person.lead_at }, W.socialTime(Date.now() + DAY))
  return sent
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
    join_url: b.joinUrl || '',
  })
  await W.linkBooking(b.eventId, phone)

  const when = W.ukWhen(b.start)
  const link = b.joinUrl || 'in your confirmation email from Zoom'
  await W.sendTemplate(phone, 'call_confirmed', [person.name, when, link])

  const start = Date.parse(b.start)
  if (start - DAY > Date.now() + HOUR) await W.schedule({ kind: 'call_reminder_day', phone, event: b.eventId }, start - DAY)
  if (start - HOUR > Date.now() + 10 * 60 * 1000) await W.schedule({ kind: 'call_reminder_hour', phone, event: b.eventId }, start - HOUR)
  await W.schedule({ kind: 'outcome_prompt', phone, event: b.eventId }, start + 40 * 60 * 1000)

  await W.push(
    `Call booked: ${person.name}${role !== 'unknown' ? ` (${role})` : ''}`,
    `${when}\nWhatsApp confirmation sent to +${phone}. Reminders are set for the day before and 1 hour before.`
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
    await W.schedule({ kind: 'missed_followup', phone, since: now }, W.socialTime(Date.now() + 2 * DAY))
    return { recorded: 'no_show' }
  }

  if (outcome === 'held' || outcome === 'joined') {
    await W.savePerson(phone, { call_status: outcome === 'joined' ? 'joined' : 'held', outcome_at: now, outcome_for: person.event })
    if (outcome === 'joined') {
      await W.sendTemplate(phone, 'member_welcome', [person.name])
    } else {
      /* An hour's gap so Waleed's own plan recap, if he sends one, lands first. */
      await W.schedule({ kind: 'post_call_thanks', phone, since: now }, W.socialTime(Date.now() + HOUR))
      await W.schedule({ kind: 'post_call_checkin', phone, since: now }, W.socialTime(Date.now() + 2 * DAY))
      await W.schedule({ kind: 'post_call_session', phone, since: now }, W.socialTime(Date.now() + 5 * DAY))
    }
    if (person.role === 'parent') await W.schedule({ kind: 'review_request', phone }, W.socialTime(Date.now() + DAY))
    return { recorded: outcome }
  }
  return { skipped: `unknown outcome ${outcome}` }
}

/* ---------------- scheduled jobs (called by api/wa-task.js) ---------------- */

async function runJob(job) {
  const phone = job.phone
  const p = await W.getPerson(phone)
  if (!p) return { skipped: 'unknown person' }
  if (p.opted_out) return { skipped: 'replied STOP' }
  const bookingCurrent = () => p.event === job.event && p.call_status === 'booked'
  const salesStillRelevant = async () =>
    p.call_status !== 'joined' && !conversationLiveSince(p, job.since) && !(p.email && (await W.isMember(p.email)))

  switch (job.kind) {
    case 'lead_nudge':
      if (p.call_status || conversationLiveSince(p, job.since)) return { skipped: 'replied or booked' }
      if (p.email && (await W.isMember(p.email))) return { skipped: 'already a member' }
      return p.role === 'parent'
        ? W.sendTemplate(phone, 'lead_nudge_parent', [p.name, p.child || 'your child'])
        : W.sendTemplate(phone, 'lead_nudge_student', [p.name])

    case 'link_followup': {
      /* They said yes and got the link, but have not booked. One reminder:
         free text if their 24 hour window is still open, else the template. */
      if (p.call_status || (p.replied_at && Date.parse(p.replied_at) > Date.parse(job.since) + 60000) || p.manual_at) return { skipped: 'booked or talking' }
      if (p.email && (await W.isMember(p.email))) return { skipped: 'already a member' }
      if (Date.now() - Date.parse(job.since) < 23.5 * HOUR) {
        return W.sendText(phone, `Hi ${p.name}, did you manage to find a time for the call? Here's the link again in case it got buried:\n\n${W.BOOKING_URL}`)
      }
      return p.role === 'parent'
        ? W.sendTemplate(phone, 'lead_nudge_parent', [p.name, p.child || 'your child'])
        : W.sendTemplate(phone, 'lead_nudge_student', [p.name])
    }

    case 'call_reminder_day':
      if (!bookingCurrent()) return { skipped: 'booking changed' }
      return W.sendTemplate(phone, 'call_reminder_tomorrow', [p.name, W.ukWhen(p.call_at).split(' at ')[1] || '', p.join_url || 'in your confirmation email from Zoom'])

    case 'call_reminder_hour':
      if (!bookingCurrent()) return { skipped: 'booking changed' }
      return W.sendTemplate(phone, 'call_reminder_hour', [p.name, W.ukWhen(p.call_at).split(' at ')[1] || '', p.join_url || 'in your confirmation email from Zoom'])

    case 'outcome_prompt':
      if (!bookingCurrent()) return { skipped: 'booking changed' }
      await W.push(
        `How did the call with ${p.name} go?`,
        `${W.ukWhen(p.call_at)}${p.role !== 'unknown' ? `, ${p.role}` : ''}${p.child ? `, child ${p.child}` : ''}. Tap one: it starts the right WhatsApp follow-ups.`,
        [
          `http, Held, ${W.outcomeUrl(phone, job.event, 'held')}, method=POST, clear=true`,
          `http, No-show, ${W.outcomeUrl(phone, job.event, 'noshow')}, method=POST, clear=true`,
          `http, Joined, ${W.outcomeUrl(phone, job.event, 'joined')}, method=POST, clear=true`,
        ]
      )
      return { prompted: true }

    case 'missed_followup':
      if (p.call_status !== 'no_show' || conversationLiveSince(p, job.since)) return { skipped: 'rebooked or replied' }
      return W.sendTemplate(phone, 'call_missed_followup', [p.name])

    case 'post_call_thanks':
      if (!(await salesStillRelevant())) return { skipped: 'joined or talking' }
      return W.sendTemplate(phone, 'post_call_thanks', [p.name])

    case 'post_call_checkin':
      if (!(await salesStillRelevant())) return { skipped: 'joined or talking' }
      return W.sendTemplate(phone, 'post_call_checkin', [p.name])

    case 'post_call_session':
      if (!(await salesStillRelevant())) return { skipped: 'joined or talking' }
      return p.role === 'parent'
        ? W.sendTemplate(phone, 'post_call_session_parent', [p.name, p.child || 'your child'])
        : W.sendTemplate(phone, 'post_call_session_student', [p.name])

    case 'review_request':
      if (p.role !== 'parent' || p.review_asked_at) return { skipped: 'not a parent, or already asked' }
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

  /* The setter step (28 December 2026): a lead who answers yes to the opener
     ("would that be helpful?"), by the button or in their own words, gets the
     booking link at once, without Waleed. Anything else they write goes to
     his phone so he can answer it himself. */
  if (saidYes && p.lead_at && !p.call_status && !p.link_sent_at) {
    await W.savePerson(phone, { link_sent_at: now })
    await W.sendText(phone, bookingText(p))
    await W.schedule({ kind: 'link_followup', phone, since: now }, W.socialTime(Date.now() + 20 * HOUR))
    await W.push(`${p.name} said yes`, `${p.role === 'parent' && p.child ? `Parent of ${p.child}. ` : ''}The booking link went to them on WhatsApp. No need to call unless they don't book.`)
    return
  }
  /* "YES" to a booking confirmation needs no push; any other reply does. */
  if (!saidYes) await W.push(`WhatsApp reply: ${p.name}`, String(text || '(media message)').slice(0, 300))
}

module.exports = { startLead, startBooking, cancelBooking, recordOutcome, runJob, recordInbound }

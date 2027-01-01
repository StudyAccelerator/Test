/*
 * WhatsApp automation: shared helpers (17 December 2026, Waleed's brief).
 *
 * The underscore prefix keeps this file from becoming an endpoint; the four
 * functions that use it are api/zoom-booking.js, api/wa-task.js,
 * api/wa-outcome.js and api/wa-inbound.js, plus the diagnostic hook in
 * api/lead-alert.js. Plain CommonJS for the same reason as lead-alert.js.
 *
 * How it fits together (full runbook: content/whatsapp/README.md):
 *   - WhatsApp is sent through the WhatsApp Business Platform (Cloud API) on
 *     Waleed's business number, connected in COEXISTENCE mode through
 *     360dialog, so he keeps chatting in the WhatsApp Business app on his
 *     phone while these functions send the automated, pre-approved templates.
 *   - Delays (4 hours later, day 10, 15 minutes before the call) are Upstash QStash
 *     messages that call api/wa-task.js back at the right moment.
 *   - State per person lives in Upstash Redis, keyed by phone number, so an
 *     inbound reply (which only carries the phone) can stop the automated
 *     nudges for that person.
 *
 * NOTHING SENDS until WA_ENABLED is "yes" in the Vercel environment. Every
 * secret is a Vercel environment variable, never in this repo:
 *   WA_ENABLED            yes | anything else (off)
 *   WA_PROVIDER           360dialog (default) | meta
 *   WA_API_KEY            360dialog API key, or the Meta system-user token
 *   WA_PHONE_ID           Meta phone number id (only for WA_PROVIDER=meta)
 *   WA_SECRET             long random string guarding our own callback URLs
 *   QSTASH_TOKEN          Upstash QStash token
 *   QSTASH_URL            optional; without it the default address is tried, then the EU one
 *   UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN   Upstash Redis
 *   ZOOM_WEBHOOK_SECRET   the Zoom Marketplace app's secret token
 */

const { readFileSync } = require('fs')
const { join } = require('path')

const SITE = 'https://alevelaccelerators.com'
const BOOKING_URL = 'https://scheduler.zoom.us/dr-waleed-ahmad/academic-strategy-call'
const OFFER_URL = `${SITE}/academy`
const TRUSTPILOT_URL = 'https://www.trustpilot.com/evaluate/alevelaccelerators.com'
/* Waleed's phone alerts (ntfy.sh). Two channels since 1 January 2027, on his
   ask, because sign-ups were getting buried under booking and message notes:
     leads: every sign-up, callback request and any sign-up that failed to save
     ops:   bookings, cancellations, WhatsApp replies and automation problems
   The topic names are the only secret, so keep them long and random. While
   NTFY_SPLIT is false everything lands on the leads topic. It went true on
   1 January 2027, the evening he confirmed he had added the second channel in
   the ntfy app; set it back to false if he ever drops that channel, or the
   booking and problem alerts go somewhere he is not looking. */
const NTFY_LEADS = 'ala-leads-8f4c2e91b7d3a650'
const NTFY_OPS = 'ala-ops-434c871e5ff2b120e2fd25e8'
const NTFY_SPLIT = true
const MEMBERS_GROUP = '202397742297777684' // "Top 1% Academy members"
const CALL_BOOKED_GROUP = '196991165925426849' // "Call booked"
const LANG = 'en_GB'

const env = (k, d = '') => (process.env[k] || d).trim()
const enabled = () => env('WA_ENABLED') === 'yes'

/* Test mode (29 December 2026). WA_TEST_NUMBERS is a comma-separated list of
   phone numbers that receive messages even while WA_ENABLED is absent, so
   Waleed can run the whole journey on his own phone before any real lead
   gets a message. Once WA_ENABLED is yes the list no longer matters. */
const testNumbers = () => env('WA_TEST_NUMBERS').split(',').map(normalisePhone).filter(Boolean)
const canSend = (phone) => enabled() || (!!normalisePhone(phone) && testNumbers().includes(normalisePhone(phone)))

/* ---------- small utilities ---------- */

function firstName(full) {
  const s = String(full || '').trim()
  if (!s) return ''
  const first = s.split(/\s+/)[0]
  /* A name typed all in capitals or all in lower case ("WALEED", "mary-ann")
     is tidied to "Waleed", "Mary-Ann". Mixed case ("McKenzie") and two-letter
     initials ("AJ") are left exactly as typed. */
  const shouting = first.length > 2 && first === first.toUpperCase()
  if (shouting || first === first.toLowerCase())
    return first.toLowerCase().replace(/(^|[-'])(\p{L})/gu, (m, sep, ch) => sep + ch.toUpperCase())
  return first
}

/* Digits only, international, no plus: what the Cloud API wants in "to" and
   what we key Redis on. UK 07... becomes 447...; anything already carrying a
   country code is kept. Returns '' for anything that cannot be a number. */
function normalisePhone(raw) {
  let s = String(raw || '').trim().replace(/[\s().\-‐-―]/g, '')
  if (!s) return ''
  if (s.startsWith('00')) s = s.slice(2)
  else if (s.startsWith('+')) s = s.slice(1)
  else if (s.startsWith('0')) s = `44${s.slice(1)}`
  else if (s.startsWith('7') && s.length === 10) s = `44${s}`
  if (s.startsWith('440')) s = `44${s.slice(3)}`
  if (!/^\d{8,15}$/.test(s)) return ''
  return s
}

/* "Monday 21 December at 7pm", in UK time. */
function ukWhen(iso) {
  const d = new Date(iso)
  if (isNaN(d)) return ''
  const day = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/London' }).format(d)
  const parts = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Europe/London' })
    .formatToParts(d)
    .reduce((a, p) => ({ ...a, [p.type]: p.value }), {})
  const time = `${parts.hour}${parts.minute === '00' ? '' : `:${parts.minute}`}${String(parts.dayPeriod || '').toLowerCase()}`
  return `${day.replace(',', '')} at ${time}`
}

function ukHour(d) {
  return Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Europe/London' }).format(d))
}

/* Automated nudges only land between 9am and 8pm UK. Anything outside is
   moved to the next morning (or the same morning if it is before 9).

   With a `key` (the person's phone) a moved message lands somewhere in the
   half hour from 9:30 to 10:00, at a fixed point per person, instead of all of
   them firing in the same second at 9:30. Added 1 January 2027 after two
   overnight follow-ups went out together at 9:30:00 and the provider refused
   one with "too many requests". */
function spreadMs(key) {
  const digits = String(key || '').replace(/\D/g, '')
  return digits ? (Number(digits.slice(-7)) % 1800) * 1000 : 0
}

function socialTime(when, key) {
  const d = new Date(when)
  const h = ukHour(d)
  if (h >= 9 && h < 20) return d
  const next = new Date(d)
  if (h >= 20) next.setUTCDate(next.getUTCDate() + 1)
  /* 9:30 UK: find the UTC hour for 9 in London on that day (GMT or BST). */
  const probe = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth(), next.getUTCDate(), 9, 30))
  const offset = ukHour(probe) - 9
  probe.setUTCHours(9 - offset, 30, 0, 0)
  return new Date(probe.getTime() + spreadMs(key))
}

/* ---------- MailerLite (key in Vercel as ML_API_KEY, never in the code) ---------- */

function mailerliteKey() {
  /* 30 December 2026: the key lives ONLY in Vercel (ML_API_KEY). It used to be
     read from lib/mailerlite.ts, which shipped it to every visitor's browser. */
  const key = (process.env.ML_API_KEY || '').trim()
  if (key) return key
  throw new Error('ML_API_KEY is not saved in Vercel (Settings, Environment Variables)')
}

async function ml(path, init = {}) {
  const r = await fetch(`https://connect.mailerlite.com/api/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${mailerliteKey()}`, 'Content-Type': 'application/json', Accept: 'application/json', ...(init.headers || {}) },
  })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`MailerLite ${path} ${r.status}`)
  return r.status === 204 ? {} : r.json()
}

async function mlSubscriber(email) {
  if (!email) return null
  const r = await ml(`subscribers/${encodeURIComponent(email)}`)
  return r && r.data ? r.data : null
}

/* A failed lookup counts as "not a member": better that a member gets one
   stray nudge than that a MailerLite hiccup silently ends someone's sequence. */
async function isMember(email) {
  try {
    const s = await mlSubscriber(email)
    return !!(s && (s.groups || []).some((g) => String(g.id) === MEMBERS_GROUP))
  } catch (e) {
    console.error('MailerLite member check failed', e)
    return false
  }
}

/* Upsert the booker into MailerLite's "Call booked" group, so the HQ Lead
   CRM sees the booking. Never fails the caller. */
async function markCallBooked(email, name, phoneE164) {
  if (!email) return
  try {
    const fields = { name: firstName(name) }
    if (phoneE164) fields.phone = `+${phoneE164}`
    await ml('subscribers', { method: 'POST', body: JSON.stringify({ email, fields, groups: [CALL_BOOKED_GROUP] }) })
  } catch (e) {
    console.error('MailerLite call-booked upsert failed', e)
  }
}

/* ---------- Upstash Redis: one JSON record per phone ---------- */

async function redis(cmd) {
  const url = env('UPSTASH_REDIS_REST_URL')
  const token = env('UPSTASH_REDIS_REST_TOKEN')
  if (!url || !token) throw new Error('Upstash Redis is not configured')
  const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(cmd) })
  if (!r.ok) throw new Error(`Redis ${cmd[0]} ${r.status}`)
  return (await r.json()).result
}

async function getPerson(phone) {
  const raw = await redis(['GET', `wa:${phone}`])
  return raw ? JSON.parse(raw) : null
}

/* Shallow merge, kept for 400 days (a Year 12 lead can still be live in Year 13). */
async function savePerson(phone, patch) {
  const current = (await getPerson(phone)) || { phone }
  const next = { ...current, ...patch, phone, updated: new Date().toISOString() }
  await redis(['SET', `wa:${phone}`, JSON.stringify(next), 'EX', String(400 * 24 * 3600)])
  return next
}

/* Booking id to phone, so a Zoom cancellation can find the person. */
async function linkBooking(eventId, phone) {
  if (eventId) await redis(['SET', `wa:event:${eventId}`, phone, 'EX', String(60 * 24 * 3600)])
}
async function phoneForBooking(eventId) {
  return eventId ? redis(['GET', `wa:event:${eventId}`]) : null
}

/* ---------- QStash: call api/wa-task.js back later ---------- */

function taskUrl() {
  return `${SITE}/api/wa-task/?token=${encodeURIComponent(env('WA_SECRET'))}`
}

/* job = { kind, phone, ...extra }. at = Date or ISO. Past times run now.

   Two safeguards added 28 December 2026:
   - QStash only holds a message for a limited time on the free plan, so a
     job due more than 6 days ahead (the day 10 follow-up, a call booked well
     in advance) is parked as a "defer" job that re-schedules itself when it
     fires (runJob in api/_wa-flows.js), hopping towards the real time.
   - Waleed's QStash account sits in the EU region, whose address differs from
     the default. With no QSTASH_URL set, a refused publish is retried once
     against the EU address before giving up. */
const QSTASH_DEFAULT = 'https://qstash.upstash.io'
const QSTASH_EU = 'https://qstash-eu-central-1.upstash.io'
const MAX_HOLD_SECONDS = 6 * 24 * 3600

async function schedule(job, at) {
  const token = env('QSTASH_TOKEN')
  if (!token) throw new Error('QStash is not configured')
  const now = Math.floor(Date.now() / 1000)
  let notBefore = Math.max(Math.floor(new Date(at).getTime() / 1000), now)
  let payload = job
  if (notBefore - now > MAX_HOLD_SECONDS) {
    payload = { kind: 'defer', phone: job.phone, job, at: new Date(at).toISOString() }
    notBefore = now + MAX_HOLD_SECONDS
  }
  const publish = (base) =>
    fetch(`${base}/v2/publish/${taskUrl()}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Upstash-Not-Before': String(notBefore), 'Upstash-Retries': '2' },
      body: JSON.stringify(payload),
    })
  const configured = env('QSTASH_URL')
  let r = await publish(configured || QSTASH_DEFAULT)
  if (!r.ok && !configured) {
    const first = `${r.status}: ${await r.text()}`
    r = await publish(QSTASH_EU)
    if (!r.ok) throw new Error(`QStash publish failed. Default address ${first}. EU address ${r.status}: ${await r.text()}`)
    return true
  }
  if (!r.ok) throw new Error(`QStash publish ${r.status}: ${await r.text()}`)
  return true
}

/* ---------- sending a template ---------- */

/* Stamp the person the moment a real message has gone to them (30 December
   2026). A lead captured while WhatsApp was off has no stamp, so the booking
   confirmation knows it would be their first message and introduces Waleed.
   Never lets a storage hiccup undo a message that has already been sent. */
async function markSent(phone) {
  try {
    await savePerson(phone, { wa_sent_at: new Date().toISOString() })
  } catch (e) {
    console.error('wa markSent failed', e)
  }
}

/* A refusal that is about timing, not about the message: the provider is
   busy or rate-limiting (429) or having a wobble (5xx). These are worth trying
   again later; a 4xx about the template or the number is not. */
const transient = (e) => / failed (429|500|502|503|504):/.test(String((e && e.message) || e))

const pause = (ms) => new Promise((r) => setTimeout(r, ms))

/* One POST to the provider's messages endpoint. A 429 gets one more go after
   a short wait before it counts as a failure; anything slower than that is
   handled by the caller re-queueing the whole job (api/wa-task.js). */
async function postMessage(message, label) {
  const provider = env('WA_PROVIDER', '360dialog')
  const url = provider === 'meta' ? `https://graph.facebook.com/v21.0/${env('WA_PHONE_ID')}/messages` : 'https://waba-v2.360dialog.io/messages'
  const headers = provider === 'meta' ? { Authorization: `Bearer ${env('WA_API_KEY')}` } : { 'D360-API-KEY': env('WA_API_KEY') }
  const send = () => fetch(url, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(message) })
  let r = await send()
  if (r.status === 429) {
    await pause(1500)
    r = await send()
  }
  const what = message.type === 'template' ? message.template.name : 'free text'
  let id = ''
  if (r.ok) {
    try {
      const out = await r.json()
      id = String((out && out.messages && out.messages[0] && out.messages[0].id) || '')
    } catch (e) {
      /* accepted, but no id to follow: the send still counts */
    }
  }
  await logSend(what, r.status, id)
  if (!r.ok) throw new Error(`${label} failed ${r.status}: ${await r.text()}`)
  if (id) await rememberMessage(id, what, message.to)
}

/* A line per send attempt: which message and the provider's answer, never who
   it went to. It is what lets the status page answer "is it actually
   sending?" with numbers (1 January 2027). Never fails a send. */
async function logSend(what, status, id) {
  try {
    await redis(['LPUSH', 'wa:sendlog', JSON.stringify({ t: Date.now(), what, status, id: id || undefined })])
    await redis(['LTRIM', 'wa:sendlog', '0', '499'])
  } catch (e) {
    console.error('send log failed', e)
  }
}

async function sendHealth() {
  try {
    const rows = ((await redis(['LRANGE', 'wa:sendlog', '0', '499'])) || []).map((x) => JSON.parse(x))
    const day = rows.filter((x) => x.t > Date.now() - 24 * 3600 * 1000)
    const sent = day.filter((x) => x.status >= 200 && x.status < 300)
    const refused = day.filter((x) => !(x.status >= 200 && x.status < 300))
    const by = {}
    for (const x of sent) by[x.what] = (by[x.what] || 0) + 1
    return {
      sent_last_24_hours: sent.length,
      refused_last_24_hours: refused.length,
      last_refusal: refused[0] ? `${new Date(refused[0].t).toISOString().slice(0, 16).replace('T', ' ')} UTC, ${refused[0].what}, provider answered ${refused[0].status}` : 'none',
      sent_by_message: by,
    }
  } catch (e) {
    return { error: 'could not read the send log' }
  }
}

/* ---------- delivery receipts (1 January 2027) ----------

   The provider answering 200 only means it ACCEPTED a message. Whether it
   reached the phone comes back later, as a "status" on the inbound webhook:
   sent, delivered, read, or failed with Meta's reason. Until this date the
   site threw those away, so a message Meta declined to deliver, or a number
   that is not on WhatsApp, looked exactly like a success. Meta's own
   dashboard showed a few of each in the first two days.

   Each accepted message gets a small hash (wa:msg:<id>) holding what it was
   and who it went to; each receipt is written into that hash with HSETNX, so
   two receipts landing together cannot overwrite each other and a repeated
   one is counted once. Nothing here touches the person's own record: the
   receipts arrive in the same second as the flow is saving it. */

const MSG_TTL = String(30 * 24 * 3600)
const RECEIPTS = ['sent', 'delivered', 'read', 'failed']

async function rememberMessage(id, what, phone) {
  try {
    await redis(['HSET', `wa:msg:${id}`, 'what', what, 'phone', String(phone || ''), 't', String(Date.now())])
    await redis(['EXPIRE', `wa:msg:${id}`, MSG_TTL])
  } catch (e) {
    console.error('message log failed', e)
  }
}

/* Meta's reasons, in words Waleed can act on. */
const WHY_NOT = {
  131026: { why: 'WhatsApp could not deliver to this number. Meta lists three causes: the number is not on WhatsApp (or was typed wrong), they have not accepted WhatsApp\'s latest terms, or their app is badly out of date.', then: 'Text or ring them instead.' },
  131049: { why: 'Meta chose not to deliver it. It caps how many marketing messages one person gets across all businesses; nothing is wrong with the number.', then: 'The next follow-up will still try. Text or ring them if you want to reach them today.' },
  130472: { why: 'Meta held it back as part of its own marketing experiment; nothing is wrong with the number.', then: 'The next follow-up will still try. Text or ring them if you want to reach them today.' },
  131050: { why: 'They have switched off marketing messages from this business inside WhatsApp, so the follow-ups will not reach them. Booking confirmations and reminders still will.', then: 'Text or ring them if you want to reach them.' },
  131066: { why: 'Meta did not deliver it because of the quality rating or price of this message template.', then: 'Tell Claude, so the template can be looked at.' },
  131047: { why: 'More than 24 hours have passed since their last message, so WhatsApp refused a free-text reply.', then: 'Message them yourself from the app.' },
  131048: { why: 'Meta is limiting how fast this business number can send, for spam-protection reasons.', then: 'Nothing to do now; tell Claude if it repeats.' },
  131056: { why: 'Too many messages went to this one person in a short time.', then: 'Nothing to do; the next one will go as normal.' },
}

const plainMessage = (what) =>
  /^lead_open/.test(what)
    ? 'opening message'
    : /^lead_/.test(what)
      ? 'follow-up message'
      : /^call_booked/.test(what)
        ? 'booking confirmation'
        : /^call_remind/.test(what)
          ? 'call reminder'
          : /^call_missed/.test(what)
            ? 'missed-call message'
            : 'message'

/* One receipt from the webhook. Never throws. Returns what it did, for tests. */
/* Nobody is left with nothing (Waleed, 1 January 2027): when WhatsApp cannot
   reach someone, the alert carries two buttons. One opens his phone's own
   Messages app with a text already written, the other rings them. Nothing is
   sent until he presses send himself. The wording follows the approved opener
   and the call reminders. */
function rescueText(p, family) {
  const name = (p && p.name) || 'there'
  const hello = `Hi ${name}, it's Dr Waleed from A-Level Accelerators.`
  const tried = `I tried to message you on WhatsApp but it didn't go through.`
  if (family === 'call') {
    if (!(p && p.call_at && Date.parse(p.call_at) > Date.now())) return ''
    return `${hello} ${tried} Your free strategy call is on ${ukWhen(p.call_at)}. ${p.join_url ? `Join here: ${p.join_url}` : 'The joining link is in your confirmation email from Zoom.'}`
  }
  if (family !== 'lead') return ''
  const plan = p && p.role === 'parent' ? `build a completely free, custom strategy plan to help ${p.child || 'your child'} achieve top grades` : 'build you a completely free, custom strategy plan to help you achieve top grades'
  return `${hello} Thank you for completing the revision diagnostic! ${tried} I'd love to ${plan}. You can book a 30 minute Zoom call with me here: ${BOOKING_URL}`
}

/* Every alert about a lead carries the ways to reach them (Waleed, 1 January
   2027: he had been screenshotting alerts to copy the number out). "Ring them"
   dials; "WhatsApp them" opens the chat with that number. Anyone who opted
   out of calls gets the WhatsApp button only. */
function contactActions(rawPhone, opts = {}) {
  const digits = normalisePhone(rawPhone)
  if (!digits) return []
  const out = []
  if (opts.ring !== false) out.push({ view: true, label: 'Ring them', url: `tel:+${digits}` })
  /* whatsapp-smb:// is the WhatsApp Business app's own link. The usual
     wa.me link opened his personal WhatsApp instead (he tested both on his
     iPhone, 1 January 2027), and the leads belong in the business app. */
  out.push({ view: true, label: 'WhatsApp them', url: `whatsapp-smb://send?phone=${digits}` })
  return out
}

function rescueActions(p, phone, family) {
  const text = rescueText(p, family)
  const out = []
  if (text) out.push({ view: true, label: 'Text them', url: `sms:+${phone}?&body=${encodeURIComponent(text)}` })
  out.push({ view: true, label: 'Ring them', url: `tel:+${phone}` })
  return out
}

async function recordStatus(s) {
  try {
    const id = String((s && s.id) || '')
    const status = String((s && s.status) || '')
    if (!id || !RECEIPTS.includes(status)) return { skipped: 'not a receipt' }
    const key = `wa:msg:${id}`
    let [what, phone] = (await redis(['HMGET', key, 'what', 'phone'])) || []
    if (!what) {
      /* A receipt can beat our own note of the send by a moment. */
      await pause(1500)
      ;[what, phone] = (await redis(['HMGET', key, 'what', 'phone'])) || []
    }
    /* Messages Waleed typed in the app, or sent before this existed, are not
       ours to count; a failure is still worth telling him about. */
    if (!what && status !== 'failed') return { skipped: 'not one of ours' }
    const err = (s.errors && s.errors[0]) || {}
    const code = Number(err.code) || 0
    const value = status === 'failed' ? JSON.stringify({ t: Date.now(), code, title: String(err.title || err.message || '').slice(0, 120) }) : String(Date.now())
    const first = await redis(['HSETNX', key, status, value])
    if (!what) await redis(['EXPIRE', key, MSG_TTL])
    if (!first) return { skipped: 'already recorded' }
    await redis(['LPUSH', 'wa:statuslog', JSON.stringify({ t: Date.now(), what: what || 'unknown', status, code: code || undefined })])
    await redis(['LTRIM', 'wa:statuslog', '0', '999'])
    if (status !== 'failed') return { recorded: status }

    phone = phone || normalisePhone(s.recipient_id)
    const family = /^lead_/.test(what || '') ? 'lead' : /^call_/.test(what || '') ? 'call' : 'other'
    /* One alert per person, reason and kind of message a week: a number that
       is not on WhatsApp fails every follow-up, and he only needs telling once. */
    const fresh = await redis(['SET', `wa:undeliv:v2:${phone}:${code}:${family}`, '1', 'NX', 'EX', String(7 * 24 * 3600)])
    if (!fresh) return { recorded: 'failed', alerted: false }
    const p = phone ? await getPerson(phone).catch(() => null) : null
    const who = p && p.name ? `${p.name}${p.role && p.role !== 'unknown' ? ` (${p.role}${p.child ? `, child ${p.child}` : ''})` : ''}` : 'someone'
    const known = WHY_NOT[code] || { why: `Meta's reason: ${String(err.title || err.message || 'not given').slice(0, 160)} (code ${code || 'none'}).`, then: 'Text or ring them if it matters today.' }
    const actions = phone ? rescueActions(p, phone, family) : []
    await notify('ops', {
      title: `NOT DELIVERED: ${who}`,
      priority: family === 'call' ? 'urgent' : 'high',
      tags: ['warning'],
      body: `The ${plainMessage(what || '')} did not reach them${phone ? ` on +${phone}` : ''}. ${known.why} ${known.then}${actions.length ? ' The buttons on this alert open a ready-written text to them, or ring them.' : ''}`,
      actions,
    })
    return { recorded: 'failed', alerted: true }
  } catch (e) {
    console.error('wa receipt failed', e)
    return { error: true }
  }
}

/* Upstash answers HGETALL as a flat [field, value, field, value] list. */
const pairs = (flat) => {
  const o = {}
  for (let i = 0; i + 1 < (flat || []).length; i += 2) o[flat[i]] = flat[i + 1]
  return o
}

/* For the status page: what reached phones in the last 24 hours, and the
   latest sends one by one with how each ended. Message names and times only:
   no name, no number, no message id. */
async function deliveryHealth() {
  try {
    const rows = ((await redis(['LRANGE', 'wa:statuslog', '0', '999'])) || []).map((x) => JSON.parse(x))
    const day = rows.filter((x) => x.t > Date.now() - 24 * 3600 * 1000)
    const count = (st) => day.filter((x) => x.status === st).length
    const reasons = {}
    for (const x of day.filter((y) => y.status === 'failed')) {
      const label = x.code === 131026 ? 'number cannot receive WhatsApp' : x.code === 131049 || x.code === 130472 ? 'Meta chose not to deliver (marketing cap)' : x.code === 131050 ? 'they switched off marketing messages' : `code ${x.code || 'unknown'}`
      reasons[label] = (reasons[label] || 0) + 1
    }
    const sends = ((await redis(['LRANGE', 'wa:sendlog', '0', '14'])) || []).map((x) => JSON.parse(x))
    const uk = (t) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/London' }).format(new Date(t))
    const recent = await Promise.all(
      sends.map(async (x) => {
        const row = { time: uk(x.t), message: x.what }
        if (!(x.status >= 200 && x.status < 300)) return { ...row, result: `refused by the provider (${x.status})` }
        if (!x.id) return { ...row, result: 'accepted; sent before delivery tracking began' }
        const h = pairs(await redis(['HGETALL', `wa:msg:${x.id}`]))
        let failed = null
        try {
          failed = h.failed ? JSON.parse(h.failed) : null
        } catch (e) {
          failed = {}
        }
        const result = failed
          ? `NOT DELIVERED (${failed.code === 131026 ? 'number cannot receive WhatsApp' : failed.code === 131049 || failed.code === 130472 ? 'Meta chose not to deliver' : failed.code === 131050 ? 'they switched off marketing messages' : `code ${failed.code || 'unknown'}`})`
          : h.read
            ? 'delivered and read'
            : h.delivered
              ? 'delivered'
              : h.sent
                ? 'sent, not yet on their phone'
                : 'accepted, no receipt yet'
        return { ...row, result }
      })
    )
    return { delivered_last_24_hours: count('delivered'), read_last_24_hours: count('read'), not_delivered_last_24_hours: count('failed'), not_delivered_reasons: reasons, latest_sends: recent }
  } catch (e) {
    return { error: 'could not read the delivery log' }
  }
}

/* params: array of strings for the body {{1}}, {{2}}, ... in order.
   Buttons are static in the approved templates, so nothing to fill. */
async function sendTemplate(phone, template, params = []) {
  if (!canSend(phone)) {
    console.log(`[wa disabled] would send ${template} to ${phone}`, params)
    return { skipped: 'disabled' }
  }
  const message = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: phone,
    type: 'template',
    template: {
      name: template,
      language: { code: LANG },
      components: params.length ? [{ type: 'body', parameters: params.map((t) => ({ type: 'text', text: String(t) })) }] : [],
    },
  }
  await postMessage(message, `WhatsApp send ${template} to ${phone}`)
  console.log(`WhatsApp ${template} sent to ${phone}`)
  await markSent(phone)
  return { sent: template }
}

/* A free-form text. WhatsApp only allows these inside the 24 hours after the
   person's own last message (the "service window"); outside it the API
   refuses, and the caller falls back to a template. */
async function sendText(phone, body) {
  if (!canSend(phone)) {
    console.log(`[wa disabled] would text ${phone}: ${body.slice(0, 60)}`)
    return { skipped: 'disabled' }
  }
  const message = { messaging_product: 'whatsapp', recipient_type: 'individual', to: phone, type: 'text', text: { preview_url: true, body } }
  await postMessage(message, `WhatsApp text to ${phone}`)
  console.log(`WhatsApp text sent to ${phone}`)
  await markSent(phone)
  return { sent: 'text' }
}

/* ---------- phone alerts to Waleed (ntfy.sh) ---------- */

const PRIORITY = { default: 3, high: 4, urgent: 5 }

/* One alert. channel is 'leads' or 'ops' (see NTFY_SPLIT above).
   alert = { title, body, priority: 'high' | 'urgent', tags: [..], actions: [{ label, url }] }

   Rebuilt 1 January 2027 after a sign-up's email alert and WhatsApp opener
   both went but the phone alert never showed, with nothing to say why:
   - it is published as JSON, so a name with characters a header cannot carry
     no longer makes the request throw before it leaves;
   - the answer is checked, and a refusal (ntfy limits by sender address, and
     a Vercel function shares its address with other sites) is tried three
     times before giving up;
   - every attempt leaves a line in Redis, so "did the alert go?" can be
     answered later: ntfy itself forgets after about 12 hours. The status page
     shows the counts, never the content.
   Returns true when ntfy accepted it. Never throws. */
async function notify(channel, alert) {
  const topic = channel === 'leads' || !NTFY_SPLIT ? NTFY_LEADS : NTFY_OPS
  const payload = {
    topic,
    title: String(alert.title || '').slice(0, 200),
    message: String(alert.body || ''),
    priority: PRIORITY[alert.priority] || PRIORITY.high,
    tags: alert.tags && alert.tags.length ? alert.tags : ['speech_balloon'],
  }
  if (alert.actions && alert.actions.length)
    payload.actions = alert.actions.map((a) =>
      /* view: opens a link on his phone (a ready-written text, a phone call);
         everything else is a button that reports back to the site. */
      a.view ? { action: 'view', label: a.label, url: a.url, clear: false } : { action: 'http', label: a.label, url: a.url, method: 'POST', clear: true },
    )
  let status = 0
  for (const wait of [0, 800, 2500]) {
    if (wait) await pause(wait)
    try {
      const r = await fetch('https://ntfy.sh/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      status = r.status
      if (r.ok) break
      console.error(`ntfy refused "${payload.title}": ${r.status}`)
      if (r.status < 500 && r.status !== 429) break
    } catch (e) {
      status = 0
      console.error(`ntfy unreachable for "${payload.title}"`, e)
    }
  }
  const ok = status >= 200 && status < 300
  try {
    await redis(['LPUSH', 'wa:alertlog', JSON.stringify({ t: Date.now(), ch: channel, ok, status, title: payload.title.slice(0, 60) })])
    await redis(['LTRIM', 'wa:alertlog', '0', '299'])
  } catch (e) {
    console.error('alert log failed', e)
  }
  return ok
}

/* The everyday alert from the automation: bookings, replies, notes. */
function push(title, body, actions) {
  return notify('ops', { title, body, actions })
}

/* How the alerts have fared lately, for the status page: counts only. */
async function alertHealth() {
  try {
    const rows = ((await redis(['LRANGE', 'wa:alertlog', '0', '299'])) || []).map((x) => JSON.parse(x))
    const day = rows.filter((x) => x.t > Date.now() - 24 * 3600 * 1000)
    const failed = day.filter((x) => !x.ok)
    return {
      last_24_hours: day.length,
      not_delivered: failed.length,
      last_failure: failed[0] ? `${new Date(failed[0].t).toISOString().slice(0, 16).replace('T', ' ')} UTC, ntfy answered ${failed[0].status || 'nothing'}` : 'none',
      channels: NTFY_SPLIT ? 'two (leads, bookings and messages)' : 'one',
    }
  } catch (e) {
    return { error: 'could not read the alert log' }
  }
}

/* A failure Waleed should know about (a refused send, a booking that could
   not be recorded): logged, and pushed to his phone with the reason. */
async function problem(where, e) {
  console.error(`${where} FAILED`, e)
  await notify('ops', { title: 'WhatsApp automation problem', body: `${where}: ${String((e && e.message) || e).slice(0, 400)}`, tags: ['warning'] })
}

function outcomeUrl(phone, eventId, outcome) {
  const q = new URLSearchParams({ token: env('WA_SECRET'), phone, event: eventId || '', o: outcome })
  return `${SITE}/api/wa-outcome/?${q}`
}

/* Constant-time-ish token check for our own callback URLs. */
function tokenOk(req) {
  const secret = env('WA_SECRET')
  const token = (req.query && req.query.token) || new URL(req.url || '', 'https://x').searchParams.get('token')
  return !!secret && token === secret
}

module.exports = {
  SITE,
  BOOKING_URL,
  OFFER_URL,
  TRUSTPILOT_URL,
  MEMBERS_GROUP,
  CALL_BOOKED_GROUP,
  env,
  enabled,
  canSend,
  problem,
  firstName,
  normalisePhone,
  ukWhen,
  socialTime,
  ml,
  mlSubscriber,
  isMember,
  markCallBooked,
  redis,
  getPerson,
  savePerson,
  linkBooking,
  phoneForBooking,
  schedule,
  sendTemplate,
  sendText,
  transient,
  notify,
  alertHealth,
  sendHealth,
  recordStatus,
  rescueText,
  contactActions,
  deliveryHealth,
  NTFY_SPLIT,
  push,
  outcomeUrl,
  tokenOk,
}

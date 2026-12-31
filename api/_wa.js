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
const NTFY_TOPIC = 'ala-leads-8f4c2e91b7d3a650' // Waleed's phone, same topic as the lead alerts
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
   moved to 9:30am the next morning (or the same morning if it is before 9). */
function socialTime(when) {
  const d = new Date(when)
  const h = ukHour(d)
  if (h >= 9 && h < 20) return d
  const next = new Date(d)
  if (h >= 20) next.setUTCDate(next.getUTCDate() + 1)
  /* 9:30 UK: find the UTC hour for 9 in London on that day (GMT or BST). */
  const probe = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth(), next.getUTCDate(), 9, 30))
  const offset = ukHour(probe) - 9
  probe.setUTCHours(9 - offset, 30, 0, 0)
  return probe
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
  const provider = env('WA_PROVIDER', '360dialog')
  const url = provider === 'meta' ? `https://graph.facebook.com/v21.0/${env('WA_PHONE_ID')}/messages` : 'https://waba-v2.360dialog.io/messages'
  const headers = provider === 'meta' ? { Authorization: `Bearer ${env('WA_API_KEY')}` } : { 'D360-API-KEY': env('WA_API_KEY') }
  const r = await fetch(url, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(message) })
  const body = await r.text()
  if (!r.ok) throw new Error(`WhatsApp send ${template} to ${phone} failed ${r.status}: ${body}`)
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
  const provider = env('WA_PROVIDER', '360dialog')
  const url = provider === 'meta' ? `https://graph.facebook.com/v21.0/${env('WA_PHONE_ID')}/messages` : 'https://waba-v2.360dialog.io/messages'
  const headers = provider === 'meta' ? { Authorization: `Bearer ${env('WA_API_KEY')}` } : { 'D360-API-KEY': env('WA_API_KEY') }
  const r = await fetch(url, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(message) })
  if (!r.ok) throw new Error(`WhatsApp text to ${phone} failed ${r.status}: ${await r.text()}`)
  console.log(`WhatsApp text sent to ${phone}`)
  await markSent(phone)
  return { sent: 'text' }
}

/* ---------- ntfy push to Waleed, optionally with action buttons ---------- */

async function push(title, body, actions) {
  const headers = { Title: title, Priority: 'high', Tags: 'speech_balloon' }
  if (actions && actions.length) headers.Actions = actions.join('; ')
  await fetch(`https://ntfy.sh/${NTFY_TOPIC}`, { method: 'POST', headers, body }).catch((e) => console.error('ntfy failed', e))
}

/* A failure Waleed should know about (a refused send, a booking that could
   not be recorded): logged, and pushed to his phone with the reason. */
async function problem(where, e) {
  console.error(`${where} FAILED`, e)
  await push('WhatsApp automation problem', `${where}: ${String((e && e.message) || e).slice(0, 400)}`)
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
  push,
  outcomeUrl,
  tokenOk,
}

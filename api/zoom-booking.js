/*
 * WhatsApp automation: Zoom Scheduler bookings (17 December 2026).
 *
 * Zoom POSTs here when someone books (scheduler.scheduled_event_created) or
 * cancels (scheduler.scheduled_event_canceled) on the strategy-call page.
 * A booking starts the confirmation + reminders journey in _wa-flows.js.
 *
 * Setup (Waleed, once): Zoom App Marketplace > Develop > Build App > a
 * General or Webhook-only app > Features > Event subscriptions > add
 *   URL: https://alevelaccelerators.com/api/zoom-booking/?token=<WA_SECRET>
 *   Events: Scheduler > Scheduled event created, Scheduled event canceled
 * Copy the app's Secret Token into Vercel as ZOOM_WEBHOOK_SECRET first: Zoom
 * validates the URL by sending a challenge that only that secret can answer.
 * On the booking page add the questions: phone number (required, "for your
 * WhatsApp reminders"), "Who is booking: parent or student?", and "Student's
 * first name".
 *
 * The fields are read from Zoom's documented paths first and found by search
 * second (see parseBooking). A payload that will not parse pushes its key
 * names, never its values, to Waleed's phone, and every raw payload is logged
 * (Vercel > Logs, search "zoom-booking raw").
 */

const crypto = require('crypto')
const { waitUntil } = require('@vercel/functions')
const W = require('./_wa')
const F = require('./_wa-flows')

/* Depth-first search for the first value whose key matches. */
function find(obj, test, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 6) return undefined
  for (const [k, v] of Object.entries(obj)) {
    if (test(k, v)) return v
  }
  for (const v of Object.values(obj)) {
    const hit = find(v, test, depth + 1)
    if (hit !== undefined) return hit
  }
  return undefined
}

/* All question/answer pairs anywhere in the payload, as lower-case text. */
function answers(obj) {
  const out = []
  const walk = (o, depth) => {
    if (!o || typeof o !== 'object' || depth > 6) return
    if (Array.isArray(o)) return o.forEach((x) => walk(x, depth + 1))
    const q = o.question || o.title || o.label
    const a = o.answer || o.value || o.response
    if (typeof q === 'string' && (typeof a === 'string' || Array.isArray(a))) out.push({ q: q.toLowerCase(), a: Array.isArray(a) ? a.join(', ') : a })
    Object.values(o).forEach((v) => walk(v, depth + 1))
  }
  walk(obj, 0)
  return out
}

/* Key names only, never values: safe to put in an alert when a payload does
   not parse, so the shape can be fixed without opening the logs. */
function shape(payload) {
  const obj = (payload && payload.object) || payload || {}
  const keys = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o).join(',') : '')
  return `object{${keys(obj)}} scheduled_event{${keys(obj.scheduled_event)}}`.slice(0, 300)
}

/* Zoom's live shape (first real booking, 29 December 2026, matching the
   Scheduler webhook reference): everything sits in payload.object, with the
   slot in object.scheduled_event (start_date_time, event_id,
   external_location.meeting_join_url), the booker in invitee_first_name,
   invitee_last_name and invitee_email, and the form answers in
   questions_and_answers[] where each answer is a list. Those paths are read
   first; the searches behind them are a net for any change on Zoom's side. */
function parseBooking(payload) {
  const obj = (payload && payload.object) || payload || {}
  const ev = obj.scheduled_event && typeof obj.scheduled_event === 'object' ? obj.scheduled_event : {}
  const loc = ev.external_location && typeof ev.external_location === 'object' ? ev.external_location : {}
  const str = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
  const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) && !Number.isNaN(Date.parse(v))
  const hasDigits = (v) => typeof v === 'string' && v.replace(/\D/g, '').length >= 7
  const qa = answers(obj).filter((x) => x.a.trim())
  const ans = (re) => (qa.find((x) => re.test(x.q)) || {}).a || ''

  const invitee = find(obj, (k, v) => /^invitees?$/i.test(k) && v && typeof v === 'object') || {}
  const one = Array.isArray(invitee) ? invitee[0] || {} : invitee

  const start = isDate(ev.start_date_time) ? ev.start_date_time : str(find(obj, (k, v) => /^start/i.test(k) && isDate(v)))
  const email = (str(obj.invitee_email) || str(one.email) || str(find(obj, (k, v) => /^(invitee_)?email$/i.test(k) && typeof v === 'string' && v.includes('@')))).toLowerCase()
  const name =
    [str(obj.invitee_first_name), str(obj.invitee_last_name)].filter(Boolean).join(' ') ||
    str(one.name) ||
    [str(one.first_name), str(one.last_name)].filter(Boolean).join(' ') ||
    str(find(obj, (k, v) => /^(invitee_)?name$/i.test(k) && typeof v === 'string'))
  /* The form's own required "Phone number" question wins. Zoom's optional
     text-reminder box (switched off on the form, 29 December 2026) is the
     fallback. */
  /* A phone-type answer can arrive as code and number in two parts. */
  const phoneAnswer = ans(/phone|whatsapp|mobile/).replace(/,/g, ' ')
  const phone = hasDigits(phoneAnswer) ? phoneAnswer : str(obj.text_phone_number) || str(find(obj, (k, v) => /phone/i.test(k) && hasDigits(v)))
  const roleAnswer = ans(/who.*book|parent or student/) || ans(/parent|guardian/)

  return {
    /* Without an id of Zoom's, the booker and slot identify the booking. */
    eventId: str(ev.event_id) || str(find(obj, (k, v) => /^(scheduled_)?event_id$|^uuid$/i.test(k) && (typeof v === 'string' || typeof v === 'number'))) || (start ? `${email}|${start}` : ''),
    start,
    name,
    email,
    phone,
    joinUrl: str(loc.meeting_join_url) || str(find(obj, (k, v) => typeof v === 'string' && /zoom\.us\/(j|my)\//.test(v))),
    role: /parent|mum|dad|mother|father|guardian/i.test(roleAnswer) ? 'parent' : /student/i.test(roleAnswer) ? 'student' : '',
    child: W.firstName(ans(/student.*name|child.*name|\bson\b|\bdaughter\b/)),
  }
}

async function readRaw(req) {
  if (typeof req.body === 'string') return req.body
  return new Promise((resolve) => {
    let data = ''
    req.on('data', (c) => (data += c))
    req.on('end', () => resolve(data))
    req.on('error', () => resolve(''))
    setTimeout(() => resolve(data), 3000)
  })
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  if (!W.tokenOk(req)) return res.status(401).json({ error: 'bad token' })

  const raw = await readRaw(req)
  let body
  try {
    body = raw ? JSON.parse(raw) : req.body || {}
  } catch {
    body = req.body || {}
  }
  const secret = W.env('ZOOM_WEBHOOK_SECRET')

  /* Zoom's URL validation challenge when the endpoint is first saved. */
  if (body.event === 'endpoint.url_validation') {
    const plainToken = body.payload && body.payload.plainToken
    const encryptedToken = crypto.createHmac('sha256', secret).update(String(plainToken)).digest('hex')
    return res.status(200).json({ plainToken, encryptedToken })
  }

  /* Signature check. The ?token= gate is the real lock; a mismatch is logged
     rather than rejected, because a re-serialised body can differ from the
     bytes Zoom signed. */
  const sig = req.headers['x-zm-signature']
  const ts = req.headers['x-zm-request-timestamp']
  if (secret && sig && ts && raw) {
    const expect = `v0=${crypto.createHmac('sha256', secret).update(`v0:${ts}:${raw}`).digest('hex')}`
    if (expect !== sig) console.warn('zoom-booking: signature mismatch (accepted on token)')
  }

  res.status(200).json({ ok: true })
  console.log('zoom-booking raw', JSON.stringify(body).slice(0, 4000))

  const event = String(body.event || '')
  waitUntil(
    (async () => {
      if (/scheduled_event_created|scheduled_event_rescheduled/.test(event)) {
        const b = parseBooking(body.payload || {})
        if (!b.start) throw new Error(`booking without a start time. Payload keys: ${shape(body.payload)}`)
        console.log('zoom-booking parsed', { ...b, phone: b.phone ? 'present' : 'missing' })
        await F.startBooking(b)
      } else if (/scheduled_event_cancel/.test(event)) {
        const b = parseBooking(body.payload || {})
        if (!b.eventId) throw new Error(`cancellation without a booking id. Payload keys: ${shape(body.payload)}`)
        await F.cancelBooking(b.eventId)
      }
    })().catch((e) => W.problem(`Zoom booking (${event})`, e))
  )
}

module.exports.parseBooking = parseBooking
module.exports.shape = shape

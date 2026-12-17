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
 * Zoom's published payload examples do not match live payloads exactly, so
 * the fields are found by searching the payload rather than by fixed paths,
 * and every raw payload is logged until the first real bookings confirm the
 * shape (Vercel > Logs, search "zoom-booking raw").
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

function parseBooking(payload) {
  const obj = payload.object || payload
  const qa = answers(obj)
  const ans = (re) => (qa.find((x) => re.test(x.q)) || {}).a || ''
  const invitee = find(obj, (k, v) => /^invitees?$/i.test(k) && v && typeof v === 'object') || obj
  const one = Array.isArray(invitee) ? invitee[0] || {} : invitee
  const str = (v) => (typeof v === 'string' ? v : '')

  const roleAnswer = ans(/parent|student|who.*book/)
  return {
    eventId: String(str(find(obj, (k, v) => /^(scheduled_)?event_id$|^id$|^uuid$/i.test(k) && (typeof v === 'string' || typeof v === 'number'))) || find(obj, (k) => /^id$/i.test(k)) || ''),
    start: str(find(obj, (k, v) => /^start(_time)?$/i.test(k) && typeof v === 'string')),
    name: str(one.name) || [str(one.first_name), str(one.last_name)].filter(Boolean).join(' ') || str(find(obj, (k, v) => /^(invitee_)?name$/i.test(k) && typeof v === 'string')),
    email: str(one.email) || str(find(obj, (k, v) => /email$/i.test(k) && typeof v === 'string' && v.includes('@'))),
    phone: str(find(obj, (k, v) => /phone/i.test(k) && typeof v === 'string' && /\d{6,}/.test(v))) || ans(/phone|whatsapp|mobile/),
    joinUrl: str(find(obj, (k, v) => typeof v === 'string' && /zoom\.us\/(j|my)\//.test(v))),
    role: /parent|mum|dad|mother|father|guardian/i.test(roleAnswer) ? 'parent' : /student/i.test(roleAnswer) ? 'student' : '',
    child: W.firstName(ans(/student.*name|child.*name|son|daughter/)),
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
        if (!b.start) throw new Error('booking without a start time')
        console.log('zoom-booking parsed', { ...b, phone: b.phone ? 'present' : 'missing' })
        await F.startBooking(b)
      } else if (/scheduled_event_cancel/.test(event)) {
        const b = parseBooking(body.payload || {})
        await F.cancelBooking(b.eventId)
      }
    })().catch((e) => console.error('zoom-booking FAILED', event, e))
  )
}

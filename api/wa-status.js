/*
 * WhatsApp automation: a read-only status page (29 December 2026).
 *
 * GET /api/wa-status/ asks 360dialog, with the key already saved in Vercel,
 * how Meta has ruled on each message template, and answers with counts and
 * the names of any that are not approved. It exists so nobody has to paste a
 * key into a script just to see whether Meta has approved the messages.
 *
 * Since 30 December 2026 it also says whether MailerLite still accepts the
 * site's key ("mailerlite": "ok"), so a dead key can be spotted at a glance.
 *
 * Since 1 January 2027 it also counts the phone alerts of the last 24 hours
 * and how many ntfy did not accept ("phone_alerts"), and the WhatsApp messages
 * sent and refused in the same period by message name ("whatsapp"), with no
 * names or numbers in either.
 *
 * The same day it gained "delivery": how many of those messages Meta says
 * reached the phone, were read, or were not delivered and why, plus the
 * latest fifteen sends one by one (time and message name only).
 *
 * It needs no token because it gives away nothing private: no key, no phone
 * number, no lead. The answer is cached for a minute at Vercel's edge, so
 * repeated visits cannot hammer 360dialog.
 */

const W = require('./_wa')

/* Can the site still save sign-ups? Asks MailerLite one harmless read with the
   key saved in Vercel (30 December 2026, after a revoked key broke every form
   for half a day without anyone being told). Says only ok or what is wrong. */
async function mailerliteHealth() {
  const key = (process.env.ML_API_KEY || '').trim()
  if (!key) return 'NO KEY SAVED: sign-ups are not reaching MailerLite'
  try {
    const r = await fetch('https://connect.mailerlite.com/api/groups?limit=1', { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' } })
    if (r.ok) return 'ok'
    return r.status === 401 ? 'KEY REFUSED: sign-ups are not reaching MailerLite' : `MailerLite answered ${r.status}`
  } catch (e) {
    return 'MailerLite could not be reached'
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' })
  res.setHeader('Cache-Control', 'public, s-maxage=60, max-age=0')

  const key = W.env('WA_API_KEY')
  const sending = W.enabled() ? 'on for everyone' : W.env('WA_TEST_NUMBERS') ? 'test numbers only' : 'off'
  const mailerlite = await mailerliteHealth()
  const phone_alerts = await W.alertHealth()
  const whatsapp = await W.sendHealth()
  const delivery = await W.deliveryHealth()
  if (!key) return res.status(200).json({ sending, mailerlite, whatsapp, delivery, phone_alerts, error: 'no WhatsApp key saved on the site' })

  try {
    const r = await fetch('https://waba-v2.360dialog.io/v1/configs/templates?limit=200', { headers: { 'D360-API-KEY': key } })
    if (!r.ok) return res.status(200).json({ sending, mailerlite, whatsapp, delivery, phone_alerts, error: `360dialog answered ${r.status}` })
    const items = (await r.json()).waba_templates || []
    const counts = {}
    const waiting = []
    for (const t of items) {
      const status = String(t.status || 'unknown').toLowerCase()
      counts[status] = (counts[status] || 0) + 1
      if (status !== 'approved') waiting.push({ name: t.name, status, reason: t.rejected_reason && t.rejected_reason !== 'NONE' ? String(t.rejected_reason) : undefined })
    }
    return res.status(200).json({ sending, mailerlite, whatsapp, delivery, phone_alerts, total: items.length, counts, not_approved: waiting, checked: new Date().toISOString() })
  } catch (e) {
    return res.status(200).json({ sending, mailerlite, whatsapp, delivery, phone_alerts, error: String((e && e.message) || e).slice(0, 200) })
  }
}

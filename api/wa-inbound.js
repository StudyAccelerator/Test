/*
 * WhatsApp automation: incoming messages (17 December 2026).
 * 360dialog (or Meta, if the number ever moves to Meta direct) POSTs every
 * WhatsApp event here in the Cloud API shape. We care about three (the third,
 * delivery receipts for our own sends, was added 1 January 2027; see
 * recordStatus in api/_wa.js). The first two:
 *   - a message FROM a lead: they replied, so the automated nudges stop and
 *     Waleed gets a push with what they said;
 *   - a coexistence echo: Waleed typed to them himself in the WhatsApp
 *     Business app, so the automation also steps back.
 * Register (after the number is connected): POST https://waba-v2.360dialog.io/v1/configs/webhook
 *   {"url": "https://alevelaccelerators.com/api/wa-inbound/?token=<WA_SECRET>"}
 * Meta direct instead sends a GET handshake first, answered below.
 */
const { waitUntil } = require('@vercel/functions')
const W = require('./_wa')
const F = require('./_wa-flows')

module.exports = async function handler(req, res) {
  const q = req.query || Object.fromEntries(new URL(req.url || '', 'https://x').searchParams)
  if (req.method === 'GET') {
    if (q['hub.mode'] === 'subscribe' && q['hub.verify_token'] && q['hub.verify_token'] === W.env('WA_SECRET')) {
      return res.status(200).send(q['hub.challenge'])
    }
    return res.status(403).send('forbidden')
  }
  if (!W.tokenOk(req)) return res.status(401).json({ error: 'bad token' })
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
  res.status(200).json({ ok: true })

  const jobs = []
  for (const entry of body.entry || []) {
    for (const change of entry.changes || []) {
      const v = change.value || {}
      for (const m of v.messages || []) {
        const text = (m.text && m.text.body) || (m.button && m.button.text) || (m.interactive && JSON.stringify(m.interactive)) || ''
        jobs.push(F.recordInbound(m.from, true, text))
      }
      for (const m of v.message_echoes || []) jobs.push(F.recordInbound(m.to, false, ''))
      /* Delivery receipts for what the site sent: delivered, read, or failed
         with Meta's reason (1 January 2027). */
      for (const s of v.statuses || []) jobs.push(W.recordStatus(s))
    }
  }
  waitUntil(Promise.all(jobs).catch((e) => console.error('wa-inbound FAILED', e)))
}

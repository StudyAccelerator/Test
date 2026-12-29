/*
 * WhatsApp automation: a read-only status page (29 December 2026).
 *
 * GET /api/wa-status/ asks 360dialog, with the key already saved in Vercel,
 * how Meta has ruled on each message template, and answers with counts and
 * the names of any that are not approved. It exists so nobody has to paste a
 * key into a script just to see whether Meta has approved the messages.
 *
 * It needs no token because it gives away nothing private: no key, no phone
 * number, no lead. The answer is cached for a minute at Vercel's edge, so
 * repeated visits cannot hammer 360dialog.
 */

const W = require('./_wa')

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' })
  res.setHeader('Cache-Control', 'public, s-maxage=60, max-age=0')

  const key = W.env('WA_API_KEY')
  const sending = W.enabled() ? 'on for everyone' : W.env('WA_TEST_NUMBERS') ? 'test numbers only' : 'off'
  if (!key) return res.status(200).json({ sending, error: 'no WhatsApp key saved on the site' })

  try {
    const r = await fetch('https://waba-v2.360dialog.io/v1/configs/templates?limit=200', { headers: { 'D360-API-KEY': key } })
    if (!r.ok) return res.status(200).json({ sending, error: `360dialog answered ${r.status}` })
    const items = (await r.json()).waba_templates || []
    const counts = {}
    const waiting = []
    for (const t of items) {
      const status = String(t.status || 'unknown').toLowerCase()
      counts[status] = (counts[status] || 0) + 1
      if (status !== 'approved') waiting.push({ name: t.name, status, reason: t.rejected_reason && t.rejected_reason !== 'NONE' ? String(t.rejected_reason) : undefined })
    }
    return res.status(200).json({ sending, total: items.length, counts, not_approved: waiting, checked: new Date().toISOString() })
  } catch (e) {
    return res.status(200).json({ sending, error: String((e && e.message) || e).slice(0, 200) })
  }
}

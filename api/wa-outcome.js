/*
 * WhatsApp automation: the Held / No-show / Joined buttons (17 December 2026).
 * 40 minutes after each booked call starts, Waleed's phone gets a push with
 * three buttons; tapping one calls this URL, which starts the matching
 * WhatsApp follow-ups (api/_wa-flows.js recordOutcome). Guarded by WA_SECRET.
 */
const W = require('./_wa')
const F = require('./_wa-flows')

module.exports = async function handler(req, res) {
  if (!W.tokenOk(req)) return res.status(401).send('bad token')
  const q = req.query || Object.fromEntries(new URL(req.url || '', 'https://x').searchParams)
  try {
    const result = await F.recordOutcome(String(q.phone || ''), String(q.event || ''), String(q.o || ''))
    console.log('wa-outcome', q.phone, q.o, result)
    return res.status(200).send(result.recorded ? `Recorded: ${result.recorded}` : `Nothing to do: ${result.skipped}`)
  } catch (e) {
    console.error('wa-outcome FAILED', e)
    return res.status(500).send('Failed, check the Vercel logs')
  }
}

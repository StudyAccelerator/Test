/*
 * WhatsApp automation: runs one scheduled job (17 December 2026).
 * Upstash QStash calls this at the time a job was scheduled for (a reminder,
 * a nudge, the post-call prompt). The ?token= is WA_SECRET; the job body is
 * the JSON we published. The decision of whether the message still makes
 * sense is taken here, at send time, in api/_wa-flows.js runJob().
 */
const W = require('./_wa')
const F = require('./_wa-flows')

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  if (!W.tokenOk(req)) return res.status(401).json({ error: 'bad token' })
  const job = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
  if (!job.kind || !job.phone) return res.status(200).json({ ignored: 'no job' })
  try {
    const result = await F.runJob(job)
    console.log('wa-task', job.kind, job.phone, result)
    return res.status(200).json(result || {})
  } catch (e) {
    /* A 500 makes QStash retry (twice), which is what we want for a send failure. */
    console.error('wa-task FAILED', job, e)
    /* Tell Waleed only once QStash has used up its retries, so a blip that
       the retry fixes never reaches his phone. */
    if (Number(req.headers['upstash-retried'] || 0) >= 2) await W.problem(`Scheduled message ${job.kind} to +${job.phone}`, e)
    return res.status(500).json({ error: String(e.message || e) })
  }
}

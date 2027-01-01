/*
 * WhatsApp automation: runs one scheduled job (17 December 2026).
 * Upstash QStash calls this at the time a job was scheduled for (a reminder,
 * a nudge, the post-call prompt). The ?token= is WA_SECRET; the job body is
 * the JSON we published. The decision of whether the message still makes
 * sense is taken here, at send time, in api/_wa-flows.js runJob().
 */
const W = require('./_wa')
const F = require('./_wa-flows')

/* When the provider refuses a send because it is busy or rate-limiting, the
   job is queued again rather than dropped: minutes apart for a call reminder
   or an opener (they are about a moment), longer for a follow-up nudge. Until
   1 January 2027 the only retries were QStash's own, all three inside three
   minutes, and a day 1 follow-up was lost to a rate limit that way. */
const MIN = 60 * 1000
const RETRY_GAPS = {
  call_reminder_day: [2, 10, 30],
  call_reminder_hour: [1, 3, 8],
  call_reminder_15: [1, 2, 4],
  lead_open_retry: [5, 15, 45],
  default: [10, 30, 90, 240],
}
/* Nudges keep to the 9am to 8pm window even when they are a retry. */
const ANY_HOUR = /^(call_reminder_|lead_open_retry|lead_catchup|outcome_prompt)/

const what = (job) => `${String(job.kind).replace(/_/g, ' ')}${job.step !== undefined ? ` (step ${Number(job.step) + 1})` : ''} to +${job.phone}`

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
    console.error('wa-task FAILED', job, e)
    if (W.transient(e)) {
      const gaps = RETRY_GAPS[job.kind] || RETRY_GAPS.default
      const tried = Number(job.attempt || 0)
      if (tried < gaps.length) {
        try {
          const due = Date.now() + gaps[tried] * MIN
          await W.schedule({ ...job, attempt: tried + 1 }, ANY_HOUR.test(job.kind) ? due : W.socialTime(due, job.phone))
          /* 200, so QStash does not also retry the same job straight away. */
          return res.status(200).json({ retry_in_minutes: gaps[tried] })
        } catch (again) {
          console.error('wa-task could not re-queue', again)
        }
      } else {
        await W.problem(`Gave up on the ${what(job)} after ${tried + 1} tries`, e)
        return res.status(200).json({ gave_up: true })
      }
    }
    /* Anything else: a 500 makes QStash retry (twice). Waleed hears only once
       those are used up, so a blip that the retry fixes never reaches him. */
    if (Number(req.headers['upstash-retried'] || 0) >= 2) await W.problem(`Scheduled message ${what(job)}`, e)
    return res.status(500).json({ error: String(e.message || e) })
  }
}

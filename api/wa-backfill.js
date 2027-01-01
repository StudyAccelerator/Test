/*
 * WhatsApp automation: the catch-up opener for recent leads (31 December 2026).
 *
 * On going live Waleed asked for everyone who took the diagnostic in the last
 * week or so, and who has not booked a call or started a conversation with
 * him, to get the opening message as well. Leads captured while sending was
 * off never had one. This function lists who qualifies (dry run), sends to
 * named people straight away, or queues the rest for a set time.
 *
 * It is a ONE-OFF tool, not part of the standing automation:
 *   - it needs a single-use code whose fingerprint is below (the code itself
 *     is not in the repository), and it refuses everything after EXPIRES;
 *   - it can only ever send the approved opener, once per person: anyone the
 *     WhatsApp side has already messaged, heard from or booked is left out.
 * Delete this file once the catch-up has run.
 *
 * POST JSON: { code, days, dry, only: [subscriber ids], hold: [subscriber ids], at: ISO time,
 *              diaryEmails: [...], diaryPhones: [digits] }
 *
 * Two housekeeping actions added 1 January 2027, same code, same expiry:
 *   stop: [subscriber ids]   Waleed has already spoken to them (Fathom showed
 *                            calls the diary check missed): marks the
 *                            conversation as his, which ends their follow-ups.
 *   redo: [{ id, step }]     re-queues one follow-up that was lost to a
 *                            provider rate limit. step counts from 0 (A2).
 */

const crypto = require('crypto')
const W = require('./_wa')
const F = require('./_wa-flows')

const CODE_SHA256 = '6b89545905d811bc3afd6d8f29a164e6cee6eea6a8e8ee88addebb370c2a8308'
const EXPIRES = Date.parse('2027-01-02T00:00:00Z')
const GROUPS = { '192687508025247162': 'student', '193102828818925394': 'parent' }

async function groupMembers(id, wantFields) {
  const out = []
  let cursor = ''
  for (let page = 0; page < 20; page++) {
    const r = await W.ml(`groups/${id}/subscribers?limit=100&filter[status]=active${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)
    for (const s of (r && r.data) || []) out.push(wantFields ? s : String(s.email || '').toLowerCase())
    cursor = r && r.meta && r.meta.next_cursor
    if (!cursor) break
  }
  return out
}

const when = (s) => Date.parse(String(s || '').replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(s || '')) ? '' : 'Z'))

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  res.setHeader('Cache-Control', 'no-store')
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
  const given = crypto.createHash('sha256').update(String(body.code || '')).digest('hex')
  if (given !== CODE_SHA256) return res.status(401).json({ error: 'bad code' })
  if (Date.now() > EXPIRES) return res.status(410).json({ error: 'this one-off tool has expired' })

  try {
    const days = Math.min(Math.max(Number(body.days) || 8, 1), 10)
    const since = Date.now() - days * 86400000
    const dry = body.dry !== false
    const only = Array.isArray(body.only) ? new Set(body.only.map(String)) : null
    /* hold: subscriber ids to pull out of a queue that has already been set.
       A queued job re-checks the person when it runs, and skips anyone marked. */
    const hold = Array.isArray(body.hold) ? new Set(body.hold.map(String)) : new Set()
    const stop = new Set(Array.isArray(body.stop) ? body.stop.map(String) : [])
    const redo = new Map((Array.isArray(body.redo) ? body.redo : []).map((x) => [String(x.id), Number(x.step)]))
    const at = body.at ? Date.parse(body.at) : 0
    if (body.at && !(at > Date.now())) return res.status(400).json({ error: 'the time given is not in the future' })

    const known = {
      booked: new Set(await groupMembers(W.CALL_BOOKED_GROUP)),
      members: new Set(await groupMembers(W.MEMBERS_GROUP)),
      diaryEmails: new Set((body.diaryEmails || []).map((e) => String(e).toLowerCase())),
      diaryPhones: (body.diaryPhones || []).map((d) => String(d).replace(/\D/g, '')),
    }

    const seen = new Set()
    const rows = []
    for (const [gid, role] of Object.entries(GROUPS)) {
      for (const sub of await groupMembers(gid, true)) {
        const f = sub.fields || {}
        const joined = Math.max(when(sub.subscribed_at) || 0, f.diag_date ? Date.parse(`${f.diag_date}T12:00:00Z`) || 0 : 0)
        if (!(joined >= since)) continue
        const status = await F.catchUpStatus(sub, known)
        const dupe = status.send && seen.has(status.phone)
        if (status.send) seen.add(status.phone)
        rows.push({ sub, role, joined, send: status.send && !dupe, why: dupe ? 'same number as another lead' : status.why, phone: status.phone })
      }
    }
    rows.sort((a, b) => b.joined - a.joined)

    const report = []
    let queued = 0
    for (const r of rows) {
      const f = r.sub.fields || {}
      const row = {
        id: String(r.sub.id),
        name: W.firstName(f.name) || '(no name)',
        role: r.role,
        child: W.firstName(f.diag_child_name) || '',
        year: f.year_group || '',
        joined: new Date(r.joined).toISOString().slice(0, 16).replace('T', ' '),
        phone: r.phone ? `...${r.phone.slice(-4)}` : '',
        status: r.send ? 'qualifies' : `left out: ${r.why}`,
      }
      if (stop.has(row.id)) {
        const ph = W.normalisePhone(f.phone)
        const p = ph && (await W.getPerson(ph))
        if (p) {
          await W.savePerson(ph, { manual_at: new Date().toISOString(), stopped_note: 'already spoken to (Fathom), 1 January 2027' })
          row.status = 'STOPPED: no more automated follow-ups'
        } else row.status = 'nothing to stop: no WhatsApp record'
        report.push(row)
        continue
      }
      if (redo.has(row.id)) {
        const ph = W.normalisePhone(f.phone)
        const p = ph && (await W.getPerson(ph))
        const step = redo.get(row.id)
        if (p && p.lead_at && Number(p.lead_sent ?? -1) < step) {
          await W.schedule({ kind: 'lead_followup', phone: ph, since: p.lead_at, step }, W.socialTime(Date.now() + 60000, ph))
          row.status = `RE-QUEUED follow-up ${step + 1}`
        } else row.status = `not re-queued: ${p ? `already at follow-up ${Number(p.lead_sent ?? -1) + 1}` : 'no WhatsApp record'}`
        report.push(row)
        continue
      }
      if (hold.has(row.id)) {
        const ph = W.normalisePhone(f.phone)
        if (ph) {
          await W.savePerson(ph, { no_catchup: new Date().toISOString(), name: W.firstName(f.name) || 'there', email: String(r.sub.email).toLowerCase() })
          row.status = 'HELD BACK: their queued opener will not send'
        }
        report.push(row)
        continue
      }
      const chosen = r.send && (!only || only.has(row.id))
      if (!dry && chosen) {
        try {
          if (at) {
            await W.schedule({ kind: 'lead_catchup', phone: r.phone, email: String(r.sub.email).toLowerCase() }, at + queued * 20000)
            row.status = `queued for ${new Date(at + queued * 20000).toISOString().slice(0, 16).replace('T', ' ')} UTC`
            queued++
          } else {
            const sent = await F.startLead(f, String(r.sub.email).toLowerCase())
            row.status = sent && sent.sent ? `SENT (${sent.sent})` : `not sent: ${(sent && sent.skipped) || 'unknown'}`
          }
        } catch (e) {
          row.status = `FAILED: ${String((e && e.message) || e).replace(/\d{9,}/g, '<number>').slice(0, 200)}`
        }
      }
      report.push(row)
    }
    if (!dry && at && queued) await W.push('Catch-up openers queued', `${queued} recent lead${queued === 1 ? '' : 's'} will get the WhatsApp opener from ${W.ukWhen(new Date(at).toISOString())}. Anyone who books or messages before then is skipped.`)
    return res.status(200).json({ dry, days, sending: W.enabled() ? 'on' : 'off', qualifies: rows.filter((r) => r.send).length, left_out: rows.filter((r) => !r.send).length, people: report })
  } catch (e) {
    return res.status(200).json({ error: String((e && e.message) || e).slice(0, 300) })
  }
}

/*
 * WhatsApp automation: send any new message template to Meta (30 December 2026).
 *
 * POST /api/wa-templates/ compares the templates in
 * content/whatsapp/templates.json with what the WhatsApp account already
 * holds and submits only the ones that are missing, using the 360dialog key
 * already saved in Vercel. It exists so a new or reworded message can go to
 * Meta for review without anybody pasting a key into a script.
 *
 * It needs no token, on purpose, because the worst a stranger can do with it
 * is nothing: it can only submit wording that is already in this repository
 * and that Waleed has approved, it never resubmits a template the account
 * already has (approved, pending or rejected), and it gives back names and
 * statuses only: no key, no phone number, no lead. The "parked" templates in
 * the JSON are never sent.
 *
 * A template Meta has approved cannot be edited through here: give the new
 * wording a new name (_v2), point api/_wa-flows.js at it, then call this.
 */

const W = require('./_wa')
const SPEC = require('../content/whatsapp/templates.json').templates

const BASE = 'https://waba-v2.360dialog.io/v1/configs/templates'

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  res.setHeader('Cache-Control', 'no-store')

  const key = W.env('WA_API_KEY')
  if (!key) return res.status(200).json({ error: 'no WhatsApp key saved on the site' })
  const headers = { 'D360-API-KEY': key, 'Content-Type': 'application/json' }

  try {
    const list = await fetch(`${BASE}?limit=200`, { headers })
    if (!list.ok) return res.status(200).json({ error: `360dialog answered ${list.status} when asked what it already has` })
    const have = new Set(((await list.json()).waba_templates || []).map((t) => t.name))

    const missing = SPEC.filter((t) => !have.has(t.name))
    const submitted = []
    for (const t of missing) {
      const r = await fetch(BASE, {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: t.name, category: t.category, language: t.language, components: t.components }),
      })
      const text = (await r.text()).split(key).join('<key hidden>')
      let status = ''
      try {
        status = String(JSON.parse(text).status || '')
      } catch (e) {
        /* not JSON: the raw answer goes back below */
      }
      submitted.push(r.ok ? { name: t.name, status: status || 'submitted' } : { name: t.name, refused: r.status, detail: text.slice(0, 300) })
    }
    return res.status(200).json({ in_repo: SPEC.length, already_there: SPEC.length - missing.length, submitted, checked: new Date().toISOString() })
  } catch (e) {
    return res.status(200).json({ error: String((e && e.message) || e).split(key).join('<key hidden>').slice(0, 200) })
  }
}

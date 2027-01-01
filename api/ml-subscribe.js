/*
 * Website sign-ups: the one door into MailerLite (30 December 2026).
 *
 * Every form on the site (diagnostic, callback card, revision tracker,
 * parents' guide, Sunday Session, free workshop) POSTs here, and this function
 * adds the person to MailerLite with a key that lives ONLY in Vercel
 * (ML_API_KEY). Until this date the forms called MailerLite straight from the
 * visitor's browser, which meant the key sat inside the website's public
 * code. On 30 December 2026 an outsider lifted it and sent test emails from
 * the account, the key was revoked, and every form silently stopped saving
 * leads. Never put a MailerLite key back into anything under app/, components/
 * or lib/: whatever is there ships to every visitor.
 *
 * What this door lets through, and nothing else:
 *   - adding or updating ONE subscriber (the same {email, fields, groups}
 *     body the forms always sent);
 *   - only into the groups the site's own forms use (ALLOWED_GROUPS);
 *   - only the fields those forms send (FIELD).
 * It cannot read the list, export anyone, create a campaign or send an email,
 * so lifting this address gains an outsider nothing the forms did not already
 * allow.
 *
 * A sign-up MailerLite refuses is never lost in silence again: the person's
 * details go straight to Waleed's phone, so he can still ring them, and the
 * push says what is wrong.
 *
 * Plain CommonJS .js, like every function in api/ (see lead-alert.js for why).
 */

const W = require('./_wa')

/* The groups the site's forms add people to. A new form with a new group
   needs its id added here, or its sign-ups are refused with "group not allowed". */
const ALLOWED_GROUPS = {
  '192687508025247162': 'Revision Diagnostic (student)',
  '192802205272639254': 'Diagnostic route: summer',
  '192802207993693338': 'Diagnostic route: subject',
  '192802211655321354': 'Diagnostic route: study system',
  '193102828818925394': 'Revision Diagnostic (parent)',
  '193102829177537641': 'Parent route: summer',
  '193102829598016991': 'Parent route: subject',
  '193102829963970408': 'Parent route: system',
  '196438369449805734': 'Callback requested',
  '192801700892903405': 'Sunday Session',
  '187183128836573106': 'Revision Tracker',
  '188021995515937985': "Parents' Guide",
  '202138192036496596': 'Free Workshop',
}

const FIELD = /^(name|last_name|phone|year_group|subjects|diag_[a-z0-9_]{1,40}|workshop_[a-z0-9_]{1,40})$/
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/
const HOSTS = /^(alevelaccelerators\.com|www\.alevelaccelerators\.com|localhost|127\.0\.0\.1|[a-z0-9-]+\.vercel\.app)$/
const PER_HOUR = 300 // per address: a lecture theatre signing up on one Wi-Fi must still fit

function hostOf(value) {
  try {
    return new URL(String(value)).hostname.toLowerCase()
  } catch (e) {
    return ''
  }
}

/* Counts sign-ups per visitor address in Redis. If Redis is unreachable the
   sign-up goes through: losing a lead is worse than missing a count. */
async function overLimit(req) {
  try {
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown'
    const key = `ml:rate:${ip}:${Math.floor(Date.now() / 3600000)}`
    const n = await W.redis(['INCR', key])
    if (n === 1) await W.redis(['EXPIRE', key, '3700'])
    return n > PER_HOUR
  } catch (e) {
    return false
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  res.setHeader('Cache-Control', 'no-store')

  /* Browsers always say which site a POST came from. Anything else is not one
     of our forms. */
  const from = hostOf(req.headers.origin) || hostOf(req.headers.referer)
  if (!HOSTS.test(from)) return res.status(403).json({ error: 'not from the site' })

  let body
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
  } catch (e) {
    return res.status(400).json({ error: 'bad request' })
  }
  if (JSON.stringify(body).length > 20000) return res.status(413).json({ error: 'too large' })

  const email = String(body.email || '').trim()
  if (!EMAIL.test(email) || email.length > 254) return res.status(422).json({ error: 'invalid email' })

  const groups = Array.isArray(body.groups) ? body.groups.map(String) : []
  if (!groups.length || groups.length > 4 || groups.some((g) => !ALLOWED_GROUPS[g])) return res.status(400).json({ error: 'group not allowed' })

  const fields = {}
  const given = body.fields && typeof body.fields === 'object' && !Array.isArray(body.fields) ? body.fields : {}
  for (const [k, v] of Object.entries(given)) {
    if (!FIELD.test(k)) return res.status(400).json({ error: `field not allowed: ${k.slice(0, 40)}` })
    if (v === null || v === undefined) continue
    if (typeof v !== 'string' && typeof v !== 'number') return res.status(400).json({ error: `field not text: ${k}` })
    fields[k] = String(v).slice(0, 4000)
  }

  if (await overLimit(req)) return res.status(429).json({ error: 'too many sign-ups from this address, try again later' })

  /* What Waleed needs on his phone if this sign-up cannot be saved. */
  const lost = (why) =>
    W.notify('leads', {
      title: 'Website sign-up NOT saved',
      priority: 'urgent',
      tags: ['warning'],
      body: [
        why,
        `${fields.name || '(no name)'}${fields.diag_taker ? ` (${fields.diag_taker})` : ''}`,
        email,
        fields.phone ? `Phone: ${fields.phone}` : 'No phone given',
        fields.diag_child_name ? `Child: ${fields.diag_child_name}` : '',
        fields.year_group ? `Year: ${fields.year_group}` : '',
        `Form: ${groups.map((g) => ALLOWED_GROUPS[g]).join(', ')}`,
        'They are NOT in MailerLite, so no emails will reach them. Add them by hand once it is fixed.',
      ]
        .filter(Boolean)
        .join('\n'),
      actions: W.contactActions(fields.phone),
    })

  const key = (process.env.ML_API_KEY || '').trim()
  if (!key) {
    await lost('The MailerLite key is not saved in Vercel (ML_API_KEY).')
    return res.status(503).json({ error: 'sign-ups are not configured' })
  }

  let r
  try {
    r = await fetch('https://connect.mailerlite.com/api/subscribers', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email, fields, groups }),
    })
  } catch (e) {
    await lost('MailerLite could not be reached.')
    return res.status(502).json({ error: 'email service unreachable' })
  }

  if (r.ok) return res.status(200).json({ ok: true })
  const detail = (await r.text().catch(() => '')).split(key).join('<key hidden>').slice(0, 300)
  console.error('ml-subscribe: MailerLite refused', r.status, detail)
  /* 422 is MailerLite judging the address itself (a typo, a blocked domain):
     the form asks them to check it, and nothing is wrong on our side. */
  if (r.status === 422) return res.status(422).json({ error: 'invalid email' })
  await lost(
    r.status === 401
      ? 'MailerLite REFUSED THE KEY (401). Every form on the site is failing until a new key is saved in Vercel as ML_API_KEY.'
      : `MailerLite answered ${r.status}.`
  )
  return res.status(502).json({ error: 'email service refused' })
}

module.exports.ALLOWED_GROUPS = ALLOWED_GROUPS

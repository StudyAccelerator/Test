/* One place to fire a lead conversion into the Meta Pixel and Google Analytics
   when someone completes a signup anywhere on the site. Both calls are safe
   no-ops until their IDs are set (dormant pixel / GA), so calling this never
   errors when analytics is off. The diagnostic and parents forms fire these
   two events inline already; the tracker and newsletter forms call trackLead()
   so every capture point on the site reports a conversion. */
type TrackFn = (...args: unknown[]) => void

/* Funnel steps for the revision diagnostic (24 August 2026). The site only
   ever reported the finished conversion, so a visitor who answered all 20
   questions and then refused the gate looked identical to one who bounced on
   arrival. These name each step in between, so GA4 can draw the drop-off.
   No new packages, no new tracking of individuals: the same gtag that is
   already on the page, with an event name and a couple of plain parameters.
   Safe no-op when GA is absent or blocked. */
export type FunnelStep =
  | 'diagnostic_gate_step2'
  | 'diagnostic_start'
  | 'diagnostic_halfway'
  | 'diagnostic_questions_done'
  | 'diagnostic_report_viewed'
  | 'diagnostic_route_click'
  | 'diagnostic_callback_request'

export function trackFunnel(step: FunnelStep, params: Record<string, string | number> = {}): void {
  if (typeof window === 'undefined') return
  const w = window as typeof window & { gtag?: TrackFn }
  /* variant: 'direct' when the visitor landed straight on question one
     (?start=1, the paid-traffic A/B of 13 September 2026), 'landing'
     otherwise. Register it as a custom dimension in GA4 to break the
     funnel down by it. */
  let variant = 'landing'
  /* hero: which mini-landing headline a direct visitor saw (?h=medic etc,
     round 4 angle test, 2 October 2026); 'default' when none was asked for. */
  let hero = 'default'
  try {
    const qs = new URLSearchParams(window.location.search)
    if (qs.get('start') === '1') variant = 'direct'
    hero = qs.get('h') || 'default'
  } catch {}
  w.gtag?.('event', step, { variant, hero, ...params })
}

/* Site-wide diagnostic pop-up (12 December 2026). Three plain GA4 events so
   the pop-up can be judged on its own numbers: how often it showed, how often
   it was clicked, how often it was closed. `page` is the path it showed on. */
export type PopupEvent = 'popup_shown' | 'popup_click' | 'popup_dismiss'

export function trackPopup(event: PopupEvent, params: Record<string, string | number> = {}): void {
  if (typeof window === 'undefined') return
  const w = window as typeof window & { gtag?: TrackFn }
  w.gtag?.('event', event, { page: window.location.pathname, ...params })
}

/* The RAG list maker (15 December 2026). Two plain GA4 events: the first
   topic rated, and a sheet made (`method` google or download, `subjects` the
   number of tabs). No sign-up on that page, so nothing here is a lead. */
export type RagEvent = 'rag_list_start' | 'rag_list_created'

export function trackRag(event: RagEvent, params: Record<string, string | number> = {}): void {
  if (typeof window === 'undefined') return
  const w = window as typeof window & { gtag?: TrackFn }
  w.gtag?.('event', event, params)
}

export function trackLead(): void {
  if (typeof window === 'undefined') return
  const w = window as typeof window & { fbq?: TrackFn; gtag?: TrackFn }
  w.fbq?.('track', 'Lead')
  w.gtag?.('event', 'generate_lead')
}

/* Where the lead came from (3 October 2026, Waleed's ask: the phone push must
   say which ad a lead came from). Read once per visit from the URL and the
   referrer, kept in localStorage so a visitor who answers the 20 questions
   over two sittings still carries their first ad into the gate. A later visit
   that arrives with its own utm tags or an ad click id overwrites it (last
   paid touch wins); a plain revisit keeps what was stored. Nothing here
   identifies a person: it is the ad's own labels. */
export interface Attribution {
  /* "facebook / paid-social", "facebook (click id, no utm)", "google / organic",
     "referral: example.com" or "direct" */
  source: string
  campaign: string
  ad: string
  /* Referrer host plus the landing flags that matter to the ad test */
  referrer: string
}

const ATTRIBUTION_KEY = 'ala-attribution-v1'

export function captureAttribution(): void {
  if (typeof window === 'undefined') return
  try {
    const qs = new URLSearchParams(window.location.search)
    const utmSource = qs.get('utm_source') || ''
    const utmMedium = qs.get('utm_medium') || ''
    const campaign = qs.get('utm_campaign') || ''
    const ad = [qs.get('utm_content') || '', qs.get('utm_term') || ''].filter(Boolean).join(' / ')
    const fbclid = qs.has('fbclid')
    const gclid = qs.has('gclid')
    /* src: an on-site door into the diagnostic (the site-wide pop-up sends
       ?src=popup, 12 December 2026). It is a label, never a paid touch, so it
       is added to whatever first touch is already stored instead of replacing
       it: a lead then reads "google / organic (blog; src=popup)". */
    const src = (qs.get('src') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20)
    let refHost = ''
    try {
      refHost = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : ''
    } catch {}
    const paidTouch = Boolean(utmSource || utmMedium || campaign || ad || fbclid || gclid)
    const existing = localStorage.getItem(ATTRIBUTION_KEY)
    if (existing && !paidTouch) {
      if (src) {
        try {
          const a = JSON.parse(existing)
          const flag = `src=${src}`
          const ref = String(a.referrer || '')
          if (!ref.includes(flag)) {
            a.referrer = ref ? `${ref}; ${flag}` : flag
            localStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(a))
          }
        } catch {}
      }
      return
    }
    /* A click from one page of this site to another is not a referral. */
    const ownHost = window.location.hostname.replace(/^www\./, '')
    if (refHost === ownHost) refHost = ''
    let source = 'direct'
    if (utmSource || utmMedium) source = `${utmSource || '?'} / ${utmMedium || '?'}`
    else if (fbclid) source = 'facebook (click id, no utm)'
    else if (gclid) source = 'google ads (click id, no utm)'
    else if (refHost) source = `referral: ${refHost}`
    else if (src === 'popup') source = 'site pop-up'
    const flags = []
    if (refHost) flags.push(refHost)
    if (src) flags.push(`src=${src}`)
    if (qs.get('start') === '1') flags.push('start=1')
    if (qs.get('h')) flags.push(`h=${qs.get('h')}`)
    if (qs.get('for')) flags.push(`for=${qs.get('for')}`)
    const a: Attribution = { source, campaign, ad, referrer: flags.join('; ') }
    localStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(a))
  } catch {}
}

export function getAttribution(): Attribution {
  const empty: Attribution = { source: '', campaign: '', ad: '', referrer: '' }
  if (typeof window === 'undefined') return empty
  try {
    const raw = localStorage.getItem(ATTRIBUTION_KEY)
    if (!raw) return empty
    const a = JSON.parse(raw)
    return {
      source: String(a.source || ''),
      campaign: String(a.campaign || ''),
      ad: String(a.ad || ''),
      referrer: String(a.referrer || ''),
    }
  } catch {
    return empty
  }
}

/* Qualified-lead signal for Meta (7 October 2026, Waleed's call). Every gate
   submission still fires Meta's standard Lead event, so every lead, GCSE
   included, keeps showing up as a lead in Ads Manager. On top of that, Year
   12, Year 13 and resit takers (the ones his method and proof are built for)
   also fire the custom event QualifiedLead. In Events Manager that custom
   event becomes a custom conversion ("A-level lead"), and pointing an ad
   set's conversion event at it makes Meta's delivery chase A-level parents
   while the Lead column still counts everyone. Nothing about the page, the
   questions, the report, MailerLite or the phone push changes. GA4 keeps one
   generate_lead for all, flagged with `qualified` and the year. */
export const QUALIFIED_YEAR_IDS = ['y12', 'y13', 'resit']

export function isQualifiedLead(yearId: string | undefined): boolean {
  return QUALIFIED_YEAR_IDS.includes(String(yearId || ''))
}

export function trackDiagnosticLead(yearId: string | undefined, yearGroup: string): void {
  if (typeof window === 'undefined') return
  const w = window as typeof window & { fbq?: TrackFn; gtag?: TrackFn }
  const qualified = isQualifiedLead(yearId)
  w.fbq?.('track', 'Lead', { content_category: yearGroup })
  if (qualified) w.fbq?.('trackCustom', 'QualifiedLead', { content_category: yearGroup })
  w.gtag?.('event', 'generate_lead', { qualified: qualified ? 'yes' : 'no', year_group: yearGroup })
}

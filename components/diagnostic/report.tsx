'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { motion, useInView, useReducedMotion } from 'framer-motion'
import { requestCallback } from '@/lib/mailerlite'
import { trackFunnel } from '@/lib/analytics'
import {
  Answers,
  DIMS,
  DIM_META,
  Diagnosis,
  Taker,
  dimNote,
  gradeLabel,
  gradePairs,
  verdictFor,
} from '@/lib/diagnostic'

const EASE = [0.22, 1, 0.36, 1] as const
const CARD =
  'rounded-2xl bg-white [box-shadow:0_0_0_1px_rgba(46,37,87,.05),0_2px_4px_rgba(46,37,87,.05),0_12px_24px_rgba(46,37,87,.06)]'
const EYEBROW = 'font-mono text-xs uppercase tracking-[0.2em] text-brand-purple/60'
const BOOK_A_CALL_LINK = 'https://scheduler.zoom.us/dr-waleed-ahmad/academic-strategy-call'

const TONE_CHIP: Record<string, string> = {
  strong: 'bg-emerald-100 text-emerald-700',
  steady: 'bg-brand-purple/10 text-brand-purple',
  leaking: 'bg-orange-100 text-orange-700',
  critical: 'bg-red-100 text-red-700',
}
const TONE_BAR: Record<string, string> = {
  strong: 'bg-emerald-500',
  steady: 'bg-brand-purple',
  leaking: 'bg-orange-500',
  critical: 'bg-red-500',
}
const TONE_BORDER: Record<string, string> = {
  strong: 'border-l-emerald-500',
  steady: 'border-l-brand-purple',
  leaking: 'border-l-orange-500',
  critical: 'border-l-red-500',
}
const TONE_HEX: Record<string, string> = {
  strong: '#10b981',
  steady: '#2E2557',
  leaking: '#f97316',
  critical: '#ef4444',
}

/* The 7 day plan cycles through the brand's tones so the week reads as
   distinct days, not one long list. */
const PLAN_TONES = [
  { dot: 'bg-brand-gold', chip: 'bg-brand-gold/20 text-brand-purple' },
  { dot: 'bg-brand-purple', chip: 'bg-brand-purple/10 text-brand-purple' },
  { dot: 'bg-emerald-500', chip: 'bg-emerald-100 text-emerald-700' },
  { dot: 'bg-amber-500', chip: 'bg-amber-100 text-amber-700' },
]

/* ── Count-up number, starts when scrolled into view ── */
function CountUp({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true, margin: '0px 0px -40px 0px' })
  const reduce = useReducedMotion()
  const [shown, setShown] = useState(0)

  useEffect(() => {
    if (!inView) return
    if (reduce) {
      setShown(value)
      return
    }
    const start = performance.now()
    const duration = 1100
    let raf: number
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      setShown(Math.round(eased * value))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [inView, value, reduce])

  return (
    <span ref={ref} className={className}>
      {shown}
    </span>
  )
}

/* ── Overall score ring: the headline number, big enough to read from a
      phone held at arm's length ── */
function ScoreRing({ value }: { value: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { once: true })
  const R = 56
  const C = 2 * Math.PI * R

  return (
    <div ref={ref} className="relative h-48 w-48 sm:h-56 sm:w-56">
      <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
        <circle cx="70" cy="70" r={R} fill="none" stroke="rgba(251,248,243,.14)" strokeWidth="9" />
        <motion.circle
          cx="70"
          cy="70"
          r={R}
          fill="none"
          stroke="#C9A96E"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={C}
          initial={{ strokeDashoffset: C }}
          animate={inView ? { strokeDashoffset: C * (1 - value / 100) } : {}}
          transition={{ duration: 1.3, ease: EASE, delay: 0.2 }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <p className="font-serif font-bold text-[3.6rem] sm:text-[4.2rem] leading-none text-brand-cream tabular-nums">
          <CountUp value={value} />
        </p>
        <p className="mt-1.5 font-mono text-[11px] uppercase tracking-[0.18em] text-brand-cream/60">out of 100</p>
      </div>
    </div>
  )
}

/* ── Small per-system donut, coloured by verdict ── */
function DimRing({ value, color }: { value: number; color: string }) {
  const R = 18
  const C = 2 * Math.PI * R
  return (
    <svg viewBox="0 0 44 44" className="h-11 w-11 -rotate-90 shrink-0" aria-hidden="true">
      <circle cx="22" cy="22" r={R} fill="none" stroke="rgba(46,37,87,.08)" strokeWidth="5" />
      <circle
        cx="22"
        cy="22"
        r={R}
        fill="none"
        stroke={color}
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={C}
        strokeDashoffset={C * (1 - value / 100)}
      />
    </svg>
  )
}

/* ── In-report callback request (21 August 2026) ──
   The gate asks for the call before the report has earned any trust, and
   most people decline there. This card asks again where they are warmest,
   with a concrete offer. One click clears any opt-out, records the time
   and joins the "Callback requested" group that the lead-alert webhook
   watches, so Waleed's phone pings at once. The route into the programme
   stays the hero CTA; this is deliberately the smaller side door. */
const CALL_TIMES = ['Right now', 'Morning', 'Afternoon', 'Evening']

function CallbackCard({
  email,
  child,
  isParent,
  dark,
}: {
  email: string
  child: string
  isParent: boolean
  dark?: boolean
}) {
  const [time, setTime] = useState('Right now')
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle')
  if (!email) return null

  const submit = async () => {
    setState('sending')
    const ok = await requestCallback({ email, callTime: time })
    if (ok) trackFunnel('diagnostic_callback_request', { call_time: time, taker: isParent ? 'parent' : 'student' })
    setState(ok ? 'done' : 'error')
  }
  const when =
    time === 'Right now' ? 'as soon as he can today' : `in the ${time.toLowerCase()}`

  const shell = dark
    ? 'rounded-2xl border border-brand-gold/30 bg-white/[0.05] p-6 sm:p-7'
    : `${CARD} rounded-3xl p-6 sm:p-8 [box-shadow:0_0_0_2px_rgba(201,169,110,.45),0_12px_24px_rgba(46,37,87,.08)]`
  const eyebrow = dark ? 'text-brand-gold' : 'text-brand-purple/60'
  const title = dark ? 'text-brand-cream' : 'text-brand-purple'
  const body = dark ? 'text-brand-cream/75' : 'text-brand-text/75'
  const chipOff = dark
    ? 'border-white/15 bg-white/[0.06] text-brand-cream/80 hover:border-brand-gold/60'
    : 'border-brand-purple/15 bg-brand-cream/70 text-brand-purple hover:border-brand-gold'

  return (
    <div className={shell}>
      <p className={`font-mono text-xs uppercase tracking-[0.2em] ${eyebrow}`}>Prefer Dr Waleed to call you instead?</p>
      <h3 className={`mt-2 font-serif font-bold text-2xl md:text-[1.7rem] leading-tight ${title}`}>
        {isParent ? <>Want Dr Waleed to build {child}&apos;s plan with you?</> : <>Want Dr Waleed to build your plan with you?</>}
      </h3>
      {state === 'done' ? (
        <p className={`mt-3 text-[15px] leading-relaxed ${body}`} role="status">
          <strong className={title}>Done.</strong> Dr Waleed has your number and will ring you {when}.
          {isParent ? <> Have {child}&apos;s timetable to hand if you can.</> : <> Have your timetable to hand if you can.</>}
        </p>
      ) : (
        <>
          <p className={`mt-3 text-[15px] leading-relaxed ${body}`}>
            {isParent
              ? <>He&apos;ll ring you, go through these results and build {child} a custom revision plan. It&apos;s free. When works best?</>
              : <>He&apos;ll ring you, go through these results and build you a custom revision plan. It&apos;s free. When works best?</>}
          </p>
          <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Best time for the call">
            {CALL_TIMES.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={time === t}
                onClick={() => setTime(t)}
                className={`rounded-full border-2 px-4 py-2 text-sm font-semibold transition ${
                  time === t ? 'border-brand-gold bg-brand-gold text-brand-purple' : chipOff
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="mt-5 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5">
            <button
              type="button"
              onClick={submit}
              disabled={state === 'sending'}
              className="inline-flex justify-center items-center rounded-full bg-brand-purple text-brand-cream px-7 py-3.5 font-bold shadow-[inset_0_-8px_10px_rgba(255,255,255,.12),0_10px_24px_rgba(46,37,87,.25)] hover:bg-brand-purple-light hover:-translate-y-0.5 transition-all disabled:opacity-60"
            >
              {state === 'sending' ? 'Sending…' : 'Request a callback'}
              <span aria-hidden="true" className="ml-2">→</span>
            </button>
            <a
              href={BOOK_A_CALL_LINK}
              onClick={() => trackFunnel('diagnostic_route_click', { placement: 'callback_card', target: 'book_a_call', taker: isParent ? 'parent' : 'student' })}
              target="_blank"
              rel="noopener noreferrer"
              className={`text-sm font-semibold underline underline-offset-4 ${dark ? 'text-brand-cream/70 hover:text-brand-gold' : 'text-brand-purple/70 hover:text-brand-gold'}`}
            >
              Prefer to pick a slot? Book directly
            </a>
          </div>
          {state === 'error' && (
            <p className="mt-3 text-sm text-red-400" role="alert">
              That didn&apos;t go through. Give it one more go, or book a slot directly.
            </p>
          )}
        </>
      )}
    </div>
  )
}

/* ── Section shell ── */
function Section({
  number,
  title,
  children,
  lead,
}: {
  number: string
  title: string
  lead?: string
  children: React.ReactNode
}) {
  return (
    <section className="px-5 sm:px-6 py-12 md:py-16">
      <div className="max-w-3xl mx-auto">
        <p className={EYEBROW}>
          {number} · {title}
        </p>
        {lead && (
          <h2 className="mt-3 font-serif font-bold tracking-tight text-2xl md:text-[2rem] leading-tight text-brand-purple">
            {lead}
          </h2>
        )}
        <div className="mt-6">{children}</div>
      </div>
    </section>
  )
}

interface ReportProps {
  diagnosis: Diagnosis
  answers: Answers
  firstName: string
  taker: Taker
  childName: string
  /* The lead's email from the gate, for the in-report callback request */
  email: string
  onRetake: () => void
}

/* Mobile only: a sticky "book my call" bar over the long report (13 September
   2026). Two thirds of mobile readers were leaving without clicking anything,
   because every call to action sat below a long scroll. Appears once the cover
   is scrolled past, hides while the closing callback card is on screen. */
function StickyCallBar({ isParent, child, onClick }: { isParent: boolean; child: string; onClick: () => void }) {
  const [show, setShow] = useState(false)
  const [atEnd, setAtEnd] = useState(false)
  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 700)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    const end = document.getElementById('callback-bottom')
    let io: IntersectionObserver | undefined
    if (end && 'IntersectionObserver' in window) {
      io = new IntersectionObserver((entries) => setAtEnd(entries.some((e) => e.isIntersecting)))
      io.observe(end)
    }
    return () => {
      window.removeEventListener('scroll', onScroll)
      io?.disconnect()
    }
  }, [])
  const visible = show && !atEnd
  return (
    <div
      className={`fixed bottom-0 inset-x-0 z-40 md:hidden print:hidden transition-transform duration-300 ${
        visible ? 'translate-y-0' : 'translate-y-full'
      }`}
    >
      <div className="bg-brand-cream/95 backdrop-blur border-t border-brand-purple/10 px-4 pt-3 pb-[calc(0.8rem+env(safe-area-inset-bottom))] shadow-[0_-10px_28px_rgba(46,37,87,.14)]">
        <a
          href={BOOK_A_CALL_LINK}
          onClick={onClick}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full inline-flex justify-center items-center rounded-full bg-brand-gold text-brand-purple px-6 py-3.5 font-bold shadow-[0_10px_24px_rgba(201,169,110,.35)] active:translate-y-0.5 transition-all"
        >
          {isParent && child ? `Book ${child}'s free strategy call` : 'Book my free strategy call'}
          <span aria-hidden="true" className="ml-2">→</span>
        </a>
        <p className="mt-1.5 text-center text-[11px] text-brand-text/55">Pick a slot. Dr Waleed builds the plan with you on the call.</p>
      </div>
    </div>
  )
}

export default function Report({ diagnosis, answers, firstName, taker, childName, email, onRetake }: ReportProps) {
  const { archetype, scores, overall, bottleneck, hoursLeak, prescription, plan, routing } = diagnosis
  const worry = (answers.worry as string) ?? ''
  const worryShown = worry && worry !== 'unsure' ? worry : ''
  const currentGrades = gradePairs(answers, 'currentGrades')
  const targetGrades = gradePairs(answers, 'targetGrades')

  const blocks = Math.round(hoursLeak.weeklyMid)
  const leakBlocks = Math.min(blocks - 1, hoursLeak.lowYieldHours)
  const isOptimiser = archetype.id === 'optimiser'
  const isParent = taker === 'parent'
  /* How the parent report refers to the student */
  /* Names typed before 2 October 2026 may be stored lowercase ("waleed"):
     fix the first letter at display time; the gate now fixes new ones at source. */
  const capFirst = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)
  firstName = capFirst(firstName)
  childName = capFirst(childName)
  const child = childName || 'your child'
  const reduceMotion = useReducedMotion()

  /* Journey personalisation. Four rungs, climbing steeply to A star: real
     grade letters when the span allows, grade ranges (B/A) when it is short,
     so the method steps always both show. */
  const journeySubjects = (((answers.subjects as string[] | undefined) ?? []).filter(
    (s) => s !== 'Other' && (currentGrades[s] || targetGrades[s])
  )).slice(0, 4)
  const gradeWord = (ids: Array<string | undefined>) =>
    Array.from(new Set(ids.filter((g): g is string => !!g).map((g) => gradeLabel(g) + 's'))).join(' and ')
  const nowGrades = gradeWord(journeySubjects.map((s) => currentGrades[s]))
  const wantGrades = gradeWord(journeySubjects.map((s) => targetGrades[s] ?? 'astar'))
  const LETTERS = ['D', 'C', 'B', 'A', 'A*']
  const GRADE_IDS = ['d', 'c', 'b', 'a', 'astar']
  const startIdxRaw = worryShown ? GRADE_IDS.indexOf(currentGrades[worryShown] ?? '') : -1
  const ladderPersonal = startIdxRaw >= 0 && startIdxRaw <= 3
  const startIdx = ladderPersonal ? startIdxRaw : 1
  const span = 4 - startIdx
  const ladderRungs =
    span >= 3
      ? span === 3
        ? LETTERS.slice(startIdx)
        : [LETTERS[startIdx], LETTERS[startIdx + 1], LETTERS[3], 'A*']
      : span === 2
        ? [LETTERS[startIdx], `${LETTERS[startIdx]}/${LETTERS[startIdx + 1]}`, LETTERS[startIdx + 1], 'A*']
        : ['A', 'A/A*', 'A*', 'A*']

  const [downloading, setDownloading] = useState(false)

  const downloadCard = async () => {
    setDownloading(true)
    try {
      drawShareCard(isParent ? childName : firstName, archetype.name, archetype.strapline, overall, scores)
    } finally {
      setTimeout(() => setDownloading(false), 800)
    }
  }

  /* Funnel: clicks out of the report, into a programme page or the booking
     scheduler. Invisible to GA before, so a report that converts looked
     identical to one that just gets read. */
  const trackRoute = (placement: string, target: string) => () =>
    trackFunnel('diagnostic_route_click', {
      placement,
      target,
      route: routing.primary.name,
      taker: isParent ? 'parent' : 'student',
    })

  const scrollToRoute = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    document.getElementById('route')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' })
  }

  const scrollToCallback = () => {
    trackFunnel('diagnostic_route_click', {
      placement: 'sticky_bar',
      target: 'callback_card',
      route: routing.primary.name,
      taker: isParent ? 'parent' : 'student',
    })
    document.getElementById('callback')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' })
  }

  /* Both reports lead with the recommendation, the way a treatment plan
     follows a diagnosis: finding (01), route (02), then the evidence. The
     closing band links back to the route so nobody has to scroll up. */
  const [firstDiagPara, ...restDiagParas] = isParent ? archetype.diagnosisParent : archetype.diagnosis

  /* Section 02 sells the free strategy call, not a programme (Waleed's call,
     7 October 2026): nobody buys £300 a month off a web page, the sales-call
     notes show the calls do the convincing, and a self-booked slot means he
     is not ringing every lead by hand. Since 12 December 2026 (his ruling) the
     report names no programme at all: the call is the only offer, the
     programme is sold on the call, and the callback card stays as the smaller
     door for people who would rather be rung. */
  const callCta = isParent && child ? `Book ${child}'s free strategy call` : 'Book my free strategy call'
  const routeSection = (
    <section id="route" className="px-5 sm:px-6 py-14 md:py-20 bg-[#241d47] relative overflow-hidden scroll-mt-4">
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 right-[-8%] h-[22rem] w-[28rem] rounded-full bg-brand-gold/10 blur-3xl" />
      <div className="relative max-w-3xl mx-auto">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-brand-gold">
          02 · {isParent ? `The next step for ${child}` : 'Your next step'}
        </p>
        <h2 className="mt-3 font-serif font-bold tracking-tight text-3xl md:text-4xl leading-tight text-brand-cream">
          {isParent ? (
            <>{firstName}, here&apos;s what I&apos;d do next for {child}</>
          ) : (
            <>{firstName}, here&apos;s what I&apos;d do next</>
          )}
        </h2>
        <p className="mt-4 text-brand-cream/70 leading-relaxed max-w-2xl">
          {isParent ? (
            <>
              Diagnosis first, then treatment. These results show where {child}&apos;s marks are leaking. The
              call is where I turn that into a plan, with you. The full breakdown, the five scores, the hours
              and the 7 day plan, carries on below.
            </>
          ) : (
            <>
              Diagnosis first, then treatment. These results show where your marks are leaking. The call is
              where I turn that into a plan, with you. The evidence, your five scores, your hours and your 7
              day plan, carries on below.
            </>
          )}
        </p>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '0px 0px -80px 0px' }}
          transition={{ duration: 0.6, ease: EASE }}
          className="mt-8 rounded-3xl bg-white p-7 md:p-9 [box-shadow:0_0_0_2px_rgba(201,169,110,.55),0_24px_48px_rgba(0,0,0,.35)]"
        >
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full bg-brand-gold text-brand-purple text-xs font-bold px-3 py-1.5">
              Free
            </span>
            <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-brand-purple/50">
              30 minutes · on Zoom · with Dr Waleed himself
            </span>
          </div>
          <h3 className="mt-4 font-serif font-bold text-3xl md:text-4xl text-brand-purple">Your free academic strategy call</h3>
          <p className="mt-2 font-serif italic text-lg text-brand-gold leading-snug">
            {isParent
              ? <>I read {child}&apos;s results with you, then build their A-level strategy plan from them.</>
              : <>I read your results with you, then build your A-level strategy plan from them.</>}
          </p>
          <ul className="mt-5 space-y-3 text-[15px] text-brand-text/80">
            {[
              isParent
                ? `We find exactly what's holding ${child} back. Not a guess: their answers, the marks they're losing, and why.`
                : "We find exactly what's holding you back. Not a guess: your answers, the marks you're losing, and why.",
              isParent
                ? `${child} leaves with a plan they can actually follow: what to prioritise, in what order, and what to stop doing. Smarter, not longer. Most of my students end up working fewer hours, not more.`
                : 'You leave with a plan you can actually follow: what to prioritise, in what order, and what to stop doing. Smarter, not longer. Most of my students end up working fewer hours, not more.',
              isParent
                ? "Their hard work finally turns into marks. It's the same structure that's helped 1,000+ of my students, and on average they jump two grades within four months."
                : "Your hard work finally turns into marks. It's the same structure that's helped 1,000+ of my students, and on average they jump two grades within four months.",
              isParent
                ? `Peace of mind for you, and for ${child}. You both know they're on the right track: no burnout, and no coin flip in the exam hall. This method is how 96% of my students get their first-choice university offer.`
                : "Peace of mind. You walk in knowing it's working: no burnout, and no coin flip in the exam hall. This method is how 96% of my students get their first-choice university offer.",
            ].map((pt) => (
              <li key={pt} className="flex items-start gap-2.5">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 h-4 w-4 shrink-0 text-brand-gold" aria-hidden="true">
                  <path d="M5 13l4 4L19 7" />
                </svg>
                {pt}
              </li>
            ))}
          </ul>
          <div className="mt-6 flex items-start gap-3.5 rounded-xl bg-brand-cream/70 border border-brand-purple/[0.08] px-4 py-3.5">
            <Image
              src="/photos/waleed-grad-portrait.jpg"
              alt="Dr Waleed Ahmad"
              width={96}
              height={96}
              unoptimized
              className="h-12 w-12 rounded-full object-cover object-top ring-2 ring-brand-gold/50 shrink-0"
            />
            <p className="text-sm text-brand-text/70 leading-relaxed">
              <span className="font-bold text-brand-purple">The call is with Dr Waleed Ahmad, MBBS.</span>{' '}
              NHS doctor, and the person who built this diagnostic.{' '}
              {isParent && <>A-levels are past the point where most parents can help at home. That&apos;s what this call is for.{' '}</>}
              He takes a limited number of calls each week around his hospital shifts, so pick the slot that
              suits you and it&apos;s held for you.
            </p>
          </div>
          <div className="mt-7">
            <a
              href={BOOK_A_CALL_LINK}
              onClick={trackRoute('route_section', 'book_a_call')}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full justify-center items-center rounded-full bg-brand-purple text-brand-cream px-8 py-5 text-lg font-bold shadow-[inset_0_-8px_10px_rgba(255,255,255,.12),0_12px_28px_rgba(46,37,87,.3)] hover:bg-brand-purple-light hover:-translate-y-0.5 transition-all"
            >
              {callCta}
              <span aria-hidden="true" className="ml-2">→</span>
            </a>
            <p className="mt-3.5 text-center text-sm text-brand-text/60">
              Prefer Dr Waleed to call you instead?{' '}
              <a
                href="#callback"
                onClick={scrollToCallback}
                className="font-semibold text-brand-purple/80 underline underline-offset-4 hover:text-brand-gold transition"
              >
                Request a callback
              </a>
            </p>
          </div>
        </motion.div>

        <ol className="mt-7 grid gap-3 sm:grid-cols-3">
          {[
            ['1', 'Pick a time', 'Choose the slot that suits you. It takes about a minute.'],
            [
              '2',
              isParent ? `I read ${child}'s results` : 'I read your results',
              'Before we speak, so the 30 minutes go on the plan and not on the basics.',
            ],
            [
              '3',
              isParent ? `${child} leaves with the plan` : 'You leave with the plan',
              "What to fix first, in what order, and what to stop doing. It's free.",
            ],
          ].map(([n, title, detail]) => (
            <li key={n} className="rounded-2xl border border-brand-cream/15 bg-brand-cream/[0.06] px-4 py-4">
              <p className="flex items-center gap-2.5 font-serif font-bold text-brand-cream">
                <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-gold text-brand-purple text-xs font-bold">
                  {n}
                </span>
                {title}
              </p>
              <p className="mt-1.5 text-sm text-brand-cream/70 leading-relaxed">{detail}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )

  return (
    <div className="bg-brand-cream">
      {/* ══ Report cover ══ */}
      <section className="relative overflow-hidden bg-[#241d47] text-brand-cream">
        <div aria-hidden="true" className="pointer-events-none absolute -top-32 left-[-12%] h-[26rem] w-[34rem] rounded-full bg-brand-gold/10 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 right-[-10%] h-[24rem] w-[30rem] rounded-full bg-brand-purple-light/40 blur-3xl" />

        <div className="relative max-w-6xl mx-auto px-5 sm:px-6 pt-6 pb-8 md:pt-8 md:pb-10">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: EASE }}
          >
            <div className="grid md:grid-cols-[1.35fr_1fr] gap-4 items-stretch">
              <div className="rounded-2xl bg-white/[0.04] border border-brand-gold/20 p-6 sm:p-7 flex flex-col justify-center">
                <p className="font-mono text-xs uppercase tracking-[0.2em] text-brand-gold">
                  {isParent ? (childName ? `${childName}'s revision profile` : "Your child's revision profile") : 'Your revision profile'}
                </p>
                <h1 className="mt-2 font-serif font-bold tracking-tight text-5xl sm:text-6xl leading-[1.0]">
                  <span className="italic text-brand-gold">{archetype.name}</span>
                </h1>
                <p className="mt-3 font-serif italic text-xl text-brand-cream/85 leading-snug">
                  {archetype.strapline}
                </p>
                <p className="mt-4 text-[15px] leading-relaxed text-brand-cream/85">
                  {isOptimiser ? (
                    isParent ? (
                      <>{firstName}, no single system is holding {child} back. The plan below shows you how to sharpen what already works.</>
                    ) : (
                      <>{firstName}, no single system is holding you back. The plan below shows you how to sharpen what already works.</>
                    )
                  ) : isParent ? (
                    <>
                      {firstName}, {child} is currently being held back by{' '}
                      <strong className="text-brand-gold">{DIM_META[bottleneck].label}</strong>.
                      {nowGrades && wantGrades ? <> Fix it, and the {nowGrades} of today can become {wantGrades} on results day.</> : null}{' '}
                      The plan below shows you how.
                    </>
                  ) : (
                    <>
                      {firstName}, you&apos;re currently being held back by{' '}
                      <strong className="text-brand-gold">{DIM_META[bottleneck].label}</strong>.
                      {nowGrades && wantGrades ? <> Fix it, and the {nowGrades} of today can become {wantGrades} on results day.</> : null}{' '}
                      The plan below shows you how.
                    </>
                  )}
                </p>
              </div>

              <div className="rounded-2xl bg-white/[0.04] border border-brand-gold/20 p-5 flex flex-col items-center justify-center">
                <ScoreRing value={overall} />
                <div className="mt-3 flex flex-wrap gap-1.5 justify-center">
                  {DIMS.map((d) => {
                    const isB = d === bottleneck && !isOptimiser
                    return (
                      <span
                        key={d}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-transform duration-200 hover:-translate-y-0.5 ${
                          isB
                            ? 'bg-brand-gold text-brand-purple shadow-[0_6px_16px_rgba(201,169,110,.35)]'
                            : 'bg-white/[0.07] text-brand-cream/80 ring-1 ring-white/10'
                        }`}
                      >
                        {DIM_META[d].label}
                        <span className={`font-mono text-[11px] ${isB ? 'text-brand-purple/70' : 'text-brand-gold'}`}>{scores[d]}</span>
                        {isB && <span className="font-mono text-[9px] uppercase tracking-wider">· the leak</span>}
                      </span>
                    )
                  })}
                </div>
              </div>
            </div>

            <div className="mt-3 rounded-2xl bg-white p-5 [box-shadow:0_0_0_1px_rgba(201,169,110,.3),0_16px_32px_rgba(0,0,0,.3)]">
                  <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-brand-purple/55 text-center md:text-left">
                    {isParent ? `${child}'s journey to top grades` : 'Your journey to top grades'}
                  </p>
                  <div className="mt-5 flex flex-col md:flex-row items-center gap-6">
                    <div className="w-full flex-1">
                      <div className="mt-2 w-full flex items-end gap-2.5" aria-hidden="true">
                        {ladderRungs.map((g, i) => {
                          const last = i === 3
                          const H = ['h-10', 'h-16', 'h-24', 'h-36']
                          const T = ['text-sm', 'text-lg', 'text-xl', 'text-3xl']
                          const cls = last
                            ? 'bg-brand-purple text-brand-gold shadow-lg shadow-brand-purple/30'
                            : i === 0
                              ? 'bg-brand-purple/5 text-brand-text/40'
                              : i === 1
                                ? 'bg-brand-cream ring-1 ring-brand-purple/10 text-brand-purple/60'
                                : 'bg-brand-gold/25 ring-1 ring-brand-gold/45 text-brand-purple'
                          return (
                            <div key={i} className="relative flex-1 flex flex-col items-center gap-1.5">
                              {last && (
                                <span className="absolute -top-7 left-1/2 -translate-x-1/2 rounded-full bg-brand-gold px-3 py-1 text-[10px] font-bold text-brand-purple whitespace-nowrap shadow">
                                  Results day
                                </span>
                              )}
                              <span className={`w-full flex items-center justify-center rounded-xl font-serif font-bold whitespace-nowrap ${H[i]} ${T[i]} ${cls}`}>{g}</span>
                              <span className="text-[10px] font-semibold text-brand-text/55 text-center leading-tight">
                                {last ? (
                                  <>
                                    <span className="text-brand-gold font-bold">{isParent ? 'their new' : 'your new'}</span>
                                    <br />
                                    grades
                                  </>
                                ) : i === 0 ? (
                                  ladderPersonal && worryShown ? `${worryShown} today` : isParent ? 'where they start' : 'where you start'
                                ) : i === 1 ? (
                                  'content rebuilt'
                                ) : (
                                  'technique trained'
                                )}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                    <div className="hidden md:block text-2xl text-brand-gold" aria-hidden="true">→</div>
                    <div className="relative shrink-0 rounded-xl bg-brand-purple px-5 pb-4 pt-5 text-center shadow-lg shadow-brand-purple/40 transition-transform duration-300 hover:-translate-y-1.5 hover:rotate-1">
                      <span className="absolute -top-3 left-1/2 -translate-x-1/2 z-10 whitespace-nowrap rounded-full bg-brand-gold text-brand-purple text-[10px] font-bold px-3 py-0.5 shadow-lg">
                        where it leads
                      </span>
                      <p className="font-mono text-[9px] uppercase tracking-[0.15em] text-brand-cream/60">University offers</p>
                      <p className="mt-0.5 font-serif italic text-xl text-brand-cream">Congratulations!</p>
                      <p className="mt-1 max-w-[12rem] text-[11px] text-brand-cream/70 leading-snug">
                        {isParent ? <>{child}&apos;s firm choice has confirmed their place.</> : <>Your firm choice has confirmed your place.</>}
                      </p>
                      <span className="mt-2 inline-block rounded-full bg-brand-gold px-3 py-1 text-[10px] font-extrabold text-brand-purple shadow">
                        Offer confirmed ✓
                      </span>
                    </div>
                  </div>
                  <div className="mt-4 border-t border-brand-purple/10 pt-4">
                    <div className="flex flex-col md:flex-row items-center justify-center gap-6 md:gap-10">
                      <div className="relative shrink-0 w-[150px] md:w-[210px] rotate-2 rounded-2xl bg-white p-2 shadow-[0_0_0_1px_rgba(201,169,110,.35),0_12px_24px_rgba(46,37,87,.18)] transition-transform duration-300 hover:rotate-3 hover:-translate-y-2 hover:scale-[1.02]">
                        <Image
                          src="/photos/waleed-grad-portrait.jpg"
                          alt="Dr Waleed Ahmad, founder of A-Level Accelerators, at his medical school graduation"
                          width={640}
                          height={878}
                          unoptimized
                          className="w-full h-auto rounded-xl"
                        />
                        <div className="px-1 pt-2 pb-1 text-center">
                          <p className="text-[13px] md:text-sm font-bold text-brand-purple leading-tight">Dr Waleed Ahmad, MBBS</p>
                          <p className="mt-0.5 text-[10px] md:text-[11px] text-brand-purple/60 leading-tight">Founder, A-Level Accelerators</p>
                        </div>
                      </div>
                      <div className="max-w-xl text-center md:text-left">
                        <p className="font-serif font-bold tracking-tight text-2xl md:text-[1.9rem] leading-tight text-brand-purple">
                          {isParent
                            ? <>{child}&apos;s personalised plan is ready.</>
                            : <>Your personalised plan is ready.</>}
                        </p>
                        <p className="mt-3 text-[15px] md:text-base leading-relaxed text-brand-text/70">
                          Built from these answers by Dr Waleed Ahmad, MBBS. Over 6 years, we&apos;ve helped 1,000+
                          students towards top grades and first-choice university offers, and on average our students
                          jump two grades.
                        </p>
                        <a
                          href="#route"
                          onClick={scrollToRoute}
                          className="mt-6 inline-flex justify-center items-center rounded-full bg-brand-purple text-brand-cream px-10 py-4 text-lg md:px-12 md:py-5 md:text-xl font-bold hover:bg-brand-purple-light hover:-translate-y-0.5 transition-all shadow-[inset_0_-8px_10px_rgba(255,255,255,.12),0_10px_24px_rgba(46,37,87,.25)]"
                        >
                          {isParent
                            ? <>Show me {childName ? `${childName}'s` : "my child's"} plan</>
                            : 'Show me my plan'}
                          <span aria-hidden="true" className="ml-2">↓</span>
                        </a>
                      </div>
                    </div>
                  </div>
            </div>
          </motion.div>
        </div>
        <div aria-hidden="true" className="relative h-px bg-gradient-to-r from-transparent via-brand-gold/60 to-transparent" />
      </section>

      {/* ══ 01 · The finding ══ */}
      <Section number="01" title="The finding" lead="What your answers actually show">
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full bg-brand-gold text-brand-purple px-3.5 py-1.5 text-[13px] font-bold">
            {isParent ? `Profile: ${archetype.name}` : `Your profile: ${archetype.name}`}
          </span>
          {!isOptimiser && (
            <span className="rounded-full bg-brand-purple/[0.07] ring-1 ring-brand-purple/15 text-brand-purple px-3.5 py-1.5 text-[13px] font-bold">
              The leak: {DIM_META[bottleneck].label}
            </span>
          )}
          {worryShown && (
            <span className="rounded-full bg-brand-purple/[0.07] ring-1 ring-brand-purple/15 text-brand-purple px-3.5 py-1.5 text-[13px] font-bold">
              Watch list: {worryShown}
              {currentGrades[worryShown] ? ` · ${gradeLabel(currentGrades[worryShown])} now` : ''}
              {targetGrades[worryShown] ? ` · ${gradeLabel(targetGrades[worryShown])} wanted` : ''}
            </span>
          )}
        </div>
        <p className="mt-6 font-serif text-xl md:text-2xl text-brand-purple leading-snug">{firstDiagPara}</p>
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '0px 0px -60px 0px' }}
          transition={{ duration: 0.5, ease: EASE }}
          className={`${CARD} mt-6 border-l-4 border-l-brand-gold p-6 md:p-7 space-y-4 text-[1.02rem] text-brand-text/80 leading-relaxed transition-transform duration-200 hover:-translate-y-1`}
        >
          {restDiagParas.map((para, i) => (
            <p key={i}>{para}</p>
          ))}
        </motion.div>
      </Section>

      {/* ══ 02 · The route, for both reports: treatment straight after diagnosis ══ */}
      {routeSection}

      {/* ══ 03 · System scores ══ */}
      <section className="px-5 sm:px-6 py-12 md:py-16 bg-white/60 border-y border-brand-purple/[0.06]">
        <div className="max-w-3xl mx-auto">
          <p className={EYEBROW}>03 · The five systems</p>
          <h2 className="mt-3 font-serif font-bold tracking-tight text-2xl md:text-[2rem] leading-tight text-brand-purple">
            {isParent ? 'Their revision system, scored' : 'Your revision system, scored'}
          </h2>
          <p className="mt-3 text-brand-text/65 leading-relaxed max-w-xl">
            {isParent
              ? "Top grades run on five systems working together. Here's where each of theirs stands today."
              : "Top grades run on five systems working together. Here's where each of yours stands today."}
          </p>
          <div className="mt-8 space-y-5">
            {DIMS.map((d, i) => {
              const v = verdictFor(scores[d])
              const isB = d === bottleneck && !isOptimiser
              return (
                <div
                  key={d}
                  className={`${CARD} border-l-4 ${TONE_BORDER[v.tone]} p-5 transition-all duration-200 hover:-translate-y-1 hover:[box-shadow:0_0_0_1px_rgba(46,37,87,.07),0_6px_12px_rgba(46,37,87,.08),0_18px_34px_rgba(46,37,87,.12)] ${
                    isB ? 'ring-2 ring-brand-gold' : ''
                  }`}
                >
                  <div className="flex items-center gap-4">
                    <DimRing value={scores[d]} color={TONE_HEX[v.tone]} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h3 className="font-serif font-bold text-lg text-brand-purple">{DIM_META[d].label}</h3>
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${TONE_CHIP[v.tone]}`}>{v.label}</span>
                        {isB && (
                          <span className="rounded-full bg-brand-gold text-brand-purple px-2.5 py-0.5 text-[11px] font-bold">
                            Fix first
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-sm text-brand-text/55 italic">
                        {isParent ? DIM_META[d].questionParent : DIM_META[d].question}
                      </p>
                    </div>
                    <p className="font-serif font-bold text-3xl md:text-4xl text-brand-purple tabular-nums shrink-0">
                      <CountUp value={scores[d]} />
                      <span className="text-sm text-brand-purple/40 font-sans font-semibold"> /100</span>
                    </p>
                  </div>
                  <div className="mt-4 h-2 rounded-full bg-brand-purple/[0.08] overflow-hidden">
                    <motion.div
                      className={`h-full rounded-full ${TONE_BAR[v.tone]}`}
                      initial={{ width: 0 }}
                      whileInView={{ width: `${scores[d]}%` }}
                      viewport={{ once: true, margin: '0px 0px -60px 0px' }}
                      transition={{ duration: 0.9, ease: EASE, delay: i * 0.06 }}
                    />
                  </div>
                  <p className="mt-3 text-[15px] text-brand-text/75 leading-snug">{dimNote(d, scores[d], taker)}</p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* ══ Callback side door: asked again where they are warmest, after the
          scores have shown them the leak ══ */}
      <section id="callback" className="px-5 sm:px-6 py-10 md:py-12 scroll-mt-6">
        <div className="max-w-3xl mx-auto">
          <CallbackCard email={email} child={child} isParent={isParent} />
        </div>
      </section>

      {/* ══ 04 · The hours leak ══ */}
      <Section
        number="04"
        title="Where the hours go"
        lead={
          isOptimiser
            ? isParent
              ? 'Their hours are mostly landing where they should'
              : 'Your hours are mostly landing where they should'
            : "The expensive part isn't the hours. It's where they go."
        }
      >
        <div className={`${CARD} p-6 md:p-8`}>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-brand-purple/50">
            A typical week, based on your answers
          </p>
          <div className="mt-5 flex flex-wrap gap-1.5" aria-hidden="true">
            {Array.from({ length: blocks }).map((_, i) => {
              const isLeak = i < leakBlocks
              return (
                <motion.span
                  key={i}
                  initial={{ opacity: 0, scale: 0.6 }}
                  whileInView={{ opacity: 1, scale: 1 }}
                  viewport={{ once: true, margin: '0px 0px -40px 0px' }}
                  transition={{ duration: 0.3, ease: EASE, delay: i * 0.05 }}
                  className={`flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-lg text-[10px] font-mono font-bold ${
                    isLeak
                      ? 'bg-brand-purple/[0.07] text-brand-purple/35 border border-dashed border-brand-purple/30'
                      : 'bg-brand-gold/25 text-brand-purple ring-1 ring-brand-gold/40'
                  }`}
                >
                  1h
                </motion.span>
              )
            })}
          </div>
          <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <span className="inline-flex items-center gap-2 text-brand-text/70">
              <span className="h-3 w-3 rounded bg-brand-gold/60 ring-1 ring-brand-gold" aria-hidden="true" />
              High-yield: retrieval, papers, spaced returns
            </span>
            <span className="inline-flex items-center gap-2 text-brand-text/70">
              <span className="h-3 w-3 rounded bg-brand-purple/10 border border-dashed border-brand-purple/30" aria-hidden="true" />
              Low-yield: re-reading, copying, recognising
            </span>
          </div>
          <p className="mt-6 text-lg md:text-xl font-serif text-brand-purple leading-snug">
            {isOptimiser ? (
              <>Of {isParent ? 'their' : 'your'} {hoursLeak.weeklyPhrase} weekly hours, only around{' '}
              <span className="font-bold">{hoursLeak.lowYieldHours}</span> look low-yield. That is what strong looks like.</>
            ) : (
              <>About <span className="font-bold text-3xl">{hoursLeak.lowYieldHours}</span> of {isParent ? 'their' : 'your'}{' '}
              {hoursLeak.weeklyPhrase} weekly hours are going into work that{' '}
              <span className="italic text-brand-gold">feels</span> productive but scores very little.</>
            )}
          </p>
          <p className="mt-3 text-sm text-brand-text/55 leading-relaxed">
            {isParent
              ? "Based on what you told me about their default methods. The point isn't more hours. It's making the same hours score."
              : "Based on what you told me about your default methods. The point isn't more hours. It's making the same hours score."}
          </p>
        </div>
      </Section>

      {/* ══ 05 · Fix this first ══ */}
      <section className="px-5 sm:px-6 py-12 md:py-16 bg-white/60 border-y border-brand-purple/[0.06]">
        <div className="max-w-3xl mx-auto">
          <p className={EYEBROW}>05 · The prescription</p>
          <h2 className="mt-3 font-serif font-bold tracking-tight text-2xl md:text-[2rem] leading-tight text-brand-purple">
            {prescription.headline}
          </h2>
          <p className="mt-3 text-brand-text/70 leading-relaxed max-w-xl">{prescription.why}</p>
          {isParent && (
            <p className="mt-4 rounded-xl border border-brand-gold/30 bg-brand-gold/[0.08] px-4 py-3 text-sm text-brand-text/75 leading-relaxed max-w-xl">
              These steps are written as instructions to {child}, on purpose: they&apos;re the handover. Show
              them this page, or better, sit with them for the first one.
            </p>
          )}
          <div className="mt-8 space-y-4">
            {prescription.steps.map((step, i) => (
              <motion.div
                key={step.title}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '0px 0px -60px 0px' }}
                transition={{ duration: 0.5, ease: EASE, delay: i * 0.08 }}
                className={`${CARD} border-l-4 border-l-brand-gold p-5 md:p-6 flex gap-4 transition-transform duration-200 hover:-translate-y-1`}
              >
                <span className="font-mono text-sm font-bold text-brand-gold pt-0.5">0{i + 1}</span>
                <div>
                  <h3 className="font-serif font-bold text-lg text-brand-purple">{step.title}</h3>
                  <p className="mt-1.5 text-[15px] text-brand-text/75 leading-relaxed">{step.detail}</p>
                </div>
              </motion.div>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <a
              href={`/blog/${prescription.articleSlug}/`}
              className="font-semibold text-brand-purple underline underline-offset-4 decoration-brand-gold/60 hover:text-brand-gold transition"
            >
              Read: {prescription.articleTitle}
            </a>
            {prescription.blurtingTemplate && (
              <a
                href="/A-Level-Accelerators-Blurting-Template.pdf"
                className="font-semibold text-brand-purple underline underline-offset-4 decoration-brand-gold/60 hover:text-brand-gold transition"
              >
                Download the free blurting template
              </a>
            )}
          </div>
        </div>
      </section>

      {/* ══ 06 · Next 7 days ══ */}
      <Section number="06" title="The plan" lead={isParent ? `${childName ? `${childName}'s` : 'Their'} next 7 days` : 'Your next 7 days'}>
        <p className="text-brand-text/65 leading-relaxed max-w-xl -mt-2 mb-8">
          {isParent
            ? 'Small, specific, and in order. Put it somewhere visible and let the ticking-off do the nagging for you.'
            : 'Small, specific, and in order. Do these and next week starts from a different place.'}
        </p>
        <ol className="relative space-y-0 border-l-2 border-brand-purple/15 ml-3">
          {plan.map((item, i) => {
            const tone = PLAN_TONES[i % PLAN_TONES.length]
            return (
              <motion.li
                key={item.day}
                initial={{ opacity: 0, x: -12 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true, margin: '0px 0px -40px 0px' }}
                transition={{ duration: 0.45, ease: EASE, delay: i * 0.05 }}
                className="relative pl-8 pb-8 last:pb-0"
              >
                <span aria-hidden="true" className={`absolute -left-[9px] top-1 h-4 w-4 rounded-full ${tone.dot} ring-4 ring-brand-cream`} />
                <span className={`inline-block rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-[0.14em] ${tone.chip}`}>
                  {item.day}
                </span>
                <h3 className="mt-2 font-serif font-bold text-lg text-brand-purple">{item.task}</h3>
                <p className="mt-1 text-[15px] text-brand-text/70 leading-relaxed max-w-xl">{item.detail}</p>
                {item.action === 'strategy' &&
                  (email ? (
                    <button
                      type="button"
                      onClick={() => {
                        trackFunnel('diagnostic_route_click', {
                          placement: 'plan_day1',
                          target: 'callback_card',
                          route: routing.primary.name,
                          taker: isParent ? 'parent' : 'student',
                        })
                        document.getElementById('callback-bottom')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' })
                      }}
                      className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-purple underline underline-offset-4 decoration-brand-gold/60 hover:text-brand-gold transition"
                    >
                      Pick a time for the call
                      <span aria-hidden="true">→</span>
                    </button>
                  ) : (
                    <a
                      href={BOOK_A_CALL_LINK}
                      onClick={trackRoute('plan_day1', 'book_a_call')}
                      className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-purple underline underline-offset-4 decoration-brand-gold/60 hover:text-brand-gold transition"
                    >
                      Book the call
                      <span aria-hidden="true">→</span>
                    </a>
                  ))}
                {item.action === 'tracker' && (
                  <a
                    href="/revision-tracker/"
                    className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-purple underline underline-offset-4 decoration-brand-gold/60 hover:text-brand-gold transition"
                  >
                    Open the free Revision Tracker
                    <span aria-hidden="true">→</span>
                  </a>
                )}
              </motion.li>
            )
          })}
        </ol>
      </Section>

      {/* ══ Closing reprise: back to the route without scrolling up ══ */}
      <section className="px-5 sm:px-6 py-12 md:py-16 bg-[#241d47]">
        <div className="max-w-3xl mx-auto text-center">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-brand-gold">The next step</p>
          <h2 className="mt-3 font-serif font-bold tracking-tight text-2xl md:text-3xl text-brand-cream leading-tight">
            Ready when you are
          </h2>
          <p className="mt-3 text-brand-cream/70 leading-relaxed max-w-xl mx-auto">
            {isParent ? (
              <>
                The call is free, it&apos;s with me, and you leave with {child}&apos;s plan. Pick a slot that
                suits you.
              </>
            ) : (
              <>The call is free, it&apos;s with me, and you leave with your plan. Pick a slot that suits you.</>
            )}
          </p>
          <div className="mt-7 flex flex-col sm:flex-row justify-center gap-3">
            <a
              href={BOOK_A_CALL_LINK}
              onClick={trackRoute('closing_band', 'book_a_call')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex justify-center items-center rounded-full bg-brand-gold text-brand-purple px-8 py-4 font-bold hover:bg-brand-gold-light hover:-translate-y-0.5 transition-all shadow-lg"
            >
              {callCta}
              <span aria-hidden="true" className="ml-2">→</span>
            </a>
          </div>
          <p className="mt-5 text-sm text-brand-cream/55">
            <a href="#route" onClick={scrollToRoute} className="underline underline-offset-4 hover:text-brand-gold transition">
              Read the full recommendation again
            </a>
          </p>
          <div id="callback-bottom" className="mt-10 text-left">
            <CallbackCard email={email} child={child} isParent={isParent} dark />
          </div>
        </div>
      </section>

      {/* ══ Actions footer ══ */}
      <section className="px-5 sm:px-6 py-12 md:py-16 print:hidden">
        <div className="max-w-3xl mx-auto">
          <div className={`${CARD} p-6 md:p-8`}>
            <div className="flex flex-col sm:flex-row sm:items-center gap-5 sm:gap-8">
              <div className="flex-1">
                <h3 className="font-serif font-bold text-xl text-brand-purple">Keep your report</h3>
                <p className="mt-1 text-sm text-brand-text/60 leading-relaxed">
                  Download your profile card, or come back any time: this page remembers your result on this device.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={downloadCard}
                  disabled={downloading}
                  className="inline-flex items-center gap-2 rounded-full bg-brand-gold text-brand-purple px-6 py-3 font-bold hover:bg-brand-gold-light hover:-translate-y-0.5 transition-all disabled:opacity-60"
                >
                  {downloading ? 'Preparing…' : 'Download my card'}
                </button>
                <button
                  type="button"
                  onClick={onRetake}
                  className="inline-flex items-center rounded-full border-2 border-brand-purple/20 text-brand-purple px-6 py-3 font-semibold hover:border-brand-gold hover:text-brand-gold transition"
                >
                  Retake
                </button>
              </div>
            </div>
          </div>
          <p className="mt-6 text-center text-sm text-brand-text/55">
            {isParent
              ? "Read it with them. It starts a better conversation than asking whether they've revised."
              : 'Share it with whoever pays for things in your house.'}
          </p>
        </div>
      </section>
      {email && <StickyCallBar isParent={isParent} child={child} onClick={scrollToCallback} />}
    </div>
  )
}

/* ── Downloadable share card (1080 x 1350, Instagram portrait) ── */
function drawShareCard(
  name: string,
  archetypeName: string,
  strapline: string,
  overall: number,
  scores: import('@/lib/diagnostic').Scores
) {
  const W = 1080
  const H = 1350
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const c = cv.getContext('2d')
  if (!c) return

  /* Background */
  const bg = c.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#241d47')
  bg.addColorStop(1, '#2E2557')
  c.fillStyle = bg
  c.fillRect(0, 0, W, H)

  /* Gold glow */
  const glow = c.createRadialGradient(W * 0.85, H * 0.1, 40, W * 0.85, H * 0.1, 500)
  glow.addColorStop(0, 'rgba(201,169,110,0.22)')
  glow.addColorStop(1, 'rgba(201,169,110,0)')
  c.fillStyle = glow
  c.fillRect(0, 0, W, H)

  /* Header */
  c.fillStyle = '#C9A96E'
  c.font = 'bold 30px Menlo, monospace'
  c.textAlign = 'center'
  c.fillText('THE REVISION DIAGNOSTIC', W / 2, 120)
  c.fillStyle = 'rgba(251,248,243,0.55)'
  c.font = '26px Menlo, monospace'
  c.fillText((name ? name.toUpperCase() + "'S " : 'MY ') + 'REVISION PROFILE', W / 2, 168)

  /* Archetype */
  c.fillStyle = '#C9A96E'
  c.font = 'italic bold 108px Georgia, serif'
  let label = archetypeName
  while (c.measureText(label).width > W - 120) {
    c.font = `italic bold ${parseInt(c.font.match(/\d+/)![0]) - 6}px Georgia, serif`
  }
  c.fillText(label, W / 2, 330)
  c.fillStyle = 'rgba(251,248,243,0.85)'
  c.font = 'italic 40px Georgia, serif'
  c.fillText(strapline, W / 2, 400)

  /* Score ring: number centred inside, label sits clear below the ring */
  const cx = W / 2
  const cy = 590
  const r = 135
  c.lineWidth = 24
  c.strokeStyle = 'rgba(251,248,243,0.12)'
  c.beginPath()
  c.arc(cx, cy, r, 0, Math.PI * 2)
  c.stroke()
  c.strokeStyle = '#C9A96E'
  c.lineCap = 'round'
  c.beginPath()
  c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * overall) / 100)
  c.stroke()
  c.fillStyle = '#FBF8F3'
  c.font = 'bold 110px Georgia, serif'
  c.textAlign = 'center'
  c.fillText(String(overall), cx, cy + 38)
  c.fillStyle = 'rgba(251,248,243,0.55)'
  c.font = '24px Menlo, monospace'
  c.fillText('SYSTEM SCORE / 100', cx, cy + r + 52)

  /* Dimension bars */
  const dims: [string, number][] = [
    ['Method', scores.method],
    ['Retention', scores.retention],
    ['Exam Craft', scores.examCraft],
    ['Targeting', scores.prioritisation],
    ['Consistency', scores.consistency],
  ]
  const barX = 160
  const barW = W - 2 * barX
  let y = 878
  c.textAlign = 'left'
  dims.forEach(([lbl, val]) => {
    c.fillStyle = 'rgba(251,248,243,0.8)'
    c.font = 'bold 26px -apple-system, Arial, sans-serif'
    c.fillText(lbl, barX, y)
    c.textAlign = 'right'
    c.fillStyle = '#C9A96E'
    c.font = 'bold 26px Menlo, monospace'
    c.fillText(String(val), barX + barW, y)
    c.textAlign = 'left'
    /* Track */
    c.fillStyle = 'rgba(251,248,243,0.12)'
    roundRect(c, barX, y + 12, barW, 14, 7)
    c.fill()
    /* Fill */
    c.fillStyle = '#C9A96E'
    roundRect(c, barX, y + 12, Math.max(14, (barW * val) / 100), 14, 7)
    c.fill()
    y += 66
  })

  /* Footer, spaced clear of the last bar */
  c.textAlign = 'center'
  c.fillStyle = 'rgba(251,248,243,0.5)'
  c.font = '24px Menlo, monospace'
  c.fillText('Find your profile free at', W / 2, H - 108)
  c.fillStyle = '#FBF8F3'
  c.font = 'bold 30px Menlo, monospace'
  c.fillText('alevelaccelerators.com/revision-diagnostic', W / 2, H - 62)

  cv.toBlob((blob) => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'my-revision-profile.png'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }, 'image/png')
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath()
  c.moveTo(x + r, y)
  c.arcTo(x + w, y, x + w, y + h, r)
  c.arcTo(x + w, y + h, x, y + h, r)
  c.arcTo(x, y + h, x, y, r)
  c.arcTo(x, y, x + w, y, r)
  c.closePath()
}

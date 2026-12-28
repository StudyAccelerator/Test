'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { AnimatePresence, motion } from 'framer-motion'
import Header from '@/components/header'
import Footer from '@/components/footer'
import { ScrollFade } from '@/components/ui/scroll-fade'
import { HeroHeadline, HeroWord, HeroFade } from '@/components/home/hero-reveal'
import Quiz from '@/components/diagnostic/quiz'
import Report from '@/components/diagnostic/report'
import {
  Answers,
  Diagnosis,
  LANDING_FAQS,
  QUESTIONS,
  Taker,
  diagnose,
  gradesToString,
  isAnswered,
  scoresToString,
  supportDetailString,
  supportLabel,
  supportNeededLabel,
  worryGradeLabel,
  yearGroupString,
} from '@/lib/diagnostic'
import { subscribeDiagnostic } from '@/lib/mailerlite'
import { checkPhone } from '@/lib/phone'
import { trackFunnel, captureAttribution, getAttribution, trackDiagnosticLead } from '@/lib/analytics'

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void
    gtag?: (...args: unknown[]) => void
  }
}

const EASE = [0.22, 1, 0.36, 1] as const
const CARD =
  'rounded-2xl bg-white [box-shadow:0_0_0_1px_rgba(46,37,87,.05),0_2px_4px_rgba(46,37,87,.05),0_12px_24px_rgba(46,37,87,.06)]'
const EYEBROW = 'font-mono text-xs uppercase tracking-[0.2em] text-brand-purple/60'

type Stage = 'intro' | 'fork' | 'quiz' | 'analysing' | 'gate' | 'report'

const STORAGE_KEY = 'ala-diagnostic-v1'

interface Stored {
  v: 1
  answers: Answers
  firstName: string
  unlockedAt: string | null
  /* Added with the parent path. Absent in older saves, which were all student runs. */
  taker?: Taker
  childName?: string
  /* Added 21 August 2026 for the in-report callback request */
  email?: string
}

function loadStored(): Stored | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed?.v !== 1) return null
    return parsed as Stored
  } catch {
    return null
  }
}

function saveStored(s: Stored) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
  } catch {
    /* private mode: the session still works, it just will not persist */
  }
}

const allAnswered = (answers: Answers) => QUESTIONS.every((q) => isAnswered(q, answers))

export default function DiagnosticApp() {
  const [stage, setStage] = useState<Stage>('intro')
  const [answers, setAnswers] = useState<Answers>({})
  const [firstName, setFirstName] = useState('')
  const [childName, setChildName] = useState('')
  const [leadEmail, setLeadEmail] = useState('')
  const [taker, setTaker] = useState<Taker | null>(null)
  const [diagnosis, setDiagnosis] = useState<Diagnosis | null>(null)
  const [resumeCount, setResumeCount] = useState(0)
  /* ?start=1: paid traffic skips the landing page (13 September 2026). Run as
     an A/B in Ads Manager with two otherwise identical ads, one URL with the
     flag and one without. `direct` marks a RESUMED run jumping straight to the
     quiz (its question-one header gives the context the fork hero would have);
     `directEntry` marks a fresh direct visitor, who gets the fork rendered as
     a mini landing instead (2 October 2026, Waleed's call: parents forward the
     link to their teenager, so the who-is-answering fork must survive). */
  const [direct, setDirect] = useState(false)
  const [directEntry, setDirectEntry] = useState(false)
  /* ?h=<key>: which mini-landing headline to show (see FORK_HEADLINES) */
  const [hero, setHero] = useState('default')

  /* Restore a previous run: unlocked report, or progress mid-quiz. Saves that
     predate the fork have no taker; every one of those was a student run.
     A ?for=parents deep link (for parent-facing ads) preselects the fork. */
  useEffect(() => {
    /* Remember which ad (utm tags, click id, referrer) brought this visitor,
       before anything else can change the URL. */
    captureAttribution()
    let paramTaker: Taker | null = null
    let startNow = false
    try {
      const qs = new URLSearchParams(window.location.search)
      const param = qs.get('for')
      if (param === 'parents' || param === 'parent') paramTaker = 'parent'
      if (param === 'students' || param === 'student') paramTaker = 'student'
      startNow = qs.get('start') === '1'
      const h = qs.get('h')
      if (h && h in FORK_HEADLINES) setHero(h)
    } catch {}
    const stored = loadStored()
    if (stored) {
      setAnswers(stored.answers)
      setFirstName(stored.firstName)
      setChildName(stored.childName ?? '')
      setLeadEmail(stored.email ?? '')
      const storedTaker = stored.taker ?? (Object.keys(stored.answers).length > 0 ? 'student' : null)
      if (storedTaker) setTaker(storedTaker)
      if (stored.unlockedAt && allAnswered(stored.answers)) {
        setDiagnosis(diagnose(stored.answers, storedTaker ?? 'student'))
        setStage('report')
        return
      }
      /* Count answered QUESTIONS, not stored keys: follow-up keys like
         preYear and supportDetail would otherwise read "21 of 20 done". */
      setResumeCount(QUESTIONS.filter((q) => isAnswered(q, stored.answers)).length)
      if (storedTaker) {
        if (startNow) {
          setDirect(true)
          setStage('quiz')
        }
        return
      }
    }
    if (paramTaker) setTaker(paramTaker)
    if (startNow) {
      setDirectEntry(true)
      setStage('fork')
    }
  }, [])

  const persist = useCallback(
    (partial: Partial<Stored>) => {
      const current = loadStored()
      saveStored({
        v: 1,
        answers: current?.answers ?? {},
        firstName: current?.firstName ?? '',
        unlockedAt: current?.unlockedAt ?? null,
        taker: taker ?? current?.taker,
        childName: current?.childName ?? '',
        email: current?.email ?? '',
        ...partial,
      })
    },
    [taker]
  )

  const handleAnswer = useCallback(
    (id: string, value: string | string[]) => {
      setAnswers((prev) => {
        const next = { ...prev, [id]: value }
        /* Funnel: the first answer is the real start, and halfway is where a
           long quiz usually loses people. Counted with the same isAnswered
           rule the quiz itself uses, so follow-up keys like supportDetail
           and the per-subject grade grids cannot make it fire early. Each
           fires once per run, on the transition. */
        /* `a[q.id] !== undefined` first, because isAnswered is vacuously true
           for the two grade grids before any subject is chosen (an empty
           list passes .every), which made this counter start at 2 and meant
           diagnostic_start could never fire. */
        const countAnswered = (a: Answers) =>
          QUESTIONS.filter((q) => a[q.id] !== undefined && isAnswered(q, a)).length
        const answeredBefore = countAnswered(prev)
        const answeredNow = countAnswered(next)
        if (answeredBefore === 0 && answeredNow > 0) {
          trackFunnel('diagnostic_start', { taker: taker ?? 'unknown' })
        }
        const half = Math.ceil(QUESTIONS.length / 2)
        if (answeredBefore < half && answeredNow >= half) {
          trackFunnel('diagnostic_halfway', { taker: taker ?? 'unknown', answered: answeredNow })
        }
        /* Changing subjects can invalidate the worry answer, per-subject
           grades, and any tutored-subjects follow-up */
        if (id === 'subjects') {
          const list = value as string[]
          const worry = next.worry as string | undefined
          if (worry && worry !== 'unsure' && !list.includes(worry)) delete next.worry
          for (const key of ['currentGrades', 'targetGrades'] as const) {
            const pairs = next[key] as string[] | undefined
            if (pairs) next[key] = pairs.filter((p) => list.includes(p.slice(0, p.lastIndexOf('|'))))
          }
          const detail = next.supportDetail
          if (Array.isArray(detail)) next.supportDetail = detail.filter((s) => list.includes(s))
        }
        /* A different support answer means the old follow-up no longer applies */
        if (id === 'support') delete next.supportDetail
        persist({ answers: next, unlockedAt: null })
        return next
      })
    },
    [persist, taker]
  )

  /* Start: straight to the quiz when the path is already known (resume or
     deep link), otherwise to the fork. */
  const startQuiz = () => {
    setStage(taker ? 'quiz' : 'fork')
    window.scrollTo({ top: 0 })
  }

  const chooseTaker = (t: Taker) => {
    setTaker(t)
    const current = loadStored()
    saveStored({
      v: 1,
      answers: current?.answers ?? {},
      firstName: current?.firstName ?? '',
      unlockedAt: null,
      taker: t,
      childName: current?.childName ?? '',
      email: current?.email ?? '',
    })
    setStage('quiz')
    window.scrollTo({ top: 0 })
  }

  const handleQuizComplete = () => {
    /* Every question answered. The gap between this and generate_lead is the
       most valuable number on the funnel: people who did the whole diagnostic
       and then would not hand over their details. */
    trackFunnel('diagnostic_questions_done', { taker: taker ?? 'unknown' })
    setStage('analysing')
    window.scrollTo({ top: 0 })
  }

  const handleAnalysed = useCallback(() => setStage('gate'), [])

  const handleUnlock = (name: string, child: string, email: string) => {
    setFirstName(name)
    setChildName(child)
    setLeadEmail(email)
    setDiagnosis(diagnose(answers, taker ?? 'student'))
    saveStored({
      v: 1,
      answers,
      firstName: name,
      unlockedAt: new Date().toISOString(),
      taker: taker ?? 'student',
      childName: child,
      email,
    })
    trackFunnel('diagnostic_report_viewed', { taker: taker ?? 'unknown' })
    setStage('report')
    window.scrollTo({ top: 0 })
  }

  const handleRetake = () => {
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {}
    setAnswers({})
    setDiagnosis(null)
    setResumeCount(0)
    setTaker(null)
    setStage('fork')
    window.scrollTo({ top: 0 })
  }

  return (
    <>
      {(stage === 'intro' || stage === 'report') && <Header />}
      {stage === 'intro' && <Landing onStart={startQuiz} resumeCount={resumeCount} taker={taker} />}
      {stage === 'fork' && <Fork onChoose={chooseTaker} onExit={() => setStage('intro')} direct={directEntry} hero={hero} voice={taker ?? 'student'} />}
      {stage === 'quiz' && (
        <Quiz
          answers={answers}
          taker={taker ?? 'student'}
          onAnswer={handleAnswer}
          onComplete={handleQuizComplete}
          onExit={() => setStage('intro')}
          direct={direct}
        />
      )}
      {stage === 'analysing' && <Analysing onDone={handleAnalysed} />}
      {stage === 'gate' && <EmailGate answers={answers} taker={taker ?? 'student'} onUnlock={handleUnlock} />}
      {stage === 'report' && diagnosis && (
        <Report
          diagnosis={diagnosis}
          answers={answers}
          firstName={firstName || 'you'}
          taker={taker ?? 'student'}
          childName={childName}
          email={leadEmail}
          onRetake={handleRetake}
        />
      )}
      {(stage === 'intro' || stage === 'report') && <Footer />}
    </>
  )
}

/* ════════════════════════════════════════════════════════════════════════
   Fork: who is this diagnostic for?
   ═══════════════════════════════════════════════════════════════════════ */

/* Mini-landing headlines for the direct entry, selected by ?h=<key> so an ad
   angle can land on a matching headline (round 4 angle test, 2 October 2026).
   Every funnel event carries `hero` so GA4 can compare them. */
type ForkCopy = { title: string; sub: string }
/* Each key has a student voice and a parent voice; ?for=parents (every parent
   ad URL) picks the parent one, so the headline addresses the person the ad
   reached while the cards below still let them hand the link to their child. */
const FORK_HEADLINES: Record<string, { student: ForkCopy; parent: ForkCopy }> = {
  default: {
    student: {
      title: "Find out what's holding you back from A* grades in 4 minutes",
      sub: '20 questions about how you actually revise. Instant report: where the marks are leaking, and what to change first.',
    },
    parent: {
      title: "Find out what's holding your child back from A* grades in 4 minutes",
      sub: '20 questions about how they actually revise. Instant report: where the marks are leaking, and what to change first.',
    },
  },
  medic: {
    student: {
      title: 'Is your revision good enough for medicine? Find out in 4 minutes',
      sub: '20 questions about how you actually revise. Instant report: where the marks are leaking, and what to change before the grades have to carry the application.',
    },
    parent: {
      title: "Is your child's revision good enough for medicine? Find out in 4 minutes",
      sub: '20 questions about how they actually revise. Instant report: where the marks are leaking, and what to change before the grades have to carry the application.',
    },
  },
  stuck: {
    student: {
      title: 'Find out why your grade is stuck, in 4 minutes',
      sub: '20 questions about how you actually revise. Instant report: where the marks are leaking, and what to change first.',
    },
    parent: {
      title: "Find out why your child's grade is stuck, in 4 minutes",
      sub: '20 questions about how they actually revise. Instant report: where the marks are leaking, and what to change first.',
    },
  },
}

function Fork({
  onChoose,
  onExit,
  direct = false,
  hero = 'default',
  voice = 'student',
}: {
  onChoose: (t: Taker) => void
  onExit: () => void
  direct?: boolean
  hero?: string
  voice?: Taker
}) {
  const copy = (FORK_HEADLINES[hero] ?? FORK_HEADLINES.default)[voice === 'parent' ? 'parent' : 'student']
  /* `direct` renders the fork as a MINI LANDING for ?start=1 ad traffic
     (2 October 2026): the ad already sold the click, so this one screen does
     the whole landing job (headline, promise, who built it) and the only
     decision is who's answering. The full landing page never shows. */
  return (
    <div className="min-h-[100svh] flex flex-col bg-brand-cream">
      {!direct && (
        <div className="max-w-3xl w-full mx-auto px-5 pt-6">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-purple/60 hover:text-brand-purple transition -ml-1 px-1 py-1"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
            Back
          </button>
        </div>
      )}
      <div className="flex-1 flex items-center justify-center px-5 py-14">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: EASE }}
          className="w-full max-w-2xl"
        >
          {direct ? (
            <>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-brand-gold mb-4 text-center">
                Free revision diagnostic
              </p>
              <h1 className="font-serif font-bold tracking-tight text-3xl sm:text-[2.6rem] text-brand-purple text-center leading-tight">
                {copy.title}
              </h1>
              <p className="mt-3 text-center text-brand-text/60 leading-relaxed max-w-lg mx-auto">{copy.sub}</p>
              <div className="mt-5 flex items-center justify-center gap-3">
                <Image
                  src="/photos/waleed-grad-portrait.jpg"
                  alt="Dr Waleed Ahmad"
                  width={96}
                  height={96}
                  unoptimized
                  className="h-11 w-11 shrink-0 rounded-full object-cover object-top ring-2 ring-brand-gold/50"
                />
                <div className="leading-tight text-left">
                  <p className="text-sm font-bold text-brand-purple">Built by Dr Waleed Ahmad, MBBS</p>
                  <p className="text-xs text-brand-text/60">NHS doctor &middot; 1,000+ A-level students over 6 years</p>
                </div>
              </div>
              <p className="mt-9 text-center font-mono text-xs uppercase tracking-[0.2em] text-brand-purple/50">
                Who&apos;s answering?
              </p>
            </>
          ) : (
            <>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-brand-gold mb-4 text-center">Before we start</p>
              <h1 className="font-serif font-bold tracking-tight text-3xl sm:text-4xl text-brand-purple text-center leading-tight">
                Who&apos;s taking this?
              </h1>
              <p className="mt-3 text-center text-brand-text/60 leading-relaxed max-w-md mx-auto">
                Same diagnosis either way. The questions are just written for whoever&apos;s answering.
              </p>
            </>
          )}
          <div className={`${direct ? 'mt-4' : 'mt-9'} grid sm:grid-cols-2 gap-4`}>
            <button
              type="button"
              onClick={() => onChoose('student')}
              className={`${CARD} group p-6 sm:p-7 text-left transition-all duration-200 hover:-translate-y-1 hover:[box-shadow:0_0_0_2px_rgba(201,169,110,.6),0_16px_32px_rgba(46,37,87,.14)]`}
            >
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-purple/[0.07] text-xl" aria-hidden="true">
                🎓
              </span>
              <h2 className="mt-4 font-serif font-bold text-2xl text-brand-purple">I&apos;m the student</h2>
              <p className="mt-2 text-[15px] text-brand-text/65 leading-relaxed">
                Taking A-levels and want to know where your marks are leaking.
              </p>
              <span className="mt-4 inline-flex items-center gap-1.5 font-semibold text-brand-gold">
                Start my diagnostic
                <span aria-hidden="true" className="transition-transform duration-200 group-hover:translate-x-0.5">→</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => onChoose('parent')}
              className={`${CARD} group p-6 sm:p-7 text-left transition-all duration-200 hover:-translate-y-1 hover:[box-shadow:0_0_0_2px_rgba(201,169,110,.6),0_16px_32px_rgba(46,37,87,.14)]`}
            >
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-gold/15 text-xl" aria-hidden="true">
                👨‍👧
              </span>
              <h2 className="mt-4 font-serif font-bold text-2xl text-brand-purple">I&apos;m a parent</h2>
              <p className="mt-2 text-[15px] text-brand-text/65 leading-relaxed">
                Watching your child work hard for grades that don&apos;t show it.
              </p>
              <span className="mt-4 inline-flex items-center gap-1.5 font-semibold text-brand-gold">
                Start the diagnostic
                <span aria-hidden="true" className="transition-transform duration-200 group-hover:translate-x-0.5">→</span>
              </span>
            </button>
          </div>
          <p className="mt-6 text-center text-sm text-brand-text/50 leading-relaxed max-w-md mx-auto">
            Parents: it works best with your teenager next to you, but answering from what you see day to day works too.
          </p>
        </motion.div>
      </div>
    </div>
  )
}

/* ════════════════════════════════════════════════════════════════════════
   Landing
   ═══════════════════════════════════════════════════════════════════════ */

function MiniRing({ value }: { value: number }) {
  const R = 26
  const C = 2 * Math.PI * R
  return (
    <div className="relative h-16 w-16">
      <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
        <circle cx="32" cy="32" r={R} fill="none" stroke="rgba(251,248,243,.15)" strokeWidth="5" />
        <circle
          cx="32"
          cy="32"
          r={R}
          fill="none"
          stroke="#C9A96E"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - value / 100)}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-serif font-bold text-lg text-brand-cream">
        {value}
      </span>
    </div>
  )
}

function ReportPreviewCluster() {
  return (
    <div className="relative max-w-md mx-auto lg:max-w-none w-full min-w-0" aria-hidden="true">
      {/* Dark report cover */}
      <HeroFade delay={0.35}>
        <div className="relative rounded-2xl bg-[#241d47] p-6 shadow-[0_0_0_1px_rgba(201,169,110,.25),0_24px_48px_rgba(46,37,87,.35)] sm:-rotate-1 transition-transform duration-300 hover:rotate-0 hover:-translate-y-2">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-brand-gold">Revision Diagnostic · Report</p>
              <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.15em] text-brand-cream/50">Your revision profile</p>
              <p className="mt-1 font-serif font-bold italic text-3xl text-brand-gold">The Grinder</p>
              <p className="mt-1 font-serif italic text-sm text-brand-cream/75">Hours in. Marks missing.</p>
            </div>
            <MiniRing value={54} />
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {[
              ['Method', '31'],
              ['Retention', '44'],
              ['Exam Craft', '62'],
            ].map(([l, v]) => (
              <span key={l} className="rounded-full bg-white/[0.07] ring-1 ring-white/10 px-2.5 py-1 text-[10px] font-semibold text-brand-cream/75">
                {l} <span className="font-mono text-brand-gold">{v}</span>
              </span>
            ))}
          </div>
        </div>
      </HeroFade>

      {/* Hours leak */}
      <HeroFade delay={0.5}>
        <div className={`${CARD} p-5 mt-4 sm:ml-10 sm:rotate-1 transition-transform duration-300 hover:rotate-0 hover:-translate-y-1.5`}>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-brand-purple/50">Where the hours go</p>
          <div className="mt-3 flex gap-1">
            {Array.from({ length: 12 }).map((_, i) => (
              <span
                key={i}
                className={`h-6 flex-1 rounded ${i < 9 ? 'bg-brand-purple/[0.07] border border-dashed border-brand-purple/30' : 'bg-brand-gold/30 ring-1 ring-brand-gold/40'}`}
              />
            ))}
          </div>
          <p className="mt-3 text-sm text-brand-text/75 leading-snug">
            <span className="font-bold text-brand-purple">About 9 of 12 hours</span> going into low-yield work
          </p>
        </div>
      </HeroFade>

      {/* Route card */}
      <HeroFade delay={0.62}>
        <div className={`${CARD} border-t-4 border-brand-gold p-5 mt-4 sm:-ml-4 sm:mr-8 sm:-rotate-1 transition-transform duration-300 hover:rotate-0 hover:-translate-y-1.5`}>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-brand-purple/50">Your next step</p>
          <p className="mt-1.5 font-serif font-bold text-lg text-brand-purple">A free strategy call</p>
          <p className="text-sm text-brand-text/65 leading-snug">Dr Waleed builds your plan from these results.</p>
          <span className="mt-3 inline-block rounded-full bg-brand-gold/20 px-3 py-1 text-xs font-extrabold text-brand-purple">
            Personalised 7 day plan included
          </span>
        </div>
      </HeroFade>
    </div>
  )
}

function Landing({
  onStart,
  resumeCount,
  taker,
}: {
  onStart: () => void
  resumeCount: number
  taker: Taker | null
}) {
  const isParent = taker === 'parent'
  const archetypeNames = [
    'The Grinder',
    'The Perfectionist',
    'The Crammer',
    'The Re-Learner',
    'The Scholar',
    'The Comfort Reviser',
    'The Optimiser',
  ]

  return (
    <main className="bg-brand-cream">
      {/* ── Hero ── */}
      <section className="relative overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute -top-24 right-[-10%] h-[28rem] w-[36rem] rounded-full bg-brand-gold/10 blur-3xl" />
        <div className="relative max-w-6xl mx-auto px-6 pt-14 pb-20 md:pt-20 md:pb-28 grid lg:grid-cols-[1.05fr_1fr] gap-12 lg:gap-10 items-center">
          <div>
            <HeroFade delay={0.05}>
              <p className="inline-flex items-center gap-2 rounded-full border border-brand-gold/40 bg-brand-gold/10 px-4 py-1.5 text-xs font-bold text-brand-purple">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-brand-gold" aria-hidden="true" />
                The A-Level Revision Diagnostic
              </p>
            </HeroFade>
            <h1 className="mt-6 font-serif font-bold tracking-tight leading-[1.05] text-4xl sm:text-5xl lg:text-[3.6rem] text-brand-purple">
              <HeroHeadline>
                <HeroWord>Frustrated</HeroWord> <HeroWord>by</HeroWord> <HeroWord>marks</HeroWord>{' '}
                <HeroWord>that</HeroWord> <HeroWord>don&apos;t</HeroWord> <HeroWord>match</HeroWord>{' '}
                <HeroWord className="italic text-brand-gold">the hours?</HeroWord>
              </HeroHeadline>
            </h1>
            <HeroFade delay={0.45}>
              <p className="mt-6 text-lg md:text-xl text-brand-text/80 leading-relaxed max-w-xl">
                {isParent ? (
                  <>
                    Even though you&apos;re watching them put the work in night after night? Effort was never
                    the problem. Where it goes is.
                  </>
                ) : (
                  <>
                    Even though you&apos;re putting the work in, or watching your teenager put it in night after
                    night? Effort was never the problem. Where it goes is.
                  </>
                )}
              </p>
              <p className="mt-4 text-base md:text-lg text-brand-text/65 leading-relaxed max-w-xl">
                {isParent ? (
                  <>
                    20 honest questions about how your child actually revises. The diagnostic finds where their
                    marks are leaking, names the revision profile behind it, and tells you what to fix first.
                  </>
                ) : (
                  <>
                    20 honest questions about how you actually revise. The diagnostic finds where your marks
                    are leaking, names the revision profile behind it, and tells you what to fix first.
                  </>
                )}
              </p>
            </HeroFade>
            <HeroFade delay={0.55}>
              <div className="mt-9 flex flex-col sm:flex-row sm:items-center gap-4">
                <button
                  type="button"
                  onClick={onStart}
                  className="inline-flex justify-center items-center rounded-full bg-brand-purple text-brand-cream px-9 py-4 text-lg font-semibold shadow-[inset_0_-8px_10px_rgba(255,255,255,.12),0_10px_24px_rgba(46,37,87,.25)] hover:bg-brand-purple-light hover:-translate-y-0.5 transition-all"
                >
                  {resumeCount > 0
                    ? `Resume my diagnostic (${resumeCount} of ${QUESTIONS.length} done)`
                    : taker === 'parent'
                      ? "Start the parents' diagnostic"
                      : 'Start my diagnostic'}
                  <span aria-hidden="true" className="ml-2">→</span>
                </button>
              </div>
              <p className="mt-4 text-sm font-semibold text-brand-purple/75 tracking-wide">
                Free · 20 questions · about 4 minutes · instant report
              </p>
              <p className="mt-1.5 text-sm text-brand-text/55">
                No right answers, just honest ones. Students and parents each get their own version.
              </p>
            </HeroFade>
          </div>
          <ReportPreviewCluster />
        </div>
      </section>

      {/* ── Credibility strip ── */}
      <ScrollFade>
        <section className="px-6 pb-16 md:pb-24">
          <div className="max-w-6xl mx-auto">
            <div className={`${CARD} px-6 py-5 md:px-8 flex flex-col sm:flex-row items-center gap-4 sm:gap-6`}>
              <div className="flex items-center gap-3 shrink-0">
                <Image
                  src="/photos/waleed-grad-portrait.jpg"
                  alt="Dr Waleed Ahmad"
                  width={96}
                  height={96}
                  unoptimized
                  className="h-12 w-12 rounded-full object-cover object-top ring-2 ring-brand-gold/50"
                />
                <div className="leading-tight">
                  <p className="text-sm font-bold text-brand-purple">Dr Waleed Ahmad, MBBS</p>
                  <p className="text-xs text-brand-text/60">NHS doctor · founder, A-Level Accelerators</p>
                </div>
              </div>
              <div aria-hidden="true" className="hidden sm:block h-10 w-px bg-brand-purple/10" />
              <p className="text-sm md:text-[15px] text-brand-text/70 leading-relaxed text-center sm:text-left">
                &ldquo;I can&apos;t treat a patient until I know what&apos;s wrong. Revision is the same: diagnose
                first, then fix the right thing. This is the exact audit I run with my own students.&rdquo;
              </p>
            </div>

            {/* The gap, in numbers */}
            <div className={`${CARD} mt-6 grid sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-brand-purple/[0.08]`}>
              {(
                [
                  ['9.4%', 'of A-level grades are A*', 'The offers worth chasing usually want at least one.', false],
                  ['1,000+', 'students helped towards top grades', 'and the first-choice university offers they were chasing.', true],
                ] as const
              ).map(([stat, lead, caption, ours]) => (
                <div key={stat} className="px-6 py-6 md:px-8 text-center sm:text-left">
                  <p
                    className={`font-serif font-bold text-4xl md:text-[2.6rem] leading-none ${
                      ours ? 'text-brand-gold' : 'text-brand-purple'
                    }`}
                  >
                    {stat}
                  </p>
                  <p className="mt-2 font-bold text-brand-purple text-[15px] md:text-base leading-snug">{lead}</p>
                  <p className="mt-1.5 text-sm text-brand-text/60 leading-relaxed">{caption}</p>
                </div>
              ))}
            </div>
            <p className="mt-6 text-center text-[15px] md:text-base text-brand-text/75 leading-relaxed max-w-2xl mx-auto">
              {isParent ? (
                <>
                  Don&apos;t let them sit in the 90.6% who miss the A*. That gap, between the grade they have
                  and the grade their offer needs, closes with a system, not more hours. The diagnostic
                  measures your child&apos;s in 4 minutes and hands you both the plan to close it.
                </>
              ) : (
                <>
                  Don&apos;t be in the 90.6% who miss the A*. That gap, between the grade you have and the
                  grade your offer needs, closes with a system, not more hours. The diagnostic measures yours
                  in 4 minutes and gives you the plan to close it.
                </>
              )}
            </p>
          </div>
        </section>
      </ScrollFade>

      {/* ── What you get ── */}
      <section className="px-6 pb-20 md:pb-28">
        <div className="max-w-6xl mx-auto">
          <ScrollFade>
            <p className={`${EYEBROW} mb-4`}>Your report</p>
            <h2 className="font-serif font-bold tracking-tight text-3xl md:text-[2.6rem] text-brand-purple max-w-2xl leading-tight">
              Specific enough to <span className="italic text-brand-gold">act on tonight</span>
            </h2>
          </ScrollFade>
          <div className="mt-12 grid md:grid-cols-3 gap-6">
            {[
              {
                n: '01',
                title: 'Your revision profile',
                body: "One of seven revision profiles, from The Grinder to The Optimiser: which one you are, why it happens, and what it's costing you.",
                art: (
                  <div className="flex items-center justify-center h-full" aria-hidden="true">
                    <div className="rounded-xl bg-[#241d47] px-5 py-4 shadow-lg -rotate-2">
                      <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-brand-gold">Your profile</p>
                      <p className="mt-1 font-serif font-bold italic text-2xl text-brand-gold">The Grinder</p>
                      <p className="font-serif italic text-xs text-brand-cream/70">Hours in. Marks missing.</p>
                    </div>
                  </div>
                ),
              },
              {
                n: '02',
                title: 'Five system scores',
                body: 'Method, Retention, Exam Craft, Targeting and Consistency, each scored out of 100, with the one leak to fix first flagged in gold.',
                art: (
                  <div className="flex flex-col justify-center gap-2 h-full px-6" aria-hidden="true">
                    {[
                      ['Method', 31, 'bg-red-400'],
                      ['Retention', 44, 'bg-amber-400'],
                      ['Exam Craft', 62, 'bg-brand-gold'],
                      ['Consistency', 78, 'bg-emerald-500'],
                    ].map(([l, v, cls]) => (
                      <div key={l as string} className="flex items-center gap-2">
                        <span className="w-20 font-mono text-[9px] uppercase tracking-wider text-brand-purple/55 text-right">{l}</span>
                        <span className="flex-1 h-2 rounded-full bg-brand-purple/[0.08] overflow-hidden">
                          <span className={`block h-full rounded-full ${cls}`} style={{ width: `${v}%` }} />
                        </span>
                        <span className="font-mono text-[10px] font-bold text-brand-purple">{v}</span>
                      </div>
                    ))}
                  </div>
                ),
              },
              {
                n: '03',
                title: 'Your route, with reasons',
                body: "A 7 day plan for the leak itself, and the programme that fits your diagnosis, whether that's the summer course, a subject programme, or the study system.",
                art: (
                  <div className="flex items-center justify-center h-full" aria-hidden="true">
                    <div className="rounded-xl bg-white px-5 py-4 shadow-lg ring-1 ring-brand-purple/10 rotate-2">
                      <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-brand-purple/50">Day 2</p>
                      <p className="mt-0.5 font-bold text-sm text-brand-purple">First blurting session</p>
                      <p className="mt-2 font-mono text-[9px] uppercase tracking-[0.18em] text-brand-purple/50">Day 5</p>
                      <p className="mt-0.5 font-bold text-sm text-brand-purple">One timed exam section</p>
                      <span className="mt-2.5 inline-block rounded-full bg-brand-gold/20 px-2.5 py-0.5 text-[10px] font-extrabold text-brand-purple">
                        matched to your answers
                      </span>
                    </div>
                  </div>
                ),
              },
            ].map((card, i) => (
              <ScrollFade key={card.n} delay={i * 0.1}>
                <div className={`${CARD} h-full overflow-hidden`}>
                  <div className="h-44 bg-gradient-to-br from-brand-gold/10 via-brand-cream to-brand-cream-dark">{card.art}</div>
                  <div className="p-6">
                    <p className={EYEBROW}>{card.n}</p>
                    <h3 className="mt-2 font-serif font-bold text-xl text-brand-purple">{card.title}</h3>
                    <p className="mt-2 text-[15px] text-brand-text/70 leading-relaxed">{card.body}</p>
                  </div>
                </div>
              </ScrollFade>
            ))}
          </div>
        </div>
      </section>

      {/* ── The seven profiles teaser ── */}
      <ScrollFade>
        <section className="px-6 pb-20 md:pb-28">
          <div className="max-w-4xl mx-auto text-center">
            <p className={`${EYEBROW} mb-4`}>Seven profiles</p>
            <h2 className="font-serif font-bold tracking-tight text-3xl md:text-4xl text-brand-purple leading-tight">
              Every sixth form has all seven. <span className="italic text-brand-gold">Which one is you?</span>
            </h2>
            <div className="mt-8 flex flex-wrap justify-center gap-2.5">
              {archetypeNames.map((name) => (
                <span
                  key={name}
                  className="rounded-full border border-brand-purple/15 bg-white px-4 py-2 text-sm font-semibold text-brand-purple shadow-sm"
                >
                  {name}
                </span>
              ))}
            </div>
            <p className="mt-6 text-brand-text/60 max-w-xl mx-auto">
              I was three of these at different points of Year 13. Each one leaks marks in a different place, and
              each one has a different fix.
            </p>
          </div>
        </section>
      </ScrollFade>

      {/* ── How it works ── */}
      <ScrollFade>
        <section className="px-6 pb-20 md:pb-28">
          <div className="max-w-5xl mx-auto">
            <div className="grid sm:grid-cols-3 gap-6">
              {[
                ['01', 'Answer honestly', '20 questions about how the revision actually happens. About 4 minutes. No trick questions.'],
                ['02', 'It scores the system', 'Your answers score the five systems behind every top grade and find the single biggest leak.'],
                ['03', 'Get the report', 'Profile, scores, wasted-hours estimate, 7 day plan, and your recommended route.'],
              ].map(([n, t, b]) => (
                <div key={n} className="relative pl-5 border-l-2 border-brand-gold/40">
                  <p className="font-mono text-xs text-brand-gold font-bold">{n}</p>
                  <h3 className="mt-1.5 font-serif font-bold text-xl text-brand-purple">{t}</h3>
                  <p className="mt-2 text-[15px] text-brand-text/70 leading-relaxed">{b}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </ScrollFade>

      {/* ── FAQ ── */}
      <section className="px-6 pb-20 md:pb-28">
        <div className="max-w-3xl mx-auto">
          <ScrollFade>
            <p className={`${EYEBROW} mb-4`}>Before you start</p>
            <h2 className="font-serif font-bold tracking-tight text-3xl md:text-4xl text-brand-purple leading-tight">
              Quick questions, quick answers
            </h2>
          </ScrollFade>
          <div className="mt-8 space-y-4">
            {LANDING_FAQS.map((faq, i) => (
              <ScrollFade key={faq.q} delay={i * 0.06}>
                <div className={`${CARD} p-6`}>
                  <h3 className="font-serif font-bold text-lg text-brand-purple">{faq.q}</h3>
                  <p className="mt-2 text-[15px] text-brand-text/75 leading-relaxed">{faq.a}</p>
                </div>
              </ScrollFade>
            ))}
          </div>
        </div>
      </section>

      {/* ── Final CTA ── */}
      <section className="bg-brand-purple text-brand-cream py-16 md:py-20 px-6 text-center">
        <div className="max-w-3xl mx-auto">
          <ScrollFade>
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-brand-gold mb-5">Diagnose before you treat</p>
            <h2 className="font-serif font-bold tracking-tight text-4xl md:text-5xl leading-[1.08]">
              You can&apos;t fix a leak <span className="italic text-brand-gold">you can&apos;t see.</span>
            </h2>
            <p className="mt-6 text-lg text-brand-cream/80 leading-relaxed max-w-xl mx-auto">
              Four minutes of honesty now saves months of revision that feels productive and moves nothing.
            </p>
            <button
              type="button"
              onClick={onStart}
              className="mt-8 inline-flex justify-center items-center rounded-full bg-brand-gold text-brand-purple px-9 py-4 text-lg font-bold hover:bg-brand-gold-light hover:-translate-y-0.5 transition-all shadow-lg"
            >
              Start the free diagnostic
            </button>
            <p className="mt-5 text-sm text-brand-cream/60">
              Prefer to plan first?{' '}
              <a href="/revision-tracker/" className="underline underline-offset-4 hover:text-brand-gold transition">
                Build a free timetable instead
              </a>
              .
            </p>
          </ScrollFade>
        </div>
      </section>

      <StickyStartBar onStart={onStart} resumeCount={resumeCount} taker={taker} />
    </main>
  )
}

/* Mobile-only sticky start bar: slides in once the hero CTA has scrolled away,
   so the primary action stays one thumb-tap away for ad traffic. */
function StickyStartBar({
  onStart,
  resumeCount,
  taker,
}: {
  onStart: () => void
  resumeCount: number
  taker: Taker | null
}) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 520)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <div
      className={`fixed bottom-0 inset-x-0 z-40 md:hidden transition-transform duration-300 ${
        show ? 'translate-y-0' : 'translate-y-full'
      }`}
    >
      <div className="bg-brand-cream/95 backdrop-blur border-t border-brand-purple/10 px-4 pt-3 pb-[calc(0.8rem+env(safe-area-inset-bottom))] shadow-[0_-10px_28px_rgba(46,37,87,.14)]">
        <button
          type="button"
          onClick={onStart}
          className="w-full inline-flex justify-center items-center rounded-full bg-brand-purple text-brand-cream px-6 py-3.5 font-semibold shadow-[inset_0_-8px_10px_rgba(255,255,255,.12),0_10px_24px_rgba(46,37,87,.25)] active:translate-y-0.5 transition-all"
        >
          {resumeCount > 0
            ? `Resume my diagnostic (${resumeCount} of ${QUESTIONS.length} done)`
            : taker === 'parent'
              ? "Start the parents' diagnostic"
              : 'Start the free diagnostic'}
          <span aria-hidden="true" className="ml-2">→</span>
        </button>
        <p className="mt-1.5 text-center text-[11px] text-brand-text/55">
          Free · 20 questions · about 4 minutes · instant report
        </p>
      </div>
    </div>
  )
}

/* ════════════════════════════════════════════════════════════════════════
   Analysing
   ═══════════════════════════════════════════════════════════════════════ */

const ANALYSIS_STEPS = [
  `Reading your ${QUESTIONS.length} answers`,
  'Scoring your five systems',
  'Finding the biggest leak',
  'Writing your prescription',
]

function Analysing({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0)

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = []
    ANALYSIS_STEPS.forEach((_, i) => {
      timers.push(setTimeout(() => setStep(i + 1), 620 * (i + 1)))
    })
    timers.push(setTimeout(onDone, 620 * ANALYSIS_STEPS.length + 500))
    return () => timers.forEach(clearTimeout)
  }, [onDone])

  return (
    <div className="min-h-[100svh] flex items-center justify-center bg-[#241d47] px-6">
      <div className="w-full max-w-sm text-center">
        <motion.div
          aria-hidden="true"
          className="mx-auto h-20 w-20 rounded-full border-2 border-dashed border-brand-gold/60"
          animate={{ rotate: 360 }}
          transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
        >
          <div className="h-full w-full rounded-full flex items-center justify-center">
            <span className="font-serif font-bold text-2xl text-brand-gold">A*</span>
          </div>
        </motion.div>
        <h2 className="mt-8 font-serif font-bold text-2xl text-brand-cream">Running your diagnostic</h2>
        <ul className="mt-7 space-y-3 text-left">
          {ANALYSIS_STEPS.map((label, i) => {
            const done = step > i
            const active = step === i
            return (
              <li key={label} className="flex items-center gap-3">
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold transition-all duration-300 ${
                    done ? 'bg-brand-gold text-brand-purple' : active ? 'border border-brand-gold/70 text-transparent' : 'border border-white/15 text-transparent'
                  }`}
                  aria-hidden="true"
                >
                  ✓
                </span>
                <span className={`text-[15px] transition-colors duration-300 ${done ? 'text-brand-cream' : active ? 'text-brand-cream/85' : 'text-brand-cream/35'}`}>
                  {label}
                  {active && <AnimatedDots />}
                </span>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

function AnimatedDots() {
  return (
    <span aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          animate={{ opacity: [0.2, 1, 0.2] }}
          transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.18 }}
        >
          .
        </motion.span>
      ))}
    </span>
  )
}

/* ════════════════════════════════════════════════════════════════════════
   Email gate
   ═══════════════════════════════════════════════════════════════════════ */

function EmailGate({
  answers,
  taker,
  onUnlock,
}: {
  answers: Answers
  taker: Taker
  onUnlock: (name: string, childName: string, email: string) => void
}) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /* Echoes the number back as it will be dialled, so a typo is visible before submit */
  const [phonePreview, setPhonePreview] = useState('')
  /* Single-step gate. A two-step version (name and email, then phone on a
     second screen) ran 13 to 18 September 2026 and GA4 showed completion
     falling from 71% to 38% of finishers while it was live, so it was
     reverted. Do not split this form again without an A/B. */
  const failCount = useRef(0)
  const isParent = taker === 'parent'
  /* Their own words from the final question: if they already asked for a
     custom revision plan, the phone field's pitch quotes that back. */
  const wantsPlan = (((answers.supportNeeded as string[] | undefined) ?? []).includes('plan'))

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    const data = new FormData(e.currentTarget)
    /* Phones autocapitalise off left names like "waleed" in the report's
       headings and every email's "Hi {name}", so the first letter is fixed
       here, at the single point the names enter the system (2 October 2026). */
    const capFirst = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)
    const name = capFirst((data.get('firstName') as string).trim())
    const email = (data.get('email') as string).trim()
    const phoneRaw = ((data.get('phone') as string) ?? '').trim()
    const child = capFirst(((data.get('childName') as string) ?? '').trim())
    const notes = ((data.get('notes') as string) ?? '').trim().slice(0, 250)

    if (!name) {
      setError('Pop your first name in so the report knows who it belongs to.')
      return
    }
    if (isParent && !child) {
      setError("Add your child's first name so the report and plan can be about them by name.")
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("That email doesn't look right. Check for typos.")
      return
    }
    /* Phone is required since 12 August 2026 (Waleed's call: he rings new
       leads himself; framed on the page as his same-day call, 15 Aug 2026). */
    /* One layer of fail-proofing on the number, no text message and no code
       (5 October 2026, Waleed's ask after too many "call failed" numbers):
       lib/phone.ts knows what UK mobiles and landlines look like, says what
       is wrong in plain words, and stores the international form (+44...)
       so it dials correctly from his phone and WhatsApp. */
    const phone = checkPhone(phoneRaw)
    if (!phone.ok) {
      setError(phone.error)
      return
    }
    const phoneClean = phone.e164
    /* The opt-out tick box and the call-time chips were REMOVED on 2 October
       2026 (Waleed's call): the card above the field says plainly that the
       number is for Dr Waleed's call, so submitting is the consent. Anyone who
       asks not to be called gets marked no-contact by hand in MailerLite, and
       the report's callback card still offers the time chips. Watch gate
       completion in GA4 daily after this change; if it falls hard, the box
       comes back. */
    const noContact = false
    const callTime = ''

    setSubmitting(true)
    const d = diagnose(answers, taker)

    const result = await subscribeDiagnostic({
      email,
      name,
      phone: phoneClean,
      noContact,
      callTime,
      taker,
      childName: isParent ? child : '',
      support: supportLabel(answers.support as string),
      supportDetail: supportDetailString(answers),
      supportNeeded: supportNeededLabel(answers),
      notes,
      yearGroup: yearGroupString(answers),
      subjects: ((answers.subjects as string[]) ?? []).join(', '),
      /* Empty when unsure so MailerLite merge defaults can fire ({$diag_worry_subject|default('...')}) */
      worrySubject: answers.worry === 'unsure' ? '' : ((answers.worry as string) ?? ''),
      currentGrade: worryGradeLabel(answers, 'currentGrades'),
      targetGrade: worryGradeLabel(answers, 'targetGrades'),
      grades: gradesToString(answers),
      hoursPerWeek: d.hoursLeak.weeklyPhrase,
      lowYieldHours: `about ${d.hoursLeak.lowYieldHours} of ${d.hoursLeak.weeklyPhrase}`,
      archetype: d.archetype.name,
      bottleneck: d.bottleneckLabel,
      scores: `${scoresToString(d.scores)}, overall ${d.overall}`,
      route: d.routing.primary.name,
      ...getAttribution(),
    })

    if (result === 'ok') {
      /* Lead for everyone, plus QualifiedLead for A-level years so Meta can
         be pointed at the leads Waleed wants most (7 October 2026). */
      trackDiagnosticLead(answers.year as string | undefined, yearGroupString(answers))
      onUnlock(name, isParent ? child : '', email)
      return
    }
    if (result === 'invalid-email') {
      setSubmitting(false)
      setError('That email was rejected by our list. Double-check it and try once more.')
      return
    }
    /* Network hiccup: one retry prompt, then never hold the report hostage. */
    failCount.current += 1
    if (failCount.current >= 2) {
      onUnlock(name, isParent ? child : '', email)
      return
    }
    setSubmitting(false)
    setError('Could not reach our email service. Give it one more go.')
  }

  return (
    <div className="relative min-h-[100svh] flex items-center justify-center bg-[#241d47] px-5 py-14 overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute -top-32 right-[-10%] h-[26rem] w-[32rem] rounded-full bg-brand-gold/10 blur-3xl" />

      <div className="relative w-full max-w-4xl grid md:grid-cols-[1fr_1.1fr] gap-10 items-center">
        {/* Sealed report preview */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: EASE }}
          className="hidden md:block"
          aria-hidden="true"
        >
          <div className="relative rounded-2xl border border-brand-gold/25 bg-white/[0.04] p-6 -rotate-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-brand-gold">Revision Diagnostic · Report</p>
            <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.15em] text-brand-cream/45">Your revision profile</p>
            <div className="mt-2 h-9 w-52 rounded bg-brand-gold/25 blur-[7px]" />
            <div className="mt-2 h-4 w-40 rounded bg-brand-cream/20 blur-[6px]" />
            <div className="mt-6 space-y-2.5">
              {[70, 55, 85, 45, 62].map((w, i) => (
                <div key={i} className="flex items-center gap-2">
                  <div className="h-3 w-16 rounded bg-brand-cream/15 blur-[3px]" />
                  <div className="h-2 flex-1 rounded-full bg-white/[0.08]">
                    <div className="h-full rounded-full bg-brand-gold/40 blur-[2px]" style={{ width: `${w}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-6 h-16 rounded-xl bg-white/[0.05] blur-[2px]" />
            <span className="absolute top-4 right-4 rounded-full border border-brand-gold/50 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-brand-gold">
              Sealed
            </span>
          </div>
        </motion.div>

        {/* Form */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: EASE, delay: 0.12 }}
        >
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-brand-gold">Diagnostic complete</p>
          <h2 className="mt-3 font-serif font-bold tracking-tight text-3xl sm:text-4xl text-brand-cream leading-tight">
            {isParent ? 'Their report is ready.' : 'Your report is ready.'}
          </h2>
          <p className="mt-3 text-brand-cream/70 leading-relaxed">
            {isParent
              ? `All ${QUESTIONS.length} answers scored. Pop your details in and it opens right here: their profile, their five scores, and the plan to fix it.`
              : `All ${QUESTIONS.length} answers scored. Pop your details in and it opens right here: your profile, your five scores, and your 7 day plan.`}
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-4">
            <div>
              <label htmlFor="diag-name" className="block text-sm font-bold text-brand-cream/85 mb-1.5">
                {isParent ? 'Your first name' : 'First name'}
              </label>
              <input
                id="diag-name"
                name="firstName"
                type="text"
                required
                maxLength={30}
                autoComplete="given-name"
                placeholder={isParent ? 'e.g. Sarah' : 'e.g. Waleed'}
                className="w-full rounded-xl border-2 border-white/10 bg-white/[0.06] px-4 py-3.5 text-brand-cream placeholder:text-brand-cream/30 focus:outline-none focus:border-brand-gold transition"
              />
            </div>
            {isParent && (
              <div>
                <label htmlFor="diag-child" className="block text-sm font-bold text-brand-cream/85 mb-1.5">
                  Your child&apos;s first name
                </label>
                <input
                  id="diag-child"
                  name="childName"
                  type="text"
                  required
                  maxLength={30}
                  placeholder="So the report and plan are about them by name"
                  className="w-full rounded-xl border-2 border-white/10 bg-white/[0.06] px-4 py-3.5 text-brand-cream placeholder:text-brand-cream/30 focus:outline-none focus:border-brand-gold transition"
                />
              </div>
            )}
            <div>
              <label htmlFor="diag-email" className="block text-sm font-bold text-brand-cream/85 mb-1.5">
                Email address
              </label>
              <input
                id="diag-email"
                name="email"
                type="email"
                required
                maxLength={100}
                autoComplete="email"
                placeholder="your@email.com"
                className="w-full rounded-xl border-2 border-white/10 bg-white/[0.06] px-4 py-3.5 text-brand-cream placeholder:text-brand-cream/30 focus:outline-none focus:border-brand-gold transition"
              />
            </div>
            <div>
              <label htmlFor="diag-phone" className="block text-sm font-bold text-brand-cream/85 mb-1.5">
                Phone number
              </label>
              <input
                id="diag-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                required
                maxLength={20}
                autoComplete="tel"
                placeholder="07..."
                onChange={(e) => {
                  const r = checkPhone(e.target.value)
                  setPhonePreview(r.ok ? r.display : '')
                }}
                className="w-full rounded-xl border-2 border-white/10 bg-white/[0.06] px-4 py-3.5 text-brand-cream placeholder:text-brand-cream/30 focus:outline-none focus:border-brand-gold transition"
              />
              {phonePreview && (
                <p className="mt-1.5 text-xs text-brand-cream/60" aria-live="polite">
                  Dr Waleed will ring or WhatsApp <span className="font-bold text-brand-cream/85">{phonePreview}</span>
                </p>
              )}
              {/* The sell on the number, rebuilt 2 October 2026 to lift call
                  opt-ins: who is calling (photo and credentials), what the call
                  delivers, and honest scarcity (his real rota). The call IS the
                  free strategy plan, and when their final answer asked for a
                  custom plan, it says so in their words. */}
              <div className="mt-2 rounded-xl border-2 border-brand-gold/60 bg-brand-gold/10 px-4 py-4">
                <div className="flex items-center gap-3">
                  <Image
                    src="/photos/waleed-grad-portrait.jpg"
                    alt="Dr Waleed Ahmad"
                    width={96}
                    height={96}
                    unoptimized
                    className="h-12 w-12 shrink-0 rounded-full object-cover object-top ring-2 ring-brand-gold/60"
                  />
                  <div className="leading-tight">
                    <p className="text-sm font-bold text-brand-cream">Your completion gift from Dr Waleed Ahmad</p>
                    <p className="mt-0.5 text-xs text-brand-cream/70">NHS doctor &middot; 1,000+ A-level students over 6 years</p>
                  </div>
                </div>
                <p className="mt-3 text-sm font-bold text-brand-gold leading-snug">
                  {wantsPlan
                    ? isParent
                      ? 'You said your child would benefit from a custom revision plan. This call is where Dr Waleed builds it, free.'
                      : "You said you'd benefit from a custom revision plan. This call is where Dr Waleed builds it, free."
                    : isParent
                      ? "A free strategy call: Dr Waleed builds your child's plan with you, from these results."
                      : 'A free strategy call: Dr Waleed builds your plan with you, from these results.'}
                </p>
                <ul className="mt-2.5 space-y-1.5 text-sm text-brand-cream/85">
                  {[
                    isParent ? 'He reads these results before he rings you' : 'He reads your results before he rings you',
                    isParent
                      ? "The two changes that will move your child's grade first"
                      : 'The two changes that will move your grade first',
                    'You leave with a written action plan',
                  ].map((line) => (
                    <li key={line} className="flex items-start gap-2">
                      <span aria-hidden="true" className="mt-0.5 font-bold text-brand-gold">
                        &#10003;
                      </span>
                      {line}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-brand-cream/60 leading-relaxed">
                  Dr Waleed takes a limited number of calls each week around his hospital shifts, and usually rings the same
                  day, while the results are still fresh.
                </p>
              </div>
            </div>
            <div>
              <label htmlFor="diag-notes" className="block text-sm font-bold text-brand-cream/85 mb-1.5">
                Anything else you think matters? <span className="font-normal text-brand-cream/50">(optional)</span>
              </label>
              <textarea
                id="diag-notes"
                name="notes"
                rows={3}
                maxLength={250}
                placeholder={
                  isParent
                    ? "Anything my questions missed: exam boards, school situation, what you've already tried."
                    : 'Anything my questions missed: exam boards, retakes, school situation, anything.'
                }
                className="w-full rounded-xl border-2 border-white/10 bg-white/[0.06] px-4 py-3 text-brand-cream placeholder:text-brand-cream/30 focus:outline-none focus:border-brand-gold transition resize-none"
              />
            </div>

            {error && (
              <p className="rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-200" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-full bg-brand-gold text-brand-purple px-8 py-4 text-lg font-bold hover:bg-brand-gold-light hover:-translate-y-0.5 transition-all shadow-[0_12px_28px_rgba(201,169,110,.35)] disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:translate-y-0"
            >
              {submitting ? 'Unsealing the report…' : isParent ? 'Show me the report' : 'Show my report'}
            </button>
            <p className="text-xs text-brand-cream/50 leading-relaxed">
              {isParent
                ? "Free, and stays free. You'll also get Dr Waleed's emails for parents: what the report means, how to help, and the honest options, plus WhatsApp messages from Dr Waleed about your results and your free call. Unsubscribe or reply STOP any time."
                : "Free, and stays free. You'll also get Dr Waleed's revision emails: the fixes from your report, one at a time, then one a week, plus WhatsApp messages from Dr Waleed about your results and your free call. Unsubscribe or reply STOP any time."}
            </p>
          </form>
        </motion.div>
      </div>
    </div>
  )
}

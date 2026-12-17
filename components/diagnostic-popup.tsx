'use client'

/* Site-wide pop-up into the revision diagnostic (Waleed's ask, 12 December
   2026): visitors who arrive on the tracker, a blog post or any page from
   Google are offered the diagnostic after a few seconds, with the same
   promise the Meta ads make.

   The rules, so it earns sign-ups without getting in the way:
   - never on the diagnostic itself, the standalone sales pages or the sign-up
     pages (a pop-up over a form costs that form its own conversions);
   - never for someone who has already started or finished the diagnostic;
   - once per visit. A first close usually means "not now", so it may come
     back after 3 days; a second close waits 14 days and any later one 30, so
     a student who uses the tracker every week is not asked every week (30
     days after a click);
   - it waits while someone is typing, waits 40 seconds on the tracker (a tool
     people are in the middle of using) and 25 on the programme pages;
   - a real dialog: focus moves in, Tab stays inside, Escape and the backdrop
     close it, focus returns to where it was (WCAG 2.1 AA). */

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { captureAttribution, trackPopup } from '@/lib/analytics'

const SEEN_KEY = 'ala-popup-v1'
const DIAGNOSTIC_KEY = 'ala-diagnostic-v1'
const DIAGNOSTIC_HREF = '/revision-diagnostic/?start=1&src=popup'
const DAY = 24 * 60 * 60 * 1000

/* Paths the pop-up never shows on. */
const EXCLUDED = [
  '/revision-diagnostic',
  '/top-1-academy',
  '/academy',
  '/free-workshop',
  '/kcl',
  /* A student is mid-way through rating a hundred topics: never interrupt */
  '/rag-list',
  '/parents',
  '/newsletter',
  '/contact',
  '/privacy',
  '/terms',
]

/* Pages where someone is reading an offer get longer before the interruption. */
const OFFER_PAGES = ['/study-systems', '/subject-accelerators', '/pricing', '/a-level-']

function delayFor(path: string): number {
  if (path.startsWith('/revision-tracker')) return 40000
  if (OFFER_PAGES.some((p) => path.startsWith(p))) return 25000
  return 8000
}

/* Days of quiet after the first, second and any later close. */
const QUIET_DAYS = [3, 14, 30]

type Seen = { until: number; closes: number }

function readSeen(): Seen {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) || 'null')
    if (raw && typeof raw === 'object') {
      return { until: Number(raw.until) || 0, closes: Number(raw.closes) || 0 }
    }
  } catch {}
  return { until: 0, closes: 0 }
}

function isTyping(): boolean {
  const el = document.activeElement
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el as HTMLElement).isContentEditable
}

export default function DiagnosticPopup() {
  const pathname = usePathname() || '/'
  const [open, setOpen] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const primaryRef = useRef<HTMLAnchorElement>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)

  /* First touch for the whole site, so a lead who came in through a blog post
     keeps "google / organic" on their record rather than "direct". */
  useEffect(() => {
    captureAttribution()
  }, [])

  useEffect(() => {
    if (EXCLUDED.some((p) => pathname === p || pathname.startsWith(p + '/'))) return
    try {
      if (localStorage.getItem(DIAGNOSTIC_KEY)) return
      if (sessionStorage.getItem(SEEN_KEY)) return
      if (Date.now() < readSeen().until) return
    } catch {
      return
    }
    let timer: ReturnType<typeof setTimeout>
    const tryOpen = () => {
      /* Next's built-in "page not found" screen: nothing to interrupt there. */
      if (document.querySelector('.next-error-h1')) return
      if (isTyping() || document.visibilityState !== 'visible') {
        timer = setTimeout(tryOpen, 4000)
        return
      }
      try {
        sessionStorage.setItem(SEEN_KEY, '1')
      } catch {}
      returnFocusRef.current = document.activeElement as HTMLElement | null
      setOpen(true)
      trackPopup('popup_shown')
    }
    timer = setTimeout(tryOpen, delayFor(pathname))
    return () => clearTimeout(timer)
  }, [pathname])

  const remember = (days: number, closes: number) => {
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify({ until: Date.now() + days * DAY, closes }))
    } catch {}
  }

  const close = useCallback((how: string) => {
    setOpen(false)
    const closes = readSeen().closes + 1
    remember(QUIET_DAYS[Math.min(closes, QUIET_DAYS.length) - 1], closes)
    trackPopup('popup_dismiss', { how, closes })
    returnFocusRef.current?.focus?.()
  }, [])

  useEffect(() => {
    if (!open) return
    primaryRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close('escape')
        return
      }
      if (e.key !== 'Tab') return
      const nodes = dialogRef.current?.querySelectorAll<HTMLElement>('a[href], button')
      if (!nodes || nodes.length === 0) return
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, close])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center print:hidden">
      <div
        aria-hidden="true"
        onClick={() => close('backdrop')}
        className="absolute inset-0 bg-[#1a1433]/60 motion-safe:animate-[popupFade_.25s_ease-out]"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="diag-popup-title"
        aria-describedby="diag-popup-body"
        className="relative w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border-t-4 border-brand-gold px-6 pt-6 pb-5 sm:px-8 sm:pt-7 sm:pb-8 shadow-[0_24px_60px_rgba(26,20,51,.45)] motion-safe:animate-[popupRise_.3s_ease-out]"
      >
        <button
          type="button"
          onClick={() => close('close_button')}
          aria-label="Close"
          className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full text-brand-purple/60 hover:bg-brand-purple/[0.06] hover:text-brand-purple focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-purple transition"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-5 w-5" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        <p className="flex flex-wrap items-center gap-2.5 pr-10">
          <span className="rounded-full bg-brand-gold text-brand-purple text-xs font-bold px-3 py-1.5">Free</span>
          <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-brand-purple/60">
            20 questions · 4 minutes
          </span>
        </p>
        <h2 id="diag-popup-title" className="mt-4 font-serif font-bold tracking-tight text-[1.7rem] sm:text-3xl leading-tight text-brand-purple">
          Find out how to achieve A*s in 4 minutes
        </h2>
        <p id="diag-popup-body" className="mt-3 text-[15px] text-brand-text/80 leading-relaxed">
          Take the free revision diagnostic. Your report shows exactly where the marks are going, and what to
          fix first.
        </p>

        <div className="mt-4 sm:mt-5 flex items-center gap-3 rounded-xl bg-brand-cream/70 border border-brand-purple/[0.08] px-3.5 py-3">
          <Image
            src="/photos/waleed-grad-portrait.jpg"
            alt=""
            width={96}
            height={96}
            unoptimized
            className="h-11 w-11 rounded-full object-cover object-top ring-2 ring-brand-gold/50 shrink-0"
          />
          <p className="text-sm text-brand-text/75 leading-snug">
            <span className="font-bold text-brand-purple">Built by Dr Waleed Ahmad, NHS doctor.</span>{' '}
            1,000+ A-level students over 6 years.
          </p>
        </div>

        <a
          ref={primaryRef}
          href={DIAGNOSTIC_HREF}
          onClick={() => {
            remember(30, readSeen().closes)
            trackPopup('popup_click')
          }}
          className="mt-5 sm:mt-6 flex w-full justify-center items-center rounded-full bg-brand-purple text-brand-cream px-8 py-4 text-lg font-bold shadow-[inset_0_-8px_10px_rgba(255,255,255,.12),0_12px_28px_rgba(46,37,87,.3)] hover:bg-brand-purple-light hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold transition-all"
        >
          Start the free diagnostic
          <span aria-hidden="true" className="ml-2">→</span>
        </a>
        <button
          type="button"
          onClick={() => close('not_now')}
          className="mt-2 sm:mt-3 block w-full rounded-full py-2.5 text-sm font-semibold text-brand-purple/70 underline underline-offset-4 hover:text-brand-purple focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-purple transition"
        >
          Not now
        </button>
      </div>
    </div>
  )
}

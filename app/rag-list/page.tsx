import type { Metadata } from 'next'
import Header from '@/components/header'
import Footer from '@/components/footer'
import RagApp from '@/components/rag/rag-app'

/* The RAG list maker (15 December 2026, Waleed's brief). A student picks
   their subjects and exam boards, rates every topic on the official
   specification Red, Amber or Green (or "not taught yet"), and gets the RAG
   list as a spreadsheet laid out the way Waleed teaches it: one tab per
   subject, a Master tab with the tally and percentages, spaced repetition
   columns for Day 0, 1, 3, 7, 14, 30 and 60, and a Start Here tab of
   instructions. The sheet's layout copies his own Google Sheets template.

   MEMBERS ONLY (Waleed's ruling, 16 December 2026): for his Top 1% Academy
   and Mentorship students, reached by a link he gives them (short link
   /rag in vercel.json). Keep it noindex and out of the header, footer,
   sitemap, llms.txt and every public email or post.
   Specification data: public/rag-specs/ (index built by
   scripts/build-rag-index.mjs). Sheet layout: lib/rag/sheet.ts. */

const EYEBROW = 'font-mono text-[11px] uppercase tracking-[0.2em] text-brand-purple/60'

export const metadata: Metadata = {
  title: 'RAG List Maker for A-levels | A-Level Accelerators',
  description:
    'Rate every topic on your exam board specification Red, Amber or Green and get your RAG list as a Google Sheet, with a master tally and spaced repetition dates built in.',
  alternates: { canonical: 'https://alevelaccelerators.com/rag-list/' },
  robots: { index: false, follow: false },
}

export default function RagListPage() {
  return (
    <>
      <Header />
      <main>
        <section className="relative overflow-hidden px-5 pb-8 pt-12 text-center sm:pt-16">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-32 left-1/2 h-[22rem] w-[36rem] max-w-full -translate-x-1/2 rounded-full bg-brand-gold/10 blur-3xl"
          />
          <div className="relative mx-auto max-w-3xl">
            <h1 className="font-serif text-4xl font-bold tracking-tight text-brand-purple sm:text-5xl">
              <span className={`${EYEBROW} mb-3 block font-normal`}>For Top 1% Academy and Mentorship students</span>
              Your whole course on <span className="italic text-brand-gold">one page.</span>
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-lg leading-relaxed text-brand-text/70">
              Pick your subjects and exam boards. Rate every topic on your specification Red, Amber or Green. Get your RAG
              list as a Google Sheet, set up the way I teach it.
            </p>
            <ul className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {['Your exact specification', 'One tab per subject', 'Review dates worked out for you'].map((chip) => (
                <li
                  key={chip}
                  className="rounded-full bg-white px-4 py-1.5 text-[13px] font-semibold text-brand-purple ring-1 ring-brand-purple/10"
                >
                  {chip}
                </li>
              ))}
            </ul>
            <div className="mt-8 rounded-2xl bg-brand-purple px-6 py-5 text-left sm:px-8">
              <p className="text-[15px] leading-relaxed text-brand-cream/90">
                <strong className="text-brand-gold">Why a RAG list.</strong>{' '}I&apos;m a doctor. Before I treat anyone, I
                find out what&apos;s wrong. A RAG list does that for your revision: every topic on your specification, rated
                honestly, so you can see where you&apos;re weak before you spend an hour on it. Then you start with the
                reds.
              </p>
            </div>
          </div>
        </section>

        <RagApp />
      </main>
      <Footer />
    </>
  )
}

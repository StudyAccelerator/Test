'use client'

import { useEffect, useState } from 'react'
import {
  addTallies,
  includedTopics,
  pct,
  standing,
  tally,
  RATING_META,
  REVIEW_DAYS,
  type SubjectState,
  type Tally,
} from '@/lib/rag/model'
import { buildWorkbook, sheetFileTitle, HOW_TO, KEY_ROWS, TARGET_LINES } from '@/lib/rag/sheet'
import { writeXlsx, XLSX_MIME } from '@/lib/rag/xlsx'
import { googleEnabled, googleReady, preloadGoogle, requestToken, uploadAsGoogleSheet } from '@/lib/rag/google'
import { trackRag } from '@/lib/analytics'
import { BTN_GHOST, BTN_PRIMARY, CARD, EYEBROW } from './styles'

/* Step 3 of the RAG list maker: the tally (the same numbers the Master tab
   shows), the sheet itself, and how to use it. */

function Bar({ t }: { t: Tally }) {
  if (t.taught === 0) return <div className="h-3 rounded-full bg-brand-purple/10" />
  const parts: [string, number][] = [
    [RATING_META.Red.fill, t.red],
    [RATING_META.Amber.fill, t.amber],
    [RATING_META.Green.fill, t.green],
  ]
  return (
    <div className="flex h-3 overflow-hidden rounded-full" aria-hidden="true">
      {parts.map(([fill, n], i) => (n ? <span key={i} style={{ background: fill, width: `${(n / t.taught) * 100}%` }} /> : null))}
    </div>
  )
}

function Row({ name, board, t, total }: { name: string; board?: string; t: Tally; total?: boolean }) {
  const cell = 'px-2 py-2.5 text-center text-[15px] tabular-nums'
  const show = (n: number | null) => (n === null ? '' : `${n}%`)
  return (
    <tr className={total ? 'bg-brand-cream font-bold' : 'border-t border-brand-purple/10'}>
      <th scope="row" className="py-2.5 pl-3 pr-2 text-left">
        <span className="block text-[15px] font-bold text-brand-purple">{name}</span>
        {board && <span className="block text-[12px] font-normal text-brand-text/55">{board}</span>}
      </th>
      <td className={cell} style={{ background: RATING_META.Red.fill }}>
        {t.red}
      </td>
      <td className={cell} style={{ background: RATING_META.Amber.fill }}>
        {t.amber}
      </td>
      <td className={cell} style={{ background: RATING_META.Green.fill }}>
        {t.green}
      </td>
      <td className={cell} style={{ background: RATING_META.Grey.fill }}>
        {t.grey}
      </td>
      <td className={cell}>{show(pct(t.red, t.taught))}</td>
      <td className={cell}>{show(pct(t.amber, t.taught))}</td>
      <td className={cell}>{show(pct(t.green, t.taught))}</td>
    </tr>
  )
}

type Status = { kind: 'idle' } | { kind: 'working'; what: string } | { kind: 'error'; message: string }

export default function ResultView({
  subjects,
  onEdit,
  onStartAgain,
}: {
  subjects: SubjectState[]
  onEdit: () => void
  onStartAgain: () => void
}) {
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const [sheetUrl, setSheetUrl] = useState('')
  const [downloaded, setDownloaded] = useState(false)
  const [googleLoaded, setGoogleLoaded] = useState(false)
  const withGoogle = googleEnabled()

  useEffect(() => {
    if (!withGoogle) return
    preloadGoogle()
      .then(() => setGoogleLoaded(googleReady()))
      .catch(() => setGoogleLoaded(false))
  }, [withGoogle])

  const rows = subjects.map((s) => ({ subject: s, t: tally(includedTopics(s)) }))
  const overall = addTallies(rows.map((r) => r.t))
  const title = sheetFileTitle(subjects)
  const busy = status.kind === 'working'

  const download = async () => {
    setStatus({ kind: 'working', what: 'Building your sheet' })
    try {
      const bytes = await writeXlsx(buildWorkbook(subjects))
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: XLSX_MIME }))
      const link = document.createElement('a')
      link.href = url
      link.download = `${title}.xlsx`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
      setDownloaded(true)
      setStatus({ kind: 'idle' })
      trackRag('rag_list_created', { method: 'download', subjects: subjects.length })
    } catch {
      setStatus({ kind: 'error', message: 'The sheet did not build. Try again, or try a different browser.' })
    }
  }

  const createInGoogle = async () => {
    setStatus({ kind: 'working', what: 'Waiting for Google' })
    try {
      /* The permission pop-up has to open straight from this click, so the
         token comes first and the sheet is built while Google answers. */
      const tokenPromise = requestToken()
      const bytesPromise = writeXlsx(buildWorkbook(subjects))
      const token = await tokenPromise
      setStatus({ kind: 'working', what: 'Creating your Google Sheet' })
      const created = await uploadAsGoogleSheet(token, title, await bytesPromise)
      setSheetUrl(created.url)
      setStatus({ kind: 'idle' })
      trackRag('rag_list_created', { method: 'google', subjects: subjects.length })
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      if (message === 'closed') {
        setStatus({ kind: 'idle' })
        return
      }
      if (message === 'blocked') {
        setStatus({
          kind: 'error',
          message:
            "Your browser blocked Google's sign-in window. Allow pop-ups for this site and press the button again, or download it instead: it opens in Google Sheets in two steps.",
        })
        return
      }
      setStatus({
        kind: 'error',
        message:
          'Google did not let us create the sheet (school accounts often block this). Download it instead: it opens in Google Sheets in two steps.',
      })
    }
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="result-heading" className={`${CARD} p-6 sm:p-8`}>
        <p className={EYEBROW}>Your master list</p>
        <h2 id="result-heading" className="mt-1 font-serif text-3xl font-bold text-brand-purple">
          {standing(overall)}
        </h2>
        <p className="mt-2 text-[15px] leading-relaxed text-brand-text/70">
          {overall.taught > 0 ? (
            <>
              Across {subjects.length === 1 ? 'your subject' : `your ${subjects.length} subjects`} you&apos;ve been taught{' '}
              {overall.taught} topics: <strong>{overall.red} red</strong>, <strong>{overall.amber} amber</strong> and{' '}
              <strong>{overall.green} green</strong>. {TARGET_LINES[0]}
            </>
          ) : (
            <>You haven&apos;t rated any topics yet. Go back and rate them, or build the sheet and fill it in there.</>
          )}
        </p>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[34rem] border-separate border-spacing-0 overflow-hidden rounded-xl text-brand-text">
            <thead>
              <tr className="bg-brand-purple text-[12px] font-bold text-white">
                <th scope="col" className="py-2.5 pl-3 pr-2 text-left">
                  Subject
                </th>
                {['Red', 'Amber', 'Green', 'Not taught', 'Red %', 'Amber %', 'Green %'].map((h) => (
                  <th key={h} scope="col" className="px-2 py-2.5 text-center">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ subject, t }) => (
                <Row key={subject.id} name={subject.subject} board={subject.board} t={t} />
              ))}
              {rows.length > 1 && <Row name="All subjects" t={overall} total />}
            </tbody>
          </table>
        </div>

        <ul className="mt-5 space-y-3">
          {rows.map(({ subject, t }) => (
            <li key={subject.id}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                <span className="font-bold text-brand-purple">{subject.subject}</span>
                <span className="text-brand-text/65">{standing(t)}</span>
              </div>
              <Bar t={t} />
            </li>
          ))}
        </ul>

        {overall.unrated > 0 && (
          <p className="mt-5 rounded-lg bg-brand-gold/15 px-4 py-3 text-sm text-brand-text/80">
            {`${overall.unrated} ${
              overall.unrated === 1 ? 'topic is' : 'topics are'
            } not rated yet. They'll be blank in your sheet, and you can pick a rating there from the dropdown.`}{' '}
            <button type="button" onClick={onEdit} className="font-semibold text-brand-purple underline underline-offset-2">
              Go back and rate them
            </button>
          </p>
        )}
        <p className="mt-4 text-[13px] text-brand-text/55">Percentages are out of the topics you&apos;ve been taught. Not taught yet is left out.</p>
      </section>

      <section aria-labelledby="sheet-heading" className="rounded-2xl bg-brand-purple p-6 text-brand-cream sm:p-8">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-brand-gold">Your sheet</p>
        <h2 id="sheet-heading" className="mt-1 font-serif text-2xl font-bold">
          One tab per subject, one Master tab, every review date worked out for you
        </h2>
        <ul className="mt-4 grid gap-2 text-[15px] leading-relaxed text-brand-cream/85 sm:grid-cols-2">
          <li>A tab for each subject with your topics and ratings already in</li>
          <li>A Master tab that tallies your reds, ambers and greens, with the percentages</li>
          <li>Spaced repetition dates: Day 0, then {REVIEW_DAYS.join(', ')}, each counted from the review before</li>
          <li>A Start Here tab with the instructions</li>
        </ul>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          {withGoogle && (
            <button
              type="button"
              disabled={busy || !googleLoaded}
              onClick={createInGoogle}
              className="inline-flex min-h-[52px] items-center justify-center rounded-full bg-brand-gold px-7 py-3 text-base font-bold text-brand-purple transition hover:bg-brand-gold-light focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
            >
              Create my Google Sheet
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={download}
            className={
              withGoogle
                ? 'inline-flex min-h-[52px] items-center justify-center rounded-full px-6 py-3 text-base font-bold text-brand-cream ring-1 ring-brand-cream/40 transition hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50'
                : 'inline-flex min-h-[52px] items-center justify-center rounded-full bg-brand-gold px-7 py-3 text-base font-bold text-brand-purple transition hover:bg-brand-gold-light focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50'
            }
          >
            {withGoogle ? 'Download it instead' : 'Download my RAG list'}
          </button>
        </div>

        <div aria-live="polite" className="mt-4 space-y-3">
          {status.kind === 'working' && <p className="text-sm text-brand-cream/80">{status.what}...</p>}
          {status.kind === 'error' && (
            <p role="alert" className="rounded-lg bg-white/10 px-4 py-3 text-sm font-semibold text-brand-cream">
              {status.message}
            </p>
          )}
          {sheetUrl && (
            <p className="rounded-xl bg-white/10 px-4 py-4 text-[15px]">
              Done. It&apos;s in your Google Drive now.{' '}
              <a
                href={sheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-brand-gold underline underline-offset-4"
              >
                Open my RAG list
              </a>
            </p>
          )}
          {downloaded && (
            <div className="rounded-xl bg-white/10 px-4 py-4 text-[15px] leading-relaxed">
              <p className="font-bold text-brand-gold">Downloaded. To turn it into a Google Sheet:</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-brand-cream/90">
                <li>
                  Open{' '}
                  <a href="https://sheets.new" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
                    sheets.new
                  </a>{' '}
                  (a blank Google Sheet).
                </li>
                <li>
                  Click <strong>File</strong>, then <strong>Import</strong>, then <strong>Upload</strong>, and choose the file you
                  just downloaded.
                </li>
                <li>
                  Pick <strong>Replace spreadsheet</strong> and press <strong>Import data</strong>.
                </li>
              </ol>
              <p className="mt-2 text-brand-cream/75">
                On a phone, open the download and choose Sheets. It also opens in Excel and Numbers as it is.
              </p>
            </div>
          )}
        </div>
        {!withGoogle && !downloaded && (
          <p className="mt-3 text-[13px] text-brand-cream/65">It opens in Google Sheets, Excel and Numbers. Nothing to sign up for.</p>
        )}
      </section>

      <section aria-labelledby="howto-heading" className={`${CARD} p-6 sm:p-8`}>
        <p className={EYEBROW}>Instructions</p>
        <h2 id="howto-heading" className="mt-1 font-serif text-2xl font-bold text-brand-purple">
          How to use your RAG list
        </h2>
        <ol className="mt-5 space-y-4">
          {HOW_TO.map((step, i) => (
            <li key={step.title} className="flex gap-4">
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-gold font-serif text-lg font-bold text-brand-purple"
              >
                {i + 1}
              </span>
              <div>
                <h3 className="font-bold text-brand-purple">{step.title}</h3>
                <p className="mt-0.5 text-[15px] leading-relaxed text-brand-text/75">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <h3 className="mt-7 font-bold text-brand-purple">The key</h3>
        <dl className="mt-3 space-y-2">
          {KEY_ROWS.map((row) => (
            <div key={row.label} className="flex items-start gap-3">
              <dt
                className="w-16 shrink-0 rounded-md py-1 text-center text-[12px] font-bold text-[#222]"
                style={{ background: `#${row.fill}` }}
              >
                {row.label}
              </dt>
              <dd className="text-[15px] leading-relaxed text-brand-text/75">{row.text}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 text-[15px] font-semibold leading-relaxed text-brand-purple">{TARGET_LINES[1]}</p>
        <p className="mt-2 text-[13px] text-brand-text/55">These instructions are on the Start Here tab of your sheet too.</p>
      </section>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <button type="button" className={BTN_PRIMARY} onClick={onEdit}>
          Change my ratings
        </button>
        <button type="button" className={BTN_GHOST} onClick={onStartAgain}>
          Start again
        </button>
      </div>
    </div>
  )
}

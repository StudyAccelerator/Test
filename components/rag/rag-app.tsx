'use client'

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  addTallies,
  clearRag,
  includedTopics,
  loadRag,
  saveRag,
  subjectFromSpec,
  subjectFromText,
  tally,
  RATING_META,
  RATING_ORDER,
  type ModuleState,
  type Rating,
  type Spec,
  type SubjectState,
  type Tally,
  type TopicState,
} from '@/lib/rag/model'
import { SPEC_INDEX } from '@/lib/rag/spec-index'
import { trackRag } from '@/lib/analytics'
import ResultView from './result-view'
import { BTN_GHOST, BTN_PRIMARY, CARD, EYEBROW, INPUT, LABEL } from './styles'

/* The RAG list maker (15 December 2026). Three steps on one page: pick your
   subjects and exam boards, rate every topic on the specification, get the
   sheet. Everything is kept on the student's own device (localStorage), so a
   list half rated on Monday is still there on Tuesday. Nothing is sent
   anywhere: there is no sign-up on this page. */

const MAX_SUBJECTS = 6
const OTHER = '__other__'

type Step = 'pick' | 'rate' | 'done'

function StepDots({ step }: { step: Step }) {
  const steps: [Step, string][] = [
    ['pick', 'Your subjects'],
    ['rate', 'Rate your topics'],
    ['done', 'Your sheet'],
  ]
  const at = steps.findIndex(([id]) => id === step)
  return (
    <ol className="mb-6 flex items-center justify-center gap-2 text-[13px] font-semibold sm:gap-3">
      {steps.map(([id, label], i) => (
        <li key={id} className="flex items-center gap-2 sm:gap-3" aria-current={i === at ? 'step' : undefined}>
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-full font-serif text-sm font-bold ${
              i <= at ? 'bg-brand-gold text-brand-purple' : 'bg-brand-purple/10 text-brand-purple/50'
            }`}
          >
            {i + 1}
          </span>
          <span className={i === at ? 'text-brand-purple' : 'hidden text-brand-purple/50 sm:inline'}>{label}</span>
          {i < steps.length - 1 && <span aria-hidden="true" className="h-px w-4 bg-brand-purple/20 sm:w-8" />}
        </li>
      ))}
    </ol>
  )
}

/* ---------- Step 1: subjects ---------- */

function SubjectPicker({
  subjects,
  onAdd,
  onRemove,
  onContinue,
}: {
  subjects: SubjectState[]
  onAdd: (subject: SubjectState) => void
  onRemove: (id: string) => void
  onContinue: () => void
}) {
  const [picked, setPicked] = useState<string | null>(null)
  const [loading, setLoading] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [custom, setCustom] = useState({ subject: '', board: '', topics: '' })
  const names = useMemo(() => [...new Set(SPEC_INDEX.map((s) => s.subject))], [])
  const boards = useMemo(() => SPEC_INDEX.filter((s) => s.subject === picked), [picked])
  const full = subjects.length >= MAX_SUBJECTS

  const addSpec = async (id: string) => {
    setError('')
    setLoading(id)
    try {
      const response = await fetch(`/rag-specs/${id}.json`)
      if (!response.ok) throw new Error(String(response.status))
      onAdd(subjectFromSpec((await response.json()) as Spec))
      setPicked(null)
    } catch {
      setError('That specification did not load. Check your connection and try again.')
    } finally {
      setLoading(null)
    }
  }

  const customTopics = custom.topics.split(/\r?\n/).filter((l) => l.trim() && !l.trim().endsWith(':')).length
  const addCustom = () => {
    const subject = subjectFromText(custom.subject, custom.board, custom.topics)
    if (!subject.subject || !subject.modules.length) return
    onAdd(subject)
    setCustom({ subject: '', board: '', topics: '' })
    setPicked(null)
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="pick-heading" className={`${CARD} p-6 sm:p-8`}>
        <h2 id="pick-heading" className="font-serif text-2xl font-bold text-brand-purple">
          Which subjects do you take?
        </h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-brand-text/70">
          Pick a subject, then your exam board. Your topics come straight from that board&apos;s official specification.
          Not sure which board you&apos;re on? It&apos;s on the front of any past paper, or ask your teacher.
        </p>

        <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Subjects">
          {names.map((name) => (
            <button
              key={name}
              type="button"
              disabled={full}
              aria-pressed={picked === name}
              onClick={() => {
                setError('')
                setPicked(picked === name ? null : name)
              }}
              className={`min-h-[44px] rounded-full px-4 py-2 text-[15px] font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold disabled:opacity-40 ${
                picked === name
                  ? 'bg-brand-purple text-brand-cream'
                  : 'bg-white text-brand-purple ring-1 ring-brand-purple/20 hover:ring-brand-purple/50'
              }`}
            >
              {name}
            </button>
          ))}
          <button
            type="button"
            disabled={full}
            aria-pressed={picked === OTHER}
            onClick={() => setPicked(picked === OTHER ? null : OTHER)}
            className={`min-h-[44px] rounded-full border border-dashed px-4 py-2 text-[15px] font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold disabled:opacity-40 ${
              picked === OTHER
                ? 'border-brand-purple bg-brand-purple text-brand-cream'
                : 'border-brand-purple/40 text-brand-purple hover:border-brand-purple'
            }`}
          >
            Another subject or board
          </button>
        </div>
        {full && (
          <p className="mt-3 text-sm text-brand-text/60">That&apos;s the most this sheet holds. Remove one to add another.</p>
        )}

        {picked && picked !== OTHER && (
          <div className="mt-5 rounded-xl bg-brand-cream p-4 sm:p-5">
            <p className="text-sm font-semibold text-brand-purple">Which exam board for {picked}?</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {boards.map((spec) => {
                const already = subjects.some((s) => s.specId === spec.id)
                return (
                  <button
                    key={spec.id}
                    type="button"
                    disabled={already || loading !== null}
                    onClick={() => addSpec(spec.id)}
                    className="flex min-h-[56px] items-center justify-between gap-3 rounded-xl bg-white px-4 py-3 text-left ring-1 ring-brand-purple/15 transition hover:ring-brand-purple/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold disabled:opacity-50"
                  >
                    <span>
                      <span className="block text-[15px] font-bold text-brand-purple">
                        {spec.board}
                        {spec.variant ? ` ${spec.variant}` : ''}
                      </span>
                      <span className="block text-[12px] text-brand-text/60">
                        {spec.code ? `${spec.code} · ` : ''}
                        {spec.topics} topics
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold text-brand-purple/70">
                      {already ? 'Added' : loading === spec.id ? 'Loading' : 'Add'}
                    </span>
                  </button>
                )
              })}
            </div>
            <p className="mt-3 text-[13px] text-brand-text/60">
              Board not listed?{' '}
              <button type="button" onClick={() => setPicked(OTHER)} className="font-semibold text-brand-purple underline underline-offset-2">
                Add it by hand
              </button>
              .
            </p>
          </div>
        )}

        {picked === OTHER && (
          <div className="mt-5 rounded-xl bg-brand-cream p-4 sm:p-5">
            <p className="text-sm leading-relaxed text-brand-text/75">
              Open your exam board&apos;s specification and copy the topic headings in. One topic per line. To group them,
              put the module name on its own line and end it with a colon.
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="rag-custom-subject" className={LABEL}>
                  Subject
                </label>
                <input
                  id="rag-custom-subject"
                  className={INPUT}
                  value={custom.subject}
                  maxLength={40}
                  onChange={(e) => setCustom({ ...custom, subject: e.target.value })}
                  placeholder="History"
                />
              </div>
              <div>
                <label htmlFor="rag-custom-board" className={LABEL}>
                  Exam board and code
                </label>
                <input
                  id="rag-custom-board"
                  className={INPUT}
                  value={custom.board}
                  maxLength={40}
                  onChange={(e) => setCustom({ ...custom, board: e.target.value })}
                  placeholder="AQA 7042"
                />
              </div>
            </div>
            <div className="mt-4">
              <label htmlFor="rag-custom-topics" className={LABEL}>
                Your topics
              </label>
              <textarea
                id="rag-custom-topics"
                className={`${INPUT} min-h-[180px] font-mono text-[13px]`}
                value={custom.topics}
                onChange={(e) => setCustom({ ...custom, topics: e.target.value })}
                placeholder={'The Tudors:\nHenry VII and consolidating power\nHenry VIII and the break with Rome\nDemocracy and Nazism:\nThe Weimar Republic'}
              />
            </div>
            <button
              type="button"
              className={`${BTN_PRIMARY} mt-4`}
              disabled={!custom.subject.trim() || customTopics === 0}
              onClick={addCustom}
            >
              Add {custom.subject.trim() || 'subject'}
              {customTopics > 0 ? ` (${customTopics} topics)` : ''}
            </button>
          </div>
        )}

        {error && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
            {error}
          </p>
        )}
      </section>

      {subjects.length > 0 && (
        <section aria-labelledby="chosen-heading" className={`${CARD} p-6 sm:p-8`}>
          <h2 id="chosen-heading" className="font-serif text-xl font-bold text-brand-purple">
            Your subjects
          </h2>
          <ul className="mt-4 space-y-2">
            {subjects.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 rounded-xl bg-brand-cream px-4 py-3">
                <span>
                  <span className="block font-bold text-brand-purple">{s.subject}</span>
                  <span className="block text-[13px] text-brand-text/60">
                    {s.board ? `${s.board} · ` : ''}
                    {includedTopics(s).length} topics
                  </span>
                </span>
                <button type="button" onClick={() => onRemove(s.id)} className={BTN_GHOST} aria-label={`Remove ${s.subject}`}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <button type="button" className={BTN_PRIMARY} onClick={onContinue}>
              Rate my topics
            </button>
            <p className="text-sm text-brand-text/60">Add every subject you take first. One tab each.</p>
          </div>
        </section>
      )}
    </div>
  )
}

/* ---------- Step 2: rating ---------- */

const TopicRow = memo(function TopicRow({
  topic,
  subjectId,
  moduleId,
  onRate,
}: {
  topic: TopicState
  subjectId: string
  moduleId: string
  onRate: (subjectId: string, moduleId: string, topicId: string, rating: Rating) => void
}) {
  return (
    <fieldset className="border-t border-brand-purple/10 py-3 first:border-t-0 sm:flex sm:items-center sm:justify-between sm:gap-4">
      <legend className="float-left mb-2 w-full text-[15px] font-medium leading-snug text-brand-text sm:mb-0 sm:w-auto sm:flex-1">
        {topic.name}
      </legend>
      <div className="grid w-full shrink-0 grid-cols-4 gap-1.5 sm:w-[19rem]">
        {RATING_ORDER.map((rating) => {
          const meta = RATING_META[rating]
          const active = topic.rating === rating
          return (
            <label
              key={rating}
              className="flex min-h-[44px] cursor-pointer items-center justify-center rounded-lg px-1 text-center text-[13px] font-bold leading-tight transition focus-within:ring-2 focus-within:ring-brand-purple focus-within:ring-offset-1"
              style={
                active
                  ? { background: meta.fill, color: meta.ink, boxShadow: `inset 0 0 0 2px ${meta.ink}` }
                  : { background: '#fff', color: '#4b4666', boxShadow: `inset 0 0 0 1px rgba(46,37,87,.18), inset 0 -3px 0 ${meta.fill}` }
              }
            >
              <input
                type="radio"
                name={`rag-${topic.id}`}
                className="sr-only"
                checked={active}
                onChange={() => onRate(subjectId, moduleId, topic.id, rating)}
              />
              {meta.label}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
})

function TallyChips({ t }: { t: Tally }) {
  const items: [Rating, number][] = [
    ['Red', t.red],
    ['Amber', t.amber],
    ['Green', t.green],
    ['Grey', t.grey],
  ]
  return (
    <span className="flex items-center gap-1.5">
      {items.map(([rating, n]) => (
        <span
          key={rating}
          className="flex h-8 min-w-[2rem] items-center justify-center rounded-md px-1.5 text-[13px] font-bold"
          style={{ background: RATING_META[rating].fill, color: RATING_META[rating].ink }}
        >
          <span className="sr-only">{RATING_META[rating].label}: </span>
          {n}
        </span>
      ))}
    </span>
  )
}

function RatingStep({
  subjects,
  active,
  setActive,
  onRate,
  onModuleAll,
  onInclude,
  onYear13Grey,
  onBack,
  onFinish,
}: {
  subjects: SubjectState[]
  active: string
  setActive: (id: string) => void
  onRate: (subjectId: string, moduleId: string, topicId: string, rating: Rating) => void
  onModuleAll: (subjectId: string, moduleId: string, rating: Rating) => void
  onInclude: (subjectId: string, moduleId: string, included: boolean) => void
  onYear13Grey: (subjectId: string) => void
  onBack: () => void
  onFinish: () => void
}) {
  const topRef = useRef<HTMLDivElement>(null)
  const subject = subjects.find((s) => s.id === active) || subjects[0]
  const index = subjects.findIndex((s) => s.id === subject.id)
  const t = tally(includedTopics(subject))
  const overall = addTallies(subjects.map((s) => tally(includedTopics(s))))
  const next = subjects[index + 1]
  const hasYear2 = subject.modules.some((m) => m.included && m.year === 2)
  const options = subject.modules.filter((m) => m.optional)

  const go = (id: string) => {
    setActive(id)
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  const moduleCard = (m: ModuleState) => {
    const mt = tally(m.topics)
    return (
      <section key={m.id} aria-label={m.name} className={`${CARD} p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div>
            {m.optionGroup && <p className={EYEBROW}>{m.optionGroup}</p>}
            <h3 className="font-serif text-lg font-bold leading-snug text-brand-purple">{m.name}</h3>
            <p className="mt-0.5 text-[12px] text-brand-text/55">
              {m.year ? `Usually Year ${m.year === 1 ? '12' : '13'} · ` : ''}
              {m.included ? `${mt.total - mt.unrated} of ${mt.total} rated` : `${mt.total} topics`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {m.optional && (
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-3 text-sm font-semibold text-brand-purple ring-1 ring-brand-purple/20">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[#2E2557]"
                  checked={m.included}
                  onChange={(e) => onInclude(subject.id, m.id, e.target.checked)}
                />
                We study this
              </label>
            )}
            {m.included && (
              <button type="button" className={BTN_GHOST} onClick={() => onModuleAll(subject.id, m.id, 'Grey')}>
                Not taught yet: mark all
              </button>
            )}
          </div>
        </div>
        {m.included && (
          <div className="mt-3">
            {m.topics.map((topic) => (
              <TopicRow key={topic.id} topic={topic} subjectId={subject.id} moduleId={m.id} onRate={onRate} />
            ))}
          </div>
        )}
      </section>
    )
  }

  return (
    <div className="pb-28">
      <section aria-labelledby="key-heading" className={`${CARD} mb-6 p-5 sm:p-6`}>
        <h2 id="key-heading" className="font-serif text-xl font-bold text-brand-purple">
          How confident are you in each topic?
        </h2>
        <p className="mt-1 text-[15px] leading-relaxed text-brand-text/70">
          Be honest. If you sat down now, book closed, and wrote out everything you know on it, what would you get out of
          10? Nobody sees this but you.
        </p>
        <dl className="mt-4 grid gap-2 sm:grid-cols-2">
          {RATING_ORDER.map((rating) => (
            <div key={rating} className="flex items-start gap-3 rounded-lg bg-brand-cream px-3 py-2.5">
              <dt
                className="mt-0.5 shrink-0 rounded-md px-2 py-0.5 text-[12px] font-bold"
                style={{ background: RATING_META[rating].fill, color: RATING_META[rating].ink }}
              >
                {RATING_META[rating].label}
              </dt>
              <dd className="text-[13px] leading-snug text-brand-text/75">{RATING_META[rating].key}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div ref={topRef} className="scroll-mt-4">
        {subjects.length > 1 && (
          <nav className="mb-4 flex flex-wrap gap-2" aria-label="Your subjects">
            {subjects.map((s) => {
              const st = tally(includedTopics(s))
              const done = st.unrated === 0 && st.total > 0
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-current={s.id === subject.id ? 'true' : undefined}
                  onClick={() => go(s.id)}
                  className={`min-h-[44px] rounded-full px-4 py-2 text-sm font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold ${
                    s.id === subject.id
                      ? 'bg-brand-purple text-brand-cream'
                      : 'bg-white text-brand-purple ring-1 ring-brand-purple/20 hover:ring-brand-purple/50'
                  }`}
                >
                  {s.subject}{' '}
                  <span className="font-normal opacity-75">
                    {done ? 'done' : `${st.total - st.unrated}/${st.total}`}
                  </span>
                </button>
              )
            })}
          </nav>
        )}

        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className={EYEBROW}>
              Subject {index + 1} of {subjects.length}
              {subject.board ? ` · ${subject.board}` : ''}
            </p>
            <h2 className="font-serif text-3xl font-bold text-brand-purple">{subject.subject}</h2>
          </div>
          {hasYear2 && (
            <button type="button" className={BTN_GHOST} onClick={() => onYear13Grey(subject.id)}>
              In Year 12? Mark Year 13 content as not taught
            </button>
          )}
        </div>
        {options.length > 0 && (
          <p className="mb-4 rounded-xl bg-brand-gold/15 px-4 py-3 text-sm leading-relaxed text-brand-text/80">
            This specification has optional topics. Tick <strong>We study this</strong> on the ones your school teaches.
            The rest stay out of your sheet.
          </p>
        )}

        <div className="space-y-4">{subject.modules.map(moduleCard)}</div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-brand-purple/10 bg-white/95 px-4 py-3 backdrop-blur [padding-bottom:calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="min-w-0">
            <TallyChips t={t} />
            <p className="mt-1 truncate text-[12px] text-brand-text/60" aria-live="polite">
              {t.total - t.unrated} of {t.total} rated in {subject.subject}
              {subjects.length > 1 ? ` · ${overall.total - overall.unrated} of ${overall.total} overall` : ''}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" className={`${BTN_GHOST} hidden sm:inline-flex`} onClick={onBack}>
              Subjects
            </button>
            {next ? (
              <button type="button" className={BTN_PRIMARY} onClick={() => go(next.id)}>
                Next: {next.subject}
              </button>
            ) : (
              <button type="button" className={BTN_PRIMARY} onClick={onFinish}>
                Build my sheet
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------- The app ---------- */

export default function RagApp() {
  const [subjects, setSubjects] = useState<SubjectState[]>([])
  const [step, setStep] = useState<Step>('pick')
  const [active, setActive] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [restored, setRestored] = useState(false)
  const started = useRef(false)
  const topRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const saved = loadRag()
    if (saved) {
      setSubjects(saved.subjects)
      setStep(saved.step)
      setActive(saved.active)
      setRestored(true)
      started.current = true
    }
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return
    if (subjects.length === 0) clearRag()
    else saveRag({ subjects, step, active })
  }, [ready, subjects, step, active])

  const goTo = (to: Step) => {
    setStep(to)
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  const patchModule = useCallback(
    (subjectId: string, moduleId: string, change: (m: ModuleState) => ModuleState) =>
      setSubjects((list) =>
        list.map((s) =>
          s.id !== subjectId ? s : { ...s, modules: s.modules.map((m) => (m.id !== moduleId ? m : change(m))) },
        ),
      ),
    [],
  )

  const onRate = useCallback(
    (subjectId: string, moduleId: string, topicId: string, rating: Rating) => {
      if (!started.current) {
        started.current = true
        trackRag('rag_list_start')
      }
      patchModule(subjectId, moduleId, (m) => ({
        ...m,
        topics: m.topics.map((t) => (t.id !== topicId ? t : { ...t, rating })),
      }))
    },
    [patchModule],
  )

  const onModuleAll = useCallback(
    (subjectId: string, moduleId: string, rating: Rating) =>
      patchModule(subjectId, moduleId, (m) => ({ ...m, topics: m.topics.map((t) => ({ ...t, rating })) })),
    [patchModule],
  )

  const onInclude = useCallback(
    (subjectId: string, moduleId: string, included: boolean) => patchModule(subjectId, moduleId, (m) => ({ ...m, included })),
    [patchModule],
  )

  const onYear13Grey = useCallback(
    (subjectId: string) =>
      setSubjects((list) =>
        list.map((s) =>
          s.id !== subjectId
            ? s
            : {
                ...s,
                modules: s.modules.map((m) =>
                  m.year !== 2 || !m.included ? m : { ...m, topics: m.topics.map((t) => ({ ...t, rating: 'Grey' as Rating })) },
                ),
              },
        ),
      ),
    [],
  )

  const startAgain = () => {
    setSubjects([])
    setActive(null)
    setRestored(false)
    started.current = false
    goTo('pick')
  }

  const activeId = subjects.some((s) => s.id === active) ? (active as string) : subjects[0]?.id

  return (
    <div ref={topRef} id="rag-app" className="mx-auto max-w-3xl scroll-mt-6 px-5 pb-12 print:hidden">
      <StepDots step={step} />

      {restored && step !== 'done' && (
        <p className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-gold/15 px-4 py-3 text-sm text-brand-text/80">
          <span>Welcome back. Your ratings were saved on this device.</span>
          <button type="button" onClick={startAgain} className="font-semibold text-brand-purple underline underline-offset-2">
            Start again
          </button>
        </p>
      )}

      {step === 'pick' && (
        <SubjectPicker
          subjects={subjects}
          onAdd={(subject) => {
            setSubjects((list) => [...list, subject])
            setActive((current) => current || subject.id)
          }}
          onRemove={(id) => setSubjects((list) => list.filter((s) => s.id !== id))}
          onContinue={() => goTo('rate')}
        />
      )}

      {step === 'rate' && subjects.length > 0 && activeId && (
        <RatingStep
          subjects={subjects}
          active={activeId}
          setActive={setActive}
          onRate={onRate}
          onModuleAll={onModuleAll}
          onInclude={onInclude}
          onYear13Grey={onYear13Grey}
          onBack={() => goTo('pick')}
          onFinish={() => goTo('done')}
        />
      )}

      {step === 'done' && subjects.length > 0 && (
        <ResultView subjects={subjects} onEdit={() => goTo('rate')} onStartAgain={startAgain} />
      )}

      {step !== 'pick' && subjects.length === 0 && ready && (
        <div className={`${CARD} p-6 text-center`}>
          <p className="text-brand-text/70">Add a subject to get started.</p>
          <button type="button" className={`${BTN_PRIMARY} mt-4`} onClick={() => goTo('pick')}>
            Choose my subjects
          </button>
        </div>
      )}
    </div>
  )
}

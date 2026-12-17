/* The RAG list's data model: what a specification file looks like, what the
   student's saved list looks like, and the counting that both the page and
   the spreadsheet agree on. */

export type Rating = 'Red' | 'Amber' | 'Green' | 'Grey'

export const RATING_ORDER: Rating[] = ['Red', 'Amber', 'Green', 'Grey']

/* Colours and wording copied from Waleed's own RAG List Template (the key on
   its Start Here tab). Change them there and here together. */
export const RATING_META: Record<Rating, { label: string; short: string; fill: string; ink: string; key: string }> = {
  Red: { label: 'Red', short: 'R', fill: '#F2B8B5', ink: '#7A1F1A', key: '6/10 or below. Blurt these first.' },
  Amber: {
    label: 'Amber',
    short: 'A',
    fill: '#F9D99A',
    ink: '#6B4A00',
    key: '7 to 8/10. Keep it there with spaced reviews.',
  },
  Green: {
    label: 'Green',
    short: 'G',
    fill: '#BFE0C2',
    ink: '#1F5A27',
    key: '8/10 or above and holding. Maintain with practice questions.',
  },
  Grey: {
    label: 'Not taught',
    short: 'N',
    fill: '#D9D9D9',
    ink: '#3B3B3B',
    key: 'Not taught yet. Left out of your percentages so it does not skew your priorities.',
  },
}

/* The spaced repetition ladder. Each number is the GAP in days since the
   previous review, not the days since Day 0: the first review is 1 day after
   the first blurt, the next is 3 days after that review, then 7 after that,
   and so on (Waleed's correction, 16 December 2026). */
export const REVIEW_DAYS = [1, 3, 7, 14, 30, 60]

/* ---------- Specification files (public/rag-specs/<id>.json) ---------- */

export interface SpecModule {
  name: string
  /* 1 = usually Year 12, 2 = usually Year 13, null = not split that way */
  year: 1 | 2 | null
  optional: boolean
  optionGroup: string | null
  topics: string[]
}

export interface Spec {
  id: string
  subject: string
  board: string
  code: string
  title: string
  variant?: string
  source: string
  modules: SpecModule[]
}

export interface SpecSummary {
  id: string
  subject: string
  board: string
  code: string
  title: string
  variant?: string
  topics: number
}

/* ---------- The student's list ---------- */

export interface TopicState {
  id: string
  name: string
  rating: Rating | null
}

export interface ModuleState {
  id: string
  name: string
  year: 1 | 2 | null
  optional: boolean
  optionGroup: string | null
  /* Optional modules start switched off: the student ticks the ones they study */
  included: boolean
  topics: TopicState[]
}

export interface SubjectState {
  id: string
  specId: string | null
  subject: string
  /* What goes in the sheet's Exam board cell, for example "AQA 7402" */
  board: string
  source: string
  modules: ModuleState[]
}

export function newId(): string {
  const c = typeof crypto !== 'undefined' ? crypto : undefined
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function boardLabel(spec: { board: string; code: string; variant?: string }): string {
  return [spec.board, spec.variant, spec.code].filter(Boolean).join(' ')
}

export function subjectFromSpec(spec: Spec): SubjectState {
  return {
    id: newId(),
    specId: spec.id,
    subject: spec.subject,
    board: boardLabel(spec),
    source: spec.source,
    modules: spec.modules.map((m) => ({
      id: newId(),
      name: m.name,
      year: m.year,
      optional: m.optional,
      optionGroup: m.optionGroup,
      included: !m.optional,
      topics: m.topics.map((name) => ({ id: newId(), name, rating: null })),
    })),
  }
}

/* A subject typed in by hand. One topic per line; a line ending in a colon
   starts a new module. */
export function subjectFromText(subject: string, board: string, text: string): SubjectState {
  const modules: ModuleState[] = []
  let current: ModuleState | null = null
  const open = (name: string): ModuleState => {
    const m: ModuleState = { id: newId(), name, year: null, optional: false, optionGroup: null, included: true, topics: [] }
    modules.push(m)
    return m
  }
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/^\s*(?:[-*•]\s+)?/, '').trim()
    if (!line) continue
    if (line.endsWith(':')) {
      current = open(line.slice(0, -1).trim() || subject)
      continue
    }
    if (!current) current = open(subject.trim() || 'Topics')
    current.topics.push({ id: newId(), name: line.slice(0, 160), rating: null })
  }
  return {
    id: newId(),
    specId: null,
    subject: subject.trim(),
    board: board.trim(),
    source: '',
    modules: modules.filter((m) => m.topics.length > 0),
  }
}

export interface Tally {
  red: number
  amber: number
  green: number
  grey: number
  unrated: number
  /* Red + Amber + Green: grey is left out of every percentage */
  taught: number
  total: number
}

export function includedTopics(subject: SubjectState): TopicState[] {
  return subject.modules.filter((m) => m.included).flatMap((m) => m.topics)
}

export function tally(topics: TopicState[]): Tally {
  const t: Tally = { red: 0, amber: 0, green: 0, grey: 0, unrated: 0, taught: 0, total: topics.length }
  for (const topic of topics) {
    if (topic.rating === 'Red') t.red++
    else if (topic.rating === 'Amber') t.amber++
    else if (topic.rating === 'Green') t.green++
    else if (topic.rating === 'Grey') t.grey++
    else t.unrated++
  }
  t.taught = t.red + t.amber + t.green
  return t
}

export function addTallies(list: Tally[]): Tally {
  const sum: Tally = { red: 0, amber: 0, green: 0, grey: 0, unrated: 0, taught: 0, total: 0 }
  for (const t of list) {
    sum.red += t.red
    sum.amber += t.amber
    sum.green += t.green
    sum.grey += t.grey
    sum.unrated += t.unrated
    sum.taught += t.taught
    sum.total += t.total
  }
  return sum
}

export function pct(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null
}

/* The same three verdicts as the Master tab's "Where you stand" column */
export function standing(t: Tally): string {
  if (t.taught === 0) return 'Rate your topics'
  const red = t.red / t.taught
  if (red < 0.3) return 'On target: under 30% red'
  if (red < 0.4) return 'Manageable: under 40% red'
  return 'Too many reds: blurt these first'
}

/* ---------- Saving between visits ---------- */

const STORAGE_KEY = 'ala-rag-list-v1'

export interface SavedRag {
  subjects: SubjectState[]
  step: 'pick' | 'rate' | 'done'
  active: string | null
}

export function loadRag(): SavedRag | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as SavedRag
    if (!parsed || !Array.isArray(parsed.subjects)) return null
    const subjects = parsed.subjects.filter((s) => s && Array.isArray(s.modules) && typeof s.subject === 'string')
    if (!subjects.length) return null
    const step = parsed.step === 'rate' || parsed.step === 'done' ? parsed.step : 'pick'
    const active = subjects.some((s) => s.id === parsed.active) ? parsed.active : subjects[0].id
    return { subjects, step, active }
  } catch {
    return null
  }
}

export function saveRag(state: SavedRag): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {}
}

export function clearRag(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {}
}

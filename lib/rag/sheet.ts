/* Builds the student's RAG list spreadsheet. The layout, wording, colours and
   formulas follow Waleed's own "Top 1% Academy - RAG List Template" (Google
   Drive, 8 December 2026) cell for cell: a Start Here tab, a Master tab and
   one tab per subject. Two things were added on his instruction of
   15 December 2026: the spaced repetition ladder runs to Day 30 and Day 60
   (the template stopped at Day 14), and the Master tab shows Amber % beside
   Red % and Green %. And on 16 December he corrected the dates: each review
   is due a number of days after the PREVIOUS review, not after Day 0 (the
   template added every gap to the Day 0 date). If he changes how he teaches the sheet, change it here
   and every student's next sheet follows. */

import { type Cell, type CellStyle, type Sheet, type Workbook, colName, safeSheetName, sheetRef } from './xlsx'
import { REVIEW_DAYS, type SubjectState } from './model'

const PURPLE = '2D2654'
const GOLD = 'C8A96A'
const RED = 'F2B8B5'
const AMBER = 'F9D99A'
const GREEN = 'BFE0C2'
const GREY = 'D9D9D9'
const DUE_GOLD = 'F3D98B'
const CREAM = 'F5F2EC'
const INPUT_FILL = 'FFF7E0'

const FIRST_ROW = 6
const SPARE_ROWS = 25
const MIN_LAST_ROW = 155

/* Subject tab columns */
const COL = { module: 1, topic: 2, rag: 3, marks: 4, day0: 5, day0Scores: 6, firstDue: 7 }
const NOTES_COL = COL.firstDue + REVIEW_DAYS.length * 2

/* The instructions, shared with the page so the two never drift apart. */
export const SHEET_TITLE = 'Your RAG List'
export const SHEET_SUBTITLE = 'Your whole course on one page: what is weak, what it is worth, and when to review it.'

/* The one setting that makes a Google Sheet read dates the British way. */
export const LOCALE_FIX = 'File, Settings, Locale: United Kingdom, Save settings'

export const HOW_TO: { title: string; body: string }[] = [
  {
    title: 'This sheet is yours for the year',
    body: 'Your topics and your ratings are already in. Keep it up to date as you go, and share it with Dr Waleed.',
  },
  {
    title: 'One tab per subject',
    body: 'Each subject has its own tab along the bottom. The Master tab adds them all up for you.',
  },
  {
    title: 'The topics come from the official specification',
    body: "Your exam board's spec is the only source for topic names. If your school has dropped an optional topic or teaches a different one, delete or change the row.",
  },
  {
    title: 'Keep your ratings honest',
    body: 'Change a rating from the dropdown in the RAG column whenever a topic moves. Pick Red, Amber, Green or Grey. The key is below.',
  },
  {
    title: 'Add the marks',
    body: 'Go through your past papers and tally how many marks each topic carried (your 80/20 Audit). High marks and Red is where you start.',
  },
  {
    title: 'Log every blurt',
    body: `Type the Day 0 date when you first blurt a topic. The sheet works out your reviews, each one counted from the review before it: the next day, then ${
      REVIEW_DAYS[1]
    } days after that, then ${REVIEW_DAYS.slice(2, -1).join(', ')} and ${
      REVIEW_DAYS[REVIEW_DAYS.length - 1]
    }. Type dates day first, like 17/12/26. Log scores like 5>7>8. Aim for 8/10 on Day 0.`,
  },
  {
    title: 'Do each review when it turns gold',
    body: 'A review date turns gold on the day it is due. Blurt the topic again, type your score out of 10 in the Score column next to it, and the gold clears. If you do a review late, type the date you did it over the due date and the later reviews move with it.',
  },
  {
    title: 'If a red line about dates appears',
    body: `Your Google account is set to American dates, which read 05/01/27 as 1 May. Fix it once for this sheet: ${LOCALE_FIX}. Then retype any dates you have entered.`,
  },
  {
    title: 'Check the Master tab every week',
    body: 'It counts your reds, ambers and greens for each subject. Keep red below 40% of the topics you have been taught, ideally below 30%.',
  },
]

export const KEY_ROWS: { label: string; fill: string; text: string }[] = [
  { label: 'Red', fill: RED, text: '6/10 or below. Blurt these first.' },
  {
    label: 'Amber',
    fill: AMBER,
    text: `7 to 8/10. Keep it there with spaced reviews (Day ${REVIEW_DAYS.join(', ')}).`,
  },
  { label: 'Green', fill: GREEN, text: '8/10 or above and holding. Maintain with practice questions.' },
  { label: 'Grey', fill: GREY, text: 'Not taught yet. Left out of your percentages so it does not skew your priorities.' },
]

export const TARGET_LINES = [
  'Keep red below 40% of the topics you have been taught, ideally below 30%. Above that the list is overwhelming and nothing gets finished.',
  'Progress is topics moving from Red to Amber to Green, not hours worked.',
]

/* Reading a date the student typed (Waleed's bug report, 17 December 2026:
   typing 17/12/26 gave "incorrect value"). A sheet set to American dates
   cannot read 17/12/26 as a date, so it keeps it as text and Day 0 plus 1
   fails. dateOf() uses the cell as it is when the sheet already read a real
   date, and otherwise reads the text day/month/year itself: / . or - between
   the parts, a two or four figure year. It swaps each separator for a run of
   spaces and cuts the three parts out with MID, which works the same in
   Google Sheets, Excel and Numbers. IFERROR turns anything unreadable into
   "Check date" instead of an error. */
function dateOf(cell: string): string {
  const spaced = `SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(${cell},".","/"),"-","/"),"/",REPT(" ",40))`
  const part = (n: number) => `VALUE(MID(${spaced},${n * 40 + 1},40))`
  return `IF(ISNUMBER(${cell}),${cell},DATE(${part(2)}+IF(${part(2)}<100,2000,0),${part(1)},${part(0)}))`
}

/* An American-locale sheet still misreads a date like 05/01/27 as 1 May, and
   no formula can tell. This line tests how the sheet reads 13/1/2000 and, if
   it cannot, tells the student the one setting to change. */
const LOCALE_WARNING = `IF(ISERROR(DATEVALUE("13/1/2000")),"This sheet reads dates the American way, so some dates will come out wrong. Fix it once: ${LOCALE_FIX}. Then retype your dates.","")`

class Grid {
  cells: Record<number, Record<number, Cell>> = {}
  set(row: number, col: number, cell: Cell): void {
    if (!this.cells[row]) this.cells[row] = {}
    this.cells[row][col] = cell
  }
}

function startHere(): Sheet {
  const g = new Grid()
  const heights: Record<number, number> = {}
  g.set(2, 2, { v: SHEET_TITLE, s: { size: 20, bold: true, color: PURPLE } })
  g.set(3, 2, { v: SHEET_SUBTITLE, s: { size: 11, color: '555555' } })

  let row = 5
  HOW_TO.forEach((step, i) => {
    g.set(row, 2, { v: i + 1, s: { size: 12, bold: true, color: GOLD, h: 'center', v: 'top' } })
    g.set(row, 3, { v: step.title, s: { size: 12, bold: true, color: PURPLE } })
    g.set(row + 1, 3, { v: step.body, s: { size: 11, color: '333333', v: 'top', wrap: true } })
    heights[row + 1] = step.body.length > 190 ? 47.25 : step.body.length > 95 ? 31.5 : 15.75
    row += 3
  })

  g.set(row, 3, { v: 'The key', s: { size: 12, bold: true, color: PURPLE } })
  row += 1
  for (const key of KEY_ROWS) {
    g.set(row, 2, { v: key.label, s: { size: 10, bold: true, color: '222222', fill: key.fill, h: 'center' } })
    g.set(row, 3, { v: key.text, s: { size: 11, color: '333333' } })
    row += 1
  }
  g.set(row + 1, 3, {
    v: "Built on Dr Waleed Ahmad's Top 1% method. A-Level Accelerators: alevelaccelerators.com",
    s: { size: 9, italic: true, color: '777777' },
  })

  return { name: 'Start Here', cells: g.cells, widths: { 1: 3, 2: 9, 3: 110 }, heights, gridlines: false }
}

interface SubjectTab {
  name: string
  lastRow: number
  sheet: Sheet
}

function subjectTab(subject: SubjectState, taken: Set<string>): SubjectTab {
  const rows = subject.modules.filter((m) => m.included).flatMap((m) => m.topics.map((t) => ({ module: m.name, topic: t })))
  const lastRow = Math.max(MIN_LAST_ROW, FIRST_ROW + rows.length - 1 + SPARE_ROWS)
  const name = safeSheetName(subject.subject, taken)
  const g = new Grid()
  const range = (col: number) => `$${colName(col)}$${FIRST_ROW}:$${colName(col)}$${lastRow}`
  const span = (col: number) => `${colName(col)}${FIRST_ROW}:${colName(col)}${lastRow}`

  /* Rows 1 to 3: the title and the running tally, exactly where the template has them */
  const label: CellStyle = { size: 10, bold: true, color: '555555' }
  const count: CellStyle = { size: 14, bold: true, color: PURPLE, h: 'center' }
  const share: CellStyle = { size: 9, color: '777777', h: 'center', numFmt: '0%' }
  g.set(1, 1, { v: 'RAG LIST', s: { size: 16, bold: true, color: PURPLE } })
  const tallies: [number, string, string][] = [
    [8, 'Red', RED],
    [10, 'Amber', AMBER],
    [12, 'Green', GREEN],
    [14, 'Grey', GREY],
  ]
  for (const [col, text, fill] of tallies) {
    g.set(1, col, { v: text, s: { size: 10, bold: true, color: '222222', fill, h: 'center' } })
    g.set(2, col, { f: `COUNTIF(${range(COL.rag)},"${text}")`, s: count })
  }
  for (const col of [8, 10, 12]) {
    const c = colName(col)
    g.set(3, col, { f: `IF(H2+J2+L2=0,"",${c}2/(H2+J2+L2))`, s: share })
  }
  g.set(1, 16, { v: 'Red as % of taught topics', s: label })
  g.set(2, 16, { f: 'IF(H2+J2+L2=0,"",H2/(H2+J2+L2))', s: { size: 14, bold: true, color: PURPLE, h: 'left', numFmt: '0%' } })

  g.set(2, 1, { v: 'Subject', s: label })
  g.set(2, 2, { v: subject.subject, s: { size: 12, bold: true, color: '0000FF', fill: INPUT_FILL } })
  g.set(2, 4, { v: 'Exam board', s: label })
  g.set(2, 5, { v: subject.board, s: { size: 11, color: '0000FF', fill: INPUT_FILL } })
  g.set(2, 6, { s: { size: 11, color: '0000FF', fill: INPUT_FILL } })
  g.set(4, 1, { f: LOCALE_WARNING, s: { size: 10, bold: true, color: 'B42318' } })
  g.set(3, 1, {
    v: 'Topics come from the official spec. Type the Day 0 date when you first blurt a topic and the review dates fill in. Gold = a review is due.',
    s: { size: 9, italic: true, color: '777777' },
  })

  /* Row 5: the column headings */
  const head: CellStyle = { size: 10, bold: true, color: 'FFFFFF', fill: PURPLE, border: true, h: 'center', v: 'center', wrap: true }
  const headings = ['Module', 'Topic (spec wording)', 'RAG', 'Marks in past papers', 'Day 0 date', 'Day 0 scores']
  for (const day of REVIEW_DAYS) headings.push(`Day ${day} due`, 'Score')
  headings.push('Notes')
  headings.forEach((text, i) => g.set(5, i + 1, { v: text, s: head }))

  /* Rows 6 down: the topics, then spare rows so more can be added */
  const text: CellStyle = { size: 10, border: true, h: 'left', v: 'center', wrap: true }
  const mid: CellStyle = { size: 10, border: true, h: 'center', v: 'center' }
  const date: CellStyle = { ...mid, numFmt: 'ddd d mmm' }
  const due: CellStyle = { ...date, fill: CREAM }
  for (let r = FIRST_ROW; r <= lastRow; r++) {
    const entry = rows[r - FIRST_ROW]
    g.set(r, COL.module, entry ? { v: entry.module, s: text } : { s: text })
    g.set(r, COL.topic, entry ? { v: entry.topic.name, s: text } : { s: text })
    g.set(r, COL.rag, entry && entry.topic.rating ? { v: entry.topic.rating, s: mid } : { s: mid })
    g.set(r, COL.marks, { s: mid })
    g.set(r, COL.day0, { s: date })
    g.set(r, COL.day0Scores, { s: mid })
    /* Each review is counted from the one before it, not from Day 0 (Waleed's
       correction, 16 December 2026): Day 1 is Day 0 + 1, Day 3 is the Day 1
       date + 3, Day 7 is the Day 3 date + 7, and so on down the ladder. */
    REVIEW_DAYS.forEach((day, i) => {
      const previous = `$${colName(i === 0 ? COL.day0 : COL.firstDue + (i - 1) * 2)}${r}`
      g.set(r, COL.firstDue + i * 2, {
        f: `IF(${previous}="","",IFERROR(${dateOf(previous)}+${day},"Check date"))`,
        s: due,
      })
      g.set(r, COL.firstDue + i * 2 + 1, { s: mid })
    })
    g.set(r, NOTES_COL, { s: text })
  }

  const widths: Record<number, number> = { 1: 30, 2: 46, 3: 10, 4: 12, 5: 12, 6: 13, [NOTES_COL]: 40 }
  REVIEW_DAYS.forEach((_, i) => {
    widths[COL.firstDue + i * 2] = 11
    widths[COL.firstDue + i * 2 + 1] = 8
  })

  const sheet: Sheet = {
    name,
    cells: g.cells,
    widths,
    heights: { 5: 31.5 },
    merges: ['E2:F2'],
    freeze: 'C6',
    gridlines: false,
    dropdowns: [{ range: span(COL.rag), options: ['Red', 'Amber', 'Green', 'Grey'] }],
    rules: [
      { range: span(COL.rag), kind: 'equal', value: '"Red"', fill: RED },
      { range: span(COL.rag), kind: 'equal', value: '"Amber"', fill: AMBER },
      { range: span(COL.rag), kind: 'equal', value: '"Green"', fill: GREEN },
      { range: span(COL.rag), kind: 'equal', value: '"Grey"', fill: GREY },
      ...REVIEW_DAYS.map((_, i) => {
        const d = colName(COL.firstDue + i * 2)
        const s = colName(COL.firstDue + i * 2 + 1)
        return {
          range: span(COL.firstDue + i * 2),
          kind: 'formula' as const,
          value: `AND($${d}${FIRST_ROW}<>"",$${d}${FIRST_ROW}<=TODAY(),$${s}${FIRST_ROW}="")`,
          fill: DUE_GOLD,
          bold: true,
        }
      }),
    ],
  }
  return { name, lastRow, sheet }
}

function master(tabs: SubjectTab[]): Sheet {
  const g = new Grid()
  const heights: Record<number, number> = { 5: 31.5 }
  g.set(2, 2, { v: 'MASTER LIST', s: { size: 16, bold: true, color: PURPLE } })
  g.set(4, 2, { f: LOCALE_WARNING, s: { size: 10, bold: true, color: 'B42318' } })
  g.set(3, 2, {
    v: 'A snapshot of every subject. It fills in by itself from your subject tabs.',
    s: { size: 10, italic: true, color: '777777' },
  })

  const head: CellStyle = { size: 10, bold: true, color: 'FFFFFF', fill: PURPLE, border: true, h: 'center', v: 'center', wrap: true }
  const headings = ['Subject', 'Red', 'Amber', 'Green', 'Grey (not taught)', 'Topics taught', 'Red %', 'Amber %', 'Green %', 'Where you stand']
  headings.forEach((text, i) => g.set(5, i + 2, { v: text, s: head }))

  const verdict = (r: number) =>
    `IF(H${r}<0.3,"On target: under 30% red",IF(H${r}<0.4,"Manageable: under 40% red","Too many reds: blurt these first"))`
  const num = (extra: CellStyle = {}): CellStyle => ({ size: 11, color: '222222', border: true, h: 'center', v: 'center', ...extra })

  const first = 6
  tabs.forEach((tab, i) => {
    const r = first + i
    const at = sheetRef(tab.name)
    const rag = `${at}!$C$${FIRST_ROW}:$C$${tab.lastRow}`
    heights[r] = 24
    g.set(r, 2, {
      f: `IF(${at}!$B$2="","${tab.name.replace(/"/g, '""')}",${at}!$B$2)`,
      s: { size: 11, bold: true, color: PURPLE, border: true, h: 'left', v: 'center' },
    })
    g.set(r, 3, { f: `COUNTIF(${rag},"Red")`, s: num({ fill: RED }) })
    g.set(r, 4, { f: `COUNTIF(${rag},"Amber")`, s: num({ fill: AMBER }) })
    g.set(r, 5, { f: `COUNTIF(${rag},"Green")`, s: num({ fill: GREEN }) })
    g.set(r, 6, { f: `COUNTIF(${rag},"Grey")`, s: num({ fill: GREY }) })
    g.set(r, 7, { f: `C${r}+D${r}+E${r}`, s: num() })
    g.set(r, 8, { f: `IF(G${r}=0,"",C${r}/G${r})`, s: num({ numFmt: '0%' }) })
    g.set(r, 9, { f: `IF(G${r}=0,"",D${r}/G${r})`, s: num({ numFmt: '0%' }) })
    g.set(r, 10, { f: `IF(G${r}=0,"",E${r}/G${r})`, s: num({ numFmt: '0%' }) })
    g.set(r, 11, { f: `IF(G${r}=0,"Add your topics",${verdict(r)})`, s: num({ h: 'left' }) })
  })

  const last = first + tabs.length - 1
  const total = last + 1
  heights[total] = 24
  const sum = (extra: CellStyle = {}): CellStyle => num({ bold: true, fill: CREAM, ...extra })
  g.set(total, 2, { v: 'All subjects', s: sum({ color: PURPLE, h: 'left' }) })
  for (let c = 3; c <= 7; c++) g.set(total, c, { f: `SUM(${colName(c)}${first}:${colName(c)}${last})`, s: sum() })
  g.set(total, 8, { f: `IF(G${total}=0,"",C${total}/G${total})`, s: sum({ numFmt: '0%' }) })
  g.set(total, 9, { f: `IF(G${total}=0,"",D${total}/G${total})`, s: sum({ numFmt: '0%' }) })
  g.set(total, 10, { f: `IF(G${total}=0,"",E${total}/G${total})`, s: sum({ numFmt: '0%' }) })
  g.set(total, 11, { f: `IF(G${total}=0,"",${verdict(total)})`, s: sum({ h: 'left' }) })

  const heading: CellStyle = { size: 11, bold: true, color: PURPLE }
  const body: CellStyle = { size: 10, color: '333333' }
  let row = total + 2
  g.set(row, 2, { v: 'Target', s: heading })
  TARGET_LINES.forEach((line, i) => g.set(row + 1 + i, 2, { v: line, s: body }))

  row += TARGET_LINES.length + 2
  g.set(row, 2, { v: 'Reviews due today', s: heading })
  tabs.forEach((tab, i) => {
    const r = row + 1 + i
    const at = sheetRef(tab.name)
    const col = (c: number) => `${at}!$${colName(c)}$${FIRST_ROW}:$${colName(c)}$${tab.lastRow}`
    const dueCount = REVIEW_DAYS.map((_, k) => {
      const d = COL.firstDue + k * 2
      return `COUNTIFS(${col(d)},"<="&TODAY(),${col(d)},"<>",${col(d + 1)},"")`
    }).join('+')
    g.set(r, 2, { f: `B${first + i}`, s: { size: 11, color: PURPLE, border: true } })
    g.set(r, 3, { f: dueCount, s: { size: 11, bold: true, color: '222222', border: true, h: 'center' } })
    if (i === 0)
      g.set(r, 4, {
        v: 'Review dates that have arrived with no score logged yet.',
        s: { size: 9, italic: true, color: '777777' },
      })
  })

  return {
    name: 'Master',
    cells: g.cells,
    widths: { 1: 3, 2: 30, 3: 10, 4: 10, 5: 10, 6: 10, 7: 16, 8: 12, 9: 12, 10: 12, 11: 34 },
    heights,
    freeze: 'A6',
    gridlines: false,
    rules: [
      { range: `H${first}:H${total}`, kind: 'gte', value: '0.4', fill: RED },
      { range: `H${first}:H${total}`, kind: 'lt', value: '0.3', fill: GREEN },
    ],
  }
}

export function buildWorkbook(subjects: SubjectState[]): Workbook {
  const taken = new Set<string>(['start here', 'master'])
  const tabs = subjects.map((s) => subjectTab(s, taken))
  return { sheets: [startHere(), master(tabs), ...tabs.map((t) => t.sheet)] }
}

/* "RAG List - Biology, Chemistry, Maths" */
export function sheetFileTitle(subjects: SubjectState[]): string {
  const names = subjects.map((s) => s.subject.trim()).filter(Boolean)
  const title = names.length ? `RAG List - ${names.join(', ')}` : 'RAG List'
  return title.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 90).trim()
}

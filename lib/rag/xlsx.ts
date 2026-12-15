/* A small spreadsheet writer: turns a plain description of a workbook into a
   real .xlsx file, in the browser, with no library. It covers only what the
   RAG list needs: text, numbers, formulas, fonts, fills, borders, number
   formats, column widths, frozen panes, merged cells, dropdown lists and
   conditional formatting. Google Sheets, Excel and Numbers all open the
   result, and Google Drive converts it into a native Google Sheet. */

import { zip } from './zip'

export interface CellStyle {
  size?: number
  bold?: boolean
  italic?: boolean
  color?: string // RRGGBB
  fill?: string // RRGGBB
  border?: boolean
  numFmt?: string
  h?: 'left' | 'center' | 'right'
  v?: 'top' | 'center'
  wrap?: boolean
}

export interface Cell {
  /* Text or number. Ignored when f is set. */
  v?: string | number
  /* Formula, without the leading equals sign. */
  f?: string
  s?: CellStyle
}

export interface CondRule {
  range: string
  /* cellIs comparison against a value, or a free formula */
  kind: 'equal' | 'gte' | 'lt' | 'formula'
  value: string
  fill: string
  bold?: boolean
}

export interface Sheet {
  name: string
  /* Sparse grid: cells[rowNumber][columnNumber], both starting at 1 */
  cells: Record<number, Record<number, Cell>>
  widths?: Record<number, number>
  heights?: Record<number, number>
  merges?: string[]
  /* Top left cell of the scrolling area, for example "C6" */
  freeze?: string
  gridlines?: boolean
  dropdowns?: { range: string; options: string[] }[]
  rules?: CondRule[]
}

export interface Workbook {
  sheets: Sheet[]
}

const BORDER_COLOR = 'E3DACB'

export function colName(n: number): string {
  let s = ''
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

export function ref(col: number, row: number): string {
  return colName(col) + row
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    /* Control characters are not legal in XML 1.0 */
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
}

/* Sheet names: 31 characters at most, none of [ ] : * ? / \ and no leading
   or trailing apostrophe. */
export function safeSheetName(name: string, taken: Set<string>): string {
  let base = name.replace(/[\[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^'+|'+$/g, '')
  if (!base) base = 'Subject'
  base = base.slice(0, 31).trim()
  let candidate = base
  let n = 2
  while (taken.has(candidate.toLowerCase())) {
    const suffix = ' ' + n++
    candidate = base.slice(0, 31 - suffix.length).trim() + suffix
  }
  taken.add(candidate.toLowerCase())
  return candidate
}

/* How a sheet is named inside another sheet's formula */
export function sheetRef(name: string): string {
  return "'" + name.replace(/'/g, "''") + "'"
}

class StyleBook {
  fonts: string[] = []
  fills: string[] = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
  ]
  borders: string[] = [
    '<border><left/><right/><top/><bottom/><diagonal/></border>',
    `<border>${['left', 'right', 'top', 'bottom']
      .map((side) => `<${side} style="thin"><color rgb="FF${BORDER_COLOR}"/></${side}>`)
      .join('')}<diagonal/></border>`,
  ]
  numFmts: string[] = []
  xfs: string[] = []
  dxfs: string[] = []
  private xfIndex = new Map<string, number>()

  constructor() {
    this.id({}) // style 0 is the default: Arial 10
  }

  private pick(list: string[], xml: string): number {
    const at = list.indexOf(xml)
    if (at >= 0) return at
    list.push(xml)
    return list.length - 1
  }

  id(style: CellStyle): number {
    const key = JSON.stringify(style)
    const known = this.xfIndex.get(key)
    if (known !== undefined) return known

    const font = this.pick(
      this.fonts,
      `<font>${style.bold ? '<b/>' : ''}${style.italic ? '<i/>' : ''}<sz val="${style.size || 10}"/><color rgb="FF${
        style.color || '222222'
      }"/><name val="Arial"/></font>`,
    )
    const fill = style.fill
      ? this.pick(
          this.fills,
          `<fill><patternFill patternType="solid"><fgColor rgb="FF${style.fill}"/><bgColor rgb="FF${style.fill}"/></patternFill></fill>`,
        )
      : 0
    let numFmtId = 0
    if (style.numFmt === '0%') numFmtId = 9
    else if (style.numFmt) numFmtId = 164 + this.pick(this.numFmts, style.numFmt)

    const align =
      style.h || style.v || style.wrap
        ? `<alignment${style.h ? ` horizontal="${style.h}"` : ''}${style.v ? ` vertical="${style.v}"` : ''}${
            style.wrap ? ' wrapText="1"' : ''
          }/>`
        : ''
    const xf = `<xf numFmtId="${numFmtId}" fontId="${font}" fillId="${fill}" borderId="${
      style.border ? 1 : 0
    }" xfId="0" applyFont="1"${fill ? ' applyFill="1"' : ''}${style.border ? ' applyBorder="1"' : ''}${
      numFmtId ? ' applyNumberFormat="1"' : ''
    }${align ? ' applyAlignment="1"' : ''}>${align}</xf>`
    this.xfs.push(xf)
    const index = this.xfs.length - 1
    this.xfIndex.set(key, index)
    return index
  }

  dxf(fill: string, bold?: boolean): number {
    return this.pick(
      this.dxfs,
      `<dxf>${bold ? '<font><b/></font>' : ''}<fill><patternFill patternType="solid"><fgColor rgb="FF${fill}"/><bgColor rgb="FF${fill}"/></patternFill></fill></dxf>`,
    )
  }

  xml(): string {
    const numFmts = this.numFmts.length
      ? `<numFmts count="${this.numFmts.length}">${this.numFmts
          .map((code, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(code)}"/>`)
          .join('')}</numFmts>`
      : ''
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      numFmts +
      `<fonts count="${this.fonts.length}">${this.fonts.join('')}</fonts>` +
      `<fills count="${this.fills.length}">${this.fills.join('')}</fills>` +
      `<borders count="${this.borders.length}">${this.borders.join('')}</borders>` +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs>` +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      `<dxfs count="${this.dxfs.length}">${this.dxfs.join('')}</dxfs>` +
      '</styleSheet>'
    )
  }
}

function sheetXml(sheet: Sheet, styles: StyleBook, first: boolean): string {
  const rowNumbers = Object.keys(sheet.cells)
    .map(Number)
    .sort((a, b) => a - b)
  let maxCol = 1
  let rows = ''
  for (const r of rowNumbers) {
    const row = sheet.cells[r]
    const colNumbers = Object.keys(row)
      .map(Number)
      .sort((a, b) => a - b)
    let cells = ''
    for (const c of colNumbers) {
      const cell = row[c]
      if (c > maxCol) maxCol = c
      const s = cell.s ? ` s="${styles.id(cell.s)}"` : ''
      const at = ref(c, r)
      if (cell.f !== undefined) cells += `<c r="${at}"${s}><f>${esc(cell.f)}</f></c>`
      else if (typeof cell.v === 'number') cells += `<c r="${at}"${s}><v>${cell.v}</v></c>`
      else if (cell.v !== undefined && cell.v !== '')
        cells += `<c r="${at}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(cell.v)}</t></is></c>`
      else cells += `<c r="${at}"${s}/>`
    }
    const height = sheet.heights?.[r]
    rows += `<row r="${r}"${height ? ` ht="${height}" customHeight="1"` : ''}>${cells}</row>`
  }
  const lastRow = rowNumbers.length ? rowNumbers[rowNumbers.length - 1] : 1

  let pane = ''
  if (sheet.freeze) {
    const match = /^([A-Z]+)(\d+)$/.exec(sheet.freeze)
    if (match) {
      let x = 0
      for (const ch of match[1]) x = x * 26 + (ch.charCodeAt(0) - 64)
      const xSplit = x - 1
      const ySplit = Number(match[2]) - 1
      const active = xSplit && ySplit ? 'bottomRight' : ySplit ? 'bottomLeft' : 'topRight'
      pane = `<pane${xSplit ? ` xSplit="${xSplit}"` : ''}${ySplit ? ` ySplit="${ySplit}"` : ''} topLeftCell="${
        sheet.freeze
      }" activePane="${active}" state="frozen"/>`
    }
  }

  const widths = sheet.widths || {}
  const cols = Object.keys(widths)
    .map(Number)
    .sort((a, b) => a - b)
    .map((c) => `<col min="${c}" max="${c}" width="${widths[c]}" customWidth="1"/>`)
    .join('')

  const merges = sheet.merges?.length
    ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`
    : ''

  let priority = 1
  const rules = (sheet.rules || [])
    .map((rule) => {
      const dxf = styles.dxf(rule.fill, rule.bold)
      const p = priority++
      if (rule.kind === 'formula')
        return `<conditionalFormatting sqref="${rule.range}"><cfRule type="expression" dxfId="${dxf}" priority="${p}"><formula>${esc(
          rule.value,
        )}</formula></cfRule></conditionalFormatting>`
      const operator = rule.kind === 'equal' ? 'equal' : rule.kind === 'gte' ? 'greaterThanOrEqual' : 'lessThan'
      return `<conditionalFormatting sqref="${rule.range}"><cfRule type="cellIs" dxfId="${dxf}" priority="${p}" operator="${operator}"><formula>${esc(
        rule.value,
      )}</formula></cfRule></conditionalFormatting>`
    })
    .join('')

  const dropdowns = sheet.dropdowns?.length
    ? `<dataValidations count="${sheet.dropdowns.length}">${sheet.dropdowns
        .map(
          (d) =>
            `<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${d.range}"><formula1>${esc(
              '"' + d.options.join(',') + '"',
            )}</formula1></dataValidation>`,
        )
        .join('')}</dataValidations>`
    : ''

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<dimension ref="A1:${ref(maxCol, lastRow)}"/>` +
    `<sheetViews><sheetView${sheet.gridlines === false ? ' showGridLines="0"' : ''}${
      first ? ' tabSelected="1"' : ''
    } workbookViewId="0">${pane}</sheetView></sheetViews>` +
    '<sheetFormatPr defaultRowHeight="15.75"/>' +
    (cols ? `<cols>${cols}</cols>` : '') +
    `<sheetData>${rows}</sheetData>` +
    merges +
    rules +
    dropdowns +
    '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>' +
    '</worksheet>'
  )
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export async function writeXlsx(workbook: Workbook): Promise<Uint8Array> {
  const styles = new StyleBook()
  const sheets = workbook.sheets.map((sheet, i) => sheetXml(sheet, styles, i === 0))
  const NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const PKG = 'http://schemas.openxmlformats.org/package/2006'

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<Types xmlns="${PKG}/content-types">` +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    sheets
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join('') +
    '</Types>'

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${NS}">` +
    '<bookViews><workbookView/></bookViews>' +
    `<sheets>${workbook.sheets
      .map((sheet, i) => `<sheet name="${esc(sheet.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets>` +
    '<calcPr fullCalcOnLoad="1"/>' +
    '</workbook>'

  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<Relationships xmlns="${PKG}/relationships">` +
    sheets
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join('') +
    `<Relationship Id="rId${sheets.length + 1}" Type="${NS}/styles" Target="styles.xml"/>` +
    '</Relationships>'

  return zip([
    { path: '[Content_Types].xml', text: contentTypes },
    { path: '_rels/.rels', text: rootRels },
    { path: 'xl/workbook.xml', text: workbookXml },
    { path: 'xl/_rels/workbook.xml.rels', text: workbookRels },
    /* styles last in the build (cells register their styles as the sheets
       are written) but its position in the archive does not matter */
    { path: 'xl/styles.xml', text: styles.xml() },
    ...sheets.map((text, i) => ({ path: `xl/worksheets/sheet${i + 1}.xml`, text })),
  ])
}

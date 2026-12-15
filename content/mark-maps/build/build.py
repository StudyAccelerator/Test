#!/usr/bin/env python3
"""Mark Maps builder.

Reads the raw tallies (one CSV per paper) for one subject and board, validates
them, and writes the audit spreadsheet (.xlsx) and the student PDF.

    python3 content/mark-maps/build/build.py aqa-biology-7402

Raw tallies live in content/mark-maps/data/<key>/, the subject definition in
content/mark-maps/build/subjects/<key>.json, output in content/mark-maps/output/<key>/.
The exam papers themselves are never stored in the repo.
"""
import csv
import html
import json
import re
import subprocess
import sys
from collections import defaultdict, OrderedDict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
COLS = ["series", "paper", "question", "part", "part_marks", "alloc_marks", "mark_type",
        "topic_code", "subtopic_code", "context_code", "ao", "skill_note", "basis",
        "flag", "flag_level", "flag_reason"]
# Homes that are not specification sections (skill rows, essays). Filled from the
# subject config by configure(): code -> name, and code -> full settings.
SPECIAL = OrderedDict()
SPECIAL_CFG = {}
TOPIC_MOD = {}


def configure(cfg):
    SPECIAL.clear(); SPECIAL_CFG.clear(); TOPIC_MOD.clear()
    for sp in cfg.get("special", []):
        SPECIAL[sp["code"]] = sp["name"]
        SPECIAL_CFG[sp["code"]] = sp
    for t in cfg["topics"]:
        TOPIC_MOD[t["code"]] = t.get("module", t["code"][:3])


def mod_of(code):
    return TOPIC_MOD[code]


def in_cover(code, covers):
    """A paper type's covers list may name whole modules or single sections."""
    return mod_of(code) in covers or code in covers


def pnum(x):
    return int(x) if str(x).isdigit() else x


def plabel(cfg, paper):
    return cfg["paper_types"][paper].get("label", f"Paper {paper}")
NUM_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
             "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
             "seventeen", "eighteen", "nineteen", "twenty"]


def word(n):
    return NUM_WORDS[n] if 0 <= n < len(NUM_WORDS) else str(n)


def esc(s):
    return html.escape(str(s), quote=True)


# ---------------------------------------------------------------- load + validate

def load(cfg):
    topics = OrderedDict()
    subs = {}
    for t in cfg["topics"]:
        topics[t["code"]] = t
        for s in t.get("subs", []):
            subs[s["code"]] = dict(s, parent=t["code"])
    rows, errors, warnings, missing = [], [], [], []
    topic_types = cfg.get("topic_mark_types", ["Knowledge", "Data"])
    data_dir = ROOT / "data" / cfg.get("data_key", cfg["key"])
    for p in cfg["papers"]:
        f = data_dir / p["file"]
        if not f.exists():
            missing.append(p)
            continue
        total = cfg["paper_types"][p["paper"]]["total"]
        covers = cfg["paper_types"][p["paper"]]["covers"]
        with open(f, newline="", encoding="utf-8") as fh:
            rd = csv.DictReader(fh)
            if rd.fieldnames != COLS:
                errors.append(f"{p['file']}: header is {rd.fieldnames}")
                continue
            prows = []
            for i, r in enumerate(rd, start=2):
                r = {k: (v or "").strip() for k, v in r.items()}
                where = f"{p['file']} line {i} ({r['part']})"
                try:
                    r["part_marks"] = int(r["part_marks"])
                    r["alloc_marks"] = int(r["alloc_marks"])
                except ValueError:
                    errors.append(f"{where}: marks are not whole numbers")
                    continue
                r["series"], r["paper"], r["year"] = p["series"], p["paper"], p["year"]
                r["paper_id"] = f"{p['year']} P{p['paper']}"
                tc, sc, cc, mt = r["topic_code"], r["subtopic_code"], r["context_code"], r["mark_type"]
                if tc in SPECIAL:
                    if mt != SPECIAL_CFG[tc]["type"]:
                        errors.append(f"{where}: {tc} must have mark_type {SPECIAL_CFG[tc]['type']}, has {mt}")
                    if SPECIAL_CFG[tc].get("context") and not cc:
                        errors.append(f"{where}: {tc} row needs a context_code")
                    if cc and cc != "none" and cc not in topics and cc not in subs:
                        errors.append(f"{where}: unknown context_code {cc}")
                elif tc in topics:
                    if mt not in topic_types:
                        errors.append(f"{where}: section {tc} must be one of {topic_types}, has {mt}")
                    if sc and (sc not in subs or subs[sc]["parent"] != tc):
                        errors.append(f"{where}: sub-section {sc} does not belong to {tc}")
                    if not in_cover(tc, covers):
                        warnings.append(f"{where}: {tc} is outside the sections Paper {p['paper']} covers")
                        if not r["flag"]:
                            r["flag"] = "Y"
                            r["flag_level"] = "Home"
                            r["flag_reason"] = (r["flag_reason"] + " " if r["flag_reason"] else "") + \
                                f"Auto-flag: section {tc} is outside the sections this paper is set on"
                else:
                    errors.append(f"{where}: unknown topic_code {tc}")
                r["flag"] = "Y" if r["flag"].upper().startswith("Y") else ""
                if r["flag"]:
                    r["flag_level"] = r["flag_level"].capitalize() or "Home"
                    if r["flag_level"] not in ("Home", "Detail"):
                        errors.append(f"{where}: flag_level must be Home or Detail, has {r['flag_level']}")
                    if not r["flag_reason"]:
                        errors.append(f"{where}: flagged row has no flag_reason")
                else:
                    r["flag_level"] = ""
                prows.append(r)
            by_part = defaultdict(list)
            for r in prows:
                by_part[r["part"]].append(r)
            for part, rs in by_part.items():
                pm = {r["part_marks"] for r in rs}
                if len(pm) != 1:
                    errors.append(f"{p['file']} {part}: rows disagree on part_marks {pm}")
                if sum(r["alloc_marks"] for r in rs) != rs[0]["part_marks"]:
                    errors.append(f"{p['file']} {part}: rows add to {sum(r['alloc_marks'] for r in rs)}, part is {rs[0]['part_marks']}")
            got = sum(r["alloc_marks"] for r in prows)
            if got != total:
                errors.append(f"{p['file']}: marks add to {got}, paper total is {total}")
            rows.extend(prows)
    return topics, subs, rows, errors, warnings, missing


# ---------------------------------------------------------------- aggregate

def aggregate(cfg, topics, subs, rows):
    papers = [p for p in cfg["papers"] if any(r["paper_id"] == f"{p['year']} P{p['paper']}" for r in rows)]
    for p in papers:
        p["id"] = f"{p['year']} P{p['paper']}"
        p["total"] = cfg["paper_types"][p["paper"]]["total"]
    years = sorted({p["year"] for p in papers})
    homes = list(topics.keys()) + list(SPECIAL.keys())

    def name(code):
        return SPECIAL.get(code) or topics[code]["name"]

    by_paper = {p["id"]: defaultdict(int) for p in papers}
    sub_paper = {p["id"]: defaultdict(int) for p in papers}
    data_paper = defaultdict(int)
    for r in rows:
        by_paper[r["paper_id"]][r["topic_code"]] += r["alloc_marks"]
        if r["subtopic_code"]:
            sub_paper[r["paper_id"]][r["subtopic_code"]] += r["alloc_marks"]
        if r["mark_type"] == "Data":
            data_paper[r["paper_id"]] += r["alloc_marks"]
    grand = sum(r["alloc_marks"] for r in rows)

    def can_appear(h, p):
        """Could this home carry marks on this paper?"""
        if h in SPECIAL:
            if SPECIAL_CFG[h].get("where_present"):
                return any(by_paper[q["id"]][h] > 0 for q in papers if q["paper"] == p["paper"])
            return True
        return in_cover(h, cfg["paper_types"][p["paper"]]["covers"])

    # the mark scheme's own assessment-objective split, counted once per part
    type_paper = {p["id"]: defaultdict(int) for p in papers}
    emph_types = set((cfg.get("emphasis") or {}).get("types", []))
    emph_paper = {p["id"]: defaultdict(int) for p in papers}
    for r in rows:
        if r["mark_type"] in emph_types and r["paper_id"] in emph_paper:
            emph_paper[r["paper_id"]][r["topic_code"]] += r["alloc_marks"]
    for r in rows:
        type_paper[r["paper_id"]][r["mark_type"]] += r["alloc_marks"]
    ao_paper = {p["id"]: defaultdict(int) for p in papers}
    seen = set()
    for r in rows:
        k = (r["paper_id"], r["part"])
        if k in seen:
            continue
        seen.add(k)
        for m in re.finditer(r"(\d+)\s*x\s*AO(\d)", r["ao"]):
            ao_paper[r["paper_id"]]["AO" + m.group(2)] += int(m.group(1))
    summary = []
    for h in homes:
        tot = sum(by_paper[p["id"]][h] for p in papers)
        possible = [p for p in papers if can_appear(h, p)]
        appeared = [p for p in papers if by_paper[p["id"]][h] > 0]
        yrs = {y: sum(by_paper[p["id"]][h] for p in papers if p["year"] == y) for y in years}
        subtot = {}
        if h in topics:
            for s in topics[h].get("subs", []):
                subtot[s["code"]] = sum(sub_paper[p["id"]][s["code"]] for p in papers)
        summary.append(dict(code=h, name=name(h), total=tot, pct=(100.0 * tot / grand if grand else 0),
                            appeared=len(appeared), possible=len(possible),
                            years_appeared=sum(1 for y in years if yrs[y] > 0), by_year=yrs, subs=subtot,
                            data=sum(r["alloc_marks"] for r in rows if r["topic_code"] == h and r["mark_type"] == "Data")))
    return dict(papers=papers, years=years, homes=homes, by_paper=by_paper, sub_paper=sub_paper,
                data_paper=data_paper, ao_paper=ao_paper, type_paper=type_paper, emph_paper=emph_paper, can_appear=can_appear, grand=grand, summary=summary, name=name)


DEFAULT_TEXTS = {
    "xlsx_homes": "Every mark on every paper listed in the Papers tab, given one home from the Topic list tab.",
    "xlsx_mark_type": "Mark type: the kind of mark it is. See the codebook for the definitions.",
    "xlsx_mark_type_note": "Mark type never changes a mark's home, so the maps do not depend on it.",
    "strip": "These marks have no single topic.",
    "skill_tile_label": "Skill marks",
    "skill_tile_note": "No topic revision earns these on its own.",
    "ao_tile": "The mark scheme's own split by assessment objective.",
    "skill_step": "They are not topics, so no amount of content revision covers them. Rate them Red, Amber or Green like anything else and practise them with real questions.",
    "papers_note": "Papers: how many papers it carried marks on, out of the papers it could appear on. Gold bars are skill rows, not topics.",
    "modules_lede": "The same {grand} marks grouped by the {n} sections of the specification.",
    "ao_note": "The mark schemes' own split of the {grand} marks: {AO1} at AO1 ({p1}), {AO2} at AO2 ({p2}) and {AO3} at AO3 ({p3}).",
}


def texts(cfg):
    t = dict(DEFAULT_TEXTS)
    t.update(cfg.get("texts", {}))
    return t


# ---------------------------------------------------------------- xlsx

def write_xlsx(cfg, topics, subs, rows, agg, missing, out):
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
    from openpyxl.utils import get_column_letter
    from openpyxl.worksheet.table import Table, TableStyleInfo

    NAVY, CREAM, GOLD, LAV = "2E2557", "FBF8F3", "C9A96E", "E4E1EC"
    head_font = Font(name="Calibri", bold=True, color="FFFFFF", size=11)
    head_fill = PatternFill("solid", fgColor=NAVY)
    thin = Side(style="thin", color="D9D5E3")

    def style_header(ws, ncols, row=1):
        for c in range(1, ncols + 1):
            cell = ws.cell(row=row, column=c)
            cell.font, cell.fill = head_font, head_fill
            cell.alignment = Alignment(vertical="center", wrap_text=True)
        ws.row_dimensions[row].height = 32

    def widths(ws, ws_widths):
        for i, w in enumerate(ws_widths, start=1):
            ws.column_dimensions[get_column_letter(i)].width = w

    wb = Workbook()
    T = texts(cfg)

    # --- Read me
    ws = wb.active
    ws.title = "Read me"
    lines = [
        (f"Mark Maps: {cfg['spec_label']}", "title"),
        ("A record of past papers, not a prediction.", "gold"),
        ("", None),
        ("What this file is", "h"),
        (T["xlsx_homes"], None),
        ("The Raw tally tab has one row per question part (more than one row when a part's marks are split between homes).", None),
        ("The Summary and By paper tabs are formulas that read the Raw tally tab. Change a home in Raw tally and they update.", None),
        ("", None),
        ("How to correct a row", "h"),
        ("1. Go to Raw tally and find the row (filter by Series, Paper and Part).", None),
        ("2. Change the Home code (column K) to another code from the Topic list tab.", None),
        ("3. To split a part differently, change the Marks (column I) on its rows. The rows of one part must still add up to its Part marks (column H).", None),
        ("4. Check the By paper tab: the Check row under each paper should still say OK.", None),
        ("5. Send the file back and the PDF will be rebuilt from it.", None),
        ("", None),
        ("Columns worth knowing", "h"),
        (T["xlsx_mark_type"], None),
        (T["xlsx_mark_type_note"], None),
        ("Context: for skill rows, the section the question was set in.", None),
        ("AO: the assessment objectives the mark scheme gives for the whole part.", None),
        ("What it tests: a short label in our own words. No question or mark-scheme wording is reproduced anywhere in this file.", None),
        ("Flag: Y where the classification was a judgement call. The Flags tab lists them all with the reason and the alternative.", None),
        ("Flag level: Home means the other option was a different home, so the mark would move on the map if you disagree. Check these first.", None),
        ("Flag level: Detail means the home is the same either way (only the mark type, the sub-section or a note was in doubt). The maps do not change.", None),
        ("", None),
        ("The rules used are written out on the method page of the PDF and in full in the codebook.", None),
    ]
    for i, (text, kind) in enumerate(lines, start=1):
        c = ws.cell(row=i, column=1, value=text)
        c.alignment = Alignment(wrap_text=True, vertical="top")
        if kind == "title":
            c.font = Font(bold=True, size=18, color=NAVY)
        elif kind == "gold":
            c.font = Font(italic=True, size=12, color="8A6D2F")
        elif kind == "h":
            c.font = Font(bold=True, size=12, color=NAVY)
    ws.column_dimensions["A"].width = 120
    ws.sheet_view.showGridLines = False

    # --- Topic list
    wt = wb.create_sheet("Topic list")
    wt.append(["Code", "Short name", "Specification wording", "Level", "Module"])
    for code, t in topics.items():
        wt.append([code, t["name"], t["spec"], "Section", f"{mod_of(code)} {cfg['modules'][mod_of(code)]}"])
        for s in t.get("subs", []):
            wt.append([s["code"], s["name"], s["spec"], "Sub-section", f"{mod_of(code)} {cfg['modules'][mod_of(code)]}"])
    for code, nm in SPECIAL.items():
        wt.append([code, nm, nm, "Skill row" if SPECIAL_CFG[code].get("skill") else SPECIAL_CFG[code]["type"], ""])
    style_header(wt, 5)
    widths(wt, [10, 40, 70, 13, 60])
    wt.freeze_panes = "A2"
    n_topic_rows = wt.max_row

    # --- Raw tally
    wr = wb.create_sheet("Raw tally")
    hdr = ["Row", "Board", "Subject", "Series", "Paper", "Question", "Part", "Part marks", "Marks",
           "Mark type", "Home (code)", "Home (name)", "Sub-section", "Context (maths, practical)",
           "AO (whole part)", "Skill note", "What it tests", "Flag", "Flag level", "Flag reason"]
    wr.append(hdr)
    for i, r in enumerate(rows, start=1):
        x = i + 1
        wr.append([i, cfg["board"], cfg["subject"], r["series"], pnum(r["paper"]), r["question"], r["part"],
                   r["part_marks"], r["alloc_marks"], r["mark_type"], r["topic_code"],
                   f"=IFERROR(VLOOKUP(K{x},'Topic list'!$A$2:$B${n_topic_rows},2,FALSE),\"CHECK CODE\")",
                   r["subtopic_code"], r["context_code"], r["ao"], r["skill_note"], r["basis"],
                   r["flag"], r["flag_level"], r["flag_reason"]])
        for col in (6, 7, 11, 13, 14):
            wr.cell(row=x, column=col).number_format = "@"
        if r["flag"]:
            tint = "F7E3B5" if r["flag_level"] == "Home" else "FBF4E4"
            for col in range(1, len(hdr) + 1):
                wr.cell(row=x, column=col).fill = PatternFill("solid", fgColor=tint)
    style_header(wr, len(hdr))
    widths(wr, [6, 7, 9, 11, 7, 9, 8, 8, 7, 11, 9, 34, 11, 12, 16, 30, 44, 6, 9, 90])
    wr.freeze_panes = "H2"
    n = len(rows) + 1
    wr.auto_filter.ref = f"A1:{get_column_letter(len(hdr))}{n}"
    R = lambda col: f"'Raw tally'!${col}$2:${col}${n}"

    # --- By paper
    wp = wb.create_sheet("By paper")
    papers = agg["papers"]
    wp.append(["Code", "Home"] + [f"{p['series']} P{p['paper']}" for p in papers] + ["All papers"])
    homes = agg["homes"]
    for j, h in enumerate(homes, start=2):
        row = [h, agg["name"](h)]
        for p in papers:
            row.append(f"=SUMIFS({R('I')},{R('K')},$A{j},{R('D')},\"{p['series']}\",{R('E')},{json.dumps(pnum(p['paper']))})")
        last = get_column_letter(2 + len(papers))
        row.append(f"=SUM(C{j}:{last}{j})")
        wp.append(row)
        wp.cell(row=j, column=1).number_format = "@"
    tr = len(homes) + 2
    wp.cell(row=tr, column=2, value="Total").font = Font(bold=True)
    wp.cell(row=tr + 1, column=2, value="Paper total (should match)").font = Font(bold=True)
    wp.cell(row=tr + 2, column=2, value="Check").font = Font(bold=True)
    for k, p in enumerate(papers):
        col = get_column_letter(3 + k)
        wp.cell(row=tr, column=3 + k, value=f"=SUM({col}2:{col}{tr - 1})").font = Font(bold=True)
        wp.cell(row=tr + 1, column=3 + k, value=p["total"])
        wp.cell(row=tr + 2, column=3 + k, value=f"=IF({col}{tr}={col}{tr + 1},\"OK\",\"MISMATCH\")")
    allc = get_column_letter(3 + len(papers))
    wp.cell(row=tr, column=3 + len(papers), value=f"=SUM({allc}2:{allc}{tr - 1})").font = Font(bold=True)
    style_header(wp, 3 + len(papers))
    widths(wp, [9, 40] + [11] * len(papers) + [11])
    wp.freeze_panes = "C2"

    # --- Summary
    wsu = wb.create_sheet("Summary")
    years = agg["years"]
    tcol = cfg.get("xlsx_type_col", {"type": "Data", "label": "Data marks within it (rough guide)"})
    hdr = ["Rank (at build)", "Code", "Home", "Total marks", "% of all marks", "Papers appeared in",
           "Papers it could appear in"] + [f"{y} marks" for y in years] + ["Years appeared"] + ([tcol["label"]] if tcol else [])
    wsu.append(hdr)
    ranked = sorted(agg["summary"], key=lambda s: (-s["total"], s["code"]))
    npap = len(papers)
    bp_last = get_column_letter(2 + npap)
    for i, s in enumerate(ranked, start=1):
        x = i + 1
        bp_row = homes.index(s["code"]) + 2
        row = [i, s["code"], s["name"],
               f"=SUMIFS({R('I')},{R('K')},$B{x})",
               f"=IF(SUM({R('I')})=0,0,D{x}/SUM({R('I')}))",
               f"=COUNTIF('By paper'!C{bp_row}:{bp_last}{bp_row},\">0\")",
               s["possible"]]
        ycols = []
        for y in years:
            series = [p["series"] for p in papers if p["year"] == y][0]
            row.append(f"=SUMIFS({R('I')},{R('K')},$B{x},{R('D')},\"{series}\")")
        y0 = 8
        yl = get_column_letter(y0 + len(years) - 1)
        row.append(f"=COUNTIF({get_column_letter(y0)}{x}:{yl}{x},\">0\")")
        if tcol:
            tts = tcol["type"] if isinstance(tcol["type"], list) else [tcol["type"]]
            row.append("=" + "+".join(f"SUMIFS({R('I')},{R('K')},$B{x},{R('J')},\"{t}\")" for t in tts))
        wsu.append(row)
        wsu.cell(row=x, column=2).number_format = "@"
        wsu.cell(row=x, column=5).number_format = "0.0%"
    style_header(wsu, len(hdr))
    widths(wsu, [9, 9, 40, 9, 9, 11, 11] + [9] * len(years) + [10] + ([11] if tcol else []))
    wsu.freeze_panes = "D2"
    note_row = len(ranked) + 3
    wsu.cell(row=note_row, column=3, value="Ranked by total marks when the file was built. If you edit Raw tally, re-sort on Total marks. A record of past papers, not a prediction.").font = Font(italic=True, color="6B6685")

    # --- Sub-sections (one level down)
    sub_defs = [(sd, t) for t in topics.values() for sd in t.get("subs", [])]
    if sub_defs:
        wss = wb.create_sheet("Sub-sections")
        hdr2 = ["Rank (at build)", "Code", "Name", "Section", "Total marks", "% of all marks"] + [f"{y} marks" for y in years]
        wss.append(hdr2)
        tot_of = lambda sc: sum(agg["sub_paper"][p["id"]][sc] for p in papers)
        for i, (sd, t) in enumerate(sorted(sub_defs, key=lambda z: -tot_of(z[0]["code"])), start=1):
            x = i + 1
            row = [i, sd["code"], sd["name"], f'{t["code"]} {t["name"]}',
                   f"=SUMIFS({R('I')},{R('M')},$B{x})", f"=IF(SUM({R('I')})=0,0,E{x}/SUM({R('I')}))"]
            for y in years:
                series = [p["series"] for p in papers if p["year"] == y][0]
                row.append(f"=SUMIFS({R('I')},{R('M')},$B{x},{R('D')},\"{series}\")")
            wss.append(row)
            wss.cell(row=x, column=2).number_format = "@"
            wss.cell(row=x, column=6).number_format = "0.0%"
        style_header(wss, len(hdr2))
        widths(wss, [9, 10, 44, 40, 9, 9] + [9] * len(years))
        wss.freeze_panes = "C2"
        wss.cell(row=len(sub_defs) + 3, column=3, value="Marks whose row names a sub-section. A section's own total can be higher, because some rows are recorded at section level only.").font = Font(italic=True, color="6B6685")

    # --- Flags
    wf = wb.create_sheet("Flags")
    wf.append(["Level", "Raw row", "Series", "Paper", "Part", "Marks", "Home (code)", "Home (name)", "Mark type", "What it tests", "Why it was flagged, and the alternative"])
    flagged = [(i, r) for i, r in enumerate(rows, start=1) if r["flag"]]
    flagged.sort(key=lambda x: (0 if x[1]["flag_level"] == "Home" else 1, x[0]))
    for i, r in flagged:
        wf.append([r["flag_level"], i, r["series"], pnum(r["paper"]), r["part"], r["alloc_marks"], r["topic_code"],
                   agg["name"](r["topic_code"]), r["mark_type"], r["basis"], r["flag_reason"]])
        x = wf.max_row
        wf.cell(row=x, column=5).number_format = "@"
        wf.cell(row=x, column=7).number_format = "@"
        if r["flag_level"] == "Home":
            wf.cell(row=x, column=1).font = Font(bold=True, color=NAVY)
            wf.cell(row=x, column=1).fill = PatternFill("solid", fgColor="F7E3B5")
    style_header(wf, 11)
    widths(wf, [8, 8, 11, 7, 8, 7, 9, 34, 11, 44, 100])
    wf.freeze_panes = "A2"
    wf.auto_filter.ref = f"A1:K{wf.max_row}"
    for row in wf.iter_rows(min_row=2):
        for c in row:
            c.alignment = Alignment(vertical="top")
        row[9].alignment = Alignment(wrap_text=True, vertical="top")
        row[10].alignment = Alignment(wrap_text=True, vertical="top")

    # --- Papers
    wpp = wb.create_sheet("Papers")
    wpp.append(["Series", "Paper", "Maximum mark", "Status", "Question paper file", "Mark scheme file", "Note"])
    for p in cfg["papers"]:
        status = "Not accessed" if p in missing else "Tallied"
        wpp.append([p["series"], pnum(p["paper"]), cfg["paper_types"][p["paper"]]["total"], status, p.get("qp", ""), p.get("ms", ""), p.get("note", "")])
    for b in cfg.get("blocked", []):
        wpp.append([b["series"], b.get("paper", ""), "", "NOT ACCESSED", "", "", b["reason"]])
    wpp.append([])
    wpp.append([cfg["source_note"]])
    style_header(wpp, 7)
    widths(wpp, [14, 7, 10, 14, 30, 28, 70])

    wb.move_sheet("Topic list", offset=4)
    out.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out)


def recalc_xlsx(path):
    """Round-trip through LibreOffice so formula results are cached in the file
    (Quick Look and phone previews show numbers, not blanks)."""
    tmp = path.parent / "_recalc"
    tmp.mkdir(exist_ok=True)
    try:
        subprocess.run(["soffice", "--headless", "--calc", "--convert-to", "xlsx:Calc MS Excel 2007 XML",
                        "--outdir", str(tmp), str(path)], check=True, capture_output=True, timeout=180)
        produced = tmp / path.name
        if produced.exists() and produced.stat().st_size > 0:
            produced.replace(path)
            return True
    except Exception as e:  # noqa
        print("  (LibreOffice recalculation skipped:", e, ")")
    finally:
        for f in tmp.glob("*"):
            f.unlink()
        tmp.rmdir()
    return False


# ---------------------------------------------------------------- html / pdf

CSS = """
@font-face{font-family:Lora;font-weight:400;font-style:normal;src:url(FONTS/lora-latin-400-normal.woff2) format('woff2')}
@font-face{font-family:Lora;font-weight:600;font-style:normal;src:url(FONTS/lora-latin-600-normal.woff2) format('woff2')}
@font-face{font-family:Lora;font-weight:700;font-style:normal;src:url(FONTS/lora-latin-700-normal.woff2) format('woff2')}
@font-face{font-family:Lora;font-weight:400;font-style:italic;src:url(FONTS/lora-latin-400-italic.woff2) format('woff2')}
@font-face{font-family:Lora;font-weight:500;font-style:italic;src:url(FONTS/lora-latin-500-italic.woff2) format('woff2')}
@font-face{font-family:Lora;font-weight:600;font-style:italic;src:url(FONTS/lora-latin-600-italic.woff2) format('woff2')}
@font-face{font-family:'Open Sans';font-weight:400;font-style:normal;src:url(FONTS/open-sans-latin-400-normal.woff2) format('woff2')}
@font-face{font-family:'Open Sans';font-weight:600;font-style:normal;src:url(FONTS/open-sans-latin-600-normal.woff2) format('woff2')}
@font-face{font-family:'Open Sans';font-weight:700;font-style:normal;src:url(FONTS/open-sans-latin-700-normal.woff2) format('woff2')}
@font-face{font-family:'Open Sans';font-weight:400;font-style:italic;src:url(FONTS/open-sans-latin-400-italic.woff2) format('woff2')}
:root{--navy:#2E2557;--navy2:#3A3160;--cream:#FBF8F3;--gold:#C9A96E;--golddark:#9A7B3F;--lav:#C9C5D6;--lav2:#E6E3EE;--muted:#6B6685;--em:#3E8E87;--line:#E3DDCF}
@page{size:A4;margin:0}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{font-family:'Open Sans',sans-serif;color:var(--navy);-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{width:210mm;height:297mm;position:relative;overflow:hidden;background:var(--cream);padding:17mm 16mm 18mm;page-break-after:always;break-after:page}
.page.dark{background:var(--navy);color:#fff}
.eyebrow{font-size:7.4pt;font-weight:700;letter-spacing:.2em;text-transform:uppercase;display:flex;align-items:center;gap:3mm;color:var(--navy);white-space:nowrap}
.eyebrow:before{content:'';width:9mm;height:.5mm;background:var(--gold);display:inline-block}
.eyebrow .dot{color:var(--gold)}
.dark .eyebrow{color:#fff}
h1{font-family:Lora,serif;font-weight:700;font-size:23pt;line-height:1.15;margin:4mm 0 0;letter-spacing:-.005em}
h1 em{font-style:italic;font-weight:500;color:var(--gold)}
h2{font-family:Lora,serif;font-weight:700;font-size:13pt;margin:0 0 2mm}
h2 em{font-style:italic;font-weight:500;color:var(--golddark)}
p{font-size:9.6pt;line-height:1.5;margin:0 0 2.4mm}
.lede{font-size:10.4pt;color:var(--muted);margin-top:2.5mm;max-width:165mm}
.foot{position:absolute;left:16mm;right:16mm;bottom:9mm;display:flex;justify-content:space-between;align-items:center;font-size:6.6pt;letter-spacing:.2em;text-transform:uppercase;font-weight:600;color:var(--muted)}
.foot .mid{letter-spacing:.04em;text-transform:none;font-family:Lora,serif;font-style:italic;font-size:8.6pt;color:var(--golddark);font-weight:500}
.dark .foot{color:rgba(255,255,255,.7)}
/* cover */
.cover{display:flex;flex-direction:column;justify-content:center;padding:0 22mm}
.cover .brand{position:absolute;top:20mm;left:22mm;font-size:7.6pt;font-weight:700;letter-spacing:.24em;text-transform:uppercase}
.cover h1{font-size:50pt;line-height:1.02;margin:0}
.cover .sub{font-size:14pt;line-height:1.45;margin-top:9mm;max-width:140mm;color:rgba(255,255,255,.92)}
.cover .rule{width:14mm;height:.7mm;background:var(--gold);margin-top:12mm}
.cover .meta{margin-top:12mm;display:flex;gap:10mm}
.cover .meta div{font-size:7.2pt;letter-spacing:.2em;text-transform:uppercase;font-weight:700;color:var(--gold)}
.cover .meta b{display:block;font-family:Lora,serif;font-size:15pt;letter-spacing:0;text-transform:none;color:#fff;margin-top:1.6mm;font-weight:600}
.cover .promise{position:absolute;left:22mm;right:22mm;bottom:27mm;border:.35mm solid var(--gold);border-radius:2.5mm;padding:5mm 6mm;font-family:Lora,serif;font-size:12.5pt;line-height:1.4}
.cover .promise em{color:var(--gold);font-weight:500}
/* bars */
.bars{margin-top:6mm}
.bar-row{display:grid;grid-template-columns:12mm 73mm 1fr 19mm;align-items:center;column-gap:2mm;height:var(--rh,8.2mm)}
.bar-row .code{font-size:7.2pt;font-weight:600;color:var(--muted);letter-spacing:.02em}
.bar-row .name{font-size:9.6pt;line-height:1.15}
.bar-row .name small{display:block;font-size:6.9pt;font-weight:400;color:var(--muted);margin-top:.4mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bar-row.top .name{font-weight:700}
.bar-row .track{height:var(--bh,3.3mm);display:flex;align-items:center}
.bar-row .fill{height:100%;background:linear-gradient(to left,var(--em) var(--e,0%),var(--lav) var(--e,0%));border-radius:0 1.2mm 1.2mm 0;min-width:.8mm}
.bar-row.top .fill{background:linear-gradient(to left,var(--em) var(--e,0%),var(--navy) var(--e,0%))}
.bar-row.skill .fill{background:var(--gold)}
.bar-row .val{font-size:9.6pt;font-weight:700;text-align:right;white-space:nowrap}
.bar-row .val small{font-weight:400;color:var(--muted);font-size:7.6pt;margin-left:1.2mm}
.bar-row .tag{display:inline-block;font-size:5.6pt;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--golddark);border:.25mm solid var(--gold);border-radius:1mm;padding:.1mm 1.2mm;margin-left:1.5mm;vertical-align:.4mm}
.legend{display:flex;gap:6mm;margin-top:4mm;font-size:7.4pt;color:var(--muted);align-items:center}
.legend i{display:inline-block;width:6mm;height:2.2mm;border-radius:0 .8mm .8mm 0;margin-right:1.6mm;vertical-align:-.2mm}
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:7mm;position:absolute;left:16mm;right:16mm;bottom:31mm}
.tiles.n4{grid-template-columns:repeat(4,1fr);gap:5mm}
.tiles.n4 .tile b{font-size:18pt}
.tiles.n4 .tile p{font-size:7.4pt}
.tiles.n2{grid-template-columns:repeat(2,1fr)}
table.subrank td.nm{white-space:normal;max-width:64mm;line-height:1.15}
table.subrank .par{display:block;color:var(--muted);font-size:6.2pt;font-weight:400}
.tile{border-top:.4mm solid var(--gold);padding-top:3mm}
.tile b{font-family:Lora,serif;font-size:21pt;font-weight:700;display:block;line-height:1}
.tile span{display:block;font-size:6.6pt;font-weight:700;letter-spacing:.18em;text-transform:uppercase;margin-top:2mm}
.tile p{font-size:8pt;line-height:1.4;color:var(--muted);margin:1.4mm 0 0}
.zero{position:absolute;left:16mm;right:16mm;bottom:17mm;font-size:7.4pt;line-height:1.45;color:var(--muted)}
.zero b{color:var(--navy);font-weight:700}
.essay{margin-top:4mm;background:var(--navy);color:#fff;border-radius:2mm;padding:3.4mm 5mm;display:flex;align-items:center;gap:5mm}
.essay b{font-family:Lora,serif;font-size:18pt;font-weight:700;color:var(--gold);white-space:nowrap}
.essay span{font-size:8.6pt;line-height:1.4}
/* tables */
table{border-collapse:collapse;width:100%;margin-top:5mm}
th{font-size:6.3pt;font-weight:700;letter-spacing:.14em;text-transform:uppercase;text-align:left;color:var(--muted);padding:0 1.5mm 1.6mm;border-bottom:.4mm solid var(--gold);vertical-align:bottom}
td{font-size:8.5pt;padding:0 1.5mm;height:var(--th,5.25mm);border-bottom:.2mm solid var(--line);vertical-align:middle;white-space:nowrap}
td.num,th.num{text-align:right}
td.c,th.c{text-align:center}
td.code{font-size:7pt;color:var(--muted);font-weight:600}
td.rank{font-size:7pt;color:var(--muted);width:6mm}
td.nm{white-space:normal;line-height:1.1}
tr.top td.nm,tr.top td.tot{font-weight:700}
td .mini{display:inline-block;height:2.4mm;background:linear-gradient(to left,var(--em) var(--e,0%),var(--lav) var(--e,0%));border-radius:0 .8mm .8mm 0;vertical-align:middle}
tr.top td .mini{background:linear-gradient(to left,var(--em) var(--e,0%),var(--navy) var(--e,0%))}
tr.skill td .mini{background:var(--gold)}
tr.zero0 td{color:#A7A3B8}
td.cell{text-align:center;font-size:7.8pt;width:var(--cw,8.4mm);min-width:var(--cw,8.4mm);border-left:.5mm solid var(--cream);border-bottom:.5mm solid var(--cream);padding:0}
td.na{background:#F0EBE0}
.grid th.c{padding:0 1.2mm 1.4mm}
.grid td.c{padding:0 1.6mm}
.grid td.nm{white-space:nowrap;font-size:8.2pt}
.yr th{border-bottom:none;padding-bottom:.6mm;color:var(--navy)}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:9mm;margin-top:6mm}
.card{background:#fff;border:.25mm solid var(--line);border-radius:2.5mm;padding:5mm 5.5mm}
.card.navy{background:var(--navy);color:#fff;border:none}
.card.navy h2 em{color:var(--gold)}
.steps{counter-reset:s;margin-top:6mm}
.step{display:grid;grid-template-columns:11mm 1fr;gap:1mm 3mm;padding:3.6mm 0;border-bottom:.2mm solid var(--line)}
.step:before{counter-increment:s;content:counter(s,decimal-leading-zero);font-size:8pt;font-weight:700;letter-spacing:.12em;color:var(--golddark);padding-top:.7mm}
.step h3{font-family:Lora,serif;font-size:11.4pt;font-weight:700;margin:0 0 1mm}
.step p{margin:0;font-size:9.2pt;color:#3d3760}
.rules{columns:2;column-gap:9mm;margin-top:5mm}
.rule{break-inside:avoid;margin-bottom:4.2mm}
.rule h3{font-family:Lora,serif;font-size:10.6pt;font-weight:700;margin:0 0 .8mm}
.rule h3 span{color:var(--golddark);font-family:'Open Sans';font-size:7.4pt;letter-spacing:.14em;margin-right:2mm}
.rule p{font-size:8.7pt;line-height:1.46;margin:0;color:#3d3760}
.banner{margin-top:5mm;border:.35mm solid var(--gold);border-radius:2.5mm;padding:4mm 5.5mm;font-family:Lora,serif;font-size:11pt;line-height:1.4}
.banner em{color:var(--golddark);font-weight:500}
.small{font-size:7.6pt;color:var(--muted);line-height:1.45}
.kv{display:grid;grid-template-columns:1fr auto;font-size:8.6pt;row-gap:1.5mm;column-gap:4mm;margin-top:2mm}
.kv b{text-align:right}
"""


def shade(v, vmax):
    """Sequential single-hue ramp (navy tints) for the topic x paper grid."""
    if v <= 0:
        return "transparent", "#A7A3B8"
    t = min(1.0, v / float(vmax))
    t = 0.14 + 0.86 * (t ** 0.75)
    r = round(251 + (46 - 251) * t)
    g = round(248 + (37 - 248) * t)
    b = round(243 + (87 - 243) * t)
    return f"rgb({r},{g},{b})", ("#fff" if t > 0.5 else "#2E2557")


def build_html(cfg, topics, subs, rows, agg, missing, fl):
    papers, years, summary, grand = agg["papers"], agg["years"], agg["summary"], agg["grand"]
    nyear, npap = len(years), len(papers)
    span = f"{papers[0]['series']} to {papers[-1]['series']}" if nyear > 1 else papers[0]["series"]
    edition = cfg.get("edition", "")
    P = []
    T = texts(cfg)
    pageno = [0]
    record = "A record of past papers, not a prediction."

    def foot(dark=False):
        pageno[0] += 1
        return (f'<div class="foot"><span>A-Level Accelerators</span><span class="mid">{record}</span>'
                f'<span>Top 1% Academy &nbsp;·&nbsp; Mark Maps &nbsp;·&nbsp; {pageno[0]}</span></div>')

    def eyebrow(*parts):
        return '<div class="eyebrow">' + ' <span class="dot">·</span> '.join(esc(p) for p in parts) + '</div>'

    # ---- cover
    pageno[0] += 1
    P.append(f'''<section class="page dark cover">
<div class="brand">A-Level Accelerators &nbsp;·&nbsp; Top 1% Academy</div>
<h1>Mark <em>Maps</em></h1>
<div class="sub">{esc(cfg["spec_label"])}. Where every mark went, paper by paper, matched to the sections of your specification.</div>
<div class="rule"></div>
<div class="meta"><div>Papers<b>{esc(span)}</b></div><div>Marks mapped<b>{grand}</b></div><div>Edition<b>{esc(edition or "First")}</b></div></div>
<div class="promise">This is a <em>record</em> of past papers, <em>not a prediction</em>. It shows you where marks have been, so you know where to start.</div>
<div class="foot"><span>Dr Waleed Ahmad</span><span>alevelaccelerators.com</span></div>
</section>''')

    # ---- method
    blocked_note = ""
    if cfg.get("blocked"):
        blocked_note = " Not included: " + "; ".join(esc(b.get("short", b["series"])) for b in cfg["blocked"]) + f" ({esc(cfg.get('blocked_why', 'not yet on the public site of the board when this was made'))})."
    rules = [(t, b.replace("{board}", esc(cfg["board"]))) for t, b in cfg["method_rules"]]
    rules.insert(len(rules) - 1, ("Judgement calls are flagged", f"Where a mark could fairly sit in a different home, the row is flagged in the spreadsheet with the other option named: {fl['home_marks']} of {grand} marks ({100.0 * fl['home_marks'] / grand:.0f}%). A further {fl['detail_marks']} marks are flagged for detail only, where the home is not in doubt. Nothing was picked quietly."))
    rules_html = "".join(f'<div class="rule"><h3><span>{i:02d}</span>{esc(t)}</h3><p>{b}</p></div>' for i, (t, b) in enumerate(rules, start=1))
    P.append(f'''<section class="page">{eyebrow("Method", "Read this once")}
<h1>How these maps <em>were made</em></h1>
<p class="lede">{word(npap).capitalize()} papers, {grand} marks, {span}. Each mark was read against the mark scheme and given a home. These are the rules, so you can check any number yourself.{blocked_note}</p>
<div class="rules">{rules_html}</div>
<div class="banner">A map tells you where marks <em>have been</em>. It cannot tell you what will come up next summer, and a topic with few marks here is still on your specification. Use it to decide where to <em>start</em>, not what to skip.</div>
{foot()}</section>''')

    # subjects whose topic totals are fixed by the paper use the sections layout
    if cfg.get("layout") == "sections":
        import sections_layout
        P.extend(sections_layout.pages(cfg, topics, subs, rows, agg, T, foot, eyebrow, word))
        css = (CSS + sections_layout.CSS).replace("FONTS", "../../build/fonts")
        return f'<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Mark Maps: {esc(cfg["spec_label"])}</title><style>{css}</style></head><body>{"".join(P)}</body></html>'

    # the AO tile is shown only when every paper of the subject has a complete AO split
    ao_ok = all(sum(agg["ao_paper"][p["id"]].values()) == p["total"] for p in papers)

    # ---- per-paper maps
    def paper_page(p):
        pid = p["id"]
        marks = agg["by_paper"][pid]
        strips = [(h, m) for h, m in marks.items() if m > 0 and h in SPECIAL and SPECIAL_CFG[h].get("strip")]
        essay = sum(m for _, m in strips)
        items = [(h, m) for h, m in marks.items() if m > 0 and not (h in SPECIAL and SPECIAL_CFG[h].get("strip"))]
        order = {h: i for i, h in enumerate(agg["homes"])}
        items.sort(key=lambda x: (-x[1], order[x[0]]))
        vmax = max(m for _, m in items)
        top_codes = [h for h, _ in items[:5]]
        top_sum = sum(m for _, m in items[:5])
        avail = 184.0 - (17.0 if essay else 0.0)
        rh = max(6.3, min(13.5, avail / len(items)))
        bh = max(3.0, min(4.6, rh * 0.42))
        out = []
        for h, m in items:
            cls = "bar-row" + (" top" if h in top_codes else "") + (" skill" if h in SPECIAL else "")
            tagword = "skill" if (h in SPECIAL and SPECIAL_CFG[h].get("skill")) else (SPECIAL_CFG[h].get("tag", "") if h in SPECIAL else "")
            sub = ""
            if rh >= 8.0 and h in topics and topics[h].get("subs"):
                bits = [f"{s['name']} {agg['sub_paper'][pid][s['code']]}" for s in topics[h]["subs"] if agg["sub_paper"][pid][s["code"]] > 0]
                if bits:
                    sub = f"<small>{esc(' · '.join(bits))}</small>"
            tag = f'<span class="tag">{esc(tagword)}</span>' if tagword else ""
            code = "" if h in SPECIAL else h
            pct = 100.0 * m / p["total"]
            out.append(f'<div class="{cls}"><span class="code">{code}</span><span class="name">{esc(agg["name"](h))}{tag}{sub}</span>'
                       f'<span class="track"><span class="fill" style="width:{100.0 * m / vmax:.1f}%;--e:{100.0 * agg["emph_paper"][pid][h] / m:.1f}%"></span></span>'
                       f'<span class="val">{m}<small>{pct:.0f}%</small></span></div>')
        covers = cfg["paper_types"][p["paper"]]["covers"]
        covered = [c for c in topics if in_cover(c, covers)]
        zero = [t for c, t in topics.items() if in_cover(c, covers) and marks.get(c, 0) == 0]
        skill_codes = [c for c in SPECIAL if SPECIAL_CFG[c].get("skill")]
        skills = sum(marks.get(c, 0) for c in skill_codes)
        is_open = cfg["paper_types"][p["paper"]].get("open", False)
        ntop = len(items) - sum(1 for h, _ in items if h in SPECIAL)
        essay_html = ""
        if essay:
            essay_html = (f'<div class="essay"><b>{essay} marks</b><span>{T["strip"]} '
                          f'The bars above share out the other {p["total"] - essay} marks.</span></div>')
        zero_html = ""
        if zero and not is_open:
            zero_html = f'<div class="zero"><b>No marks on this paper:</b> {esc(", ".join(t["name"] for t in zero))}. They are still on your specification.</div>'
        elif is_open:
            zero_html = f'<div class="zero"><b>{esc(plabel(cfg, p["paper"]))} can draw on any section.</b> {ntop} of {len(topics)} sections carried marks this time.</div>'
        denom = p["total"]
        ao = agg["ao_paper"][pid]
        if skill_codes:
            detail = ", ".join(f'{marks.get(c, 0)} {SPECIAL_CFG[c].get("short", SPECIAL[c].lower())}' for c in skill_codes)
            tile2 = f'<div class="tile"><b>{skills}</b><span>{esc(T["skill_tile_label"])}</span><p>{detail}. {esc(T["skill_tile_note"])}</p></div>'
        else:
            tile2 = f'<div class="tile"><b>{ntop} of {len(covered)}</b><span>Sections with marks</span><p>How many of the sections this paper is set on carried at least one mark.</p></div>'
        aos = cfg.get("aos", ["AO1", "AO2", "AO3"])
        if ao_ok:
            tile3 = (f'<div class="tile"><b>{" · ".join(str(ao[a]) for a in aos)}</b><span>{" · ".join(aos)}</span>'
                     f'<p>{esc(T["ao_tile"])}</p></div>')
        else:
            tile3 = ""
        skill_legend = '<span><i style="background:var(--gold)"></i>Skill rows</span>' if skill_codes else ""
        if cfg.get("emphasis"):
            skill_legend += f'<span><i style="background:var(--em)"></i>{esc(cfg["emphasis"].get("short", cfg["emphasis"]["legend"]))}</span>'
        tile4 = ""
        tt = cfg.get("type_tile")
        if tt:
            ttypes = tt["type"] if isinstance(tt["type"], list) else [tt["type"]]
            tmarks = sum(agg["type_paper"][pid][x] for x in ttypes)
            tile4 = (f'<div class="tile"><b>{tmarks}</b><span>{esc(tt["label"])}</span>'
                     f'<p>{esc(tt["note"])}</p></div>')
        ntiles = 1 + sum(1 for t in (tile2, tile3, tile4) if t)
        return f'''<section class="page">{eyebrow(cfg["title"], plabel(cfg, p["paper"]), f"Set on {cfg['paper_types'][p['paper']]['covers_label']}")}
<h1>{esc(p["series"])}, {esc(plabel(cfg, p["paper"]))}: <em>where {p["total"]} marks went</em></h1>
<div class="bars" style="--rh:{rh:.2f}mm;--bh:{bh:.2f}mm">{"".join(out)}</div>
{essay_html}
<div class="legend"><span><i style="background:var(--navy)"></i>Top five lines</span><span><i style="background:var(--lav)"></i>Other topics</span>{skill_legend}<span>Percentages are of the whole paper.</span></div>
<div class="tiles n{ntiles}">
<div class="tile"><b>{top_sum} / {denom}</b><span>Top five lines</span><p>{esc(", ".join(agg["name"](h) for h in top_codes))}.</p></div>
{tile2}
{tile4}
{tile3}
</div>
{zero_html}
{foot()}</section>'''

    for p in papers:
        P.append(paper_page(p))

    # ---- summary: ranked by total marks
    ranked = sorted(summary, key=lambda s: (-s["total"], agg["homes"].index(s["code"])))
    vmax = ranked[0]["total"] or 1
    top5 = [s["code"] for s in [x for x in ranked if x["code"] not in SPECIAL][:5]]
    years_word = f"{word(nyear).capitalize()} summer{'s' if nyear != 1 else ''}"
    emph_tot = defaultdict(int)
    for p in papers:
        for h, v in agg["emph_paper"][p["id"]].items():
            emph_tot[h] += v
    emph_note = ""
    if cfg.get("emphasis"):
        emph_note = f' The teal end of each bar is the {cfg["emphasis"]["legend"].lower().replace(" inside the topic", "")} inside that topic: {sum(emph_tot.values())} of the {grand} marks in all.'

    def rank_rows(chunk, start):
        out = []
        for i, s in enumerate(chunk, start=start):
            cls = ("top " if s["code"] in top5 else "") + ("skill " if s["code"] in SPECIAL else "") + ("zero0" if s["total"] == 0 else "")
            ycells = "".join(f'<td class="num">{s["by_year"][y] or "·"}</td>' for y in years)
            code = "" if s["code"] in SPECIAL else s["code"]
            out.append(f'<tr class="{cls}"><td class="rank">{i}</td><td class="code">{code}</td><td class="nm">{esc(s["name"])}</td>'
                       f'<td style="width:38mm"><span class="mini" style="width:{max(0.5, 36.0 * s["total"] / vmax):.1f}mm;--e:{(100.0 * emph_tot.get(s["code"], 0) / s["total"]) if s["total"] else 0:.1f}%"></span></td>'
                       f'<td class="num tot">{s["total"]}</td><td class="num">{s["pct"]:.1f}%</td>{ycells}'
                       f'<td class="c">{s["appeared"]} of {s["possible"]}</td></tr>')
        return "".join(out)

    yhead = "".join(f'<th class="num">{y}</th>' for y in years)
    thead = f'<tr><th></th><th>Section</th><th>Topic</th><th></th><th class="num">Marks</th><th class="num">% of all</th>{yhead}<th class="c">Papers</th></tr>'
    npg = max(2, -(-len(ranked) // 26))
    half = -(-len(ranked) // npg)
    P.append(f'''<section class="page">{eyebrow(cfg["title"], f"{years_word} summary", "Ranked by total marks")}
<h1>{years_word}: <em>where {grand} marks went</em></h1>
<p class="lede">Every topic ranked by the marks it carried across {span}. The percentage is its share of all {grand} marks: that is how much of the exam it has been.{esc(emph_note)}</p>
<table style="--th:9mm">{thead}{rank_rows(ranked[:half], 1)}</table>
<p class="small" style="margin-top:3mm">{esc(T["papers_note"])}</p>
{foot()}</section>''')
    for k in range(half, len(ranked), half):
        P.append(f'''<section class="page">{eyebrow(cfg["title"], f"{years_word} summary", "Total marks, continued")}
<h1>The rest of the <em>ranking</em></h1>
<p class="lede">Lower totals are not safe to skip. One long question can move a topic ten places in a single summer.</p>
<table style="--th:9mm">{thead}{rank_rows(ranked[k:k + half], k + 1)}</table>
{foot()}</section>''')

    # ---- optional: ranking one level down (content statements or sub-sections)
    sr = cfg.get("sub_ranking")
    if sr:
        subrows = []
        for t in topics.values():
            for sdef in t.get("subs", []):
                sc = sdef["code"]
                tot = sum(agg["sub_paper"][p["id"]][sc] for p in papers)
                poss = [p for p in papers if agg["can_appear"](t["code"], p)]
                app = [p for p in papers if agg["sub_paper"][p["id"]][sc] > 0]
                yrs = {y: sum(agg["sub_paper"][p["id"]][sc] for p in papers if p["year"] == y) for y in years}
                subrows.append(dict(code=sc, name=sdef["name"], parent=t["name"], total=tot, yrs=yrs, app=len(app), poss=len(poss)))
        subrows.sort(key=lambda x: -x["total"])
        topn = sr.get("top", 30)
        shown = subrows[:topn]
        smax = shown[0]["total"] or 1
        covered_marks = sum(x["total"] for x in shown)
        body = []
        for i, x in enumerate(shown, start=1):
            ycells = "".join(f'<td class="num">{x["yrs"][y] or "·"}</td>' for y in years)
            body.append(f'<tr class="{"top" if i <= 5 else ""}"><td class="rank">{i}</td><td class="code">{x["code"]}</td>'
                        f'<td class="nm">{esc(x["name"])}<span class="par">{esc(x["parent"])}</span></td>'
                        f'<td style="width:17mm"><span class="mini" style="width:{max(0.5, 15.0 * x["total"] / smax):.1f}mm"></span></td>'
                        f'<td class="num tot">{x["total"]}</td><td class="num">{100.0 * x["total"] / grand:.1f}%</td>{ycells}'
                        f'<td class="c">{x["app"]} of {x["poss"]}</td></tr>')
        shead = f'<tr><th></th><th>{esc(sr.get("code_label", "Statement"))}</th><th>{esc(sr.get("name_label", "Name"))}</th><th></th><th class="num">Marks</th><th class="num">% of all</th>{yhead}<th class="c">Papers</th></tr>'
        th = max(5.4, min(9.0, 196.0 / len(shown)))
        P.append(f'''<section class="page">{eyebrow(cfg["title"], f"{years_word} summary", "One level down")}
<h1>{esc(sr["title"].split(":")[0])}{(": <em>" + esc(sr["title"].split(":", 1)[1].strip()) + "</em>") if ":" in sr["title"] else ""}</h1>
<p class="lede">{esc(sr["lede"].format(grand=grand))} The top {len(shown)} of {len(subrows)} are shown and they carry {covered_marks} of the {grand} marks ({100.0 * covered_marks / grand:.0f}%). The full list is in the spreadsheet.</p>
<table class="subrank" style="--th:{th:.2f}mm">{shead}{"".join(body)}</table>
{foot()}</section>''')

    # ---- summary: frequency grid
    freq = sorted(summary, key=lambda s: (-(s["appeared"] / s["possible"] if s["possible"] else 0), -s["appeared"], -s["total"], agg["homes"].index(s["code"])))
    cellmax = max((agg["by_paper"][p["id"]][s["code"]] for p in papers for s in summary
                   if not (s["code"] in SPECIAL and SPECIAL_CFG[s["code"]].get("strip"))), default=1)
    yr_head = "".join(f'<th class="c" colspan="{sum(1 for p in papers if p["year"] == y)}">{y}</th>' for y in years)
    pp_head = "".join(f'<th class="c">P{p["paper"]}</th>' for p in papers)

    def freq_rows(chunk):
        out = []
        for s in chunk:
            cells = []
            for p in papers:
                v = agg["by_paper"][p["id"]][s["code"]]
                can = agg["can_appear"](s["code"], p)
                if not can and v == 0:
                    cells.append('<td class="cell na"></td>')
                else:
                    bg, fg = shade(v, cellmax)
                    cells.append(f'<td class="cell" style="background:{bg};color:{fg}">{v if v else "·"}</td>')
            code = "" if s["code"] in SPECIAL else s["code"]
            cls = "skill" if s["code"] in SPECIAL else ""
            out.append(f'<tr class="{cls}"><td class="code">{code}</td><td class="nm">{esc(s["name"])}</td>{"".join(cells)}'
                       f'<td class="c"><b>{s["appeared"]}</b> of {s["possible"]}</td><td class="c">{s["years_appeared"]} of {nyear}</td><td class="num">{s["total"]}</td></tr>')
        return "".join(out)

    ghead = (f'<tr class="yr"><th></th><th></th>{yr_head}<th></th><th></th><th></th></tr>'
             f'<tr><th>Section</th><th>Topic</th>{pp_head}<th class="c">Papers</th><th class="c">Years</th><th class="num">Marks</th></tr>')
    fh = -(-len(freq) // max(2, -(-len(freq) // 26)))
    cw = max(4.8, min(8.4, 76.0 / npap))
    P.append(f'''<section class="page">{eyebrow(cfg["title"], f"{years_word} summary", "Ranked by how often it appears")}
<h1>How often each topic <em>shows up</em></h1>
<p class="lede">The same marks, ranked by how reliably a topic appears. Each square is one paper and the number is the marks it carried there. Shaded blanks are papers that are not set on that section.</p>
<table class="grid" style="--th:9mm;--cw:{cw:.2f}mm">{ghead}{freq_rows(freq[:fh])}</table>
{foot()}</section>''')
    for k in range(fh, len(freq), fh):
        P.append(f'''<section class="page">{eyebrow(cfg["title"], f"{years_word} summary", "How often, continued")}
    <h1>Topics that appear <em>less often</em></h1>
    <p class="lede">Appearing less often is not the same as never. Every section on this page is examinable next summer.</p>
    <table class="grid" style="--th:9mm;--cw:{cw:.2f}mm">{ghead}{freq_rows(freq[k:k + fh])}</table>
    {foot()}</section>''')

    # ---- modules + skills breakdown
    mod_rows = []
    mods = OrderedDict((m, 0) for m in cfg["modules"])
    for s in summary:
        if s["code"] not in SPECIAL:
            mods[mod_of(s["code"])] += s["total"]
    extra = [(SPECIAL[c], next(s["total"] for s in summary if s["code"] == c)) for c in SPECIAL]
    mmax = max(list(mods.values()) + [v for _, v in extra]) or 1
    for m, v in mods.items():
        mod_rows.append(f'<tr><td class="code">{m}</td><td class="nm">{esc(cfg["modules"][m])}</td><td style="width:40mm"><span class="mini" style="width:{max(.5, 38.0 * v / mmax):.1f}mm;background:var(--navy)"></span></td><td class="num tot"><b>{v}</b></td><td class="num">{100.0 * v / grand:.1f}%</td></tr>')
    for nm, v in extra:
        mod_rows.append(f'<tr class="skill"><td class="code"></td><td class="nm">{esc(nm)}</td><td><span class="mini" style="width:{max(.5, 38.0 * v / mmax):.1f}mm"></span></td><td class="num tot"><b>{v}</b></td><td class="num">{100.0 * v / grand:.1f}%</td></tr>')

    def ctx_table(code, label):
        ctx = defaultdict(int)
        for r in rows:
            if r["topic_code"] == code:
                c = r["context_code"]
                base = c if c in topics else (subs[c]["parent"] if c in subs else "none")
                ctx[base] += r["alloc_marks"]
        tot = sum(ctx.values())
        items = sorted(ctx.items(), key=lambda x: -x[1])[:8]
        body = "".join(f'<span>{esc((k + " " + topics[k]["name"]) if k in topics else "No single section")}</span><b>{v}</b>' for k, v in items)
        return f'<div class="card"><h2>{esc(label)}: <em>{tot} marks</em></h2><p class="small">The sections these marks were set in most often.</p><div class="kv">{body}</div></div>'

    ctx_codes = [c for c in SPECIAL if SPECIAL_CFG[c].get("context")]
    ctx_cards = ('<div class="cols">' + "".join(ctx_table(c, SPECIAL[c]) for c in ctx_codes[:2]) + '</div>') if ctx_codes else ""
    ao_all = defaultdict(int)
    for pid_, d_ in agg["ao_paper"].items():
        for k_, v_ in d_.items():
            ao_all[k_] += v_
    ao_line = ""
    if sum(ao_all.values()) == grand:
        fmt = dict(grand=grand)
        for a_ in cfg.get("aos", ["AO1", "AO2", "AO3"]):
            fmt[a_] = ao_all[a_]
            fmt["p" + a_[-1]] = f"{100.0 * ao_all[a_] / grand:.0f}%"
        ao_line = f'<p class="small" style="margin-top:5mm">{esc(T["ao_note"].format(**fmt))}</p>'
    P.append(f'''<section class="page">{eyebrow(cfg["title"], f"{years_word} summary", "Percentage importance")}
<h1>The big picture: <em>share of all marks</em></h1>
<p class="lede">{esc(T["modules_lede"].format(grand=grand, n=word(len(cfg["modules"]))))}</p>
<table style="--th:8.4mm"><tr><th>Section</th><th>Name</th><th></th><th class="num">Marks</th><th class="num">% of all</th></tr>{"".join(mod_rows)}</table>
{ctx_cards}
{ao_line}
{foot()}</section>''')

    # ---- RAG page
    skill_names = [SPECIAL[c] for c in SPECIAL if SPECIAL_CFG[c].get("skill")]
    skill_step = ""
    if skill_names:
        skill_step = (f'<div class="step"><div><h3>Add {word(len(skill_names))} row{"s" if len(skill_names) > 1 else ""} at the bottom: {esc(" and ".join(skill_names))}</h3>'
                      f'<p>{esc(T["skill_step"])}</p></div></div>')
    start_here = [s for s in ranked if s["code"] not in SPECIAL][:3]
    eg = ", ".join(f"{s['name']} ({s['total']})" for s in start_here)
    P.append(f'''<section class="page">{eyebrow("Your next step", "Ten minutes")}
<h1>How to use this with <em>your RAG sheet</em></h1>
<p class="lede">The map tells you what each topic has been worth. Your RAG sheet tells you how well you know it. Put the two side by side and the starting point picks itself.</p>
<div class="steps">
<div class="step"><div><h3>Open the subject tab on your RAG list</h3><p>Your topics should already be listed by specification section. The section numbers on these maps are the same numbers.</p></div></div>
<div class="step"><div><h3>Fill in "Marks in past papers"</h3><p>Use the Marks column from the ranking pages. For this board the top three are {esc(eg)}.</p></div></div>
<div class="step"><div><h3>Find your high marks and Red</h3><p>A topic that is Red on your sheet and high on the map is where your next blurt goes. High marks and Green can wait. Low marks and Red still gets done, later.</p></div></div>
{skill_step}
<div class="step"><div><h3>Use the paper maps when you sit a past paper</h3><p>After marking it, find that paper's map. Tick the lines where you dropped marks. That is your error log sorted by topic, in two minutes.</p></div></div>
</div>
<div class="banner">One rule above all: this is a <em>record of past papers, not a prediction</em>. Do not drop a topic because its bar is short. Start with the long bars you are weakest on, then keep going down the list.</div>
{foot()}</section>''')

    css = CSS.replace("FONTS", "../../build/fonts")
    return f'<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Mark Maps: {esc(cfg["spec_label"])}</title><style>{css}</style></head><body>{"".join(P)}</body></html>'


def render_pdf(html_path, pdf_path):
    chrome = next((c for c in ("google-chrome", "chromium", "chromium-browser") if subprocess.run(["which", c], capture_output=True).returncode == 0), None)
    if not chrome:
        print("  no Chrome found: PDF not rendered")
        return False
    subprocess.run([chrome, "--headless=new", "--no-sandbox", "--disable-gpu", "--no-pdf-header-footer",
                    f"--print-to-pdf={pdf_path}", html_path.as_uri()], check=True, capture_output=True, timeout=180)
    return True


# ---------------------------------------------------------------- main

def main():
    key = sys.argv[1]
    cfg = json.loads((HERE / "subjects" / f"{key}.json").read_text(encoding="utf-8"))
    configure(cfg)
    topics, subs, rows, errors, warnings, missing = load(cfg)
    print(f"{cfg['spec_label']}: {len(rows)} rows, {sum(r['alloc_marks'] for r in rows)} marks, "
          f"{len(cfg['papers']) - len(missing)} of {len(cfg['papers'])} papers tallied")
    for w in warnings:
        print("  warn:", w)
    for e in errors:
        print("  ERROR:", e)
    if missing:
        print("  not yet tallied:", ", ".join(p["file"] for p in missing))
    if errors and "--force" not in sys.argv:
        sys.exit("Validation failed: fix the raw tallies (or pass --force to build anyway).")
    if not rows:
        sys.exit("No rows.")
    agg = aggregate(cfg, topics, subs, rows)
    fl = dict(rows=sum(1 for r in rows if r["flag"]),
              home_rows=sum(1 for r in rows if r["flag_level"] == "Home"),
              home_marks=sum(r["alloc_marks"] for r in rows if r["flag_level"] == "Home"),
              detail_rows=sum(1 for r in rows if r["flag_level"] == "Detail"),
              detail_marks=sum(r["alloc_marks"] for r in rows if r["flag_level"] == "Detail"))
    out_dir = ROOT / "output" / key
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = cfg.get("file_stem", f"Mark-Maps-{cfg['board']}-{cfg['subject']}")
    xlsx = out_dir / f"{stem}-raw-tallies.xlsx"
    write_xlsx(cfg, topics, subs, rows, agg, missing, xlsx)
    recalc_xlsx(xlsx)
    html_path = out_dir / f"{stem}.html"
    html_path.write_text(build_html(cfg, topics, subs, rows, agg, missing, fl), encoding="utf-8")
    pdf = out_dir / f"{stem}.pdf"
    render_pdf(html_path, pdf)
    print(f"  flagged: {fl['rows']} rows. Home in doubt: {fl['home_rows']} rows, {fl['home_marks']} marks. Detail only: {fl['detail_rows']} rows, {fl['detail_marks']} marks")
    print("  wrote", xlsx.relative_to(ROOT.parent.parent), "and", pdf.relative_to(ROOT.parent.parent))


if __name__ == "__main__":
    main()

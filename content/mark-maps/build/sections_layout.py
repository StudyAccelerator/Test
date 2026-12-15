"""Mark Maps: the "sections" layout, for subjects whose topic totals are fixed by the paper
(AQA Psychology, AQA Sociology). The useful level is the bullet inside each topic, so each
paper page shows a card per topic with its bullets, and the summary pages are per topic.

build.py calls pages() after the cover and method pages when the subject config sets
"layout": "sections".
"""
import re
from collections import defaultdict
from html import escape


def esc(s):
    return escape(str(s), quote=True)


AO_COL = {"AO1": "var(--navy)", "AO2": "#8C85B0", "AO3": "var(--gold)"}

CSS = """
.grp{grid-column:1/-1;font-size:7pt;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:var(--golddark);margin:1.5mm 0 -1mm;display:flex;align-items:center;gap:2.5mm}
.grp:after{content:'';flex:1;height:.25mm;background:var(--line)}
.cards{display:grid;grid-template-columns:1fr 1fr;gap:4mm 6mm;margin-top:5mm;align-items:start}
.scard{background:#fff;border:.25mm solid var(--line);border-radius:2.2mm;padding:3.2mm 3.8mm 3mm}
.scard h3{font-family:Lora,serif;font-size:10.6pt;font-weight:700;margin:0 0 2mm;display:flex;align-items:baseline;gap:2mm}
.scard h3 .cd{font-family:'Open Sans';font-size:6.8pt;color:var(--muted);font-weight:600}
.scard h3 .tot{margin-left:auto;font-family:'Open Sans';font-size:8pt;font-weight:700;color:var(--navy);white-space:nowrap}
.brow{display:grid;grid-template-columns:5mm 1fr 24mm 6mm;column-gap:1.6mm;align-items:center;min-height:4.9mm;padding:.35mm 0}
.brow .lt{font-size:6.8pt;color:var(--muted);font-weight:600}
.brow .bn{font-size:7.7pt;line-height:1.15}
.brow .bn small{display:block;font-size:6.2pt;color:var(--muted)}
.brow .bt{height:2.7mm;display:flex}
.brow .bt i{display:block;height:100%}
.brow .bt i:last-child{border-radius:0 .9mm .9mm 0}
.brow .bv{font-size:8pt;font-weight:700;text-align:right}
.scard .na{font-size:6.6pt;color:var(--muted);line-height:1.4;margin-top:1.4mm;border-top:.2mm dashed var(--line);padding-top:1.2mm}
.scard .na b{color:var(--navy);font-weight:600}
.aolegend{display:flex;gap:5mm;font-size:7.2pt;color:var(--muted);align-items:center;position:absolute;left:16mm;right:16mm;bottom:17mm}
.aolegend i{display:inline-block;width:5mm;height:2.4mm;margin-right:1.4mm;vertical-align:-.3mm}
table.stab{margin-top:2mm}
table.stab td{height:var(--th,4.7mm)}
table.stab td.nm{font-size:8pt}
table.stab tr.z td{color:#A7A3B8}
.shead{display:flex;align-items:baseline;gap:3mm;margin-top:5mm}
.shead h2{margin:0}
.shead .cd{font-size:7.4pt;color:var(--muted);font-weight:600}
.shead .tg{font-size:6.4pt;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--golddark);border:.25mm solid var(--gold);border-radius:1mm;padding:.2mm 1.4mm}
.shead .tt{margin-left:auto;font-size:8.4pt;color:var(--muted)}
table.bigq{table-layout:fixed;width:100%}
table.bigq th:nth-child(1){width:10mm}
table.bigq th:nth-child(2){width:28mm}
table.bigq td{height:auto;padding:1.4mm 1.5mm;vertical-align:top;white-space:normal;font-size:7.6pt;line-height:1.25}
table.bigq td.nm{font-size:8.2pt;font-weight:600}
table.bigq td small{display:block;color:var(--muted);font-size:6.4pt}
table.bigq td.no{color:#A7A3B8}
.aobar{display:flex;height:2.8mm;width:60mm}
.aobar i{display:block;height:100%}
"""


def ao_counts(ao):
    out = {}
    for m in re.finditer(r"(\d+)\s*x\s*AO(\d)", ao or ""):
        out["AO" + m.group(2)] = out.get("AO" + m.group(2), 0) + int(m.group(1))
    return out


def pages(cfg, topics, subs, rows, agg, T, foot, eyebrow, word):
    papers, years, grand = agg["papers"], agg["years"], agg["grand"]
    nyear = len(years)
    aos = cfg.get("aos", ["AO1", "AO2", "AO3"])
    P = []
    letter = lambda sc, tc: sc[len(tc):] if sc.startswith(tc) else sc  # 4.1.2c -> c, 4.2.3.1c -> .1c
    def short(sc, tc):
        lt = letter(sc, tc)
        return lt.lstrip(".") if not lt.startswith(".") else lt[1:]

    # ---- aggregates at bullet level
    sec = {p["id"]: defaultdict(int) for p in papers}
    bul = {p["id"]: defaultdict(int) for p in papers}
    bul_ao = {p["id"]: defaultdict(lambda: defaultdict(float)) for p in papers}
    ctx = {p["id"]: defaultdict(lambda: defaultdict(int)) for p in papers}
    for r in rows:
        pid, tc, sc = r["paper_id"], r["topic_code"], r["subtopic_code"]
        sec[pid][tc] += r["alloc_marks"]
        bul[pid][sc] += r["alloc_marks"]
        aoc = ao_counts(r["ao"])
        tot = sum(aoc.values())
        if tot and r["part_marks"]:
            for a, n in aoc.items():
                bul_ao[pid][sc][a] += r["alloc_marks"] * n / tot
        c = r["context_code"]
        if c and c != "none" and c in topics:
            ctx[pid][sc][c] += r["alloc_marks"]
    groups_of = {}
    for pt, d in cfg["paper_types"].items():
        for g in d.get("groups", []):
            for s in g["sections"]:
                groups_of[s] = g["label"]
    compulsory = {s for pt, d in cfg["paper_types"].items() for g in d.get("groups", [])
                  if not g["label"].lower().startswith("option") for s in g["sections"]}
    floating = [c for c in topics if c not in groups_of]  # e.g. Research methods asked inside other topics

    # ---- paper pages
    def card(pid, tc, vmax, in_context=False):
        t = topics[tc]
        items = [(s["code"], bul[pid][s["code"]]) for s in t["subs"] if bul[pid][s["code"]] > 0]
        if in_context:
            items.sort(key=lambda x: -x[1])
        out = []
        h = 11.0
        for sc, m in items:
            segs = "".join(f'<i style="width:{100.0 * bul_ao[pid][sc][a] / vmax:.2f}%;background:{AO_COL[a]}"></i>'
                           for a in aos if bul_ao[pid][sc][a] > 0)
            if not segs:
                segs = f'<i style="width:{100.0 * m / vmax:.2f}%;background:var(--lav)"></i>'
            note = ""
            if in_context and ctx[pid][sc]:
                note = "<small>Set in " + esc(", ".join(topics[c]["name"] for c in ctx[pid][sc])) + "</small>"
            nm = subs[sc]["name"]
            out.append(f'<div class="brow"><span class="lt">{esc(short(sc, tc))}</span><span class="bn">{esc(nm)}{note}</span>'
                       f'<span class="bt">{segs}</span><span class="bv">{m}</span></div>')
            h += 5.3 + (2.6 if len(nm) > 34 else 0) + (2.4 if note else 0)
        zero = [s["name"] for s in t["subs"] if bul[pid][s["code"]] == 0]
        na = ""
        if zero and not in_context:
            if len(zero) <= 8:
                na = f'<div class="na"><b>Not asked:</b> {esc("; ".join(zero))}.</div>'
            else:
                na = f'<div class="na"><b>Not asked:</b> {len(zero)} other bullets of this topic.</div>'
            h += 4.0 + 3.0 * (len("; ".join(zero)) // 70 if len(zero) <= 8 else 0)
        total = sec[pid][tc]
        label = "marks asked inside other topics" if in_context else "marks"
        html_ = (f'<div class="scard"><h3><span class="cd">{tc}</span>{esc(t["name"])}<span class="tot">{total} {label}</span></h3>'
                 f'{"".join(out)}{na}</div>')
        return html_, h

    def paper_pages(p):
        pid, pt = p["id"], cfg["paper_types"][p["paper"]]
        groups = pt.get("groups", [])
        listed = {s for g in groups for s in g["sections"]}
        vmax = max([bul[pid][s] for s in bul[pid]] + [1])
        items = []  # (kind, html, height)
        for g in groups:
            items.append(("grp", f'<div class="grp">{esc(g["label"])}</div>', 6.0))
            for tc in g["sections"]:
                items.append(("card",) + card(pid, tc, vmax))
        extra = [tc for tc in floating if tc not in listed and sec[pid][tc] > 0]
        for tc in extra:
            items.append(("grp", f'<div class="grp">Asked inside the topics above</div>', 6.0))
            items.append(("card",) + card(pid, tc, vmax, in_context=True))
        student = pt.get("student_total", pt["total"])
        if student != pt["total"]:
            h1 = f'{esc(p["series"])}, Paper {esc(p["paper"])}: <em>where the marks went</em>'
            lede = (f'This paper prints every option, {pt["total"]} marks in all, and you answer {student} of them. '
                    f'Every option is mapped, so find your own topics and skip the rest.')
        else:
            h1 = f'{esc(p["series"])}, Paper {esc(p["paper"])}: <em>where {pt["total"]} marks went</em>'
            lede = T.get("sections_paper_lede", "Each card is one topic. The bars show which bullet points of the specification carried its marks.")
        # pack into pages: a group label takes a full row, cards go two to a row
        pages_, cur, rowbuf, used = [], [], [], 0.0
        budget = 196.0

        def flush_row():
            nonlocal rowbuf, used
            if rowbuf:
                used += max(h for _, h in rowbuf) + 4.0
                cur.extend(x for x, _ in rowbuf)
                rowbuf = []

        pending_grp = None
        for kind, html_, h in items:
            if kind == "grp":
                flush_row()
                pending_grp = (html_, h)
                continue
            rowh = max([h] + [x for _, x in rowbuf]) + 4.0
            need = rowh + (pending_grp[1] if pending_grp else 0)
            if len(rowbuf) == 0 and used + need > budget and cur:
                pages_.append(cur)
                cur, used = [], 0.0
            if pending_grp:
                cur.append(pending_grp[0])
                used += pending_grp[1]
                pending_grp = None
            rowbuf.append((html_, h))
            if len(rowbuf) == 2:
                if used + max(x for _, x in rowbuf) + 4.0 > budget and cur:
                    # move the pair to a new page
                    pages_.append(cur)
                    cur, used = [], 0.0
                flush_row()
        flush_row()
        if cur:
            pages_.append(cur)
        legend = ('<div class="aolegend">' + "".join(f'<span><i style="background:{AO_COL[a]}"></i>{esc(T.get("ao_names", {}).get(a, a))}</span>' for a in aos)
                  + '<span>Bars are shaded by the mark schemes’ own assessment objectives.</span></div>')
        legend = legend.replace("’", "'")
        out = []
        for i, body in enumerate(pages_):
            head = h1 if i == 0 else f'{esc(p["series"])}, Paper {esc(p["paper"])}: <em>continued</em>'
            ld = f'<p class="lede">{lede}</p>' if i == 0 else ""
            out.append(f'''<section class="page">{eyebrow(cfg["title"], f"Paper {p['paper']}", pt["covers_label"])}
<h1>{head}</h1>
{ld}
<div class="cards">{"".join(body)}</div>
{legend}
{foot()}</section>''')
        return out

    for p in papers:
        P.extend(paper_pages(p))

    # ---- topic by topic summary
    years_word = f"{word(nyear).capitalize()} summer{'s' if nyear != 1 else ''}"
    yhead = "".join(f'<th class="num">{y}</th>' for y in years)

    def yr_marks(sc):
        return {y: sum(bul[p["id"]][sc] for p in papers if p["year"] == y) for y in years}

    blocks = []
    for tc, t in topics.items():
        tot_t = sum(sec[p["id"]][tc] for p in papers)
        body = []
        for s in t["subs"]:
            ym = yr_marks(s["code"])
            tot = sum(ym.values())
            nyrs = sum(1 for y in years if ym[y] > 0)
            pct = 100.0 * tot / tot_t if tot_t else 0
            cells = "".join(f'<td class="num">{ym[y] or "·"}</td>' for y in years)
            cls = "z" if tot == 0 else ""
            body.append(f'<tr class="{cls}"><td class="code">{esc(short(s["code"], tc))}</td><td class="nm">{esc(s["name"])}</td>'
                        f'<td style="width:22mm"><span class="mini" style="width:{max(.5, 20.0 * pct / 100):.1f}mm;background:var(--navy)"></span></td>'
                        f'{cells}<td class="num tot"><b>{tot}</b></td><td class="num">{pct:.0f}%</td><td class="c">{nyrs} of {nyear}</td></tr>')
        tag = groups_of.get(tc, "")
        tagh = f'<span class="tg">{esc(tag.split(":")[0])}</span>' if tag.lower().startswith("option") else ""
        inside = ""
        if tc in floating:
            ins = sum(r["alloc_marks"] for r in rows if r["topic_code"] == tc and r["context_code"] and r["context_code"] != "none")
            if ins:
                inside = f" ({ins} of them asked inside other topics)"
        html_ = (f'<div class="shead"><span class="cd">{tc}</span><h2>{esc(t["name"])}</h2>{tagh}<span class="tt">{tot_t} marks over {years_word.lower()}{inside}</span></div>'
                 f'<table class="stab"><tr><th></th><th>Bullet point</th><th></th>{yhead}<th class="num">Total</th><th class="num">% of topic</th><th class="c">Years</th></tr>{"".join(body)}</table>')
        h = 16.0 + 5.0 * len(t["subs"]) + sum(2.0 for s in t["subs"] if len(s["name"]) > 48)
        blocks.append((html_, h))
    pages_, cur, used = [], [], 0.0
    for html_, h in blocks:
        if used + h > 214.0 and cur:
            pages_.append(cur)
            cur, used = [], 0.0
        cur.append(html_)
        used += h
    if cur:
        pages_.append(cur)
    for i, body in enumerate(pages_):
        if i == 0:
            head = f'<h1>Topic by topic: <em>which bullets carry the marks</em></h1><p class="lede">{esc(T.get("sections_summary_lede", "Every topic section carries the same marks each year, so the question is which part of the topic they went to. Each table shows a topic bullet by bullet across {span}.").format(span=years_word.lower()))}</p>'
        else:
            head = '<h1>Topic by topic, <em>continued</em></h1>'
        P.append(f'''<section class="page">{eyebrow(cfg["title"], f"{years_word} summary", "Topic by topic")}
{head}
{"".join(body)}
{foot()}</section>''')

    # ---- the big questions
    minq = cfg.get("big_question_min", 8)
    big = {}
    for p in papers:
        parts = defaultdict(list)
        for r in rows:
            if r["paper_id"] == p["id"]:
                parts[r["part"]].append(r)
        for part, rs in parts.items():
            pm = rs[0]["part_marks"]
            if pm < minq:
                continue
            by_t = defaultdict(lambda: defaultdict(int))
            for r in rs:
                by_t[r["topic_code"]][r["subtopic_code"]] += r["alloc_marks"]
            for tc, d in by_t.items():
                key = (p["year"], tc)
                cand = (pm, d)
                if key not in big or pm > big[key][0]:
                    big[key] = cand
                elif pm == big[key][0]:
                    merged = defaultdict(int, big[key][1])
                    for k, v in d.items():
                        merged[k] += v
                    big[key] = (pm, merged)
    brows = []
    for tc, t in topics.items():
        if not any((y, tc) in big for y in years):
            continue
        cells, lines = [], 1
        for y in years:
            if (y, tc) in big:
                pm, d = big[(y, tc)]
                names = [subs[sc]["name"] for sc, _ in sorted(d.items(), key=lambda x: -x[1])]
                txt = " + ".join(names[:2]) + (f" + {len(names) - 2} more" if len(names) > 2 else "")
                cells.append(f'<td>{esc(txt)}<small>{pm} marks</small></td>')
                lines = max(lines, -(-len(txt) // 24) + 1)
            else:
                cells.append('<td class="no">·</td>')
        brows.append((3.3 * lines + 3.0, f'<tr><td class="code">{tc}</td><td class="nm">{esc(t["name"])}</td>{"".join(cells)}</tr>'))
    if brows:
        bhead = "".join(f'<th>{y}</th>' for y in years)
        chunks, cur, h = [], [], 0.0
        for rh, row in brows:
            if cur and h + rh > (196 if not chunks else 222):
                chunks.append(cur); cur, h = [], 0.0
            cur.append(row); h += rh
        chunks.append(cur)
        for i, chunk in enumerate(chunks):
            if i == 0:
                head = f'<h1>The big questions: <em>what the longest one asked</em></h1><p class="lede">{esc(T.get("bigq_lede", "The longest question in each topic, year by year, and the bullet point it was about. These are the questions with the most marks riding on one answer.").format(minq=minq))}</p>'
            else:
                head = '<h1>The big questions, <em>continued</em></h1>'
            P.append(f'''<section class="page">{eyebrow(cfg["title"], f"{years_word} summary", "The big questions")}
{head}
<table class="bigq"><tr><th></th><th>Topic</th>{bhead}</tr>{"".join(chunk)}</table>
{foot()}</section>''')

    # ---- how the marks are earned (assessment objectives)
    ao_t = defaultdict(lambda: defaultdict(float))
    for p in papers:
        for sc, d in bul_ao[p["id"]].items():
            for a, v in d.items():
                ao_t[subs[sc]["parent"]][a] += v
    arows = []
    for tc, t in topics.items():
        tot = sum(ao_t[tc].values())
        if not tot:
            continue
        segs = "".join(f'<i style="width:{100.0 * ao_t[tc][a] / tot:.2f}%;background:{AO_COL[a]}"></i>' for a in aos)
        cells = "".join(f'<td class="num">{100.0 * ao_t[tc][a] / tot:.0f}%</td>' for a in aos)
        arows.append(f'<tr><td class="code">{tc}</td><td class="nm">{esc(t["name"])}</td><td><span class="aobar">{segs}</span></td>{cells}</tr>')
    all_ao = defaultdict(float)
    for d in ao_t.values():
        for a, v in d.items():
            all_ao[a] += v
    alltot = sum(all_ao.values()) or 1
    names = T.get("ao_names", {})
    summary_line = ", ".join(f'{esc(names.get(a, a))} {100.0 * all_ao[a] / alltot:.0f}%' for a in aos)
    ahead = "".join(f'<th class="num">{esc(a)}</th>' for a in aos)
    P.append(f'''<section class="page">{eyebrow(cfg["title"], f"{years_word} summary", "How the marks are earned")}
<h1>How the marks are earned: <em>knowing, applying, evaluating</em></h1>
<p class="lede">{esc(T.get("ao_lede", "Every mark scheme says how its marks split between the assessment objectives. Across all {grand} marks the split is: {line}. Knowing a topic is only part of the job.").format(grand=grand, line=summary_line))}</p>
<table style="--th:8.2mm"><tr><th></th><th>Topic</th><th></th>{ahead}</tr>{"".join(arows)}</table>
<div class="aolegend" style="position:static;margin-top:4mm">{"".join(f'<span><i style="background:{AO_COL[a]}"></i>{esc(names.get(a, a))}</span>' for a in aos)}</div>
{foot()}</section>''')

    # ---- RAG page
    allb = []
    for tc in topics:
        if tc not in compulsory:
            continue
        for s in topics[tc]["subs"]:
            tot = sum(bul[p["id"]][s["code"]] for p in papers)
            allb.append((tot, s["name"], topics[tc]["name"]))
    allb.sort(key=lambda x: -x[0])
    eg = ", ".join(f"{n} in {tn} ({m})" for m, n, tn in allb[:3])
    opt_step = ""
    if any(g["label"].lower().startswith("option") for d in cfg["paper_types"].values() for g in d.get("groups", [])):
        opt_step = ('<div class="step"><div><h3>Cross out the options you do not take</h3>'
                    f'<p>{esc(T.get("options_step", "Only your own options matter. On each paper map and in the topic tables, find the topics you answer and ignore the rest."))}</p></div></div>')
    P.append(f'''<section class="page">{eyebrow("Your next step", "Ten minutes")}
<h1>How to use this with <em>your RAG sheet</em></h1>
<p class="lede">The map tells you which parts of each topic have carried the marks. Your RAG sheet tells you how well you know them. Put the two side by side and the starting point picks itself.</p>
<div class="steps">
<div class="step"><div><h3>Open the subject tab on your RAG list</h3><p>{esc(T.get("rag_step1", "Your topics should be listed by specification section, with a line for each bullet point. The letters on these maps follow the order of the bullets in the specification."))}</p></div></div>
{opt_step}
<div class="step"><div><h3>Fill in "Marks in past papers" for each bullet</h3><p>Use the Total column of the topic tables.{(" Across the compulsory topics the three biggest have been " + esc(eg) + ".") if eg else " Each option is its own table, so compare bullets within your own option."}</p></div></div>
<div class="step"><div><h3>Find your high marks and Red</h3><p>A bullet that is Red on your sheet and high on the map is where your next blurt goes. Check the big questions page too: a bullet that has carried a long question before can carry one again.</p></div></div>
<div class="step"><div><h3>Use the paper maps when you sit a past paper</h3><p>After marking it, find that paper's map. Tick the bullets where you dropped marks. That is your error log sorted by topic, in two minutes.</p></div></div>
</div>
<div class="banner">One rule above all: this is a <em>record of past papers, not a prediction</em>. A bullet that has not been asked yet can still be asked next summer. Start with the long bars you are weakest on, then keep going down the list.</div>
{foot()}</section>''')
    return P

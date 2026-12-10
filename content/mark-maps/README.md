# Mark Maps

A mark-per-topic map of A-level past papers, built from our own tallies. Started December 2026 on Waleed's brief. Working record for sessions; Waleed reads the PDFs and the spreadsheet, not this file.

## What is here

- `codebook/<board>-<subject>-<code>.md`: the rulebook a tally follows. Read it before tallying a paper.
- `data/<key>/<year>-<month>-p<n>.csv`: the raw tally, one row per question part (more when a part is split between homes).
- `build/subjects/<key>.json`: topic list, short names, paper totals and the list of papers for one specification.
- `build/build.py`: validates the tallies, then writes the spreadsheet, the HTML and the PDF.
- `build/fonts/`: Lora and Open Sans (OFL), used by the PDF.
- `output/<key>/`: the spreadsheet and PDF handed to Waleed.

## Build

    python3 content/mark-maps/build/build.py aqa-biology-7402

Needs openpyxl, LibreOffice (`soffice`, to cache formula values) and Chrome. The build stops if a paper's rows do not add up to its total, a part's rows do not add up to the part, or a code is unknown. After any layout change, render the PDF to images (`pdftoppm -r 80 -png`) and look at every page.

## Rules that do not bend

1. Only papers and mark schemes that are publicly available on the board's own site. Never guess or estimate a paper that could not be opened: list it for Waleed in the subject JSON under `blocked` and in the hand-over message.
2. Exam papers and mark schemes are never committed. Download them to the session scratchpad.
3. Our own tallies and analysis only. No question text and no mark-scheme wording anywhere, including the `basis` column.
4. Every map and every page says it is a record of past papers, not a prediction.
5. Every mark gets one home, so a paper's rows add up to its total.
6. An unsure classification is flagged with the alternative named, never picked quietly. `flag_level` says whether the home itself was in doubt.
7. The site content rules apply to everything a student reads: no em or en dashes, no curly quotes, British English, no invented numbers.

## How a paper is tallied

One agent per paper, given the codebook, the question paper text and the mark scheme text, writes the CSV. A second, independent agent re-tallies one paper per specification as a consistency check. Then `build.py` validates, and the "max" splits are checked against the largest-remainder rule in the codebook.

## Status

Waleed approved the pilot on 9 December 2026 and widened the job to six subjects (Biology, Chemistry, Maths, Physics, Psychology, Sociology) across AQA, OCR and Edexcel. Order: all AQA first, then OCR, then Edexcel, with a report to him after each specification. Phase 1 is June 2022 to June 2025 until the boards publish June 2026.

| Specification | Phase 1 | Notes |
|---|---|---|
| AQA Biology 7402 | Done: 12 papers, 1,040 marks | June 2026 not public in December 2026 |
| AQA Chemistry 7405 | Done: 12 papers, 1,200 marks | Calculations stay with their topic. Two independent tallies of June 2023 Paper 1 agreed on 105 of 105 marks. June 2026 not public |
| AQA Maths 7357 | Phase 1 done: 12 papers, 1,200 marks, 21 page PDF | Homes are sections A to S with the numbered statement as sub-section; extra page ranking the statements. Three tallies of June 2023 Paper 2 agreed on 99 to 100 of 100 marks; two of June 2023 Paper 3 on 95, every difference a flagged call now settled by a written ruling |
| AQA Psychology 7182 | Phase 1 done: 12 papers, 1,728 marks (Paper 3 prints all 240 option marks), 28 page PDF in the sections layout plus spreadsheet | Topic totals are fixed by the paper, so the maps work one level down, at bullet points we letter in spec order. Two-model check on June 2023 Paper 2: 96 of 96 at topic level, 92 of 96 at bullet level |
| AQA Sociology 7192 | Papers downloaded to scratchpad, not started | Same as Psychology |
| AQA Physics 7408 | Papers downloaded to scratchpad, not started | Papers 1, 2 and 3A first; five option papers 3BA to 3BE to be decided with Waleed |
| OCR, Edexcel | Not surveyed yet | |

Phase 2 availability, AQA Biology (older mark schemes are named `-W-MS-`): public are June 2017 Papers 2 and 3, June 2018 Paper 2, June 2019 Papers 2 and 3, November 2020 and November 2021 all three papers. Not public: June 2017 Paper 1, June 2018 Papers 1 and 3, June 2019 Paper 1.

Exam papers are never in the repo. A new session downloads them again from the board's site (for AQA: the subject's assessment-resources page lists every file with its cdn.sanity.io link).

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
| AQA Sociology 7192 | Phase 1 done: 12 papers, 1,920 marks (Paper 2 prints all eight option topics, 320 marks), 21 page PDF in the sections layout plus spreadsheet | Theory and Methods (4.1.3 and 4.3.2) mapped as one topic; Methods in Context filed by method with the Education bullet recorded. Two-model check on June 2023 Paper 1: 80 of 80 at topic level, 52 of 80 at bullet level, every difference settled by a written ruling the volume tallies already follow |
| AQA Physics 7408 | Phase 1 done as two maps: core (Papers 1, 2 and 3 Section A: 12 papers, 860 marks, 20 page PDF, maths marks shaded teal inside their topic, Practical skills row) and options (Paper 3 Section B: all five options for each year, 700 marks, 21 page PDF in the sections layout, built from the same data folder via `data_key`) | Two-model check on June 2023 Paper 1: 85 of 85 at topic level, 77 of 85 at sub-section level. Physics is the most cross-topic subject so far: 130 of 860 core marks carry a Home flag, each with its alternative named |
| OCR, Edexcel | Board sites unusable from the cloud server (OCR blocks it; Pearson needs a browser). Physics & Maths Tutor's public archive serves the OCR and Edexcel Biology, Chemistry, Physics and Psychology papers and mark schemes (checked 15 December 2026), so those come from there with the source stated on the method page. PMT has no A-level Sociology and only old-specification Maths, so OCR Sociology and both boards' Maths need the files from Waleed | |
| Edexcel Physics 9PH0 | Phase 1 done: 12 papers, 1,200 marks, 21 page PDF. Homes are Pearson's 13 topics with numbered statements underneath and a statements ranking page (as AQA Maths); no AO split (Pearson's mark schemes give none) | Papers from the PMT archive, specification from Pearson. Two-model check on June 2023 Paper 1: 90 of 90 at topic level, 82 of 90 at statement level |
| Edexcel Chemistry 9CH0 | Phase 1 done: 12 papers, 1,200 marks, 20 page PDF. Homes are Pearson's 19 topics with their lettered parts; three groups (physical, inorganic, organic) are ours | Two-model check on June 2023 Paper 1: 87 of 90 at topic level. 270 of 1,200 marks carry a Home flag |
| Edexcel Biology B 9BI0 | Phase 1 done: 12 papers, 1,200 marks, 22 page PDF. Homes are Pearson's 56 numbered sections (1.1 to 10.4) grouped into its 10 topics | 358 of 1,200 marks carry a Home flag (neighbouring sections overlap a lot in this specification). Two-model check on June 2023 Paper 1: 83 of 90 marks in the same section; the 7 that differ are all in flagged judgement calls (respiration 5.1 or 5.5, virus replication or immune response, how a levels-marked part is shared) |
| Edexcel Psychology 9PS0 | Phase 1 done: 12 papers, 1,328 marks (Paper 2 prints all three options, 162 marks), 25 page PDF in the sections layout. Homes are Pearson's numbered statements; every research methods mark lives in Topic 9.1 with the topic recorded | Two-model check on June 2023 Paper 1: 90 of 90 marks agreed down to the statement |

Phase 2 availability, AQA Biology (older mark schemes are named `-W-MS-`): public are June 2017 Papers 2 and 3, June 2018 Paper 2, June 2019 Papers 2 and 3, November 2020 and November 2021 all three papers. Not public: June 2017 Paper 1, June 2018 Papers 1 and 3, June 2019 Paper 1.

Exam papers are never in the repo. A new session downloads them again from the board's site (for AQA: the subject's assessment-resources page lists every file with its cdn.sanity.io link).

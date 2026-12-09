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

- AQA Biology 7402, June 2022 to June 2024 (9 papers, 780 marks): pilot built, waiting for Waleed's approval of the format and the topic granularity. Nothing else starts until he approves.
- Papers already downloaded in an earlier session for later phases are not in the repo and must be downloaded again.
- June 2026 papers were not on AQA's public page in December 2026.

# Sales-call decks

Slide decks Waleed keeps open live on sales and partnership calls. Source HTML plus a rendered 16:9 PDF live together in each folder, and the HTML is always the thing you edit. Rebuild a PDF with:

```
scripts/render-deck.sh content/decks/<slug>/deck.html "content/decks/<slug>/<Name>-Deck.pdf"
```

The PDF is the faithful artefact: it is what Chrome renders and what Waleed presents from. Each deck is also mirrored into his Canva account (see below), which is close but not pixel-exact.

These are private sales materials. They are never published on the site, linked from it, or moved into `public/`. Waleed reviews every deck before it is used, and prices or dates shown here must match the live page they came from; when a page changes, the deck changes in the same session. Run `python3 scripts/compliance-scan.py` on any deck you touch.

## Index

| Deck | Folder | For | Built |
|---|---|---|---|
| Summer Accelerator | `summer-accelerator/` | Parent sales calls, cohort starting Saturday 8 August 2026 | 16 July 2026 |
| Subject Accelerators | `subject-accelerators/` | Parent sales calls, cohort starting Sunday 13 September 2026 | 16 July 2026 |
| Top 1% Mentorship | `top-1-mentorship/` | Sales calls for the £300 a month mentorship, SUPERSEDED by the six month deck below (the £300 price is retired) | 16 July 2026, rebuilt 13 September 2026 |
| Top 1% Mentorship, six months | `top-1-mentorship-six-month/` | Strategy calls for the six month programme at £3,000 | 3 December 2026 |

## Top 1% Mentorship, six month deck (3 December 2026, Waleed's brief)

`top-1-mentorship-six-month/deck.html` is the deck for the six month programme at £3,000. It follows the fourteen steps Waleed asked for (promise, credibility, social proof, reframe, stakes, solution, method, transformation, offer, value stack, guarantee, investment, what happens next, FAQ), with one step added between proof and the reframe: a fill-in diagnosis slide where the family does the talking. Nineteen slides: sixteen presented in order, then two question slides and a ways-to-pay slide that are only opened when the family asks. The Canva copy is design `DAHcrCi0qqg` ("Top 1% Mentorship · Six Month Strategy Call Deck (Dec 2026)", edit link https://www.canva.com/d/4MkjsbaYUCrkh7D, view link https://www.canva.com/d/ABAEzsj4KtkrWaU), imported from the deck.html at commit 0b21545 with the speaker notes, filed in the Canva folder "Sales Call Decks". Canva's serif runs wider than the HTML's, so five slides were adjusted after import (slide 1 title and agenda card, slide 2 story paragraph width, slides 12 and 13 price sizes, slide 15 price spacing); a fresh import needs the same fixes, so edit the existing design in place where possible. **Waleed edits the Canva deck himself, so from 3 December 2026 the Canva design is the master: change it in place through the connector (read-design with a transaction, then edit-design) and mirror the change into deck.html, never re-import over it.** His changes that day, mirrored here: the close runs what tutoring costs (slide 12), the two guarantees (13), his value stack (14), the price (15); the value stack carries his figures (12 one-to-one sessions at £225 = £2,700, weekly live teaching £3,600, fortnightly progress updates and 24/7 access £2,000) with the Subject Accelerators as a gold bonus row, £2,160 struck through, and the total shown as £10,460 struck through beside £8,300; the price slide says "Not £8,300" under the £3,000. The Canva page list still titles the pages "13 The value" and "14 The guarantee" because the connector cannot rename pages; the slide footers are right.

- **Every slide carries the call script** in `data-speaker-notes` on its `<section>`, which Canva imports as presenter notes.
- **The guarantee comes before the price**, on his instruction, and the investment slide shows one number (£3,000) with no payment options. Klarna and the monthly plan live on the last slide.
- **The value slide uses real, checkable prices only**: the mentorship alone at £500 a month (£3,000), the weekly live teaching at £150 a month (£900, the Top 1% Academy price in `lib/academy.ts`, though the deck never names the Academy, on his instruction) and the three subject Subject Accelerator at £849. If any of those prices change, change the slide.
- **The three phases use his own wording** from the roadmap he draws for enrolled families (months 0 to 2 build the system, months 3 to 4 grades improve, months 5 to 6 and beyond stay consistent), and the question slides answer the objections families actually raised on his recorded calls from September to 1 December 2026.
- `run-sheet.html` renders to `Strategy-Call-Run-Sheet.pdf`: the call flow with timings, the objection answers, and the open decisions. It is a working document for Waleed, not a client-facing one.
- **Nothing on the site, in the emails or in Stripe was changed for this deck.** The £3,000 offer, the two guarantees, Klarna and the bundled subject classes are what he intends to sell on calls; the site still shows the mentorship at £500 a month. Open decisions are listed on the run sheet's last page.
- Render: `scripts/render-deck.sh content/decks/top-1-mentorship-six-month/deck.html content/decks/top-1-mentorship-six-month/A-Level-Accelerators-Top-1-Mentorship-Six-Month-Deck.pdf` (the script now falls back to Chromium on Linux).

## Top 1% Mentorship deck (13 September 2026, Waleed's brief)

The former Top 1% Study System deck now sells **only the Top 1% Mentorship (£300 a month)**. Waleed no longer sells the Study Series or the Study Accelerator, so every mention of them is gone; the folder was renamed from `study-system/` to `top-1-mentorship/` and the PDF to `A-Level-Accelerators-Top-1-Mentorship-Deck.pdf`. It is 10 slides:

1. **Cover**: eyebrow Top 1% Mentorship, lede framed as working directly with Dr Waleed and "not subject tutoring", chips "Working directly with Dr Waleed" and "Not subject tutoring" (the small-groups and twelve-weeks chips are gone).
2. **At a glance**: What it is "Not subject tutoring"; Format "At least four months" building your systems directly with Dr Waleed; The method "three phases, one system" (no week count); Where it leads "96% get their first choice" with "university offer, and on average a 2 grade increase", in his words.
3. to 5. **The real challenge, the four tiers, who built this**: unchanged, his call.
6. **The three phases**: the old "first four weeks" slide is deleted and the twelve-week arc became Phase 1 Diagnose, Phase 2 Rebuild, Phase 3 Coach with no week ranges, since he uses this slide to explain the phases. Two lines that assumed a weekly group format now say "a check-in on every call" and "set between every call".
7. **Proof**: unchanged.
8. **What one-to-one tutoring really costs (new)**: his standing sales-call comparison, set out as a table with NO mentorship price on it (Waleed, 13 September second pass: the price is saved for the pricing slide). "On average, one-to-one tutoring costs £40 to £50 an hour", then An hour £40 to £50, 2 hours a week £80 to £100, Every month £320 to £400. Beside it: "For one subject" (every other subject costs the same again) and "It all sits in Tier 1, Foundation" (re-teaching content, which isn't what's holding the grade back). Ranges keep the arithmetic true at both ends. On the transcripts he quotes £40 to £60 an hour; the deck uses the £40 to £50 range he gave on 13 September.
9. **Pricing**: one centred mentorship card, "Working directly with Dr Waleed" above "£300 per month" set as ONE line in the same font and size, so it can never read as a one-off £300. Three inclusions only: personalised performance plan, fortnightly calls year-round, priority support between calls (Waleed removed monthly performance reviews, full access to every system and every subject not just one, as confusing next to "not subject tutoring"). No "Invite only · 5 places" flag anywhere in the deck: he talks that through live. "Your first session is risk-free." sits underneath as plain text with the refund line, deliberately weaker than the price card.
10. **Close**: agree your plan on this call, secure one of the five places, first session risk-free.

The old guarantee slide was removed: risk-free now sits on the pricing slide instead, and it carried a "never guarantee a grade" line that his 6 September confidence ruling retired. The closing slide's steps and chips no longer mention the five places either.

## 6 September 2026 update

All three decks gained a "The four tiers" slide (Waleed's diagnostic framework: Foundation, Recall, Application, Exam Mastery, with the grade band each tier caps you at), inserted after "The real challenge" in the study-system deck and after "The method" in the other two, so every deck now carries both the diagnosis component and the four tiers. Decks are 10 slides now. The study-system deck's mentorship price moved from £2,000 a year to £300 a month (Waleed's monthly retention pricing ruling, 6 September 2026, recorded in CLAUDE.md). PDFs re-rendered the same day.

## Study System deck rebuild (6 September 2026, Waleed's brief)

The study-system deck is now **11 slides** and is deliberately EVERGREEN: no cohort start dates anywhere, and no price before the pricing slide (the cover chip and the at-a-glance price tile were removed on his instruction, so pricing is only discussed at the end). Changes in that pass:

- **Cover** carries a white "Your route to results day" card modelled on the homepage hero (`app/page.tsx`): C/D, B, A, A star rungs with the labels where you start, content rebuilt, technique trained, your new grades, plus the 01 Diagnose, 02 Rebuild, 03 Coach chips.
- **Method language is Diagnose, Rebuild, Coach everywhere** (it replaced Build, fix, optimise on the at-a-glance tile and as the three phase names), matching the other two decks' method slide.
- **The four tiers** slide is a stepped pyramid (base Tier 1 widest and palest, apex Tier 4 gold) with the grade band each tier gets you listed alongside, instead of four equal cards.
- **The phases slide** is three full-height cards with four concrete deliverables each plus a "you leave with" line, written so the phases can be explained without hand-waving.
- **Proof** carries 96% first-choice offers, a 2-grade average jump and 1,000+ students, with real quotes from Vernon, Sarah and Furkan (Delicia and Biju came off). **The 96% and 2-grade figures are Waleed's own numbers, supplied 6 September 2026; they are NOT in the approved public proof points, so they stay in this private deck until he confirms the basis.** Note he said 98% on a sales call in the same period: one canonical number is needed everywhere.
- **A guarantee slide** (10) sits between pricing and the close: come to the first session, decide honestly, send one email for a full refund, plus his own line that he will never guarantee a grade.

## The Canva mirror, current state (6 September 2026)

The three CURRENT Canva decks live in the folder **Sales Call Decks** (https://www.canva.com/folder/FAHUcv7IxyM), re-imported from commit 3297df0 with the tier slide and monthly mentorship pricing, then corrected with the fix recipe below (chips on pages 1 and 10, founder caption, and the study deck's page 3 title re-wrap):

- Top 1% Mentorship | Sales Call Deck (10 slides, second pass 13 September 2026): design DAHVGnFv0Wc, open via https://www.canva.com/design/DAHVGnFv0Wc. Imported from commit 8287022, then corrected in Canva: chips on pages 1 and 10 (first pill widened to 272, second chip shifted right 20px; on page 10 the second pill also widened to 212 so "First session risk-free" stays on one line), the page 3 title re-wrap, the founder caption on page 5, and the page 8 table prices re-boxed wider and right-aligned so Canva's wider serif stays inside the card. The first-pass design DAHVGfs5o8M and the old Top 1% Study System deck (DAHUcpaXSec) are in the archive folder. Connector note: edit-design operations need BOTH `element_id` and `locator_id` (same value); the published schema lists only the first, but the server rejects calls without the second.
- Subject Accelerators | Sales Call Deck: design DAHUch3u4hs, edit https://www.canva.com/d/QF56sItPeNs1D80
- Summer Accelerator | Sales Call Deck: design DAHUcsh4yj4, edit https://www.canva.com/d/6ZxgoKaQBkUkflx

Every superseded import (the 24 July corrected trio plus the 17 July duplicates and the PDF test) was moved to the folder "Archive · old deck imports" (FAHUcpZxcZ4), since the connector cannot delete designs. The summer deck still carries the 8 August cohort date throughout; it is out of season and needs a full date-and-offer refresh before summer 2027.

## The Canva mirror (17 July 2026)

Each deck is imported into Waleed's Canva as an editable presentation (one Canva page per slide) via the Canva connector's `import-design-from-url`, pointed at the deck's `raw.githubusercontent.com` URL on this branch. The repo is public, so those URLs are already reachable; never publish a deck to a file-sharing service to manufacture a URL.

To re-import after editing a deck: push first, then import the pushed commit's raw URL. Canva locks per URL, so import a specific commit SHA (or the branch URL) rather than retrying the same one. Every import creates a NEW design; the connector cannot delete, so avoid speculative imports.

Each `<section class="slide">` carries `data-document-role="page"` (plus `data-label`), which is what maps one slide to one Canva page. Keep those attributes on any new slide. The founder photo is embedded as a data URI so the import needs no subresource fetch.

### What Canva's HTML importer does to a design

Learned the hard way, so future sessions do not re-derive it. Canva renders each element as a separate object and does not honour CSS layout faithfully:

- **It flattens flexbox.** Anything relying on `align-items` or on flex blockifying an empty span collapses. Absolute positioning maps reliably, which is why the grade climb, the bar motif and the mark-scheme card are anchored with explicit `left`/`bottom`.
- **It re-bullets `ul`/`li`** regardless of `list-style: none`. Tick rows are plain divs for this reason.
- **It redraws a CSS border as a separate square-cornered frame**, losing `border-radius`; a filled box keeps its radius. The featured pricing card's ring is therefore a filled layer behind the card, not a border.
- **It offsets a text box from its own background shape.** This is unfixable from CSS: padding, fixed height, `line-height` centring and pseudo-elements were all tried, and the label still floats above its pill. The cover and closing slides' fact chips are the one place this shows.
- It does render `::before`/`::after`, but as independently positioned shapes, so pseudo-elements are not an escape hatch.

Net: the import gets 7 of 9 slides right on its own, and the rest is fixed IN CANVA after import with the connector's `read-design` and `edit-design` tools (this pass was done 24 July 2026; all three decks are corrected and committed). The importer's model is actually correct; its renderer top-anchors a label in its box and ignores centring, so the fix is arithmetic, not redesign. The recipe, for any future re-import:

1. `read-design` with `open_transaction: true` on pages 1, 4 and 9 (plus thumbnails of the rest as an audit). Positions print as `pos: top,left`.
2. Chips (cover and close): move each label to pill top + 11 and pill left + 32; move each gold dot to pill top + 14 (left stays pill left + 18). `position_element` does it.
3. Founder caption (page 4): move it to top 461.5 so it clears the photo edge.
4. Watch for font-substitution overflow: Canva's serif runs wider than Georgia, so a single-line title measured at the column edge can slide under a card (Study deck page 3). Fix with `resize_element` to the column width, which re-wraps it, then shift the elements below it down to match.
5. Verify each edit against the returned thumbnail, then `finalize: "commit"`. Commits are irreversible; cancel instead if a thumbnail looks wrong.

**PDF import is worse and is not an option:** it turns every card shadow into a solid block, flattens the dark slides' radial wash into a solid gold disc, and breaks word spacing. Tested 17 July 2026.

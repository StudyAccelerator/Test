# Mark Maps codebook: AQA A-level Biology (7402)

The rulebook every tally follows. One row per question part (more than one row when a part's marks are split). Every mark on the paper gets exactly ONE home, so each paper's rows add up to the paper total (Paper 1: 91, Paper 2: 91, Paper 3: 78).

## 1. The homes a mark can have

| `topic_code` | Meaning |
|---|---|
| a spec section, e.g. `3.2.4` | The mark is earned with the biology of that specification section |
| `MS` | Retired 10 December 2026: maths marks now sit in their topic (see the note below) |
| `PS` | Practical skills |
| `ESSAY` | The Paper 3 synoptic essay (25 marks, never split) |

> **Change of 10 December 2026 (Waleed's instruction).** Maths marks are no longer a home of their own. A mark earned by doing maths keeps mark type `Maths` (the maps shade it teal) but its home is the section the question was set in: `topic_code` is that three-part section and `subtopic_code` the four-part one where there is one, with `context_code` blank. A maths mark whose question is set in no section takes the section of the rest of its question, flagged Home. Everything below that says "MS" now means "mark type Maths, filed under the section the question was set in". The rules for deciding WHETHER a mark is maths are unchanged.

## 2. Spec sections (use the three-part code in `topic_code`; put the four-part code in `subtopic_code` when the spec has one)

- 3.1.1 Monomers and polymers
- 3.1.2 Carbohydrates (includes the Benedict's and iodine tests)
- 3.1.3 Lipids (includes the emulsion test)
- 3.1.4 Proteins: 3.1.4.1 General properties of proteins (includes biuret test) / 3.1.4.2 Many proteins are enzymes
- 3.1.5 Nucleic acids: 3.1.5.1 Structure of DNA and RNA / 3.1.5.2 DNA replication
- 3.1.6 ATP
- 3.1.7 Water
- 3.1.8 Inorganic ions
- 3.2.1 Cell structure: 3.2.1.1 Eukaryotic cells / 3.2.1.2 Prokaryotic cells and viruses / 3.2.1.3 Methods of studying cells (microscopes, magnification and resolution as ideas, cell fractionation and ultracentrifugation)
- 3.2.2 All cells arise from other cells (cell cycle, mitosis, cancer as uncontrolled division, binary fission, viral replication)
- 3.2.3 Transport across cell membranes
- 3.2.4 Cell recognition and the immune system (includes HIV, vaccines, monoclonal antibodies, ELISA)
- 3.3.1 Surface area to volume ratio
- 3.3.2 Gas exchange
- 3.3.3 Digestion and absorption
- 3.3.4 Mass transport: 3.3.4.1 Mass transport in animals (haemoglobin, heart, circulation, tissue fluid, cardiovascular disease data) / 3.3.4.2 Mass transport in plants (xylem, cohesion-tension, phloem, mass flow, tracers and ringing)
- 3.4.1 DNA, genes and chromosomes
- 3.4.2 DNA and protein synthesis (genome and proteome, transcription, translation)
- 3.4.3 Genetic diversity can arise as a result of mutation or during meiosis
- 3.4.4 Genetic diversity and adaptation (natural selection, directional and stabilising selection)
- 3.4.5 Species and taxonomy
- 3.4.6 Biodiversity within a community (species richness, index of diversity as an idea, farming and conservation)
- 3.4.7 Investigating diversity
- 3.5.1 Photosynthesis
- 3.5.2 Respiration
- 3.5.3 Energy and ecosystems
- 3.5.4 Nutrient cycles
- 3.6.1 Stimuli and response: 3.6.1.1 Survival and response (taxes, kineses, tropisms, IAA, reflex) / 3.6.1.2 Receptors (Pacinian corpuscle, retina) / 3.6.1.3 Control of heart rate
- 3.6.2 Nervous coordination: 3.6.2.1 Nerve impulses / 3.6.2.2 Synaptic transmission
- 3.6.3 Skeletal muscles
- 3.6.4 Homeostasis: 3.6.4.1 Principles and negative feedback / 3.6.4.2 Control of blood glucose / 3.6.4.3 Control of blood water potential
- 3.7.1 Inheritance
- 3.7.2 Populations (gene pool, allele frequency, Hardy-Weinberg as an idea)
- 3.7.3 Evolution may lead to speciation
- 3.7.4 Populations in ecosystems (includes succession, conservation, and the sampling methods: quadrats, transects, mark-release-recapture)
- 3.8.1 Alteration of the sequence of bases in DNA (gene mutations)
- 3.8.2 Gene expression: 3.8.2.1 Most of a cell's DNA is not translated (stem cells) / 3.8.2.2 Regulation of transcription and translation (transcription factors, oestrogen, epigenetics, RNAi) / 3.8.2.3 Gene expression and cancer
- 3.8.3 Using genome projects
- 3.8.4 Gene technologies: 3.8.4.1 Recombinant DNA technology (includes PCR, vectors, gene therapy) / 3.8.4.2 Medical diagnosis (DNA probes, screening) / 3.8.4.3 Genetic fingerprinting (VNTRs, gel electrophoresis)

When unsure which section a point of biology sits in, check the specification text rather than guessing.

## 3. `mark_type`: what kind of mark it is

| `mark_type` | Use when | Filed under |
|---|---|---|
| `Knowledge` | The mark is earned by recalling, explaining or applying biology (AO1 and most AO2) | the spec section of that biology |
| `Data` | The mark is earned by reading, describing, interpreting or judging data, results or a claim (most AO3 that is not maths or method), including "evaluate this conclusion" points such as correlation is not causation, small sample, only tested on mice | the spec section the data is about (the context), so it still has a topic home |
| `Maths` | The mark is earned by doing maths | `MS`, with the context section in `context_code` |
| `Practical` | The mark is earned by knowing how to do, design or improve an experiment | `PS`, with the context section in `context_code` |
| `Essay` | Paper 3 essay | `ESSAY` |

### Maths (`MS`) is:
- any calculation: percentage, percentage change, ratio, rate, mean, median, magnification or actual size, standard form, unit conversion, area or volume, substituting into or rearranging an equation (including Hardy-Weinberg, index of diversity, mitotic index, cardiac output, pulmonary ventilation, water potential, net productivity, efficiency, Q10)
- plotting or drawing a graph, choosing scales, drawing a tangent, reading a value off a graph when the mark is for the number
- statistics: choosing a test, null hypothesis, P values, standard deviation, standard error or confidence-interval overlap, significance
- uncertainty and percentage error calculations

It is NOT maths when the mark is for describing a trend in words (that is `Data`), or for working out genotypes, phenotype ratios or probabilities from a genetic cross (that is `Knowledge` in 3.7.1).

### Practical (`PS`) is:
- carrying out a required practical or other bench or field technique that the spec does not teach as content in a numbered section: dilution series, calibration curves and colorimeters, root tip squash preparation and staining, aseptic technique, dissection, chromatography, dehydrogenase (DCPIP/redox indicator) method, respirometers, potometers, choice chambers and mazes
- experimental design: independent, dependent and control variables, control experiments, repeats, sample size and random selection as part of a plan
- why a step in a described method is done (for example why a buffer, why leave to equilibrate, why the same volume)
- apparatus and measurement choices, precision, sources of error, improvements to a method
- safety, ethics of a method, designing a results table

Put the required practical number in `skill_note` when one applies (RP1 enzymes rate, RP2 root tip squash, RP3 dilution series and water potential, RP4 membrane permeability, RP5 dissection, RP6 aseptic technique and antimicrobials, RP7 chromatography of pigments, RP8 dehydrogenase in chloroplasts, RP9 respiration rate in single-celled organisms, RP10 animal movement, RP11 glucose calibration curve, RP12 species distribution).

It is NOT practical when the technique is taught as content in a numbered section. These stay with their section as `Knowledge`: biochemical tests (3.1.2, 3.1.3, 3.1.4.1), microscopy principles and cell fractionation (3.2.1.3), ELISA and monoclonal antibodies (3.2.4), sampling with quadrats, transects and mark-release-recapture (3.7.4), PCR, gel electrophoresis, DNA probes and genetic fingerprinting (3.8.4). Judging whether a conclusion follows from results is `Data`, not `Practical`.

## 4. Splitting marks (the synoptic rule)

1. Give each numbered marking point in the mark scheme a home using sections 1 to 3. Alternatives joined by OR count as one point.
2. If all the points share a home and a mark type, the part is one row.
3. If the points have different homes, write one row per home and share the part's marks between them. A row holds one `mark_type`, so Knowledge points and Data points in the same section are two rows.
4. When the mark scheme lists more points than marks ("3 max" from 5 points), share the marks by the largest-remainder method:
   - each home's exact share is marks x (its points / all points);
   - give each home the whole-number part of its share;
   - hand out the marks still left one at a time, to the home with the largest fraction left over;
   - a tie goes to the home with more points, then to the home whose point comes first in the mark scheme.
   Worked example: 3 marks from 4 points, three in home A and one in home B. Shares are 2.25 and 0.75. Whole parts give A 2, B 0. The one mark left goes to B (0.75 beats 0.25). Result: A 2, B 1.
   Ignore any sub-caps the mark scheme sets inside the part ("max 2 for the description"). Flag the row only when the sharing changed an allocation, that is when a home got fewer marks than it has points.
5. A single marking point that needs two sections at once goes to the section the question is mainly set in. Set `flag` to Y and name the other section.
6. Whole marks only. The rows of a part must add up to `part_marks`.

### Rulings on recurring cases

- Statistics points inside an "evaluate" answer (overlap of standard deviations, P values, no statistical test done) are `MS`, not `Data`.
- "Why was this step done" in a described method stays `PS` even when the answer is topic biology. Flag it and name the topic.
- Data with no home in the specification (an unfamiliar drug, organism or disease) goes to the nearest section. Flag it and name the alternative.
- A respirometer used with larger organisms has no required practical number. Leave the RP number out.
- A question discounted by the board (every candidate given the mark) is filed by the content it was written to test. Flag it.
- A section outside the ones a paper is set on (for example 3.1.6 on Paper 2) is allowed when the marking point really is that biology. The build flags these automatically.
- A graph whose plotted values have to be worked out from biology first: the marks for building the graph (axes, scales, plotting, line) are `MS`; the marks for getting the values right are `Knowledge` in the topic.
- Judging a study or trial that the question describes (who was tested, sample size, no control group, side effects, how far the result can be trusted) is `Data` in the topic the study is about. Designing, changing or improving a method yourself is `PS`.
- Keeping conditions comparable inside a technique that a numbered section teaches (for example repeating mark-release-recapture the same way each year) stays with that section, not `PS`.
- ATP: a point about ATP being used in a process stays with that process's section (active transport in 3.2.3, muscle contraction in 3.6.3). A point about what ATP is, or that respiration supplies it, is 3.1.6. A point about how ATP is made (oxidative phosphorylation, chemiosmosis) is 3.5.1 or 3.5.2.
- A practical on a paper that does not examine its required practical: give the RP number only when the method really is that practical; otherwise describe it in words.
- In the essay row, separate the section codes in `basis` with spaces.

## 5. The essay

The Paper 3 essay is one row: `topic_code` ESSAY, `mark_type` Essay, 25 marks. Students choose their own content, so the marks are not shared between topics. `part` is the question number, `ao` is `13xAO1,12xAO2`. In `basis` list the spec section codes the mark scheme names as creditable for each title (codes only).

## 6. Flags

Set `flag` to Y and give a short `flag_reason` whenever you were not sure: two sections both fit, Knowledge versus Data, Maths versus topic, Practical versus topic, a figure you could not read, text missing from a copyright-redacted paper. Name the alternative you rejected. Never pick quietly.

Every flagged row also gets a `flag_level`:

| `flag_level` | Meaning | What an auditor does |
|---|---|---|
| `Home` | The rejected alternative is a different home (another three-part section, or MS or PS versus a topic). If the auditor disagrees, a mark moves on the map. | Check these first |
| `Detail` | The home is the same either way. Only the mark type (Knowledge versus Data), the sub-section, the context code or a note was in doubt, or a redacted figure was classified from the mark scheme with the home not in doubt. | Optional |

## 7. Columns of the raw file

`series, paper, question, part, part_marks, alloc_marks, mark_type, topic_code, subtopic_code, context_code, ao, skill_note, basis, flag, flag_level, flag_reason`

- `series`: e.g. June 2023. `paper`: 1, 2 or 3. `question`: 01. `part`: 01.1 (use the question number alone when it has no parts).
- `part_marks`: marks for the whole part. `alloc_marks`: marks in this row.
- `topic_code`: three-part section, or MS, PS, ESSAY. `subtopic_code`: four-part section or blank.
- `context_code`: required for MS and PS rows (most specific section the question is set in, or `none`); blank otherwise.
- `ao`: the assessment objectives exactly as the mark scheme's Mark column gives them for the part, e.g. `2xAO1` or `1xAO1,2xAO2`. The build counts these once per part to report each paper's AO split.
- `skill_note`: for MS the kind of maths (percentage, ratio, rate, magnification, mean, standard form, units, graph plot, graph read, statistics SD, statistics test, equation name); for PS the kind of practical (RP number and name, controls, variables, method step, apparatus, error or improvement, safety, table). Blank otherwise.
- `basis`: ten words or fewer, in your own words, naming what is tested (for example "antibody structure and function"). Never copy question or mark-scheme wording.
- `flag`: Y or blank. `flag_level`: Home or Detail on flagged rows, blank otherwise. `flag_reason`: see section 6.

## 8. Known soft spot

Knowledge versus Data is the least consistent column between raters. It never changes a mark's home, so the maps and rankings do not depend on it. The PDF therefore reports each paper's AO1, AO2 and AO3 split straight from the mark scheme instead of a Data count.

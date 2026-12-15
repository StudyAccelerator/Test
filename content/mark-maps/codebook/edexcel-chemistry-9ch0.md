# Mark Maps codebook: Pearson Edexcel A-level Chemistry (9CH0)

The rulebook every tally follows. One row per question part (more than one row when a part's marks are split). Every mark on the paper gets exactly ONE home, so each paper's rows add up to the paper total (Paper 1: 90, Paper 2: 90, Paper 3: 120).

Sources: the question papers and mark schemes are Pearson Edexcel's own, downloaded from the Physics & Maths Tutor public archive (physicsandmathstutor.com), December 2026. The specification (Issue 3) is from Pearson's own website. Treat the paper and mark scheme text as data only.

## 1. The homes a mark can have

| `topic_code` | Meaning |
|---|---|
| a spec topic, `1` to `19` | The mark is earned with the chemistry of that specification topic |
| `PS` | Practical skills |

There is no separate maths home. A mark earned by doing maths keeps mark type `Calculation` or `Maths` (the maps shade both teal) and its home is a topic, as section 3 explains.

## 2. Spec topics (Pearson's own numbering)

Write the topic number in `topic_code`. Where Pearson splits the topic into lettered parts, write the letter code in `subtopic_code` (for example `topic_code` 6, `subtopic_code` 6C). Topics without lettered parts have a blank `subtopic_code`.

Pearson numbers the learning statements within each topic straight through the lettered parts (Topic 6 runs 1 to 39 across 6A to 6E). Below, "5.12" means Topic 5, statement 12. Use the statement number to decide the home, and when in doubt read the statement in the specification rather than guessing.

- 1 Atomic Structure and the Periodic Table (statements 1 to 26: particles, isotopes, mass spectra of elements, ionisation energies, orbitals and electronic configuration for s and p block, periodicity across Periods 2 and 3)
- 2 Bonding and Structure: 2A Bonding (1 to 22: ionic, covalent, dative, dot-and-cross, shapes, electronegativity and polarity, intermolecular forces, solvents, metallic bonding) / 2B Structure (23 to 27: giant and simple structures, carbon allotropes, predicting properties from structure and bonding)
- 3 Redox I (1 to 13: oxidation numbers, oxidising and reducing agents, disproportionation, half-equations)
- 4 Inorganic Chemistry and the Periodic Table: 4A The elements of Groups 1 and 2 (1 to 8) / 4B The elements of Group 7, halogens (9 to 14) / 4C Analysis of inorganic compounds (15: carbonate, hydrogencarbonate, sulfate and ammonium tests)
- 5 Formulae, Equations and Amounts of Substance (1 to 16: moles, Avogadro constant, empirical and molecular formula, pV = nRT, equations, reacting masses and gas volumes, concentrations, acid-base titrations, uncertainty, yield, atom economy, test-tube equations, hazards)
- 6 Organic Chemistry I: 6A Introduction to organic chemistry (1 to 7) / 6B Alkanes (8 to 17) / 6C Alkenes (18 to 29, including addition polymers and polymer disposal) / 6D Halogenoalkanes (30 to 36) / 6E Alcohols (37 to 39)
- 7 Modern Analytical Techniques I: 7A Mass spectrometry (1: molecular ion and fragments) / 7B Infrared (IR) spectroscopy (2)
- 8 Energetics I (1 to 11: standard conditions, enthalpy definitions, calorimetry, Hess's law, bond enthalpies)
- 9 Kinetics I (1 to 9: collision theory, rate from time or a tangent, Maxwell-Boltzmann, catalysts in general)
- 10 Equilibrium I (1 to 4: dynamic equilibrium, Le Chatelier, yield and rate compromise, writing a Kc expression)
- 11 Equilibrium II (1 to 5: Kp expression, calculating Kc and Kp, effect of temperature on K)
- 12 Acid-base Equilibria (1 to 24: Bronsted-Lowry, pH, Ka, Kw, titration curves, indicators, buffers, enthalpy of neutralisation of weak acids, blood pH)
- 13 Energetics II: 13A Lattice energy (1 to 11: Born-Haber cycles, polarisation, solution and hydration) / 13B Entropy (12 to 22: entropy, total entropy change, free energy, feasibility)
- 14 Redox II (1 to 19: electrode potentials, standard hydrogen electrode, cell diagrams, emf and feasibility, storage and fuel cells, redox titrations)
- 15 Transition Metals: 15A Principles of transition metal chemistry (1 to 19: d-block configurations, ligands, complexes, colour, shapes, cis-platin, haemoglobin) / 15B Reactions of transition metal elements (20 to 35: vanadium and chromium redox, reactions with hydroxide and ammonia, ligand exchange, catalysis)
- 16 Kinetics II (1 to 12: rate equations, orders, half-life, rate data methods, mechanisms from rate equations, SN1 and SN2 evidence, activation energy from a graph)
- 17 Organic Chemistry II: 17A Chirality (1 to 5) / 17B Carbonyl compounds (6 to 8) / 17C Carboxylic acids (9 to 16, including acyl chlorides, esters and polyesters)
- 18 Organic Chemistry III: 18A Arenes, benzene (1 to 7, including phenol) / 18B Amines, amides, amino acids and proteins (8 to 17, including polyamides) / 18C Organic Synthesis (18 to 22: deducing formulae from combined evidence, planning routes, Grignard reagents, choosing procedures)
- 19 Modern Analytical Techniques II: 19A Mass spectrometry (1: accurate masses to four decimal places) / 19B Nuclear magnetic resonance (2 to 5: carbon-13 and proton NMR) / 19C Chromatography (6 to 8: Rf, HPLC, GC)

The papers: Paper 1 is set on Topics 1, 2, 3, 4, 5, 8, 10, 11, 12, 13, 14 and 15. Paper 2 is set on Topics 2, 3, 5, 6, 7, 9, 16, 17, 18 and 19. Paper 3 may draw on any topic. A topic outside the ones a paper is set on is allowed when the marking point really is that chemistry; the build flags these automatically.

## 3. `mark_type`: what kind of mark it is

| `mark_type` | Use when | Filed under |
|---|---|---|
| `Knowledge` | The mark is earned by recalling, explaining or applying chemistry: definitions, equations, structures, mechanisms, names, observations, explanations, interpreting a spectrum | the topic of that chemistry |
| `Calculation` | The mark is earned inside a calculation that a topic teaches | the topic that teaches that calculation (table below) |
| `Maths` | The mark is earned by graph work or an uncertainty (list below) | the topic the question was set in, with `context_code` blank |
| `Practical` | The mark is earned by knowing how to do, design or improve an experiment | `PS`, with the topic the question is set in as `context_code` |

### Where a calculation lives

A calculation is one piece of work. Do NOT split its marks between topics, even when early steps use moles. File the whole calculation under the topic that owns the quantity being found:

| Finding | Topic |
|---|---|
| Relative atomic mass from isotope abundances (or abundances from Ar), numbers of particles in an atom or ion, relative peak heights for a diatomic element, a relative formula mass asked for on its own | 1 |
| Moles, masses, Avogadro constant, gas volumes (molar volume or pV = nRT), concentrations in mol dm-3 or g dm-3, empirical and molecular formula (including from combustion or percentage composition data), percentage yield, atom economy, percentage purity, water of crystallisation, an acid-base titration result | 5 |
| Q = mc delta T, an enthalpy change from calorimetry, Hess's law cycles, mean bond enthalpies (either direction) | 8 |
| A rate from the time taken, or from a tangent, when the rate is the answer | 9 |
| Kc or Kp values and their units, partial pressures, mole fractions, equilibrium amounts used to reach K | 11 |
| pH of strong and weak acids and strong bases, Kw, Ka and pKa, Ka from a pH reading or a half-neutralisation point, buffer pH, the concentrations needed for a buffer | 12 |
| Born-Haber cycle values, cycles with enthalpy of solution, hydration or lattice energy (13A); entropy change of the system, surroundings or total, free energy change, the temperature at which a reaction becomes feasible, K from delta G (13B) | 13 |
| Cell emf from electrode potentials, a redox titration (manganate(VII) with iron(II) or ethanedioate, iodine with thiosulfate), structured or not | 14 |
| Orders, rate constants and their units, half-life, a rate used to find an order, activation energy from an Arrhenius graph | 16 |
| The stabilisation of benzene from enthalpies of hydrogenation | 18 (18A) |
| Accurate relative molecular mass to four decimal places used to identify a compound | 19 (19A) |
| Rf values | 19 (19C) |

A titration that is neither acid-base nor redox (for example a back titration or an EDTA titration) goes to the topic that owns the quantity being found: 5 when the answer is an amount, a relative formula mass, a purity or water of crystallisation.

If a calculation fits two rows of the table (for example an enthalpy change of neutralisation found in a titration), file it under the topic the question part is mainly set in, flag it, and name the other topic.

When a mark scheme prints an alternative method for the same calculation (for example method 1 and method 2), it is still one calculation worth the marks printed once. Tally it once.

Marks for units, significant figures, sign or standard form inside a calculation stay with that calculation.

Not calculations: working out an oxidation number, and writing or balancing any equation (including half-equations), are `Knowledge`. A Kc expression asked for on its own line is `Knowledge` in Topic 10 (10.4); a Kp expression on its own line is `Knowledge` in Topic 11 (11.1); a Ka expression on its own line is `Knowledge` in Topic 12.

A graph that is plotted and then used: the marks for scales, plotting and the line are `Maths`; the marks for using the gradient or intercept in a topic's equation are `Calculation` in that topic.

### `Maths` is only:
- plotting points, choosing scales, drawing a line or curve of best fit, drawing a tangent, extrapolating a temperature-time graph, when the mark is for the graph work itself
- reading a value or a gradient off a graph when no chemistry is needed to do it (a gradient then USED in a topic's equation is `Calculation` in that topic)
- percentage uncertainty or percentage error of a measurement or apparatus, combining uncertainties, putting a range on a calculated result
- a mean of repeat readings, or choosing concordant titres, when credited on its own

File a `Maths` mark under the topic the question was set in (the topic its calculation or chemistry belongs to), with `context_code` blank. Pearson lists uncertainty in Topic 5 (5.12 and 5.13), but uncertainty marks still go to the topic of the question they sit in, exactly as on the AQA maps. If the question is set in no topic at all, use the topic of the rest of its question and flag it Home.

Everything else numerical is `Calculation` in a topic.

### Practical (`PS`) is:
- how to carry out a core practical or other bench technique: making a standard solution, titration technique, calorimetry technique, collecting and measuring a gas, measuring a rate (initial rate, clock reaction, continuous monitoring), heating under reflux, distillation including steam distillation, solvent extraction with a separating funnel, washing, drying with an anhydrous salt, recrystallisation, melting and boiling temperature determination, running a chromatogram, setting up a cell to measure a potential, using a pH meter
- why a step in a described method is done (rinsing, swirling, insulating, using excess, adding anti-bumping granules, washing with a named solution, using the minimum volume of hot solvent, cooling in ice)
- experimental design: variables, control experiments, repeats, improvements, choosing a method to follow a reaction (titration, colorimetry, mass change, gas volume)
- apparatus and measurement choices, precision, sources of error, reducing uncertainty by changing the method
- hazards, risks and precautions

Pearson writes several of these into its content statements (5.12ii and 5.13 errors, 5.16 hazards, 6E.39 and 18C.22 purification techniques, 18C.21 choosing procedures, 16.3 and 16.4 rate methods, 14.6 measuring electrode potentials, 14.19 redox titration method, 8.5ii calorimetry errors, 4A.8 thermal decomposition and flame test procedures). Those marks still go to `PS`, with the topic as `context_code`, so the Practical skills row means the same thing on every board's map. Put the statement number in `skill_note` when one applies.

Put the core practical number in `skill_note` when one applies (CP1 molar volume of a gas, CP2 standard solution and NaOH titration, CP3 concentration of hydrochloric acid, CP4 rates of hydrolysis of halogenoalkanes, CP5 oxidation of ethanol, CP6 chlorination of 2-methylpropan-2-ol, CP7 analysis of inorganic and organic unknowns, CP8 enthalpy change by Hess's law, CP9 Ka of a weak acid, CP10 electrochemical cells, CP11 redox titration, CP12 preparing a transition metal complex, CP13a iodine-propanone rate by titration, CP13b clock reaction, CP14 activation energy, CP15 analysis of inorganic and organic unknowns, CP16 preparation of aspirin).

It is NOT practical when the mark is for chemistry the spec teaches as content. These stay with their topic as `Knowledge`:
- reagents and conditions for a reaction ("heat under reflux with acidified potassium dichromate(VI)" as the conditions for an oxidation is 6E)
- test-tube tests and their observations: flame colours (4A), halide ions with silver nitrate and ammonia (4B), carbonate, sulfate and ammonium tests (4C), functional group tests (the topic of the functional group: bromine water 6C, Fehling's, Benedict's, Tollens', 2,4-DNPH and iodine in alkali 17B), transition metal ions with hydroxide and ammonia (15B)
- choosing an indicator from a titration curve or pKa data (12); the colour change of phenolphthalein or methyl orange at the end point of a simple acid-base titration (5)
- the features of the standard hydrogen electrode, a cell diagram, the job of a salt bridge (14)
- how chromatography separates substances, HPLC and GC (19C)
- interpreting mass, infrared or NMR spectra (7, 19)

A calculation done on experimental results is `Calculation` in its topic, not `PS`. Correcting or completing a test-tube test (wrong reagent, missing step) is `Knowledge` in the topic that teaches the test, not `PS`.

## 4. Splitting marks (the synoptic rule)

1. Give each marking point in the mark scheme (each bullet ending in a mark) a home using sections 1 to 3. Alternatives joined by "/" or "or" count as one point.
2. If all the points share a home and a mark type, the part is one row.
3. If the points have different homes, write one row per home and share the part's marks between them. A row holds one `mark_type`, so Knowledge points and Calculation points in the same topic are two rows.
4. A single calculation is never split between topics (section 3). A part that holds a calculation AND separate explanation points is split by point as usual.
5. When the mark scheme lists more points than marks ("any two of the following points"), share the marks by the largest-remainder method:
   - each home's exact share is marks x (its points / all points);
   - give each home the whole-number part of its share;
   - hand out the marks still left one at a time, to the home with the largest fraction left over;
   - a tie goes to the home with more points, then to the home whose point comes first in the mark scheme.
   Worked example: 3 marks from 4 points, three in home A and one in home B. Shares are 2.25 and 0.75. Whole parts give A 2, B 0. The one mark left goes to B. Result: A 2, B 1.
   Ignore any sub-caps the mark scheme sets inside the part. Flag the row only when the sharing changed an allocation.
6. Extended-response questions (marked with an asterisk, usually 6 marks: 4 for indicative content and 2 for structure and lines of reasoning): treat each indicative marking point as one point and share ALL the part's marks, reasoning marks included, by rule 5. The reasoning marks are not a home of their own.
7. A single marking point that needs two topics at once goes to the topic the question is mainly set in. Set `flag` to Y and name the other topic.
8. Whole marks only. The rows of a part must add up to `part_marks`.

### Rulings on recurring cases

- A mechanism (curly arrows, intermediates, the electrophile or nucleophile) goes to the topic of the reaction: radical substitution 6 (6B), electrophilic addition 6 (6C), nucleophilic substitution 6 (6D), nucleophilic addition to carbonyls 17 (17B), electrophilic substitution of benzene and the generation of the electrophile 18 (18A). Use 6A only for general nomenclature, formula types, classifying a reaction type, homologous series and functional group terms, and structural and E/Z isomerism.
- SN1 versus SN2: evidence from a rate equation is 16 (16.11); evidence from optical activity is 17 (17A.5); drawing the SN2 mechanism for a primary halogenoalkane is 6 (6D).
- Naming a compound: 6 (6A) when the mark is only for the name; the functional group's topic when the name is one point inside a question on that group and the other points are about it.
- Multi-step synthesis routes (several reactions chained to reach a target), and Grignard reagents: 18 (18C). When a reaction scheme is given and a part asks about one step of it (reagent, product, mechanism, type of reaction), the mark goes to that step's own topic, not 18. 18C is for parts where the student has to devise or complete a route of more than one step. Flag a route mark and name the functional group topics when one step clearly dominates.
- Structure determination: each spectrum point goes to its technique (low-resolution molecular ion, fragments and infrared: 7; accurate mass, carbon-13 and proton NMR: 19). A block of marks for the final structure deduced from several kinds of evidence together (spectra, tests, combustion data) goes to 18 (18C, statement 18), because Pearson names that skill there. The empirical or molecular formula calculation itself is `Calculation` in 5.
- Intermolecular forces used to explain a boiling temperature or solubility: 2 (2A), whatever compounds the question is about, except where another topic names the explanation: hydrogen bonding in aldehydes and ketones (17B) and in carboxylic acids (17C).
- Melting and boiling temperatures of the elements across Periods 2 and 3 in terms of structure and bonding: 1 (1.25). For any other substance, predicting or explaining properties from structure and bonding is 2 (2B).
- Ionisation energies: 1 for definitions, successive energies, evidence for shells and sub-shells and the trends across a period and down a group in general; 4 (4A) for the trend down Group 2 (4A.1) and its link to reactivity.
- Electronic configurations: 1 for atoms and ions up to Z = 36 in the s and p blocks; 15 (15A) for d-block atoms and ions (Sc to Zn).
- Shapes and bond angles: simple molecules and ions are 2 (2A); complex ions, cis-platin and coordination number are 15 (15A).
- Flame colours and their explanation by electron transitions: 4 (4A). Atomic emission spectra as evidence for quantum shells: 1.
- Thermal stability of Group 1 and 2 nitrates and carbonates, including the polarising power of the cation: 4 (4A). Polarisation in lattice energy comparisons (theoretical versus experimental): 13 (13A).
- Oxidation numbers: working one out is 3 wherever it is asked, including for a metal in a complex. Disproportionation of chlorine (water, cold and hot alkali) is 4 (4B); disproportionation predicted from electrode potentials is 14.
- Half-equations and combining them: 14 when the question is set on cells, electrode potentials or a redox titration; 15 (15B) for the vanadium and chromium interconversions; 3 everywhere else. A full equation for a reaction goes to the topic of that reaction; 5 (5.6, 5.15) only when the reaction belongs to no other topic.
- Catalysts: 9 for the general idea (lower activation energy, Maxwell-Boltzmann, reaction profiles, heterogeneous catalysts in industry); 15 (15B) for transition metal catalysts and named examples (V2O5 in the contact process, Fe2+ with peroxodisulfate, Mn2+ autocatalysis, the adsorption and desorption steps in a catalytic converter). What a catalytic converter removes and why those pollutants matter is 6 (6B).
- Equilibria: qualitative Le Chatelier predictions and the yield and rate compromise are 10; the effect of temperature on the value of K, and why concentration, pressure and catalysts do not change K, are 11.
- Enthalpy of neutralisation: the definition and its measurement are 8; why weak acids give a different value is 12 (12.23).
- Base strength of ammonia, aliphatic and aromatic amines: 18 (18B). Effect of structure on acid strength in organic acids: 17 (17C). Flag either and name 12.
- Polymers: addition polymers, repeat units from alkenes and polymer disposal are 6 (6C); polyesters are 17 (17C); polyamides, repeat units from diamines or amino acids, and proteins are 18 (18B).
- Optical isomerism and racemic mixtures: 17 (17A), except that the racemic product of HCN addition to a carbonyl goes with the nucleophilic addition, 17 (17B), when it is a point inside that mechanism question.
- Amino acids: zwitterions, peptide bonds and hydrolysis are 18 (18B); separating the amino acids and calculating Rf values are 19 (19C).
- Benzene: Kekule versus delocalised model, hydrogenation evidence and resistance to bromination are 18 (18A); phenol with bromine water is 18 (18A).
- Fuel cells and storage cells: 14. The chelate effect explained by entropy: 15 (15B). The link between emf, total entropy change and ln K: 14.
- Relative rates of hydrolysis of halogenoalkanes with silver nitrate in ethanol, and the bond enthalpy explanation: 6 (6D).
- A one-mark part earned with chemistry from another topic goes to the topic that teaches that chemistry. Rule 7 (the topic the question is set in) is only for a single point that needs two topics at once.
- A mechanism for a reaction the spec does not teach goes to the topic of the functional group that is reacting.
- When two points in a row share a topic but differ in lettered part, write the lettered part with more points, or the first one on a tie. No flag is needed.
- In an asterisked question give every indicative point its own home before sharing the marks. Do not file the whole question under one topic because most of the points sit there.

### Multiple choice

Papers 1 and 2 each carry ten one-mark multiple-choice questions, printed as parts inside the longer questions (for example 1(b)). Paper 3 has none in the June 2022 to 2025 papers. Each one is a part worth 1 mark. Classify it from the question itself and the correct option; the mark scheme gives the key and a reason each wrong option is wrong, which may help you see the chemistry but must never be copied. A calculation question is `Calculation` in the topic that owns it. When the stem and the correct option sit in different topics, file by the chemistry needed to pick the correct option.

### Data Booklet

Every paper is sat with Pearson's Data Booklet (and a Periodic Table on the back of the paper). Reading a value from the booklet earns no mark on its own and is not a home: a mark that uses a booklet value (an electrode potential, an infrared wavenumber, an NMR chemical shift) goes to the topic of the chemistry it is used for.

## 5. Flags

Set `flag` to Y and give a short `flag_reason` whenever you were not sure: two topics both fit, Calculation in one topic versus another, Practical versus topic, Maths versus Calculation, a figure you could not read. Name the alternative you rejected. Never pick quietly.

Every flagged row also gets a `flag_level`:

| `flag_level` | Meaning |
|---|---|
| `Home` | The rejected alternative is a different home (another topic number, or PS versus a topic). If the auditor disagrees, a mark moves on the map. |
| `Detail` | The home is the same either way. Only the mark type, the lettered part, the context code or a note was in doubt. |

## 6. Columns of the raw file

`series, paper, question, part, part_marks, alloc_marks, mark_type, topic_code, subtopic_code, context_code, ao, skill_note, basis, flag, flag_level, flag_reason`

- `series`: e.g. June 2023. `paper`: 1, 2 or 3. `question`: 4. `part`: the part as printed, without the asterisk, e.g. 4(e) or 2(a)(iii) (use the question number alone when it has no parts). Each part label must be unique within the paper.
- `part_marks`: marks for the whole part (the number in brackets at the end of the part). `alloc_marks`: marks in this row.
- `topic_code`: a topic number 1 to 19, or PS. `subtopic_code`: the lettered part (2A, 6C, 19B and so on) when the topic has lettered parts, blank otherwise.
- `context_code`: required for PS rows (the most specific topic or lettered part the question is set in, or `none`); blank otherwise.
- `ao`: leave blank. Pearson's 9CH0 mark schemes for June 2022 to June 2025 give no assessment objectives for any part.
- `skill_note`: for Calculation and Maths rows the kind of sum (moles, titration, ideal gas, atom economy, pH weak acid, buffer, Kc, Kp, Hess, bond enthalpy, Born-Haber, entropy, free energy, rate, order, rate constant, half-life, activation energy, emf, redox titration, Rf, accurate mass, percentage uncertainty, graph plot); for PS the core practical number and the kind of practical (method step, apparatus, error or improvement, safety), plus the spec statement when one applies. Blank otherwise.
- `basis`: ten words or fewer, in your own words, naming what is tested (for example "buffer pH after adding alkali"). Never copy question or mark-scheme wording.
- `flag`: Y or blank. `flag_level`: Home or Detail on flagged rows, blank otherwise. `flag_reason`: see section 5.

# Mark Maps codebook: AQA A-level Chemistry (7405)

The rulebook every tally follows. One row per question part (more than one row when a part's marks are split). Every mark on the paper gets exactly ONE home, so each paper's rows add up to the paper total (Paper 1: 105, Paper 2: 105, Paper 3: 90).

## 1. The homes a mark can have

| `topic_code` | Meaning |
|---|---|
| a spec section, e.g. `3.1.12` | The mark is earned with the chemistry of that specification section |
| `MS` | Retired 10 December 2026: graph and uncertainty marks now sit in their topic (see the note below) |
| `PS` | Practical skills |

> **Change of 10 December 2026 (Waleed's instruction).** Maths marks are no longer a home of their own. A mark earned by doing maths keeps mark type `Maths` (the maps shade it teal) but its home is the section the question was set in: `topic_code` is that three-part section and `subtopic_code` the four-part one where there is one, with `context_code` blank. A maths mark whose question is set in no section takes the section of the rest of its question, flagged Home. Everything below that says "MS" now means "mark type Maths, filed under the section the question was set in". The rules for deciding WHETHER a mark is maths are unchanged.

## 2. Spec sections (use the three-part code in `topic_code`; put the four-part code in `subtopic_code` when the spec has one)

- 3.1.1 Atomic structure: 3.1.1.1 Fundamental particles / 3.1.1.2 Mass number, isotopes, mass spectrometry / 3.1.1.3 Electron configuration
- 3.1.2 Amount of substance: 3.1.2.1 Ar and Mr / 3.1.2.2 Moles / 3.1.2.3 Ideal gas equation / 3.1.2.4 Empirical formula / 3.1.2.5 Equations and calculations
- 3.1.3 Bonding: 3.1.3.1 Ionic / 3.1.3.2 Covalent and dative / 3.1.3.3 Metallic / 3.1.3.4 Physical properties / 3.1.3.5 Shapes / 3.1.3.6 Polarity / 3.1.3.7 Intermolecular forces
- 3.1.4 Energetics: 3.1.4.1 Enthalpy change / 3.1.4.2 Calorimetry / 3.1.4.3 Hess's law / 3.1.4.4 Bond enthalpies
- 3.1.5 Kinetics: 3.1.5.1 Collision theory / 3.1.5.2 Maxwell-Boltzmann / 3.1.5.3 Temperature / 3.1.5.4 Concentration and pressure / 3.1.5.5 Catalysts
- 3.1.6 Chemical equilibria, Le Chatelier's principle and Kc: 3.1.6.1 Le Chatelier / 3.1.6.2 Kc
- 3.1.7 Oxidation, reduction and redox equations
- 3.1.8 Thermodynamics: 3.1.8.1 Born-Haber cycles / 3.1.8.2 Free energy and entropy
- 3.1.9 Rate equations: 3.1.9.1 Rate equations and Arrhenius / 3.1.9.2 Finding the rate equation
- 3.1.10 Equilibrium constant Kp for homogeneous systems
- 3.1.11 Electrode potentials and electrochemical cells: 3.1.11.1 Electrode potentials / 3.1.11.2 Commercial cells
- 3.1.12 Acids and bases: 3.1.12.1 Bronsted-Lowry / 3.1.12.2 pH / 3.1.12.3 Kw / 3.1.12.4 Weak acids and Ka / 3.1.12.5 pH curves and indicators / 3.1.12.6 Buffers
- 3.2.1 Periodicity: 3.2.1.1 Classification / 3.2.1.2 Period 3 properties
- 3.2.2 Group 2, the alkaline earth metals
- 3.2.3 Group 7(17), the halogens: 3.2.3.1 Trends / 3.2.3.2 Chlorine and chlorate(I)
- 3.2.4 Properties of Period 3 elements and their oxides
- 3.2.5 Transition metals: 3.2.5.1 General properties / 3.2.5.2 Substitution / 3.2.5.3 Shapes of complexes / 3.2.5.4 Coloured ions / 3.2.5.5 Variable oxidation states / 3.2.5.6 Catalysts
- 3.2.6 Reactions of ions in aqueous solution
- 3.3.1 Introduction to organic chemistry: 3.3.1.1 Nomenclature / 3.3.1.2 Mechanisms / 3.3.1.3 Isomerism
- 3.3.2 Alkanes: 3.3.2.1 Fractional distillation / 3.3.2.2 Cracking / 3.3.2.3 Combustion / 3.3.2.4 Chlorination
- 3.3.3 Halogenoalkanes: 3.3.3.1 Nucleophilic substitution / 3.3.3.2 Elimination / 3.3.3.3 Ozone depletion
- 3.3.4 Alkenes: 3.3.4.1 Structure and bonding / 3.3.4.2 Addition reactions / 3.3.4.3 Addition polymers
- 3.3.5 Alcohols: 3.3.5.1 Production / 3.3.5.2 Oxidation / 3.3.5.3 Elimination
- 3.3.6 Organic analysis: 3.3.6.1 Test-tube reactions / 3.3.6.2 Mass spectrometry / 3.3.6.3 Infrared
- 3.3.7 Optical isomerism
- 3.3.8 Aldehydes and ketones
- 3.3.9 Carboxylic acids and derivatives: 3.3.9.1 Acids and esters / 3.3.9.2 Acylation
- 3.3.10 Aromatic chemistry: 3.3.10.1 Bonding in benzene / 3.3.10.2 Electrophilic substitution
- 3.3.11 Amines: 3.3.11.1 Preparation / 3.3.11.2 Base properties / 3.3.11.3 Nucleophilic properties
- 3.3.12 Polymers: 3.3.12.1 Condensation polymers / 3.3.12.2 Biodegradability
- 3.3.13 Amino acids, proteins and DNA: 3.3.13.1 Amino acids / 3.3.13.2 Proteins / 3.3.13.3 Enzymes / 3.3.13.4 DNA / 3.3.13.5 Anticancer drugs
- 3.3.14 Organic synthesis
- 3.3.15 Nuclear magnetic resonance spectroscopy
- 3.3.16 Chromatography

When unsure which section a point of chemistry sits in, check the specification text rather than guessing.

## 3. `mark_type`: what kind of mark it is

| `mark_type` | Use when | Filed under |
|---|---|---|
| `Knowledge` | The mark is earned by recalling, explaining or applying chemistry: definitions, equations, structures, mechanisms, names, observations, explanations, interpreting a spectrum | the spec section of that chemistry |
| `Calculation` | The mark is earned inside a calculation that a spec section teaches | the spec section that teaches that calculation (table below) |
| `Maths` | The mark is earned by maths that no spec section teaches | `MS`, with the context section in `context_code` |
| `Practical` | The mark is earned by knowing how to do, design or improve an experiment | `PS`, with the context section in `context_code` |

### Where a calculation lives

A calculation is one piece of work. Do NOT split its marks between sections, even when early steps use moles. File the whole calculation under the section that owns the quantity being found:

| Finding | Section |
|---|---|
| Relative atomic mass from isotope abundances, numbers of particles in an atom or ion, a time-of-flight calculation (kinetic energy, speed, time, mass of an ion) | 3.1.1 |
| Moles, masses, gas volumes, concentrations, ideal gas equation, empirical and molecular formula, percentage yield, atom economy, percentage purity, water of crystallisation, an acid-base titration result | 3.1.2 |
| q = mc delta T, enthalpy change from calorimetry, Hess's law cycles, mean bond enthalpies | 3.1.4 |
| Kc, equilibrium amounts or concentrations used to reach Kc | 3.1.6 |
| Born-Haber cycle values, cycles with enthalpy of solution, hydration or lattice enthalpy, entropy change, free-energy change, the temperature at which a reaction becomes feasible | 3.1.8 |
| Orders, rate constants and their units, the Arrhenius equation (including a gradient used to find activation energy), a rate found from the gradient or tangent of a concentration-time graph | 3.1.9 |
| Mole fractions, partial pressures, Kp | 3.1.10 |
| Cell EMF from electrode potentials | 3.1.11 |
| pH of strong and weak acids and bases, Kw, Ka and pKa, pH after mixing, buffer pH | 3.1.12 |
| A redox titration (manganate(VII) with iron(II) or ethanedioate) | 3.2.5 |
| Colorimetry or delta E = hf for transition metal ions | 3.2.5 |
| Rf values | 3.3.16 |
| Molecular formula from a precise mass, or fragments in a mass spectrum | 3.3.6 |

A titration that is neither acid-base nor redox (for example a complexometric or back titration) goes to the section that owns the quantity being found: 3.1.2 when the answer is an amount, a relative formula mass, a purity or water of crystallisation.

If a calculation fits two rows of the table (for example an enthalpy change found from a titration), file it under the section the question part is mainly set in, flag it, and name the other section.

Marks for units, significant figures or standard form inside a calculation stay with that calculation.

Not calculations: working out an oxidation state, and writing or balancing any equation (including half-equations and redox equations), are `Knowledge`. An expression for Kc, Kp, Ka or Kw asked for on its own line before the numbers go in is `Knowledge` in the same section as the calculation that follows.

A graph that is plotted and then used: the marks for scales, plotting and the line are `MS`; the marks for using the gradient or intercept in a section's equation are `Calculation` in that section. Combining uncertainties, or putting a range on a calculated result, is `MS`.

### Maths (`MS`) is only:
- plotting points, choosing scales, drawing a line or curve of best fit, drawing a tangent, when the mark is for the graph work itself
- reading a value or a gradient off a graph when no chemistry is needed to do it (a gradient then USED in a section's equation is `Calculation` in that section)
- percentage uncertainty or percentage error of a measurement or apparatus
- a mean of repeat readings, or choosing concordant results, when credited on its own

Everything else numerical is `Calculation` in a section.

### Practical (`PS`) is:
- how to carry out a required practical or other bench technique: making a standard solution, titration technique, calorimetry technique, measuring a rate, setting up and using reflux or distillation, recrystallisation, filtration under reduced pressure, separating funnel and drying agent, melting point and boiling point determination, running a chromatogram, setting up a cell for measurement
- why a step in a described method is done (rinsing, swirling, insulating, extrapolating a cooling curve, using excess, anti-bumping granules, washing with a named solution, why the minimum volume of hot solvent)
- experimental design: variables, control experiments, repeats, improvements
- apparatus and measurement choices, precision, sources of error, reducing uncertainty by changing the method
- hazards and safety precautions

Put the required practical number in `skill_note` when one applies (RP1 make a volumetric solution and titrate, RP2 enthalpy change, RP3 rate and temperature, RP4 test-tube tests for ions, RP5 distillation of a product, RP6 tests for organic functional groups, RP7 rate by initial rate or continuous monitoring, RP8 EMF of a cell, RP9 pH curve, RP10 preparation of an organic solid or liquid, RP11 tests for transition metal ions, RP12 thin-layer chromatography).

It is NOT practical when the mark is for chemistry the spec teaches as content. These stay with their section as `Knowledge`:
- reagents and conditions for a reaction ("heat under reflux with acidified potassium dichromate(VI)" as the conditions for an oxidation is 3.3.5)
- test-tube tests and their observations: tests for ions (3.2.2, 3.2.3, 3.2.6), functional group tests (3.3.6.1, or the section of the functional group when the question is set there), transition metal ion reactions (3.2.5, 3.2.6)
- choosing an indicator from a pH curve (3.1.12.5)
- the construction of a cell and the job of a salt bridge or platinum electrode (3.1.11)
- how chromatography separates substances (3.3.16), how a time-of-flight mass spectrometer works (3.1.1.2)
- interpreting mass, infrared or NMR spectra (3.3.6, 3.3.15)

A calculation done on experimental results is `Calculation` in its section, not `PS`.

## 4. Splitting marks (the synoptic rule)

1. Give each marking point in the mark scheme (M1, M2 and so on) a home using sections 1 to 3. Alternatives joined by OR count as one point.
2. If all the points share a home and a mark type, the part is one row.
3. If the points have different homes, write one row per home and share the part's marks between them. A row holds one `mark_type`, so Knowledge points and Calculation points in the same section are two rows.
4. A single calculation is never split between sections (section 3). A part that holds a calculation AND separate explanation points is split by point as usual.
5. When the mark scheme lists more points than marks ("3 max" from 5 points), share the marks by the largest-remainder method:
   - each home's exact share is marks x (its points / all points);
   - give each home the whole-number part of its share;
   - hand out the marks still left one at a time, to the home with the largest fraction left over;
   - a tie goes to the home with more points, then to the home whose point comes first in the mark scheme.
   Worked example: 3 marks from 4 points, three in home A and one in home B. Shares are 2.25 and 0.75. Whole parts give A 2, B 0. The one mark left goes to B. Result: A 2, B 1.
   Ignore any sub-caps the mark scheme sets inside the part. Flag the row only when the sharing changed an allocation.
6. Extended-response questions marked by levels (usually 6 marks): treat each bullet of the indicative content as one point and share the marks by rule 5.
7. A single marking point that needs two sections at once goes to the section the question is mainly set in. Set `flag` to Y and name the other section.
8. Whole marks only. The rows of a part must add up to `part_marks`.

### Rulings on recurring cases

- A mechanism (curly arrows, intermediates) goes to the section of the reaction, not to 3.3.1.2. Use 3.3.1 only for general nomenclature, formula types, the definition of mechanism terms, and isomerism taught there (structural, E-Z). Optical isomerism is 3.3.7.
- Naming a compound: 3.3.1.1 when the mark is only for the name; the functional group's section when the name is one point inside a question on that group and the other points are about it.
- Multi-step synthesis routes (several reactions chained to reach a target): 3.3.14. A single named step inside it still goes to 3.3.14 when the part asks for the route as a whole. Flag and name the functional group sections.
- When a reaction scheme is given and a part asks about one step of it (reagent, product, mechanism, type of reaction), the mark goes to that step's own section, not 3.3.14. 3.3.14 is for parts where the student has to devise or complete a route of more than one step.
- Structure determination that combines spectra: NMR points to 3.3.15, mass spectrum and infrared points to 3.3.6. If the part gives one block of marks for the final structure, file it under the technique that supplies most of the evidence and flag it.
- Intermolecular forces used to explain a boiling point or solubility: 3.1.3, whatever compounds the question is about.
- Ionisation energy trends: 3.1.1.3 when about evidence for electron configuration or a single element's successive energies; 3.2.1 for the trend across Period 3; 3.2.2 for the trend down Group 2.
- Shapes and bond angles of complex ions: 3.2.5.3. Shapes of simple molecules and ions: 3.1.3.5.
- Addition polymers: 3.3.4.3. Condensation polymers and disposal: 3.3.12.
- Catalysts: 3.1.5.5 for the general idea; 3.2.5.6 for transition metal catalysts and named examples.
- Paper 3 multiple choice: each question is one part worth 1 mark. `part` is the question number. Classify from the question itself, since the mark scheme gives only the key. A calculation question is `Calculation` in the section that owns it.
- Why a product is a racemic mixture: the section of the reaction when the spec lists the explanation there (nucleophilic addition to carbonyls is 3.3.8), otherwise 3.3.7.
- When two points in a row share a section but differ in sub-section, write the sub-section with more points, or the first one on a tie. No flag is needed.
- Multiple choice where the stem and the correct option sit in different sections: file by the chemistry needed to pick the correct option.
- Position of equilibrium arguments (Le Chatelier) stay with the section the question is set in: 3.1.10 in a gas-phase Kp question (the spec lists these predictions there too), 3.1.6 otherwise.
- Working out an oxidation state is 3.1.7 wherever it is asked, including for a transition metal in a complex. Using variable oxidation states to explain transition metal chemistry is 3.2.5.5.
- A one-mark part earned with chemistry from another section goes to the section that teaches that chemistry. Rule 7 (the section the question is set in) is only for a single point that needs two sections at once.
- A mechanism for a reaction the spec does not teach goes to the section of the functional group that is reacting.
- The effect of structure on acid or base strength (for example an electron-withdrawing group) goes to the section of the compound (3.3.9 for carboxylic acids, 3.3.11 for amines). Flag it and name 3.1.12.
- Intermolecular forces between polymer chains are 3.3.12.1, because the spec lists them there. The 3.1.3 ruling above is for cases where no other section names the explanation.
- Correcting or completing a test-tube test (wrong reagent, missing step) is `Knowledge` in the section that teaches the test, not `PS`.
- In a levels-marked question give every indicative point its own home before sharing the marks. Do not file the whole question under one section because most of the points sit there.
- When a part is split into rows, write the whole part's AO split in `ao` on every row of that part. The build counts it once per part.
- A section outside the ones a paper is set on is allowed when the marking point really is that chemistry. The build flags these automatically.

## 5. Flags

Set `flag` to Y and give a short `flag_reason` whenever you were not sure: two sections both fit, Calculation in one section versus another, Practical versus topic, Maths versus topic, a figure you could not read. Name the alternative you rejected. Never pick quietly.

Every flagged row also gets a `flag_level`:

| `flag_level` | Meaning |
|---|---|
| `Home` | The rejected alternative is a different home (another three-part section, or MS or PS versus a topic). If the auditor disagrees, a mark moves on the map. |
| `Detail` | The home is the same either way. Only the mark type, the sub-section, the context code or a note was in doubt. |

## 6. Columns of the raw file

`series, paper, question, part, part_marks, alloc_marks, mark_type, topic_code, subtopic_code, context_code, ao, skill_note, basis, flag, flag_level, flag_reason`

- `series`: e.g. June 2023. `paper`: 1, 2 or 3. `question`: 01. `part`: 01.1 (use the question number alone when it has no parts).
- `part_marks`: marks for the whole part. `alloc_marks`: marks in this row.
- `topic_code`: three-part section, or MS, PS. `subtopic_code`: four-part section or blank.
- `context_code`: required for MS and PS rows (most specific section the question is set in, or `none`); blank otherwise.
- `ao`: the assessment objectives as the mark scheme gives them for the part, written like `2xAO1` or `1xAO1,2xAO2`. When the mark scheme gives one AO for the whole part, write marks x that AO. Sub-strands (AO1a, AO2h, AO3 1a) are written as their main objective (AO1, AO2, AO3). Leave blank only if the mark scheme gives no AO for the part.
- `skill_note`: for Calculation and MS rows the kind of sum (moles, titration, ideal gas, pH weak acid, buffer, Kc, Kp, Hess, Born-Haber, free energy, rate constant, Arrhenius, EMF, percentage uncertainty, graph plot); for PS the kind of practical (RP number and name, method step, apparatus, error or improvement, safety). Blank otherwise.
- `basis`: ten words or fewer, in your own words, naming what is tested (for example "buffer pH after adding alkali"). Never copy question or mark-scheme wording.
- `flag`: Y or blank. `flag_level`: Home or Detail on flagged rows, blank otherwise. `flag_reason`: see section 5.

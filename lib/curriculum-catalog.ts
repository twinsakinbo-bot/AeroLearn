export interface CurriculumProvenance {
  readonly sourceUrl: "https://ibass.jamb.gov.ng/e-syllabus"
  readonly sourceLabel: "Current JAMB IBASS syllabus topics"
  readonly subject: string
  readonly topicId: string
  readonly topicTitle: string
  readonly objective: string
  readonly pageRef: string
  readonly nerdcClassFit: string
  readonly retrievedAt: "2026-12-21"
  readonly version: "ibass-starter-v1"
  readonly reviewStatus: "approved"
  readonly contentIdentity: "original_syllabus_aligned"
}

export type QuickCheckOption = "A" | "B" | "C" | "D"

export interface RolloutQuickCheckQuestion {
  readonly id: string
  readonly topicId: string
  readonly prompt: string
  readonly options: Readonly<Record<QuickCheckOption, string>>
  readonly correctOption: QuickCheckOption
  readonly explanation: string
}

export interface WorkedExampleStep {
  readonly label: string
  readonly detail: string
}

export interface RolloutLesson {
  readonly id: string
  readonly subject: string
  readonly topicId: string
  readonly topicTitle: string
  readonly summary: string
  readonly readingMinutes: number
  readonly provenance: CurriculumProvenance
  readonly conceptPoints: readonly string[]
  readonly workedExample: {
    readonly prompt: string
    readonly steps: readonly WorkedExampleStep[]
    readonly finalAnswer: string
  }
  readonly commonMistake: {
    readonly trap: string
    readonly fix: string
  }
  readonly quickCheck: readonly RolloutQuickCheckQuestion[]
}

export interface SubjectCurriculumCoverage {
  readonly subject: string
  readonly status: "approved_starter" | "not_yet_mapped"
  readonly label: string
  readonly detail: string
  readonly lessonId: string | null
}

export const ROLLOUT_LESSONS: readonly RolloutLesson[] = Object.freeze([
  {
    id: "lesson-eng-comprehension",
    subject: "English Language",
    topicId: "eng-reading-inference",
    topicTitle: "Reading Comprehension & Inference",
    summary: "Find direct facts, deduce meaning from context, and spot a writer's main caution.",
    readingMinutes: 4,
    provenance: {
      sourceUrl: "https://ibass.jamb.gov.ng/e-syllabus",
      sourceLabel: "Current JAMB IBASS syllabus topics",
      subject: "English Language",
      topicId: "eng-reading-inference",
      topicTitle: "Reading Comprehension & Inference",
      objective: "Identify stated ideas, implied meanings, and contextual word meanings in short prose passages.",
      pageRef: "Use of English · Section A (Comprehension)",
      nerdcClassFit: "SS 1–SS 3 · English Language",
      retrievedAt: "2026-12-21",
      version: "ibass-starter-v1",
      reviewStatus: "approved",
      contentIdentity: "original_syllabus_aligned",
    },
    conceptPoints: [
      "Read the question first so your eyes know whether you are hunting for a direct fact, a reason, or a synonym in context.",
      "For vocabulary-in-context questions, substitute each option back into the sentence to verify tone and grammar.",
      "Avoid picking options that sound true in real life if the passage itself does not support them.",
    ],
    workedExample: {
      prompt:
        "Passage: 'When the neighbourhood opened a shared study room with solar lamps, evening revision attendance grew quickly. However, students were reminded to sign out on time so the next morning group could start cleanly.' Question: What condition helps the morning group?",
      steps: [
        { label: "Locate clue", detail: "Find the phrase 'so the next morning group could start cleanly'." },
        { label: "Link cause", detail: "The sentence ties that outcome directly to students signing out on time." },
        { label: "Eliminate extras", detail: "Any option mentioning lamp cost or exams goes beyond what the passage states." },
      ],
      finalAnswer: "Students signing out on time.",
    },
    commonMistake: {
      trap: "Choosing a dictionary meaning of a word that ignores the surrounding sentence.",
      fix: "Always re-read the full sentence containing the word and pick the option that keeps the sentence's meaning intact.",
    },
    quickCheck: [
      {
        id: "qc-eng-1",
        topicId: "eng-reading-inference",
        prompt:
          "Passage: 'After the town installed a shared solar microgrid, evening study hours doubled within one term.' Which statement is directly supported?",
        options: {
          A: "Daytime classes were cancelled",
          B: "Evening study hours doubled within one term",
          C: "Every household bought a solar roof",
          D: "Students stopped using textbooks",
        },
        correctOption: "B",
        explanation: "The passage states explicitly that evening study hours doubled within one term.",
      },
      {
        id: "qc-eng-2",
        topicId: "eng-reading-inference",
        prompt:
          "In 'With reliable lighting at the community hub, attendance rose sharply', which word best replaces 'reliable'?",
        options: {
          A: "Expensive",
          B: "Sudden",
          C: "Dependable",
          D: "Crowded",
        },
        correctOption: "C",
        explanation: "'Dependable' matches the sense of steady lighting students can count on.",
      },
      {
        id: "qc-eng-3",
        topicId: "eng-reading-inference",
        prompt:
          "Passage: 'The committee warned residents not to plug high-wattage irons in during peak charging hours because batteries wear out quickly.' Why was the warning given?",
        options: {
          A: "To protect battery life during peak charging",
          B: "To ban ironing everywhere in town",
          C: "To raise the price of generator fuel",
          D: "To cancel weekend revision classes",
        },
        correctOption: "A",
        explanation: "The warning directly links high-wattage irons during peak charging to batteries wearing out quickly.",
      },
    ],
  },
  {
    id: "lesson-math-ap",
    subject: "Mathematics",
    topicId: "math-ap",
    topicTitle: "Arithmetic Progressions (nth Term & Common Difference)",
    summary: "Find the common difference between any two terms and jump directly to any target term.",
    readingMinutes: 5,
    provenance: {
      sourceUrl: "https://ibass.jamb.gov.ng/e-syllabus",
      sourceLabel: "Current JAMB IBASS syllabus topics",
      subject: "Mathematics",
      topicId: "math-ap",
      topicTitle: "Arithmetic Progressions",
      objective: "Determine the common difference and nth term of an arithmetic progression from given terms.",
      pageRef: "Mathematics · Section II (Algebra — Progressions)",
      nerdcClassFit: "SS 2–SS 3 · General Mathematics",
      retrievedAt: "2026-12-21",
      version: "ibass-starter-v1",
      reviewStatus: "approved",
      contentIdentity: "original_syllabus_aligned",
    },
    conceptPoints: [
      "In an arithmetic progression (AP), each term increases or decreases by the same constant called the common difference (d).",
      "General nth-term formula: Tₙ = a + (n − 1)d, where a is the first term and n is the term position.",
      "Between term p and term q, there are exactly (q − p) steps, so d = (Tq − Tp) ÷ (q − p).",
    ],
    workedExample: {
      prompt: "In an AP, the 3rd term is 11 and the 7th term is 27. What is the 10th term?",
      steps: [
        { label: "Count steps", detail: "From the 3rd term to the 7th term is 7 − 3 = 4 steps." },
        { label: "Find d", detail: "The total change is 27 − 11 = 16, so d = 16 ÷ 4 = 4." },
        { label: "Jump to 10th", detail: "From 7th to 10th is 3 steps: 27 + (3 × 4) = 27 + 12 = 39." },
      ],
      finalAnswer: "39",
    },
    commonMistake: {
      trap: "Multiplying d by n instead of (n − 1), or dividing by the number of listed terms instead of the gaps between them.",
      fix: "Count the gaps (q − p) between positions and always check T₁ + (n − 1)d on one given term.",
    },
    quickCheck: [
      {
        id: "qc-math-1",
        topicId: "math-ap",
        prompt: "An AP has first term 5 and common difference 3. What is the 6th term?",
        options: {
          A: "18",
          B: "20",
          C: "23",
          D: "15",
        },
        correctOption: "B",
        explanation: "T₆ = 5 + (6 − 1) × 3 = 5 + 15 = 20.",
      },
      {
        id: "qc-math-2",
        topicId: "math-ap",
        prompt: "In an AP, the 2nd term is 8 and the 5th term is 20. What is the common difference?",
        options: {
          A: "2",
          B: "3",
          C: "4",
          D: "6",
        },
        correctOption: "C",
        explanation: "There are 5 − 2 = 3 steps adding 20 − 8 = 12, so d = 12 ÷ 3 = 4.",
      },
      {
        id: "qc-math-3",
        topicId: "math-ap",
        prompt: "Find the 8th term of the AP: 7, 12, 17, 22, …",
        options: {
          A: "35",
          B: "37",
          C: "40",
          D: "42",
        },
        correctOption: "D",
        explanation: "Here a = 7 and d = 5, so T₈ = 7 + (8 − 1) × 5 = 7 + 35 = 42.",
      },
    ],
  },
  {
    id: "lesson-phy-electricity",
    subject: "Physics",
    topicId: "phy-current-electricity",
    topicTitle: "Current Electricity: Series, Parallel & Ohm's Law",
    summary: "Combine parallel and series resistors step by step before applying I = V / R.",
    readingMinutes: 5,
    provenance: {
      sourceUrl: "https://ibass.jamb.gov.ng/e-syllabus",
      sourceLabel: "Current JAMB IBASS syllabus topics",
      subject: "Physics",
      topicId: "phy-current-electricity",
      topicTitle: "Current Electricity",
      objective: "Calculate equivalent resistance for series/parallel networks and total current using Ohm's law.",
      pageRef: "Physics · Section 26 (Current Electricity)",
      nerdcClassFit: "SS 2–SS 3 · Physics",
      retrievedAt: "2026-12-21",
      version: "ibass-starter-v1",
      reviewStatus: "approved",
      contentIdentity: "original_syllabus_aligned",
    },
    conceptPoints: [
      "Resistors in series simply add: Rtotal = R₁ + R₂.",
      "Two resistors in parallel combine as a smaller resistance: Rparallel = (R₁ × R₂) ÷ (R₁ + R₂).",
      "Once the circuit is reduced to a single total resistance, use Ohm's Law: V = I × R, so I = V ÷ R.",
    ],
    workedExample: {
      prompt: "A 6 Ω and a 3 Ω resistor are in parallel, connected in series with a 4 Ω resistor across a 12 V supply. Find the total current.",
      steps: [
        { label: "Parallel pair", detail: "Rparallel = (6 × 3) ÷ (6 + 3) = 18 ÷ 9 = 2 Ω." },
        { label: "Add series", detail: "Rtotal = 2 Ω + 4 Ω = 6 Ω." },
        { label: "Apply Ohm's Law", detail: "I = V ÷ R = 12 V ÷ 6 Ω = 2 A." },
      ],
      finalAnswer: "2 A",
    },
    commonMistake: {
      trap: "Adding 1/6 + 1/3 = 1/2 and forgetting to take the reciprocal (2 Ω).",
      fix: "Always double-check that parallel equivalent resistance is smaller than the smallest branch resistor.",
    },
    quickCheck: [
      {
        id: "qc-phy-1",
        topicId: "phy-current-electricity",
        prompt: "What is the equivalent resistance of two 4 Ω resistors connected in parallel?",
        options: {
          A: "2 Ω",
          B: "4 Ω",
          C: "8 Ω",
          D: "16 Ω",
        },
        correctOption: "A",
        explanation: "(4 × 4) ÷ (4 + 4) = 16 ÷ 8 = 2 Ω.",
      },
      {
        id: "qc-phy-2",
        topicId: "phy-current-electricity",
        prompt: "A steady current of 3 A flows through a 5 Ω resistor. What is the voltage across it?",
        options: {
          A: "0.6 V",
          B: "8 V",
          C: "15 V",
          D: "25 V",
        },
        correctOption: "C",
        explanation: "By Ohm's law, V = I × R = 3 × 5 = 15 V.",
      },
      {
        id: "qc-phy-3",
        topicId: "phy-current-electricity",
        prompt: "Two 6 Ω resistors in parallel are connected in series with a 10 Ω resistor across 26 V. What is the total current?",
        options: {
          A: "1 A",
          B: "2 A",
          C: "3 A",
          D: "4 A",
        },
        correctOption: "B",
        explanation: "Parallel pair = (6×6)/(6+6) = 3 Ω. Total R = 3 + 10 = 13 Ω. Current I = 26 ÷ 13 = 2 A.",
      },
    ],
  },
  {
    id: "lesson-chem-stoichiometry",
    subject: "Chemistry",
    topicId: "chem-stoichiometry",
    topicTitle: "Stoichiometry & Mole Ratios",
    summary: "Read balanced equations as mole recipes to predict products and reacting amounts.",
    readingMinutes: 5,
    provenance: {
      sourceUrl: "https://ibass.jamb.gov.ng/e-syllabus",
      sourceLabel: "Current JAMB IBASS syllabus topics",
      subject: "Chemistry",
      topicId: "chem-stoichiometry",
      topicTitle: "Stoichiometry",
      objective: "Use coefficients from balanced chemical equations to compute mole ratios and product quantities.",
      pageRef: "Chemistry · Section 6 (Stoichiometry)",
      nerdcClassFit: "SS 1–SS 3 · Chemistry",
      retrievedAt: "2026-12-21",
      version: "ibass-starter-v1",
      reviewStatus: "approved",
      contentIdentity: "original_syllabus_aligned",
    },
    conceptPoints: [
      "The large numbers (coefficients) in front of formulas in a balanced equation give exact mole ratios.",
      "Always write down the ratio 'target : given' before scaling to the number of moles in the question.",
      "Never alter chemical subscripts when balancing; only adjust coefficients in front of formulas.",
    ],
    workedExample: {
      prompt: "In 2H₂ + O₂ → 2H₂O, how many moles of H₂O form from 3 moles of O₂ (with excess H₂)?",
      steps: [
        { label: "Check balance", detail: "Left: 4 H, 2 O. Right: 4 H, 2 O. Equation is balanced." },
        { label: "Read ratio", detail: "Coefficient of O₂ is 1 and H₂O is 2, so ratio O₂ : H₂O = 1 : 2." },
        { label: "Scale moles", detail: "3 mol O₂ × (2 mol H₂O ÷ 1 mol O₂) = 6 mol H₂O." },
      ],
      finalAnswer: "6 moles of H₂O",
    },
    commonMistake: {
      trap: "Assuming equal moles of reactants produce equal moles of products without checking coefficients.",
      fix: "Always multiply given moles by (coefficient of target ÷ coefficient of given).",
    },
    quickCheck: [
      {
        id: "qc-chem-1",
        topicId: "chem-stoichiometry",
        prompt: "Using N₂ + 3H₂ → 2NH₃, how many moles of NH₃ form from 2 moles of N₂ (with excess H₂)?",
        options: {
          A: "2 moles",
          B: "3 moles",
          C: "4 moles",
          D: "6 moles",
        },
        correctOption: "C",
        explanation: "Ratio N₂ : NH₃ is 1 : 2, so 2 × 2 = 4 moles of NH₃.",
      },
      {
        id: "qc-chem-2",
        topicId: "chem-stoichiometry",
        prompt: "Using 2H₂ + O₂ → 2H₂O, how many moles of O₂ react completely with 8 moles of H₂?",
        options: {
          A: "2 moles",
          B: "4 moles",
          C: "8 moles",
          D: "16 moles",
        },
        correctOption: "B",
        explanation: "Ratio H₂ : O₂ is 2 : 1, so 8 ÷ 2 = 4 moles of O₂.",
      },
      {
        id: "qc-chem-3",
        topicId: "chem-stoichiometry",
        prompt: "Using 2Mg + O₂ → 2MgO, how many moles of MgO form from 5 moles of Mg (with excess O₂)?",
        options: {
          A: "5 moles",
          B: "2.5 moles",
          C: "10 moles",
          D: "7 moles",
        },
        correctOption: "A",
        explanation: "Ratio Mg : MgO is 2 : 2 (which simplifies to 1 : 1), so 5 moles of Mg yield 5 moles of MgO.",
      },
    ],
  },
])

export const CURRICULUM_SUBJECT_COVERAGE: readonly SubjectCurriculumCoverage[] = Object.freeze([
  {
    subject: "English Language",
    status: "approved_starter",
    label: "Starter lesson ready",
    detail: "Reading Comprehension & Inference with 3 quick-check questions.",
    lessonId: "lesson-eng-comprehension",
  },
  {
    subject: "Mathematics",
    status: "approved_starter",
    label: "Starter lesson ready",
    detail: "Arithmetic Progressions with worked steps and 3 quick-check questions.",
    lessonId: "lesson-math-ap",
  },
  {
    subject: "Physics",
    status: "approved_starter",
    label: "Starter lesson ready",
    detail: "Current Electricity (series/parallel & Ohm's law) with 3 quick-check questions.",
    lessonId: "lesson-phy-electricity",
  },
  {
    subject: "Chemistry",
    status: "approved_starter",
    label: "Starter lesson ready",
    detail: "Stoichiometry & Mole Ratios with 3 quick-check questions.",
    lessonId: "lesson-chem-stoichiometry",
  },
  {
    subject: "Biology",
    status: "not_yet_mapped",
    label: "Coming soon",
    detail: "Not yet mapped to approved starter lessons in this preview.",
    lessonId: null,
  },
  {
    subject: "Economics",
    status: "not_yet_mapped",
    label: "Coming soon",
    detail: "Not yet mapped to approved starter lessons in this preview.",
    lessonId: null,
  },
  {
    subject: "Government",
    status: "not_yet_mapped",
    label: "Coming soon",
    detail: "Not yet mapped to approved starter lessons in this preview.",
    lessonId: null,
  },
  {
    subject: "Literature-in-English",
    status: "not_yet_mapped",
    label: "Coming soon",
    detail: "Not yet mapped to approved starter lessons in this preview.",
    lessonId: null,
  },
])

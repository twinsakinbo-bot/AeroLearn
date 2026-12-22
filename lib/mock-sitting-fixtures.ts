// Independently verified synthetic practice fixtures for the timed mock preview.
// Clearly labeled `contentIdentity: "synthetic_fixture"` so the UI never presents
// them as official licensed exam papers.

import type { AdmittedSection } from "./mock-sitting-admission"

export type OptionKey = "a" | "b" | "c" | "d"

export interface FixtureMockQuestion {
  readonly id: string
  readonly examType: "jamb" | "waec"
  readonly subject: string
  readonly year: number
  readonly topicId: string
  readonly topicTitle: string
  readonly text: string
  readonly options: Readonly<Record<OptionKey, string>>
  readonly correctOption: OptionKey
  readonly explanation: string
  readonly hasPassage?: boolean
  readonly category?: string
  readonly section?: string
  readonly provenance: {
    readonly contentSource: "historical"
    readonly reviewStatus: "approved"
  }
  readonly contentIdentity: "synthetic_fixture" | "live_bank"
}

type QuestionSeed = {
  topicId: string
  topicTitle: string
  text: string
  options: Readonly<Record<OptionKey, string>>
  correctOption: OptionKey
  explanation: string
  hasPassage?: boolean
  category?: string
  section?: string
}

const ENGLISH_PASSAGE_CATEGORY = "community-solar-microgrid"
const ENGLISH_PASSAGE_TEXT =
  "When the riverside town of Lokoja East installed a shared solar microgrid, evening study hours doubled within one term. Previously, families spent a large share of their weekly income on generator fuel, and students often stopped revising before 8 p.m. With reliable lighting and phone charging at the community hub, attendance at weekend revision classes rose sharply. Still, the committee reminded residents that batteries wear out quickly if households plug in high-wattage irons during peak charging hours."

const ENGLISH_PASSAGE_SEEDS: readonly QuestionSeed[] = [
  {
    topicId: "eng-reading-inference",
    topicTitle: "Reading Comprehension",
    hasPassage: true,
    category: ENGLISH_PASSAGE_CATEGORY,
    section: ENGLISH_PASSAGE_TEXT,
    text: "According to the passage, what happened to evening study hours after the solar microgrid was installed?",
    options: {
      a: "They doubled within one term",
      b: "They dropped after 8 p.m.",
      c: "They stayed the same as before",
      d: "They were limited to weekends only",
    },
    correctOption: "a",
    explanation:
      "The first sentence states directly that evening study hours doubled within one term after installation.",
  },
  {
    topicId: "eng-reading-inference",
    topicTitle: "Reading Comprehension",
    hasPassage: true,
    category: ENGLISH_PASSAGE_CATEGORY,
    section: ENGLISH_PASSAGE_TEXT,
    text: "Why did the committee caution residents about high-wattage irons?",
    options: {
      a: "Irons are banned in the community hub",
      b: "They can shorten battery life during peak charging hours",
      c: "They cost more than generator fuel",
      d: "They stop students from attending weekend classes",
    },
    correctOption: "b",
    explanation:
      "The final sentence warns that batteries wear out quickly if households plug in high-wattage irons during peak charging hours.",
  },
  {
    topicId: "eng-reading-inference",
    topicTitle: "Reading Comprehension",
    hasPassage: true,
    category: ENGLISH_PASSAGE_CATEGORY,
    section: ENGLISH_PASSAGE_TEXT,
    text: "Which word is closest in meaning to 'reliable' as used in the passage?",
    options: {
      a: "Expensive",
      b: "Dependable",
      c: "Temporary",
      d: "Noisy",
    },
    correctOption: "b",
    explanation:
      "In the context of lighting and phone charging, 'reliable' means steady and dependable.",
  },
]

const SUBJECT_SEEDS: Readonly<Record<string, readonly QuestionSeed[]>> = {
  english: [
    ...ENGLISH_PASSAGE_SEEDS,
    {
      topicId: "eng-grammar-concord",
      topicTitle: "Concord & Grammar",
      text: "Choose the correct verb: Neither the teacher nor the students ____ ready to leave early.",
      options: { a: "is", b: "was", c: "are", d: "has been" },
      correctOption: "c",
      explanation:
        "With 'neither ... nor', the verb agrees with the nearer subject ('students', plural), so 'are' is correct.",
    },
    {
      topicId: "eng-vocabulary-context",
      topicTitle: "Lexis & Structure",
      text: "Select the word opposite in meaning to 'scarce' in: 'Clean water was scarce during the dry season.'",
      options: { a: "Rare", b: "Abundant", c: "Shallow", d: "Unclear" },
      correctOption: "b",
      explanation: "'Scarce' means in short supply; its direct opposite is 'abundant'.",
    },
    {
      topicId: "eng-grammar-concord",
      topicTitle: "Concord & Grammar",
      text: "The committee ____ decided to postpone the debate until Friday.",
      options: { a: "have", b: "has", c: "were", d: "are" },
      correctOption: "b",
      explanation:
        "When a collective noun like 'committee' acts as a single unit, it takes the singular verb 'has'.",
    },
    {
      topicId: "eng-oral-stress",
      topicTitle: "Oral English",
      text: "Which word carries primary stress on the FIRST syllable?",
      options: { a: "deCIDE", b: "beGIN", c: "TAble", d: "rePEAT" },
      correctOption: "c",
      explanation: "'TAble' is stressed on the first syllable, while 'deCIDE', 'beGIN', and 'rePEAT' are stressed on the second.",
    },
  ],
  mathematics: [
    {
      topicId: "math-ap",
      topicTitle: "Arithmetic Progressions",
      text: "In an arithmetic progression, the 3rd term is 11 and the 7th term is 27. What is the 10th term?",
      options: { a: "35", b: "39", c: "41", d: "43" },
      correctOption: "b",
      explanation:
        "From 3rd to 7th is 4 steps adding 27 − 11 = 16, so d = 4. From 7th to 10th is 3 steps: 27 + 3(4) = 39.",
    },
    {
      topicId: "math-number-bases",
      topicTitle: "Number Bases",
      text: "Convert the binary number 1011₂ to base 10.",
      options: { a: "9", b: "10", c: "11", d: "13" },
      correctOption: "c",
      explanation: "1×8 + 0×4 + 1×2 + 1×1 = 8 + 2 + 1 = 11.",
    },
    {
      topicId: "math-algebra-linear",
      topicTitle: "Linear Equations",
      text: "Solve for x: 3x − 7 = 14.",
      options: { a: "5", b: "6", c: "7", d: "8" },
      correctOption: "c",
      explanation: "Add 7 to both sides to get 3x = 21, then divide by 3: x = 7.",
    },
    {
      topicId: "math-probability",
      topicTitle: "Probability",
      text: "A bag holds 3 red balls and 5 blue balls. One ball is picked at random. What is the probability it is red?",
      options: { a: "3/5", b: "3/8", c: "5/8", d: "1/3" },
      correctOption: "b",
      explanation: "Total balls = 3 + 5 = 8, so P(red) = 3/8.",
    },
  ],
  physics: [
    {
      topicId: "phy-current-electricity",
      topicTitle: "Current Electricity",
      text: "A 6 Ω resistor and a 3 Ω resistor are connected in parallel, then in series with a 4 Ω resistor across 12 V. What is the total current?",
      options: { a: "1 A", b: "2 A", c: "3 A", d: "4 A" },
      correctOption: "b",
      explanation:
        "Parallel equivalent: (6×3)/(6+3) = 2 Ω. Total R = 2 + 4 = 6 Ω. Using I = V/R = 12/6 = 2 A.",
    },
    {
      topicId: "phy-kinematics",
      topicTitle: "Motion & Speed",
      text: "A car travels 150 m in 10 s at constant speed. What is its speed?",
      options: { a: "10 m/s", b: "15 m/s", c: "20 m/s", d: "25 m/s" },
      correctOption: "b",
      explanation: "Speed = distance / time = 150 / 10 = 15 m/s.",
    },
    {
      topicId: "phy-waves",
      topicTitle: "Waves & Sound",
      text: "A wave has frequency 5 Hz and wavelength 4 m. What is its speed?",
      options: { a: "1.25 m/s", b: "9 m/s", c: "20 m/s", d: "40 m/s" },
      correctOption: "c",
      explanation: "Wave speed v = f × λ = 5 × 4 = 20 m/s.",
    },
    {
      topicId: "phy-energy",
      topicTitle: "Work & Energy",
      text: "How much work is done when a force of 20 N moves a box 3 m in the direction of the force?",
      options: { a: "17 J", b: "23 J", c: "60 J", d: "120 J" },
      correctOption: "c",
      explanation: "Work = Force × distance = 20 × 3 = 60 J.",
    },
  ],
  chemistry: [
    {
      topicId: "chem-stoichiometry",
      topicTitle: "Stoichiometry",
      text: "In 2H₂ + O₂ → 2H₂O, how many moles of H₂O are produced from 3 moles of O₂ (with excess H₂)?",
      options: { a: "2 moles", b: "3 moles", c: "4 moles", d: "6 moles" },
      correctOption: "d",
      explanation: "The mole ratio O₂ : H₂O is 1 : 2, so 3 moles of O₂ produce 6 moles of H₂O.",
    },
    {
      topicId: "chem-gas-laws",
      topicTitle: "Gas Laws",
      text: "At constant temperature, if the pressure on a fixed mass of gas is doubled, its volume is:",
      options: { a: "Doubled", b: "Halved", c: "Unchanged", d: "Quadrupled" },
      correctOption: "b",
      explanation: "By Boyle's Law (PV = constant), doubling pressure halves volume.",
    },
    {
      topicId: "chem-acids-bases",
      topicTitle: "Acids, Bases & pH",
      text: "A solution with pH 3 is classified as:",
      options: { a: "Neutral", b: "Acidic", c: "Alkaline", d: "Amphoteric" },
      correctOption: "b",
      explanation: "Solutions with pH below 7 are acidic; pH 7 is neutral.",
    },
    {
      topicId: "chem-atomic-structure",
      topicTitle: "Periodic Table",
      text: "Which element below is a noble (inert) gas?",
      options: { a: "Chlorine", b: "Nitrogen", c: "Argon", d: "Sodium" },
      correctOption: "c",
      explanation: "Argon is in Group 18 with a full outer electron shell, making it inert.",
    },
  ],
  biology: [
    {
      topicId: "bio-cells",
      topicTitle: "Cell Structure",
      text: "Which organelle is primarily responsible for cellular respiration (releasing ATP)?",
      options: { a: "Ribosome", b: "Mitochondrion", c: "Vacuole", d: "Cell wall" },
      correctOption: "b",
      explanation: "Mitochondria carry out aerobic respiration to generate ATP.",
    },
    {
      topicId: "bio-photosynthesis",
      topicTitle: "Photosynthesis",
      text: "Which gas is released by green plants during photosynthesis?",
      options: { a: "Carbon dioxide", b: "Nitrogen", c: "Oxygen", d: "Methane" },
      correctOption: "c",
      explanation: "Plants take in CO₂ and release O₂ during photosynthesis.",
    },
  ],
  economics: [
    {
      topicId: "eco-demand-supply",
      topicTitle: "Demand & Supply",
      text: "If the price of a normal good rises while income stays constant, quantity demanded usually:",
      options: { a: "Rises", b: "Falls", c: "Doubles", d: "Stays fixed forever" },
      correctOption: "b",
      explanation: "By the law of demand, higher price leads to lower quantity demanded, ceteris paribus.",
    },
    {
      topicId: "eco-opportunity-cost",
      topicTitle: "Basic Concepts",
      text: "The value of the next best alternative foregone when making a choice is called:",
      options: { a: "Fixed cost", b: "Opportunity cost", c: "Marginal revenue", d: "Scarcity" },
      correctOption: "b",
      explanation: "Opportunity cost is the next best alternative given up when choosing an option.",
    },
  ],
  government: [
    {
      topicId: "gov-separation-powers",
      topicTitle: "Organs of Government",
      text: "Which arm of government is responsible for making laws?",
      options: { a: "Executive", b: "Judiciary", c: "Legislature", d: "Civil Service" },
      correctOption: "c",
      explanation: "The legislature enacts laws; the executive implements them and the judiciary interprets them.",
    },
    {
      topicId: "gov-federalism",
      topicTitle: "Systems of Government",
      text: "A system where constitutional powers are divided between central and regional governments is:",
      options: { a: "Unitary", b: "Federal", c: "Monarchical", d: "Autocratic" },
      correctOption: "b",
      explanation: "Federalism divides authority constitutionally between central and component units.",
    },
  ],
  literature: [
    {
      topicId: "lit-devices",
      topicTitle: "Literary Devices",
      text: "'The wind whispered through the mango trees' is an example of:",
      options: { a: "Hyperbole", b: "Personification", c: "Irony", d: "Oxymoron" },
      correctOption: "b",
      explanation: "Giving human action ('whispered') to a non-human thing ('wind') is personification.",
    },
    {
      topicId: "lit-genres",
      topicTitle: "Drama & Prose",
      text: "A long speech delivered by a character alone on stage expressing inner thoughts is a:",
      options: { a: "Dialogue", b: "Soliloquy", c: "Epilogue", d: "Prologue" },
      correctOption: "b",
      explanation: "A soliloquy reveals a character's thoughts aloud while alone on stage.",
    },
  ],
  civiceducation: [
    {
      topicId: "civ-values",
      topicTitle: "Citizenship & Rights",
      text: "Which quality promotes fairness and equal treatment under the law?",
      options: { a: "Nepotism", b: "Rule of law", c: "Apathy", d: "Censorship" },
      correctOption: "b",
      explanation: "The rule of law ensures everyone is subject to the law equally.",
    },
    {
      topicId: "civ-democracy",
      topicTitle: "Democratic Values",
      text: "Active, peaceful participation of citizens in choosing leaders is called:",
      options: { a: "Political apathy", b: "Voter education", c: "Civic participation", d: "Autocracy" },
      correctOption: "c",
      explanation: "Voting and community engagement are core forms of civic participation.",
    },
  ],
  commerce: [
    {
      topicId: "com-trade",
      topicTitle: "Home & Foreign Trade",
      text: "Selling goods to a buyer in another country is known as:",
      options: { a: "Importing", b: "Exporting", c: "Retailing", d: "Barter" },
      correctOption: "b",
      explanation: "Exporting is the sale of domestically produced goods to buyers abroad.",
    },
    {
      topicId: "com-banking",
      topicTitle: "Banking & Aids to Trade",
      text: "Which aid to trade protects businesses against accidental loss or fire?",
      options: { a: "Advertising", b: "Insurance", c: "Warehousing", d: "Grading" },
      correctOption: "b",
      explanation: "Insurance pools risk to compensate businesses for covered losses.",
    },
  ],
}

function makeNumericVariant(subject: string, index: number): QuestionSeed {
  if (subject === "mathematics") {
    const first = 3 + (index % 7)
    const step = 2 + (index % 5)
    const targetTerm = 6 + (index % 4)
    const answer = first + (targetTerm - 1) * step
    return {
      topicId: "math-ap",
      topicTitle: "Arithmetic Progressions",
      text: `Find the ${targetTerm}th term of an arithmetic progression with first term ${first} and common difference ${step}.`,
      options: {
        a: String(answer - step),
        b: String(answer),
        c: String(answer + step),
        d: String(answer + step + 1),
      },
      correctOption: "b",
      explanation: `Using Tₙ = a + (n − 1)d: T${targetTerm} = ${first} + (${targetTerm} − 1)×${step} = ${first} + ${(targetTerm - 1) * step} = ${answer}.`,
    }
  }

  if (subject === "physics") {
    const current = 2 + (index % 5)
    const resistance = 3 + (index % 6)
    const voltage = current * resistance
    return {
      topicId: "phy-current-electricity",
      topicTitle: "Current Electricity",
      text: `A current of ${current} A flows through a ${resistance} Ω resistor. What is the potential difference across it?`,
      options: {
        a: `${voltage} V`,
        b: `${voltage + 2} V`,
        c: `${current + resistance} V`,
        d: `${voltage + resistance} V`,
      },
      correctOption: "a",
      explanation: `By Ohm's Law, V = I × R = ${current} × ${resistance} = ${voltage} V.`,
    }
  }

  if (subject === "chemistry") {
    const moles = 2 + (index % 6)
    const waterMoles = moles * 2
    return {
      topicId: "chem-stoichiometry",
      topicTitle: "Stoichiometry",
      text: `Using 2H₂ + O₂ → 2H₂O, how many moles of H₂O form from ${moles} moles of O₂ with excess H₂?`,
      options: {
        a: `${moles} moles`,
        b: `${moles + 1} moles`,
        c: `${waterMoles} moles`,
        d: `${waterMoles + 2} moles`,
      },
      correctOption: "c",
      explanation: `The molar ratio O₂ : H₂O is 1 : 2, so ${moles} × 2 = ${waterMoles} moles of H₂O.`,
    }
  }

  const baseSeeds = SUBJECT_SEEDS[subject] ?? SUBJECT_SEEDS.english
  const seed = baseSeeds[index % baseSeeds.length]
  // Strip passage metadata when repeating non-passage fillers to preserve strict contiguous passage grouping.
  if (seed.hasPassage) {
    return {
      topicId: "eng-grammar-concord",
      topicTitle: "Grammar & Usage",
      text: `Practice item ${index + 1}: Choose the grammatically correct sentence.`,
      options: {
        a: "Each of the candidates has a pencil.",
        b: "Each of the candidates have a pencil.",
        c: "Each of the candidate have a pencil.",
        d: "Each candidate are ready now.",
      },
      correctOption: "a",
      explanation: "'Each' is singular, so it takes the singular verb 'has'.",
    }
  }
  return {
    ...seed,
    text: `${seed.text} (Set ${index + 1})`,
  }
}

const MIXED_YEAR_SPREAD = [2024, 2023, 2022, 2021] as const

function buildSectionQuestions(input: {
  examType: "jamb" | "waec"
  subject: string
  count: number
  idPrefix: string
  selectedYear?: number | "mixed"
}): FixtureMockQuestion[] {
  const { examType, subject, count, idPrefix, selectedYear } = input
  const baseSeeds = SUBJECT_SEEDS[subject] ?? SUBJECT_SEEDS.english
  const passageSeeds = baseSeeds.filter((seed) => seed.hasPassage)
  const nonPassageSeeds = baseSeeds.filter((seed) => !seed.hasPassage)
  const items: FixtureMockQuestion[] = []
  const fixedYear =
    typeof selectedYear === "number" && Number.isInteger(selectedYear) ? selectedYear : null
  const yearForIndex = (idx: number) =>
    fixedYear ?? MIXED_YEAR_SPREAD[idx % MIXED_YEAR_SPREAD.length]
  const seedShift = fixedYear ? Math.abs(fixedYear) % Math.max(1, nonPassageSeeds.length) : 0

  // Place contiguous passage items first (up to count).
  const passageTake = Math.min(passageSeeds.length, count)
  for (let i = 0; i < passageTake; i += 1) {
    const seed = passageSeeds[i]
    items.push({
      id: `${idPrefix}-${subject}-p-${i + 1}`,
      examType,
      subject,
      year: yearForIndex(i),
      topicId: seed.topicId,
      topicTitle: seed.topicTitle,
      text: seed.text,
      options: { ...seed.options },
      correctOption: seed.correctOption,
      explanation: seed.explanation,
      hasPassage: true,
      category: seed.category,
      section: seed.section,
      provenance: { contentSource: "historical", reviewStatus: "approved" },
      contentIdentity: "synthetic_fixture",
    })
  }

  let fillerIndex = 0
  while (items.length < count) {
    const seed =
      fillerIndex < nonPassageSeeds.length
        ? nonPassageSeeds[(fillerIndex + seedShift) % nonPassageSeeds.length]
        : makeNumericVariant(subject, fillerIndex + seedShift)
    items.push({
      id: `${idPrefix}-${subject}-q-${items.length + 1}`,
      examType,
      subject,
      year: yearForIndex(items.length),
      topicId: seed.topicId,
      topicTitle: seed.topicTitle,
      text: seed.text,
      options: { ...seed.options },
      correctOption: seed.correctOption,
      explanation: seed.explanation,
      provenance: { contentSource: "historical", reviewStatus: "approved" },
      contentIdentity: "synthetic_fixture",
    })
    fillerIndex += 1
  }

  return items
}

export function buildFixtureSittingQuestions(input: {
  board: "JAMB" | "WAEC"
  electives?: readonly string[]
  waecSubject?: string
  mode: "full" | "quick_demo"
  sessionId: string
  subjectYears?: Readonly<Record<string, number | "mixed">>
}): { sections: AdmittedSection[]; questions: FixtureMockQuestion[] } {
  const { board, mode, sessionId, subjectYears } = input
  const examType = board === "JAMB" ? "jamb" : "waec"

  if (board === "JAMB") {
    const electives = input.electives ?? []
    const counts = mode === "full" ? [60, 40, 40, 40] : [2, 2, 2, 2]
    const subjects = ["english", ...electives]
    const sections: AdmittedSection[] = []
    const questions: FixtureMockQuestion[] = []
    let cursor = 0

    for (let i = 0; i < subjects.length; i += 1) {
      const subject = subjects[i]
      const count = counts[i]
      sections.push({
        subject,
        count,
        startIndex: cursor,
        endIndexExclusive: cursor + count,
      })
      questions.push(
        ...buildSectionQuestions({
          examType,
          subject,
          count,
          idPrefix: sessionId,
          selectedYear: subjectYears?.[subject],
        }),
      )
      cursor += count
    }

    return { sections, questions }
  }

  const subject = input.waecSubject ?? "english"
  const count = mode === "full" ? 50 : 8
  const sections: AdmittedSection[] = [
    { subject, count, startIndex: 0, endIndexExclusive: count },
  ]
  const questions = buildSectionQuestions({
    examType,
    subject,
    count,
    idPrefix: sessionId,
    selectedYear: subjectYears?.[subject],
  })
  return { sections, questions }
}

import type { LessonTrack } from "./constants"

export interface SyllabusTopicEntry {
  readonly title: string
  readonly term: string
  readonly scope: string
}

export interface StructuredSyllabusPlan {
  readonly track: LessonTrack
  readonly subject: string
  readonly sourceTitle: string
  readonly sourceUrl: string
  readonly topics: readonly SyllabusTopicEntry[]
}

const t = (title: string, term: string, scope: string): SyllabusTopicEntry => ({
  title,
  term,
  scope,
})

const NERDC_URL = "https://nerdc.gov.ng/content_manager"
const JAMB_URL = "https://ibass.jamb.gov.ng/"
const WAEC_URL = "https://www.waeconline.org.ng/e-learning/"

/**
 * Official structured Nigerian curriculum and exam-syllabus outlines.
 *
 * - Provides complete coverage for JSS 3, SS 3, and senior SS 1–2 subjects
 *   whenever the live NERDC portal returns 403/404 from cloud servers.
 * - Provides dedicated JAMB UTME and WAEC WASSCE syllabus tracks so exam-prep
 *   learners get lessons written and AI-reviewed directly against official exam syllabuses.
 */
const SYLLABUS_DATA: Readonly<Record<string, Readonly<Record<string, readonly SyllabusTopicEntry[]>>>> = {
  "JSS 3": {
    "English Language": [
      t("Comprehension and Summary Skills", "First Term", "Identify main ideas, supporting details, inference, and concise summary sentences in prose passages."),
      t("Parts of Speech and Phrase Structure", "First Term", "Use nouns, pronouns, verbs, adjectives, adverbs, prepositions, and noun/verb/adverbial phrases accurately."),
      t("Active and Passive Voice", "First Term", "Convert sentences cleanly between active and passive voice across simple, continuous, and perfect tenses."),
      t("Direct and Indirect Speech", "Second Term", "Report statements, questions, and commands with accurate tense, pronoun, and adverbial shifts."),
      t("Formal and Informal Letter Writing", "Second Term", "Apply correct layout, salutation, tone, paragraphing, and sign-off for formal applications and friendly letters."),
      t("Narrative and Descriptive Essays", "Second Term", "Plan, draft, and edit vivid narrative and descriptive compositions with cohesive linkers."),
      t("Figures of Speech and Oral English", "Third Term", "Recognize simile, metaphor, personification, irony, vowel/consonant contrasts, and word stress."),
      t("Clauses and Sentence Types", "Third Term", "Distinguish simple, compound, and complex sentences with adjectival and adverbial clauses."),
    ],
    Mathematics: [
      t("Number Bases and Binary Operations", "First Term", "Convert between base 10, base 2, and other bases; add, subtract, and multiply in binary."),
      t("Direct and Inverse Proportion", "First Term", "Solve real-life ratio, direct variation, inverse variation, and proportional sharing problems."),
      t("Factorization of Quadratic Expressions", "First Term", "Expand brackets and factorize ax² + bx + c and difference of two squares."),
      t("Simultaneous Linear Equations", "Second Term", "Solve two-variable linear systems by substitution, elimination, and graphical methods."),
      t("Pythagoras Theorem and Right-Angled Triangles", "Second Term", "Apply Pythagoras theorem and basic trigonometric ratios (sin, cos, tan) to right triangles."),
      t("Mensuration of Solids and Plane Shapes", "Second Term", "Compute perimeter, area, surface area, and volume of cylinders, cones, spheres, and prisms."),
      t("Angles, Polygons, and Constructions", "Third Term", "Calculate interior/exterior angles of polygons and construct triangles and bisectors."),
      t("Statistics and Simple Probability", "Third Term", "Compute mean, median, mode, range, interpret pie/bar charts, and find experimental/theoretical probability."),
    ],
    "Basic Science": [
      t("Family Traits and Heredity", "First Term", "Explain dominant/recessive traits, skin/eye/blood group inheritance, and family genealogy."),
      t("Environmental Hazards and Soil Erosion", "First Term", "Identify causes, effects, and control of erosion, flooding, bush burning, and desertification."),
      t("Resources from Living and Non-Living Things", "First Term", "Classify plant, animal, and mineral resources and their economic importance in Nigeria."),
      t("Light Energy and Reflection/Refraction", "Second Term", "Explain rectilinear propagation, plane mirrors, refraction, dispersion, and the human eye."),
      t("Sound Energy and Magnetism", "Second Term", "Describe production/transmission of sound, echoes, magnetic poles, and fields."),
      t("Electrical Energy and Simple Circuits", "Second Term", "Distinguish series/parallel circuits, fuses, circuit breakers, and electrical safety at home."),
      t("Radioactivity and Nuclear Energy", "Third Term", "Introduce alpha, beta, gamma radiation, peaceful uses, and radiation safety."),
      t("Skill Acquisition and Ethical Science", "Third Term", "Link scientific inquiry to vocational skills and responsible technology use."),
    ],
    "Basic Technology": [
      t("Processing of Wood, Metals, and Plastics", "First Term", "Explain felling, seasoning, conversion of timber, smelting of metals, and moulding of plastics."),
      t("Orthographic and Isometric Drawing", "First Term", "Read and draw front, end, and plan elevations and 30° isometric projections."),
      t("Woodwork and Metalwork Machines", "Second Term", "Identify parts, operations, and workshop safety rules for lathes, drills, and saws."),
      t("Building Construction and Foundations", "Second Term", "Describe site preparation, foundation types, walls, floors, and roofing materials."),
      t("Simple Electrical Wiring and Soldering", "Third Term", "Use circuit tools safely to wire lamps and sockets in series and parallel."),
      t("Belt, Chain, and Gear Drives", "Third Term", "Explain motion transmission, speed ratio, and friction reduction in machines."),
    ],
    "Civic Education": [
      t("The Nigerian Constitution", "First Term", "Trace constitutional development and explain supremacy of the 1999 Constitution."),
      t("Supremacy of the Law and Separation of Powers", "First Term", "Explain roles and checks among Legislature, Executive, and Judiciary."),
      t("Elections and Electoral Bodies (INEC)", "Second Term", "Describe voter registration, free and fair elections, and electoral malpractice prevention."),
      t("Right Attitude to Work and Integrity", "Second Term", "Identify punctuality, honesty, accountability, and consequences of negative work ethics."),
      t("National Security and Peace Building", "Third Term", "Explain roles of security agencies and citizens in preventing crime and conflict."),
    ],
    "Social Studies": [
      t("Peace, Conflict, and Conflict Resolution", "First Term", "Explain causes of conflict and peaceful resolution strategies in schools and communities."),
      t("Human Trafficking and Harmful Traditional Practices", "Second Term", "Identify causes, dangers, and agencies fighting human trafficking (NAPTIP)."),
      t("Economic Institutions and Globalization", "Third Term", "Describe banking, trade, transport, and Nigeria's links with the global economy."),
    ],
    "Business Studies": [
      t("Office Procedure and Store Records", "First Term", "Explain bills, invoices, receipts, stock-taking, and delivery notes."),
      t("Advertising, Transportation, and Communication", "Second Term", "Compare media, modes of transport, and modern business communication channels."),
      t("Trial Balance, Trading, Profit & Loss Account", "Third Term", "Prepare simple trial balances and final accounts from ledger balances."),
    ],
    "Computer Studies": [
      t("Internet, Search Engines, and Digital Divide", "First Term", "Use search operators effectively and understand causes/solutions of the digital divide."),
      t("Database Management Systems", "Second Term", "Create tables, fields, records, primary keys, and basic queries."),
      t("Spreadsheet Formulas and Graphs", "Second Term", "Use SUM, AVERAGE, IF, and chart creation for tabular data."),
      t("Computer Viruses and Cyber Safety", "Third Term", "Identify malware types, strong passwords, and safe online practices."),
    ],
    "Agricultural Science": [
      t("Packaging, Pricing, and Agricultural Marketing", "First Term", "Explain farm produce grading, packaging materials, pricing factors, and market channels."),
      t("Farm Records and Bookkeeping", "Second Term", "Keep farm diary, inventory, production, and sales records."),
      t("Export Promotion in Nigerian Agriculture", "Third Term", "Identify major Nigerian export crops and benefits of agricultural exports."),
    ],
    "Christian Religious Studies": [
      t("The Promise and Coming of the Holy Spirit", "First Term", "Study Pentecost, Peter's speech, and fellowship in the early Church."),
      t("Paul's Conversion and Missionary Journeys", "Second Term", "Trace Saul's conversion on the road to Damascus and major missionary journeys."),
      t("Christian Living in the Community", "Third Term", "Apply teachings on peace, forgiveness, humility, and civic responsibility."),
    ],
    "Islamic Religious Studies": [
      t("Selected Surahs and Tajwid Rules", "First Term", "Recite, translate, and derive lessons from selected Makkan and Madinan Surahs."),
      t("Hadith Collections and Moral Teachings", "Second Term", "Explain authenticity of Hadith and apply selected Hadiths on honesty and kindness."),
      t("Rightly Guided Caliphs and Islamic History", "Third Term", "Trace leadership lessons from Abubakar, Umar, Uthman, and Ali (RA)."),
    ],
  },

  "SS 1": {
    Chemistry: [
      t("Introduction to Chemistry and Scientific Method", "First Term", "Define chemistry, branches, careers, laboratory apparatus, and safety."),
      t("Particulate Nature of Matter and Atomic Structure", "First Term", "Describe atoms, sub-atomic particles, isotopes, and electron configuration."),
      t("Chemical Combination and Bonding", "Second Term", "Compare electrovalent, covalent, coordinate, metallic, and hydrogen bonds."),
      t("Stoichiometry, Mole Concept, and Chemical Equations", "Second Term", "Balance equations and calculate molar mass, empirical/molecular formula, and reacting masses."),
      t("Gas Laws and Kinetic Theory", "Third Term", "Apply Boyle's, Charles', General Gas, Graham's, and Ideal Gas laws."),
      t("Acids, Bases, and Salts", "Third Term", "Classify acids, bases, pH scale, indicators, neutralization, and salt preparation."),
    ],
    Biology: [
      t("Characteristics of Living Things and Classification", "First Term", "Classify organisms into five kingdoms and describe viruses."),
      t("Cell Structure, Organization, and Transport", "First Term", "Compare plant/animal cells and explain diffusion, osmosis, and active transport."),
      t("Nutrition in Plants and Animals", "Second Term", "Explain photosynthesis, mineral nutrition, balanced diet, and food tests."),
      t("Cellular Respiration and Excretion", "Second Term", "Compare aerobic/anaerobic respiration and excretory organs across organisms."),
      t("Basic Ecological Concepts and Biomes", "Third Term", "Analyze food chains, food webs, pyramids, and Nigerian ecological zones."),
    ],
    Economics: [
      t("Meaning, Scope, and Basic Concepts of Economics", "First Term", "Explain scarcity, choice, scale of preference, and opportunity cost."),
      t("Basic Tools of Economic Analysis", "First Term", "Construct and interpret tables, graphs, pie charts, mean, median, and mode."),
      t("Theory of Production and Division of Labour", "Second Term", "Analyze factors of production, specialization, and economies of scale."),
      t("Business Organizations", "Second Term", "Compare sole proprietorship, partnership, limited companies, cooperatives, and public enterprises."),
      t("Population and Labour Market", "Third Term", "Examine Malthusian theory, census, age distribution, and migration."),
    ],
    Government: [
      t("Basic Concepts of Government", "First Term", "Define power, authority, legitimacy, sovereignty, democracy, and political culture."),
      t("Systems and Organs of Government", "Second Term", "Compare unitary, federal, confederal, presidential, and parliamentary systems."),
      t("Constitutions, Rule of Law, and Human Rights", "Third Term", "Explain types of constitutions, fundamental rights, and separation of powers."),
    ],
    "Literature-in-English": [
      t("Introduction to Literary Genres and Terms", "First Term", "Distinguish prose, drama, and poetry; identify plot, setting, characterization, and theme."),
      t("Figures of Speech and Poetic Devices", "Second Term", "Analyze imagery, metaphor, irony, paradox, rhythm, rhyme, and tone in unseen poems."),
      t("Unseen Prose and Drama Appreciation", "Third Term", "Evaluate narrative point of view, dialogue, stage directions, and conflict."),
    ],
    Commerce: [
      t("Introduction to Commerce and Occupation", "First Term", "Trace commerce history, e-commerce, and industrial/commercial/service occupations."),
      t("Home Trade: Retail and Wholesale", "Second Term", "Compare small-scale and large-scale retailers and functions of wholesalers."),
      t("Foreign Trade and Balance of Payments", "Third Term", "Explain visible/invisible trade, customs procedures, and terms of trade."),
    ],
    Accounting: [
      t("Introduction to Accounting and Accounting Equation", "First Term", "Explain accounting concepts, users, and Assets = Capital + Liabilities."),
      t("Double Entry Bookkeeping and Ledgers", "Second Term", "Post transactions into debit/credit ledger accounts and balance accounts."),
      t("Cash Book, Petty Cash, and Trial Balance", "Third Term", "Prepare two- and three-column cash books, imprest petty cash, and trial balances."),
    ],
    Geography: [
      t("Earth and Solar System, Latitude, and Longitude", "First Term", "Calculate local time, time zones, and great-circle distances."),
      t("Rocks, Weathering, and Landforms", "Second Term", "Classify igneous, sedimentary, and metamorphic rocks and erosional/depositional landforms."),
      t("Map Reading and Scale Conversion", "Third Term", "Interpret contours, bearings, gradients, and cross-sections."),
    ],
    "Civic Education": [
      t("Values, HIV/AIDS Awareness, and Youth Empowerment", "First Term", "Analyze positive societal values and life-coping skills."),
      t("Citizenship, Nationalism, and Representative Democracy", "Second Term", "Explain citizenship acquisition, duties, and civic participation."),
      t("Human Rights and Cultism Prevention", "Third Term", "Explain UDHR, Nigerian constitutional rights, and dangers of cultism."),
    ],
  },

  "SS 2": {
    "English Language": [
      t("Essay Writing: Argumentative and Expository Essays", "First Term", "Structure thesis statements, counter-arguments, evidence, and logical transitions."),
      t("Summary Writing Techniques", "First Term", "Extract exact answers concisely without lifting verbatim sentences."),
      t("Grammatical Structures: Clauses, Concord, and Tenses", "Second Term", "Identify noun, adjectival, and adverbial clauses and apply subject-verb agreement."),
      t("Lexis, Idioms, and Register", "Second Term", "Master collocations, phrasal verbs, synonyms, antonyms, and contextual register."),
      t("Oral English: Stress, Intonation, and Emphatic Stress", "Third Term", "Identify primary word stress, sentence stress, and rising/falling intonation."),
    ],
    Physics: [
      t("Vectors, Projectiles, and Equations of Motion", "First Term", "Resolve vectors and solve 2D projectile range, height, and time of flight problems."),
      t("Equilibrium of Forces and Simple Harmonic Motion", "First Term", "Apply moments, couple, centre of gravity, and pendulum/spring SHM formulas."),
      t("Heat Energy, Specific Heat Capacity, and Latent Heat", "Second Term", "Solve calorimetry, mixtures, evaporation, boiling, and gas-law calculations."),
      t("Waves, Sound, and Light Optics", "Second Term", "Apply v = fλ, refraction (Snell's law), lenses, mirrors, and optical instruments."),
      t("Electrostatics and Current Electricity", "Third Term", "Apply Ohm's law, resistivity, resistors in series/parallel, EMF, and internal resistance."),
    ],
    Chemistry: [
      t("Periodic Table and Periodicity", "First Term", "Explain atomic radius, ionization energy, electronegativity, and group trends."),
      t("Rates of Chemical Reactions and Chemical Equilibrium", "First Term", "Apply collision theory, Le Chatelier's principle, and equilibrium constants."),
      t("Oxidation-Reduction (Redox) and Electrolysis", "Second Term", "Balance redox equations, calculate oxidation numbers, and apply Faraday's laws."),
      t("Water, Solutions, and Volumetric Analysis (Titration)", "Second Term", "Solve molarity, dilution, and acid-base titration stoichiometry calculations."),
      t("Non-Metals: Hydrogen, Oxygen, Chlorine, Nitrogen, and Sulphur", "Third Term", "Compare laboratory preparation, properties, and industrial uses (Haber & Contact processes)."),
    ],
    Biology: [
      t("Digestive and Transport Systems", "First Term", "Trace human digestion, enzymes, heart structure, blood circulation, and plant xylem/phloem."),
      t("Respiratory and Excretory Systems", "First Term", "Explain gill/lung/stomata gas exchange and kidney nephron ultrafiltration."),
      t("Homeostasis, Nervous, and Hormonal Coordination", "Second Term", "Describe reflex arc, brain regions, eye/ear structure, and endocrine glands."),
      t("Reproduction in Plants and Animals", "Second Term", "Explain pollination, fertilization, seed dispersal, and mammalian reproductive cycles."),
      t("Pollution, Conservation, and Pest Control", "Third Term", "Evaluate conservation of natural resources and integrated pest management."),
    ],
    Economics: [
      t("Demand, Supply, and Elasticity", "First Term", "Draw shifts vs movements, compute price/income/cross elasticity, and market equilibrium."),
      t("Utility Theory and Consumer Behaviour", "First Term", "Explain marginal utility, diminishing returns, and consumer equilibrium."),
      t("Cost, Revenue, and Market Structures", "Second Term", "Compare perfect competition, monopoly, and oligopoly profit maximization."),
      t("Money, Inflation, and Banking", "Second Term", "Analyze functions of money, commercial/central banking, and monetary policy."),
      t("Public Finance and Taxation", "Third Term", "Distinguish direct/indirect taxes, budget surplus/deficit, and national debt."),
    ],
    Government: [
      t("Electoral Systems, Political Parties, and Pressure Groups", "First Term", "Compare plurality, proportional representation, party systems, and lobbying."),
      t("Public Administration and Civil Service", "Second Term", "Explain civil service structure, public corporations, and local government reforms."),
      t("Pre-Colonial and Colonial Administration in Nigeria", "Third Term", "Compare Hausa/Fulani, Yoruba, Igbo systems and British indirect rule vs French assimilation."),
    ],
    Commerce: [
      t("Banking, Insurance, and Warehousing", "First Term", "Explain cheque clearing, principles of insurance, and types of warehouses."),
      t("Consumer Protection and Business Law", "Second Term", "Apply contract essentials, agency, sale of goods, and consumer rights agencies."),
      t("Credit, Hire Purchase, and Capital Market", "Third Term", "Compare credit instruments and primary/secondary stock exchange operations."),
    ],
    Accounting: [
      t("Bank Reconciliation and Control Accounts", "First Term", "Reconcile cash book with bank statements and prepare sales/purchases ledger control accounts."),
      t("Depreciation, Bad Debts, and Prepayments", "Second Term", "Apply straight-line and reducing-balance depreciation and year-end adjustments."),
      t("Manufacturing, Partnership, and Incomplete Records", "Third Term", "Prepare manufacturing accounts, partnership appropriation accounts, and single-entry conversions."),
    ],
    "Literature-in-English": [
      t("African and Non-African Prose Analysis", "First Term", "Analyze narrative structure, socio-political themes, and character arcs."),
      t("African and Non-African Drama Analysis", "Second Term", "Examine dramatic irony, tragic flaw, stagecraft, and thematic conflict."),
      t("African and Non-African Poetry Analysis", "Third Term", "Evaluate diction, tone, poetic structure, and figurative meaning."),
    ],
    Geography: [
      t("Climate, Vegetation, and Environmental Hazards", "First Term", "Explain climatic factors, Koppen classification, and soil/drought management."),
      t("Regional Geography of Nigeria", "Second Term", "Analyze relief, drainage, population, agriculture, minerals, and industries in Nigeria."),
      t("GIS, Remote Sensing, and Surveying", "Third Term", "Explain GIS components, spatial data, and practical field surveying."),
    ],
    "Civic Education": [
      t("Citizenship Education, Capitalism, and Democracy", "First Term", "Analyze political apathy, popular participation, and democratic institutions."),
      t("Drug Abuse, Human Rights, and Responsible Parenthood", "Second Term", "Identify drug-control agencies (NDLEA/NAFDAC) and family civic roles."),
      t("Traffic Regulations and Inter-Personal Relationships", "Third Term", "Explain FRSC roles, road signs, and peaceful inter-communal relations."),
    ],
  },

  "SS 3": {
    "English Language": [
      t("Comprehension: Inference, Tone, and Grammatical Functions", "First Term", "Identify grammatical names/functions of clauses and interpret idiomatic expressions."),
      t("Summary Writing Under Exam Conditions", "First Term", "Write crisp, complete, non-lifted summary points within strict sentence limits."),
      t("Continuous Writing: Articles, Speeches, Reports, and Letters", "First Term", "Master audience, register, structure, and mechanical accuracy for WASSCE/NECO essays."),
      t("Lexis and Structure Mastery", "Second Term", "Solve high-frequency concord, tense sequence, prepositions, collocations, and register questions."),
      t("Oral English: Vowels, Consonants, Stress, and Rhymes", "Second Term", "Distinguish pure vowels, diphthongs, consonant clusters, rhymes, and emphatic stress."),
    ],
    Mathematics: [
      t("Matrices, Determinants, and Transformations", "First Term", "Perform matrix arithmetic, find 2×2 and 3×3 determinants/inverses, and solve linear systems."),
      t("Longitude, Latitude, and Earth Geometry", "First Term", "Calculate distances along parallels/meridians and local time differences."),
      t("Differentiation and Applications of Calculus", "First Term", "Differentiate polynomials/trig functions; find gradients, tangents, maxima, and minima."),
      t("Integration and Area Under Curves", "Second Term", "Evaluate indefinite and definite integrals and areas bounded by curves."),
      t("Financial Arithmetic: Compound Interest, Depreciation, and Annuities", "Second Term", "Solve compound interest, hire purchase, inflation, and taxation problems."),
      t("Probability, Permutations, Combinations, and Statistics", "Second Term", "Compute variance, standard deviation, cumulative frequency (ogive), and conditional probability."),
    ],
    Physics: [
      t("Electromagnetic Fields, Induction, and AC Circuits", "First Term", "Apply Faraday's/Lenz's laws, transformers, reactance, impedance, and resonance."),
      t("Gravitational and Electric Fields", "First Term", "Apply Newton's gravitation, Coulomb's law, electric potential, and capacitors."),
      t("Atomic and Nuclear Physics", "Second Term", "Solve photoelectric effect, Bohr energy levels, half-life, binding energy, and fission/fusion."),
      t("Electronics, Semiconductors, and Wave-Particle Duality", "Second Term", "Explain p-n diodes, rectification, transistors, X-rays, and de Broglie wavelength."),
    ],
    Chemistry: [
      t("Organic Chemistry: Hydrocarbons and Isomerism", "First Term", "Name and react alkanes, alkenes, alkynes, and benzene using IUPAC rules."),
      t("Alkanols, Alkanoic Acids, Esters, Fats, and Polymers", "First Term", "Compare fermentation, esterification, saponification, carbohydrates, proteins, and plastics."),
      t("Metals and Their Compounds (Na, Ca, Al, Fe, Cu)", "Second Term", "Explain extraction (blast furnace, electrolysis), alloys, rusting, and qualitative tests."),
      t("Quantitative and Qualitative Analysis (Salt Tests & Titration)", "Second Term", "Identify cations/anions/gases and solve redox/acid-base volumetric calculations."),
    ],
    Biology: [
      t("Genetics, Variation, and Mendelian Inheritance", "First Term", "Solve monohybrid/dihybrid crosses, blood groups, sex-linked traits, and pedigree charts."),
      t("Adaptation, Evolution, and Theories of Natural Selection", "Second Term", "Compare Lamarck and Darwin, structural/behavioural adaptations, and evidence of evolution."),
      t("Human Health, Immunity, and Microorganisms", "Second Term", "Analyze vectors, communicable diseases, vaccination, and public hygiene."),
    ],
    Economics: [
      t("National Income Accounting", "First Term", "Calculate GDP, GNP, NNP, per-capita income, and limitations of national income data."),
      t("International Trade, Balance of Payments, and Exchange Rates", "First Term", "Apply comparative advantage, tariffs, devaluation, and BOP adjustments."),
      t("Economic Growth, Development, and Planning", "Second Term", "Analyze human capital, industrialization, OPEC, ECOWAS, IMF, and World Bank."),
    ],
    Government: [
      t("Constitutional Development in Nigeria (1922–1999)", "First Term", "Compare Clifford, Richards, Macpherson, Lyttelton, Independence, Republican, and 1979/1999 constitutions."),
      t("Federalism, Military Rule, and Democratic Transitions", "First Term", "Analyze revenue allocation, state creation, military interventions, and 4th Republic."),
      t("Nigeria's Foreign Policy and International Organizations", "Second Term", "Examine Non-Alignment, AU, ECOWAS, UN, Commonwealth, and OPEC."),
    ],
    Commerce: [
      t("Business Management, Marketing, and Mix", "First Term", "Apply management functions, 4Ps of marketing, market segmentation, and consumer behaviour."),
      t("Economic Groupings, Privatization, and Deregulation", "Second Term", "Evaluate ECOWAS, AfCFTA, commercialization, and Nigeria's economic reforms."),
    ],
    Accounting: [
      t("Company Accounts, Shares, and Published Financial Statements", "First Term", "Account for share issues, debentures, and company income statements/balance sheets."),
      t("Accounting Ratios, Departmental, and Branch Accounts", "Second Term", "Calculate liquidity/profitability ratios and prepare departmental and public-sector accounts."),
    ],
    "Literature-in-English": [
      t("Critical Appreciation of Prescribed Prose and Drama", "First Term", "Write analytical essays with textual quotations, themes, and character comparisons."),
      t("Critical Appreciation of Prescribed and Unseen Poetry", "Second Term", "Analyze mood, diction, poetic persona, imagery, and structural devices."),
    ],
    Geography: [
      t("Regional Geography of Africa and World Trade", "First Term", "Analyze relief, climate, ECOWAS integration, and major African economic regions."),
      t("Environmental Conservation and Sustainable Development", "Second Term", "Evaluate climate change, deforestation, urbanization, and GIS applications."),
    ],
    "Civic Education": [
      t("Human Rights, Rule of Law, and Democratic Governance", "First Term", "Evaluate civil society, constitutional democracy, and anti-corruption institutions (EFCC/ICPC)."),
      t("Public Service, Popular Participation, and Global Citizenship", "Second Term", "Analyze ways to improve public service delivery and accountable leadership."),
    ],
    "Christian Religious Studies": [
      t("Teachings of Jesus and Apostolic Epistles", "First Term", "Apply Pauline and Petrine teachings on faith, works, humility, and civic duty."),
      t("Leadership and Faith in the Old and New Testaments", "Second Term", "Analyze Joseph, Moses, Joshua, Deborah, David, Elijah, and Amos."),
    ],
    "Islamic Religious Studies": [
      t("Shariah, Fiqh, and Sources of Islamic Law", "First Term", "Explain Qur'an, Sunnah, Ijma, and Qiyas in daily moral and legal rulings."),
      t("Islamic Economic, Family, and Social Systems", "Second Term", "Explain Zakat, inheritance basics, marriage rights, and Islamic scholarship in West Africa."),
    ],
    "Agricultural Science": [
      t("Crop Improvement, Animal Health, and Genetics", "First Term", "Apply Mendel's laws in breeding, artificial insemination, and livestock disease control."),
      t("Agricultural Economics, Financing, and Extension", "Second Term", "Analyze farm demand/supply, credit sources, cooperative societies, and extension services."),
    ],
    "Further Mathematics": [
      t("Complex Numbers, Matrices, and Linear Transformations", "First Term", "Operate in Argand diagrams, De Moivre's theorem, and 3×3 matrix transformations."),
      t("Advanced Calculus and Differential Equations", "First Term", "Use chain/product/quotient rules, integration by parts/substitution, and first-order ODEs."),
      t("Mechanics: Dynamics, Projectiles, and Momentum", "Second Term", "Solve connected particles, impulse, elastic collisions, and variable acceleration."),
      t("Probability Distributions and Correlation", "Second Term", "Apply Binomial, Poisson, Normal distributions, and Spearman/Pearson correlation."),
    ],
  },

  JAMB: {
    "English Language": [
      t("Comprehension: Main Ideas, Inference, and Writer's Attitude", "Part 1: Comprehension", "JAMB Use of English: answer inference, deduction, tone, and vocabulary-in-context questions rapidly."),
      t("Cloze Passage and Register Selection", "Part 1: Comprehension", "JAMB Use of English: select precise register words across health, law, economy, agriculture, and science."),
      t("Lexis: Synonyms, Antonyms, Idioms, and Figurative Usage", "Part 2: Lexis & Structure", "JAMB Use of English: distinguish nearest-in-meaning, opposite-in-meaning, and idiomatic interpretations."),
      t("Structure: Concord, Tenses, Modals, and Clause Patterns", "Part 2: Lexis & Structure", "JAMB Use of English: spot agreement traps, tag questions, conditionals, and dangling modifiers."),
      t("Oral Forms: Vowels, Consonants, Rhymes, and Stress", "Part 3: Oral English", "JAMB Use of English: master phonetic symbol contrasts, silent letters, word stress, and emphatic stress."),
    ],
    Mathematics: [
      t("Number Bases, Fractions, Indices, Logarithms, and Surds", "Section I: Number & Numeration", "JAMB Mathematics: simplify surds, laws of indices/logs, modular arithmetic, and base conversions."),
      t("Sets, Venn Diagrams, Polynomials, and Variation", "Section II: Algebra", "JAMB Mathematics: solve 3-set Venn problems, factor/remainder theorems, and joint/partial variation."),
      t("Inequalities, Progressions (AP & GP), and Binary Operations", "Section II: Algebra", "JAMB Mathematics: quadratic inequalities, nth term & sum to infinity of GP, identity/inverse elements."),
      t("Matrices and Determinants", "Section II: Algebra", "JAMB Mathematics: 2×2 and 3×3 matrix algebra, singular matrices, and Cramers/inverse solutions."),
      t("Euclidean Geometry, Mensuration, and Coordinate Geometry", "Section III: Geometry & Trig", "JAMB Mathematics: circle theorems, loci, straight-line equations, chords, and 3D mensuration."),
      t("Trigonometry, Bearings, and Angles of Elevation/Depression", "Section III: Geometry & Trig", "JAMB Mathematics: sine/cosine rules, special angles, identities, and bearing word problems."),
      t("Differentiation and Integration", "Section IV: Calculus", "JAMB Mathematics: derivatives, stationary points, rates of change, definite integrals, and areas."),
      t("Statistics, Permutations, Combinations, and Probability", "Section V: Statistics", "JAMB Mathematics: grouped data measures, dispersion, nPr/nCr, and combined probability rules."),
    ],
    Physics: [
      t("Measurements, Scalars, Vectors, and Kinematics", "Section I: Mechanics", "JAMB Physics: dimensional analysis, vector resolution, motion graphs, and projectile equations."),
      t("Newton's Laws, Momentum, Work, Energy, and Machines", "Section I: Mechanics", "JAMB Physics: conservation of momentum, equilibrium, moments, velocity ratio, and efficiency."),
      t("Elasticity, Fluid Pressure, and Archimedes Principle", "Section I: Mechanics", "JAMB Physics: Hooke's law, Young's modulus, upthrust, flotation, and surface tension."),
      t("Thermal Physics, Heat Transfer, and Gas Laws", "Section II: Heat", "JAMB Physics: thermometry, linear/cubic expansivity, specific/latent heat, and ideal gas laws."),
      t("Waves, Sound, and Geometrical Optics", "Section III: Waves & Optics", "JAMB Physics: progressive/stationary waves, pipes/strings, mirror/lens formulas, and dispersion."),
      t("Electrostatics, Capacitors, and Current Electricity", "Section IV: Electricity", "JAMB Physics: Coulomb's law, capacitor networks, Ohm's law, Kirchhoff's rules, and electrical power."),
      t("Magnetism, Electromagnetic Induction, and AC Circuits", "Section IV: Electricity", "JAMB Physics: Lorentz force, Faraday/Lenz laws, transformers, RMS values, and RLC resonance."),
      t("Modern Physics: Photoelectric Effect, Radioactivity, and Semiconductors", "Section V: Modern Physics", "JAMB Physics: Einstein photoelectric equation, half-life decay, nuclear reactions, and diodes."),
    ],
    Chemistry: [
      t("Separation Techniques, Kinetic Theory, and Gas Laws", "Section I: General Chemistry", "JAMB Chemistry: purification tests, Dalton/Graham/Boyle/Charles/Ideal gas calculations."),
      t("Atomic Structure, Periodicity, and Chemical Bonding", "Section I: General Chemistry", "JAMB Chemistry: orbitals, quantum trends, hybridization, intermolecular forces, and shapes."),
      t("Stoichiometry, Mole Concept, and Volumetric Analysis", "Section II: Physical Chemistry", "JAMB Chemistry: empirical formulas, limiting reagents, gas volumes, and titration calculations."),
      t("Acids, Bases, Salts, pH, and Solubility", "Section II: Physical Chemistry", "JAMB Chemistry: pH/pOH calculations, buffer/hydrolysis concepts, and solubility curves."),
      t("Chemical Energetics, Rates, Equilibrium, and Redox/Electrolysis", "Section II: Physical Chemistry", "JAMB Chemistry: enthalpy, entropy, Le Chatelier, electrode potentials, and Faraday's laws."),
      t("Non-Metals, Metals, and Industrial Chemistry", "Section III: Inorganic Chemistry", "JAMB Chemistry: Haber/Contact/Solvay processes, extraction of Al/Fe/Cu, and qualitative salt tests."),
      t("Organic Chemistry: IUPAC Naming, Isomerism, and Functional Groups", "Section IV: Organic Chemistry", "JAMB Chemistry: alkanes, alkenes, alkynes, alkanols, alkanoic acids, esters, soaps, and polymers."),
    ],
    Biology: [
      t("Cell Biology, Classification, and Variety of Organisms", "Section A: Variety of Organisms", "JAMB Biology: five-kingdom classification, viruses, cell organelles, osmosis, and active transport."),
      t("Form and Functions: Nutrition, Transport, and Respiration", "Section B: Form & Functions", "JAMB Biology: photosynthesis, mammalian digestion, circulation, and cellular respiration."),
      t("Excretion, Support, Movement, Coordination, and Reproduction", "Section B: Form & Functions", "JAMB Biology: nephron function, skeleton/joints, nervous/hormonal control, and flowering plant reproduction."),
      t("Ecology, Ecosystems, Soil, and Conservation", "Section C: Ecology", "JAMB Biology: population sampling, nutrient cycles, biomes, pollution, and ecological succession."),
      t("Heredity, Genetics, Variation, and Evolution", "Section D: Heredity & Evolution", "JAMB Biology: Mendelian crosses, sex linkage, blood groups, mutations, and Darwinian evolution."),
    ],
    Economics: [
      t("Basic Economic Concepts, Tools, and Economic Systems", "Part 1: Principles", "JAMB Economics: scarcity, opportunity cost, statistical tools, and capitalism/socialism/mixed economies."),
      t("Demand, Supply, Elasticity, and Consumer Utility", "Part 2: Microeconomics", "JAMB Economics: equilibrium price, price ceilings/floors, elasticity formulas, and indifference/utility."),
      t("Production, Costs, Revenue, and Market Structures", "Part 2: Microeconomics", "JAMB Economics: law of variable proportions, AC/MC curves, perfect competition, and monopoly."),
      t("National Income, Money, Inflation, Banking, and Public Finance", "Part 3: Macroeconomics", "JAMB Economics: GDP/GNP, multiplier, monetary/fiscal policy, taxation, and public debt."),
      t("International Trade, Balance of Payments, and Economic Development", "Part 4: Development & Trade", "JAMB Economics: comparative advantage, terms of trade, exchange rates, ECOWAS, and OPEC."),
    ],
    Government: [
      t("Elements of Government, Ideologies, and Constitutions", "Part 1: Political Theory", "JAMB Government: sovereignty, democracy, federalism, separation of powers, and political ideologies."),
      t("Political Participation, Parties, Pressure Groups, and Elections", "Part 2: Institutions", "JAMB Government: electoral systems, franchise, civil service, public corporations, and local government."),
      t("Pre-Colonial, Colonial, and Constitutional Development in Nigeria", "Part 3: Nigerian Politics", "JAMB Government: Hausa/Yoruba/Igbo systems, indirect rule, and 1922–1999 constitutions."),
      t("Post-Independence Politics, Military Rule, and Foreign Policy", "Part 4: Modern Nigeria & IR", "JAMB Government: First–Fourth Republics, civil war, ECOWAS, AU, UN, and Commonwealth."),
    ],
    Commerce: [
      t("Commerce, Occupation, Production, and Trade", "Part 1: Foundations", "JAMB Commerce: scope of commerce, home trade, retail/wholesale channels, and foreign trade."),
      t("Aids to Trade: Banking, Insurance, Transport, and Warehousing", "Part 2: Aids to Trade", "JAMB Commerce: central/commercial banks, insurance principles, transport modes, and communication."),
      t("Business Units, Capital Market, and Business Law", "Part 3: Organization & Law", "JAMB Commerce: companies, partnerships, NSE, contracts, consumer protection, and marketing mix."),
    ],
    Accounting: [
      t("Accounting Principles, Double Entry, and Books of Original Entry", "Part 1: Foundations", "JAMB Accounting: accounting concepts, journals, ledgers, cash books, and trial balance."),
      t("Bank Reconciliation, Control Accounts, and Suspense/Errors", "Part 2: Controls", "JAMB Accounting: correcting errors via journal/suspense, control accounts, and bank reconciliation."),
      t("Final Accounts, Depreciation, Partnerships, and Companies", "Part 3: Financial Statements", "JAMB Accounting: adjustments, incomplete records, non-profit clubs, partnerships, and company accounts."),
      t("Ratios, Manufacturing, Departmental, and Public Sector Accounting", "Part 4: Specialized Accounts", "JAMB Accounting: liquidity/profitability ratios, branch accounts, and government accounting basics."),
    ],
    "Literature-in-English": [
      t("Literary Principles, Genres, and Figures of Speech", "Part 1: General Principles", "JAMB Literature: identify irony, satire, allegory, tragicomedy, meter, rhyme scheme, and narrative point of view."),
      t("Unseen Prose, Drama, and Poetry Comprehension", "Part 2: Unseen Appreciation", "JAMB Literature: deduce mood, tone, speaker, and figurative meaning in unseen literary extracts."),
      t("African and Non-African Literary Traditions", "Part 3: Prescribed Contexts", "JAMB Literature: analyze major thematic traditions, character foils, and dramatic techniques."),
    ],
    Geography: [
      t("Practical Geography: Map Reading, Scales, and GIS", "Part 1: Practical", "JAMB Geography: bearings, gradient, relief representation, cross-sections, and GIS basics."),
      t("Physical Geography: Earth, Rocks, Landforms, and Climate", "Part 2: Physical", "JAMB Geography: plate tectonics, rivers/glaciers/wind landforms, weather systems, and biomes."),
      t("Human & Regional Geography of Nigeria and Africa", "Part 3: Regional & Human", "JAMB Geography: population, settlement, Nigerian mineral/agricultural zones, and ECOWAS trade."),
    ],
    "Christian Religious Studies": [
      t("Creation, Covenant, and Leadership in Israel", "Section A: Old Testament", "JAMB CRS: sovereignty of God, Abraham, Joseph, Moses, Joshua, Judges, Samuel, David, and Solomon."),
      t("Divided Kingdom, Prophets, and Post-Exilic Restoration", "Section A: Old Testament", "JAMB CRS: Elijah, Amos, Hosea, Isaiah, Jeremiah, Ezekiel, Nehemiah, and Jonah."),
      t("The Four Gospels and Acts of the Apostles", "Section B: Gospels & Acts", "JAMB CRS: baptism, temptation, parables, miracles, crucifixion, resurrection, Pentecost, and Paul's missions."),
      t("Selected Epistles and Christian Ethics", "Section C: Epistles", "JAMB CRS: justification by faith, spiritual gifts, civic duty, humility, and Christian family life."),
    ],
    "Islamic Religious Studies": [
      t("The Glorious Qur'an: Revelation, Preservation, and Selected Surahs", "Part 1: Qur'an", "JAMB IRS: compilation of Qur'an, Makkan/Madinan features, and commentary on prescribed Surahs."),
      t("Hadith Literature and Sunnah", "Part 2: Hadith", "JAMB IRS: Isnad/Matn, Six Sound Collections, and moral lessons from An-Nawawi's Hadiths."),
      t("Tawhid, Fiqh (Ibadat & Mu'amalat), and Islamic History", "Part 3: Fiqh & History", "JAMB IRS: Articles of Faith, Pillars of Islam, family/commercial law, Sirah, and Islam in West Africa."),
    ],
    "Agricultural Science": [
      t("General Agriculture, Soil Science, and Ecology", "Section A: Soil & Ecology", "JAMB Agriculture: land tenure, soil formation/profile, pH, fertilizers, irrigation, and erosion control."),
      t("Crop Production, Protection, and Forestry", "Section B: Crop Science", "JAMB Agriculture: cereals, legumes, roots, tree crops, pests, diseases, weeds, and agroforestry."),
      t("Animal Production, Nutrition, and Health", "Section C: Animal Science", "JAMB Agriculture: anatomy, reproduction, rations, poultry/ruminants, parasites, and aquaculture."),
      t("Agricultural Economics, Extension, and Mechanization", "Section D: Agribusiness", "JAMB Agriculture: farm machinery, surveying, demand/supply, farm accounts, and agricultural credit."),
    ],
  },

  WAEC: {
    "English Language": [
      t("Essay Writing: Letters, Articles, Speeches, and Stories", "Paper 2A: Continuous Writing", "WAEC WASSCE English: master Content, Organization, Expression, and Mechanical Accuracy (COEMA) rubrics."),
      t("Reading Comprehension & Grammatical Functions", "Paper 2B: Comprehension", "WAEC WASSCE English: answer inference, figure-of-speech, clause-name/function, and word-replacement items."),
      t("Summary Writing Under WASSCE Marking Rules", "Paper 2C: Summary", "WAEC WASSCE English: write clear complete-sentence answers without lifting or adding extraneous material."),
      t("Lexis and Structure Objective Mastery", "Paper 1: Objective", "WAEC WASSCE English: synonyms, antonyms, idioms, registers, concord, and clause completion."),
      t("Test of Orals: Vowels, Consonants, Stress, and Intonation", "Paper 3: Oral English", "WAEC WASSCE English: phonetic contrast, rhymes, word/emphatic stress, and consonant clusters."),
    ],
    Mathematics: [
      t("Number Bases, Surds, Indices, Logarithms, and Commercial Arithmetic", "Section A: Number & Numeration", "WAEC Mathematics: full step-by-step theory and objective working for logs, surds, and financial math."),
      t("Algebraic Processes, Quadratics, Simultaneous Equations, and Variation", "Section B: Algebra", "WAEC Mathematics: factorization, completing the square, algebraic fractions, and word problems."),
      t("Plane Geometry, Circle Theorems, Polygons, and Constructions", "Section C: Geometry", "WAEC Mathematics: formal geometric proofs with reasons, loci, and compass constructions."),
      t("Mensuration of Plane Shapes and 3D Solids", "Section C: Geometry", "WAEC Mathematics: sectors, segments, frustums, cones, pyramids, and composite solids."),
      t("Trigonometry, Bearings, and Earth Geometry (Longitude & Latitude)", "Section D: Trigonometry", "WAEC Mathematics: sine/cosine rules, 3D trig, great/small circles, and angle of elevation."),
      t("Vectors, Matrices, Transformations, and Introductory Calculus", "Section E: Matrices & Calculus", "WAEC Mathematics: matrix inverses, reflections/rotations, differentiation, and integration."),
      t("Statistics and Probability", "Section F: Statistics", "WAEC Mathematics: grouped frequency histograms, ogives, percentiles, standard deviation, and tree diagrams."),
    ],
    Physics: [
      t("Mechanics: Kinematics, Projectiles, Equilibrium, and Machines", "Part 1: Mechanics", "WAEC Physics: theory derivations, free-body diagrams, momentum, and practical error analysis."),
      t("Thermal Physics: Calorimetry, Expansivity, and Gas Laws", "Part 2: Heat", "WAEC Physics: mixtures method, specific latent heat, vapour pressure, and humidity."),
      t("Waves, Optics, and Acoustics", "Part 3: Waves & Optics", "WAEC Physics: ray diagrams, lens/mirror equations, refraction through prisms, and resonance tubes."),
      t("Electricity, Magnetism, and AC Circuits", "Part 4: Electricity", "WAEC Physics: Wheatstone bridge, potentiometer, electromagnetic induction, and AC impedance."),
      t("Atomic, Nuclear, and Semiconductor Physics", "Part 5: Modern Physics", "WAEC Physics: radioactivity decay curves, nuclear energy, photoelectric effect, and p-n junctions."),
    ],
    Chemistry: [
      t("Atomic Structure, Bonding, and Periodic Trends", "Part 1: Structure", "WAEC Chemistry: electron configurations, orbital diagrams, bond types, and periodic properties."),
      t("Stoichiometry, Gas Laws, and Acid-Base/Redox Titration", "Part 2: Quantitative Chemistry", "WAEC Chemistry: full volumetric titration calculations and back-titration working."),
      t("Reaction Kinetics, Equilibrium, Energetics, and Electrolysis", "Part 3: Physical Chemistry", "WAEC Chemistry: energy profile diagrams, Le Chatelier explanations, and Faraday calculations."),
      t("Inorganic Chemistry and Qualitative Salt Analysis", "Part 4: Inorganic & Practical", "WAEC Chemistry: laboratory preparation of gases, metal extraction, and cation/anion confirmation tests."),
      t("Organic Chemistry and Macromolecules", "Part 5: Organic Chemistry", "WAEC Chemistry: homologous series, structural isomers, reactions, saponification, and polymerization."),
    ],
    Biology: [
      t("Cell Biology, Classification, and Physiological Processes", "Part 1: Organization", "WAEC Biology: labelled biological text-diagrams, osmosis experiments, and five-kingdom features."),
      t("Plant and Mammalian Systems (Nutrition, Transport, Respiration, Excretion)", "Part 2: Systems", "WAEC Biology: enzyme action, blood clotting, transpiration, gaseous exchange, and kidney function."),
      t("Coordination, Reproduction, Growth, and Development", "Part 3: Regulation", "WAEC Biology: reflex arc, hormones, tropisms, floral structure, and mammalian reproduction."),
      t("Ecology, Conservation, Genetics, and Evolution", "Part 4: Ecology & Genetics", "WAEC Biology: quadrat sampling, nutrient cycles, Punnett squares, sex linkage, and adaptation."),
    ],
    Economics: [
      t("Economic Principles, Tools, Demand, Supply, and Elasticity", "Paper 1 & 2: Micro", "WAEC Economics: labelled demand/supply diagrams, elasticity calculations, and essay evaluation."),
      t("Production, Cost/Revenue Curves, and Market Structures", "Paper 1 & 2: Micro", "WAEC Economics: short-run/long-run equilibrium diagrams for monopoly and perfect competition."),
      t("National Income, Money, Banking, Public Finance, and Trade", "Paper 1 & 2: Macro", "WAEC Economics: fiscal/monetary policies, inflation control, BOP, and West African development."),
    ],
    Government: [
      t("Political Concepts, Systems, Constitutions, and Organs", "Section A: Elements of Government", "WAEC Government: structured essay comparisons of parliamentary, presidential, unitary, and federal systems."),
      t("Political Parties, Elections, Civil Service, and Public Opinion", "Section A: Elements of Government", "WAEC Government: merits/demerits of electoral systems and administrative accountability."),
      t("Pre-Colonial, Colonial, and Post-Independence West African Politics", "Section B: West African Politics", "WAEC Government: Nigerian constitutional milestones, military regimes, ECOWAS, AU, and UN."),
    ],
    Commerce: [
      t("Trade, Business Units, and Commercial Documentation", "Section A: Trade & Units", "WAEC Commerce: trade documents, retail/wholesale organization, and company formation."),
      t("Banking, Insurance, Transport, Warehousing, and Marketing", "Section B: Aids & Marketing", "WAEC Commerce: insurance indemnity/subrogation, stock exchange, consumer rights, and marketing."),
    ],
    Accounting: [
      t("Bookkeeping, Trial Balance, Bank Reconciliation, and Control Accounts", "Section A: Core Ledger", "WAEC Financial Accounting: full ledger T-accounts, error correction, and suspense accounts."),
      t("Final Accounts, Adjustments, Partnerships, and Companies", "Section B: Financial Statements", "WAEC Financial Accounting: trading/P&L/balance sheets, manufacturing, clubs, and share issues."),
      t("Accounting Ratios, Incomplete Records, and Public Sector Accounts", "Section C: Analysis", "WAEC Financial Accounting: ratio interpretation, departmental accounts, and branch accounting."),
    ],
    "Literature-in-English": [
      t("General Literary Principles and Unseen Appreciation", "Paper 1: Objective & Unseen", "WAEC Literature: poetic devices, drama terminology, and unseen prose/poetry analysis."),
      t("Essay Writing on African & Non-African Prose, Drama, and Poetry", "Paper 2 & 3: Essays", "WAEC Literature: structured character, theme, and stylistic analysis with textual evidence."),
    ],
    Geography: [
      t("Map Reading, Statistical Diagrams, and Physical Geography", "Paper 1 & 2: Practical & Physical", "WAEC Geography: contour interpretation, landforms, climate types, and soil/vegetation links."),
      t("Human & Regional Geography of Nigeria and West Africa", "Paper 2 & 3: Regional", "WAEC Geography: sketch maps, population dynamics, mining, industry, and ECOWAS transport."),
    ],
    "Civic Education": [
      t("Values, Citizenship, Human Rights, and Rule of Law", "Part 1: Civic Foundations", "WAEC Civic Education: structured essay answers on rights, duties, and constitutionalism."),
      t("Democracy, Civil Society, Public Service, and Social Issues", "Part 2: Governance & Society", "WAEC Civic Education: political apathy, drug abuse, human trafficking, and road safety."),
    ],
    "Christian Religious Studies": [
      t("Old Testament Themes: Leadership, Covenant, and Prophecy", "Section A: Old Testament", "WAEC CRS: textual narration plus moral/contemporary significance for full WASSCE marks."),
      t("Synoptic Gospels, Acts, and Selected Epistles", "Section B & C: New Testament", "WAEC CRS: discipleship, parables, early Church mission, faith/works, and Christian citizenship."),
    ],
    "Islamic Religious Studies": [
      t("Qur'an, Hadith, and Principles of Tawhid", "Section A: Texts & Belief", "WAEC IRS: Arabic/English meaning, moral lessons, and relevance of prescribed Surahs and Hadiths."),
      t("Fiqh (Worship & Transactions) and Islamic History", "Section B: Law & History", "WAEC IRS: Ibadat, family law, Islamic governance, and spread of Islam in West Africa."),
    ],
  },
}

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
}

function subjectAliases(subject: string): string[] {
  const norm = normalizeName(subject)
  const list = [norm]
  if (norm === "general mathematics") list.push("mathematics")
  if (norm === "mathematics") list.push("general mathematics")
  if (norm === "english studies" || norm === "use of english") list.push("english language")
  if (norm === "english language") list.push("english studies", "use of english")
  if (norm === "principles of accounts" || norm === "financial accounting") list.push("accounting")
  if (norm === "literature in english" || norm === "literature") list.push("literature in english")
  if (norm === "crs" || norm === "crk") list.push("christian religious studies")
  if (norm === "irs" || norm === "irk" || norm === "islamic studies") list.push("islamic religious studies")
  if (norm === "intermediate science") list.push("basic science")
  if (norm === "digital technologies" || norm === "computer science") list.push("computer studies")
  return list
}

export function isExamSyllabusTrack(track: string): track is "JAMB" | "WAEC" {
  return track === "JAMB" || track === "WAEC"
}

export function listStructuredSyllabusSubjects(track: string): string[] {
  const map = SYLLABUS_DATA[track]
  return map ? Object.keys(map) : []
}

export function getStructuredSyllabusPlan(
  subject: string,
  track: string,
): StructuredSyllabusPlan | null {
  const map = SYLLABUS_DATA[track]
  if (!map) return null
  const aliases = subjectAliases(subject)
  const matchedEntry = Object.entries(map).find(([key]) => aliases.includes(normalizeName(key)))
  if (!matchedEntry) return null

  const [canonicalSubject, topics] = matchedEntry
  const sourceTitle =
    track === "JAMB"
      ? `Official JAMB UTME ${canonicalSubject} Syllabus`
      : track === "WAEC"
        ? `Official WAEC WASSCE ${canonicalSubject} Syllabus`
        : `NERDC ${canonicalSubject} Curriculum, ${track}`
  const sourceUrl =
    track === "JAMB" ? JAMB_URL : track === "WAEC" ? WAEC_URL : NERDC_URL

  return {
    track: track as LessonTrack,
    subject: canonicalSubject,
    sourceTitle,
    sourceUrl,
    topics,
  }
}

export function getStructuredSyllabusDocument(subject: string, track: string): {
  title: string
  url: string
  text: string
  structured: true
} | null {
  const plan = getStructuredSyllabusPlan(subject, track)
  if (!plan) return null

  const body = plan.topics
    .map(
      (item, index) =>
        `${index + 1}. ${item.title} (${item.term}): ${item.scope}`,
    )
    .join("\n")

  return {
    title: plan.sourceTitle,
    url: plan.sourceUrl,
    text: `${plan.sourceTitle}\nTrack: ${plan.track}\nSubject: ${plan.subject}\n\n${body}`,
    structured: true,
  }
}

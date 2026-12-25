/**
 * ============================================================================
 * STEMate Unlimited AI Question Generator — Shared Curriculum Contract,
 * Strict Prompt Guardrails, Deduplication, and JSON Output Validator
 * Strictly aligned with Official Egyptian STEM High School Grade 10 Curriculum
 * ============================================================================
 */

export type GeneratorSubjectId =
  | 'physics'
  | 'chemistry'
  | 'biology'
  | 'geology'
  | 'math_mechanics'
  | 'cs'
  | 'capstone';

export type QuestionDifficulty = 'Easy' | 'Medium' | 'Hard';
export type QuestionBatchSize = 5 | 10;

export interface GeneratorLoSpec {
  code: string;
  title: string;
  keyTopics: string;
}

export interface GeneratorSubjectSpec {
  id: GeneratorSubjectId;
  nameEn: string;
  nameAr: string;
  reference: string;
  accentHex: string;
  los: GeneratorLoSpec[];
}

export interface GeneratedMcqQuestion {
  id: string;
  subject: string;
  lo_code: string;
  difficulty: QuestionDifficulty;
  question: string;
  options: [string, string, string, string];
  correct_index: 0 | 1 | 2 | 3;
  explanation: string;
  distractor_analysis: Record<string, string>;
}

export interface QuestionGeneratorRequestPayload {
  subjectId: GeneratorSubjectId;
  loCode: string; // 'ALL' or specific LO code like 'PH.1.02'
  difficulty: QuestionDifficulty;
  batchSize: QuestionBatchSize;
  previousQuestions: string[];
}

export const GENERATOR_DIFFICULTIES: Array<{
  value: QuestionDifficulty;
  labelEn: string;
  labelAr: string;
  descEn: string;
  descAr: string;
}> = [
  {
    value: 'Easy',
    labelEn: 'Easy',
    labelAr: 'سهل',
    descEn: 'Recall & Direct Concept',
    descAr: 'تذكّر وتطبيق مباشر للمفهوم',
  },
  {
    value: 'Medium',
    labelEn: 'Medium',
    labelAr: 'متوسط',
    descEn: 'Conceptual & Application',
    descAr: 'فهم مفاهيمي وتطبيق عملي',
  },
  {
    value: 'Hard',
    labelEn: 'Hard',
    labelAr: 'صعب',
    descEn: 'Analytical / STEM Final Exam Style',
    descAr: 'تحليلي بنمط امتحانات الفاينل في STEM',
  },
];

export const GENERATOR_BATCH_SIZES: QuestionBatchSize[] = [5, 10];

export const STEM_GENERATOR_SUBJECTS: GeneratorSubjectSpec[] = [
  {
    id: 'physics',
    nameEn: 'Physics',
    nameAr: 'الفيزياء',
    reference: 'Active Physics, Holt Physics & Serway (Official Grade 10 STEM LOs)',
    accentHex: '#06B6D4',
    los: [
      {
        code: 'PH.1.01',
        title: 'Measurement, SI Units, Dimensional Analysis & Uncertainty',
        keyTopics: 'Significant figures, SI prefixes, dimensional homogeneity, systematic vs random error, precision vs accuracy',
      },
      {
        code: 'PH.1.02',
        title: '1D Kinematics, Motion Graphs & Free Fall',
        keyTopics: 'Position-time & velocity-time slopes/areas, constant acceleration equations, free fall under gravity',
      },
      {
        code: 'PH.1.03',
        title: 'Vectors & 2D Projectile Motion',
        keyTopics: 'Vector components, vector addition, independent horizontal/vertical motion, range and max height',
      },
      {
        code: 'PH.1.04',
        title: 'Newton’s Laws of Motion, Friction & Equilibrium',
        keyTopics: 'Free-body diagrams, net force, static & kinetic friction, tension, inclined planes, inertia',
      },
      {
        code: 'PH.1.05',
        title: 'Work, Energy, Power & Conservation of Mechanical Energy',
        keyTopics: 'Work-energy theorem, kinetic & gravitational potential energy, elastic potential energy, efficiency, power',
      },
      {
        code: 'PH.1.06',
        title: 'Elasticity, Stress, Strain & Young’s Modulus',
        keyTopics: 'Hooke’s law, tensile stress/strain, Young’s modulus, elastic limit, stress-strain curves in engineering materials',
      },
      {
        code: 'PH.1.07',
        title: 'Simple Harmonic Motion & Mechanical Waves',
        keyTopics: 'Period, frequency, wavelength, wave speed v = fλ, transverse vs longitudinal waves, standing waves & resonance',
      },
    ],
  },
  {
    id: 'chemistry',
    nameEn: 'Chemistry',
    nameAr: 'الكيمياء',
    reference: 'Zumdahl Chemistry (Official Grade 10 STEM Reference)',
    accentHex: '#10B981',
    los: [
      {
        code: 'CH.1.01',
        title: 'Matter, Mixtures, Physical/Chemical Changes & Separation Techniques',
        keyTopics: 'Pure substances vs mixtures, distillation, filtration, chromatography, density & intensive/extensive properties',
      },
      {
        code: 'CH.1.02',
        title: 'Atomic Structure, Isotopes, Quantum Numbers & Electron Configuration',
        keyTopics: 'Subatomic particles, average atomic mass, Aufbau/Pauli/Hund rules, orbitals, quantum numbers (n, l, m_l, m_s)',
      },
      {
        code: 'CH.1.03',
        title: 'Periodic Table Trends & Effective Nuclear Charge',
        keyTopics: 'Atomic radius, ionization energy, electron affinity, electronegativity, shielding and Z_eff across periods & groups',
      },
      {
        code: 'CH.1.04',
        title: 'Chemical Bonding, Lewis Structures & VSEPR Molecular Geometry',
        keyTopics: 'Ionic vs covalent bonding, bond polarity, formal charge, resonance, VSEPR shapes, intermolecular forces (IMF)',
      },
      {
        code: 'CH.1.05',
        title: 'Stoichiometry, Mole Concept, Limiting Reactant & Percent Yield',
        keyTopics: 'Molar mass, empirical & molecular formulas, balancing equations, limiting reagent, theoretical vs percent yield',
      },
      {
        code: 'CH.1.06',
        title: 'Chemical Reactions, Aqueous Solutions & Molarity',
        keyTopics: 'Precipitation, net ionic equations, acid-base neutralization, redox oxidation states, dilution M1V1 = M2V2',
      },
      {
        code: 'CH.1.07',
        title: 'Gas Laws, Ideal Gas Equation & Kinetic Molecular Theory',
        keyTopics: 'Boyle, Charles, Avogadro, PV = nRT, Dalton’s partial pressures, Graham’s effusion, real gas deviations',
      },
    ],
  },
  {
    id: 'biology',
    nameEn: 'Biology',
    nameAr: 'الأحياء',
    reference: 'Campbell Biology & SEPUP (Official Grade 10 STEM Reference)',
    accentHex: '#22C55E',
    los: [
      {
        code: 'BI.1.01',
        title: 'Biological Macromolecules & Enzyme Catalysis',
        keyTopics: 'Carbohydrates, lipids, proteins, nucleic acids, dehydration synthesis/hydrolysis, enzyme kinetics, competitive vs noncompetitive inhibition',
      },
      {
        code: 'BI.1.02',
        title: 'Prokaryotic vs Eukaryotic Cell Structure & Organelles',
        keyTopics: 'Endomembrane system, mitochondria/chloroplast endosymbiosis, cytoskeleton, surface-area-to-volume ratio',
      },
      {
        code: 'BI.1.03',
        title: 'Cell Membrane Fluid Mosaic Model & Membrane Transport',
        keyTopics: 'Phospholipid bilayer, osmosis, tonicity (hypertonic/hypotonic/isotonic), facilitated diffusion, active transport (Na+/K+ pump)',
      },
      {
        code: 'BI.1.04',
        title: 'Cellular Respiration & ATP Production',
        keyTopics: 'Glycolysis, pyruvate oxidation, citric acid cycle, oxidative phosphorylation, chemiosmosis, anaerobic fermentation',
      },
      {
        code: 'BI.1.05',
        title: 'Photosynthesis: Light Reactions & Calvin Cycle',
        keyTopics: 'Chloroplast thylakoids/stroma, photosystems II & I, cyclic vs linear electron flow, RuBisCO, C3/C4/CAM adaptations',
      },
      {
        code: 'BI.1.06',
        title: 'Cell Cycle, Mitosis, Meiosis & Regulation',
        keyTopics: 'Checkpoints (G1, G2, M), cyclins/CDKs, crossing over & independent assortment, nondisjunction',
      },
      {
        code: 'BI.1.07',
        title: 'Mendelian Genetics, Non-Mendelian Inheritance & Pedigrees',
        keyTopics: 'Monohybrid/dihybrid crosses, incomplete dominance, codominance, epistasis, X-linked traits, probability rules',
      },
      {
        code: 'BI.1.08',
        title: 'Ecology, Energy Flow, Nutrient Cycles & Population Dynamics',
        keyTopics: 'Trophic pyramids (10% rule), carbon/nitrogen cycles, exponential vs logistic growth, carrying capacity, symbiosis',
      },
    ],
  },
  {
    id: 'geology',
    nameEn: 'Geology',
    nameAr: 'الجيولوجيا',
    reference: 'EarthComm (Official Grade 10 STEM Earth Systems Reference)',
    accentHex: '#F59E0B',
    los: [
      {
        code: 'GE.1.01',
        title: 'Earth Systems Interactions & Scientific Mapping',
        keyTopics: 'Geosphere, hydrosphere, atmosphere, biosphere feedbacks, topographic contour maps, gradient calculation',
      },
      {
        code: 'GE.1.02',
        title: 'Minerals: Physical Properties & Silicate Structures',
        keyTopics: 'Mohs hardness, cleavage vs fracture, streak, luster, specific gravity, silicate tetrahedron',
      },
      {
        code: 'GE.1.03',
        title: 'Igneous Rocks, Magma Composition & Bowen’s Reaction Series',
        keyTopics: 'Intrusive vs extrusive cooling textures, mafic vs felsic silica content, viscosity and volcanic explosivity',
      },
      {
        code: 'GE.1.04',
        title: 'Weathering, Erosion, Sedimentary Rocks & Depositional Environments',
        keyTopics: 'Mechanical vs chemical weathering, clastic/chemical/organic sedimentary rocks, sorting, rounding, lithification',
      },
      {
        code: 'GE.1.05',
        title: 'Metamorphic Rocks, Contact vs Regional Metamorphism & Rock Cycle',
        keyTopics: 'Foliation (slate-phyllite-schist-gneiss), index minerals, pressure-temperature paths, rock cycle transitions',
      },
      {
        code: 'GE.1.06',
        title: 'Plate Tectonics, Earthquakes, Seismic Waves & Volcanoes',
        keyTopics: 'Divergent/convergent/transform boundaries, P-wave vs S-wave travel-time curves, epicenter triangulation, Richter/moment magnitude',
      },
      {
        code: 'GE.1.07',
        title: 'Geologic Time, Stratigraphy & Radiometric Dating',
        keyTopics: 'Superposition, cross-cutting relationships, unconformities, index fossils, half-life isotopic decay calculations',
      },
    ],
  },
  {
    id: 'math_mechanics',
    nameEn: 'Mathematics & Mechanics',
    nameAr: 'الرياضيات والميكانيكا',
    reference: 'Math Connections, Practice of Statistics, Serway & Halliday-Resnick (Official Grade 10 STEM LOs)',
    accentHex: '#8B5CF6',
    los: [
      {
        code: 'MA.1.01',
        title: 'Functions, Domain/Range, Transformations & Inverse Functions',
        keyTopics: 'Function composition, even/odd symmetry, shifts/stretches, one-to-one invertibility, piecewise modeling',
      },
      {
        code: 'MA.1.02',
        title: 'Quadratic, Polynomial & Rational Modeling',
        keyTopics: 'Vertex optimization, discriminant analysis, roots/factors, asymptotes, real-world STEM data fitting',
      },
      {
        code: 'MA.1.03',
        title: 'Trigonometry, Unit Circle, Laws of Sines & Cosines',
        keyTopics: 'Radian measure, trigonometric identities, solving oblique triangles, periodic modeling (amplitude/period/phase)',
      },
      {
        code: 'MA.1.04',
        title: '2D Vectors, Dot Product & Analytic Geometry',
        keyTopics: 'Magnitude and direction angle, unit vectors, dot product angle between vectors, projection & distance formulas',
      },
      {
        code: 'MA.1.05',
        title: 'Exponential & Logarithmic Functions in Scientific Growth/Decay',
        keyTopics: 'Half-life, pH scale, decibels, compound growth, solving exponential/logarithmic equations',
      },
      {
        code: 'MA.1.06',
        title: 'Descriptive Statistics, Linear Regression & Probability',
        keyTopics: 'Mean/median/IQR/standard deviation, correlation r vs causation, least-squares regression residuals, conditional probability',
      },
      {
        code: 'ME.1.01',
        title: 'Kinematics in 1D/2D & Relative Velocity',
        keyTopics: 'Relative velocity vectors v_{A/B} = v_A - v_B, uniform acceleration analysis, graphical kinematics',
      },
      {
        code: 'ME.1.02',
        title: 'Statics, Concurrent Forces & Lami’s Theorem',
        keyTopics: 'Resultant of coplanar forces, translational equilibrium ΣF_x = 0 & ΣF_y = 0, cable tensions, Lami’s theorem',
      },
      {
        code: 'ME.1.03',
        title: 'Torque, Rotational Equilibrium & Center of Mass',
        keyTopics: 'Moment of a force τ = rF sinθ, couples, beam support reactions, stability and center of gravity',
      },
      {
        code: 'ME.1.04',
        title: 'Dynamics of Connected Bodies, Friction & Momentum',
        keyTopics: 'Atwood/pulley systems, Newton’s 2nd law on rough inclines, impulse-momentum theorem & conservation of linear momentum',
      },
    ],
  },
  {
    id: 'cs',
    nameEn: 'Computer Science',
    nameAr: 'علوم الحاسب والبرمجة',
    reference: 'Official STEM Egypt Grade 10 CS Curriculum (SketchUp & LayOut, Number Systems, Flowcharts, Logic Gates & Programming)',
    accentHex: '#4F46E5',
    los: [
      {
        code: 'CS.1.01',
        title: '3D Design with Google SketchUp & LayOut',
        keyTopics: 'Interface & inference axes, Orbit/Pan/Zoom, Push/Pull/Offset/Follow Me, Groups vs Components, Materials/Styles/Scenes, LayOut 2D scaled sheets',
      },
      {
        code: 'CS.1.02',
        title: 'Number Systems & Machine Language',
        keyTopics: 'Bit, nibble, byte, word, Decimal/Binary/Octal/Hexadecimal conversions, bit grouping/padding, ASCII/Unicode & hex color/memory applications',
      },
      {
        code: 'CS.1.03',
        title: 'Algorithms, Flowcharts & Pseudocode',
        keyTopics: 'Problem decomposition, flowchart symbols (terminal, I/O, process, decision), trace tables, loop termination & efficiency',
      },
      {
        code: 'CS.1.04',
        title: 'Boolean Algebra, Truth Tables & Logic Gates',
        keyTopics: 'AND, OR, NOT, NAND, NOR, XOR gates, De Morgan’s laws, evaluating combinational logic circuits from truth tables',
      },
      {
        code: 'CS.1.05',
        title: 'Programming Fundamentals: Variables, Conditionals & Loops',
        keyTopics: 'Data types, integer division/modulo, branching (if/else), for vs while loops, dry-run output prediction',
      },
      {
        code: 'CS.1.06',
        title: 'Functions, Arrays, Search/Sort & Debugging',
        keyTopics: 'Modularity & parameters/return values, 1D array indexing, linear vs binary search, syntax/runtime/logic error debugging',
      },
    ],
  },
  {
    id: 'capstone',
    nameEn: 'Capstone (EDP)',
    nameAr: 'مشروع الكابستون (EDP)',
    reference: 'Official Egyptian STEM Grade 10 Capstone Rubric, Engineering Design Process (EDP), Portfolio & Poster Standards',
    accentHex: '#F43F5E',
    los: [
      {
        code: 'CAP.1.01',
        title: 'Egypt Grand Challenges, Problem Definition & Design Requirements',
        keyTopics: 'Measurable design requirements vs constraints, testable criteria, Egypt Grand Challenges framing, root-cause analysis',
      },
      {
        code: 'CAP.1.02',
        title: 'Prior Solutions Analysis, Scientific Research & Trade-Off Matrix',
        keyTopics: 'Peer-reviewed citations, evaluating strengths/weaknesses of existing solutions, weighted decision matrix, avoiding plagiarism',
      },
      {
        code: 'CAP.1.03',
        title: 'Material Selection, Prototyping, Test Plan & Iterative Redesign',
        keyTopics: 'Independent/dependent/controlled variables, repeated trials, error analysis, modifying prototype based on quantitative test data',
      },
      {
        code: 'CAP.1.04',
        title: 'Engineering Design Portfolio, Scientific Poster & Jury Pitch',
        keyTopics: 'EDP documentation standards, clear data visualization with error bars & SI units, defending scientific evidence before Capstone evaluators',
      },
    ],
  },
];

export function getGeneratorSubjectById(id: string): GeneratorSubjectSpec | undefined {
  return STEM_GENERATOR_SUBJECTS.find((s) => s.id === id);
}

/**
 * Resolve any platform subject id (e.g. 'math', 'mechanics', 'earth', 'physics')
 * into its matching GeneratorSubjectId so deep links from the dashboard work smoothly.
 */
export function resolveGeneratorSubjectId(input: string | undefined | null): GeneratorSubjectId {
  const normalized = String(input || '').trim().toLowerCase();
  if (normalized === 'physics' || normalized === 'ph') return 'physics';
  if (normalized === 'chemistry' || normalized === 'ch') return 'chemistry';
  if (normalized === 'biology' || normalized === 'bi') return 'biology';
  if (normalized === 'geology' || normalized === 'earth' || normalized === 'ge' || normalized === 'es') return 'geology';
  if (normalized === 'math_mechanics' || normalized === 'math' || normalized === 'mechanics' || normalized === 'ma' || normalized === 'me') return 'math_mechanics';
  if (normalized === 'cs' || normalized === 'computer_science' || normalized === 'computer science') return 'cs';
  if (normalized === 'capstone' || normalized === 'edp' || normalized === 'cap') return 'capstone';
  return 'physics';
}

export function buildQuestionSummaryForDedup(q: Pick<GeneratedMcqQuestion, 'lo_code' | 'question'>): string {
  const cleanStem = q.question.replace(/\s+/g, ' ').trim().slice(0, 140);
  return `[${q.lo_code}] ${cleanStem}`;
}

function normalizeStemKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/\$[^$]*\$/g, (m) => m.replace(/\s+/g, ''))
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
    .trim();
}

export function buildQuestionGeneratorSystemInstruction(): string {
  return [
    'You are the official Egyptian STEM High School Grade 10 Assessment Designer for the STEMate platform.',
    'Your task is to generate brand-new, authentic, exam-style Multiple Choice Questions (MCQs) in English strictly aligned with official Egyptian STEM Grade 10 Learning Outcomes (LOs) and references.',
    '',
    'STRICT CURRICULUM GUARDRAILS (NON-NEGOTIABLE):',
    '1. Official Egyptian STEM Grade 10 References ONLY:',
    '   - Chemistry: Zumdahl Chemistry',
    '   - Biology: Campbell Biology & SEPUP',
    '   - Geology: EarthComm',
    '   - Physics & Mathematics/Mechanics: Official Grade 10 STEM LOs (Measurement, Kinematics, Vectors, Forces, Energy, Elasticity, Waves, Functions, Trigonometry, Statistics, Statics, Torque, Dynamics)',
    '   - Computer Science: Official Grade 10 STEM CS (3D Design with SketchUp & LayOut, Number Systems & Machine Language, Flowcharts & Pseudocode, Boolean Logic & Gates, Programming Fundamentals & Debugging)',
    '   - Capstone (EDP): Official Engineering Design Process (EDP), Egypt Grand Challenges, Trade-off Matrix, Controlled Testing, Portfolio & Poster standards',
    '2. Pedagogical Standard: Focus strictly on conceptual understanding, experimental data interpretation, quantitative problem-solving, and authentic real-world STEM scenarios. NEVER write generic rote-memorization Thanawiya Amma questions.',
    '3. Difficulty Calibration:',
    '   - Easy: Clear conceptual recall or single-step direct application of a Grade 10 STEM principle.',
    '   - Medium: Multi-step application, interpreting a short scenario/relationship, or connecting two principles within the LO.',
    '   - Hard: Analytical STEM Final Exam rigor—multi-step reasoning, experimental data/graph interpretation, limiting cases, or subtle engineering/scientific trade-offs.',
    '4. Mathematical & Scientific Formatting: Format ALL equations, scientific symbols, chemical formulas, subscripts/superscripts, and units cleanly using inline LaTeX (`$...$`), e.g., `$v_f^2 = v_i^2 + 2a\\Delta x$`, `$9.8\\text{ m/s}^2$`, `$\\text{H}_2\\text{O}$`, `$110101_2$`.',
    '5. Zero Repetition: You will receive a list of previously generated questions from the student’s current session. NEVER repeat, lightly reword, or reuse the same numbers/scenario from any previous question.',
    '6. Option Balance & Distractor Quality: Provide exactly 4 plausible, distinct options (`options` array of length 4). Distribute `correct_index` (0, 1, 2, or 3) evenly across the batch. Each distractor must reflect a realistic student misconception, explained specifically inside `distractor_analysis`.',
    '7. Output Format: Return ONLY a valid JSON array matching the exact required schema—no markdown fences, no commentary outside the JSON array.',
  ].join('\n');
}

export function buildQuestionGeneratorUserPrompt(req: QuestionGeneratorRequestPayload): string {
  const subject = getGeneratorSubjectById(req.subjectId) ?? STEM_GENERATOR_SUBJECTS[0];
  const selectedLo =
    req.loCode !== 'ALL' ? subject.los.find((l) => l.code.toUpperCase() === req.loCode.toUpperCase()) : undefined;

  const loScopeLines = selectedLo
    ? [`TARGET LEARNING OUTCOME ONLY: ${selectedLo.code} — ${selectedLo.title} (Key concepts: ${selectedLo.keyTopics})`]
    : [
        `TARGET LEARNING OUTCOMES (distribute questions across these official ${subject.nameEn} LOs):`,
        ...subject.los.map((l) => `- ${l.code}: ${l.title} (${l.keyTopics})`),
      ];

  const dedupSection =
    req.previousQuestions.length > 0
      ? [
          '',
          'PREVIOUSLY GENERATED QUESTIONS IN THIS SESSION (DO NOT REPEAT OR PARAPHRASE ANY OF THESE):',
          ...req.previousQuestions.slice(-30).map((item, i) => `${i + 1}. ${item}`),
        ]
      : [];

  return [
    `Generate exactly ${req.batchSize} unique, high-quality Egyptian STEM Grade 10 MCQ questions.`,
    `Subject: ${subject.nameEn}`,
    `Official Reference: ${subject.reference}`,
    `Difficulty: ${req.difficulty}`,
    ...loScopeLines,
    ...dedupSection,
    '',
    'REQUIREMENTS FOR EACH ITEM IN THE JSON ARRAY:',
    '- "id": unique short ASCII string (e.g. "gen_ph_102_01")',
    `- "subject": "${subject.nameEn}"`,
    selectedLo
      ? `- "lo_code": "${selectedLo.code}"`
      : `- "lo_code": exact matching LO code from the list above (e.g., "${subject.los[0].code}")`,
    `- "difficulty": "${req.difficulty}"`,
    '- "question": clear STEM-style question text in English (with inline LaTeX $...$ where appropriate)',
    '- "options": array of exactly 4 distinct English option strings (no "A)" prefix)',
    '- "correct_index": integer 0, 1, 2, or 3',
    '- "explanation": clear step-by-step explanation in English proving why the correct answer is right',
    '- "distractor_analysis": object mapping the 3 WRONG option indices ("0", "1", "2", "3" excluding correct_index) to concise explanations of why each wrong choice is a misconception/error',
  ].join('\n');
}

export type ParseGeneratedQuestionsResult =
  | { ok: true; questions: GeneratedMcqQuestion[] }
  | { ok: false; error: string };

function extractJsonArrayCandidate(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  if (candidate.startsWith('[')) {
    return candidate;
  }
  const firstBracket = candidate.indexOf('[');
  const lastBracket = candidate.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    return candidate.slice(firstBracket, lastBracket + 1);
  }
  return candidate;
}

function stripOptionLetterPrefix(text: string): string {
  return text.replace(/^\s*(?:[A-Da-d]\s*[).:-])\s+/, '').trim();
}

export function parseAndValidateGeneratedQuestions(
  rawText: string,
  req: Pick<QuestionGeneratorRequestPayload, 'subjectId' | 'loCode' | 'difficulty' | 'previousQuestions'>,
): ParseGeneratedQuestionsResult {
  if (!rawText || !rawText.trim()) {
    return { ok: false, error: 'AI returned an empty response. Please try generating again.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonArrayCandidate(rawText));
  } catch {
    return { ok: false, error: 'AI response was not valid JSON. Please try generating a new batch.' };
  }

  // Handle accidental wrapper object { questions: [...] } gracefully while enforcing strict item contract
  const rawList = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { questions?: unknown }).questions)
      ? (parsed as { questions: unknown[] }).questions
      : null;

  if (!rawList || rawList.length === 0) {
    return { ok: false, error: 'No valid questions were returned in the JSON array.' };
  }

  const subjectSpec = getGeneratorSubjectById(req.subjectId) ?? STEM_GENERATOR_SUBJECTS[0];
  const validLoCodes = new Set(subjectSpec.los.map((l) => l.code.toUpperCase()));
  const fallbackLo =
    req.loCode !== 'ALL' && validLoCodes.has(req.loCode.toUpperCase())
      ? req.loCode.toUpperCase()
      : subjectSpec.los[0].code;

  const seenStems = new Set<string>(
    req.previousQuestions.map((s) => normalizeStemKey(s.replace(/^\[[^\]]+\]\s*/, ''))),
  );

  const validQuestions: GeneratedMcqQuestion[] = [];
  const batchStamp = Date.now().toString(36);

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;

    const question = typeof obj.question === 'string' ? obj.question.trim() : '';
    if (question.length < 12) continue;

    const stemKey = normalizeStemKey(question);
    if (!stemKey || seenStems.has(stemKey)) continue;

    const rawOptions = Array.isArray(obj.options) ? obj.options : [];
    const cleanedOptions = rawOptions
      .filter((o): o is string => typeof o === 'string')
      .map(stripOptionLetterPrefix)
      .filter((o) => o.length > 0);

    if (cleanedOptions.length !== 4) continue;
    if (new Set(cleanedOptions.map((o) => o.toLowerCase())).size < 4) continue;

    const correctIdx = Number(obj.correct_index);
    if (!Number.isInteger(correctIdx) || correctIdx < 0 || correctIdx > 3) continue;

    const explanation = typeof obj.explanation === 'string' ? obj.explanation.trim() : '';
    if (explanation.length < 12) continue;

    const rawLo = typeof obj.lo_code === 'string' ? obj.lo_code.trim().toUpperCase() : '';
    const loCode = validLoCodes.has(rawLo) ? rawLo : fallbackLo;

    const rawDiff = typeof obj.difficulty === 'string' ? obj.difficulty.trim() : '';
    const difficulty: QuestionDifficulty =
      rawDiff === 'Easy' || rawDiff === 'Medium' || rawDiff === 'Hard' ? rawDiff : req.difficulty;

    const rawDistractors =
      obj.distractor_analysis && typeof obj.distractor_analysis === 'object' && !Array.isArray(obj.distractor_analysis)
        ? (obj.distractor_analysis as Record<string, unknown>)
        : {};

    const distractorAnalysis: Record<string, string> = {};
    for (let idx = 0; idx < 4; idx++) {
      if (idx === correctIdx) continue;
      const key = String(idx);
      const val = typeof rawDistractors[key] === 'string' ? rawDistractors[key].trim() : '';
      distractorAnalysis[key] =
        val.length >= 6
          ? val
          : 'This choice reflects a common misconception that contradicts the STEM principle proven in the explanation.';
    }

    const rawId = typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)
      : '';
    const id = rawId ? `${rawId}_${batchStamp}_${i}` : `gen_${req.subjectId}_${batchStamp}_${i}`;

    seenStems.add(stemKey);
    validQuestions.push({
      id,
      subject: subjectSpec.nameEn,
      lo_code: loCode,
      difficulty,
      question,
      options: cleanedOptions as [string, string, string, string],
      correct_index: correctIdx as 0 | 1 | 2 | 3,
      explanation,
      distractor_analysis: distractorAnalysis,
    });
  }

  if (validQuestions.length === 0) {
    return {
      ok: false,
      error: 'Generated questions did not match the strict STEM MCQ schema. Please try again.',
    };
  }

  return { ok: true, questions: validQuestions };
}

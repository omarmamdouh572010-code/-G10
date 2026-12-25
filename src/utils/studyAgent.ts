/**
 * ============================================================================
 * منطق وعقد بيانات "الوكيل الدراسي الذكي" (STEM G10 Study Agent)
 * Pure Curriculum Catalog, Strict JSON Contract Validator, Overdue Re-plan Guard,
 * and Firestore Sync Preview Builder (zero DOM/Firebase dependencies)
 * ============================================================================
 */

export const DEFAULT_TARGET_DATE = '2027-01-01';
export const DEFAULT_DAILY_HOURS = 3;

export const STUDY_TASK_CONSTRAINTS = {
  id: { minLength: 1, maxLength: 128, pattern: /^[a-zA-Z0-9_-]+$/ },
  title: { minLength: 2, maxLength: 160 },
  subject: { minLength: 1, maxLength: 60 },
  lo: { minLength: 1, maxLength: 40 },
  dueDatePattern: /^\d{4}-\d{2}-\d{2}$/,
  durationMin: { min: 5, max: 480 },
  reason: { maxLength: 320 },
  summaryAr: { minLength: 1, maxLength: 2000 },
  maxAssumptions: 15,
  maxAssumptionLength: 240,
  maxTaskUpdates: 260,
  maxCheckpoints: 80,
} as const;

export interface CurriculumLO {
  code: string;
  title: string;
}

export interface CurriculumSubject {
  id: string;
  nameEn: string;
  nameAr: string;
  reference: string;
  loRange: string;
  questionCount: number;
  los: readonly CurriculumLO[];
}

/**
 * المنهج الفعلي للصف الأول الثانوي STEM G10 المستخرج مباشرة من محتوى المنصة
 * Exact STEM G10 curriculum catalog extracted verbatim from the platform (zero fabricated LOs).
 */
export const STEM_G10_CURRICULUM: readonly CurriculumSubject[] = [
  {
    id: 'physics',
    nameEn: 'Physics',
    nameAr: 'الفيزياء',
    reference: 'Active Physics, Holt & Serway',
    loRange: 'PH.1.01 – PH.1.07 (7 LOs)',
    questionCount: 60,
    los: [
      { code: 'PH.1.01', title: 'Measurements, Errors & Dimensions' },
      { code: 'PH.1.02', title: "Newton's 3rd Law & Equilibrium" },
      { code: 'PH.1.03', title: "Newton's 1st/2nd Laws & Circular Motion" },
      { code: 'PH.1.04', title: 'Gravity, Weight & Elevators' },
      { code: 'PH.1.05', title: 'Torque, Center of Mass & Levers' },
      { code: 'PH.1.06', title: "Hooke's Law, Stress, Strain & Young's Modulus" },
      { code: 'PH.1.07', title: 'Elastic Limit, Yield Point & Suspensions' },
    ],
  },
  {
    id: 'chemistry',
    nameEn: 'Chemistry',
    nameAr: 'الكيمياء',
    reference: 'Zumdahl Chemistry',
    loRange: 'CH.1.01 – CH.1.07',
    questionCount: 84,
    los: [
      { code: 'CH.1.01', title: 'Scientific Method, SI Units & Density' },
      { code: 'CH.1.02', title: 'Atomic Structure & Radiation' },
      { code: 'CH.1.03', title: 'EM Spectrum & Quantum Numbers' },
      { code: 'CH.1.04', title: 'Periodic Table & Trends' },
      { code: 'CH.1.05', title: 'Chemical Bonding & Organic Alkanes' },
      { code: 'CH.1.06', title: 'Nuclear Chemistry & Half-Life' },
      { code: 'CH.1.07', title: 'Chemical Reactions & Heating Curve' },
    ],
  },
  {
    id: 'biology',
    nameEn: 'Biology',
    nameAr: 'الأحياء',
    reference: 'Campbell Biology & SEPUP',
    loRange: 'BI.1.01 – BI.1.08',
    questionCount: 84,
    los: [
      { code: 'BI.1.01', title: 'Cell Theory & Diseases (Malaria & Sickle Cell)' },
      { code: 'BI.1.02', title: 'Cell Structure & Organelles' },
      { code: 'BI.1.03', title: 'Cell Membrane & Transport' },
      { code: 'BI.1.04', title: 'DNA & RNA Structure' },
      { code: 'BI.1.05', title: 'Proteins & Enzymes' },
      { code: 'BI.1.06', title: 'Cell Cycle & Cancer' },
      { code: 'BI.1.07', title: 'Stem Cells & Differentiation' },
      { code: 'BI.1.08', title: 'Viruses & HIV/AIDS' },
    ],
  },
  {
    id: 'geology',
    nameEn: 'Geology',
    nameAr: 'الجيولوجيا',
    reference: 'EarthComm (Ch. 3)',
    loRange: 'ES.1.01 – ES.1.07',
    questionCount: 60,
    los: [
      { code: 'ES.1.01', title: 'Intro to Geology & Earth Spheres' },
      { code: 'ES.1.02', title: 'Minerals & Physical Properties' },
      { code: 'ES.1.03', title: 'Earth Building Materials in Egypt' },
      { code: 'ES.1.04', title: 'Igneous Rocks' },
      { code: 'ES.1.05', title: 'Sedimentary Rocks' },
      { code: 'ES.1.06', title: 'Metamorphic Rocks & Foliation' },
      { code: 'ES.1.07', title: 'Rock Cycle & Egyptian Cross-Sections' },
    ],
  },
  {
    id: 'math',
    nameEn: 'Mathematics',
    nameAr: 'الرياضيات',
    reference: 'Math Connections & Practice of Statistics',
    loRange: 'MA.1.01 – MA.1.06',
    questionCount: 60,
    los: [
      { code: 'MA.1.01', title: 'Trigonometry & Sine/Cosine Laws' },
      { code: 'MA.1.02', title: 'Statistics, IQR, SD & Regression' },
      { code: 'MA.1.03', title: '2-D & 3-D Modeling' },
      { code: 'MA.1.04', title: 'Similarity & Scaling (k, k², k³)' },
      { code: 'MA.1.05', title: 'Volumes & Composite Figures' },
      { code: 'MA.1.06', title: 'Linear, Step, Composite & Inverse Functions' },
    ],
  },
  {
    id: 'mechanics',
    nameEn: 'Mechanics',
    nameAr: 'الميكانيكا',
    reference: 'Serway & Halliday-Resnick',
    loRange: 'ME.1.01 – ME.1.04',
    questionCount: 60,
    los: [
      { code: 'ME.1.01', title: '1-D Motion & Kinematics Graphs' },
      { code: 'ME.1.02', title: 'Kinematic Equations & Free Fall' },
      { code: 'ME.1.03', title: '1-D Relative Velocity' },
      { code: 'ME.1.04', title: '2-D Vectors & Relative Velocity' },
    ],
  },
  {
    id: 'cs',
    nameEn: 'Computer Science',
    nameAr: 'علوم الحاسب والبرمجة',
    reference: 'STEM Egypt CS (SketchUp, Number Systems, Logic & Programming)',
    loRange: 'CS.1.01 – CS.1.06',
    questionCount: 60,
    los: [
      { code: 'CS.1.01', title: '3D Design with SketchUp & LayOut' },
      { code: 'CS.1.02', title: 'Number Systems & Machine Language (Bin/Oct/Dec/Hex)' },
      { code: 'CS.1.03', title: 'Problem Solving, Flowcharts & Pseudocode' },
      { code: 'CS.1.04', title: 'Boolean Logic, Truth Tables & Logic Gates' },
      { code: 'CS.1.05', title: 'Intro to Programming: Variables, Conditionals & Loops' },
      { code: 'CS.1.06', title: 'Algorithms, Functions, Arrays & Debugging' },
    ],
  },
  {
    id: 'capstone',
    nameEn: 'Capstone & EDP',
    nameAr: 'مشروع الكابستون (EDP)',
    reference: 'STEM Egypt Capstone Rubric & Engineering Design Process',
    loRange: 'CAP.1.01 – CAP.1.04',
    questionCount: 40,
    los: [
      { code: 'CAP.1.01', title: 'Grand Challenges, Problem Statement & Design Requirements' },
      { code: 'CAP.1.02', title: 'Prior Solutions Analysis & Scientific Research' },
      { code: 'CAP.1.03', title: 'Material Selection, Prototyping & Empirical Testing' },
      { code: 'CAP.1.04', title: 'Engineering Portfolio, Scientific Poster & Defense Pitch' },
    ],
  },
  {
    id: 'arabic',
    nameEn: 'Arabic',
    nameAr: 'اللغة العربية',
    reference: 'النحو والبلاغة والأدب والنصوص — G10',
    loRange: 'AR.1.01 – AR.1.05',
    questionCount: 60,
    los: [
      { code: 'AR.1.01', title: 'النحو: كان وكاد وأخواتها' },
      { code: 'AR.1.02', title: 'النحو: إعمال المشتقات' },
      { code: 'AR.1.03', title: 'البلاغة: التشبيه والاستعارة' },
      { code: 'AR.1.04', title: 'الأدب: الجاهلي وصدر الإسلام والأموي' },
      { code: 'AR.1.05', title: 'القراءة والنصوص المتحررة' },
    ],
  },
  {
    id: 'english',
    nameEn: 'English',
    nameAr: 'اللغة الإنجليزية',
    reference: 'Upstream B2, Hello & Oliver Twist',
    loRange: 'EN.1.08 – EN.1.18 (Unit 1–2 & C1 Grammar)',
    questionCount: 60,
    los: [
      { code: 'EN.1.12', title: 'Upstream B2 Unit 1–2 Vocab & Idioms' },
      { code: 'EN.1.10', title: 'Advanced Grammar (Past, Inversion & Tenses)' },
      { code: 'EN.1.08', title: 'Literature: Oliver Twist, Hemingway & King Lear' },
      { code: 'EN.1.18', title: 'Reading Skills, Skimming & Plagiarism' },
    ],
  },
  {
    id: 'german',
    nameEn: 'German',
    nameAr: 'اللغة الألمانية',
    reference: 'Schritte International (A1)',
    loRange: 'DE.1.01 – DE.1.02',
    questionCount: 60,
    los: [
      { code: 'DE.1.01', title: 'Begrüßung, Vorstellung & Buchstabieren' },
      { code: 'DE.1.02', title: 'Zahlen 0–20, Familie & Formular' },
    ],
  },
  {
    id: 'french',
    nameEn: 'French',
    nameAr: 'اللغة الفرنسية',
    reference: 'Club @dos plus 1 (Unités 1 & 2)',
    loRange: 'FR.1.01 – FR.1.04',
    questionCount: 60,
    los: [
      { code: 'FR.1.01', title: 'Se présenter & Les nombres (0–50)' },
      { code: 'FR.1.02', title: 'Articles, être & avoir' },
      { code: 'FR.1.03', title: 'Caractère, Couleurs & Goûts' },
      { code: 'FR.1.04', title: 'Matériel scolaire, Jours & Dates' },
    ],
  },
  {
    id: 'social',
    nameEn: 'Social Studies',
    nameAr: 'الدراسات الاجتماعية',
    reference: 'مقرر STEM G10 — الجغرافيا والتاريخ',
    loRange: 'GEO & HIS',
    questionCount: 60,
    los: [
      { code: 'GEO', title: 'الجغرافيا: التقنيات وتضاريس ومناخ مصر' },
      { code: 'HIS', title: 'التاريخ: الحضارات القديمة والإسلامية واليابان' },
    ],
  },
  {
    id: 'islamic',
    nameEn: 'Islamic Studies',
    nameAr: 'التربية الدينية الإسلامية',
    reference: 'التربية الدينية الإسلامية — STEM Grade 10',
    loRange: 'IS.1.01 – IS.1.04',
    questionCount: 60,
    los: [
      { code: 'IS.1.01', title: 'الوحدة 1: الإيمان بالله، النظافة، وحكمة الرسول' },
      { code: 'IS.1.02', title: 'الوحدة 2: الزواج في الإسلام، الرسول زوجاً، والزوجة المجادلة' },
      { code: 'IS.1.03', title: 'الوحدة 3: العمل الصالح، الدعاء، والرسول صاحباً' },
      { code: 'IS.1.04', title: 'علوم القرآن: سورة المجادلة، المكي والمدني، والحديث القدسي' },
    ],
  },
] as const;

export type StudyAgentMode = 'generate' | 'replan_overdue';
export type StudyTaskAction = 'create' | 'update' | 'keep';
export type StudyTaskPriority = 'high' | 'medium' | 'low';
export type StudyTaskStatus = 'pending' | 'completed';

export interface StudyTaskRecord {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  lo: string;
  due_date: string;
  duration_min: number;
  priority: StudyTaskPriority;
  reason: string;
  status: StudyTaskStatus;
  source: 'agent' | 'manual';
  updatedAtMs?: number;
}

export interface StudyPlanMeta {
  uid: string;
  target_date: string;
  daily_hours: number;
  buffer_days: number;
  assumptions: string[];
}

export interface StudyTaskUpdate {
  id: string;
  action: StudyTaskAction;
  title: string;
  subject: string;
  lo: string;
  due_date: string;
  duration_min: number;
  priority: StudyTaskPriority;
  reason: string;
}

export interface StudyCheckpoint {
  lo: string;
  quiz_target_pct: number;
  recommended_format: string;
}

export interface StudyAgentOutput {
  plan_meta: StudyPlanMeta;
  task_updates: StudyTaskUpdate[];
  checkpoints: StudyCheckpoint[];
  summary_ar: string;
}

export interface StudyPlanLogRecord {
  id: string;
  ownerId: string;
  mode: StudyAgentMode;
  target_date: string;
  daily_hours: number;
  buffer_days: number;
  summary_ar: string;
  assumptions: string[];
  task_updates_count: number;
  checkpoints_count: number;
  createdAtMs: number;
}

export interface PlatformProgressSnapshot {
  checklistDeadline: string;
  completedLOs: string[];
  practicedLOs: string[];
  writtenSubjectsViewed: string[];
  videoSubjectsViewed: string[];
  bestScoresBySubject: Record<string, number>;
}

export interface StudyAgentRequestPayload {
  mode: StudyAgentMode;
  targetDate: string;
  dailyHours: number;
  focusSubjects: string[];
  studentGoalNote?: string;
  todayIso: string;
  existingTasks: StudyTaskRecord[];
  quizScores: Array<{
    subject: string;
    scorePercent: number;
    examLabel?: string;
  }>;
  progressSnapshot?: PlatformProgressSnapshot;
}

export interface SyncPreviewItem {
  update: StudyTaskUpdate;
  existingTask?: StudyTaskRecord;
}

export interface SyncPreviewDiff {
  toCreate: SyncPreviewItem[];
  toUpdate: SyncPreviewItem[];
  toKeep: SyncPreviewItem[];
  preservedCompletedCount: number;
  totalWrites: number;
}

export function getTodayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !STUDY_TASK_CONSTRAINTS.dueDatePattern.test(value)) {
    return false;
  }
  const [yStr, mStr, dStr] = value.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

export function daysBetweenIsoDates(startIso: string, endIso: string): number {
  if (!isValidIsoDate(startIso) || !isValidIsoDate(endIso)) return 0;
  const start = Date.parse(`${startIso}T00:00:00Z`);
  const end = Date.parse(`${endIso}T00:00:00Z`);
  return Math.max(0, Math.round((end - start) / (1000 * 60 * 60 * 24)));
}

/**
 * حساب أيام الاحتياطي للمراجعة (15%–20% من المدة المتبقية قبل تاريخ الإتمام المستهدف)
 * Calculates 15-20% revision buffer days before the target completion date.
 */
export function computeBufferDays(todayIso: string, targetDateIso: string, ratio = 0.175): number {
  const totalDays = daysBetweenIsoDates(todayIso, targetDateIso);
  if (totalDays <= 0) return 0;
  const clampedRatio = Math.min(0.2, Math.max(0.15, ratio));
  return Math.max(1, Math.min(180, Math.round(totalDays * clampedRatio)));
}

export function sanitizeTaskId(rawId: string, fallbackIndex: number): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 96);
  if (cleaned.length >= 2 && STUDY_TASK_CONSTRAINTS.id.pattern.test(cleaned)) {
    return cleaned;
  }
  return `task_${Date.now().toString(36)}_${fallbackIndex + 1}`;
}

export function findSubjectIdForLabel(label: string): string {
  const norm = String(label || '').trim().toLowerCase();
  if (!norm) return 'physics';
  for (const subj of STEM_G10_CURRICULUM) {
    if (
      subj.id === norm ||
      subj.nameEn.toLowerCase() === norm ||
      subj.nameAr.toLowerCase() === norm ||
      norm.includes(subj.id) ||
      norm.includes(subj.nameEn.toLowerCase()) ||
      norm.includes(subj.nameAr.toLowerCase())
    ) {
      return subj.id;
    }
  }
  if (norm.includes('capstone') || norm.includes('edp') || norm.includes('كابستون')) return 'capstone';
  if (norm.includes('earth') || norm.includes('geo')) return 'geology';
  if (norm.includes('français') || norm.includes('francais')) return 'french';
  if (norm.includes('deutsch')) return 'german';
  if (norm.includes('ict') || norm.includes('computer') || norm.includes('sketchup')) return 'cs';
  if (norm.includes('math')) return 'math';
  if (norm.includes('english')) return 'english';
  return 'physics';
}

export function inferSubjectIdFromLo(loCode: string): string | null {
  const upper = String(loCode || '').trim().toUpperCase();
  if (upper.startsWith('PH.')) return 'physics';
  if (upper.startsWith('CH.')) return 'chemistry';
  if (upper.startsWith('BI.')) return 'biology';
  if (upper.startsWith('ES.')) return 'geology';
  if (upper.startsWith('MA.')) return 'math';
  if (upper.startsWith('ME.')) return 'mechanics';
  if (upper.startsWith('CS.')) return 'cs';
  if (upper.startsWith('CAP')) return 'capstone';
  if (upper.startsWith('AR.')) return 'arabic';
  if (upper.startsWith('EN.')) return 'english';
  if (upper.startsWith('DE.')) return 'german';
  if (upper.startsWith('FR.')) return 'french';
  if (upper.startsWith('IS.')) return 'islamic';
  if (upper === 'GEO' || upper === 'HIS') return 'social';
  return null;
}

export function computeTaskStatusSummary(tasks: readonly StudyTaskRecord[], todayIso: string): {
  total: number;
  completed: number;
  pending: number;
  overdue: number;
  upcoming: number;
} {
  let completed = 0;
  let overdue = 0;
  let upcoming = 0;
  for (const t of tasks) {
    if (t.status === 'completed') {
      completed += 1;
    } else if (isValidIsoDate(t.due_date) && t.due_date < todayIso) {
      overdue += 1;
    } else {
      upcoming += 1;
    }
  }
  return {
    total: tasks.length,
    completed,
    pending: overdue + upcoming,
    overdue,
    upcoming,
  };
}

/**
 * فصل المهام المتأخرة والمعلّقة عن المكتملة لضمان عدم حذف أو تعديل أي مهمة مكتملة
 * Splits pending/overdue tasks from completed tasks so "Re-plan Overdue" strictly preserves completed tasks.
 */
export function computeReplanCandidates(tasks: readonly StudyTaskRecord[], todayIso: string): {
  eligibleTasks: StudyTaskRecord[];
  overdueTasks: StudyTaskRecord[];
  pendingUpcomingTasks: StudyTaskRecord[];
  completedTasks: StudyTaskRecord[];
} {
  const overdueTasks: StudyTaskRecord[] = [];
  const pendingUpcomingTasks: StudyTaskRecord[] = [];
  const completedTasks: StudyTaskRecord[] = [];

  for (const task of tasks) {
    if (task.status === 'completed') {
      completedTasks.push(task);
    } else if (isValidIsoDate(task.due_date) && task.due_date < todayIso) {
      overdueTasks.push(task);
    } else {
      pendingUpcomingTasks.push(task);
    }
  }

  return {
    eligibleTasks: [...overdueTasks, ...pendingUpcomingTasks],
    overdueTasks,
    pendingUpcomingTasks,
    completedTasks,
  };
}

/**
 * ضمان عدم مساس خطة "إعادة جدولة المتأخر" بأي مهمة مكتملة مسبقاً
 * Enforces the Re-plan Overdue invariant: completed tasks can never be modified or deleted.
 */
export function enforceReplanOverdueGuard(
  output: StudyAgentOutput,
  existingTasks: readonly StudyTaskRecord[],
): StudyAgentOutput {
  const completedById = new Map<string, StudyTaskRecord>();
  for (const task of existingTasks) {
    if (task.status === 'completed') {
      completedById.set(task.id, task);
    }
  }

  if (completedById.size === 0) {
    return output;
  }

  const guardedUpdates: StudyTaskUpdate[] = output.task_updates.map((upd) => {
    const completed = completedById.get(upd.id);
    if (!completed) return upd;
    return {
      id: completed.id,
      action: 'keep',
      title: completed.title,
      subject: completed.subject,
      lo: completed.lo,
      due_date: completed.due_date,
      duration_min: completed.duration_min,
      priority: completed.priority,
      reason: 'مهمة مكتملة مسبقاً — تم الإبقاء عليها دون تعديل.',
    };
  });

  return {
    ...output,
    task_updates: guardedUpdates,
  };
}

function extractRawJsonCandidate(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) return '';
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export type ParseAgentResult =
  | { ok: true; data: StudyAgentOutput }
  | { ok: false; errorAr: string };

/**
 * تحليل وتحقق صارم من مخرجات JSON للوكيل الدراسي مع رسالة خطأ عربية واضحة عند أي خلل
 * Strict JSON parser & runtime schema validator for Study Agent responses.
 */
export function parseAndValidateAgentOutput(
  rawText: string,
  expectedUid: string,
): ParseAgentResult {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return {
      ok: false,
      errorAr: 'استلم النظام استجابة فارغة من المساعد الدراسي. يرجى إعادة المحاولة.',
    };
  }

  const candidate = extractRawJsonCandidate(rawText);
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    return {
      ok: false,
      errorAr: 'تعذّر قراءة خطة المذاكرة لأن صيغة الـ JSON غير صالحة. يرجى إعادة توليد الخطة.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      errorAr: 'بنية خطة المذاكرة غير مكتملة (يجب أن تكون كائن JSON مطابقاً للعقد المطلوب).',
    };
  }

  const obj = parsed as Record<string, unknown>;

  // 1. Validate plan_meta
  const rawMeta = obj.plan_meta;
  if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) {
    return {
      ok: false,
      errorAr: 'بيانات الخطة الأساسية (plan_meta) مفقودة أو غير صالحة في مخرجات المساعد.',
    };
  }
  const meta = rawMeta as Record<string, unknown>;
  if (!isValidIsoDate(meta.target_date)) {
    return {
      ok: false,
      errorAr: 'تاريخ الإتمام المستهدف (target_date) غير صالح (يجب أن يكون بصيغة YYYY-MM-DD).',
    };
  }

  const dailyHours = Number(meta.daily_hours);
  if (!Number.isFinite(dailyHours) || dailyHours < 0.5 || dailyHours > 12) {
    return {
      ok: false,
      errorAr: 'عدد ساعات المذاكرة اليومية (daily_hours) غير صالح في مخرجات المساعد.',
    };
  }

  const bufferDays = Number(meta.buffer_days);
  if (!Number.isFinite(bufferDays) || bufferDays < 0 || bufferDays > 180) {
    return {
      ok: false,
      errorAr: 'أيام احتياطي المراجعة (buffer_days) غير صالحة في مخرجات المساعد.',
    };
  }

  if (!Array.isArray(meta.assumptions)) {
    return {
      ok: false,
      errorAr: 'حقل الافتراضات (assumptions) يجب أن يكون قائمة نصوص واضحة.',
    };
  }
  const assumptions = meta.assumptions
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .slice(0, STUDY_TASK_CONSTRAINTS.maxAssumptions)
    .map((item) => item.trim().slice(0, STUDY_TASK_CONSTRAINTS.maxAssumptionLength));

  const safeUid =
    expectedUid && STUDY_TASK_CONSTRAINTS.id.pattern.test(expectedUid)
      ? expectedUid
      : typeof meta.uid === 'string' && STUDY_TASK_CONSTRAINTS.id.pattern.test(meta.uid)
        ? meta.uid
        : 'student';

  // 2. Validate task_updates
  if (!Array.isArray(obj.task_updates) || obj.task_updates.length === 0) {
    return {
      ok: false,
      errorAr: 'قائمة المهام المحدّثة (task_updates) فارغة أو غير صالحة في مخرجات المساعد.',
    };
  }

  const validActions = new Set<StudyTaskAction>(['create', 'update', 'keep']);
  const validPriorities = new Set<StudyTaskPriority>(['high', 'medium', 'low']);
  const seenIds = new Set<string>();
  const taskUpdates: StudyTaskUpdate[] = [];

  for (let i = 0; i < Math.min(obj.task_updates.length, STUDY_TASK_CONSTRAINTS.maxTaskUpdates); i++) {
    const rawItem = obj.task_updates[i];
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      return {
        ok: false,
        errorAr: `المهمة رقم ${i + 1} في مخرجات الخطة غير صالحة.`,
      };
    }
    const item = rawItem as Record<string, unknown>;
    const action = item.action as StudyTaskAction;
    if (!validActions.has(action)) {
      return {
        ok: false,
        errorAr: `قيمة الإجراء (action) في المهمة رقم ${i + 1} غير مدعومة (يجب أن تكون create أو update أو keep).`,
      };
    }

    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const subject = typeof item.subject === 'string' ? item.subject.trim() : '';
    const lo = typeof item.lo === 'string' ? item.lo.trim() : '';
    const reason = typeof item.reason === 'string' ? item.reason.trim() : '';
    const priority = item.priority as StudyTaskPriority;
    const durationMin = Math.round(Number(item.duration_min));

    if (title.length < STUDY_TASK_CONSTRAINTS.title.minLength) {
      return {
        ok: false,
        errorAr: `عنوان المهمة رقم ${i + 1} مفقود أو قصير جداً.`,
      };
    }
    if (subject.length < STUDY_TASK_CONSTRAINTS.subject.minLength) {
      return {
        ok: false,
        errorAr: `اسم المادة في المهمة رقم ${i + 1} مفقود.`,
      };
    }
    if (lo.length < STUDY_TASK_CONSTRAINTS.lo.minLength) {
      return {
        ok: false,
        errorAr: `رمز ناتج التعلم (LO) في المهمة رقم ${i + 1} مفقود.`,
      };
    }
    if (!isValidIsoDate(item.due_date)) {
      return {
        ok: false,
        errorAr: `تاريخ الاستحقاق (due_date) في المهمة "${title}" غير صالح.`,
      };
    }
    if (
      !Number.isFinite(durationMin) ||
      durationMin < STUDY_TASK_CONSTRAINTS.durationMin.min ||
      durationMin > STUDY_TASK_CONSTRAINTS.durationMin.max
    ) {
      return {
        ok: false,
        errorAr: `مدة المهمة "${title}" (duration_min) يجب أن تكون بين 5 و480 دقيقة.`,
      };
    }
    if (!validPriorities.has(priority)) {
      return {
        ok: false,
        errorAr: `أولوية المهمة "${title}" يجب أن تكون high أو medium أو low.`,
      };
    }

    let id = sanitizeTaskId(typeof item.id === 'string' ? item.id : '', i);
    while (seenIds.has(id)) {
      id = `${id.slice(0, 88)}_${i + 1}`;
    }
    seenIds.add(id);

    taskUpdates.push({
      id,
      action,
      title: formatCleanTaskTitle(title).slice(0, STUDY_TASK_CONSTRAINTS.title.maxLength),
      subject: subject.slice(0, STUDY_TASK_CONSTRAINTS.subject.maxLength),
      lo: lo.slice(0, STUDY_TASK_CONSTRAINTS.lo.maxLength),
      due_date: item.due_date,
      duration_min: durationMin,
      priority,
      reason: reason.slice(0, STUDY_TASK_CONSTRAINTS.reason.maxLength),
    });
  }

  // 3. Validate checkpoints
  if (!Array.isArray(obj.checkpoints)) {
    return {
      ok: false,
      errorAr: 'قائمة نقاط التحقق (checkpoints) مفقودة أو غير صالحة في مخرجات المساعد.',
    };
  }
  const checkpoints: StudyCheckpoint[] = [];
  for (let i = 0; i < Math.min(obj.checkpoints.length, STUDY_TASK_CONSTRAINTS.maxCheckpoints); i++) {
    const rawCp = obj.checkpoints[i];
    if (!rawCp || typeof rawCp !== 'object' || Array.isArray(rawCp)) {
      return {
        ok: false,
        errorAr: `نقطة التحقق رقم ${i + 1} غير صالحة.`,
      };
    }
    const cp = rawCp as Record<string, unknown>;
    const lo = typeof cp.lo === 'string' ? cp.lo.trim() : '';
    const quizTargetPct = Math.round(Number(cp.quiz_target_pct));
    const recommendedFormat =
      typeof cp.recommended_format === 'string' ? cp.recommended_format.trim() : '';

    if (!lo || !Number.isFinite(quizTargetPct) || quizTargetPct < 50 || quizTargetPct > 100 || !recommendedFormat) {
      return {
        ok: false,
        errorAr: `بيانات نقطة التحقق رقم ${i + 1} غير مكتملة (lo / quiz_target_pct / recommended_format).`,
      };
    }
    checkpoints.push({
      lo: lo.slice(0, STUDY_TASK_CONSTRAINTS.lo.maxLength),
      quiz_target_pct: quizTargetPct,
      recommended_format: recommendedFormat.slice(0, 140),
    });
  }

  // 4. Validate concise Arabic summary
  const summaryAr = typeof obj.summary_ar === 'string' ? obj.summary_ar.trim() : '';
  if (summaryAr.length < 5) {
    return {
      ok: false,
      errorAr: 'الملخص العربي للخطة (summary_ar) مفقود في مخرجات المساعد.',
    };
  }

  return {
    ok: true,
    data: {
      plan_meta: {
        uid: safeUid,
        target_date: meta.target_date,
        daily_hours: Math.round(dailyHours * 10) / 10,
        buffer_days: Math.round(bufferDays),
        assumptions,
      },
      task_updates: taskUpdates,
      checkpoints,
      summary_ar: summaryAr.slice(0, STUDY_TASK_CONSTRAINTS.summaryAr.maxLength),
    },
  };
}

/**
 * معاينة التغييرات قبل المزامنة مع Firestore (إنشاء / تحديث / إبقاء + عدد المكتملة المحفوظة)
 * Builds an explicit preview diff before syncing task_updates to Firestore/database.
 */
export function buildSyncPreview(
  existingTasks: readonly StudyTaskRecord[],
  taskUpdates: readonly StudyTaskUpdate[],
): SyncPreviewDiff {
  const existingById = new Map<string, StudyTaskRecord>();
  let preservedCompletedCount = 0;
  for (const task of existingTasks) {
    existingById.set(task.id, task);
    if (task.status === 'completed') {
      preservedCompletedCount += 1;
    }
  }

  const toCreate: SyncPreviewItem[] = [];
  const toUpdate: SyncPreviewItem[] = [];
  const toKeep: SyncPreviewItem[] = [];

  for (const update of taskUpdates) {
    const existing = existingById.get(update.id);
    if (existing?.status === 'completed') {
      toKeep.push({ update: { ...update, action: 'keep' }, existingTask: existing });
      continue;
    }
    if (update.action === 'keep') {
      toKeep.push({ update, existingTask: existing });
    } else if (update.action === 'update' && existing) {
      toUpdate.push({ update, existingTask: existing });
    } else if (existing) {
      toUpdate.push({ update: { ...update, action: 'update' }, existingTask: existing });
    } else {
      toCreate.push({ update: { ...update, action: 'create' } });
    }
  }

  return {
    toCreate,
    toUpdate,
    toKeep,
    preservedCompletedCount,
    totalWrites: toCreate.length + toUpdate.length,
  };
}

export interface ManualTaskErrors {
  title?: string;
  subject?: string;
  lo?: string;
  due_date?: string;
  duration_min?: string;
}

export function validateManualTaskInput(input: {
  title: string;
  subject: string;
  lo: string;
  due_date: string;
  duration_min: number;
}): ManualTaskErrors {
  const errors: ManualTaskErrors = {};
  const title = input.title.trim();
  const subject = input.subject.trim();
  const lo = input.lo.trim();

  if (title.length < STUDY_TASK_CONSTRAINTS.title.minLength || title.length > STUDY_TASK_CONSTRAINTS.title.maxLength) {
    errors.title = 'عنوان المهمة يجب أن يكون بين حرفين و160 حرفاً.';
  }
  if (subject.length < STUDY_TASK_CONSTRAINTS.subject.minLength || subject.length > STUDY_TASK_CONSTRAINTS.subject.maxLength) {
    errors.subject = 'يرجى اختيار المادة الدراسية.';
  }
  if (lo.length < STUDY_TASK_CONSTRAINTS.lo.minLength || lo.length > STUDY_TASK_CONSTRAINTS.lo.maxLength) {
    errors.lo = 'يرجى تحديد رمز ناتج التعلم (مثال: PH.1.01).';
  }
  if (!isValidIsoDate(input.due_date)) {
    errors.due_date = 'يرجى اختيار تاريخ استحقاق صالح (YYYY-MM-DD).';
  }
  if (
    !Number.isFinite(input.duration_min) ||
    input.duration_min < STUDY_TASK_CONSTRAINTS.durationMin.min ||
    input.duration_min > STUDY_TASK_CONSTRAINTS.durationMin.max
  ) {
    errors.duration_min = 'المدة يجب أن تكون بين 5 و480 دقيقة.';
  }
  return errors;
}

const ARABIC_WEEKDAYS = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
] as const;

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const;

export function addDaysToIsoDate(isoDate: string, deltaDays: number): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface FormattedArabicDate {
  weekdayAr: string;
  dayMonthAr: string;
  fullLabelAr: string;
  relativeLabel: string | null;
}

/**
 * تنسيق التاريخ بصيغة عربية واضحة ومنظمة (اليوم، غداً، اسم اليوم والشهر)
 * Deterministic Arabic calendar label without locale-dependent surprises.
 */
export function formatArabicDayLabel(isoDate: string, todayIso: string): FormattedArabicDate {
  if (!isValidIsoDate(isoDate)) {
    return {
      weekdayAr: '',
      dayMonthAr: isoDate,
      fullLabelAr: isoDate,
      relativeLabel: null,
    };
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekdayAr = ARABIC_WEEKDAYS[dt.getUTCDay()];
  const monthAr = ARABIC_MONTHS[m - 1];
  const dayMonthAr = `${d} ${monthAr}`;
  const fullLabelAr = `${weekdayAr}، ${dayMonthAr}`;

  let relativeLabel: string | null = null;
  if (isValidIsoDate(todayIso)) {
    const tomorrowIso = addDaysToIsoDate(todayIso, 1);
    if (isoDate === todayIso) relativeLabel = 'اليوم';
    else if (isoDate === tomorrowIso) relativeLabel = 'غداً';
    else if (isoDate < todayIso) relativeLabel = 'متأخر';
  }

  return { weekdayAr, dayMonthAr, fullLabelAr, relativeLabel };
}

export function formatDurationAr(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins < 60) return `${mins} دقيقة`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  const hourLabel = hours === 1 ? 'ساعة' : hours === 2 ? 'ساعتان' : `${hours} ساعات`;
  return rem > 0 ? `${hourLabel} و${rem} د` : hourLabel;
}

export function formatTaskCountAr(count: number): string {
  const n = Math.max(0, Math.floor(count));
  if (n === 1) return 'مهمة واحدة';
  if (n === 2) return 'مهمتان';
  if (n >= 3 && n <= 10) return `${n} مهام`;
  return `${n} مهمة`;
}

/**
 * تنظيف عناوين المهام من بادئات "Day 1 / Day 3 / Day 7" التي تتعارض مع ترتيب الأيام الفعلي في الجدول
 * Converts misleading spaced-repetition day numbers inside titles into clear Arabic study-stage labels
 * while keeping all English scientific/technical terms untouched.
 */
export function formatCleanTaskTitle(rawTitle: string): string {
  const trimmed = rawTitle.trim();
  if (!trimmed) return '';

  let cleaned = trimmed
    // Leading stage prefixes: "Day 1 Learn:", "Day 3 Recall -", "Day 7 Mixed Practice:"
    .replace(/^\s*day\s*1\s*(?:learn|learning|study)?\s*[:\-–—]\s*/i, 'شرح وتأسيس: ')
    .replace(/^\s*day\s*3\s*(?:recall|active\s*recall|review)?\s*[:\-–—]\s*/i, 'استرجاع وحل: ')
    .replace(/^\s*day\s*7\s*(?:mixed\s*practice|practice|exam\s*practice|quiz)?\s*[:\-–—]\s*/i, 'تدريب امتحانات: ')
    // Leading Arabic day-number prefixes: "اليوم 1:" or "اليوم الأول -"
    .replace(/^\s*(?:اليوم\s*\d+|اليوم\s+الأول|اليوم\s+الثالث|اليوم\s+السابع)\s*[:\-–—]\s*/i, '')
    // Parenthetical stage tags inside titles: "(Day 1 Learn)", "(Day 3 Recall)", "(Day 7 Mixed Practice)"
    .replace(/\s*\(\s*day\s*1\s*(?:learn|learning|study)?\s*\)\s*/gi, ' ')
    .replace(/\s*\(\s*day\s*3\s*(?:recall|active\s*recall|review)?\s*\)\s*/gi, ' ')
    .replace(/\s*\(\s*day\s*7\s*(?:mixed\s*practice|practice|exam\s*practice|quiz)?\s*\)\s*/gi, ' ')
    // Clean any double spaces or stray colon spacing
    .replace(/\s+:/g, ':')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return cleaned || trimmed;
}

export interface DayScheduleGroup<T> {
  dateIso: string;
  dayNumber: number;
  weekdayAr: string;
  dayMonthAr: string;
  fullLabelAr: string;
  relativeLabel: string | null;
  totalMinutes: number;
  completedCount: number;
  pendingCount: number;
  items: T[];
}

export interface GroupedScheduleResult<T> {
  overdueItems: T[];
  dayGroups: DayScheduleGroup<T>[];
}

/**
 * تجميع وترتيب المهام زمنياً حسب الأيام مع فصل المهام المتأخرة عند الحاجة
 * Chronologically groups tasks/updates by due_date with per-day duration totals.
 */
export function groupItemsByDay<
  T extends { due_date: string; duration_min: number; status?: StudyTaskStatus },
>(
  items: readonly T[],
  todayIso: string,
  options?: { separateOverdue?: boolean },
): GroupedScheduleResult<T> {
  const separateOverdue = options?.separateOverdue ?? false;
  const overdueItems: T[] = [];
  const byDate = new Map<string, T[]>();

  const sorted = [...items].sort((a, b) => a.due_date.localeCompare(b.due_date));
  for (const item of sorted) {
    const isPendingOverdue =
      separateOverdue &&
      item.status !== 'completed' &&
      isValidIsoDate(item.due_date) &&
      item.due_date < todayIso;
    if (isPendingOverdue) {
      overdueItems.push(item);
      continue;
    }
    const bucket = byDate.get(item.due_date);
    if (bucket) bucket.push(item);
    else byDate.set(item.due_date, [item]);
  }

  const sortedDates = Array.from(byDate.keys()).sort((a, b) => a.localeCompare(b));
  const dayGroups: DayScheduleGroup<T>[] = sortedDates.map((dateIso, idx) => {
    const dayItems = byDate.get(dateIso) ?? [];
    const formatted = formatArabicDayLabel(dateIso, todayIso);
    let totalMinutes = 0;
    let completedCount = 0;
    let pendingCount = 0;
    for (const entry of dayItems) {
      totalMinutes += Number(entry.duration_min) || 0;
      if (entry.status === 'completed') completedCount += 1;
      else pendingCount += 1;
    }
    return {
      dateIso,
      dayNumber: idx + 1,
      weekdayAr: formatted.weekdayAr,
      dayMonthAr: formatted.dayMonthAr,
      fullLabelAr: formatted.fullLabelAr,
      relativeLabel: formatted.relativeLabel,
      totalMinutes,
      completedCount,
      pendingCount,
      items: dayItems,
    };
  });

  return { overdueItems, dayGroups };
}

export function computeBufferDateRange(
  targetDateIso: string,
  bufferDays: number,
  todayIso: string,
): { startIso: string; endIso: string; labelAr: string } | null {
  if (!isValidIsoDate(targetDateIso) || bufferDays <= 0) return null;
  const endIso = addDaysToIsoDate(targetDateIso, -1);
  const startIso = addDaysToIsoDate(targetDateIso, -bufferDays);
  const startFmt = formatArabicDayLabel(startIso, todayIso);
  const endFmt = formatArabicDayLabel(endIso, todayIso);
  const labelAr =
    bufferDays === 1
      ? `${endFmt.fullLabelAr}`
      : `من ${startFmt.dayMonthAr} إلى ${endFmt.dayMonthAr}`;
  return { startIso, endIso, labelAr };
}

/**
 * تحديد المواد المستهدفة من المنهج الفعلي (جميع الـ 13 مادة إذا لم يحدد الطالب مواد بعينها)
 */
export function getTargetCurriculumSubjects(
  focusSubjects: readonly string[],
): readonly CurriculumSubject[] {
  const focusSet = new Set(focusSubjects.map((s) => s.trim().toLowerCase()).filter(Boolean));
  if (focusSet.size === 0) return STEM_G10_CURRICULUM;
  const matched = STEM_G10_CURRICULUM.filter(
    (subj) =>
      focusSet.has(subj.id) ||
      focusSet.has(subj.nameEn.toLowerCase()) ||
      focusSet.has(subj.nameAr.toLowerCase()),
  );
  return matched.length > 0 ? matched : STEM_G10_CURRICULUM;
}

/**
 * ضمان تغطية جميع نواتج التعلم (LOs) الموجودة في المنهج/المواد المختارة بانتظام يومي متوازن
 * Guarantees 100% coverage of every non-completed LO in scope, interleaved cleanly across subjects,
 * balanced across all study days strictly before the revision buffer window, and sorted chronologically.
 */
export function ensureCompleteCurriculumCoverage(
  output: StudyAgentOutput,
  payload: StudyAgentRequestPayload,
): StudyAgentOutput {
  const targetSubjects = getTargetCurriculumSubjects(payload.focusSubjects);
  const todayIso = isValidIsoDate(payload.todayIso) ? payload.todayIso : getTodayIsoDate();
  const targetDate = isValidIsoDate(output.plan_meta.target_date)
    ? output.plan_meta.target_date
    : isValidIsoDate(payload.targetDate)
      ? payload.targetDate
      : DEFAULT_TARGET_DATE;

  const totalDays = Math.max(1, daysBetweenIsoDates(todayIso, targetDate));
  const bufferDays = Math.max(
    0,
    Math.min(Math.max(0, totalDays - 1), output.plan_meta.buffer_days || computeBufferDays(todayIso, targetDate)),
  );
  const studyDayCount = Math.max(1, totalDays - bufferDays);
  const studyDates: string[] = [];
  for (let i = 0; i < studyDayCount; i++) {
    studyDates.push(addDaysToIsoDate(todayIso, i));
  }
  const lastStudyDate = studyDates[studyDates.length - 1];

  const dailyHours = output.plan_meta.daily_hours || payload.dailyHours || DEFAULT_DAILY_HOURS;
  const dailyCapacityMin = Math.max(30, Math.round(dailyHours * 60));

  // Track already-completed LOs and existing pending tasks by LO
  const completedLoKeys = new Set<string>();
  const existingPendingByLo = new Map<string, StudyTaskRecord>();
  const completedTaskIds = new Set<string>();

  for (const loCode of payload.progressSnapshot?.completedLOs ?? []) {
    completedLoKeys.add(loCode.trim().toUpperCase());
  }
  for (const task of payload.existingTasks) {
    const loKey = task.lo.trim().toUpperCase();
    if (task.status === 'completed') {
      completedTaskIds.add(task.id);
      if (loKey) completedLoKeys.add(loKey);
    } else if (loKey && !existingPendingByLo.has(loKey)) {
      existingPendingByLo.set(loKey, task);
    }
  }

  // Clamp & normalize Gemini's returned tasks first (never modifying completed tasks)
  const seenIds = new Set<string>();
  const coveredLoKeys = new Set<string>();
  const dayMinutes = new Map<string, number>();
  for (const d of studyDates) dayMinutes.set(d, 0);

  const normalizedTasks: StudyTaskUpdate[] = [];
  for (const upd of output.task_updates) {
    if (completedTaskIds.has(upd.id)) {
      continue;
    }
    const clampedDate =
      upd.due_date < todayIso
        ? todayIso
        : upd.due_date > lastStudyDate
          ? lastStudyDate
          : upd.due_date;

    let id = upd.id;
    let suffix = 2;
    while (seenIds.has(id)) {
      id = `${upd.id.slice(0, 110)}_${suffix++}`;
    }
    seenIds.add(id);

    const loKey = upd.lo.trim().toUpperCase();
    if (loKey) coveredLoKeys.add(loKey);

    normalizedTasks.push({
      ...upd,
      id,
      title: formatCleanTaskTitle(upd.title).slice(0, STUDY_TASK_CONSTRAINTS.title.maxLength),
      due_date: clampedDate,
    });
    dayMinutes.set(clampedDate, (dayMinutes.get(clampedDate) ?? 0) + upd.duration_min);
  }

  // Build round-robin interleaved queue of ALL remaining non-completed LOs in scope
  const queuesBySubject: Array<{ subject: CurriculumSubject; los: CurriculumLO[] }> = targetSubjects.map(
    (subject) => ({
      subject,
      los: subject.los.filter((lo) => {
        const key = lo.code.trim().toUpperCase();
        return !completedLoKeys.has(key) && !coveredLoKeys.has(key);
      }),
    }),
  );

  const missingEntries: Array<{ subject: CurriculumSubject; lo: CurriculumLO }> = [];
  let remaining = true;
  let roundIdx = 0;
  while (remaining) {
    remaining = false;
    for (const bucket of queuesBySubject) {
      if (roundIdx < bucket.los.length) {
        missingEntries.push({ subject: bucket.subject, lo: bucket.los[roundIdx] });
        remaining = true;
      }
    }
    roundIdx += 1;
  }

  // Choose comfortable duration per added LO so all LOs fit harmoniously inside available study time
  const totalWindowMinutes = studyDayCount * dailyCapacityMin;
  const alreadyScheduledMin = Array.from(dayMinutes.values()).reduce((sum, m) => sum + m, 0);
  const remainingWindowMin = Math.max(0, totalWindowMinutes - alreadyScheduledMin);
  const rawPerMissingMin =
    missingEntries.length > 0 ? Math.floor(remainingWindowMin / missingEntries.length) : 45;
  // Keep each task realistic & comfortable: 30, 40, or 45 minutes
  const addedTaskDuration =
    rawPerMissingMin >= 45 ? 45 : rawPerMissingMin >= 35 ? 35 : 30;

  // Compute balanced target ceiling per day so days stay even and never overload Day 1
  const totalProjectedMinutes = alreadyScheduledMin + missingEntries.length * addedTaskDuration;
  const effectiveDailyTarget = Math.max(
    dailyCapacityMin,
    Math.ceil(totalProjectedMinutes / studyDayCount / 5) * 5,
  );

  let dayCursor = 0;
  const pickBalancedDate = (durationMin: number): string => {
    // Prefer progressing chronologically through days without exceeding effectiveDailyTarget
    for (let offset = 0; offset < studyDates.length; offset++) {
      const idx = (dayCursor + offset) % studyDates.length;
      const dateIso = studyDates[idx];
      const current = dayMinutes.get(dateIso) ?? 0;
      if (current + durationMin <= effectiveDailyTarget) {
        dayCursor = idx;
        return dateIso;
      }
    }
    // Otherwise pick the least-loaded study day
    let bestDate = studyDates[0];
    let minLoad = Infinity;
    for (const d of studyDates) {
      const load = dayMinutes.get(d) ?? 0;
      if (load < minLoad) {
        minLoad = load;
        bestDate = d;
      }
    }
    return bestDate;
  };

  for (const { subject, lo } of missingEntries) {
    if (normalizedTasks.length >= STUDY_TASK_CONSTRAINTS.maxTaskUpdates) break;

    const loKey = lo.code.trim().toUpperCase();
    const existingPending = existingPendingByLo.get(loKey);
    const dueDate = pickBalancedDate(addedTaskDuration);

    let baseId = existingPending
      ? existingPending.id
      : sanitizeTaskId(`${subject.id}_${lo.code}_learn`, normalizedTasks.length);
    while (seenIds.has(baseId)) {
      baseId = `${baseId.slice(0, 110)}_${normalizedTasks.length + 1}`;
    }
    seenIds.add(baseId);
    coveredLoKeys.add(loKey);

    const priority: StudyTaskPriority =
      subject.id === 'physics' ||
      subject.id === 'chemistry' ||
      subject.id === 'biology' ||
      subject.id === 'math' ||
      subject.id === 'mechanics' ||
      subject.id === 'geology'
        ? 'medium'
        : 'low';

    normalizedTasks.push({
      id: baseId,
      action: existingPending ? 'update' : 'create',
      title: `شرح وتأسيس: ${lo.code} ${lo.title}`.slice(0, STUDY_TASK_CONSTRAINTS.title.maxLength),
      subject: subject.nameEn,
      lo: lo.code,
      due_date: dueDate,
      duration_min: addedTaskDuration,
      priority,
      reason: `تغطية ناتج التعلم ${lo.code} ضمن منهج ${subject.nameAr} (${subject.reference}).`.slice(
        0,
        STUDY_TASK_CONSTRAINTS.reason.maxLength,
      ),
    });
    dayMinutes.set(dueDate, (dayMinutes.get(dueDate) ?? 0) + addedTaskDuration);
  }

  // Sort strictly chronologically by due_date, then priority (high -> medium -> low)
  const prioRank: Record<StudyTaskPriority, number> = { high: 0, medium: 1, low: 2 };
  normalizedTasks.sort((a, b) => {
    const dateCmp = a.due_date.localeCompare(b.due_date);
    if (dateCmp !== 0) return dateCmp;
    return prioRank[a.priority] - prioRank[b.priority];
  });

  // Ensure checkpoints include at least one checkpoint per subject in scope (keeping Gemini's first)
  const checkpoints: StudyCheckpoint[] = [...output.checkpoints];
  const coveredCheckpointSubjects = new Set<string>();
  for (const cp of checkpoints) {
    const sId = inferSubjectIdFromLo(cp.lo);
    if (sId) coveredCheckpointSubjects.add(sId);
  }
  for (const subject of targetSubjects) {
    if (checkpoints.length >= STUDY_TASK_CONSTRAINTS.maxCheckpoints) break;
    if (!coveredCheckpointSubjects.has(subject.id) && subject.los.length > 0) {
      const sampleLo = subject.los[subject.los.length - 1];
      checkpoints.push({
        lo: sampleLo.code,
        quiz_target_pct: 85,
        recommended_format: `${subject.nameEn} Past-Exam MCQ`,
      });
      coveredCheckpointSubjects.add(subject.id);
    }
  }

  // Add transparent assumption if covering every LO requires more than the chosen daily_hours
  const assumptions = [...output.plan_meta.assumptions];
  const totalScopeLos = targetSubjects.reduce((sum, s) => sum + s.los.length, 0);
  if (effectiveDailyTarget > dailyCapacityMin && assumptions.length < STUDY_TASK_CONSTRAINTS.maxAssumptions) {
    const neededHours = Math.round((effectiveDailyTarget / 60) * 10) / 10;
    assumptions.push(
      `تغطية جميع نواتج التعلم (${totalScopeLos} LO) قبل أيام المراجعة الاحتياطية موزّعة بمتوسط ${neededHours} ساعة يومياً؛ يمكنك توسيع تاريخ الهدف لتخفيف العبء اليومي.`,
    );
  }

  return {
    plan_meta: {
      ...output.plan_meta,
      target_date: targetDate,
      buffer_days: bufferDays,
      assumptions: assumptions.slice(0, STUDY_TASK_CONSTRAINTS.maxAssumptions),
    },
    task_updates: normalizedTasks,
    checkpoints,
    summary_ar: output.summary_ar,
  };
}



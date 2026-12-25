/**
 * ============================================================================
 * خدمة "الوكيل الدراسي الذكي" (STEM G10 Study Agent Service)
 * Uses Gemini Interactions API (gemini-helium) with strict JSON schema output,
 * spaced repetition (Day 1 / Day 3 / Day 7), 15-20% revision buffer days,
 * and Re-plan Overdue completed-task protection.
 * ============================================================================
 */

import { getServerGeminiClient, GeminiConfigError } from './geminiClient.ts';
import {
  computeBufferDays,
  computeReplanCandidates,
  DEFAULT_DAILY_HOURS,
  DEFAULT_TARGET_DATE,
  enforceReplanOverdueGuard,
  ensureCompleteCurriculumCoverage,
  getTodayIsoDate,
  isValidIsoDate,
  parseAndValidateAgentOutput,
  STEM_G10_CURRICULUM,
  type StudyAgentMode,
  type StudyAgentOutput,
  type StudyAgentRequestPayload,
  type StudyTaskRecord,
} from '../src/utils/studyAgent.ts';

const STUDY_AGENT_MODEL = 'gemini-helium';

const STUDY_AGENT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    plan_meta: {
      type: 'object',
      properties: {
        uid: { type: 'string' },
        target_date: { type: 'string', description: 'ISO date YYYY-MM-DD' },
        daily_hours: { type: 'number' },
        buffer_days: { type: 'integer' },
        assumptions: {
          type: 'array',
          items: { type: 'string' },
        },
      },
      required: ['uid', 'target_date', 'daily_hours', 'buffer_days', 'assumptions'],
    },
    task_updates: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Alphanumeric/underscore/hyphen task ID' },
          action: { type: 'string', enum: ['create', 'update', 'keep'] },
          title: { type: 'string' },
          subject: { type: 'string' },
          lo: { type: 'string' },
          due_date: { type: 'string', description: 'ISO date YYYY-MM-DD' },
          duration_min: { type: 'integer' },
          priority: { type: 'string', enum: ['high', 'medium', 'low'] },
          reason: { type: 'string' },
        },
        required: [
          'id',
          'action',
          'title',
          'subject',
          'lo',
          'due_date',
          'duration_min',
          'priority',
          'reason',
        ],
      },
    },
    checkpoints: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          lo: { type: 'string' },
          quiz_target_pct: { type: 'integer' },
          recommended_format: { type: 'string' },
        },
        required: ['lo', 'quiz_target_pct', 'recommended_format'],
      },
    },
    summary_ar: { type: 'string' },
  },
  required: ['plan_meta', 'task_updates', 'checkpoints', 'summary_ar'],
};

function buildCurriculumReferenceText(focusSubjects: string[]): string {
  const focusSet = new Set(focusSubjects.map((s) => s.trim().toLowerCase()));
  const selected =
    focusSet.size > 0
      ? STEM_G10_CURRICULUM.filter(
          (s) =>
            focusSet.has(s.id) ||
            focusSet.has(s.nameEn.toLowerCase()) ||
            focusSet.has(s.nameAr.toLowerCase()),
        )
      : STEM_G10_CURRICULUM;

  const list = selected.length > 0 ? selected : STEM_G10_CURRICULUM;
  return list
    .map(
      (subj) =>
        `- ${subj.nameEn} (${subj.nameAr}) [${subj.reference}]: ${subj.los
          .map((lo) => `${lo.code}: ${lo.title}`)
          .join(' | ')}`,
    )
    .join('\n');
}

function buildSystemInstruction(): string {
  return [
    'You are the embedded "STEMate Study Agent" for Egyptian Grade 10 STEM High School students.',
    'Subjects in scope: Physics (7 Learning Outcomes: PH.1.01–PH.1.07), Chemistry (Zumdahl: CH.1.01–CH.1.07), Biology (Campbell: BI.1.01–BI.1.08), Geology (EarthComm: ES.1.01–ES.1.07), Mathematics (MA.1.01–MA.1.06), Mechanics (ME.1.01–ME.1.04), Computer Science (SketchUp, Number Systems, Flowcharts, Logic & Programming: CS.1.01–CS.1.06), Capstone & EDP (CAP.1.01–CAP.1.04), Arabic (AR.1.01–AR.1.05), English (EN.1.08–EN.1.18), German (DE.1.01–DE.1.02), French (FR.1.01–FR.1.04), plus Social Studies & Islamic Studies when selected.',
    '',
    'MANDATORY PEDAGOGICAL RULES:',
    '1. Build every study plan around real Learning Outcomes (LOs) from the provided syllabus list and past-exam practice (Midterm & Final MCQs).',
    '2. Apply Spaced Repetition intervals in scheduling (+0 days initial learning via written + video explanation, +2 days active recall + targeted LO problems, +6 days mixed past-exam midterm/final quiz). IMPORTANT: NEVER write "Day 1", "Day 3", "Day 7", or any day number inside task titles (tasks are already grouped under calendar day headers like "اليوم 1" and "اليوم 2", so putting "Day 1" inside Day 2 confuses students). Instead, prefix titles cleanly by study stage: "شرح وتأسيس:" (for initial learning), "استرجاع وحل:" (for active recall), or "تدريب امتحانات:" (for mixed past-exam practice), e.g., "شرح وتأسيس: BI.1.03 Cell Membrane & Transport".',
    '3. Reserve 15–20% revision buffer days strictly before target_date (default 2027-01-01 unless overridden). All non-buffer task due_date values must fall between today and (target_date - buffer_days).',
    '4. Keep exact English technical terms (e.g., Newton’s 2nd Law, Young’s Modulus, Fluid Mosaic Model, Zumdahl Quantum Numbers, EarthComm Foliation, Spaced Repetition) alongside clear, natural Arabic explanations.',
    '5. NEVER fabricate missing syllabus items, exam dates, or quiz scores. If student quiz scores, progress, or dates are missing for any subject, explicitly note that assumption inside plan_meta.assumptions in Arabic.',
    '6. In "replan_overdue" mode: redistribute ONLY pending and overdue tasks to new realistic due dates starting from today. NEVER delete, drop, or modify completed tasks; if referenced, mark completed tasks with action="keep" only.',
    '7. Task IDs must match ^[a-zA-Z0-9_-]+$ (short, deterministic ASCII IDs like ph_1_01_d1). Reuse the exact existing task id with action="update" when rescheduling an existing pending/overdue task.',
    '8. Organize task_updates neatly day-by-day in STRICT chronological ascending order of due_date starting from today_date and finishing strictly before the revision buffer window. Keep each day balanced so daily duration stays realistic. Prioritize the student’s weakest or unpracticed LOs first (10 to 16 prioritized high-impact tasks with spaced repetition) and include 6 to 10 focused LO checkpoints with quiz_target_pct between 80 and 95.',
    '9. Output ONLY valid raw JSON matching the exact schema with no markdown commentary outside JSON. Provide a concise, natural Arabic summary in summary_ar (2 sentences max) presenting the complete balanced schedule for all syllabus LOs before the revision buffer days, without mentioning any backend, server, or technical details.',
  ].join('\n');
}

function buildUserPrompt(
  uid: string,
  payload: StudyAgentRequestPayload,
  recommendedBufferDays: number,
): string {
  const { eligibleTasks, overdueTasks, completedTasks } = computeReplanCandidates(
    payload.existingTasks,
    payload.todayIso,
  );

  const curriculumText = buildCurriculumReferenceText(payload.focusSubjects);

  const contextObject = {
    mode: payload.mode,
    uid,
    today_date: payload.todayIso,
    target_date: payload.targetDate,
    daily_hours: payload.dailyHours,
    recommended_buffer_days_15_to_20_pct: recommendedBufferDays,
    focus_subjects: payload.focusSubjects.length > 0 ? payload.focusSubjects : ['All Core STEM G10 Subjects'],
    student_goal_note: payload.studentGoalNote || '',
    student_quiz_scores: payload.quizScores.slice(0, 25),
    platform_progress: payload.progressSnapshot ?? null,
    existing_tasks_summary: {
      total: payload.existingTasks.length,
      completed_count_protected: completedTasks.length,
      overdue_count: overdueTasks.length,
      pending_eligible_count: eligibleTasks.length,
    },
    overdue_tasks_to_reschedule: overdueTasks.slice(0, 25).map((t) => ({
      id: t.id,
      title: t.title,
      subject: t.subject,
      lo: t.lo,
      due_date: t.due_date,
      duration_min: t.duration_min,
      priority: t.priority,
    })),
    pending_upcoming_tasks: eligibleTasks
      .filter((t) => !overdueTasks.some((o) => o.id === t.id))
      .slice(0, 20)
      .map((t) => ({
        id: t.id,
        title: t.title,
        subject: t.subject,
        lo: t.lo,
        due_date: t.due_date,
        duration_min: t.duration_min,
        priority: t.priority,
      })),
    completed_tasks_do_not_modify: completedTasks.slice(0, 20).map((t) => ({
      id: t.id,
      subject: t.subject,
      lo: t.lo,
      due_date: t.due_date,
    })),
  };

  const modeDirective =
    payload.mode === 'replan_overdue'
      ? 'MODE = REPLAN OVERDUE: Redistribute ONLY the overdue and pending tasks into a balanced spaced-repetition schedule starting from today_date while leaving buffer days before target_date. Preserve all completed tasks untouched.'
      : 'MODE = GENERATE PLAN: Build an actionable LO-driven spaced-repetition study plan (Day 1 Learn, Day 3 Recall, Day 7 Mixed Practice) prioritizing low-score or unpracticed LOs from the verified syllabus below.';

  return [
    modeDirective,
    '',
    'VERIFIED STEM G10 SYLLABUS (ONLY USE THESE REAL SUBJECTS & LOs — DO NOT INVENT OTHERS):',
    curriculumText,
    '',
    'LIVE STUDENT CONTEXT JSON:',
    JSON.stringify(contextObject, null, 2),
  ].join('\n');
}

export class StudyAgentServiceError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 502, code = 'STUDY_AGENT_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function normalizeAgentRequestPayload(rawBody: Record<string, unknown>): StudyAgentRequestPayload {
  const mode: StudyAgentMode = rawBody.mode === 'replan_overdue' ? 'replan_overdue' : 'generate';
  const todayIso = isValidIsoDate(rawBody.todayIso) ? rawBody.todayIso : getTodayIsoDate();
  const targetDate = isValidIsoDate(rawBody.targetDate) ? rawBody.targetDate : DEFAULT_TARGET_DATE;

  const parsedHours = Number(rawBody.dailyHours);
  const dailyHours =
    Number.isFinite(parsedHours) && parsedHours >= 0.5 && parsedHours <= 12
      ? Math.round(parsedHours * 10) / 10
      : DEFAULT_DAILY_HOURS;

  const focusSubjects = Array.isArray(rawBody.focusSubjects)
    ? rawBody.focusSubjects
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 60))
        .slice(0, 14)
    : [];

  const studentGoalNote =
    typeof rawBody.studentGoalNote === 'string' ? rawBody.studentGoalNote.trim().slice(0, 400) : '';

  const existingTasks: StudyTaskRecord[] = Array.isArray(rawBody.existingTasks)
    ? rawBody.existingTasks
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .slice(0, 260)
        .map((item, idx) => ({
          id: typeof item.id === 'string' ? item.id.slice(0, 128) : `task_${idx + 1}`,
          ownerId: typeof item.ownerId === 'string' ? item.ownerId.slice(0, 128) : '',
          title: typeof item.title === 'string' ? item.title.slice(0, 160) : '',
          subject: typeof item.subject === 'string' ? item.subject.slice(0, 60) : '',
          lo: typeof item.lo === 'string' ? item.lo.slice(0, 40) : '',
          due_date: isValidIsoDate(item.due_date) ? item.due_date : todayIso,
          duration_min: Math.max(5, Math.min(480, Math.round(Number(item.duration_min) || 45))),
          priority:
            item.priority === 'high' || item.priority === 'low' ? item.priority : 'medium',
          reason: typeof item.reason === 'string' ? item.reason.slice(0, 320) : '',
          status: item.status === 'completed' ? 'completed' : 'pending',
          source: item.source === 'manual' ? 'manual' : 'agent',
        }))
    : [];

  const quizScores = Array.isArray(rawBody.quizScores)
    ? rawBody.quizScores
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .slice(0, 40)
        .map((item) => ({
          subject: typeof item.subject === 'string' ? item.subject.trim().slice(0, 60) : '',
          scorePercent: Math.max(0, Math.min(100, Number(item.scorePercent) || 0)),
          examLabel: typeof item.examLabel === 'string' ? item.examLabel.trim().slice(0, 100) : undefined,
        }))
        .filter((s) => s.subject.length > 0)
    : [];

  const rawSnap = rawBody.progressSnapshot;
  let progressSnapshot: StudyAgentRequestPayload['progressSnapshot'] | undefined;
  if (rawSnap && typeof rawSnap === 'object' && !Array.isArray(rawSnap)) {
    const snap = rawSnap as Record<string, unknown>;
    const toStrArr = (val: unknown, max: number) =>
      Array.isArray(val)
        ? val
            .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            .map((x) => x.trim().slice(0, 60))
            .slice(0, max)
        : [];
    const bestScoresBySubject: Record<string, number> = {};
    if (snap.bestScoresBySubject && typeof snap.bestScoresBySubject === 'object') {
      for (const [k, v] of Object.entries(snap.bestScoresBySubject as Record<string, unknown>).slice(0, 20)) {
        const num = Number(v);
        if (k.trim() && Number.isFinite(num)) {
          bestScoresBySubject[k.trim().slice(0, 40)] = Math.max(0, Math.min(100, Math.round(num)));
        }
      }
    }
    progressSnapshot = {
      checklistDeadline: isValidIsoDate(snap.checklistDeadline)
        ? snap.checklistDeadline
        : DEFAULT_TARGET_DATE,
      completedLOs: toStrArr(snap.completedLOs, 80),
      practicedLOs: toStrArr(snap.practicedLOs, 80),
      writtenSubjectsViewed: toStrArr(snap.writtenSubjectsViewed, 20),
      videoSubjectsViewed: toStrArr(snap.videoSubjectsViewed, 20),
      bestScoresBySubject,
    };
  }

  return {
    mode,
    targetDate,
    dailyHours,
    focusSubjects,
    studentGoalNote,
    todayIso,
    existingTasks,
    quizScores,
    progressSnapshot,
  };
}

export async function generateStudyAgentPlan(
  uid: string,
  payload: StudyAgentRequestPayload,
): Promise<StudyAgentOutput> {
  if (payload.mode === 'replan_overdue') {
    const { eligibleTasks } = computeReplanCandidates(payload.existingTasks, payload.todayIso);
    if (eligibleTasks.length === 0) {
      throw new StudyAgentServiceError(
        'لا توجد مهام معلّقة أو متأخرة لإعادة جدولتها حالياً. استخدم "توليد الخطة" لإنشاء مهام جديدة.',
        400,
        'NO_PENDING_TASKS_TO_REPLAN',
      );
    }
  }

  const ai = getServerGeminiClient();
  const recommendedBufferDays = computeBufferDays(payload.todayIso, payload.targetDate);
  const systemInstruction = buildSystemInstruction();
  const userPrompt = buildUserPrompt(uid, payload, recommendedBufferDays);

  let rawText = '';
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: STUDY_AGENT_MODEL,
        input: userPrompt,
        system_instruction: systemInstruction,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: STUDY_AGENT_RESPONSE_SCHEMA,
        },
      });

      rawText =
        typeof interaction.output_text === 'string' ? interaction.output_text : '';

      // Fallback extraction from outputs array if SDK populated parts instead of output_text
      if (!rawText && Array.isArray((interaction as { outputs?: unknown[] }).outputs)) {
        const outputs = (interaction as { outputs?: Array<{ type?: string; text?: string }> }).outputs ?? [];
        const textPart = outputs.find((o) => o && o.type === 'text' && typeof o.text === 'string');
        if (textPart?.text) {
          rawText = textPart.text;
        }
      }

      if (rawText.trim().length > 0) {
        break;
      }
    } catch (err) {
      lastError = err;
      if (err instanceof GeminiConfigError) {
        throw err;
      }
      const status = (err as { status?: number })?.status;
      if (status && status >= 400 && status < 500 && status !== 429) {
        break;
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 900));
      }
    }
  }

  if (!rawText.trim()) {
    const errMsg = lastError instanceof Error ? lastError.message : '';
    console.error('Gemini Study Agent request failed:', errMsg);
    throw new StudyAgentServiceError(
      'تعذّر توليد خطة المذاكرة حالياً من نموذج الذكاء الاصطناعي. يرجى المحاولة مرة أخرى بعد لحظات.',
      502,
      'GEMINI_UPSTREAM_FAILED',
    );
  }

  const parsed = parseAndValidateAgentOutput(rawText, uid);
  if (!parsed.ok) {
    throw new StudyAgentServiceError(parsed.errorAr, 422, 'MALFORMED_AGENT_JSON');
  }

  const finalOutput =
    payload.mode === 'replan_overdue'
      ? enforceReplanOverdueGuard(parsed.data, payload.existingTasks)
      : ensureCompleteCurriculumCoverage(parsed.data, payload);

  return finalOutput;
}

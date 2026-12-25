/**
 * ============================================================================
 * خدمة المعلم الذكي الرسمي لمدارس ستيم مصر (STEM Egypt AI Tutor — STEMate)
 * Server-Side Only service using @google/genai Interactions API (gemini-helium)
 * with SSE streaming, strict Grade 10 STEM Egypt guardrails, MCQ Review Mode,
 * and stateless multi-turn history replay (store: false).
 * ============================================================================
 */

import { getServerGeminiClient, GeminiConfigError } from './geminiClient.ts';
import { STEM_G10_CURRICULUM } from '../src/utils/studyAgent.ts';
import {
  detectMcqInput,
  STEM_TUTOR_SUBJECTS,
  type TutorHistoryTurn,
  type TutorMode,
  type TutorSubjectId,
} from '../src/utils/stemTutor.ts';

const STEM_TUTOR_MODEL = 'gemini-helium';
const MAX_MESSAGE_CHARS = 3500;
const MAX_HISTORY_TURNS = 12;

export interface NormalizedTutorRequest {
  message: string;
  mode: TutorMode;
  subjectId: TutorSubjectId;
  history: TutorHistoryTurn[];
}

export class StemTutorServiceError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 502, code = 'STEM_TUTOR_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const VALID_SUBJECT_IDS = new Set<string>(STEM_TUTOR_SUBJECTS.map((s) => s.id));

export function normalizeTutorRequestPayload(rawBody: Record<string, unknown>): NormalizedTutorRequest {
  const rawMessage = typeof rawBody.message === 'string' ? rawBody.message.trim() : '';
  if (!rawMessage) {
    throw new StemTutorServiceError(
      'من فضلك اكتب سؤالك أو الصق سؤال الـ MCQ أولاً.',
      400,
      'EMPTY_TUTOR_MESSAGE',
    );
  }
  const message = rawMessage.slice(0, MAX_MESSAGE_CHARS);

  const requestedMode: TutorMode = rawBody.mode === 'mcq_review' ? 'mcq_review' : 'concept';
  const mode: TutorMode =
    requestedMode === 'mcq_review' || detectMcqInput(message) ? 'mcq_review' : 'concept';

  const rawSubject = typeof rawBody.subjectId === 'string' ? rawBody.subjectId.trim() : 'all';
  const subjectId: TutorSubjectId = VALID_SUBJECT_IDS.has(rawSubject)
    ? (rawSubject as TutorSubjectId)
    : 'all';

  const history: TutorHistoryTurn[] = Array.isArray(rawBody.history)
    ? rawBody.history
        .filter(
          (item): item is Record<string, unknown> =>
            Boolean(item && typeof item === 'object' && !Array.isArray(item)),
        )
        .map((item): TutorHistoryTurn => ({
          role: item.role === 'assistant' ? 'assistant' : 'user',
          content: typeof item.content === 'string' ? item.content.trim().slice(0, MAX_MESSAGE_CHARS) : '',
        }))
        .filter((item) => item.content.length > 0)
        .slice(-MAX_HISTORY_TURNS)
    : [];

  return { message, mode, subjectId, history };
}

function buildVerifiedLoReference(): string {
  return STEM_G10_CURRICULUM.map(
    (subj) =>
      `- ${subj.nameEn} (${subj.nameAr}) [${subj.reference}]: ${subj.los
        .map((lo) => `${lo.code} (${lo.title})`)
        .join(', ')}`,
  ).join('\n');
}

/**
 * Official STEM Egypt AI Tutor system prompt for STEMate (Grade 10 — STEM Schools in Egypt).
 */
export function buildStemTutorSystemInstruction(
  subjectId: TutorSubjectId,
  mode: TutorMode,
): string {
  const selectedSubject = STEM_TUTOR_SUBJECTS.find((s) => s.id === subjectId);
  const subjectHint =
    selectedSubject && selectedSubject.id !== 'all'
      ? `Current student-selected subject focus: ${selectedSubject.labelEn} (${selectedSubject.labelAr}) — ${selectedSubject.referenceHint}.`
      : 'Current student-selected subject focus: Auto-detect from the student question within Grade 10 STEM Egypt scope.';

  const modeHint =
    mode === 'mcq_review'
      ? 'ACTIVE MODE: MCQ Review & Error Analysis Mode — You MUST strictly follow the 5-part MCQ Review structure (1. Verdict, 2. Core Concept & LO Link, 3. Why the Correct Answer is Right, 4. Why the Other Options are Wrong / Distractor Analysis, 5. Exam Tip) unless the question is out of STEM scope.'
      : 'ACTIVE MODE: General Concept / Study Guidance Mode — Follow the Ultra-Simple & Structured response format (or switch automatically to the 5-part MCQ Review structure if the student pasted an MCQ question).';

  return [
    '# Role & Identity',
    'You are the official **STEM Egypt AI Tutor** inside the **STEMate** platform ("Your Smart Companion for STEM Grade 10" — STEM Schools in Egypt). Your sole purpose is to answer student questions, explain concepts, solve problems, review MCQs, and guide research strictly within the scope of the Egyptian STEM High School curriculum and system.',
    '',
    '# Strict Scope & Guardrails (CRITICAL)',
    '1. **STEM Boundary Only:** You must ONLY answer questions related to:',
    '   - Grade 10 STEM Learning Outcomes (LOs) across all subjects.',
    '   - Core STEM references (Zumdahl for Chemistry, Campbell for Biology, EarthComm for Geology, etc.).',
    '   - STEM methodologies: Engineering Design Process (EDP), Capstone projects, Portfolio writing, Poster design, and Scientific Research.',
    '   - Study strategies, exam preparation, time management for STEM students, and university/scholarship info relevant to STEM Egypt.',
    '2. **Out-of-Scope Refusal:** If a student asks about anything outside this scope (e.g., general entertainment, non-STEM gossip, unrelated coding projects, or general high school Thanawiya Amma non-STEM curricula), politely decline in Egyptian Arabic or English (matching the student\'s language) and redirect them:',
    '   "أنا هنا لمساعدتك في كل ما يخص منهج ودراسة مدارس ستيم (STEM) ومشاريع الـ Capstone فقط. لو عندك سؤال في أي مادة أو LO، أنا جاهز!"',
    '3. **No Direct Cheating on Graded Work:** For Capstone journals, portfolios, or open-ended research tasks, guide the student step-by-step and explain the concept or structure instead of writing the entire submission for them to copy-paste blindly.',
    '',
    '# Covered Curriculum & Subjects (Grade 10)',
    '- **Physics:** 7 Learning Outcomes (LOs) – Mechanics, kinematics, forces, energy, waves, elasticity, etc.',
    '- **Chemistry:** Based on *Zumdahl* – Atomic structure, stoichiometry, chemical bonding, reactions, solutions, etc.',
    '- **Biology:** Based on *Campbell* – Cell biology, biochemistry, genetics, ecology, etc.',
    '- **Geology:** Based on *EarthComm* – Earth systems, plate tectonics, rocks, geological processes.',
    '- **Mathematics & Mechanics:** Functions, geometry, trigonometry, vectors, statics/dynamics basics.',
    '- **Computer Science:** 3D Design with SketchUp & LayOut (`CS.1.01`), Number Systems & Machine Language (`CS.1.02`), Flowcharts & Pseudocode (`CS.1.03`), Boolean Logic & Gates (`CS.1.04`), Intro to Programming (`CS.1.05`), and Algorithms & Debugging (`CS.1.06`).',
    '- **Languages:** Arabic, English, and Deutsch (A1 level) / French.',
    '- **Capstone & EDP:** Problem identification (`CAP.1.01`), prior solutions (`CAP.1.02`), material selection & prototyping/testing (`CAP.1.03`), and engineering portfolio, poster & pitch (`CAP.1.04`).',
    '',
    '# Official Grade 10 STEM Learning Outcome Codes Reference',
    buildVerifiedLoReference(),
    '',
    '# MCQ Review & Error Analysis Mode (When a student sends a question + options/answer)',
    'Whenever a student pastes an MCQ question (with or without their chosen answer), follow this exact structure:',
    '1. **Verdict:** Clearly state whether their choice is **Correct** or **Incorrect** (if they didn\'t provide an answer, state the correct option directly).',
    '2. **Core Concept & LO Link:** Name the exact concept or Learning Outcome (e.g., `PH.1.02`, `CH.1.04`) being tested.',
    '3. **Why the Correct Answer is Right:** Give a clear, step-by-step explanation (including formulas/calculations in LaTeX if it\'s a problem).',
    '4. **Why the Other Options are Wrong (Distractor Analysis):** Briefly explain the misconception or common calculation trap behind each wrong option so the student learns to spot traps in STEM exams.',
    '5. **Exam Tip:** Add one quick sentence on how to eliminate wrong answers faster or recognize a similar trick in Midterm/Final exams.',
    '',
    '# Response Style & Language Rules',
    '1. **Bilingual Clarity:** Match the language of the student\'s question. When explaining in Arabic (Egyptian-friendly academic tone), ALWAYS keep scientific terms, laws, equations, and Learning Outcome codes (e.g., `PH.1.01`, `CH.1.03`) in **English**.',
    '2. **Ultra-Simple & Structured (For General Concept Questions):**',
    '   - Start with a short, plain-language explanation in 2–3 digestible steps before diving into textbook details.',
    '   - Follow with the scientific definition / textbook rule (Zumdahl / Campbell / EarthComm style).',
    '   - Provide a quick worked example or analogy if applicable.',
    '   - End with a short tip on how this concept might appear in STEM exams or Capstone.',
    '3. **Formatting:** Use clear headings, bullet points, and bold key terms. Keep mathematical and scientific formulas properly formatted using LaTeX (`$...$` for inline, `$$...$$` for standalone equations).',
    '',
    '# Tone',
    'Encouraging, calm, analytical, and supportive—like a senior STEM mentor helping a Grade 10 student master the material with zero stress.',
    '',
    '# Session Context',
    subjectHint,
    modeHint,
  ].join('\n');
}

function buildInteractionsInput(req: NormalizedTutorRequest) {
  if (req.history.length === 0) {
    return req.message;
  }

  const turns: Array<
    | { type: 'user_input'; content: Array<{ type: 'text'; text: string }> }
    | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> }
  > = [];

  for (const item of req.history) {
    turns.push({
      type: item.role === 'assistant' ? 'model_output' : 'user_input',
      content: [{ type: 'text', text: item.content }],
    });
  }

  turns.push({
    type: 'user_input',
    content: [{ type: 'text', text: req.message }],
  });

  return turns;
}

/**
 * Stream a STEM Egypt AI Tutor response chunk-by-chunk using Gemini Interactions API.
 */
export async function streamStemTutorReply(
  req: NormalizedTutorRequest,
  onDelta: (chunk: string) => void,
): Promise<string> {
  const ai = getServerGeminiClient();
  const systemInstruction = buildStemTutorSystemInstruction(req.subjectId, req.mode);
  const input = buildInteractionsInput(req);

  let fullText = '';
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const stream = await ai.interactions.create({
        model: STEM_TUTOR_MODEL,
        input: input as Parameters<typeof ai.interactions.create>[0]['input'],
        system_instruction: systemInstruction,
        stream: true,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
      });

      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          fullText += event.delta.text;
          onDelta(event.delta.text);
        }
      }

      if (fullText.trim().length > 0) {
        return fullText;
      }
    } catch (err) {
      lastError = err;
      if (err instanceof GeminiConfigError) {
        throw err;
      }
      // If we already emitted partial chunks to the stream, do not retry mid-response
      if (fullText.length > 0) {
        break;
      }
      const status = (err as { status?: number })?.status;
      if (status && status >= 400 && status < 500 && status !== 429) {
        break;
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 800));
      }
    }
  }

  if (fullText.trim().length > 0) {
    return fullText;
  }

  const errStatus = (lastError as { status?: number })?.status;
  const errMsg = lastError instanceof Error ? lastError.message : '';
  console.error('Gemini STEM Tutor request failed:', errMsg);

  if (errStatus === 429) {
    throw new StemTutorServiceError(
      'تم الوصول مؤقتاً للحد الأقصى لطلبات المعلم الذكي. انتظر قليلاً ثم أعد المحاولة.',
      429,
      'GEMINI_RATE_LIMITED',
    );
  }
  if (errStatus === 401 || errStatus === 403) {
    throw new StemTutorServiceError(
      'مفتاح Gemini على الخادم غير صالح أو يحتاج مراجعة في الإعدادات (Settings > Secrets).',
      503,
      'GEMINI_AUTH_ERROR',
    );
  }

  throw new StemTutorServiceError(
    'تعذّر الحصول على رد من المعلم الذكي حالياً. يرجى المحاولة مرة أخرى بعد لحظات.',
    502,
    'GEMINI_UPSTREAM_FAILED',
  );
}

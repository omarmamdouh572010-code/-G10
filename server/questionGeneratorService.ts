/**
 * ============================================================================
 * STEMate Unlimited AI Question Generator — Server-Side Service
 * Uses @google/genai Interactions API (gemini-helium) with strict JSON Schema
 * response_format, store: false, and Egyptian STEM Grade 10 guardrails.
 * ============================================================================
 */

import crypto from 'node:crypto';
import { getServerGeminiClient, GeminiConfigError } from './geminiClient.ts';
import {
  buildQuestionGeneratorSystemInstruction,
  buildQuestionGeneratorUserPrompt,
  getGeneratorSubjectById,
  parseAndValidateGeneratedQuestions,
  resolveGeneratorSubjectId,
  type GeneratedMcqQuestion,
  type QuestionBatchSize,
  type QuestionDifficulty,
  type QuestionGeneratorRequestPayload,
} from '../src/utils/questionGenerator.ts';

const QUESTION_GENERATOR_MODEL = 'gemini-helium';

// Deterministic short-lived cache for first-load batches (only used when previousQuestions is empty)
const AI_QUESTION_CACHE_TTL_MS = 30 * 60 * 1000;
const AI_QUESTION_CACHE_MAX_ENTRIES = 60;
const aiQuestionCache = new Map<string, { questions: GeneratedMcqQuestion[]; expiresAt: number }>();

function buildCacheKey(payload: QuestionGeneratorRequestPayload): string {
  return crypto
    .createHash('sha256')
    .update(`${payload.subjectId}|${payload.loCode}|${payload.difficulty}|${payload.batchSize}`)
    .digest('hex');
}

export function clearQuestionGeneratorCache(): void {
  aiQuestionCache.clear();
}

const QUESTION_BATCH_RESPONSE_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'Unique short ASCII identifier' },
      subject: { type: 'string' },
      lo_code: { type: 'string', description: 'Official Grade 10 STEM LO code, e.g., PH.1.02' },
      difficulty: { type: 'string', enum: ['Easy', 'Medium', 'Hard'] },
      question: { type: 'string', description: 'STEM-style question text in English with inline LaTeX $...$ if needed' },
      options: {
        type: 'array',
        items: { type: 'string' },
        minItems: 4,
        maxItems: 4,
      },
      correct_index: { type: 'integer', minimum: 0, maximum: 3 },
      explanation: { type: 'string', description: 'Step-by-step explanation of why the correct option is right' },
      distractor_analysis: {
        type: 'object',
        properties: {
          '0': { type: 'string' },
          '1': { type: 'string' },
          '2': { type: 'string' },
          '3': { type: 'string' },
        },
        description: 'Why each wrong option index is incorrect',
      },
    },
    required: [
      'id',
      'subject',
      'lo_code',
      'difficulty',
      'question',
      'options',
      'correct_index',
      'explanation',
      'distractor_analysis',
    ],
  },
};

export class QuestionGeneratorServiceError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 502, code = 'QUESTION_GENERATOR_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function normalizeQuestionGeneratorPayload(
  rawBody: Record<string, unknown>,
): QuestionGeneratorRequestPayload {
  const subjectId = resolveGeneratorSubjectId(
    typeof rawBody.subjectId === 'string' ? rawBody.subjectId : 'physics',
  );
  const subjectSpec = getGeneratorSubjectById(subjectId)!;

  const rawLo = typeof rawBody.loCode === 'string' ? rawBody.loCode.trim().toUpperCase() : 'ALL';
  const validLo = subjectSpec.los.some((l) => l.code.toUpperCase() === rawLo);
  const loCode = validLo ? rawLo : 'ALL';

  const rawDiff = typeof rawBody.difficulty === 'string' ? rawBody.difficulty.trim() : 'Medium';
  const difficulty: QuestionDifficulty =
    rawDiff === 'Easy' || rawDiff === 'Hard' ? rawDiff : 'Medium';

  const rawBatch = Number(rawBody.batchSize);
  const batchSize: QuestionBatchSize = rawBatch === 10 ? 10 : 5;

  const previousQuestions = Array.isArray(rawBody.previousQuestions)
    ? rawBody.previousQuestions
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim().slice(0, 220))
        .slice(-40)
    : [];

  return {
    subjectId,
    loCode,
    difficulty,
    batchSize,
    previousQuestions,
  };
}

export async function generateStemPracticeQuestions(
  payload: QuestionGeneratorRequestPayload,
): Promise<GeneratedMcqQuestion[]> {
  const canUseCache = payload.previousQuestions.length === 0;
  const cacheKey = canUseCache ? buildCacheKey(payload) : '';
  if (canUseCache) {
    const cached = aiQuestionCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.questions;
    }
    if (cached) {
      aiQuestionCache.delete(cacheKey);
    }
  }

  const ai = getServerGeminiClient();
  const systemInstruction = buildQuestionGeneratorSystemInstruction();
  const userPrompt = buildQuestionGeneratorUserPrompt(payload);

  let rawText = '';
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: QUESTION_GENERATOR_MODEL,
        input: userPrompt,
        system_instruction: systemInstruction,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: QUESTION_BATCH_RESPONSE_SCHEMA,
        },
      });

      rawText = typeof interaction.output_text === 'string' ? interaction.output_text : '';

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
        await new Promise((r) => setTimeout(r, 850));
      }
    }
  }

  if (!rawText.trim()) {
    const errStatus = (lastError as { status?: number })?.status;
    const errMsg = lastError instanceof Error ? lastError.message : '';
    console.error('Gemini Question Generator request failed:', errMsg);

    if (errStatus === 429) {
      throw new QuestionGeneratorServiceError(
        'AI Question Generator rate limit reached temporarily. Please wait a moment and try again.',
        429,
        'GEMINI_RATE_LIMITED',
      );
    }
    if (errStatus === 401 || errStatus === 403) {
      throw new QuestionGeneratorServiceError(
        'The server Gemini API key is invalid or unauthorized. Please verify it in Settings > Secrets.',
        503,
        'GEMINI_AUTH_ERROR',
      );
    }
    throw new QuestionGeneratorServiceError(
      'Unable to generate practice questions right now. Please try again in a moment.',
      502,
      'GEMINI_UPSTREAM_FAILED',
    );
  }

  const parsed = parseAndValidateGeneratedQuestions(rawText, payload);
  if (!parsed.ok) {
    throw new QuestionGeneratorServiceError(parsed.error, 422, 'MALFORMED_QUESTIONS_JSON');
  }

  if (canUseCache) {
    if (aiQuestionCache.size >= AI_QUESTION_CACHE_MAX_ENTRIES) {
      const oldestKey = aiQuestionCache.keys().next().value;
      if (oldestKey) aiQuestionCache.delete(oldestKey);
    }
    aiQuestionCache.set(cacheKey, {
      questions: parsed.questions,
      expiresAt: Date.now() + AI_QUESTION_CACHE_TTL_MS,
    });
  }

  return parsed.questions;
}

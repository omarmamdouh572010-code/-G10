import type {
  GeneratedMcqQuestion,
  QuestionGeneratorRequestPayload,
} from './questionGenerator';

export class QuestionGeneratorApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'QUESTION_GENERATOR_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function requestGeneratedQuestions(
  payload: QuestionGeneratorRequestPayload,
  bearerToken?: string,
): Promise<GeneratedMcqQuestion[]> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (bearerToken) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }

  const response = await fetch('/api/question-generator/generate', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(payload),
  });

  const data = (await response.json().catch(() => ({}))) as {
    questions?: GeneratedMcqQuestion[];
    error?: string;
    code?: string;
  };

  if (!response.ok) {
    throw new QuestionGeneratorApiError(
      data.error || 'Failed to generate practice questions. Please try again.',
      response.status,
      data.code || 'QUESTION_GENERATOR_ERROR',
    );
  }

  if (!Array.isArray(data.questions) || data.questions.length === 0) {
    throw new QuestionGeneratorApiError(
      'No valid questions were returned. Please try generating again.',
      422,
      'EMPTY_QUESTIONS_BATCH',
    );
  }

  return data.questions;
}

/**
 * ============================================================================
 * عميل Gemini الرسمي على الخادم فقط (@google/genai)
 * Server-Side Only Gemini SDK Client
 * ============================================================================
 */

import { GoogleGenAI } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;
let cachedKey = '';

export class GeminiConfigError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 503, code = 'GEMINI_NOT_CONFIGURED') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getServerGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new GeminiConfigError(
      'مفتاح Gemini غير مهيأ على الخادم (GEMINI_API_KEY). يرجى ضبطه من إعدادات البيئة لتشغيل المساعد الدراسي.',
      503,
      'GEMINI_API_KEY_MISSING',
    );
  }

  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

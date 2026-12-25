/**
 * ============================================================================
 * STEMate Bilingual Language Utility (English-first LTR + Arabic RTL toggle)
 * Persists user preference in localStorage and syncs seamlessly across iframes.
 * ============================================================================
 */

export type AppLanguage = 'en' | 'ar';
export type TextDirection = 'ltr' | 'rtl';

export const LANGUAGE_STORAGE_KEY = 'stemate_language_v1';
export const LANGUAGE_MESSAGE_TYPE = 'STEM_LANGUAGE_CHANGE';

export interface LanguageChangeMessage {
  type: typeof LANGUAGE_MESSAGE_TYPE;
  lang: AppLanguage;
}

export function normalizeLanguage(value: unknown): AppLanguage {
  return value === 'ar' ? 'ar' : 'en';
}

export function getNextLanguage(current: AppLanguage): AppLanguage {
  return current === 'en' ? 'ar' : 'en';
}

export function getDirectionForLanguage(lang: AppLanguage): TextDirection {
  return lang === 'ar' ? 'rtl' : 'ltr';
}

export function isLanguageChangeMessage(data: unknown): data is LanguageChangeMessage {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as { type?: unknown; lang?: unknown };
  return (
    candidate.type === LANGUAGE_MESSAGE_TYPE &&
    (candidate.lang === 'en' || candidate.lang === 'ar')
  );
}

/**
 * Helper to select localized copy with English as the primary default.
 */
export function pickCopy(lang: AppLanguage, en: string, ar: string): string {
  return lang === 'ar' ? ar : en;
}

/**
 * ============================================================================
 * Runtime Validation & Sanitization Guards (Synchronized with firebase-blueprint.json)
 * ============================================================================
 * Guarantees that every outgoing Firestore write and incoming UI read conforms
 * strictly to volumetric boundaries, valid types, non-negative XP/Elo/Streak,
 * and PII isolation (zero emails on public leaderboard documents).
 */

import {
  clampNonNegativeInt,
  getChessRankForElo,
  normalizeDifficulty,
  type QuizDifficultyLevel,
} from '../utils/chessRanking';

export const DB_LIMITS = {
  idMaxLength: 128,
  displayNameMin: 2,
  displayNameMax: 80,
  emailMax: 254,
  schoolMax: 120,
  photoUrlMax: 1000,
  subjectMax: 60,
  loCodeMax: 40,
  questionMax: 1200,
  optionMax: 400,
  explanationMax: 2400,
  distractorMax: 1000,
  maxCompletedLOs: 120,
  maxAttemptAnswers: 60,
  maxCachedQuestions: 12,
  maxXp: 10_000_000,
  maxElo: 100_000,
  maxStreak: 10_000,
} as const;

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function sanitizeDocId(raw: unknown, fallback = 'item'): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, DB_LIMITS.idMaxLength);
  return cleaned.length > 0 && SAFE_ID_RE.test(cleaned) ? cleaned : fallback;
}

export function sanitizeShortString(raw: unknown, maxLength: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLength);
}

export function sanitizePhotoUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > DB_LIMITS.photoUrlMax) return '';
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  return '';
}

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  school: string;
  grade: 'G10';
  language: 'en' | 'ar';
  xp: number;
  eloRating: number;
  rankTitle: string;
  streak: number;
  provider: 'google.com' | 'password';
}

export interface PublicLeaderboardRecord {
  uid: string;
  displayName: string;
  photoURL: string;
  school: string;
  eloRating: number;
  xp: number;
  rankTitle: string;
  streak: number;
  examsCount: number;
  averageScore: number;
  updatedAtMs?: number;
}

export interface SubjectProgressRecord {
  ownerId: string;
  subjectId: string;
  completedLOs: string[];
  totalSolved: number;
  correctSolved: number;
  accuracyRate: number;
  masteryPercent: number;
  updatedAtMs?: number;
}

export interface QuizAttemptAnswerItem {
  questionId: string;
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
}

export interface QuizAttemptRecord {
  id: string;
  ownerId: string;
  subject: string;
  lo_code: string;
  difficulty: QuizDifficultyLevel;
  score: number;
  totalQuestions: number;
  accuracyPercent: number;
  xpEarned: number;
  eloEarned: number;
  answers: QuizAttemptAnswerItem[];
  createdAtMs?: number;
}

export interface BookmarkedQuestionRecord {
  id: string;
  ownerId: string;
  subject: string;
  lo_code: string;
  difficulty: QuizDifficultyLevel;
  question: string;
  options: [string, string, string, string];
  correct_index: number;
  explanation: string;
  distractor_analysis: Record<string, string>;
  createdAtMs?: number;
}

/**
 * Sanitize private user profile payload (`users/{userId}`).
 */
export function sanitizeUserProfile(
  uid: string,
  raw: Partial<UserProfileRecord> | Record<string, unknown> | null | undefined,
): UserProfileRecord {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const safeUid = sanitizeDocId(uid, 'user');
  const rawName = sanitizeShortString(obj.displayName, DB_LIMITS.displayNameMax, 'STEM Student');
  const displayName = rawName.length >= DB_LIMITS.displayNameMin ? rawName : 'STEM Student';
  const email = sanitizeShortString(obj.email, DB_LIMITS.emailMax, 'student@stem.edu.eg');
  const xp = clampNonNegativeInt(obj.xp, DB_LIMITS.maxXp);
  const eloRating = clampNonNegativeInt(obj.eloRating, DB_LIMITS.maxElo);
  const streak = clampNonNegativeInt(obj.streak, DB_LIMITS.maxStreak);
  const rankTitle = getChessRankForElo(eloRating).titleEn;
  const language = obj.language === 'ar' ? 'ar' : 'en';
  const provider = obj.provider === 'password' ? 'password' : 'google.com';

  return {
    uid: safeUid,
    displayName,
    email,
    photoURL: sanitizePhotoUrl(obj.photoURL),
    school: sanitizeShortString(obj.school, DB_LIMITS.schoolMax, ''),
    grade: 'G10',
    language,
    xp,
    eloRating,
    rankTitle,
    streak,
    provider,
  };
}

/**
 * Build a strictly privacy-safe public leaderboard mirror (`leaderboard/{userId}`).
 * NEVER includes email or other private PII fields.
 */
export function sanitizePublicLeaderboardEntry(
  uid: string,
  raw: Partial<PublicLeaderboardRecord> | Record<string, unknown> | null | undefined,
): PublicLeaderboardRecord {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const safeUid = sanitizeDocId(uid, 'user');
  const rawName = sanitizeShortString(obj.displayName, DB_LIMITS.displayNameMax, 'STEM Student');
  const displayName = rawName.length >= DB_LIMITS.displayNameMin ? rawName : 'STEM Student';
  const xp = clampNonNegativeInt(obj.xp, DB_LIMITS.maxXp);
  const eloRating = clampNonNegativeInt(obj.eloRating, DB_LIMITS.maxElo);
  const streak = clampNonNegativeInt(obj.streak, DB_LIMITS.maxStreak);
  const examsCount = clampNonNegativeInt(obj.examsCount, 100_000);
  const rawAvg = Number(obj.averageScore);
  const averageScore = Number.isFinite(rawAvg)
    ? Math.max(0, Math.min(100, Math.round(rawAvg * 10) / 10))
    : 0;
  const rankTitle = getChessRankForElo(eloRating).titleEn;

  return {
    uid: safeUid,
    displayName,
    photoURL: sanitizePhotoUrl(obj.photoURL),
    school: sanitizeShortString(obj.school, DB_LIMITS.schoolMax, ''),
    eloRating,
    xp,
    rankTitle,
    streak,
    examsCount,
    averageScore,
  };
}

/**
 * Sanitize per-subject mastery record (`progress/{userId}/subjects/{subjectId}`).
 */
export function sanitizeSubjectProgress(
  uid: string,
  subjectId: string,
  raw: Partial<SubjectProgressRecord> | Record<string, unknown> | null | undefined,
): SubjectProgressRecord {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const safeUid = sanitizeDocId(uid, 'user');
  const safeSubjectId = sanitizeDocId(subjectId, 'general');
  const completedLOs = Array.isArray(obj.completedLOs)
    ? Array.from(
        new Set(
          obj.completedLOs
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            .map((v) => v.trim().slice(0, DB_LIMITS.loCodeMax)),
        ),
      ).slice(0, DB_LIMITS.maxCompletedLOs)
    : [];

  const totalSolved = clampNonNegativeInt(obj.totalSolved, 500_000);
  const correctSolved = Math.min(totalSolved, clampNonNegativeInt(obj.correctSolved, 500_000));
  const accuracyRate =
    totalSolved > 0 ? Math.round((correctSolved / totalSolved) * 1000) / 10 : 0;
  const rawMastery = Number(obj.masteryPercent);
  const masteryPercent = Number.isFinite(rawMastery)
    ? Math.max(0, Math.min(100, Math.round(rawMastery)))
    : Math.min(100, Math.round(accuracyRate * 0.7 + Math.min(completedLOs.length, 6) * 5));

  return {
    ownerId: safeUid,
    subjectId: safeSubjectId,
    completedLOs,
    totalSolved,
    correctSolved,
    accuracyRate,
    masteryPercent,
  };
}

/**
 * Sanitize quiz attempt history document (`quiz_history/{userId}/attempts/{attemptId}`).
 */
export function sanitizeQuizAttempt(
  uid: string,
  attemptId: string,
  raw: Partial<QuizAttemptRecord> | Record<string, unknown> | null | undefined,
): QuizAttemptRecord {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const safeUid = sanitizeDocId(uid, 'user');
  const safeId = sanitizeDocId(attemptId, `att_${Date.now()}`);
  const totalQuestions = Math.max(1, Math.min(200, clampNonNegativeInt(obj.totalQuestions, 200) || 1));
  const score = Math.min(totalQuestions, clampNonNegativeInt(obj.score, totalQuestions));
  const accuracyPercent = Math.round((score / totalQuestions) * 1000) / 10;

  const rawAnswers = Array.isArray(obj.answers) ? obj.answers : [];
  const answers: QuizAttemptAnswerItem[] = rawAnswers
    .slice(0, DB_LIMITS.maxAttemptAnswers)
    .map((item, idx) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const selectedIndex = Math.max(0, Math.min(3, clampNonNegativeInt(rec.selectedIndex, 3)));
      const correctIndex = Math.max(0, Math.min(3, clampNonNegativeInt(rec.correctIndex, 3)));
      return {
        questionId: sanitizeShortString(rec.questionId, 64, `q_${idx + 1}`),
        selectedIndex,
        correctIndex,
        isCorrect: Boolean(rec.isCorrect ?? selectedIndex === correctIndex),
      };
    });

  return {
    id: safeId,
    ownerId: safeUid,
    subject: sanitizeShortString(obj.subject, DB_LIMITS.subjectMax, 'Physics'),
    lo_code: sanitizeShortString(obj.lo_code, DB_LIMITS.loCodeMax, 'ALL'),
    difficulty: normalizeDifficulty(obj.difficulty),
    score,
    totalQuestions,
    accuracyPercent,
    xpEarned: clampNonNegativeInt(obj.xpEarned, 10_000),
    eloEarned: clampNonNegativeInt(obj.eloEarned, 10_000),
    answers,
  };
}

/**
 * Sanitize a bookmarked question (`bookmarks/{userId}/questions/{questionId}`).
 */
export function sanitizeBookmarkedQuestion(
  uid: string,
  questionId: string,
  raw: Partial<BookmarkedQuestionRecord> | Record<string, unknown> | null | undefined,
): BookmarkedQuestionRecord {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const safeUid = sanitizeDocId(uid, 'user');
  const safeId = sanitizeDocId(questionId, `bm_${Date.now()}`);
  const rawOpts = Array.isArray(obj.options) ? obj.options : [];
  const options: [string, string, string, string] = [
    sanitizeShortString(rawOpts[0], DB_LIMITS.optionMax, 'Option A'),
    sanitizeShortString(rawOpts[1], DB_LIMITS.optionMax, 'Option B'),
    sanitizeShortString(rawOpts[2], DB_LIMITS.optionMax, 'Option C'),
    sanitizeShortString(rawOpts[3], DB_LIMITS.optionMax, 'Option D'),
  ];
  const correct_index = Math.max(0, Math.min(3, clampNonNegativeInt(obj.correct_index, 3)));

  const distractor_analysis: Record<string, string> = {};
  if (obj.distractor_analysis && typeof obj.distractor_analysis === 'object') {
    for (const [k, v] of Object.entries(obj.distractor_analysis as Record<string, unknown>)) {
      if (['0', '1', '2', '3'].includes(k) && Number(k) !== correct_index) {
        const cleanVal = sanitizeShortString(v, DB_LIMITS.distractorMax, '');
        if (cleanVal) distractor_analysis[k] = cleanVal;
      }
    }
  }

  return {
    id: safeId,
    ownerId: safeUid,
    subject: sanitizeShortString(obj.subject, DB_LIMITS.subjectMax, 'Physics'),
    lo_code: sanitizeShortString(obj.lo_code, DB_LIMITS.loCodeMax, 'PH.1.01'),
    difficulty: normalizeDifficulty(obj.difficulty),
    question: sanitizeShortString(obj.question, DB_LIMITS.questionMax, 'STEM Practice Question'),
    options,
    correct_index,
    explanation: sanitizeShortString(
      obj.explanation,
      DB_LIMITS.explanationMax,
      'Review the official STEM Grade 10 Learning Outcome.',
    ),
    distractor_analysis,
  };
}

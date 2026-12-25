/**
 * ============================================================================
 * STEMate Cloud Firestore Service Layer (Atomic, Validated, Offline-Resilient)
 * ============================================================================
 * Collections:
 * - users/{userId}                              (Private profile + PII + stats)
 * - leaderboard/{userId}                        (Public PII-free ranking mirror)
 * - progress/{userId}/subjects/{subjectId}      (Per-subject mastery & completed LOs)
 * - quiz_history/{userId}/attempts/{attemptId}  (Completed quizzes & answers)
 * - bookmarks/{userId}/questions/{questionId}   (Saved hard questions + analysis)
 */

import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isTransientFirestoreError,
  OperationType,
} from '../firebase';
import {
  calculateQuizCompletionReward,
  clampNonNegativeInt,
  detectRankPromotion,
  getChessRankForElo,
  type QuizDifficultyLevel,
  type RankPromotionEvent,
} from '../utils/chessRanking';
import {
  sanitizeBookmarkedQuestion,
  sanitizeDocId,
  sanitizePublicLeaderboardEntry,
  sanitizeQuizAttempt,
  sanitizeSubjectProgress,
  sanitizeUserProfile,
  type BookmarkedQuestionRecord,
  type PublicLeaderboardRecord,
  type QuizAttemptAnswerItem,
  type QuizAttemptRecord,
  type SubjectProgressRecord,
  type UserProfileRecord,
} from './dbValidation';

export type LeaderboardSortField = 'eloRating' | 'xp' | 'streak';

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

/**
 * Exponential-backoff retry wrapper for transient Firestore network drops.
 * Never retries permission-denied or invalid-argument errors.
 */
async function withRetry<T>(operation: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  let lastError: unknown;
  while (attempt <= maxRetries) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isTransientFirestoreError(error) || attempt === maxRetries) {
        throw error;
      }
      const delayMs = 250 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    }
  }
  throw lastError;
}

export interface GamificationStatsSnapshot {
  xp: number;
  eloRating: number;
  rankTitle: string;
  streak: number;
  examsCount: number;
  averageScore: number;
}

const CANONICAL_USER_KEYS = new Set([
  'uid',
  'displayName',
  'email',
  'photoURL',
  'school',
  'grade',
  'language',
  'xp',
  'eloRating',
  'rankTitle',
  'streak',
  'provider',
  'createdAt',
  'updatedAt',
  'lastActiveAt',
]);

const CANONICAL_LEADERBOARD_KEYS = new Set([
  'uid',
  'displayName',
  'photoURL',
  'school',
  'eloRating',
  'xp',
  'rankTitle',
  'streak',
  'examsCount',
  'averageScore',
  'updatedAt',
]);

function isCanonicalUserDoc(data: Record<string, unknown> | null, uid: string): boolean {
  if (!data) return false;
  if (data.uid !== uid) return false;
  if (typeof data.displayName !== 'string' || data.displayName.length < 2 || data.displayName.length > 80) return false;
  if (typeof data.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return false;
  if (data.provider !== 'google.com' && data.provider !== 'password') return false;
  if (!(data.createdAt instanceof Timestamp) || !(data.updatedAt instanceof Timestamp)) return false;
  return Object.keys(data).every((k) => CANONICAL_USER_KEYS.has(k));
}

function isCanonicalLeaderboardDoc(data: Record<string, unknown> | null, uid: string): boolean {
  if (!data) return false;
  if (data.uid !== uid) return false;
  if (typeof data.displayName !== 'string' || data.displayName.length < 2 || data.displayName.length > 80) return false;
  if (typeof data.eloRating !== 'number' || !Number.isInteger(data.eloRating) || data.eloRating < 0) return false;
  if (typeof data.xp !== 'number' || !Number.isInteger(data.xp) || data.xp < 0) return false;
  if (typeof data.streak !== 'number' || !Number.isInteger(data.streak) || data.streak < 0) return false;
  if (typeof data.rankTitle !== 'string' || data.rankTitle.length < 4) return false;
  if (!(data.updatedAt instanceof Timestamp)) return false;
  return Object.keys(data).every((k) => CANONICAL_LEADERBOARD_KEYS.has(k));
}

/**
 * Atomically bootstrap or synchronize `users/{uid}` and its public mirror `leaderboard/{uid}`.
 * Guarantees `email` is strictly confined to `users/{uid}` and NEVER written to `leaderboard/{uid}`.
 * Automatically migrates any legacy user or leaderboard document cleanly into the hardened schema.
 */
export async function syncUserAndLeaderboardProfile(
  uid: string,
  profileInput: {
    displayName: string;
    email: string;
    photoURL?: string | null;
    school?: string;
    language?: 'en' | 'ar';
    provider?: 'google.com' | 'password';
    streak?: number;
  },
): Promise<UserProfileRecord | null> {
  const safeUid = sanitizeDocId(uid);
  const userPath = `users/${safeUid}`;
  const userRef = doc(db, 'users', safeUid);
  const lbRef = doc(db, 'leaderboard', safeUid);

  try {
    return await withRetry(() =>
      runTransaction(db, async (tx) => {
        const [userSnap, lbSnap] = await Promise.all([tx.get(userRef), tx.get(lbRef)]);
        const existingUser = userSnap.exists() ? (userSnap.data() as Record<string, unknown>) : null;
        const existingLb = lbSnap.exists() ? (lbSnap.data() as Record<string, unknown>) : null;

        const xp = clampNonNegativeInt(existingUser?.xp ?? existingLb?.xp ?? 0);
        const eloRating = clampNonNegativeInt(existingUser?.eloRating ?? existingLb?.eloRating ?? 0);
        const streak = Math.max(
          clampNonNegativeInt(existingUser?.streak ?? existingLb?.streak ?? 0),
          clampNonNegativeInt(profileInput.streak ?? 0),
        );
        const examsCount = clampNonNegativeInt(existingLb?.examsCount ?? 0);
        const averageScore =
          typeof existingLb?.averageScore === 'number' && Number.isFinite(existingLb.averageScore)
            ? existingLb.averageScore
            : 0;

        const canonicalExistingUser = isCanonicalUserDoc(existingUser, safeUid);
        const existingCreatedAt =
          existingUser?.createdAt instanceof Timestamp ? existingUser.createdAt : null;

        const cleanUser = sanitizeUserProfile(safeUid, {
          uid: safeUid,
          displayName: profileInput.displayName || String(existingUser?.displayName ?? 'STEM Student'),
          email: canonicalExistingUser
            ? String(existingUser?.email ?? profileInput.email)
            : profileInput.email || String(existingUser?.email ?? ''),
          photoURL: profileInput.photoURL ?? String(existingUser?.photoURL ?? ''),
          school:
            profileInput.school !== undefined
              ? profileInput.school
              : String(existingUser?.school ?? ''),
          grade: 'G10',
          language: profileInput.language ?? (existingUser?.language === 'ar' ? 'ar' : 'en'),
          xp,
          eloRating,
          rankTitle: getChessRankForElo(eloRating).titleEn,
          streak,
          provider:
            existingUser?.provider === 'password'
              ? 'password'
              : profileInput.provider ?? 'google.com',
        });

        const cleanLb = sanitizePublicLeaderboardEntry(safeUid, {
          uid: safeUid,
          displayName: cleanUser.displayName,
          photoURL: cleanUser.photoURL,
          school: cleanUser.school,
          eloRating: cleanUser.eloRating,
          xp: cleanUser.xp,
          rankTitle: cleanUser.rankTitle,
          streak: cleanUser.streak,
          examsCount,
          averageScore,
        });

        if (!userSnap.exists() || !canonicalExistingUser) {
          tx.set(userRef, {
            ...cleanUser,
            createdAt: existingCreatedAt ?? serverTimestamp(),
            updatedAt: serverTimestamp(),
            lastActiveAt: serverTimestamp(),
          });
        } else {
          tx.update(userRef, {
            displayName: cleanUser.displayName,
            photoURL: cleanUser.photoURL,
            school: cleanUser.school,
            grade: cleanUser.grade,
            language: cleanUser.language,
            xp: cleanUser.xp,
            eloRating: cleanUser.eloRating,
            rankTitle: cleanUser.rankTitle,
            streak: cleanUser.streak,
            updatedAt: serverTimestamp(),
            lastActiveAt: serverTimestamp(),
          });
        }

        if (!lbSnap.exists() || !isCanonicalLeaderboardDoc(existingLb, safeUid)) {
          tx.set(lbRef, {
            ...cleanLb,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(lbRef, {
            displayName: cleanLb.displayName,
            photoURL: cleanLb.photoURL,
            school: cleanLb.school,
            eloRating: cleanLb.eloRating,
            xp: cleanLb.xp,
            rankTitle: cleanLb.rankTitle,
            streak: cleanLb.streak,
            examsCount: cleanLb.examsCount,
            averageScore: cleanLb.averageScore,
            updatedAt: serverTimestamp(),
          });
        }

        return cleanUser;
      }),
    );
  } catch (error) {
    if (isTransientFirestoreError(error)) {
      return null;
    }
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

/**
 * Atomically award XP, Elo, and Streak across `users/{uid}` and `leaderboard/{uid}`
 * inside a single Firestore transaction to prevent race conditions or double-counting.
 */
export async function awardGamificationAtomic(
  uid: string,
  input: {
    xpDelta: number;
    eloDelta: number;
    streak?: number;
    displayName?: string;
    school?: string;
    photoURL?: string;
  },
): Promise<{
  stats: GamificationStatsSnapshot;
  promotion: RankPromotionEvent;
} | null> {
  const safeUid = sanitizeDocId(uid);
  const safeXpDelta = clampNonNegativeInt(input.xpDelta, 50_000);
  const safeEloDelta = clampNonNegativeInt(input.eloDelta, 5_000);
  const userRef = doc(db, 'users', safeUid);
  const lbRef = doc(db, 'leaderboard', safeUid);

  try {
    return await withRetry(() =>
      runTransaction(db, async (tx) => {
        const [userSnap, lbSnap] = await Promise.all([tx.get(userRef), tx.get(lbRef)]);
        if (!userSnap.exists()) {
          return null;
        }
        const uData = userSnap.data() as Record<string, unknown>;
        const lbData = lbSnap.exists() ? (lbSnap.data() as Record<string, unknown>) : {};

        const prevXp = clampNonNegativeInt(uData.xp ?? lbData.xp ?? 0);
        const prevElo = clampNonNegativeInt(uData.eloRating ?? lbData.eloRating ?? 0);
        const prevStreak = clampNonNegativeInt(uData.streak ?? lbData.streak ?? 0);

        const nextXp = prevXp + safeXpDelta;
        const nextElo = prevElo + safeEloDelta;
        const nextStreak = Math.max(prevStreak, clampNonNegativeInt(input.streak ?? prevStreak));
        const nextRank = getChessRankForElo(nextElo).titleEn;
        const promotion = detectRankPromotion(prevElo, nextElo);

        const examsCount = clampNonNegativeInt(lbData.examsCount ?? 0);
        const averageScore =
          typeof lbData.averageScore === 'number' && Number.isFinite(lbData.averageScore)
            ? lbData.averageScore
            : 0;

        tx.update(userRef, {
          xp: nextXp,
          eloRating: nextElo,
          rankTitle: nextRank,
          streak: nextStreak,
          updatedAt: serverTimestamp(),
          lastActiveAt: serverTimestamp(),
        });

        const cleanLb = sanitizePublicLeaderboardEntry(safeUid, {
          uid: safeUid,
          displayName: input.displayName || String(uData.displayName ?? 'STEM Student'),
          photoURL: input.photoURL ?? String(uData.photoURL ?? ''),
          school: input.school ?? String(uData.school ?? ''),
          eloRating: nextElo,
          xp: nextXp,
          rankTitle: nextRank,
          streak: nextStreak,
          examsCount,
          averageScore,
        });

        if (!lbSnap.exists() || !isCanonicalLeaderboardDoc(lbData, safeUid)) {
          tx.set(lbRef, {
            ...cleanLb,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(lbRef, {
            displayName: cleanLb.displayName,
            photoURL: cleanLb.photoURL,
            school: cleanLb.school,
            eloRating: cleanLb.eloRating,
            xp: cleanLb.xp,
            rankTitle: cleanLb.rankTitle,
            streak: cleanLb.streak,
            examsCount: cleanLb.examsCount,
            averageScore: cleanLb.averageScore,
            updatedAt: serverTimestamp(),
          });
        }

        return {
          stats: {
            xp: nextXp,
            eloRating: nextElo,
            rankTitle: nextRank,
            streak: nextStreak,
            examsCount,
            averageScore,
          },
          promotion,
        };
      }),
    );
  } catch (error) {
    if (isTransientFirestoreError(error)) {
      return null;
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${safeUid}`);
  }
}

/**
 * Atomically record a completed quiz attempt across:
 * 1. `quiz_history/{uid}/attempts/{attemptId}`
 * 2. `progress/{uid}/subjects/{subjectId}`
 * 3. `users/{uid}` (XP, Elo +25 bonus on >=80%, rankTitle, lastActiveAt)
 * 4. `leaderboard/{uid}` (public PII-free mirror)
 */
export async function recordQuizCompletionAtomic(
  uid: string,
  payload: {
    attemptId?: string;
    subjectId: string;
    subjectLabel: string;
    loCode: string;
    difficulty: QuizDifficultyLevel;
    correctCount: number;
    totalQuestions: number;
    answers: QuizAttemptAnswerItem[];
    includePerQuestionXp?: boolean;
    streak?: number;
  },
): Promise<{
  attempt: QuizAttemptRecord;
  stats: GamificationStatsSnapshot;
  promotion: RankPromotionEvent;
} | null> {
  const safeUid = sanitizeDocId(uid);
  const safeSubjectId = sanitizeDocId(payload.subjectId, 'general');
  const attemptId = sanitizeDocId(
    payload.attemptId ?? `quiz_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  );

  const reward = calculateQuizCompletionReward({
    correctCount: payload.correctCount,
    totalQuestions: payload.totalQuestions,
    difficulty: payload.difficulty,
    includePerQuestionXp: payload.includePerQuestionXp,
  });

  const cleanAttempt = sanitizeQuizAttempt(safeUid, attemptId, {
    id: attemptId,
    ownerId: safeUid,
    subject: payload.subjectLabel,
    lo_code: payload.loCode,
    difficulty: payload.difficulty,
    score: payload.correctCount,
    totalQuestions: payload.totalQuestions,
    accuracyPercent: reward.accuracyPercent,
    xpEarned: reward.xpDelta,
    eloEarned: reward.eloDelta,
    answers: payload.answers,
  });

  const userRef = doc(db, 'users', safeUid);
  const lbRef = doc(db, 'leaderboard', safeUid);
  const progressRef = doc(db, 'progress', safeUid, 'subjects', safeSubjectId);
  const attemptRef = doc(db, 'quiz_history', safeUid, 'attempts', attemptId);

  try {
    return await withRetry(() =>
      runTransaction(db, async (tx) => {
        const [userSnap, lbSnap, progSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(lbRef),
          tx.get(progressRef),
        ]);
        if (!userSnap.exists()) {
          return null;
        }
        const uData = userSnap.data() as Record<string, unknown>;
        const lbData = lbSnap.exists() ? (lbSnap.data() as Record<string, unknown>) : {};
        const prevProg = progSnap.exists() ? (progSnap.data() as Record<string, unknown>) : {};

        const prevXp = clampNonNegativeInt(uData.xp ?? lbData.xp ?? 0);
        const prevElo = clampNonNegativeInt(uData.eloRating ?? lbData.eloRating ?? 0);
        const prevStreak = clampNonNegativeInt(uData.streak ?? lbData.streak ?? 0);
        const prevExams = clampNonNegativeInt(lbData.examsCount ?? 0);
        const prevAvg =
          typeof lbData.averageScore === 'number' && Number.isFinite(lbData.averageScore)
            ? lbData.averageScore
            : 0;

        const nextExams = prevExams + 1;
        const nextAvg =
          Math.round(((prevAvg * prevExams + reward.accuracyPercent) / nextExams) * 10) / 10;
        const nextXp = prevXp + reward.xpDelta;
        const nextElo = prevElo + reward.eloDelta;
        const nextStreak = Math.max(prevStreak, clampNonNegativeInt(payload.streak ?? prevStreak));
        const nextRank = getChessRankForElo(nextElo).titleEn;
        const promotion = detectRankPromotion(prevElo, nextElo);

        // Merge subject progress cleanly
        const prevLOs = Array.isArray(prevProg.completedLOs)
          ? (prevProg.completedLOs as string[])
          : [];
        const nextLOs =
          payload.loCode && payload.loCode !== 'ALL' && reward.accuracyPercent >= 60
            ? [...prevLOs, payload.loCode]
            : prevLOs;
        const nextTotalSolved =
          clampNonNegativeInt(prevProg.totalSolved ?? 0) + cleanAttempt.totalQuestions;
        const nextCorrectSolved =
          clampNonNegativeInt(prevProg.correctSolved ?? 0) + cleanAttempt.score;

        const cleanProgress = sanitizeSubjectProgress(safeUid, safeSubjectId, {
          ownerId: safeUid,
          subjectId: safeSubjectId,
          completedLOs: nextLOs,
          totalSolved: nextTotalSolved,
          correctSolved: nextCorrectSolved,
        });

        // Write attempt log (immutable)
        tx.set(attemptRef, {
          ...cleanAttempt,
          createdAt: serverTimestamp(),
        });

        // Upsert subject mastery progress
        if (!progSnap.exists()) {
          tx.set(progressRef, {
            ...cleanProgress,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(progressRef, {
            completedLOs: cleanProgress.completedLOs,
            totalSolved: cleanProgress.totalSolved,
            correctSolved: cleanProgress.correctSolved,
            accuracyRate: cleanProgress.accuracyRate,
            masteryPercent: cleanProgress.masteryPercent,
            updatedAt: serverTimestamp(),
          });
        }

        // Update private profile stats
        tx.update(userRef, {
          xp: nextXp,
          eloRating: nextElo,
          rankTitle: nextRank,
          streak: nextStreak,
          updatedAt: serverTimestamp(),
          lastActiveAt: serverTimestamp(),
        });

        // Mirror public PII-free leaderboard stats
        const cleanLb = sanitizePublicLeaderboardEntry(safeUid, {
          uid: safeUid,
          displayName: String(uData.displayName ?? 'STEM Student'),
          photoURL: String(uData.photoURL ?? ''),
          school: String(uData.school ?? ''),
          eloRating: nextElo,
          xp: nextXp,
          rankTitle: nextRank,
          streak: nextStreak,
          examsCount: nextExams,
          averageScore: nextAvg,
        });

        if (!lbSnap.exists() || !isCanonicalLeaderboardDoc(lbData, safeUid)) {
          tx.set(lbRef, {
            ...cleanLb,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(lbRef, {
            displayName: cleanLb.displayName,
            photoURL: cleanLb.photoURL,
            school: cleanLb.school,
            eloRating: cleanLb.eloRating,
            xp: cleanLb.xp,
            rankTitle: cleanLb.rankTitle,
            streak: cleanLb.streak,
            examsCount: cleanLb.examsCount,
            averageScore: cleanLb.averageScore,
            updatedAt: serverTimestamp(),
          });
        }

        return {
          attempt: { ...cleanAttempt, createdAtMs: Date.now() },
          stats: {
            xp: nextXp,
            eloRating: nextElo,
            rankTitle: nextRank,
            streak: nextStreak,
            examsCount: nextExams,
            averageScore: nextAvg,
          },
          promotion,
        };
      }),
    );
  } catch (error) {
    if (isTransientFirestoreError(error)) {
      return null;
    }
    handleFirestoreError(error, OperationType.WRITE, `quiz_history/${safeUid}/attempts/${attemptId}`);
  }
}

/**
 * Fetch top 50 public Chess × STEM leaderboard entries sorted by Elo, XP, or Streak.
 * Uses deterministic secondary `documentId()` ordering for Enterprise Firestore.
 */
export async function fetchPublicLeaderboard(
  sortBy: LeaderboardSortField = 'eloRating',
  maxEntries = 50,
): Promise<PublicLeaderboardRecord[]> {
  const path = 'leaderboard';
  const boundedLimit = Math.max(1, Math.min(50, Math.floor(maxEntries)));
  try {
    return await withRetry(async () => {
      const q = query(
        collection(db, path),
        orderBy(sortBy, 'desc'),
        orderBy(documentId(), 'asc'),
        limit(boundedLimit),
      );
      const snap = await getDocs(q);
      return snap.docs.map((docSnap) => {
        const data = docSnap.data() as Record<string, unknown>;
        return {
          ...sanitizePublicLeaderboardEntry(docSnap.id, data),
          updatedAtMs: timestampToMs(data.updatedAt),
        };
      });
    });
  } catch (error) {
    if (isTransientFirestoreError(error)) {
      return [];
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Fetch a student's own public leaderboard doc (for Pinned "My Rank" bar even outside Top 50).
 */
export async function fetchMyPublicLeaderboardEntry(
  uid: string,
): Promise<PublicLeaderboardRecord | null> {
  const safeUid = sanitizeDocId(uid);
  const path = `leaderboard/${safeUid}`;
  try {
    const snap = await withRetry(() => getDoc(doc(db, 'leaderboard', safeUid)));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      ...sanitizePublicLeaderboardEntry(snap.id, data),
      updatedAtMs: timestampToMs(data.updatedAt),
    };
  } catch (error) {
    if (isTransientFirestoreError(error)) return null;
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Fetch per-subject mastery progress records for the authenticated user.
 */
export async function fetchSubjectProgressList(uid: string): Promise<SubjectProgressRecord[]> {
  const safeUid = sanitizeDocId(uid);
  const path = `progress/${safeUid}/subjects`;
  try {
    const q = query(
      collection(db, 'progress', safeUid, 'subjects'),
      where('ownerId', '==', safeUid),
      limit(30),
    );
    const snap = await withRetry(() => getDocs(q));
    return snap.docs.map((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      return {
        ...sanitizeSubjectProgress(safeUid, docSnap.id, data),
        updatedAtMs: timestampToMs(data.updatedAt),
      };
    });
  } catch (error) {
    if (isTransientFirestoreError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Fetch recent quiz history attempts for analytics & review.
 */
export async function fetchRecentQuizHistory(
  uid: string,
  maxItems = 25,
): Promise<QuizAttemptRecord[]> {
  const safeUid = sanitizeDocId(uid);
  const path = `quiz_history/${safeUid}/attempts`;
  try {
    const q = query(
      collection(db, 'quiz_history', safeUid, 'attempts'),
      where('ownerId', '==', safeUid),
      orderBy('createdAt', 'desc'),
      limit(Math.max(1, Math.min(50, maxItems))),
    );
    const snap = await withRetry(() => getDocs(q));
    return snap.docs.map((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      return {
        ...sanitizeQuizAttempt(safeUid, docSnap.id, data),
        createdAtMs: timestampToMs(data.createdAt),
      };
    });
  } catch (error) {
    if (isTransientFirestoreError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Bookmark a difficult question with full explanation & distractor analysis.
 */
export async function saveQuestionBookmark(
  uid: string,
  question: Omit<BookmarkedQuestionRecord, 'ownerId' | 'createdAtMs'>,
): Promise<BookmarkedQuestionRecord | null> {
  const safeUid = sanitizeDocId(uid);
  const safeId = sanitizeDocId(question.id);
  const path = `bookmarks/${safeUid}/questions/${safeId}`;
  const clean = sanitizeBookmarkedQuestion(safeUid, safeId, {
    ...question,
    id: safeId,
    ownerId: safeUid,
  });

  try {
    await withRetry(() =>
      setDoc(doc(db, 'bookmarks', safeUid, 'questions', safeId), {
        ...clean,
        createdAt: serverTimestamp(),
      }),
    );
    return { ...clean, createdAtMs: Date.now() };
  } catch (error) {
    if (isTransientFirestoreError(error)) return { ...clean, createdAtMs: Date.now() };
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Remove a bookmarked question.
 */
export async function removeQuestionBookmark(uid: string, questionId: string): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeId = sanitizeDocId(questionId);
  const path = `bookmarks/${safeUid}/questions/${safeId}`;
  try {
    await withRetry(() => deleteDoc(doc(db, 'bookmarks', safeUid, 'questions', safeId)));
  } catch (error) {
    if (isTransientFirestoreError(error)) return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * List up to 50 saved bookmarked questions for review.
 */
export async function listQuestionBookmarks(uid: string): Promise<BookmarkedQuestionRecord[]> {
  const safeUid = sanitizeDocId(uid);
  const path = `bookmarks/${safeUid}/questions`;
  try {
    const q = query(
      collection(db, 'bookmarks', safeUid, 'questions'),
      where('ownerId', '==', safeUid),
      limit(50),
    );
    const snap = await withRetry(() => getDocs(q));
    return snap.docs
      .map((docSnap) => {
        const data = docSnap.data() as Record<string, unknown>;
        return {
          ...sanitizeBookmarkedQuestion(safeUid, docSnap.id, data),
          createdAtMs: timestampToMs(data.createdAt),
        };
      })
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  } catch (error) {
    if (isTransientFirestoreError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Atomically reset XP, Elo, and Chess Rank to 0 / Lab Pawn across both
 * `users/{uid}` and `leaderboard/{uid}` using a single Firestore writeBatch.
 */
export async function resetUserGamificationAtomic(uid: string): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const userRef = doc(db, 'users', safeUid);
  const lbRef = doc(db, 'leaderboard', safeUid);
  try {
    await withRetry(async () => {
      const [userSnap, lbSnap] = await Promise.all([getDoc(userRef), getDoc(lbRef)]);
      const batch = writeBatch(db);
      let hasWrites = false;

      if (userSnap.exists()) {
        batch.update(userRef, {
          xp: 0,
          eloRating: 0,
          rankTitle: getChessRankForElo(0).titleEn,
          updatedAt: serverTimestamp(),
          lastActiveAt: serverTimestamp(),
        });
        hasWrites = true;
      }

      if (lbSnap.exists()) {
        batch.update(lbRef, {
          xp: 0,
          eloRating: 0,
          rankTitle: getChessRankForElo(0).titleEn,
          examsCount: 0,
          averageScore: 0,
          updatedAt: serverTimestamp(),
        });
        hasWrites = true;
      }

      if (hasWrites) {
        await batch.commit();
      }
    });
  } catch (error) {
    if (isTransientFirestoreError(error)) return;
    handleFirestoreError(error, OperationType.WRITE, `users/${safeUid}`);
  }
}

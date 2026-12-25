/**
 * ============================================================================
 * Chess × STEM Ranking, Titles & Elo Progression Engine
 * ============================================================================
 * Pure, deterministic gamification logic shared across Client, Firestore, and
 * Backend APIs. Covers all 7 official Chess × STEM tiers, XP/Elo rewards,
 * promotion detection, and progress bar calculations.
 */

export type ChessTierId =
  | 'lab_pawn'
  | 'vector_knight'
  | 'quantum_bishop'
  | 'circuit_rook'
  | 'capstone_queen'
  | 'grandmaster_of_los'
  | 'stemate_grandmaster';

export type ChessPieceKind =
  | 'pawn'
  | 'knight'
  | 'bishop'
  | 'rook'
  | 'queen'
  | 'king'
  | 'grandmaster';

export type QuizDifficultyLevel = 'Easy' | 'Medium' | 'Hard';

export interface ChessRankTier {
  tier: number;
  id: ChessTierId;
  piece: ChessPieceKind;
  minElo: number;
  maxElo: number | null; // null = uncapped top tier
  titleEn: string;
  subtitleAr: string;
  badgeColorName: string;
  accentHex: string;
  secondaryHex: string;
  softBgLight: string;
  softBgDark: string;
  borderHex: string;
}

export const CHESS_STEM_TIERS: readonly ChessRankTier[] = [
  {
    tier: 1,
    id: 'lab_pawn',
    piece: 'pawn',
    minElo: 0,
    maxElo: 299,
    titleEn: 'Lab Pawn',
    subtitleAr: 'بيدق المعمل',
    badgeColorName: 'Slate / Cool Gray',
    accentHex: '#64748B',
    secondaryHex: '#475569',
    softBgLight: '#F1F5F9',
    softBgDark: 'rgba(100, 116, 139, 0.16)',
    borderHex: '#94A3B8',
  },
  {
    tier: 2,
    id: 'vector_knight',
    piece: 'knight',
    minElo: 300,
    maxElo: 599,
    titleEn: 'Vector Knight',
    subtitleAr: 'فارس المتجهات',
    badgeColorName: 'Cyan / Sky Blue',
    accentHex: '#0284C7',
    secondaryHex: '#06B6D4',
    softBgLight: '#ECFEFF',
    softBgDark: 'rgba(6, 182, 212, 0.16)',
    borderHex: '#38BDF8',
  },
  {
    tier: 3,
    id: 'quantum_bishop',
    piece: 'bishop',
    minElo: 600,
    maxElo: 999,
    titleEn: 'Quantum Bishop',
    subtitleAr: 'فيل الكوانتم',
    badgeColorName: 'Emerald Green',
    accentHex: '#059669',
    secondaryHex: '#10B981',
    softBgLight: '#ECFDF5',
    softBgDark: 'rgba(16, 185, 129, 0.16)',
    borderHex: '#34D399',
  },
  {
    tier: 4,
    id: 'circuit_rook',
    piece: 'rook',
    minElo: 1000,
    maxElo: 1499,
    titleEn: 'Circuit Rook',
    subtitleAr: 'رخ الدوائر',
    badgeColorName: 'Purple / Violet',
    accentHex: '#7C3AED',
    secondaryHex: '#8B5CF6',
    softBgLight: '#F5F3FF',
    softBgDark: 'rgba(139, 92, 246, 0.16)',
    borderHex: '#A78BFA',
  },
  {
    tier: 5,
    id: 'capstone_queen',
    piece: 'queen',
    minElo: 1500,
    maxElo: 2199,
    titleEn: 'Capstone Queen',
    subtitleAr: 'ملكة الكابستون',
    badgeColorName: 'Rose / Coral',
    accentHex: '#E11D48',
    secondaryHex: '#F43F5E',
    softBgLight: '#FFF1F2',
    softBgDark: 'rgba(244, 63, 94, 0.16)',
    borderHex: '#FB7185',
  },
  {
    tier: 6,
    id: 'grandmaster_of_los',
    piece: 'king',
    minElo: 2200,
    maxElo: 2999,
    titleEn: 'Grandmaster of LOs',
    subtitleAr: 'أستاذ الـ LOs الكبير',
    badgeColorName: 'Amber / Gold',
    accentHex: '#D97706',
    secondaryHex: '#F59E0B',
    softBgLight: '#FFFBEB',
    softBgDark: 'rgba(245, 158, 11, 0.16)',
    borderHex: '#FBBF24',
  },
  {
    tier: 7,
    id: 'stemate_grandmaster',
    piece: 'grandmaster',
    minElo: 3000,
    maxElo: null,
    titleEn: 'STEMate Grandmaster',
    subtitleAr: 'جراند ماستر ستيم',
    badgeColorName: 'Radiant Indigo-Gold',
    accentHex: '#4F46E5',
    secondaryHex: '#F59E0B',
    softBgLight: '#EEF2FF',
    softBgDark: 'rgba(79, 70, 229, 0.22)',
    borderHex: '#818CF8',
  },
] as const;

export const ALLOWED_RANK_TITLES: readonly string[] = CHESS_STEM_TIERS.map((t) => t.titleEn);

export const XP_PER_CORRECT_ANSWER: Record<QuizDifficultyLevel, number> = {
  Easy: 10,
  Medium: 20,
  Hard: 35,
};

export const QUIZ_HIGH_ACCURACY_THRESHOLD = 80;
export const QUIZ_HIGH_ACCURACY_ELO_BONUS = 25;

export function clampNonNegativeInt(value: unknown, max = 1_000_000): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(max, Math.floor(n));
}

export function normalizeDifficulty(raw: unknown): QuizDifficultyLevel {
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase();
    if (lower === 'easy' || lower === 'سهل') return 'Easy';
    if (lower === 'hard' || lower === 'صعب') return 'Hard';
  }
  return 'Medium';
}

/**
 * Resolve the official Chess × STEM tier for any Elo rating.
 */
export function getChessRankForElo(eloRating: number): ChessRankTier {
  const safeElo = clampNonNegativeInt(eloRating);
  for (let i = CHESS_STEM_TIERS.length - 1; i >= 0; i -= 1) {
    if (safeElo >= CHESS_STEM_TIERS[i].minElo) {
      return CHESS_STEM_TIERS[i];
    }
  }
  return CHESS_STEM_TIERS[0];
}

export function getChessRankByTitle(rankTitle: string | undefined | null): ChessRankTier {
  if (!rankTitle) return CHESS_STEM_TIERS[0];
  const found = CHESS_STEM_TIERS.find(
    (t) => t.titleEn.toLowerCase() === rankTitle.trim().toLowerCase() || t.id === rankTitle.trim(),
  );
  return found ?? CHESS_STEM_TIERS[0];
}

export interface EloProgressSummary {
  eloRating: number;
  currentTier: ChessRankTier;
  nextTier: ChessRankTier | null;
  progressPercent: number;
  pointsIntoTier: number;
  tierSpan: number;
  pointsToNextPromotion: number;
  isMaxTier: boolean;
}

/**
 * Calculate clean progression metrics toward the next Chess × STEM promotion.
 */
export function getEloProgressSummary(eloRating: number): EloProgressSummary {
  const safeElo = clampNonNegativeInt(eloRating);
  const currentTier = getChessRankForElo(safeElo);
  const nextTier =
    CHESS_STEM_TIERS.find((t) => t.tier === currentTier.tier + 1) ?? null;

  if (!nextTier) {
    return {
      eloRating: safeElo,
      currentTier,
      nextTier: null,
      progressPercent: 100,
      pointsIntoTier: safeElo - currentTier.minElo,
      tierSpan: 1,
      pointsToNextPromotion: 0,
      isMaxTier: true,
    };
  }

  const tierSpan = Math.max(1, nextTier.minElo - currentTier.minElo);
  const pointsIntoTier = Math.max(0, safeElo - currentTier.minElo);
  const pointsToNextPromotion = Math.max(0, nextTier.minElo - safeElo);
  const progressPercent = Math.max(
    0,
    Math.min(100, Math.round((pointsIntoTier / tierSpan) * 100)),
  );

  return {
    eloRating: safeElo,
    currentTier,
    nextTier,
    progressPercent,
    pointsIntoTier,
    tierSpan,
    pointsToNextPromotion,
    isMaxTier: false,
  };
}

/**
 * XP & Elo reward for answering a single question correctly.
 * Correct Answer: +10 XP (Easy), +20 XP (Medium), +35 XP (Hard).
 */
export function calculateAnswerReward(
  difficulty: QuizDifficultyLevel | string,
  isCorrect: boolean,
): { xpDelta: number; eloDelta: number } {
  if (!isCorrect) {
    return { xpDelta: 0, eloDelta: 0 };
  }
  const normalized = normalizeDifficulty(difficulty);
  const xp = XP_PER_CORRECT_ANSWER[normalized];
  return {
    xpDelta: xp,
    eloDelta: xp,
  };
}

/**
 * Completion reward for a full quiz/exam attempt.
 * Includes the mandatory +25 Elo bonus whenever accuracy >= 80%.
 */
export function calculateQuizCompletionReward(input: {
  correctCount: number;
  totalQuestions: number;
  difficulty?: QuizDifficultyLevel | string;
  includePerQuestionXp?: boolean;
}): {
  accuracyPercent: number;
  xpDelta: number;
  eloDelta: number;
  highAccuracyBonusApplied: boolean;
} {
  const total = Math.max(1, Math.floor(Number(input.totalQuestions) || 1));
  const correct = Math.max(0, Math.min(total, Math.floor(Number(input.correctCount) || 0)));
  const accuracyPercent = Math.round((correct / total) * 1000) / 10;
  const normalizedDiff = normalizeDifficulty(input.difficulty);

  const perQuestionXp = input.includePerQuestionXp === false
    ? 0
    : correct * XP_PER_CORRECT_ANSWER[normalizedDiff];

  const highAccuracyBonusApplied = accuracyPercent >= QUIZ_HIGH_ACCURACY_THRESHOLD;
  const bonusElo = highAccuracyBonusApplied ? QUIZ_HIGH_ACCURACY_ELO_BONUS : 0;

  // Base Elo scales with per-question mastery + mandatory +25 Elo bonus on >=80% accuracy
  const baseElo = input.includePerQuestionXp === false ? 0 : perQuestionXp;

  return {
    accuracyPercent,
    xpDelta: perQuestionXp,
    eloDelta: baseElo + bonusElo,
    highAccuracyBonusApplied,
  };
}

/**
 * Derive Elo Rating cleanly from legacy exam scores + XP when bootstrapping
 * an existing account that does not yet have an explicit eloRating stored.
 */
export function computeLegacyEloFromScores(scoresPercent: number[], baseXp = 0): number {
  const safeXp = clampNonNegativeInt(baseXp);
  const highAccuracyCount = scoresPercent.filter(
    (s) => Number.isFinite(s) && s >= QUIZ_HIGH_ACCURACY_THRESHOLD,
  ).length;
  return clampNonNegativeInt(safeXp + highAccuracyCount * QUIZ_HIGH_ACCURACY_ELO_BONUS);
}

export interface RankPromotionEvent {
  promoted: boolean;
  previousElo: number;
  nextElo: number;
  fromTier: ChessRankTier;
  toTier: ChessRankTier;
}

/**
 * Detect whether an Elo increase promoted the student to a higher Chess × STEM tier.
 */
export function detectRankPromotion(previousElo: number, nextElo: number): RankPromotionEvent {
  const safePrev = clampNonNegativeInt(previousElo);
  const safeNext = Math.max(safePrev, clampNonNegativeInt(nextElo));
  const fromTier = getChessRankForElo(safePrev);
  const toTier = getChessRankForElo(safeNext);
  return {
    promoted: toTier.tier > fromTier.tier,
    previousElo: safePrev,
    nextElo: safeNext,
    fromTier,
    toTier,
  };
}

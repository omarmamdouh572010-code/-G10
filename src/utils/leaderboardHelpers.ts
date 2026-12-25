import type { LeaderboardEntryDto } from './sessionApi';

export type LeaderboardDisplayMode = 'both' | 'xp' | 'classic';

export interface XpLeaderboardRow {
  userId: string;
  displayName: string;
  school: string;
  examsCount: number;
  averageScore: number;
  bestScore: number;
  resolvedXp: number;
  xpRank: number;
  isCurrentUser: boolean;
  isStarterRow?: boolean;
}

export interface CurrentStudentIdentity {
  userId: string;
  displayName: string;
  school?: string;
}

/**
 * Resolve total XP for a leaderboard entry cleanly using server-provided totalXp
 * with deterministic fallback formula (30 base XP + 1.5 XP per average percentage point per exam).
 */
export function resolveEntryXp(entry: LeaderboardEntryDto): number {
  if (typeof entry.totalXp === 'number' && Number.isFinite(entry.totalXp) && entry.totalXp >= 0) {
    return Math.round(entry.totalXp);
  }
  return Math.max(0, entry.examsCount * (30 + Math.round(entry.averageScore * 1.5)));
}

/**
 * Build XP-ranked rows sorted descending by XP -> averageScore -> examsCount -> displayName.
 * If there are no completed exams yet for the overall board ('all') and the user is signed in,
 * includes a real 0-exam / 0% / 0 XP starter row for the signed-in student so the XP table
 * renders cleanly without fabricating any scores.
 */
export function buildXpLeaderboardRows(
  entries: LeaderboardEntryDto[],
  currentUserId: string,
  options?: {
    subjectFilter?: string;
    fallbackCurrentStudent?: CurrentStudentIdentity | null;
  },
): XpLeaderboardRow[] {
  const ranked = entries
    .map((entry) => ({
      userId: entry.userId,
      displayName: entry.displayName,
      school: entry.school,
      examsCount: entry.examsCount,
      averageScore: entry.averageScore,
      bestScore: entry.bestScore,
      resolvedXp: resolveEntryXp(entry),
      isCurrentUser: Boolean(currentUserId && entry.userId === currentUserId),
      isStarterRow: false,
    }))
    .sort((a, b) => {
      if (b.resolvedXp !== a.resolvedXp) return b.resolvedXp - a.resolvedXp;
      if (b.averageScore !== a.averageScore) return b.averageScore - a.averageScore;
      if (b.examsCount !== a.examsCount) return b.examsCount - a.examsCount;
      return a.displayName.localeCompare(b.displayName, 'ar');
    })
    .map((item, idx) => ({
      ...item,
      xpRank: idx + 1,
    }));

  if (
    ranked.length === 0 &&
    (options?.subjectFilter ?? 'all') === 'all' &&
    options?.fallbackCurrentStudent?.displayName?.trim()
  ) {
    const student = options.fallbackCurrentStudent;
    return [
      {
        userId: student.userId || currentUserId || 'current-user',
        displayName: student.displayName.trim(),
        school: student.school?.trim() || '',
        examsCount: 0,
        averageScore: 0,
        bestScore: 0,
        resolvedXp: 0,
        xpRank: 1,
        isCurrentUser: true,
        isStarterRow: true,
      },
    ];
  }

  return ranked;
}

export function formatAccuracyPercent(scorePercent: number): string {
  if (!Number.isFinite(scorePercent) || scorePercent <= 0) return '0%';
  return `${Math.round(Math.min(100, Math.max(0, scorePercent)))}%`;
}

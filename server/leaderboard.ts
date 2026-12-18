/**
 * ============================================================================
 * منطق حساب المتوسط وترتيب لوحة المتصدرين (من الأعلى للأقل)
 * Pure Leaderboard Average Calculation & Descending Rank Ordering
 * ============================================================================
 */

export interface RawStudentScoreRow {
  userId: string;
  displayName: string;
  school: string;
  scores: number[];
  lastExamAt: number;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  school: string;
  averageScore: number;
  examsCount: number;
  bestScore: number;
  lastExamAt: number;
}

/**
 * حساب متوسط الدرجات بدقة منزلة عشرية واحدة (0..100)
 * Calculate arithmetic mean rounded to 1 decimal place
 */
export function calculateAverageScore(scores: number[]): number {
  if (scores.length === 0) return 0;
  const sum = scores.reduce((acc, s) => acc + s, 0);
  return Math.round((sum / scores.length) * 10) / 10;
}

/**
 * بناء وترتيب لوحة المتصدرين من الأعلى إلى الأقل حسب متوسط درجات الامتحانات
 * Build & sort leaderboard strictly descending by average exam score
 *
 * قواعد الترتيب / Sorting rules:
 * 1. متوسط الدرجات (averageScore) تنازلياً (الأعلى أولاً)
 * 2. عدد الامتحانات (examsCount) تنازلياً عند تساوي المتوسط
 * 3. أعلى درجة (bestScore) تنازلياً
 * 4. الاسم أبجدياً كفاصل نهائي ثابت
 */
export function buildRankedLeaderboard(rows: RawStudentScoreRow[]): LeaderboardEntry[] {
  const computed = rows
    .filter((row) => row.scores.length > 0)
    .map((row) => {
      const averageScore = calculateAverageScore(row.scores);
      const bestScore = Math.round(Math.max(...row.scores) * 10) / 10;
      return {
        userId: row.userId,
        displayName: row.displayName,
        school: row.school,
        averageScore,
        examsCount: row.scores.length,
        bestScore,
        lastExamAt: row.lastExamAt,
      };
    });

  computed.sort((a, b) => {
    if (b.averageScore !== a.averageScore) return b.averageScore - a.averageScore;
    if (b.examsCount !== a.examsCount) return b.examsCount - a.examsCount;
    if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
    return a.displayName.localeCompare(b.displayName, 'ar');
  });

  return computed.map((item, idx) => ({
    rank: idx + 1,
    ...item,
  }));
}

/**
 * التحقق من صحة مدخلات نتيجة الامتحان
 * Validate exam attempt score payload
 */
export function validateExamAttemptInput(input: {
  subject: string;
  scorePercent: number;
  examLabel?: string;
}): { subject?: string; scorePercent?: string; examLabel?: string } {
  const errors: { subject?: string; scorePercent?: string; examLabel?: string } = {};
  const subject = typeof input.subject === 'string' ? input.subject.trim() : '';
  const examLabel = typeof input.examLabel === 'string' ? input.examLabel.trim() : '';
  const score = Number(input.scorePercent);

  if (!subject) {
    errors.subject = 'يرجى اختيار المادة الدراسية.';
  } else if (subject.length > 60) {
    errors.subject = 'اسم المادة طويل جداً.';
  }

  if (!Number.isFinite(score) || score < 0 || score > 100) {
    errors.scorePercent = 'الدرجة يجب أن تكون رقماً بين 0 و 100.';
  }

  if (examLabel.length > 100) {
    errors.examLabel = 'وصف الامتحان يجب ألا يتجاوز 100 حرف.';
  }

  return errors;
}

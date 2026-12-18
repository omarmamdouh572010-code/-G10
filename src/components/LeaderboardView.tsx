import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  BookOpen,
  Loader2,
  Trophy,
} from 'lucide-react';
import {
  fetchLeaderboard,
  type ExamAttemptDto,
  type LeaderboardEntryDto,
} from '../utils/sessionApi';
import { SubjectLogoBadge } from './SubjectLogoBadge';

/**
 * قائمة المواد المطابقة تماماً لأسماء المواد في منصة STEM G10
 * Exact subject names emitted by the STEM G10 exam platform
 */
const LEADERBOARD_SUBJECTS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Geology',
  'Mechanics',
  'Computer Science',
  'English',
  'English C1',
  'Français (A1)',
  'Deutsch (A1)',
  'Arabic',
  'Social Studies',
  'Islamic Studies (البكالوريا)',
] as const;

const AUTO_REFRESH_INTERVAL_MS = 15_000;

interface LeaderboardViewProps {
  getBearerToken: () => Promise<string | undefined>;
  onGoToExams: () => void;
  refreshTrigger: number;
}

function formatAttemptDate(timestampMs: number): string {
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestampMs));
  } catch {
    return '';
  }
}

/**
 * لوحة المتصدرين التلقائية بتصميم تحريري مسطّح (ألوان ورق وحبر + لون تأكيد واحد)
 * Hand-Designed Automatic Live Leaderboard sorted descending by average exam score
 */
export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  getBearerToken,
  onGoToExams,
  refreshTrigger,
}) => {
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [entries, setEntries] = useState<LeaderboardEntryDto[]>([]);
  const [myAttempts, setMyAttempts] = useState<ExamAttemptDto[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');

  const loadLeaderboard = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = options?.silent ?? false;
      if (!silent) {
        setLoading(true);
      }
      setError(null);
      try {
        const token = await getBearerToken();
        const data = await fetchLeaderboard(subjectFilter, token);
        setEntries(data.entries);
        setMyAttempts(data.myAttempts);
        setCurrentUserId(data.currentUserId);
        setLastSyncedAt(
          new Intl.DateTimeFormat('ar-EG', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }).format(new Date()),
        );
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : 'تعذّر تحميل لوحة المتصدرين.');
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [getBearerToken, subjectFilter],
  );

  // Initial load + immediate automatic reload whenever a platform exam finishes or filter changes
  useEffect(() => {
    void loadLeaderboard({ silent: refreshTrigger > 0 && entries.length > 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadLeaderboard, refreshTrigger]);

  // Automatic background polling & window focus refresh
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadLeaderboard({ silent: true });
      }
    }, AUTO_REFRESH_INTERVAL_MS);

    const handleFocus = (): void => {
      void loadLeaderboard({ silent: true });
    };

    window.addEventListener('focus', handleFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
    };
  }, [loadLeaderboard]);

  const myRow = entries.find((item) => item.userId === currentUserId);
  const topAverage = entries.length > 0 ? entries[0].averageScore : null;

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10 space-y-8">
      {/* Editorial Header & Subject Filter */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border)] pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[var(--accent)]">الصف الأول الثانوي · 13 مادة دراسية</p>
          <h1 className="text-3xl sm:text-4xl font-bold text-[var(--ink)]">لوحة المتصدرين</h1>
          <p className="text-sm text-[var(--ink-sec)]">
            ترتيب الطلاب من الأعلى إلى الأقل حسب متوسط درجات الامتحانات.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {lastSyncedAt && (
            <span className="text-xs text-[var(--ink-sec)] tabular-nums">
              آخر تحديث · {lastSyncedAt}
            </span>
          )}
          <label htmlFor="leaderboard-subject-filter" className="sr-only">
            تصفية حسب المادة
          </label>
          <select
            id="leaderboard-subject-filter"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="px-3.5 py-2 text-sm font-semibold bg-[var(--surface)] border border-[var(--ink)]/30 focus:border-[var(--accent)] rounded-[2px] text-[var(--ink)]"
          >
            <option value="all">جميع المواد (المتوسط العام)</option>
            {LEADERBOARD_SUBJECTS.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Vibrant 4-Column Summary Strip with Discipline Accents */}
      <section aria-label="ملخص ترتيبك" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[var(--surface)] border border-[var(--border)] border-t-[3px] border-t-[#2563EB] dark:border-t-[#60A5FA] space-y-1">
          <p className="text-xs font-semibold text-[var(--ink-sec)]">ترتيبك الحالي</p>
          <p className="font-display text-4xl font-bold text-[#2563EB] dark:text-[#60A5FA] tabular-nums">
            {myRow ? `#${myRow.rank}` : '—'}
          </p>
        </div>
        <div className="p-5 rounded-xl bg-[var(--surface)] border border-[var(--border)] border-t-[3px] border-t-[#059669] dark:border-t-[#34D399] space-y-1">
          <p className="text-xs font-semibold text-[var(--ink-sec)]">متوسط درجاتك</p>
          <p className="font-display text-4xl font-bold text-[#059669] dark:text-[#34D399] tabular-nums">
            {myRow ? `${myRow.averageScore.toFixed(1)}%` : '—'}
          </p>
        </div>
        <div className="p-5 rounded-xl bg-[var(--surface)] border border-[var(--border)] border-t-[3px] border-t-[#EA580C] dark:border-t-[#FB923C] space-y-1">
          <p className="text-xs font-semibold text-[var(--ink-sec)]">امتحاناتك المكتملة</p>
          <p className="font-display text-4xl font-bold text-[#EA580C] dark:text-[#FB923C] tabular-nums">
            {myAttempts.length}
          </p>
        </div>
        <div className="p-5 rounded-xl bg-[var(--surface)] border border-[var(--border)] border-t-[3px] border-t-[#E11D48] dark:border-t-[#FB7185] space-y-1">
          <p className="text-xs font-semibold text-[var(--ink-sec)]">أعلى متوسط بالمنصة</p>
          <p className="font-display text-4xl font-bold text-[#E11D48] dark:text-[#FB7185] tabular-nums">
            {topAverage !== null ? `${topAverage.toFixed(1)}%` : '—'}
          </p>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="p-4 border border-[var(--err)]/45 bg-[var(--err)]/5 text-[var(--err)] text-sm flex items-center gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.6} aria-hidden="true" />
          <span className="font-semibold">{error}</span>
        </div>
      )}

      {/* Asymmetric 8/4 Flat Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-0 items-start">
        {/* Ranked Leaderboard Table (Primary Anchor: 8 Cols) */}
        <section
          aria-labelledby="leaderboard-table-title"
          className="lg:col-span-8 lg:pl-10 lg:border-l lg:border-[var(--border)]"
        >
          <div className="pb-4 border-b border-[var(--border)] flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Trophy className="w-5 h-5 text-[var(--accent)] shrink-0" strokeWidth={1.6} aria-hidden="true" />
              <h2 id="leaderboard-table-title" className="text-xl font-bold text-[var(--ink)]">
                الترتيب حسب متوسط الدرجات (من الأعلى للأقل)
              </h2>
            </div>
            <span className="text-xs font-mono text-[var(--ink-sec)] tabular-nums">
              {entries.length} {entries.length === 1 ? 'طالب' : 'طلاب'}
            </span>
          </div>

          {loading ? (
            <div className="py-14 flex items-center justify-center gap-2.5 text-sm text-[var(--ink-sec)]">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--accent)]" strokeWidth={1.6} aria-hidden="true" />
              <span>جاري تحميل الترتيب...</span>
            </div>
          ) : entries.length === 0 ? (
            <div className="py-12 space-y-4 border-b border-[var(--border)]">
              <Award className="w-6 h-6 text-[var(--accent)]" strokeWidth={1.6} aria-hidden="true" />
              <div className="space-y-1.5">
                <p className="text-lg font-bold text-[var(--ink)]">لا توجد امتحانات مكتملة بعد</p>
                <p className="text-sm text-[var(--ink-sec)] max-w-md leading-relaxed">
                  أنهِ أي امتحان داخل المنصة ليتم احتساب متوسط درجاتك وظهورك في الترتيب.
                </p>
              </div>
              <button
                type="button"
                onClick={onGoToExams}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-[var(--bg)] bg-[var(--ink)] hover:bg-[var(--accent)] hover:text-[#FDFCF9] rounded-[2px] transition-colors duration-150 cursor-pointer"
              >
                <span>ابدأ امتحاناً الآن</span>
                <ArrowLeft className="w-4 h-4" strokeWidth={1.6} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm border-collapse">
                <thead>
                  <tr className="border-b border-[var(--ink)]/25 text-xs font-semibold text-[var(--ink-sec)]">
                    <th className="py-3.5 pl-4 w-16">الترتيب</th>
                    <th className="py-3.5 px-4">الطالب</th>
                    <th className="py-3.5 px-4 w-48">متوسط الدرجات</th>
                    <th className="py-3.5 px-4 w-24 text-center">الامتحانات</th>
                    <th className="py-3.5 pr-4 w-28 text-left">أعلى درجة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {entries.map((entry) => {
                    const isMe = entry.userId === currentUserId;
                    const rankClass =
                      entry.rank === 1
                        ? 'text-[#D97706] dark:text-[#FBBF24]'
                        : entry.rank === 2
                          ? 'text-[#0284C7] dark:text-[#38BDF8]'
                          : entry.rank === 3
                            ? 'text-[#EA580C] dark:text-[#FB923C]'
                            : 'text-[var(--ink)]';
                    const barClass =
                      entry.rank === 1
                        ? 'bg-[#D97706] dark:bg-[#FBBF24]'
                        : entry.rank === 2
                          ? 'bg-[#0284C7] dark:bg-[#38BDF8]'
                          : entry.rank === 3
                            ? 'bg-[#EA580C] dark:bg-[#FB923C]'
                            : 'bg-[var(--accent)]';
                    return (
                      <tr
                        key={entry.userId}
                        className={isMe ? 'bg-[var(--accent)]/8' : 'hover:bg-[var(--subtle)]/60 transition-colors duration-150'}
                      >
                        <td className="py-4 pl-4 font-mono font-bold tabular-nums">
                          <span className={rankClass}>#{entry.rank}</span>
                        </td>
                        <td className="py-4 px-4">
                          <div className="font-bold text-[var(--ink)]">
                            {entry.displayName}
                            {isMe && <span className="text-xs font-semibold text-[var(--accent)] mr-1.5">(أنت)</span>}
                          </div>
                          {entry.school && <div className="text-xs text-[var(--ink-sec)]">{entry.school}</div>}
                        </td>
                        <td className="py-4 px-4">
                          <div className="flex items-center gap-3">
                            <span className="font-mono font-bold text-[var(--ink)] tabular-nums w-14">
                              {entry.averageScore.toFixed(1)}%
                            </span>
                            <div
                              className="flex-1 h-2 rounded-full bg-[var(--subtle)] overflow-hidden min-w-[64px]"
                              aria-hidden="true"
                            >
                              <div
                                className={`h-full rounded-full ${barClass}`}
                                style={{ width: `${Math.min(100, Math.max(0, entry.averageScore))}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-4 px-4 text-center font-mono font-semibold text-[var(--ink-sec)] tabular-nums">
                          {entry.examsCount}
                        </td>
                        <td className="py-4 pr-4 text-left font-mono font-semibold text-[#059669] dark:text-[#34D399] tabular-nums">
                          {entry.bestScore.toFixed(1)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Secondary Flat Ledger Column (4 Cols) */}
        <aside className="lg:col-span-4 lg:pr-10 space-y-8">
          <section className="border-b border-[var(--border)] pb-7 space-y-4">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[var(--accent)] shrink-0" strokeWidth={1.6} aria-hidden="true" />
              <h2 className="text-xl font-bold text-[var(--ink)]">عن الترتيب</h2>
            </div>
            <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
              تُحسب درجاتك ضمن متوسطك فور إنهاء أي امتحان أو مرحلة أو تحدي قواعد C1 داخل المنصة.
            </p>
            <button
              type="button"
              onClick={onGoToExams}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-[var(--ink)] hover:bg-[var(--accent)] hover:text-[#FDFCF9] text-[var(--bg)] text-sm font-semibold rounded-[2px] transition-colors duration-150 cursor-pointer"
            >
              <span>ابدأ امتحاناً الآن</span>
              <ArrowLeft className="w-4 h-4" strokeWidth={1.6} aria-hidden="true" />
            </button>
          </section>

          {/* Read-Only Personal Completed Exams Ledger */}
          <section className="space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <h2 className="text-xl font-bold text-[var(--ink)]">سجل امتحاناتك المكتملة</h2>
              <span className="text-xs font-mono text-[var(--ink-sec)] tabular-nums">{myAttempts.length}</span>
            </div>

            {myAttempts.length === 0 ? (
              <p className="text-xs text-[var(--ink-sec)] leading-relaxed">
                لم تُكمل أي امتحان بعد. بمجرد تسليم أول امتحان سيظهر هنا مع درجتك وتأثيره في متوسطك.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {myAttempts.slice(0, 10).map((att) => (
                  <li key={att.id} className="py-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SubjectLogoBadge subjectKey={att.subject} size="sm" />
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-bold text-[var(--ink)] truncate">{att.subject}</p>
                        <p className="text-xs text-[var(--ink-sec)] truncate">
                          {att.examLabel || 'امتحان المنصة'}
                          {att.createdAt ? ` · ${formatAttemptDate(att.createdAt)}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-mono font-bold text-[#059669] dark:text-[#34D399] tabular-nums shrink-0">
                      {att.scorePercent.toFixed(1)}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  Award,
  Crown,
  Flame,
  RefreshCw,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  fetchLeaderboard,
  type ChessLeaderboardEntryDto,
  type ChessLeaderboardSortBy,
  type ExamAttemptDto,
  type MyChessRankDto,
} from '../utils/sessionApi';
import { fetchPublicLeaderboard, type LeaderboardSortField } from '../services/db';
import { getChessRankForElo } from '../utils/chessRanking';
import { ChessPieceIcon } from './ChessPieceIcon';
import { getAvatarGradientById, isSafeAvatarDataUrl } from '../utils/profileGamification';
import { useAppLanguage } from '../hooks/useAppLanguage';
import { SubjectLogoBadge } from './SubjectLogoBadge';
import { CARD_HOVER, SPRING_INDICATOR } from '../utils/motion';

const AUTO_REFRESH_INTERVAL_MS = 20_000;

interface LeaderboardViewProps {
  getBearerToken: () => Promise<string | undefined>;
  onGoToExams: () => void;
  onGoToAiPractice?: () => void;
  refreshTrigger: number;
  isFirebaseUser?: boolean;
  currentUserId?: string;
  currentUserDisplayName?: string;
  currentUserSchool?: string;
  currentUserAvatarDataUrl?: string | null;
  currentUserAvatarGradientId?: string;
  currentUserElo?: number;
  currentUserXp?: number;
  currentUserStreak?: number;
}

function formatAttemptDate(timestampMs: number, lang: 'en' | 'ar'): string {
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestampMs));
  } catch {
    return '';
  }
}

function getMetricValue(entry: ChessLeaderboardEntryDto, sortBy: ChessLeaderboardSortBy): number {
  if (sortBy === 'xp') return entry.xp;
  if (sortBy === 'streak') return entry.streak;
  return entry.eloRating;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  getBearerToken,
  onGoToExams,
  onGoToAiPractice,
  refreshTrigger,
  isFirebaseUser = false,
  currentUserId: propUserId,
  currentUserDisplayName,
  currentUserSchool,
  currentUserAvatarDataUrl,
  currentUserAvatarGradientId,
  currentUserElo = 0,
  currentUserXp = 0,
  currentUserStreak = 1,
}) => {
  const { lang, t } = useAppLanguage();
  const [sortBy, setSortBy] = useState<ChessLeaderboardSortBy>('eloRating');
  const [chessEntries, setChessEntries] = useState<ChessLeaderboardEntryDto[]>([]);
  const [myRankEntry, setMyRankEntry] = useState<MyChessRankDto | null>(null);
  const [myAttempts, setMyAttempts] = useState<ExamAttemptDto[]>([]);
  const [resolvedUserId, setResolvedUserId] = useState<string>(propUserId ?? '');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');

  const safeCurrentAvatar = isSafeAvatarDataUrl(currentUserAvatarDataUrl)
    ? currentUserAvatarDataUrl
    : null;
  const currentGradient = getAvatarGradientById(currentUserAvatarGradientId);

  const loadLeaderboard = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = options?.silent ?? false;
      if (!silent) {
        setLoading(true);
      }
      setError(null);

      try {
        const token = await getBearerToken();
        const [serverData, firestoreEntries] = await Promise.all([
          fetchLeaderboard('all', token, sortBy).catch(() => null),
          isFirebaseUser
            ? fetchPublicLeaderboard(sortBy as LeaderboardSortField, 50).catch(() => [])
            : Promise.resolve([]),
        ]);

        if (!serverData && firestoreEntries.length === 0) {
          throw new Error(t('Unable to load the leaderboard right now.', 'تعذّر تحميل لوحة المتصدرين حالياً.'));
        }

        const activeUid = serverData?.currentUserId || propUserId || '';
        setResolvedUserId(activeUid);
        if (serverData?.myAttempts) {
          setMyAttempts(serverData.myAttempts);
        }

        // Merge server SQLite + Cloud Firestore public leaderboard entries cleanly (zero email PII)
        const mergedMap = new Map<string, ChessLeaderboardEntryDto>();

        for (const item of serverData?.chessEntries ?? []) {
          mergedMap.set(item.uid, item);
        }

        for (const fsItem of firestoreEntries) {
          const existing = mergedMap.get(fsItem.uid);
          if (!existing || fsItem.eloRating > existing.eloRating || fsItem.xp > existing.xp) {
            mergedMap.set(fsItem.uid, {
              rank: 0,
              uid: fsItem.uid,
              displayName: fsItem.displayName,
              school: fsItem.school ?? existing?.school ?? '',
              photoURL: fsItem.photoURL ?? existing?.photoURL,
              eloRating: Math.max(0, Math.round(fsItem.eloRating)),
              xp: Math.max(0, Math.round(fsItem.xp)),
              rankTitle: getChessRankForElo(fsItem.eloRating).titleEn,
              streak: Math.max(1, Math.round(fsItem.streak)),
              examsCount: fsItem.examsCount ?? existing?.examsCount ?? 0,
              averageScore: fsItem.averageScore ?? existing?.averageScore ?? 0,
              updatedAt: Date.now(),
            });
          }
        }

        // Ensure current logged-in student reflects latest live local Elo/XP
        if (activeUid) {
          const existingMe = mergedMap.get(activeUid);
          const mergedElo = Math.max(existingMe?.eloRating ?? 0, currentUserElo);
          const mergedXp = Math.max(existingMe?.xp ?? 0, currentUserXp);
          const mergedStreak = Math.max(existingMe?.streak ?? 1, currentUserStreak);
          mergedMap.set(activeUid, {
            rank: 0,
            uid: activeUid,
            displayName: currentUserDisplayName?.trim() || existingMe?.displayName || 'STEM Student',
            school: currentUserSchool?.trim() || existingMe?.school || '',
            photoURL: existingMe?.photoURL,
            eloRating: mergedElo,
            xp: mergedXp,
            rankTitle: getChessRankForElo(mergedElo).titleEn,
            streak: mergedStreak,
            examsCount: existingMe?.examsCount ?? myAttempts.length,
            averageScore: existingMe?.averageScore ?? 0,
            updatedAt: Date.now(),
          });
        }

        const sorted = Array.from(mergedMap.values())
          .sort((a, b) => {
            const diff = getMetricValue(b, sortBy) - getMetricValue(a, sortBy);
            if (diff !== 0) return diff;
            if (b.eloRating !== a.eloRating) return b.eloRating - a.eloRating;
            if (b.xp !== a.xp) return b.xp - a.xp;
            return a.uid.localeCompare(b.uid);
          })
          .slice(0, 50)
          .map((item, idx) => ({
            ...item,
            rank: idx + 1,
          }));

        setChessEntries(sorted);

        // Build pinned "My Rank" bar summary
        const myIdx = sorted.findIndex((item) => item.uid === activeUid);
        if (myIdx >= 0) {
          const me = sorted[myIdx];
          const above = myIdx > 0 ? sorted[myIdx - 1] : null;
          const gap = above ? Math.max(1, getMetricValue(above, sortBy) - getMetricValue(me, sortBy)) : 0;
          setMyRankEntry({
            ...me,
            pointsToNextRank: gap,
            nextRankAboveName: above ? above.displayName : null,
          });
        } else if (serverData?.myRankEntry) {
          setMyRankEntry(serverData.myRankEntry);
        } else {
          setMyRankEntry(null);
        }

        setLastSyncedAt(
          new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-US', {
            hour: '2-digit',
            minute: '2-digit',
          }).format(new Date()),
        );
      } catch (err) {
        if (!silent) {
          setError(
            err instanceof Error
              ? err.message
              : t('Unable to load the leaderboard right now.', 'تعذّر تحميل لوحة المتصدرين حالياً.'),
          );
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [
      getBearerToken,
      sortBy,
      isFirebaseUser,
      propUserId,
      currentUserDisplayName,
      currentUserSchool,
      currentUserElo,
      currentUserXp,
      currentUserStreak,
      lang,
      t,
      myAttempts.length,
    ],
  );

  useEffect(() => {
    void loadLeaderboard({ silent: refreshTrigger > 0 && chessEntries.length > 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadLeaderboard, refreshTrigger]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadLeaderboard({ silent: true });
      }
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [loadLeaderboard]);

  const topThree = useMemo(() => chessEntries.slice(0, 3), [chessEntries]);

  const metricLabel =
    sortBy === 'xp'
      ? t('XP', 'XP')
      : sortBy === 'streak'
        ? t('days', 'يوم')
        : t('Elo', 'Elo');

  return (
    <div className="max-w-6xl w-full min-w-0 mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 lg:py-10 space-y-8 overflow-x-clip pb-28">
      {/* ── Header & Segmented Sort Filter Tabs ── */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 border-b border-[var(--border)] pb-6">
        <div className="space-y-1.5 min-w-0">
          <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-[var(--ink)]">
            {t('Leaderboard', 'المتصدرون')}
          </h1>
          <p className="text-sm text-[var(--ink-sec)] max-w-2xl">
            {t(
              'Climb from Lab Pawn to STEMate Grandmaster by practicing and scoring 80%+ on quizzes (+25 Elo bonus).',
              'ارتقِ من Lab Pawn إلى STEMate Grandmaster عبر التدريب المستمر وتحقيق 80%+ في الاختبارات (+25 Elo).',
            )}
          </p>
          {lastSyncedAt && (
            <p className="text-xs text-[var(--ink-muted)] tabular-nums pt-0.5">
              {t(`Top 50 · Updated ${lastSyncedAt}`, `أفضل 50 طالباً · آخر تحديث ${lastSyncedAt}`)}
            </p>
          )}
        </div>

        {/* Filter Tabs: Elo, XP, Streak */}
        <div
          role="tablist"
          aria-label={t('Sort leaderboard by', 'ترتيب المتصدرين حسب')}
          className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--subtle)] border border-[var(--border)] w-full lg:w-auto shrink-0 shadow-2xs"
        >
          {(
            [
              { id: 'eloRating', label: t('Elo', 'تصنيف Elo'), Icon: Trophy, testId: 'leaderboard-sort-elo' },
              { id: 'xp', label: t('XP', 'النقاط XP'), Icon: Zap, testId: 'leaderboard-sort-xp' },
              { id: 'streak', label: t('Streak', 'السلسلة'), Icon: Flame, testId: 'leaderboard-sort-streak' },
            ] as const
          ).map(({ id, label, Icon, testId }) => {
            const isActive = sortBy === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                data-testid={testId}
                aria-selected={isActive}
                onClick={() => setSortBy(id)}
                className={`relative inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'text-white'
                    : 'text-[var(--ink-sec)] hover:text-[var(--ink)] hover:bg-[var(--surface)]/70'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="leaderboard-sort-indicator"
                    transition={SPRING_INDICATOR}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-lg bg-[var(--accent)] shadow-xs"
                  />
                )}
                <Icon className="relative z-10 w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Error Retry Banner ── */}
      {error && (
        <div
          role="alert"
          className="p-4 rounded-2xl border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span className="font-semibold">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadLeaderboard()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('Retry', 'إعادة المحاولة')}</span>
          </button>
        </div>
      )}

      {/* ── Loading Skeleton State ── */}
      {loading ? (
        <div className="space-y-6 animate-pulse" aria-live="polite" aria-label={t('Loading leaderboard', 'جاري تحميل الترتيب')}>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="h-52 rounded-2xl bg-[var(--surface)] border border-[var(--border)]" />
            <div className="h-56 rounded-2xl bg-[var(--surface)] border border-[var(--border)]" />
            <div className="h-52 rounded-2xl bg-[var(--surface)] border border-[var(--border)]" />
          </div>
          <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-3">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="h-12 rounded-xl bg-[var(--subtle)]" />
            ))}
          </div>
        </div>
      ) : chessEntries.length === 0 ? (
        /* ── Clean Empty State ── */
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 sm:p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center mx-auto">
            <Award className="w-7 h-7" strokeWidth={1.8} aria-hidden="true" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="font-display text-xl font-extrabold text-[var(--ink)]">
              {t('No rankings yet — be #1!', 'لا يوجد متصدرون بعد — كن الأول!')}
            </h2>
            <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
              {t(
                'Finish a practice set or quiz to earn XP, boost your Elo, and claim the top spot.',
                'أكمل تدريبًا أو اختبارًا لكسب XP ورفع تصنيف Elo واحتلال المركز الأول.',
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {onGoToAiPractice && (
              <button
                type="button"
                onClick={onGoToAiPractice}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>{t('Start Practicing', 'ابدأ التدريب')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onGoToExams}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)] text-[var(--ink)] text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>{t('Open Exams', 'افتح الامتحانات')}</span>
              <ArrowRight className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* ── Top 3 Podium (#1 Gold, #2 Silver, #3 Bronze) ── */}
          <section aria-labelledby="podium-heading" data-testid="leaderboard-podium" className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crown className="w-5 h-5 text-amber-500 shrink-0" strokeWidth={2} aria-hidden="true" />
                <h2 id="podium-heading" className="font-display text-lg sm:text-xl font-extrabold text-[var(--ink)]">
                  {t('Top 3', 'المراكز الثلاثة الأولى')}
                </h2>
              </div>
              <span className="text-xs font-semibold text-[var(--ink-muted)] tabular-nums">
                {chessEntries.length} {t(chessEntries.length === 1 ? 'student' : 'students', chessEntries.length === 1 ? 'طالب' : 'طلاب')}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              {topThree.map((entry) => {
                const isFirst = entry.rank === 1;
                const isSecond = entry.rank === 2;
                const isMe = entry.uid === resolvedUserId;
                const rankInfo = getChessRankForElo(entry.eloRating);

                const responsiveOrder = isFirst
                  ? topThree.length === 1
                    ? 'order-1 md:col-start-2'
                    : 'order-1 md:order-2'
                  : isSecond
                    ? 'order-2 md:order-1'
                    : 'order-3 md:order-3';

                const medalTheme = isFirst
                  ? {
                      border: 'border-amber-400/70 dark:border-amber-400/50',
                      topBar: 'bg-gradient-to-r from-amber-400 via-yellow-500 to-amber-500',
                      rankText: 'text-amber-600 dark:text-amber-400',
                      label: t('#1 Gold', 'المركز #1 · ذهبي'),
                      elevation: 'md:-mt-4 md:pb-7 shadow-md',
                    }
                  : isSecond
                    ? {
                        border: 'border-slate-300 dark:border-slate-500/60',
                        topBar: 'bg-gradient-to-r from-slate-300 via-slate-400 to-slate-300',
                        rankText: 'text-slate-600 dark:text-slate-300',
                        label: t('#2 Silver', 'المركز #2 · فضي'),
                        elevation: 'shadow-xs',
                      }
                    : {
                        border: 'border-orange-400/55 dark:border-orange-500/45',
                        topBar: 'bg-gradient-to-r from-orange-400 via-amber-600 to-orange-500',
                        rankText: 'text-orange-600 dark:text-orange-400',
                        label: t('#3 Bronze', 'المركز #3 · برونزي'),
                        elevation: 'shadow-xs',
                      };

                return (
                  <motion.article
                    key={entry.uid}
                    whileHover={CARD_HOVER}
                    data-testid={`podium-card-${entry.rank}`}
                    className={`relative rounded-2xl bg-[var(--surface)] border ${medalTheme.border} overflow-hidden hover:shadow-md transition-shadow duration-150 ${medalTheme.elevation} ${responsiveOrder}`}
                  >
                    <div className={`h-1.5 w-full ${medalTheme.topBar}`} aria-hidden="true" />
                    <div className="p-5 sm:p-6 flex flex-col items-center text-center space-y-3.5">
                      <div className="w-full flex items-center justify-between text-xs font-extrabold">
                        <span className={`font-mono tabular-nums ${medalTheme.rankText}`}>{medalTheme.label}</span>
                        <span className="inline-flex items-center gap-1 text-orange-600 dark:text-orange-400 font-mono tabular-nums">
                          <Flame className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                          <span>{entry.streak}d</span>
                        </span>
                      </div>

                      {/* Avatar + Chess Piece Corner Emblem */}
                      <div className="relative">
                        <div
                          className="w-16 h-16 rounded-full p-[2.5px] shadow-sm flex items-center justify-center overflow-hidden"
                          style={{
                            background: isMe ? currentGradient.gradient : rankInfo.accentHex,
                          }}
                        >
                          {isMe && safeCurrentAvatar ? (
                            <img
                              src={safeCurrentAvatar}
                              alt={entry.displayName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full rounded-full object-cover bg-[var(--surface)]"
                            />
                          ) : entry.photoURL && isSafeAvatarDataUrl(entry.photoURL) ? (
                            <img
                              src={entry.photoURL}
                              alt={entry.displayName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full rounded-full object-cover bg-[var(--surface)]"
                            />
                          ) : (
                            <span className="w-full h-full rounded-full bg-[var(--surface)] flex items-center justify-center font-display text-lg font-extrabold text-[var(--ink)]">
                              {getInitials(entry.displayName)}
                            </span>
                          )}
                        </div>
                        <span
                          className="absolute -bottom-1 -end-1 w-7 h-7 rounded-full bg-[var(--surface)] border border-[var(--border)] shadow-xs flex items-center justify-center"
                          style={{ color: rankInfo.accentHex }}
                          title={rankInfo.titleEn}
                        >
                          <ChessPieceIcon piece={rankInfo.piece} className="w-4 h-4" />
                        </span>
                      </div>

                      {/* Student Name & Chess Title */}
                      <div className="space-y-0.5 max-w-full">
                        <h3 className="text-base font-extrabold text-[var(--ink)] truncate max-w-[220px] mx-auto">
                          {entry.displayName}
                          {isMe && (
                            <span className="ms-1.5 text-xs font-bold text-[var(--accent)]">
                              {t('(You)', '(أنت)')}
                            </span>
                          )}
                        </h3>
                        <p
                          className="text-xs font-bold"
                          style={{ color: rankInfo.accentHex }}
                          dir="ltr"
                        >
                          {rankInfo.titleEn}
                        </p>
                        {lang === 'ar' && (
                          <p className="text-[11px] text-[var(--ink-sec)]">{rankInfo.subtitleAr}</p>
                        )}
                      </div>

                      {/* Primary Metrics Strip */}
                      <div className="w-full pt-3 border-t border-[var(--border)] grid grid-cols-2 gap-2 text-center">
                        <div>
                          <p className="text-[11px] font-semibold text-[var(--ink-muted)]">Elo</p>
                          <p className="font-mono text-base font-extrabold text-[var(--ink)] tabular-nums" dir="ltr">
                            {entry.eloRating.toLocaleString()}
                          </p>
                        </div>
                        <div className="border-s border-[var(--border)]">
                          <p className="text-[11px] font-semibold text-[var(--ink-muted)]">XP</p>
                          <p className="font-mono text-base font-extrabold text-[var(--accent)] tabular-nums" dir="ltr">
                            {entry.xp.toLocaleString()}
                          </p>
                        </div>
                      </div>
                    </div>
                  </motion.article>
                );
              })}
            </div>
          </section>

          {/* ── Top 50 Ranked List ── */}
          <section aria-labelledby="top-50-heading" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="top-50-heading" className="font-display text-lg sm:text-xl font-extrabold text-[var(--ink)]">
                {t('Top 50 Students', 'أفضل 50 طالباً')}
              </h2>
              <span className="text-xs font-semibold text-[var(--ink-muted)]">
                {t('Sorted by', 'مرتبة حسب')}{' '}
                <strong className="text-[var(--ink)]">
                  {sortBy === 'xp'
                    ? t('XP', 'النقاط XP')
                    : sortBy === 'streak'
                      ? t('Streak', 'السلسلة')
                      : t('Elo', 'تصنيف Elo')}
                </strong>
              </span>
            </div>

            <div className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden shadow-xs">
              <div className="w-full overflow-x-auto">
                <table className="w-full text-start text-xs sm:text-sm border-collapse" data-testid="leaderboard-table">
                  <thead>
                    <tr className="bg-[var(--subtle)] border-b border-[var(--border)] text-[11px] sm:text-xs font-bold text-[var(--ink-muted)]">
                      <th className="py-3.5 px-3 sm:px-5 w-14 text-start">{t('Rank', '#')}</th>
                      <th className="py-3.5 px-3 sm:px-5 text-start">{t('Student', 'الطالب')}</th>
                      <th className="py-3.5 px-3 sm:px-5 text-start">{t('Title', 'اللقب')}</th>
                      <th className="py-3.5 px-3 sm:px-5 text-end w-24">Elo</th>
                      <th className="py-3.5 px-3 sm:px-5 text-end w-24">XP</th>
                      <th className="py-3.5 px-3 sm:px-5 text-end w-24">{t('Streak', 'السلسلة')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {chessEntries.map((entry) => {
                      const isMe = entry.uid === resolvedUserId;
                      const rankInfo = getChessRankForElo(entry.eloRating);
                      const rankAccent =
                        entry.rank === 1
                          ? 'text-amber-600 dark:text-amber-400'
                          : entry.rank === 2
                            ? 'text-slate-600 dark:text-slate-300'
                            : entry.rank === 3
                              ? 'text-orange-600 dark:text-orange-400'
                              : 'text-[var(--ink-sec)]';

                      return (
                        <tr
                          key={entry.uid}
                          className={
                            isMe
                              ? 'bg-[var(--accent)]/10'
                              : 'hover:bg-[var(--subtle)]/55 transition-colors duration-150'
                          }
                        >
                          <td className={`py-3.5 px-3 sm:px-5 font-mono font-extrabold tabular-nums whitespace-nowrap ${rankAccent}`}>
                            #{entry.rank}
                          </td>

                          <td className="py-3.5 px-3 sm:px-5 max-w-[180px] sm:max-w-[260px]">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="w-8 h-8 rounded-full p-[1.5px] shrink-0 overflow-hidden flex items-center justify-center"
                                style={{ background: isMe ? currentGradient.gradient : rankInfo.accentHex }}
                              >
                                {isMe && safeCurrentAvatar ? (
                                  <img
                                    src={safeCurrentAvatar}
                                    alt={entry.displayName}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full rounded-full object-cover bg-[var(--surface)]"
                                  />
                                ) : (
                                  <span className="w-full h-full rounded-full bg-[var(--surface)] flex items-center justify-center text-[11px] font-extrabold text-[var(--ink)]">
                                    {getInitials(entry.displayName)}
                                  </span>
                                )}
                              </span>
                              <div className="min-w-0">
                                <div className="font-bold text-[var(--ink)] truncate">
                                  {entry.displayName}
                                  {isMe && (
                                    <span className="ms-1.5 text-[11px] font-extrabold text-[var(--accent)]">
                                      {t('(You)', '(أنت)')}
                                    </span>
                                  )}
                                </div>
                                {entry.school && (
                                  <div className="text-[11px] text-[var(--ink-muted)] truncate">
                                    {entry.school}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-3 sm:px-5 whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <span
                                className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border border-[var(--border)] bg-[var(--bg)]"
                                style={{ color: rankInfo.accentHex }}
                              >
                                <ChessPieceIcon piece={rankInfo.piece} className="w-4 h-4" />
                              </span>
                              <div className="leading-tight">
                                <p className="text-xs sm:text-sm font-bold text-[var(--ink)]" dir="ltr">
                                  {rankInfo.titleEn}
                                </p>
                                {lang === 'ar' && (
                                  <p className="text-[11px] text-[var(--ink-muted)]">{rankInfo.subtitleAr}</p>
                                )}
                              </div>
                            </div>
                          </td>

                          <td
                            className={`py-3.5 px-3 sm:px-5 text-end font-mono font-extrabold tabular-nums whitespace-nowrap ${
                              sortBy === 'eloRating' ? 'text-[var(--accent)]' : 'text-[var(--ink)]'
                            }`}
                            dir="ltr"
                          >
                            {entry.eloRating.toLocaleString()}
                          </td>

                          <td
                            className={`py-3.5 px-3 sm:px-5 text-end font-mono font-bold tabular-nums whitespace-nowrap ${
                              sortBy === 'xp' ? 'text-[var(--accent)]' : 'text-[var(--ink-sec)]'
                            }`}
                            dir="ltr"
                          >
                            {entry.xp.toLocaleString()}
                          </td>

                          <td className="py-3.5 px-3 sm:px-5 text-end font-mono font-bold tabular-nums whitespace-nowrap">
                            <span
                              className={`inline-flex items-center justify-end gap-1 ${
                                sortBy === 'streak'
                                  ? 'text-orange-600 dark:text-orange-400 font-extrabold'
                                  : 'text-[var(--ink-sec)]'
                              }`}
                              dir="ltr"
                            >
                              <Flame className="w-3.5 h-3.5 text-orange-500 shrink-0" strokeWidth={2} aria-hidden="true" />
                              <span>{entry.streak}d</span>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* ── Recent Activity & Quick Actions ── */}
          {myAttempts.length > 0 && (
            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
                <h2 className="font-display text-base sm:text-lg font-extrabold text-[var(--ink)]">
                  {t('Your Recent Quizzes', 'أحدث اختباراتك')}
                </h2>
                <span className="text-xs font-mono font-bold text-[var(--ink-muted)] tabular-nums">
                  {myAttempts.length}
                </span>
              </div>
              <ul className="divide-y divide-[var(--border)]">
                {myAttempts.slice(0, 6).map((att) => (
                  <li key={att.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SubjectLogoBadge subjectKey={att.subject} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--ink)] truncate">{att.subject}</p>
                        <p className="text-xs text-[var(--ink-muted)] truncate">
                          {att.examLabel || t('STEMate Quiz', 'اختبار STEMate')}
                          {att.createdAt ? ` · ${formatAttemptDate(att.createdAt, lang)}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="text-end shrink-0">
                      <p className="text-sm font-mono font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {att.scorePercent.toFixed(0)}%
                      </p>
                      {att.scorePercent >= 80 && (
                        <p className="text-[11px] font-mono font-bold text-[var(--accent)] tabular-nums" dir="ltr">
                          +25 Elo Bonus
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {/* ── Pinned "My Rank" Bottom Bar ── */}
      {!loading && myRankEntry && (
        <div className="sticky bottom-0 z-20 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 pt-2 pb-3 bg-gradient-to-t from-[var(--bg)] via-[var(--bg)]/95 to-transparent">
          <aside
            data-testid="my-rank-pinned-bar"
            aria-label={t('Your current leaderboard standing', 'ترتيبك الحالي في لوحة المتصدرين')}
            className="rounded-2xl border border-[var(--accent)]/45 bg-[var(--surface)] shadow-xl px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-mono text-lg sm:text-xl font-extrabold text-[var(--accent)] tabular-nums shrink-0">
              #{myRankEntry.rank}
            </span>
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border border-[var(--border)] bg-[var(--subtle)]"
              style={{ color: getChessRankForElo(myRankEntry.eloRating).accentHex }}
            >
              <ChessPieceIcon piece={getChessRankForElo(myRankEntry.eloRating).piece} className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-[var(--ink)] truncate">
                {myRankEntry.displayName}{' '}
                <span className="text-xs font-semibold text-[var(--ink-sec)]" dir="ltr">
                  · {getChessRankForElo(myRankEntry.eloRating).titleEn}
                </span>
              </p>
              <p className="text-xs text-[var(--ink-muted)] truncate">
                {myRankEntry.rank === 1
                  ? t("You're #1!", 'أنت في المركز الأول!')
                  : t(
                      `${myRankEntry.pointsToNextRank.toLocaleString()} ${metricLabel} to pass ${myRankEntry.nextRankAboveName ?? `#${myRankEntry.rank - 1}`}`,
                      `تحتاج ${myRankEntry.pointsToNextRank.toLocaleString()} ${metricLabel} لتجاوز ${myRankEntry.nextRankAboveName ?? `#${myRankEntry.rank - 1}`}`,
                    )}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 border-t sm:border-t-0 border-[var(--border)] pt-2 sm:pt-0">
            <div className="flex items-center gap-4 font-mono text-xs sm:text-sm font-bold tabular-nums" dir="ltr">
              <span className="text-[var(--ink)]">{myRankEntry.eloRating.toLocaleString()} Elo</span>
              <span className="text-[var(--accent)]">{myRankEntry.xp.toLocaleString()} XP</span>
              <span className="inline-flex items-center gap-1 text-orange-600 dark:text-orange-400">
                <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                {myRankEntry.streak}d
              </span>
            </div>
          </div>
          </aside>
        </div>
      )}
    </div>
  );
};

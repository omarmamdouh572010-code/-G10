import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  XCircle,
  Zap,
} from 'lucide-react';
import { useAppLanguage } from '../hooks/useAppLanguage';
import {
  buildQuestionSummaryForDedup,
  GENERATOR_BATCH_SIZES,
  GENERATOR_DIFFICULTIES,
  getGeneratorSubjectById,
  resolveGeneratorSubjectId,
  STEM_GENERATOR_SUBJECTS,
  type GeneratedMcqQuestion,
  type GeneratorSubjectId,
  type QuestionBatchSize,
  type QuestionDifficulty,
} from '../utils/questionGenerator';
import { requestGeneratedQuestions } from '../utils/questionGeneratorApi';
import { calculateAnswerReward } from '../utils/chessRanking';
import type { BookmarkedQuestionDto } from '../utils/sessionApi';
import {
  BUTTON_TAP,
  EASE_OUT_EXPO,
  SPRING_PROGRESS,
  getSlideOffset,
} from '../utils/motion';

interface QuestionGeneratorViewProps {
  getBearerToken: () => Promise<string | undefined>;
  initialSubjectId?: string | null;
  initialLoCode?: string | null;
  onPracticeQuestionAnswered?: (isCorrect: boolean) => void;
  onAnswerAwarded?: (payload: {
    question: GeneratedMcqQuestion;
    subjectId: string;
    isCorrect: boolean;
    xpEarned: number;
    eloEarned: number;
  }) => Promise<void> | void;
  onBatchCompleted?: (payload: {
    subjectId: string;
    loCode: string;
    difficulty: QuestionDifficulty;
    correctCount: number;
    totalQuestions: number;
    answers: Array<{
      questionId: string;
      selectedIndex: number;
      correctIndex: number;
      isCorrect: boolean;
    }>;
  }) => Promise<void> | void;
  bookmarks?: BookmarkedQuestionDto[];
  onToggleBookmark?: (
    question: GeneratedMcqQuestion,
    isCurrentlyBookmarked: boolean,
  ) => Promise<void> | void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

interface MathSegment {
  type: 'text' | 'inline_math' | 'block_math';
  value: string;
}

function splitMathSegments(text: string): MathSegment[] {
  const segments: MathSegment[] = [];
  const regex = /(\$\$[\s\S]+?\$\$|\$(?:\\.|[^$\\])+\$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith('$$') && token.endsWith('$$')) {
      segments.push({ type: 'block_math', value: token.slice(2, -2).trim() });
    } else if (token.startsWith('$') && token.endsWith('$')) {
      segments.push({ type: 'inline_math', value: token.slice(1, -1).trim() });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return segments;
}

function renderKatexSafe(expression: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expression, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return expression;
  }
}

const MathText: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
  const segments = useMemo(() => splitMathSegments(text), [text]);

  return (
    <span dir="ltr" className={className}>
      {segments.map((seg, idx) => {
        if (seg.type === 'block_math') {
          return (
            <span
              key={idx}
              dir="ltr"
              className="block my-2.5 px-3 py-2 rounded-xl bg-[var(--subtle)] border border-[var(--border)] overflow-x-auto text-center"
              dangerouslySetInnerHTML={{ __html: renderKatexSafe(seg.value, true) }}
            />
          );
        }
        if (seg.type === 'inline_math') {
          return (
            <span
              key={idx}
              dir="ltr"
              className="inline-block align-baseline mx-0.5"
              dangerouslySetInnerHTML={{ __html: renderKatexSafe(seg.value, false) }}
            />
          );
        }
        return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
      })}
    </span>
  );
};

export const QuestionGeneratorView: React.FC<QuestionGeneratorViewProps> = ({
  getBearerToken,
  initialSubjectId,
  initialLoCode,
  onPracticeQuestionAnswered,
  onAnswerAwarded,
  onBatchCompleted,
  bookmarks = [],
  onToggleBookmark,
}) => {
  const { lang, isRtl, t } = useAppLanguage();

  const [subjectId, setSubjectId] = useState<GeneratorSubjectId>(() =>
    initialSubjectId ? resolveGeneratorSubjectId(initialSubjectId) : 'physics',
  );
  const [loCode, setLoCode] = useState<string>('ALL');
  const [difficulty, setDifficulty] = useState<QuestionDifficulty>('Medium');
  const [batchSize, setBatchSize] = useState<QuestionBatchSize>(5);

  const [showControls, setShowControls] = useState<boolean>(true);
  const [showBookmarksPanel, setShowBookmarksPanel] = useState<boolean>(false);
  const [showDistractors, setShowDistractors] = useState<boolean>(false);
  const [bookmarkBusyId, setBookmarkBusyId] = useState<string | null>(null);
  const [generating, setGenerating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Active batch & cumulative unlimited session state
  const [batchNumber, setBatchNumber] = useState<number>(0);
  const [questions, setQuestions] = useState<GeneratedMcqQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [slideDirection, setSlideDirection] = useState<1 | -1>(1);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [historySummaries, setHistorySummaries] = useState<string[]>([]);
  const [totalAnsweredAllBatches, setTotalAnsweredAllBatches] = useState<number>(0);
  const [totalCorrectAllBatches, setTotalCorrectAllBatches] = useState<number>(0);

  const navigateToQuestion = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(questions.length - 1, nextIdx));
    if (clamped === currentIndex) return;
    setSlideDirection(clamped > currentIndex ? 1 : -1);
    setCurrentIndex(clamped);
  };

  // Collapse distractor details when moving to a new question so feedback stays clean
  useEffect(() => {
    setShowDistractors(false);
  }, [currentIndex, batchNumber]);

  const quizTopRef = useRef<HTMLDivElement | null>(null);
  const batchSubmittedRef = useRef<boolean>(false);

  const bookmarkedIdSet = useMemo(() => new Set(bookmarks.map((b) => b.id)), [bookmarks]);

  // Apply deep-linked subject / LO from the core STEMate platform when provided
  useEffect(() => {
    if (!initialSubjectId) return;
    const resolved = resolveGeneratorSubjectId(initialSubjectId);
    setSubjectId(resolved);
    const subj = getGeneratorSubjectById(resolved);
    if (
      initialLoCode &&
      subj &&
      subj.los.some((l) => l.code.toUpperCase() === initialLoCode.toUpperCase())
    ) {
      setLoCode(initialLoCode.toUpperCase());
    } else {
      setLoCode('ALL');
    }
    setShowControls(true);
  }, [initialSubjectId, initialLoCode]);

  const selectedSubject = useMemo(
    () => getGeneratorSubjectById(subjectId) ?? STEM_GENERATOR_SUBJECTS[0],
    [subjectId],
  );

  const selectedLoSpec = useMemo(
    () => selectedSubject.los.find((l) => l.code === loCode) ?? null,
    [selectedSubject, loCode],
  );

  const handleSubjectChange = (nextId: GeneratorSubjectId) => {
    setSubjectId(nextId);
    setLoCode('ALL');
    setErrorMsg(null);
  };

  const runGeneration = async (mode: 'fresh' | 'load_more') => {
    if (generating) return;
    setGenerating(true);
    setErrorMsg(null);

    try {
      const token = await getBearerToken();
      const previousQuestions = mode === 'load_more' ? historySummaries : [];
      const generated = await requestGeneratedQuestions(
        {
          subjectId,
          loCode,
          difficulty,
          batchSize,
          previousQuestions,
        },
        token,
      );

      const newSummaries = generated.map(buildQuestionSummaryForDedup);

      if (mode === 'fresh') {
        setBatchNumber(1);
        setHistorySummaries(newSummaries);
        setTotalAnsweredAllBatches(0);
        setTotalCorrectAllBatches(0);
      } else {
        setBatchNumber((prev) => prev + 1);
        setHistorySummaries((prev) => [...prev, ...newSummaries].slice(-60));
      }

      batchSubmittedRef.current = false;
      setQuestions(generated);
      setAnswers({});
      setCurrentIndex(0);
      setShowControls(false);
      setShowBookmarksPanel(false);

      window.setTimeout(() => {
        quizTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t(
              'Unable to generate practice questions right now. Please try again.',
              'تعذر توليد أسئلة التدريب حالياً. يرجى المحاولة مرة أخرى.',
            ),
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleSelectOption = (question: GeneratedMcqQuestion, optionIndex: number) => {
    if (answers[question.id] !== undefined) return;
    const isCorrect = optionIndex === question.correct_index;
    const nextAnswers = { ...answers, [question.id]: optionIndex };
    setAnswers(nextAnswers);
    setTotalAnsweredAllBatches((prev) => prev + 1);
    if (isCorrect) {
      setTotalCorrectAllBatches((prev) => prev + 1);
    }
    onPracticeQuestionAnswered?.(isCorrect);

    const reward = calculateAnswerReward(question.difficulty, isCorrect);
    void onAnswerAwarded?.({
      question,
      subjectId,
      isCorrect,
      xpEarned: reward.xpDelta,
      eloEarned: reward.eloDelta,
    });

    // Trigger atomic batch completion exactly once when the final question is answered
    if (questions.length > 0 && Object.keys(nextAnswers).length === questions.length && !batchSubmittedRef.current) {
      batchSubmittedRef.current = true;
      const summaryAnswers = questions.map((q) => {
        const sel = nextAnswers[q.id] ?? -1;
        return {
          questionId: q.id,
          selectedIndex: sel,
          correctIndex: q.correct_index,
          isCorrect: sel === q.correct_index,
        };
      });
      const correctCount = summaryAnswers.filter((a) => a.isCorrect).length;
      void onBatchCompleted?.({
        subjectId,
        loCode,
        difficulty,
        correctCount,
        totalQuestions: questions.length,
        answers: summaryAnswers,
      });
    }
  };

  const handleBookmarkClick = async (question: GeneratedMcqQuestion) => {
    if (!onToggleBookmark || bookmarkBusyId === question.id) return;
    setBookmarkBusyId(question.id);
    try {
      await onToggleBookmark(question, bookmarkedIdSet.has(question.id));
    } finally {
      setBookmarkBusyId(null);
    }
  };

  const handleResetSession = () => {
    batchSubmittedRef.current = false;
    setQuestions([]);
    setAnswers({});
    setCurrentIndex(0);
    setBatchNumber(0);
    setHistorySummaries([]);
    setTotalAnsweredAllBatches(0);
    setTotalCorrectAllBatches(0);
    setErrorMsg(null);
    setShowControls(true);
  };

  const activeQuestion = questions[currentIndex] ?? null;
  const activeSelectedIdx = activeQuestion ? answers[activeQuestion.id] : undefined;
  const isAnswered = activeSelectedIdx !== undefined;

  const batchAnsweredCount = Object.keys(answers).length;
  const batchCorrectCount = useMemo(
    () =>
      questions.reduce((sum, q) => {
        return answers[q.id] === q.correct_index ? sum + 1 : sum;
      }, 0),
    [questions, answers],
  );
  const isBatchComplete = questions.length > 0 && batchAnsweredCount === questions.length;
  const batchAccuracy =
    questions.length > 0 ? Math.round((batchCorrectCount / questions.length) * 100) : 0;
  const sessionAccuracy =
    totalAnsweredAllBatches > 0
      ? Math.round((totalCorrectAllBatches / totalAnsweredAllBatches) * 100)
      : 0;

  return (
    <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border)] pb-5">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--ink)]">
            {t('Practice Questions', 'أسئلة التدريب')}
          </h1>
          <p className="text-sm text-[var(--ink-sec)] max-w-xl leading-relaxed">
            {t(
              'Pick a Grade 10 STEM subject to generate fresh exam-style MCQs with clear, step-by-step explanations.',
              'اختر مادة من منهج STEM للصف الأول الثانوي لتوليد أسئلة جديدة مع شرح مبسط لكل إجابة.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onToggleBookmark && (
            <button
              type="button"
              data-testid="toggle-bookmarks-panel-btn"
              onClick={() => setShowBookmarksPanel((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
                showBookmarksPanel
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]'
              }`}
            >
              <Bookmark className="w-4 h-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span className="tabular-nums">
                {t(`Saved (${bookmarks.length})`, `المحفوظات (${bookmarks.length})`)}
              </span>
            </button>
          )}
          {questions.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setShowControls((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)] transition-colors cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.8} aria-hidden="true" />
                <span>{t('Change Topic', 'تغيير الموضوع')}</span>
                {showControls ? (
                  <ChevronUp className="w-4 h-4 text-[var(--ink-sec)]" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[var(--ink-sec)]" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={handleResetSession}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-sec)] hover:text-[var(--ink)] hover:border-[var(--ink-muted)] transition-colors cursor-pointer whitespace-nowrap"
                title={t('Start over', 'البدء من جديد')}
              >
                <RotateCcw className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                <span className="hidden sm:inline">{t('Reset', 'إعادة')}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Saved Bookmarks Review Panel */}
      {showBookmarksPanel && (
        <section
          data-testid="saved-bookmarks-panel"
          aria-label={t('Saved Practice Questions', 'الأسئلة المحفوظة للمراجعة')}
          className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
            <div className="flex items-center gap-2">
              <BookmarkCheck className="w-5 h-5 text-[var(--accent)] shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <h2 className="font-display text-base sm:text-lg font-extrabold text-[var(--ink)]">
                {t('Saved Questions', 'الأسئلة المحفوظة')}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowBookmarksPanel(false)}
              className="text-xs font-bold text-[var(--ink-sec)] hover:text-[var(--ink)] cursor-pointer"
            >
              {t('Close', 'إغلاق')}
            </button>
          </div>

          {bookmarks.length === 0 ? (
            <div className="py-6 text-center space-y-3">
              <p className="text-sm font-bold text-[var(--ink)]">
                {t('No saved questions yet', 'لا توجد أسئلة محفوظة بعد')}
              </p>
              <p className="text-xs sm:text-sm text-[var(--ink-sec)] max-w-md mx-auto">
                {t(
                  'Tap "Save" on any tricky question during practice to keep it here for quick review.',
                  'اضغط "حفظ" بجانب أي سؤال صعب أثناء التدريب لتراجعه بسهولة هنا.',
                )}
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowBookmarksPanel(false);
                  setShowControls(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-xl transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>{t('Start Practicing', 'ابدأ التدريب')}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {bookmarks.map((bm) => (
                <article
                  key={bm.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/70 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold" dir="ltr">
                      <span className="font-bold text-[var(--ink)]">{bm.subject}</span>
                      <span className="text-[var(--ink-muted)]">·</span>
                      <span className="font-mono font-bold text-[var(--accent)]">{bm.lo_code}</span>
                      <span className="text-[var(--ink-muted)]">·</span>
                      <span className="text-[var(--ink-sec)]">{bm.difficulty}</span>
                    </div>
                    {onToggleBookmark && (
                      <button
                        type="button"
                        onClick={() =>
                          void onToggleBookmark(
                            {
                              id: bm.id,
                              subject: bm.subject,
                              lo_code: bm.lo_code,
                              difficulty: bm.difficulty,
                              question: bm.question,
                              options: bm.options,
                              correct_index: (Math.max(0, Math.min(3, bm.correct_index)) as 0 | 1 | 2 | 3),
                              explanation: bm.explanation,
                              distractor_analysis: bm.distractor_analysis,
                            },
                            true,
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t('Remove', 'حذف')}</span>
                      </button>
                    )}
                  </div>
                  <div className="text-sm font-bold text-[var(--ink)] leading-relaxed text-left" dir="ltr">
                    <MathText text={bm.question} />
                  </div>
                  <div className="text-xs sm:text-sm text-emerald-700 dark:text-emerald-300 font-semibold text-left" dir="ltr">
                    <span>Correct ({OPTION_LETTERS[bm.correct_index]}): </span>
                    <MathText text={bm.options[bm.correct_index] ?? ''} />
                  </div>
                  {bm.explanation && (
                    <div className="text-xs text-[var(--ink-sec)] leading-relaxed border-t border-[var(--border)] pt-2 text-left" dir="ltr">
                      <MathText text={bm.explanation} />
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Generator Filter & Control Card */}
      {showControls && (
        <section
          aria-label={t('Practice Question Generator Controls', 'إعدادات توليد أسئلة التدريب')}
          className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-5 sm:p-6 shadow-xs space-y-6"
        >
          {/* Subject Selector */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label className="text-sm font-bold text-[var(--ink)]">
                {t('Subject', 'اختر المادة')}
              </label>
              <span className="text-xs text-[var(--ink-muted)]" dir="ltr">
                {selectedSubject.reference}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-2.5">
              {STEM_GENERATOR_SUBJECTS.map((subj) => {
                const isSelected = subj.id === subjectId;
                const fullName = lang === 'ar' ? subj.nameAr : subj.nameEn;
                const displayName =
                  lang === 'en' && subj.id === 'math_mechanics' ? 'Math & Mechanics' : fullName;
                return (
                  <button
                    key={subj.id}
                    type="button"
                    data-testid={`gen-subject-${subj.id}`}
                    title={fullName}
                    onClick={() => handleSubjectChange(subj.id)}
                    className={`group flex items-center gap-2 px-3 py-2.5 rounded-xl border text-start transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[var(--accent)] bg-[var(--accent)]/8 text-[var(--ink)] shadow-2xs'
                        : 'border-[var(--border)] bg-[var(--bg)]/60 text-[var(--ink-sec)] hover:border-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: subj.accentHex }}
                      aria-hidden="true"
                    />
                    <span className="text-xs sm:text-sm font-bold leading-snug">
                      {displayName}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Topic (LO) + Difficulty + Question Count */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Learning Outcome Dropdown */}
            <div className="lg:col-span-6 space-y-2">
              <label
                htmlFor="generator-lo-select"
                className="block text-sm font-bold text-[var(--ink)]"
              >
                {t('Topic (LO)', 'الموضوع (LO)')}
              </label>
              <select
                id="generator-lo-select"
                data-testid="gen-lo-select"
                value={loCode}
                onChange={(e) => setLoCode(e.target.value)}
                dir="ltr"
                className="w-full px-3.5 py-2.5 text-sm font-medium rounded-xl border border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] focus:outline-none focus:border-[var(--accent)] transition-colors cursor-pointer"
              >
                <option value="ALL">
                  All {selectedSubject.nameEn} LOs ({selectedSubject.los.length})
                </option>
                {selectedSubject.los.map((lo) => (
                  <option key={lo.code} value={lo.code}>
                    {lo.code} — {lo.title}
                  </option>
                ))}
              </select>
              {selectedLoSpec && (
                <p className="text-xs text-[var(--ink-muted)] leading-relaxed" dir="ltr">
                  {selectedLoSpec.keyTopics}
                </p>
              )}
            </div>

            {/* Difficulty Segmented Selector */}
            <div className="lg:col-span-4 space-y-2">
              <span className="block text-sm font-bold text-[var(--ink)]">
                {t('Difficulty', 'المستوى')}
              </span>
              <div className="grid grid-cols-3 gap-2">
                {GENERATOR_DIFFICULTIES.map((diff) => {
                  const active = difficulty === diff.value;
                  return (
                    <button
                      key={diff.value}
                      type="button"
                      data-testid={`gen-difficulty-${diff.value.toLowerCase()}`}
                      onClick={() => setDifficulty(diff.value)}
                      className={`px-2.5 py-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
                          : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-sec)] hover:text-[var(--ink)] hover:border-[var(--ink-muted)]'
                      }`}
                    >
                      <span className="block text-xs sm:text-sm font-bold">
                        {lang === 'ar' ? diff.labelAr : diff.labelEn}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Batch Size Selector */}
            <div className="lg:col-span-2 space-y-2">
              <span className="block text-sm font-bold text-[var(--ink)]">
                {t('Questions', 'العدد')}
              </span>
              <div className="grid grid-cols-2 gap-2">
                {GENERATOR_BATCH_SIZES.map((size) => {
                  const active = batchSize === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      data-testid={`gen-batch-${size}`}
                      onClick={() => setBatchSize(size)}
                      className={`py-2.5 rounded-xl border text-center font-mono text-sm font-extrabold tabular-nums transition-all cursor-pointer ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
                          : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-sec)] hover:text-[var(--ink)] hover:border-[var(--ink-muted)]'
                      }`}
                    >
                      {size}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Generate CTA Row */}
          <div className="pt-4 border-t border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[var(--ink-sec)]">
              <BookOpen className="w-4 h-4 text-[var(--accent)] shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span>
                {t(
                  'Every question includes a step-by-step explanation and instant feedback.',
                  'كل سؤال معه شرح مبسط خطوة بخطوة وتصحيح فوري.',
                )}
              </span>
            </div>
            <motion.button
              type="button"
              whileTap={BUTTON_TAP}
              data-testid="generate-questions-btn"
              onClick={() => void runGeneration('fresh')}
              disabled={generating}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-55 rounded-xl transition-colors shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                  <span>{t('Creating questions...', 'جارٍ تجهيز الأسئلة...')}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                  <span>{t('Generate Questions', 'توليد الأسئلة')}</span>
                </>
              )}
            </motion.button>
          </div>
        </section>
      )}

      {/* Error Alert */}
      {errorMsg && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
        >
          <div className="flex items-start gap-2.5 text-sm">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" strokeWidth={1.8} aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => void runGeneration(batchNumber > 0 ? 'load_more' : 'fresh')}
            disabled={generating}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl bg-rose-600 text-white hover:bg-rose-700 transition-colors shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('Retry', 'إعادة المحاولة')}</span>
          </button>
        </div>
      )}

      {/* Loading Skeleton State when Generating */}
      {generating && (
        <section
          aria-live="polite"
          className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 sm:p-8 space-y-5"
        >
          <div className="flex items-center gap-3">
            <Loader2 className="w-5 h-5 text-[var(--accent)] animate-spin shrink-0" strokeWidth={2} />
            <div>
              <p className="text-sm font-bold text-[var(--ink)]">
                {t(
                  `Creating ${batchSize} ${selectedSubject.nameEn} questions...`,
                  `جارٍ تجهيز ${batchSize} أسئلة في ${selectedSubject.nameAr}...`,
                )}
              </p>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                {t('This usually takes just a few seconds.', 'سيكون الاختبار جاهزاً خلال ثوانٍ.')}
              </p>
            </div>
          </div>
          <div className="space-y-3 animate-pulse" aria-hidden="true">
            <div className="h-4 w-1/3 bg-[var(--subtle)] rounded-lg" />
            <div className="h-6 w-11/12 bg-[var(--subtle)] rounded-lg" />
            <div className="h-6 w-3/4 bg-[var(--subtle)] rounded-lg" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="h-12 bg-[var(--subtle)] rounded-xl" />
              <div className="h-12 bg-[var(--subtle)] rounded-xl" />
              <div className="h-12 bg-[var(--subtle)] rounded-xl" />
              <div className="h-12 bg-[var(--subtle)] rounded-xl" />
            </div>
          </div>
        </section>
      )}

      {/* Active Interactive Quiz Session */}
      {!generating && activeQuestion && (
        <div ref={quizTopRef} className="space-y-5">
          {/* Session Progress & Question Map Bar */}
          <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] px-4 py-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm">
                <span className="inline-flex items-center gap-1.5 font-bold text-[var(--ink)]">
                  <Layers className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.8} aria-hidden="true" />
                  <span className="tabular-nums">
                    {t(`Set #${batchNumber}`, `المجموعة #${batchNumber}`)}
                  </span>
                </span>
                <span className="text-[var(--ink-muted)]" aria-hidden="true">·</span>
                <span className="text-[var(--ink-sec)] font-semibold tabular-nums">
                  {t(
                    `${batchAnsweredCount} of ${questions.length} answered`,
                    `تم حل ${batchAnsweredCount} من ${questions.length}`,
                  )}
                </span>
                {totalAnsweredAllBatches > 0 && (
                  <>
                    <span className="text-[var(--ink-muted)]" aria-hidden="true">·</span>
                    <span className="text-[var(--ink-sec)] font-semibold tabular-nums">
                      {t(`Score: ${sessionAccuracy}%`, `الدقة: ${sessionAccuracy}%`)}
                    </span>
                  </>
                )}
              </div>

              {/* Quick Question Map */}
              <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
                {questions.map((q, idx) => {
                  const chosen = answers[q.id];
                  const answered = chosen !== undefined;
                  const correct = answered && chosen === q.correct_index;
                  const isCurrent = idx === currentIndex;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => navigateToQuestion(idx)}
                      aria-label={`Question ${idx + 1}`}
                      className={`w-7 h-7 rounded-lg text-xs font-mono font-bold tabular-nums transition-all cursor-pointer border ${
                        isCurrent
                          ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/25'
                          : 'border-[var(--border)]'
                      } ${
                        !answered
                          ? 'bg-[var(--bg)] text-[var(--ink-sec)] hover:text-[var(--ink)]'
                          : correct
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Soft Subject-Colored Progress Bar (GPU scaleX spring) */}
            <div
              className="h-1.5 w-full rounded-full bg-[var(--subtle)] overflow-hidden"
              role="progressbar"
              aria-valuenow={batchAnsweredCount}
              aria-valuemin={0}
              aria-valuemax={questions.length}
              aria-label={t('Practice progress', 'تقدم التدريب')}
            >
              <motion.div
                className="h-full w-full rounded-full"
                initial={false}
                animate={{
                  scaleX: questions.length > 0 ? Math.max(0.04, batchAnsweredCount / questions.length) : 0,
                }}
                transition={SPRING_PROGRESS}
                style={{
                  transformOrigin: isRtl ? 'right center' : 'left center',
                  backgroundColor: selectedSubject.accentHex,
                }}
              />
            </div>
          </div>

          {/* Question Card with Smooth Directional Slide-In */}
          <AnimatePresence mode="wait" initial={false}>
            <motion.article
              key={activeQuestion.id}
              initial={{ opacity: 0, x: getSlideOffset(slideDirection, isRtl, 22) }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: getSlideOffset(slideDirection === 1 ? -1 : 1, isRtl, 18) }}
              transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
              className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-5 sm:p-7 shadow-xs space-y-6"
            >
            {/* Question Metadata Line (Zero static pill clutter — crisp typographic separators) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold" dir="ltr">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: selectedSubject.accentHex }}
                  aria-hidden="true"
                />
                <span className="text-[var(--ink)] font-bold">{activeQuestion.subject}</span>
                <span className="text-[var(--ink-muted)]">·</span>
                <span className="font-mono font-bold text-[var(--accent)]">{activeQuestion.lo_code}</span>
                <span className="text-[var(--ink-muted)]">·</span>
                <span className="text-[var(--ink-sec)]">{activeQuestion.difficulty}</span>
              </div>
              <div className="flex items-center gap-2.5">
                {onToggleBookmark && (
                  <button
                    type="button"
                    data-testid="gen-bookmark-btn"
                    disabled={bookmarkBusyId === activeQuestion.id}
                    onClick={() => void handleBookmarkClick(activeQuestion)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      bookmarkedIdSet.has(activeQuestion.id)
                        ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                        : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-sec)] hover:text-[var(--ink)] hover:border-[var(--accent)]'
                    }`}
                  >
                    {bookmarkedIdSet.has(activeQuestion.id) ? (
                      <>
                        <BookmarkCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{t('Saved', 'محفوظ')}</span>
                      </>
                    ) : (
                      <>
                        <Bookmark className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{t('Save', 'حفظ')}</span>
                      </>
                    )}
                  </button>
                )}
                <span className="text-xs font-mono font-bold text-[var(--ink-muted)] tabular-nums">
                  {t(
                    `Question ${currentIndex + 1} of ${questions.length}`,
                    `سؤال ${currentIndex + 1} من ${questions.length}`,
                  )}
                </span>
              </div>
            </div>

            {/* Question Stem (Strictly English / LTR for STEM accuracy) */}
            <div className="text-base sm:text-lg font-bold text-[var(--ink)] leading-relaxed text-left" dir="ltr">
              <MathText text={activeQuestion.question} />
            </div>

            {/* 4 Options */}
            <div className="space-y-2.5" dir="ltr">
              {activeQuestion.options.map((opt, idx) => {
                const isSelected = activeSelectedIdx === idx;
                const isRightOption = idx === activeQuestion.correct_index;

                let stateClasses =
                  'border-[var(--border)] bg-[var(--bg)]/60 hover:border-[var(--accent)] hover:bg-[var(--surface)] text-[var(--ink)]';
                if (isAnswered) {
                  if (isRightOption) {
                    stateClasses =
                      'border-emerald-500/60 bg-emerald-500/10 text-[var(--ink)]';
                  } else if (isSelected) {
                    stateClasses =
                      'border-rose-500/60 bg-rose-500/10 text-[var(--ink)]';
                  } else {
                    stateClasses =
                      'border-[var(--border)] bg-[var(--bg)]/40 text-[var(--ink-sec)] opacity-75';
                  }
                }

                return (
                  <motion.button
                    key={idx}
                    type="button"
                    whileTap={isAnswered ? undefined : BUTTON_TAP}
                    data-testid={`gen-option-${idx}`}
                    disabled={isAnswered}
                    onClick={() => handleSelectOption(activeQuestion, idx)}
                    className={`w-full flex items-start gap-3 p-3.5 sm:p-4 rounded-xl border text-left transition-colors ${
                      isAnswered ? 'cursor-default' : 'cursor-pointer'
                    } ${stateClasses}`}
                  >
                    <span
                      className={`w-7 h-7 rounded-lg shrink-0 flex items-center justify-center font-mono text-xs font-extrabold ${
                        isAnswered && isRightOption
                          ? 'bg-emerald-600 text-white'
                          : isAnswered && isSelected
                            ? 'bg-rose-600 text-white'
                            : 'bg-[var(--subtle)] text-[var(--ink)] border border-[var(--border)]'
                      }`}
                    >
                      {OPTION_LETTERS[idx]}
                    </span>
                    <span className="flex-1 text-sm sm:text-[15px] font-medium leading-relaxed pt-0.5">
                      <MathText text={opt} />
                    </span>
                    {isAnswered && isRightOption && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-300 shrink-0 pt-1">
                        <CheckCircle2 className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                        <span>Correct</span>
                      </span>
                    )}
                    {isAnswered && isSelected && !isRightOption && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 dark:text-rose-300 shrink-0 pt-1">
                        <XCircle className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                        <span>Your Choice</span>
                      </span>
                    )}
                  </motion.button>
                );
              })}
            </div>

            {/* Instant Feedback: Step-by-Step Explanation + Distractor Analysis */}
            {isAnswered && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                className="pt-5 border-t border-[var(--border)] space-y-4"
              >
                <div
                  className={`p-4 rounded-xl border ${
                    activeSelectedIdx === activeQuestion.correct_index
                      ? 'border-emerald-500/35 bg-emerald-500/8'
                      : 'border-rose-500/35 bg-rose-500/8'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      {activeSelectedIdx === activeQuestion.correct_index ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" strokeWidth={2} />
                          <span className="text-xs sm:text-sm font-extrabold text-emerald-700 dark:text-emerald-300">
                            {t(
                              `Correct — Option ${OPTION_LETTERS[activeQuestion.correct_index]}`,
                              `إجابة صحيحة — الاختيار ${OPTION_LETTERS[activeQuestion.correct_index]}`,
                            )}
                          </span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" strokeWidth={2} />
                          <span className="text-xs sm:text-sm font-extrabold text-rose-700 dark:text-rose-300">
                            {t(
                              `Incorrect — Correct Answer is Option ${OPTION_LETTERS[activeQuestion.correct_index]}`,
                              `إجابة غير صحيحة — الإجابة الصحيحة هي الاختيار ${OPTION_LETTERS[activeQuestion.correct_index]}`,
                            )}
                          </span>
                        </>
                      )}
                    </div>
                    {activeSelectedIdx === activeQuestion.correct_index && (() => {
                      const r = calculateAnswerReward(activeQuestion.difficulty, true);
                      return (
                        <span
                          className="inline-flex items-center gap-1 font-mono text-xs font-extrabold text-[var(--accent)] tabular-nums"
                          dir="ltr"
                        >
                          <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            +{r.xpDelta} XP · +{r.eloDelta} Elo
                          </span>
                        </span>
                      );
                    })()}
                  </div>
                  <p className="text-xs font-bold text-[var(--ink-sec)] mb-1">
                    {t('Explanation', 'الشرح')}
                  </p>
                  <div className="text-sm text-[var(--ink)] leading-relaxed text-left" dir="ltr">
                    <MathText text={activeQuestion.explanation} />
                  </div>
                </div>

                {/* Collapsible Distractor Breakdown */}
                <div className="rounded-xl bg-[var(--bg)] border border-[var(--border)] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowDistractors((prev) => !prev)}
                    aria-expanded={showDistractors}
                    className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-bold text-[var(--ink-sec)] hover:text-[var(--ink)] cursor-pointer transition-colors"
                  >
                    <span>
                      {t('Why other choices are wrong', 'لماذا باقي الاختيارات خاطئة؟')}
                    </span>
                    {showDistractors ? (
                      <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                  {showDistractors && (
                    <ul className="px-4 pb-4 pt-1 border-t border-[var(--border)] space-y-2" dir="ltr">
                      {([0, 1, 2, 3] as const)
                        .filter((idx) => idx !== activeQuestion.correct_index)
                        .map((idx) => {
                          const reason = activeQuestion.distractor_analysis[String(idx)];
                          if (!reason) return null;
                          return (
                            <li key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm text-[var(--ink-sec)] leading-relaxed text-left">
                              <span className="font-mono font-extrabold text-[var(--ink)] bg-[var(--subtle)] border border-[var(--border)] rounded px-1.5 py-0.5 text-[11px] shrink-0 mt-0.5">
                                {OPTION_LETTERS[idx]}
                              </span>
                              <span className="flex-1">
                                <MathText text={reason} />
                              </span>
                            </li>
                          );
                        })}
                    </ul>
                  )}
                </div>
              </motion.div>
            )}

            {/* Question Navigation Footer */}
            <div className="pt-4 border-t border-[var(--border)] flex items-center justify-between gap-3">
              <motion.button
                type="button"
                whileTap={currentIndex === 0 ? undefined : BUTTON_TAP}
                onClick={() => navigateToQuestion(currentIndex - 1)}
                disabled={currentIndex === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl border border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-40 transition-colors cursor-pointer"
              >
                {isRtl ? (
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{t('Previous', 'السابق')}</span>
              </motion.button>

              {currentIndex < questions.length - 1 ? (
                <motion.button
                  type="button"
                  whileTap={BUTTON_TAP}
                  onClick={() => navigateToQuestion(currentIndex + 1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold rounded-xl bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--accent)] hover:text-white transition-colors cursor-pointer"
                >
                  <span>{t('Next Question', 'السؤال التالي')}</span>
                  {isRtl ? (
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  )}
                </motion.button>
              ) : (
                <motion.button
                  type="button"
                  whileTap={BUTTON_TAP}
                  data-testid="generate-more-inline-btn"
                  onClick={() => void runGeneration('load_more')}
                  disabled={generating}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold rounded-xl bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors cursor-pointer shadow-xs"
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>{t('Generate More', 'أسئلة جديدة')}</span>
                </motion.button>
              )}
            </div>
            </motion.article>
          </AnimatePresence>

          {/* End-of-Batch Summary & Unlimited Load More Card */}
          {isBatchComplete && (
            <section
              data-testid="batch-complete-summary"
              className="bg-[var(--surface)] border border-[var(--accent)]/40 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs"
            >
              <div className="space-y-1">
                <p className="text-xs font-bold text-[var(--accent)]">
                  {t(`Set #${batchNumber} Complete`, `اكتملت المجموعة #${batchNumber}`)}
                </p>
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-[var(--ink)] tabular-nums">
                  {t(
                    `You scored ${batchCorrectCount} of ${questions.length} (${batchAccuracy}%)`,
                    `حققت ${batchCorrectCount} من ${questions.length} (${batchAccuracy}%)`,
                  )}
                </h2>
                {batchAccuracy >= 80 && (
                  <p className="text-xs sm:text-sm font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {t(
                      'Great accuracy! +25 Elo bonus added.',
                      'أداء رائع! تمت إضافة +25 Elo إلى تصنيفك.',
                    )}
                  </p>
                )}
                <p className="text-xs sm:text-sm text-[var(--ink-sec)]">
                  {t(
                    `Want to keep going? Generate ${batchSize} new ${selectedSubject.nameEn} questions.`,
                    `جاهز للمزيد؟ ولّد ${batchSize} أسئلة جديدة في ${selectedSubject.nameAr}.`,
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowControls(true)}
                  className="px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl border border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--accent)] transition-colors cursor-pointer"
                >
                  {t('Change Topic', 'تغيير الموضوع')}
                </button>
                <button
                  type="button"
                  data-testid="generate-new-batch-btn"
                  onClick={() => void runGeneration('load_more')}
                  disabled={generating}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 rounded-xl transition-colors shadow-xs cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                  <span>{t(`Generate ${batchSize} More`, `ولّد ${batchSize} أسئلة جديدة`)}</span>
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};

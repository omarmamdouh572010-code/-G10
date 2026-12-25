import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  ListChecks,
  Loader2,
  RotateCcw,
  Send,
  Square,
} from 'lucide-react';
import {
  formatMcqPrompt,
  STEM_TUTOR_STARTERS,
  STEM_TUTOR_SUBJECTS,
  type McqStructuredInput,
  type TutorHistoryTurn,
  type TutorMode,
  type TutorSubjectId,
} from '../utils/stemTutor';
import { streamTutorMessage } from '../utils/tutorApi';
import { useAppLanguage } from '../hooks/useAppLanguage';
import { TutorMessageRenderer } from './TutorMessageRenderer';
import type { PlatformNavigateTarget } from './StudyAgentView';

interface TutorChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode: TutorMode;
  createdAt: string;
}

interface StemTutorViewProps {
  userKey: string;
  displayName: string;
  getBearerToken: () => Promise<string | undefined>;
  onNavigatePlatform: (target: PlatformNavigateTarget) => void;
}

const EMPTY_MCQ: McqStructuredInput = {
  question: '',
  optionA: '',
  optionB: '',
  optionC: '',
  optionD: '',
  studentChoice: '',
};

function getStorageKey(userKey: string): string {
  return `edumaster_stem_tutor_v1_${userKey}`;
}

function loadSavedMessages(userKey: string): TutorChatMessage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(userKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TutorChatMessage[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m) =>
          m &&
          typeof m.id === 'string' &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string',
      )
      .slice(-30);
  } catch {
    return [];
  }
}

export const StemTutorView: React.FC<StemTutorViewProps> = ({
  userKey,
  displayName,
  getBearerToken,
  onNavigatePlatform,
}) => {
  const { lang, t } = useAppLanguage();
  const [messages, setMessages] = useState<TutorChatMessage[]>(() => loadSavedMessages(userKey));
  const [mode, setMode] = useState<TutorMode>('concept');
  const [subjectId, setSubjectId] = useState<TutorSubjectId>('all');
  const [draft, setDraft] = useState('');
  const [mcqForm, setMcqForm] = useState<McqStructuredInput>(EMPTY_MCQ);
  const [useQuickPasteMcq, setUseQuickPasteMcq] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFailedRequest, setLastFailedRequest] = useState<{
    prompt: string;
    mode: TutorMode;
    subjectId: TutorSubjectId;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMessages(loadSavedMessages(userKey));
  }, [userKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(getStorageKey(userKey), JSON.stringify(messages.slice(-30)));
    } catch {
      // Ignore storage quota restrictions
    }
  }, [messages, userKey]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, streaming]);

  const stopStreaming = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  };

  const handleResetChat = () => {
    stopStreaming();
    setMessages([]);
    setErrorMessage(null);
    setLastFailedRequest(null);
    setDraft('');
    setMcqForm(EMPTY_MCQ);
    try {
      window.localStorage.removeItem(getStorageKey(userKey));
    } catch {
      // Ignore
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard blocked in non-secure context
    }
  };

  const sendMessage = async (
    rawPrompt: string,
    overrideMode?: TutorMode,
    overrideSubject?: TutorSubjectId,
  ): Promise<void> => {
    const cleanPrompt = rawPrompt.trim();
    if (!cleanPrompt || streaming) return;

    const activeMode = overrideMode ?? mode;
    const activeSubject = overrideSubject ?? subjectId;

    setErrorMessage(null);
    setLastFailedRequest(null);
    const userMsgId = `u_${Date.now()}`;
    const assistantMsgId = `a_${Date.now() + 1}`;

    const history: TutorHistoryTurn[] = messages
      .filter((m) => m.content.trim().length > 0)
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));

    const userMsg: TutorChatMessage = {
      id: userMsgId,
      role: 'user',
      content: cleanPrompt,
      mode: activeMode,
      createdAt: new Date().toISOString(),
    };
    const placeholderAssistant: TutorChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      mode: activeMode,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg, placeholderAssistant]);
    setDraft('');
    setMcqForm(EMPTY_MCQ);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const token = await getBearerToken();
      let accumulated = '';

      const result = await streamTutorMessage({
        message: cleanPrompt,
        mode: activeMode,
        subjectId: activeSubject,
        history,
        bearerToken: token,
        signal: controller.signal,
        onDelta: (delta) => {
          accumulated += delta;
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantMsgId ? { ...m, content: accumulated } : m)),
          );
        },
      });

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? { ...m, content: result.fullText || accumulated, mode: result.resolvedMode }
            : m,
        ),
      );
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        setMessages((prev) => prev.filter((m) => !(m.id === assistantMsgId && !m.content.trim())));
      } else {
        const msg =
          err instanceof Error
            ? err.message
            : t('Unable to get a reply from the AI Tutor.', 'تعذّر الحصول على رد من المعلم الذكي.');
        setErrorMessage(msg);
        setLastFailedRequest({ prompt: cleanPrompt, mode: activeMode, subjectId: activeSubject });
        setMessages((prev) => prev.filter((m) => !(m.id === assistantMsgId && !m.content.trim())));
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  };

  const handleConceptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(draft);
  };

  const handleMcqSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (useQuickPasteMcq) {
      void sendMessage(draft, 'mcq_review');
      return;
    }
    if (!mcqForm.question.trim()) {
      setErrorMessage(t('Please enter the MCQ question text first.', 'من فضلك اكتب نص سؤال الـ MCQ أولاً.'));
      return;
    }
    const formatted = formatMcqPrompt(mcqForm);
    void sendMessage(formatted, 'mcq_review');
  };

  const selectedSubject =
    STEM_TUTOR_SUBJECTS.find((s) => s.id === subjectId) ?? STEM_TUTOR_SUBJECTS[0];

  const firstName = displayName.trim().split(/\s+/)[0] || t('STEM Student', 'بطل STEM');

  return (
    <div className="max-w-5xl w-full mx-auto px-3 sm:px-6 py-5 sm:py-7 flex flex-col gap-5">
      {/* Compact Header & Controls */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--ink)]">
              {t('AI Tutor', 'المعلم الذكي')}
            </h1>
            <p className="text-xs sm:text-sm text-[var(--ink-sec)] mt-1">
              {t(
                'Get simple, step-by-step help with any Grade 10 STEM topic, MCQ, or Capstone question.',
                'احصل على شرح مبسط خطوة بخطوة لأي مادة أو LO أو سؤال MCQ أو مشروع Capstone.',
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={handleResetChat}
            disabled={messages.length === 0 && !streaming}
            className="self-start md:self-center inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--subtle)] text-xs font-bold text-[var(--ink-sec)] hover:text-[var(--ink)] hover:border-[var(--accent)]/50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('New Chat', 'محادثة جديدة')}</span>
          </button>
        </div>

        {/* Mode Tabs + Subject Focus */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[var(--border)]/80">
          <div
            role="tablist"
            aria-label={t('AI Tutor Mode', 'وضع المعلم الذكي')}
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--subtle)] border border-[var(--border)] self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'concept'}
              onClick={() => setMode('concept')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'concept'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                  : 'text-[var(--ink-sec)] hover:text-[var(--ink)]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>{t('Ask a Question', 'اسأل سؤالاً')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'mcq_review'}
              onClick={() => setMode('mcq_review')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'mcq_review'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                  : 'text-[var(--ink-sec)] hover:text-[var(--ink)]'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>{t('Check an MCQ', 'راجع سؤال MCQ')}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs sm:text-sm">
            <label htmlFor="tutor-subject-select" className="font-semibold text-[var(--ink-sec)] whitespace-nowrap">
              {t('Subject:', 'المادة:')}
            </label>
            <select
              id="tutor-subject-select"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value as TutorSubjectId)}
              className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--subtle)] text-xs sm:text-sm font-semibold text-[var(--ink)] cursor-pointer max-w-full min-w-[180px]"
            >
              {STEM_TUTOR_SUBJECTS.map((subj) => (
                <option key={subj.id} value={subj.id}>
                  {lang === 'ar'
                    ? subj.id === 'all'
                      ? subj.labelAr
                      : `${subj.labelAr} (${subj.labelEn})`
                    : subj.labelEn}
                </option>
              ))}
            </select>
            <span className="hidden md:inline text-xs text-[var(--ink-muted)] truncate" dir="ltr">
              {selectedSubject.referenceHint}
            </span>
          </div>
        </div>
      </section>

      {/* Conversation Area */}
      <section
        aria-label={t('AI Tutor Conversation', 'محادثة المعلم الذكي')}
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6 min-h-[360px] flex flex-col gap-5"
      >
        {messages.length === 0 ? (
          <div className="my-auto py-4 space-y-6">
            <div className="text-center max-w-lg mx-auto space-y-1.5">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--ink)]">
                {t(
                  `Hi ${firstName}, what are we studying today?`,
                  `أهلاً يا ${firstName}، تحب نذاكر إيه النهاردة؟`,
                )}
              </h2>
              <p className="text-xs sm:text-sm text-[var(--ink-sec)] leading-relaxed">
                {t(
                  'Pick an example below or type any Grade 10 STEM question.',
                  'اختر مثالاً من الأسفل أو اكتب سؤالك في أي مادة أو LO.',
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {STEM_TUTOR_STARTERS.map((starter) => (
                <button
                  key={starter.id}
                  type="button"
                  onClick={() => {
                    setMode(starter.mode);
                    setSubjectId(starter.subjectId);
                    void sendMessage(
                      lang === 'ar' ? starter.prompt : starter.promptEn,
                      starter.mode,
                      starter.subjectId,
                    );
                  }}
                  className="text-start p-4 rounded-xl border border-[var(--border)] bg-[var(--subtle)]/55 hover:border-[var(--accent)]/60 hover:bg-[var(--subtle)] transition-colors cursor-pointer space-y-1"
                >
                  <p className="text-sm font-bold text-[var(--ink)]">
                    {lang === 'ar' ? starter.titleAr : starter.titleEn}
                  </p>
                  <p className="text-xs text-[var(--ink-sec)]">
                    {lang === 'ar' ? starter.subtitleAr : starter.subtitleEn}
                  </p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <article
                  key={msg.id}
                  className={`flex flex-col gap-1.5 ${isUser ? 'items-start' : 'items-stretch'}`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-muted)] px-1">
                    <span className="font-bold">
                      {isUser ? firstName : t('AI Tutor · STEMate', 'المعلم الذكي · STEMate')}
                      {!isUser && msg.mode === 'mcq_review' && t(' · MCQ Analysis', ' · تحليل MCQ')}
                    </span>
                    {!isUser && msg.content.trim().length > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleCopy(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-sec)] hover:text-[var(--accent)] cursor-pointer"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[var(--ok)]" />
                            <span>{t('Copied', 'تم النسخ')}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>{t('Copy', 'نسخ')}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {isUser ? (
                    <div
                      dir="auto"
                      className="max-w-3xl rounded-2xl bg-[var(--accent)] text-white px-4 py-3 text-sm sm:text-[15px] leading-relaxed whitespace-pre-wrap"
                    >
                      {msg.content}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/60 px-4 sm:px-5 py-4">
                      {msg.content ? (
                        <TutorMessageRenderer
                          content={msg.content}
                          onOpenLo={({ code, subjectId: loSubj }) =>
                            onNavigatePlatform({ tab: 'notes', subjectId: loSubj, lo: code })
                          }
                        />
                      ) : (
                        <div className="inline-flex items-center gap-2 text-xs sm:text-sm text-[var(--ink-sec)]">
                          <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                          <span>{t('Preparing explanation...', 'جاري تحضير الشرح...')}</span>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
            <div ref={scrollEndRef} />
          </div>
        )}
      </section>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--err)]/40 bg-[var(--err)]/10 px-4 py-3 text-xs sm:text-sm text-[var(--ink)] flex flex-wrap items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-[var(--err)] shrink-0" />
            <span>{errorMessage}</span>
          </div>
          {lastFailedRequest && !streaming && (
            <button
              type="button"
              onClick={() =>
                void sendMessage(
                  lastFailedRequest.prompt,
                  lastFailedRequest.mode,
                  lastFailedRequest.subjectId,
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-bold text-[var(--ink)] transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('Retry', 'إعادة المحاولة')}</span>
            </button>
          )}
        </div>
      )}

      {/* Composer */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        {mode === 'mcq_review' ? (
          <form onSubmit={handleMcqSubmit} className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs sm:text-sm font-bold text-[var(--ink)]">
                {t(
                  'Enter an MCQ to see the right answer and why the other choices are wrong.',
                  'أدخل سؤال الـ MCQ لتعرف الإجابة الصحيحة ولماذا باقي الاختيارات خاطئة.',
                )}
              </p>
              <button
                type="button"
                onClick={() => setUseQuickPasteMcq((v) => !v)}
                className="text-xs font-bold text-[var(--accent)] hover:underline cursor-pointer whitespace-nowrap"
              >
                {useQuickPasteMcq
                  ? t('Use separate fields', 'إدخال الاختيارات منفصلة')
                  : t('Paste full question', 'لصق السؤال كاملاً')}
              </button>
            </div>

            {useQuickPasteMcq ? (
              <textarea
                dir="auto"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={5}
                maxLength={3500}
                placeholder={t(
                  'Paste the full MCQ question with options A, B, C, D and your chosen answer...',
                  'الصق سؤال الـ MCQ والاختيارات A, B, C, D واكتب إجابتك المختارة إن وجدت...',
                )}
                aria-label={t('Full MCQ text', 'نص سؤال MCQ كاملاً')}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--subtle)]/50 px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] resize-y"
              />
            ) : (
              <div className="space-y-3">
                <div>
                  <label htmlFor="mcq-question" className="block text-xs font-semibold text-[var(--ink-sec)] mb-1">
                    {t('Question Stem', 'نص السؤال')}
                  </label>
                  <textarea
                    id="mcq-question"
                    dir="auto"
                    value={mcqForm.question}
                    onChange={(e) => setMcqForm((f) => ({ ...f, question: e.target.value }))}
                    rows={2}
                    placeholder="e.g., A force of 20 N acts on a 4 kg block..."
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--subtle)]/50 px-3.5 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                    const key = `option${letter}` as 'optionA' | 'optionB' | 'optionC' | 'optionD';
                    return (
                      <div key={letter} className="flex items-center gap-2">
                        <span
                          dir="ltr"
                          className="font-mono text-xs font-bold text-[var(--accent)] w-5 text-center shrink-0"
                        >
                          {letter})
                        </span>
                        <input
                          type="text"
                          dir="auto"
                          value={mcqForm[key]}
                          onChange={(e) => setMcqForm((f) => ({ ...f, [key]: e.target.value }))}
                          aria-label={t(`Option ${letter}`, `الاختيار ${letter}`)}
                          placeholder={t(`Option ${letter}`, `الاختيار ${letter}`)}
                          className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--subtle)]/50 px-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                        />
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs font-semibold text-[var(--ink-sec)]">
                    {t('Your Answer (optional):', 'إجابتك المختارة (اختياري):')}
                  </span>
                  {(['', 'A', 'B', 'C', 'D'] as const).map((choice) => (
                    <button
                      key={choice || 'none'}
                      type="button"
                      onClick={() => setMcqForm((f) => ({ ...f, studentChoice: choice }))}
                      className={`px-3 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                        mcqForm.studentChoice === choice
                          ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                          : 'bg-[var(--subtle)] text-[var(--ink-sec)] border-[var(--border)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {choice || t('None', 'بدون إجابة')}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              {streaming ? (
                <button
                  type="button"
                  onClick={stopStreaming}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[var(--err)]/40 bg-[var(--err)]/10 text-[var(--err)] text-sm font-bold cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>{t('Stop', 'إيقاف')}</span>
                </button>
              ) : (
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>{t('Check MCQ', 'تحليل السؤال')}</span>
                </button>
              )}
            </div>
          </form>
        ) : (
          <form onSubmit={handleConceptSubmit} className="space-y-2.5">
            <textarea
              dir="auto"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage(draft);
                }
              }}
              rows={3}
              maxLength={3500}
              aria-label={t('Ask the AI Tutor', 'اسأل المعلم الذكي')}
              placeholder={t(
                'Ask a question (e.g., Explain PH.1.04) or paste an MCQ...',
                'اكتب سؤالك هنا (مثلاً: اشرح PH.1.04) أو الصق سؤال MCQ...',
              )}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--subtle)]/50 px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] resize-y"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] text-[var(--ink-muted)]">
                {t(
                  'Enter to send · Shift+Enter for new line',
                  'Enter للإرسال · Shift+Enter لسطر جديد',
                )}
              </span>
              {streaming ? (
                <button
                  type="button"
                  onClick={stopStreaming}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[var(--err)]/40 bg-[var(--err)]/10 text-[var(--err)] text-xs sm:text-sm font-bold cursor-pointer shrink-0"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>{t('Stop', 'إيقاف')}</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>{t('Ask', 'إرسال')}</span>
                </button>
              )}
            </div>
          </form>
        )}
      </section>
    </div>
  );
};

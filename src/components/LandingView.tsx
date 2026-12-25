import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, BookOpen, BrainCircuit, Trophy } from 'lucide-react';
import type { AppTheme } from '../utils/theme';
import { useAppLanguage } from '../hooks/useAppLanguage';
import { LanguageToggleButton } from './LanguageToggleButton';
import { ThemeToggleButton } from './ThemeToggleButton';
import { CHESS_STEM_TIERS } from '../utils/chessRanking';
import { ChessPieceIcon } from './ChessPieceIcon';
import { BUTTON_TAP, CARD_HOVER, EASE_OUT_EXPO } from '../utils/motion';

interface LandingViewProps {
  theme: AppTheme;
  onToggleTheme: () => void;
  onGetStarted: () => void;
  onLogIn: () => void;
}

/**
 * Custom crisp Chess × Science emblem (geometric knight silhouette inside an orbital ring)
 * strictly aligned with STEMate's indigo/academic palette.
 */
const ChessScienceMark: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 28 28"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <ellipse
      cx="14"
      cy="14"
      rx="11.5"
      ry="5.2"
      transform="rotate(-28 14 14)"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeOpacity="0.45"
    />
    <ellipse
      cx="14"
      cy="14"
      rx="11.5"
      ry="5.2"
      transform="rotate(28 14 14)"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeOpacity="0.45"
    />
    <path
      d="M9.5 21.5H18.5M10.8 19.2H17.2L16.4 13.8C16.2 12.1 17.3 10.7 17.8 9.6C16.6 8.3 15 7.4 13 7.4L12.1 6L10.8 7.8L8.8 10.6C8.5 11.1 8.8 11.8 9.4 11.9L11.6 11.4L10.6 14.3C10.2 15.6 10.4 17.5 10.8 19.2Z"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const LandingView: React.FC<LandingViewProps> = ({
  theme,
  onToggleTheme,
  onGetStarted,
  onLogIn,
}) => {
  const { t } = useAppLanguage();

  const highlights = [
    {
      id: 'curriculum',
      num: '01',
      icon: BookOpen,
      accent: '#2563EB',
      title: t('Official STEM G10 Curriculum', 'منهج ستيم الرسمي للصف الأول الثانوي'),
      description: t(
        'Built around Zumdahl Chemistry, Campbell Biology, EarthComm, and all 70 official Grade 10 Learning Outcomes.',
        'مبني بالكامل على مراجع Zumdahl وCampbell وEarthComm وجميع نواتج التعلم الرسمية (LOs) للصف الأول الثانوي.',
      ),
      meta: t('14 Subjects · 70 Official LOs', '14 مادة · 70 ناتج تعلم رسمي'),
    },
    {
      id: 'ai-practice',
      num: '02',
      icon: BrainCircuit,
      accent: '#4F46E5',
      title: t('Unlimited AI Tutor & Quizzes', 'معلم ذكي واختبارات غير محدودة'),
      description: t(
        'Generate fresh exam-style questions anytime with step-by-step explanations and clear distractor trap analysis.',
        'ولّد أسئلة جديدة بمستوى امتحانات ستيم في أي وقت مع شرح مبسط خطوة بخطوة وتحليل سبب خطأ كل اختيار.',
      ),
      meta: t('Instant Feedback · Trap Analysis', 'تصحيح فوري · تحليل الأخطاء'),
    },
    {
      id: 'chess-elo',
      num: '03',
      icon: Trophy,
      accent: '#D97706',
      title: t('Chess × STEM Elo System', 'نظام تصنيف Chess × STEM'),
      description: t(
        'Earn XP on every quiz, maintain your daily study streak, and climb 7 ranks from Lab Pawn to STEMate Grandmaster.',
        'اكسب نقاط XP مع كل اختبار، حافظ على سلسلتك اليومية، وارتقِ عبر 7 رتب من Lab Pawn حتى STEMate Grandmaster.',
      ),
      meta: t('7 Ranks · Live Leaderboard', '7 رتب · لوحة متصدرين مباشرة'),
    },
  ];

  return (
    <div
      data-testid="landing-view"
      className="min-h-screen w-full overflow-x-clip bg-[var(--bg)] text-[var(--ink)] flex flex-col"
    >
      {/* Clean 3-Zone Architectural Top Bar */}
      <header className="border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-xs sticky top-0 z-30">
        <div className="h-1 w-full stem-spectrum-bar" aria-hidden="true" />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          {/* Zone 1: Brand Logo + Subtle Chess × Science Accent */}
          <div className="flex items-center gap-2.5 shrink-0">
            <img
              src="/icon.svg"
              alt=""
              className="w-8 h-8 rounded-xl shadow-xs shrink-0"
              aria-hidden="true"
            />
            <span className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[var(--ink)] whitespace-nowrap">
              STEMate
            </span>
            <ChessScienceMark className="w-5 h-5 text-[var(--accent)] hidden xs:inline-block shrink-0" />
          </div>

          {/* Zone 2: Minimal Section Anchors (Desktop) */}
          <nav
            aria-label={t('Landing Navigation', 'روابط الصفحة الرئيسية')}
            className="hidden md:flex items-center gap-7 text-sm font-semibold text-[var(--ink-sec)]"
          >
            <a
              href="#highlights"
              className="hover:text-[var(--ink)] transition-colors whitespace-nowrap"
            >
              {t('Features', 'المميزات')}
            </a>
            <a
              href="#ranks"
              className="hover:text-[var(--ink)] transition-colors whitespace-nowrap"
            >
              {t('Ranks', 'الرتب')}
            </a>
          </nav>

          {/* Zone 3: Language, Theme, and Direct Auth Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <LanguageToggleButton />
            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
            <motion.button
              type="button"
              whileTap={BUTTON_TAP}
              onClick={onLogIn}
              className="hidden sm:inline-flex items-center justify-center px-3.5 py-2 text-xs sm:text-sm font-semibold text-[var(--ink)] hover:text-[var(--accent)] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              {t('Log In', 'تسجيل الدخول')}
            </motion.button>
            <motion.button
              type="button"
              whileTap={BUTTON_TAP}
              onClick={onGetStarted}
              className="inline-flex items-center justify-center px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold text-white bg-[#4F46E5] hover:bg-[#4338CA] rounded-xl shadow-xs transition-colors whitespace-nowrap cursor-pointer"
            >
              {t('Get Started', 'ابدأ الآن')}
            </motion.button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col">
        {/* Hero Section */}
        <section className="stem-ambient-hero border-b border-[var(--border)]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-11 sm:py-16 lg:py-20 text-center">
            {/* Subtle Chess × Science Brand Accent */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.34, ease: EASE_OUT_EXPO }}
              className="inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-[var(--accent)] mb-4"
            >
              <ChessScienceMark className="w-5 h-5 shrink-0" />
              <span>{t('Egyptian STEM Schools · Grade 10', 'مدارس المتفوقين للعلوم والتكنولوجيا · الصف الأول الثانوي')}</span>
            </motion.div>

            {/* Motivating Headline */}
            <motion.h1
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, delay: 0.05, ease: EASE_OUT_EXPO }}
              className="font-display text-[clamp(2.15rem,4.5vw,3.55rem)] font-extrabold tracking-tight text-[var(--ink)] leading-[1.12] max-w-3xl mx-auto [text-wrap:balance]"
            >
              {t(
                'Master STEM Grade 10, One Move at a Time.',
                'أتقن منهج ستيم الصف الأول الثانوي، خطوة بخطوة.',
              )}
            </motion.h1>

            {/* Concise Value Subtitle */}
            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, delay: 0.11, ease: EASE_OUT_EXPO }}
              className="mt-4 text-base sm:text-lg text-[var(--ink-sec)] leading-relaxed max-w-2xl mx-auto"
            >
              {t(
                'Practice every official Grade 10 Learning Outcome with unlimited AI-generated quizzes, step-by-step explanations, and a Chess × STEM Elo ranking system.',
                'تدرّب على جميع نواتج التعلم الرسمية للصف الأول الثانوي بأسئلة ذكية غير محدودة، وشرح واضح خطوة بخطوة، ونظام تصنيف Chess × STEM.',
              )}
            </motion.p>

            {/* Primary & Secondary Action Buttons */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, delay: 0.17, ease: EASE_OUT_EXPO }}
              className="mt-7 sm:mt-8 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4"
            >
              <motion.button
                type="button"
                data-testid="landing-get-started"
                whileHover={{ y: -2 }}
                whileTap={BUTTON_TAP}
                onClick={onGetStarted}
                className="w-full sm:w-auto min-w-[180px] inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-sm sm:text-base font-bold shadow-sm transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>{t('Get Started', 'ابدأ الآن')}</span>
                <ArrowRight className="w-4 h-4 rtl:rotate-180 shrink-0" strokeWidth={2.2} aria-hidden="true" />
              </motion.button>

              <motion.button
                type="button"
                data-testid="landing-login"
                whileHover={{ y: -2 }}
                whileTap={BUTTON_TAP}
                onClick={onLogIn}
                className="w-full sm:w-auto min-w-[160px] inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] hover:text-[var(--accent)] text-[var(--ink)] text-sm sm:text-base font-bold transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>{t('Log In', 'تسجيل الدخول')}</span>
              </motion.button>
            </motion.div>

            {/* Clean Unboxed Key Metrics Line (Zero static pill clutter) */}
            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.23, ease: EASE_OUT_EXPO }}
              className="mt-8 text-xs sm:text-sm font-medium text-[var(--ink-muted)] flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5"
            >
              <span>{t('14 STEM G10 Subjects', '14 مادة لصف أولى ستيم')}</span>
              <span aria-hidden="true">·</span>
              <span>{t('70 Official LOs', '70 ناتج تعلم رسمي')}</span>
              <span aria-hidden="true">·</span>
              <span>{t('868+ Curated Bank Questions', 'أكثر من 868 سؤالاً مختاراً')}</span>
            </motion.p>
          </div>
        </section>

        {/* Feature Highlights (3 Clean Cards) */}
        <section id="highlights" aria-labelledby="highlights-heading" className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
          <div className="mb-8 sm:mb-10 max-w-2xl">
            <h2
              id="highlights-heading"
              className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--ink)]"
            >
              {t('Everything you need for Grade 10 STEM', 'كل ما تحتاجه للتفوق في ستيم أولى ثانوي')}
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[var(--ink-sec)]">
              {t(
                'Focused tools designed for Egyptian STEM students — zero clutter, instant clarity.',
                'أدوات مركّزة ومبسّطة مصممة خصيصاً لطلاب مدارس ستيم — بدون تعقيد وبوضوح فوري.',
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
            {highlights.map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.article
                  key={item.id}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.38, delay: 0.12 + idx * 0.07, ease: EASE_OUT_EXPO }}
                  whileHover={CARD_HOVER}
                  className="group rounded-2xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)]/45 hover:shadow-md transition-colors p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div
                        className="w-11 h-11 rounded-xl flex items-center justify-center border border-[var(--border)]/70"
                        style={{
                          backgroundColor: `${item.accent}14`,
                          color: item.accent,
                        }}
                      >
                        <Icon className="w-5 h-5" strokeWidth={1.9} aria-hidden="true" />
                      </div>
                      <span className="font-mono text-xs font-bold text-[var(--ink-muted)] tabular-nums">
                        {item.num}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <h3 className="font-display text-lg font-extrabold tracking-tight text-[var(--ink)]">
                        {item.title}
                      </h3>
                      <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  </div>

                  <p className="pt-4 border-t border-[var(--border)] text-xs font-semibold text-[var(--ink-muted)]">
                    {item.meta}
                  </p>
                </motion.article>
              );
            })}
          </div>
        </section>

        {/* Compact Chess × STEM Rank Progression Strip */}
        <section id="ranks" aria-labelledby="ranks-heading" className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 pb-16">
          <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-6 sm:p-7 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <h2
                  id="ranks-heading"
                  className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[var(--ink)]"
                >
                  {t('The Chess × STEM Ladder', 'سُلّم رتب Chess × STEM')}
                </h2>
                <p className="text-xs sm:text-sm text-[var(--ink-sec)] mt-1">
                  {t(
                    'Start as a Lab Pawn and earn Elo from every quiz until you reach STEMate Grandmaster.',
                    'ابدأ برتبة Lab Pawn واجمع نقاط Elo من كل اختبار حتى تصل إلى STEMate Grandmaster.',
                  )}
                </p>
              </div>
              <motion.button
                type="button"
                whileTap={BUTTON_TAP}
                onClick={onGetStarted}
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[var(--accent)] hover:text-[var(--accent-hover)] whitespace-nowrap self-start sm:self-auto cursor-pointer"
              >
                <span>{t('Claim your starting rank', 'ابدأ رحلتك الآن')}</span>
                <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" aria-hidden="true" />
              </motion.button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5" dir="ltr">
              {CHESS_STEM_TIERS.map((tier) => (
                <div
                  key={tier.tier}
                  className="rounded-xl bg-[var(--bg)] border border-[var(--border)] p-3 flex flex-col items-start gap-2"
                >
                  <div className="flex items-center justify-between w-full">
                    <span style={{ color: tier.accentHex }}>
                      <ChessPieceIcon piece={tier.piece} className="w-5 h-5" />
                    </span>
                    <span className="font-mono text-[11px] font-bold text-[var(--ink-muted)] tabular-nums">
                      {tier.minElo}+
                    </span>
                  </div>
                  <p className="text-xs font-bold text-[var(--ink)] leading-snug">
                    {tier.titleEn}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Clean Quiet Footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--surface)]/70">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--ink-muted)]">
          <div className="flex items-center gap-2">
            <img src="/icon.svg" alt="" className="w-5 h-5 rounded-md" aria-hidden="true" />
            <span className="font-display font-bold text-[var(--ink)]">STEMate</span>
            <span aria-hidden="true">·</span>
            <span>{t('Egyptian STEM Grade 10 Companion', 'رفيقك الذكي لمنهج ستيم الصف الأول الثانوي')}</span>
          </div>
          <div className="flex items-center gap-4 font-semibold">
            <button
              type="button"
              onClick={onLogIn}
              className="hover:text-[var(--ink)] transition-colors cursor-pointer"
            >
              {t('Log In', 'تسجيل الدخول')}
            </button>
            <button
              type="button"
              onClick={onGetStarted}
              className="text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors cursor-pointer"
            >
              {t('Get Started', 'ابدأ الآن')}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};

import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Sparkles, X } from 'lucide-react';
import { ChessPieceIcon } from './ChessPieceIcon';
import { getChessRankForElo, type ChessRankTier } from '../utils/chessRanking';
import { useAppLanguage } from '../hooks/useAppLanguage';
import { BACKDROP_TRANSITION, BUTTON_TAP, MODAL_TRANSITION } from '../utils/motion';

interface PromotionModalProps {
  promotedTier: ChessRankTier | null;
  previousElo: number;
  currentElo: number;
  onClose: () => void;
}

export const PromotionModal: React.FC<PromotionModalProps> = ({
  promotedTier,
  previousElo,
  currentElo,
  onClose,
}) => {
  const { lang, t } = useAppLanguage();

  useEffect(() => {
    if (!promotedTier) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [promotedTier, onClose]);

  const previousTier = getChessRankForElo(previousElo);
  const isGrandmaster = promotedTier ? promotedTier.tier === 7 : false;

  return (
    <AnimatePresence>
      {promotedTier && (
        <motion.div
          key="promotion-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="promotion-modal-title"
          data-testid="promotion-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={BACKDROP_TRANSITION}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          onClick={onClose}
        >
          <motion.div
            key="promotion-modal-panel"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={MODAL_TRANSITION}
            className="relative w-full max-w-md rounded-3xl bg-[var(--surface)] border border-[var(--border)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
        {/* Top Accent Banner */}
        <div
          className="h-2 w-full"
          style={{
            background: isGrandmaster
              ? 'linear-gradient(90deg, #4F46E5 0%, #F59E0B 100%)'
              : promotedTier.accentHex,
          }}
          aria-hidden="true"
        />

        <button
          type="button"
          onClick={onClose}
          aria-label={t('Close promotion modal', 'إغلاق نافذة الترقية')}
          className="absolute top-4 end-4 p-2 rounded-xl text-[var(--ink-sec)] hover:text-[var(--ink)] hover:bg-[var(--subtle)] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
        </button>

        <div className="p-6 sm:p-8 text-center space-y-5">
          {/* Celebratory Emblem */}
          <div className="flex flex-col items-center space-y-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent)]">
              <Sparkles className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              <span>{t('Rank Up!', 'ترقية جديدة!')}</span>
            </div>

            <div
              className="w-20 h-20 rounded-2xl flex items-center justify-center shadow-lg border border-white/15"
              style={{
                background: isGrandmaster
                  ? 'linear-gradient(135deg, #4F46E5 0%, #F59E0B 100%)'
                  : `${promotedTier.accentHex}1A`,
                color: isGrandmaster ? '#FFFFFF' : promotedTier.accentHex,
              }}
            >
              <ChessPieceIcon piece={promotedTier.piece} className="w-11 h-11" />
            </div>
          </div>

          {/* New Rank Title */}
          <div className="space-y-1">
            <h2
              id="promotion-modal-title"
              className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--ink)]"
              dir="ltr"
            >
              {promotedTier.titleEn}
            </h2>
            <p className="text-sm font-semibold text-[var(--ink-sec)]">
              {lang === 'ar'
                ? `${promotedTier.subtitleAr} · المستوى ${promotedTier.tier} من 7`
                : `Tier ${promotedTier.tier} of 7`}
            </p>
          </div>

          {/* Promotion Transition Strip */}
          <div className="rounded-2xl bg-[var(--subtle)] border border-[var(--border)] p-4 flex items-center justify-between gap-3 text-start">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">
                {t('Previous', 'السابق')}
              </p>
              <p className="text-xs sm:text-sm font-bold text-[var(--ink-sec)] truncate" dir="ltr">
                {previousTier.titleEn}
              </p>
            </div>
            <ArrowRight className="w-4 h-4 text-[var(--accent)] shrink-0 rtl:rotate-180" aria-hidden="true" />
            <div className="min-w-0 text-end">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">
                {t('Current Elo', 'تصنيف Elo')}
              </p>
              <p
                className="text-sm sm:text-base font-mono font-extrabold tabular-nums"
                style={{ color: promotedTier.accentHex }}
                dir="ltr"
              >
                {currentElo.toLocaleString()} Elo
              </p>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-[var(--ink-sec)] leading-relaxed">
            {t(
              'Great work! Your practice unlocked a new rank on the leaderboard.',
              'أداء رائع! تدريبك المستمر فتح لك رتبة جديدة على لوحة المتصدرين.',
            )}
          </p>

          <motion.button
            type="button"
            whileTap={BUTTON_TAP}
            onClick={onClose}
            className="w-full py-3 px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold shadow-sm transition-colors cursor-pointer"
          >
            {t('Keep Practicing', 'واصل التدريب')}
          </motion.button>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

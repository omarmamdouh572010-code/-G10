import React from 'react';
import { motion } from 'framer-motion';
import { useAppLanguage } from '../hooks/useAppLanguage';
import { EASE_OUT_EXPO, STARTUP_SPLASH_MS, WELCOME_SPLASH_MS } from '../utils/motion';

interface SplashScreenProps {
  variant: 'startup' | 'welcome';
  firstName?: string;
}

/**
 * Lightweight, fast (<1s) startup and post-login splash screen.
 * Strictly GPU-accelerated (transform & opacity only) with Light/Dark & EN/AR RTL support.
 */
export const SplashScreen: React.FC<SplashScreenProps> = ({ variant, firstName }) => {
  const { lang, t } = useAppLanguage();
  const isRtl = lang === 'ar';
  const durationSec = (variant === 'welcome' ? WELCOME_SPLASH_MS : STARTUP_SPLASH_MS) / 1000;

  const cleanName = (firstName ?? '').trim();
  const message =
    variant === 'welcome'
      ? cleanName
        ? t(`Welcome back, ${cleanName}!`, `أهلاً بعودتك يا ${cleanName}!`)
        : t('Welcome back!', 'أهلاً بعودتك!')
      : t('Preparing your STEM dashboard...', 'جارٍ تجهيز لوحة STEMate...');

  return (
    <motion.div
      key={`splash-${variant}`}
      role="status"
      aria-live="polite"
      data-testid="stemate-splash"
      data-splash-variant={variant}
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.985 }}
      transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--bg)] text-[var(--ink)] px-6 select-none"
    >
      {/* Top Spectrum Ribbon */}
      <div className="fixed top-0 inset-x-0 h-1 stem-spectrum-bar" aria-hidden="true" />

      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
        className="flex flex-col items-center text-center space-y-5 max-w-xs w-full"
      >
        {/* Centered STEMate Emblem with Subtle GPU Pulse Halo */}
        <div className="relative flex items-center justify-center">
          <motion.div
            aria-hidden="true"
            animate={{ scale: [1, 1.12, 1], opacity: [0.22, 0.42, 0.22] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute inset-0 rounded-3xl bg-[var(--accent)] blur-xl pointer-events-none"
          />
          <motion.div
            animate={{ scale: [1, 1.03, 1] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            className="relative w-16 h-16 rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-md flex items-center justify-center p-2.5"
          >
            <img
              src="/icon.svg"
              alt=""
              className="w-full h-full rounded-xl"
              aria-hidden="true"
            />
          </motion.div>
        </div>

        {/* Brand Wordmark & Welcoming Message */}
        <div className="space-y-1.5">
          <p className="font-display text-2xl font-extrabold tracking-tight text-[var(--ink)]">
            STEMate
          </p>
          <p className="text-sm font-medium text-[var(--ink-sec)]">
            {message}
          </p>
        </div>

        {/* Clean Thin GPU-Animated Progress Bar (scaleX only) */}
        <div
          aria-hidden="true"
          className="w-48 h-1 rounded-full bg-[var(--subtle)] border border-[var(--border)]/60 overflow-hidden"
        >
          <motion.div
            initial={{ scaleX: 0.08 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: durationSec, ease: EASE_OUT_EXPO }}
            style={{ transformOrigin: isRtl ? 'right center' : 'left center' }}
            className="h-full w-full rounded-full bg-[var(--accent)]"
          />
        </div>
      </motion.div>
    </motion.div>
  );
};

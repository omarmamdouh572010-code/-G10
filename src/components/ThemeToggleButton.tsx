import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useAppLanguage } from '../hooks/useAppLanguage';
import type { AppTheme } from '../utils/theme';

interface ThemeToggleButtonProps {
  theme: AppTheme;
  onToggle: () => void;
}

export const ThemeToggleButton: React.FC<ThemeToggleButtonProps> = ({ theme, onToggle }) => {
  const { t } = useAppLanguage();
  const isDark = theme === 'dark';

  const label = isDark
    ? t('Switch to Light Mode', 'التبديل إلى الوضع الفاتح')
    : t('Switch to Dark Mode', 'التبديل إلى الوضع الداكن');

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={isDark}
      aria-label={label}
      title={label}
      className="group inline-flex items-center justify-center gap-2 ps-1.5 pe-2 sm:pe-3 py-1.5 text-xs sm:text-sm font-bold text-[var(--ink)] border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]/60 hover:bg-[var(--subtle)] active:scale-[0.97] rounded-xl transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
    >
      <span
        className={`relative w-6 h-6 rounded-lg flex items-center justify-center overflow-hidden transition-colors duration-300 ${
          isDark
            ? 'bg-[#5B5BF6]/20 text-[#A5B4FC]'
            : 'bg-amber-500/15 text-amber-600'
        }`}
        aria-hidden="true"
      >
        <Sun
          className={`w-3.5 h-3.5 absolute transition-all duration-300 ease-out ${
            isDark
              ? 'opacity-100 rotate-0 scale-100 text-amber-400'
              : 'opacity-0 rotate-90 scale-50'
          }`}
          strokeWidth={2}
        />
        <Moon
          className={`w-3.5 h-3.5 absolute transition-all duration-300 ease-out ${
            isDark
              ? 'opacity-0 -rotate-90 scale-50'
              : 'opacity-100 rotate-0 scale-100 text-[#5B5BF6]'
          }`}
          strokeWidth={2}
        />
      </span>
      <span className="hidden sm:inline leading-none">
        {isDark ? t('Light', 'فاتح') : t('Dark', 'داكن')}
      </span>
    </button>
  );
};

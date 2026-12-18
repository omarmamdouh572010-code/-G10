import React from 'react';
import { Moon, Sun } from 'lucide-react';
import type { AppTheme } from '../utils/theme';

interface ThemeToggleButtonProps {
  theme: AppTheme;
  onToggle: () => void;
}

export const ThemeToggleButton: React.FC<ThemeToggleButtonProps> = ({ theme, onToggle }) => {
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
      title={isDark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
      className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-[var(--ink)] border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--ink)] rounded-[2px] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.6} aria-hidden="true" />
      ) : (
        <Moon className="w-4 h-4 text-[var(--ink-sec)]" strokeWidth={1.6} aria-hidden="true" />
      )}
      <span className="hidden sm:inline">{isDark ? 'نهاري' : 'ليلي'}</span>
    </button>
  );
};

import React from 'react';
import { Globe } from 'lucide-react';
import { useAppLanguage } from '../hooks/useAppLanguage';

export const LanguageToggleButton: React.FC = () => {
  const { lang, toggleLang } = useAppLanguage();
  const isEn = lang === 'en';

  return (
    <button
      type="button"
      onClick={toggleLang}
      aria-label={isEn ? 'Switch language to Arabic' : 'التبديل إلى اللغة الإنجليزية'}
      title={isEn ? 'Switch to Arabic (العربية)' : 'Switch to English'}
      data-testid="language-toggle"
      dir="ltr"
      className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-bold text-[var(--ink)] border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]/60 hover:bg-[var(--subtle)] active:scale-[0.97] rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
    >
      <Globe className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" strokeWidth={1.9} aria-hidden="true" />
      <span className={isEn ? 'text-[var(--accent)]' : 'text-[var(--ink-muted)]'}>EN</span>
      <span className="text-[var(--border)]" aria-hidden="true">|</span>
      <span className={!isEn ? 'text-[var(--accent)]' : 'text-[var(--ink-muted)]'}>AR</span>
    </button>
  );
};

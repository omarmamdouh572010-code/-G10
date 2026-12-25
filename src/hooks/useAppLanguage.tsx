import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getDirectionForLanguage,
  getNextLanguage,
  isLanguageChangeMessage,
  LANGUAGE_MESSAGE_TYPE,
  LANGUAGE_STORAGE_KEY,
  normalizeLanguage,
  pickCopy,
  type AppLanguage,
  type TextDirection,
} from '../utils/language';

function readStoredLanguage(): AppLanguage {
  try {
    return normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return 'en';
  }
}

function applyLanguageToDocument(lang: AppLanguage): void {
  const dir = getDirectionForLanguage(lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = dir;
  document.documentElement.dataset.lang = lang;
}

function broadcastLanguageToIframes(lang: AppLanguage): void {
  const iframes = document.querySelectorAll('iframe');
  iframes.forEach((frame) => {
    try {
      frame.contentWindow?.postMessage(
        { type: LANGUAGE_MESSAGE_TYPE, lang },
        window.location.origin,
      );
    } catch {
      // Ignore unmounted or cross-origin frames
    }
  });
}

interface LanguageContextValue {
  lang: AppLanguage;
  dir: TextDirection;
  isArabic: boolean;
  isRtl: boolean;
  setLang: (next: AppLanguage) => void;
  toggleLang: () => void;
  t: (en: string, ar: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  dir: 'ltr',
  isArabic: false,
  isRtl: false,
  setLang: () => {},
  toggleLang: () => {},
  t: (en) => en,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLanguage>(() => readStoredLanguage());

  const applyAndSync = useCallback((nextLang: AppLanguage, persist = true) => {
    setLangState(nextLang);
    applyLanguageToDocument(nextLang);
    if (persist) {
      try {
        window.localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLang);
      } catch {
        // Ignore storage quota or private mode errors
      }
    }
    broadcastLanguageToIframes(nextLang);
  }, []);

  useEffect(() => {
    applyLanguageToDocument(lang);
    broadcastLanguageToIframes(lang);
  }, [lang]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent): void => {
      if (event.origin !== window.location.origin) return;
      if (!isLanguageChangeMessage(event.data)) return;
      setLangState((prev) => {
        if (prev === event.data.lang) return prev;
        applyLanguageToDocument(event.data.lang);
        try {
          window.localStorage.setItem(LANGUAGE_STORAGE_KEY, event.data.lang);
        } catch {
          // Ignore storage error
        }
        return event.data.lang;
      });
    };

    const handleStorage = (event: StorageEvent): void => {
      if (event.key !== LANGUAGE_STORAGE_KEY) return;
      const next = normalizeLanguage(event.newValue);
      setLangState(next);
      applyLanguageToDocument(next);
      broadcastLanguageToIframes(next);
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const setLang = useCallback(
    (next: AppLanguage) => {
      applyAndSync(next, true);
    },
    [applyAndSync],
  );

  const toggleLang = useCallback(() => {
    applyAndSync(getNextLanguage(lang), true);
  }, [applyAndSync, lang]);

  const t = useCallback((en: string, ar: string) => pickCopy(lang, en, ar), [lang]);

  return (
    <LanguageContext.Provider
      value={{
        lang,
        dir: getDirectionForLanguage(lang),
        isArabic: lang === 'ar',
        isRtl: lang === 'ar',
        setLang,
        toggleLang,
        t,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export function useAppLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
